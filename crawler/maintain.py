#!/usr/bin/env python3
"""Maintenance. Env: SUPABASE_URL, SUPABASE_SERVICE_KEY; optional RESEND_API_KEY, RESEND_FROM, NOTIFY_EMAIL, BACKUP_ENCRYPTION_KEY.
  python crawler/maintain.py watchdog        exit 1 (and email) when the last successful crawl is older than 36 h
  python crawler/maintain.py backup TARGET   dump data that cannot be re-crawled, compress and encrypt with AES-256-GCM to TARGET/*.tar.gz.enc
  python crawler/maintain.py restore SRC     decrypt and upsert those files back (service key: bypasses RLS, so past tickets restore too)
  python crawler/maintain.py prune-runs      prune stale vietlott_sync_runs (>30d) and vietlott_alert_log (>90d) rows
  python crawler/maintain.py crawl-failed RUN_URL LOG...   email the end of each log (crawl.yml runs it when a step fails)
  python crawler/maintain.py deploy-check SITE SHA COMMITTED_AT   email when SITE/version is not main's head an hour after its commit
  python crawler/maintain.py resettle-max3d  re-settle all historical max3d/max3dplus/max3dpro tickets (including > 14 days old)
  python crawler/maintain.py --selftest      run offline unit tests for backup encryption, decryption, and integrity checks
Draws are not backed up: crawler/backfill.py + crawl.py rebuild them from the online web sources."""

import base64
import collections
import datetime
import glob
import hashlib
import hmac
import io
import json
import os
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request

try:
    import requests
except ImportError:
    requests = None

_CRAWL_HELPERS = None


def _crawl():
    global _CRAWL_HELPERS
    if _CRAWL_HELPERS is None:
        from crawl import Supa, VN, after_tax, require_supa_env, settle

        _CRAWL_HELPERS = (Supa, VN, after_tax, require_supa_env, settle)
    return _CRAWL_HELPERS


STALE_HOURS = 36  # crawls run 6x/day; 36 h catches prolonged outages
TABLES = {  # file -> (table, filters, order, on_conflict); restore order matters (settlements reference tickets)
    "members": ("members", {}, "email", "email"),
    "settings": ("settings", {}, "owner", "owner"),
    "settings_history": ("settings_history", {}, "owner,effective_from", "owner,effective_from"),
    "tickets": ("tickets", {}, "id", "id"),
    "settlements": ("settlements", {}, "ticket_id", "ticket_id"),
    # nicknames, reactions
    "profiles": ("profiles", {}, "owner", "owner"),
    "reactions": ("reactions", {}, "key,owner", "key,owner"),
    "favorite_picks": ("favorite_picks", {}, "id", "id"),
    "manual_sources": (
        "draw_sources",
        {"source": "in.(official:vietlott.vn,official:vietlott-sms,manual,press)"},
        "game,draw_id,source",
        "game,draw_id,source",
    ),  # html:* rows are re-crawlable (backfill.py)
}

ENC_MAGIC_V1 = b"VTLOTT_ENC_GCM_1"
ENC_MAGIC_V2 = b"VTLOTT_ENC_GCM_2"
ENC_MAGIC = ENC_MAGIC_V2
DEFAULT_ARCHIVE_NAME = "backup.tar.gz.enc"

# Columns dropped since older backups were taken (Hội, the fee and cap settings): left out on restore, or the upsert fails.
GONE = {"tickets": ("pool_id",), "settings": ("jackpot_cap",)}


def derive_fallback_backup_key(service_key: str) -> bytes:
    """Derive a domain-separated 256-bit AES-GCM key via HMAC-SHA256 when BACKUP_ENCRYPTION_KEY is unset."""
    return hmac.new(service_key.strip().encode("utf-8"), b"vietlott-backup-aes256gcm-v1", hashlib.sha256).digest()


def _parse_key_material(key=None) -> tuple[bytes, bool]:
    """Return (raw_material_bytes, is_raw_32byte_key)."""
    key_val = key if key is not None else os.environ.get("BACKUP_ENCRYPTION_KEY")
    if key is None and (not key_val or (isinstance(key_val, str) and not key_val.strip())):
        svc = os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
        if svc:
            print(
                "WARNING: BACKUP_ENCRYPTION_KEY is unset; deriving AES-256-GCM backup key via HMAC-SHA256 from SUPABASE_SERVICE_KEY"
            )
            return derive_fallback_backup_key(svc), True
    if not key_val:
        raise ValueError("BACKUP_ENCRYPTION_KEY is required but unset")
    if isinstance(key_val, bytes):
        if len(key_val) == 32:
            return key_val, True
        key_val = key_val.decode("utf-8", errors="replace")
    key_val = key_val.strip()
    if not key_val:
        raise ValueError("BACKUP_ENCRYPTION_KEY cannot be empty")
    if len(key_val) == 64:
        try:
            return bytes.fromhex(key_val), True
        except ValueError:
            pass
    try:
        decoded = base64.b64decode(key_val, validate=True)
        if len(decoded) == 32:
            return decoded, True
    except Exception:
        pass
    raw = key_val.encode("utf-8")
    return raw, len(raw) == 32


def get_backup_key(key=None) -> bytes:
    """Load and normalize a 32-byte key for v1 backward compatibility; new v2 backups derive via per-archive scrypt salt."""
    mat, is_32 = _parse_key_material(key)
    return mat if is_32 else hashlib.sha256(mat).digest()


def _scrypt_key(material: bytes, salt: bytes) -> bytes:
    return hashlib.scrypt(material, salt=salt, n=16384, r=8, p=1, dklen=32, maxmem=32 * 1024 * 1024)


def create_archive(tables_data: dict) -> bytes:
    """Pack table records into a compressed tar.gz archive in memory."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name, rows in tables_data.items():
            payload = json.dumps(rows, ensure_ascii=False, indent=1, sort_keys=True).encode("utf-8")
            ti = tarfile.TarInfo(name=f"{name}.json")
            ti.size = len(payload)
            ti.mtime = 0
            tar.addfile(ti, io.BytesIO(payload))
    return buf.getvalue()


def extract_archive(tar_gz_bytes: bytes) -> dict:
    """Unpack a compressed tar.gz archive in memory into table JSON records."""
    buf = io.BytesIO(tar_gz_bytes)
    out = {}
    with tarfile.open(fileobj=buf, mode="r:gz") as tar:
        for member in tar.getmembers():
            if member.name.endswith(".json"):
                name = os.path.basename(member.name)[:-5]
                f = tar.extractfile(member)
                if f:
                    out[name] = json.load(f)
    return out


def encrypt_archive(plain_data: bytes, key: bytes) -> bytes:
    """Encrypt compressed archive with V2 scrypt-salted AES-256-GCM + AAD (binds header & salt to ciphertext)."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt = os.urandom(16)
    nonce = os.urandom(12)
    derived = _scrypt_key(key, salt)
    aad = ENC_MAGIC_V2 + salt
    ciphertext = AESGCM(derived).encrypt(nonce, plain_data, aad)
    return ENC_MAGIC_V2 + salt + nonce + ciphertext


def decrypt_archive(encrypted_blob: bytes, key: bytes, raw_material: bytes | None = None) -> bytes:
    """Decrypt and verify AES-256-GCM archive blob (supports both V2 scrypt+AAD and V1/raw legacy formats).
    Raises ValueError on invalid key or corrupted ciphertext."""
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    if encrypted_blob.startswith(ENC_MAGIC_V2):
        header_len = len(ENC_MAGIC_V2)
        if len(encrypted_blob) < header_len + 16 + 12 + 16:
            raise ValueError("Corrupted backup archive: payload too short")
        salt = encrypted_blob[header_len : header_len + 16]
        nonce = encrypted_blob[header_len + 16 : header_len + 28]
        ciphertext = encrypted_blob[header_len + 28 :]
        aad = ENC_MAGIC_V2 + salt
        candidates = [_scrypt_key(raw_material or key, salt)]
        if raw_material and raw_material != key:
            candidates.append(_scrypt_key(key, salt))
        for cand_key in candidates:
            try:
                return AESGCM(cand_key).decrypt(nonce, ciphertext, aad)
            except InvalidTag:
                continue
        raise ValueError("Decryption failed: invalid key or corrupted ciphertext")

    if encrypted_blob.startswith(ENC_MAGIC_V1):
        header_len = len(ENC_MAGIC_V1)
        if len(encrypted_blob) < header_len + 12 + 16:
            raise ValueError("Corrupted backup archive: payload too short")
        nonce = encrypted_blob[header_len : header_len + 12]
        ciphertext = encrypted_blob[header_len + 12 :]
    elif len(encrypted_blob) >= 28:
        nonce = encrypted_blob[:12]
        ciphertext = encrypted_blob[12:]
    else:
        raise ValueError("Corrupted backup archive: payload too short")

    try:
        return AESGCM(key).decrypt(nonce, ciphertext, None)
    except InvalidTag as e:
        raise ValueError("Decryption failed: invalid key or corrupted ciphertext") from e


def email(subject, body):
    key, to = os.environ.get("RESEND_API_KEY"), os.environ.get("NOTIFY_EMAIL")
    if not (key and to):
        return print("email skipped (no RESEND_API_KEY/NOTIFY_EMAIL)")
    payload = json.dumps(
        {
            "from": os.environ.get("RESEND_FROM") or "Vietlott Fortune <onboarding@resend.dev>",
            "to": [to],
            "subject": subject,
            "text": body,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": "vietlott-maintain/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print(f"email {r.status} {r.read().decode('utf-8', errors='replace')[:200]}")
    except urllib.error.HTTPError as exc:
        err_txt = exc.read().decode("utf-8", errors="replace")[:200]
        print(f"email {exc.code} {err_txt}")
    except Exception as exc:
        print(f"email failed ({exc})")


def watchdog(db, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    rows = db.get("sync_runs", {"select": "id,ran_at", "order": "id.desc", "limit": 1})
    last = datetime.datetime.fromisoformat(rows[0]["ran_at"]) if rows else None
    age = (now - last).total_seconds() / 3600 if last else float("inf")
    print(f"last sync {last} ({age:.1f} h ago)")
    if age <= STALE_HOURS:
        return True
    since = last.astimezone(_crawl()[1]).strftime("%d/%m %H:%M") if last else "chưa bao giờ"
    email(
        "Vietlott Fortune: crawler không chạy được",
        f"Lần đồng bộ thành công gần nhất: {since} ({age:.0f} giờ trước).\n"
        "Xem GitHub Actions: https://github.com/cyberskill-official/vietlott/actions\nTrong lúc này kết quả và quyết toán vé không được cập nhật.",
    )
    return False


def crawl_failed(run_url, logs):
    """A failed crawl means tickets are not settled: say so the same evening, not when the 36 h watchdog trips.
    Mails the last 25 lines of each log, with secrets in the environment masked (a file written by tee is not masked)."""
    parts = []
    for p in logs:
        if os.path.exists(p):
            with open(p, errors="replace") as f:
                parts.append(f"--- {os.path.basename(p)}\n" + "\n".join(f.read().splitlines()[-25:]))
    text = "\n\n".join(parts) or "(không có log: lỗi xảy ra trước bước crawl)"
    for k in (
        "SUPABASE_SERVICE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
        "RESEND_API_KEY",
        "SUPABASE_URL",
        "VAPID_PRIVATE_KEY",
        "BACKUP_ENCRYPTION_KEY",
        "SNOOZE_SECRET",
    ):
        val = os.environ.get(k)
        if val:
            text = text.replace(val, f"<{k}>")
    body = f"Lần chạy: {run_url}\nVé đã quay chưa được tính kết quả cho tới khi lỗi được sửa; lần chạy kế tiếp sẽ thử lại.\n\n{text}"
    email("Vietlott Fortune: lần cập nhật kết quả bị lỗi", body)
    return body


def deploy_check(site, sha, committed_at, now=None, fetch=None):
    """Vercel twice skipped deploying a merge to main without a word. An hour after main's head was committed, the site's
    /version must report it; otherwise email how to fix it. Returns True when in sync (or too early, or not reported)."""
    now = now if now is not None else datetime.datetime.now(datetime.timezone.utc).timestamp()
    if now - committed_at < 3600:
        print("main is under 1 h old: the deploy may still be running")
        return True
    try:
        if fetch:
            data = fetch(site.rstrip("/") + "/version")
        else:
            req = urllib.request.Request(site.rstrip("/") + "/version", headers={"User-Agent": "vietlott-maintain/1.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"WARNING: deploy-check failed to reach {site.rstrip('/')}/version: {exc}", flush=True)
        email(
            "Vietlott Fortune: không kiểm tra được bản deploy Vercel",
            f"Lỗi khi gọi {site.rstrip('/')}/version ({exc}) dù main đã ở commit {sha[:7]} hơn 1 giờ.",
        )
        return False
    live = (data or {}).get("commit")
    print(f"live {live}, main {sha}")
    if not live:
        print("the site reports no commit (VERCEL_GIT_COMMIT_SHA unset): cannot check")
        return True
    if live == sha:
        return True
    email(
        "Vietlott Fortune: Vercel chưa deploy bản mới nhất",
        f"{site} đang chạy commit {live[:7]}, nhưng main đã ở {sha[:7]} hơn 1 giờ.\n"
        "Cách sửa: Vercel → project vietlott → Deployments → Redeploy bản mới nhất của main, hoặc đẩy một commit rỗng lên main:\n"
        '  git commit --allow-empty -m "Retrigger Vercel deploy" && git push origin main',
    )
    return False


OPTIONAL_TABLES = {"favorite_picks", "members"}


def _upsert_resilient(db, table, rows, conflict):
    """Upsert rows; on foreign-key violation (23503 for orphaned Auth owners), retry per-row and skip orphans."""
    if not rows:
        return 0
    try:
        db.upsert(table, rows, conflict)
        return len(rows)
    except RuntimeError as exc:
        if "23503" not in str(exc):
            raise
        ok = 0
        skipped = 0
        for row in rows:
            try:
                db.upsert(table, [row], conflict)
                ok += 1
            except RuntimeError as row_exc:
                if "23503" in str(row_exc):
                    skipped += 1
                else:
                    raise
        if skipped:
            print(f"WARNING: {table}: skipped {skipped} orphan row(s) missing referenced auth.users/ticket", flush=True)
        return ok


def backup(db, out, key=None):
    raw_mat, is_32 = _parse_key_material(key)
    tables_data = {}
    for name, (table, flt, order, _) in TABLES.items():
        try:
            rows = db.get_all(table, {"select": "*", **flt}, order)
        except Exception as e:
            resp = getattr(e, "response", None)
            if name in OPTIONAL_TABLES and resp is not None and resp.status_code == 404:
                print(f"{name}: table missing in PostgREST (404), skipped")
                continue
            raise
        tables_data[name] = rows
        print(f"{name}: {len(rows)} rows")

    manifest_hash = hashlib.sha256(
        json.dumps(tables_data, ensure_ascii=False, sort_keys=True).encode("utf-8")
    ).hexdigest()

    if out.endswith(".tar.gz.enc"):
        dest_dir = os.path.dirname(out)
        if dest_dir:
            os.makedirs(dest_dir, exist_ok=True)
        dest_file = out
    else:
        os.makedirs(out, exist_ok=True)
        dest_file = os.path.join(out, DEFAULT_ARCHIVE_NAME)

    hash_file = dest_file + ".sha256"
    if os.path.exists(dest_file) and os.path.exists(hash_file):
        try:
            with open(hash_file, encoding="utf-8") as hf:
                if hf.read().strip() == manifest_hash:
                    print(f"Backup unchanged (plaintext sha256 {manifest_hash[:12]}), keeping {dest_file}")
                    return dest_file
        except OSError:
            pass

    tar_gz = create_archive(tables_data)
    encrypted_blob = encrypt_archive(tar_gz, raw_mat)

    with open(dest_file, "wb") as f:
        f.write(encrypted_blob)
    with open(hash_file, "w", encoding="utf-8") as hf:
        hf.write(manifest_hash + "\n")
    print(f"Encrypted backup written to {dest_file} ({len(encrypted_blob)} bytes)")
    return dest_file


def restore(db, src, key=None):
    archive_path = None
    if os.path.isfile(src):
        archive_path = src
    elif os.path.isdir(src):
        default_path = os.path.join(src, DEFAULT_ARCHIVE_NAME)
        if os.path.exists(default_path):
            archive_path = default_path
        else:
            enc_files = sorted(glob.glob(os.path.join(src, "*.tar.gz.enc")))
            if enc_files:
                archive_path = enc_files[0]

    if archive_path:
        raw_mat, is_32 = _parse_key_material(key)
        key_bytes = raw_mat if is_32 else hashlib.sha256(raw_mat).digest()
        with open(archive_path, "rb") as f:
            blob = f.read()
        try:
            tar_gz = decrypt_archive(blob, key_bytes, raw_material=raw_mat)
        except ValueError:
            svc = os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
            if key is None and os.environ.get("BACKUP_ENCRYPTION_KEY", "").strip() and svc:
                fb = derive_fallback_backup_key(svc)
                tar_gz = decrypt_archive(blob, fb, raw_material=fb)
            else:
                raise
        tables_data = extract_archive(tar_gz)
        ticket_ids = {t.get("id") for t in tables_data.get("tickets", []) if t.get("id")}
        for name, (table, _, _, conflict) in TABLES.items():
            if name not in tables_data:
                print(f"{name}: no file (older backup), skipped")
                continue
            rows = [{k: v for k, v in r.items() if k not in GONE.get(name, ())} for r in tables_data[name]]
            if name == "settlements" and "tickets" in tables_data:
                before = len(rows)
                rows = [r for r in rows if r.get("ticket_id") in ticket_ids]
                if len(rows) < before:
                    print(f"WARNING: settlements: skipped {before - len(rows)} orphan settlement(s)", flush=True)
            cnt = _upsert_resilient(db, table, rows, conflict)
            print(f"{name}: {cnt} rows upserted")
        return

    # Fallback to legacy unencrypted directory
    if os.path.isdir(src):
        for name, (table, _, _, conflict) in TABLES.items():
            path = os.path.join(src, f"{name}.json")
            if not os.path.exists(path):
                print(f"{name}: no file (older backup), skipped")
                continue
            with open(path) as f:
                rows = [{k: v for k, v in r.items() if k not in GONE.get(name, ())} for r in json.load(f)]
            cnt = _upsert_resilient(db, table, rows, conflict)
            print(f"{name}: {cnt} rows upserted")
        return

    raise FileNotFoundError(f"Backup archive or directory not found: {src}")


def prune_sync_runs(db, now=None, keep_days=30, alert_keep_days=90):
    """Prune stale vietlott_sync_runs older than `keep_days` (preserving the latest row) and vietlott_alert_log > `alert_keep_days`."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = (now - datetime.timedelta(days=keep_days)).isoformat()
    latest = db.get("sync_runs", {"select": "id,ran_at", "order": "id.desc", "limit": 1})
    latest_id = latest[0]["id"] if latest and latest[0].get("id") is not None else None
    params = {"ran_at": f"lt.{cutoff}"}
    if latest_id is not None:
        params["id"] = f"neq.{latest_id}"
    db.delete("sync_runs", params)
    alert_cutoff = (now - datetime.timedelta(days=alert_keep_days)).isoformat()
    try:
        db.delete("alert_log", {"created_at": f"lt.{alert_cutoff}"})
    except Exception as exc:
        print(f"alert_log prune skipped ({exc})", flush=True)
    print(f"pruned sync_runs < {cutoff} and alert_log < {alert_cutoff}")


MAX3D_GAMES = ("max3d", "max3dplus", "max3dpro")


def resettle_max3d(db):
    """Re-settle all historical max3d, max3dplus, and max3dpro tickets (including settled rows older than crawl.py's 14-day window)."""
    tickets = [
        t
        for t in db.get_all("tickets", {"select": "*", "game": "in.(max3d,max3dplus,max3dpro)"}, "id")
        if t.get("game") in MAX3D_GAMES
    ]
    if not tickets:
        print("resettle-max3d: 0 max3d* tickets found")
        return []

    existing = {
        r["ticket_id"]: r for r in db.get_all("settlements", {"select": "*"}, "ticket_id") if r.get("ticket_id")
    }
    dates_by_game = collections.defaultdict(set)
    for t in tickets:
        if t.get("draw_date"):
            data_game = "max3d" if t["game"] == "max3dplus" else t["game"]
            dates_by_game[data_game].add(t["draw_date"])

    draws_by_game_date = collections.defaultdict(list)
    for data_game, dates in dates_by_game.items():
        dates_list = sorted(dates)
        for i in range(0, len(dates_list), 200):
            chunk = dates_list[i : i + 200]
            rows = db.get_all(
                "draws",
                {"select": "*", "game": f"eq.{data_game}", "draw_date": f"in.({','.join(chunk)})"},
                "draw_id",
            )
            for d in rows:
                if d.get("game") == data_game and d.get("draw_date") in dates:
                    draws_by_game_date[(d["game"], d["draw_date"])].append(d)

    changed = []
    for t in tickets:
        game = t["game"]
        data_game = "max3d" if game == "max3dplus" else game
        rows = draws_by_game_date.get((data_game, t.get("draw_date")), [])
        if not rows:
            continue
        d = rows[0]
        if d.get("status") == "conflict":
            row = {
                "ticket_id": t["id"],
                "status": "conflict",
                "prize_label": None,
                "prize_rule": None,
                "prize_after_tax": None,
                "draw_status": "conflict",
            }
        else:
            _, _, after_tax, _, settle = _crawl()
            label, amt = settle(game, t["pick"], d["numbers"], t.get("stake", 10000))
            row = {
                "ticket_id": t["id"],
                "status": "provisional" if d.get("status") in ("single", "mirror") else "settled",
                "prize_label": label,
                "prize_rule": amt,
                "prize_after_tax": after_tax(amt, t.get("draw_date")),
                "draw_status": d.get("status"),
            }
        prev = existing.get(t["id"])
        if prev is None or any(prev.get(k) != v for k, v in row.items()):
            changed.append(row)

    if changed:
        db.upsert("settlements", changed, "ticket_id")
    print(f"resettle-max3d: updated {len(changed)}/{len(tickets)} max3d* tickets")
    return changed


def selftest():
    class FakeDB:
        def __init__(self, data, errors=None):
            self.data = data
            self.errors = errors or {}
            self.upserted = collections.defaultdict(list)

        def get_all(self, table, params, order=None):
            if table in self.errors:
                resp = requests.Response()
                resp.status_code = self.errors[table]
                raise requests.HTTPError(f"{resp.status_code} error for {table}", response=resp)
            return list(self.data.get(table, []))

        def upsert(self, table, rows, conflict):
            self.upserted[table].extend(rows)

    sample_data = {
        "settings": [
            {
                "owner": "11111111-1111-1111-1111-111111111111",
                "email": "alice@example.com",
                "salt": "VF-12345678",
                "calendar_token": "22222222-2222-2222-2222-222222222222",
                "budget": 1000000,
                "buy_time": "17:30",
                "avoid_popular": True,
                "reminder_min": 15,
                "fee_pct": 0.05,
                "jackpot_cap": 50000000000,
            }
        ],
        "settings_history": [],
        "tickets": [
            {
                "id": "lotto535_2026-11-10T21",
                "owner": "11111111-1111-1111-1111-111111111111",
                "game": "lotto535",
                "draw_date": "2026-11-10",
                "draw_ti": 1,
                "draw_id": 1234,
                "draw_at": "2026-11-10T21:00:00+07:00",
                "pick": {"nums": [1, 2, 3, 4, 5]},
                "method": "random",
                "stake": 10000,
                "pool_id": "legacy_pool",
            }
        ],
        "settlements": [{"ticket_id": "lotto535_2026-11-10T21", "status": "open"}],
        "profiles": [{"owner": "11111111-1111-1111-1111-111111111111", "nickname": "Alice"}],
        "reactions": [],
        "manual_sources": [],
    }

    test_key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

    with tempfile.TemporaryDirectory() as tmpdir:
        db_source = FakeDB(sample_data)
        out_file = backup(db_source, tmpdir, key=test_key)
        assert out_file.endswith(".tar.gz.enc"), f"Expected .tar.gz.enc extension, got {out_file}"
        assert os.path.exists(out_file), "Backup archive file does not exist"

        with open(out_file, "rb") as f:
            blob = f.read()

        # Check that no plaintext sensitive strings exist in the ciphertext blob
        assert b"alice@example.com" not in blob, "Plaintext email leaked in archive"
        assert b"VF-12345678" not in blob, "Plaintext salt leaked in archive"
        assert b"22222222-2222-2222-2222-222222222222" not in blob, "Plaintext calendar token leaked in archive"
        assert b"11111111-1111-1111-1111-111111111111" not in blob, "Plaintext owner UUID leaked in archive"
        assert b"lotto535_2026-11-10T21" not in blob, "Plaintext ticket id leaked in archive"

        # Test valid restore into target DB
        db_target = FakeDB({})
        restore(db_target, tmpdir, key=test_key)
        assert len(db_target.upserted["settings"]) == 1, "Settings not restored"
        assert db_target.upserted["settings"][0]["email"] == "alice@example.com", "Restored email mismatch"
        assert db_target.upserted["settings"][0]["calendar_token"] == "22222222-2222-2222-2222-222222222222"
        assert db_target.upserted["settings"][0]["fee_pct"] == 0.05, "Restored fee_pct mismatch"
        assert "jackpot_cap" not in db_target.upserted["settings"][0], "Deprecated jackpot_cap column was not stripped"
        assert len(db_target.upserted["tickets"]) == 1, "Tickets not restored"
        assert "pool_id" not in db_target.upserted["tickets"][0], "Deprecated pool_id column was not stripped"

        # Test optional unapplied table (favorite_picks 404) is skipped cleanly, while required table 404 aborts
        no_fav_file = os.path.join(tmpdir, "no_fav.tar.gz.enc")
        backup(FakeDB(sample_data, errors={"favorite_picks": 404}), no_fav_file, key=test_key)
        db_no_fav = FakeDB({})
        restore(db_no_fav, no_fav_file, key=test_key)
        assert len(db_no_fav.upserted["tickets"]) == 1 and "favorite_picks" not in db_no_fav.upserted
        failed_req_404 = False
        try:
            backup(FakeDB(sample_data, errors={"tickets": 404}), os.path.join(tmpdir, "bad.tar.gz.enc"), key=test_key)
        except requests.HTTPError:
            failed_req_404 = True
        assert failed_req_404, "Backup did not raise on 404 for required table"

        # Test invalid key rejects and aborts
        wrong_key = "badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadb"
        db_corrupt = FakeDB({})
        failed_key = False
        try:
            restore(db_corrupt, tmpdir, key=wrong_key)
        except ValueError:
            failed_key = True
        assert failed_key, "Restore with wrong key did not raise ValueError"
        assert len(db_corrupt.upserted) == 0, "Rows upserted despite wrong key"

        # Test altered ciphertext rejects and aborts
        tampered_blob = bytearray(blob)
        tampered_blob[-1] ^= 0x01  # Flip one bit in GCM tag / ciphertext
        tampered_file = os.path.join(tmpdir, "tampered.tar.gz.enc")
        with open(tampered_file, "wb") as f:
            f.write(tampered_blob)
        db_tampered = FakeDB({})
        failed_tamper = False
        try:
            restore(db_tampered, tampered_file, key=test_key)
        except ValueError:
            failed_tamper = True
        assert failed_tamper, "Restore with altered ciphertext did not raise ValueError"
        assert len(db_tampered.upserted) == 0, "Rows upserted despite corrupted ciphertext"

        # Test missing key (both BACKUP_ENCRYPTION_KEY and SUPABASE_SERVICE_KEY unset) fails immediately,
        # while SUPABASE_SERVICE_KEY derives a valid AES-256-GCM fallback key that restores even if BACKUP_ENCRYPTION_KEY is later added
        old_env = os.environ.pop("BACKUP_ENCRYPTION_KEY", None)
        old_svc = os.environ.pop("SUPABASE_SERVICE_KEY", None)
        try:
            failed_missing_backup = False
            try:
                backup(db_source, tmpdir, key=None)
            except ValueError:
                failed_missing_backup = True
            assert failed_missing_backup, "Backup without key did not raise ValueError"

            failed_missing_restore = False
            try:
                restore(db_target, tmpdir, key=None)
            except ValueError:
                failed_missing_restore = True
            assert failed_missing_restore, "Restore without key did not raise ValueError"

            os.environ["SUPABASE_SERVICE_KEY"] = "test-supabase-service-role-secret"
            fb_file = os.path.join(tmpdir, "fallback.tar.gz.enc")
            backup(db_source, fb_file, key=None)
            db_fb1 = FakeDB({})
            restore(db_fb1, fb_file, key=None)
            assert len(db_fb1.upserted["tickets"]) == 1, "Fallback-keyed archive did not restore"

            # Even if a dedicated BACKUP_ENCRYPTION_KEY is configured later, older fallback-keyed archives still decrypt
            os.environ["BACKUP_ENCRYPTION_KEY"] = test_key
            db_fb2 = FakeDB({})
            restore(db_fb2, fb_file, key=None)
            assert len(db_fb2.upserted["tickets"]) == 1, (
                "Fallback archive did not restore after BACKUP_ENCRYPTION_KEY was added"
            )
        finally:
            if old_env is not None:
                os.environ["BACKUP_ENCRYPTION_KEY"] = old_env
            else:
                os.environ.pop("BACKUP_ENCRYPTION_KEY", None)
            if old_svc is not None:
                os.environ["SUPABASE_SERVICE_KEY"] = old_svc
            else:
                os.environ.pop("SUPABASE_SERVICE_KEY", None)

    # Test resettle_max3d on historical (>14 days old) multi-hit max3d* tickets
    db_resettle = FakeDB(
        {
            "tickets": [
                {
                    "id": "old_m3",
                    "game": "max3d",
                    "draw_date": "2026-01-10",
                    "pick": {"num": "428"},
                    "stake": 10000,
                },
                {
                    "id": "old_m3pro",
                    "game": "max3dpro",
                    "draw_date": "2026-01-20",
                    "pick": {"a": "488", "b": "601"},
                    "stake": 10000,
                },
                {
                    "id": "unchanged_m3",
                    "game": "max3d",
                    "draw_date": "2026-01-10",
                    "pick": {"num": "999"},
                    "stake": 10000,
                },
                {
                    "id": "other_game",
                    "game": "mega645",
                    "draw_date": "2026-01-10",
                    "pick": {"nums": [1, 2, 3, 4, 5, 6]},
                    "stake": 10000,
                },
            ],
            "settlements": [
                {
                    "ticket_id": "old_m3",
                    "status": "settled",
                    "prize_label": "Giải Ba",
                    "prize_rule": 100_000,
                    "prize_after_tax": 100_000,
                    "draw_status": "verified",
                },
                {
                    "ticket_id": "old_m3pro",
                    "status": "settled",
                    "prize_label": "Giải Đặc biệt",
                    "prize_rule": 2_000_000_000,
                    "prize_after_tax": 1_801_000_000,
                    "draw_status": "verified",
                },
                {
                    "ticket_id": "unchanged_m3",
                    "status": "settled",
                    "prize_label": "Không trúng",
                    "prize_rule": 0,
                    "prize_after_tax": 0,
                    "draw_status": "verified",
                },
            ],
            "draws": [
                {
                    "game": "max3d",
                    "draw_id": 3,
                    "draw_date": "2026-01-10",
                    "numbers": ["001", "002"] + ["100"] * 4 + ["200"] * 6 + ["428", "428"] + ["300"] * 6,
                    "status": "verified",
                },
                {
                    "game": "max3dpro",
                    "draw_id": 678,
                    "draw_date": "2026-01-20",
                    "numbers": ["488", "601"] + [f"{k:03d}" for k in range(100, 118)],
                    "status": "verified",
                },
            ],
        }
    )
    updated = resettle_max3d(db_resettle)
    by_id = {r["ticket_id"]: r for r in updated}
    assert set(by_id) == {"old_m3", "old_m3pro"}, f"Expected only changed max3d* rows, got {set(by_id)}"
    assert by_id["old_m3"]["prize_label"] == "Giải Ba (x2)" and by_id["old_m3"]["prize_rule"] == 200_000
    assert (
        by_id["old_m3pro"]["prize_label"] == "Giải Đặc biệt (+3 giải)"
        and by_id["old_m3pro"]["prize_rule"] == 2_001_200_000
        and by_id["old_m3pro"]["prize_after_tax"] == _crawl()[2](2_001_200_000, "2026-01-20")
    )

    # V2 scrypt header check, unchanged hash skip, strict base64 rejection, deploy_check error safety, prune_sync_runs, and secret masking
    assert blob.startswith(ENC_MAGIC_V2)
    with tempfile.TemporaryDirectory() as tmp2:
        f1 = os.path.join(tmp2, "b.tar.gz.enc")
        db_s2 = FakeDB(sample_data)
        backup(db_s2, f1, key="my-human-passphrase")
        mtime1 = os.path.getmtime(f1)
        backup(db_s2, f1, key="my-human-passphrase")
        assert os.path.getmtime(f1) == mtime1, "Unchanged data must not rewrite backup file"
        # Wrong passphrase raises ValueError
        try:
            restore(FakeDB({}), f1, key="wrong-passphrase")
            raise AssertionError("Wrong passphrase should raise")
        except ValueError:
            pass
    # Base64 validation: non-base64 string is treated as passphrase (raw material)
    assert get_backup_key("not!!base64!!") != hashlib.sha256(b"notbase64").digest()
    # V1 archive backward-compatible decryption
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    v1_key = bytes.fromhex(test_key)
    v1_nonce = os.urandom(12)
    v1_blob = ENC_MAGIC_V1 + v1_nonce + AESGCM(v1_key).encrypt(v1_nonce, b"v1-payload", None)
    assert decrypt_archive(v1_blob, v1_key) == b"v1-payload"
    # deploy_check handles unreachable network safely without unhandled traceback
    assert (
        deploy_check(
            "https://example.invalid",
            "abcdef1234567",
            1000,
            now=999999,
            fetch=lambda _: (_ for _ in ()).throw(OSError("timeout")),
        )
        is False
    )
    # prune_sync_runs deletes old runs/alerts while preserving the latest sync_run
    deleted_calls = []

    class FakePruneDB:
        def get(self, table, params):
            return [{"id": 99, "ran_at": "2026-12-15T00:00:00+00:00"}]

        def delete(self, table, params):
            deleted_calls.append((table, params))

    prune_sync_runs(FakePruneDB(), now=datetime.datetime(2026, 12, 15, tzinfo=datetime.timezone.utc))
    assert any(t == "sync_runs" and p.get("id") == "neq.99" for t, p in deleted_calls), deleted_calls
    assert any(t == "alert_log" for t, _ in deleted_calls), deleted_calls
    # crawl_failed masks VAPID_PRIVATE_KEY & BACKUP_ENCRYPTION_KEY
    old_vapid = os.environ.get("VAPID_PRIVATE_KEY")
    old_bk = os.environ.get("BACKUP_ENCRYPTION_KEY")
    old_resend = os.environ.pop("RESEND_API_KEY", None)
    os.environ["VAPID_PRIVATE_KEY"] = "secret-vapid-xyz"
    os.environ["BACKUP_ENCRYPTION_KEY"] = "secret-bk-xyz"
    try:
        with tempfile.NamedTemporaryFile("w", delete=False) as tf:
            tf.write("err secret-vapid-xyz and secret-bk-xyz\n")
            log_path = tf.name
        try:
            masked_body = crawl_failed("https://ci/run/1", [log_path])
            assert "secret-vapid-xyz" not in masked_body and "<VAPID_PRIVATE_KEY>" in masked_body
            assert "secret-bk-xyz" not in masked_body and "<BACKUP_ENCRYPTION_KEY>" in masked_body
        finally:
            os.unlink(log_path)
    finally:
        if old_vapid is not None:
            os.environ["VAPID_PRIVATE_KEY"] = old_vapid
        else:
            os.environ.pop("VAPID_PRIVATE_KEY", None)
        if old_bk is not None:
            os.environ["BACKUP_ENCRYPTION_KEY"] = old_bk
        else:
            os.environ.pop("BACKUP_ENCRYPTION_KEY", None)
        if old_resend is not None:
            os.environ["RESEND_API_KEY"] = old_resend

    print("maintain selftest OK")


if __name__ == "__main__":
    if "--selftest" in sys.argv or (len(sys.argv) > 1 and sys.argv[1] == "--selftest"):
        selftest()
        sys.exit(0)
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "crawl-failed":
        crawl_failed(sys.argv[2], sys.argv[3:])
        sys.exit(0)
    if cmd == "deploy-check":
        deploy_check(sys.argv[2], sys.argv[3], int(sys.argv[4]))
        sys.exit(0)  # it emails; the crawl run stays green
    if cmd not in ("watchdog", "backup", "restore", "resettle-max3d", "prune-runs"):
        sys.exit(__doc__)
    Supa, _, _, require_supa_env, _ = _crawl()
    supa_url, supa_key = require_supa_env(f"python crawler/maintain.py {cmd}")
    db = Supa(supa_url, supa_key)
    if cmd == "watchdog":
        sys.exit(0 if watchdog(db) else 1)
    elif cmd == "prune-runs":
        prune_sync_runs(db)
    elif cmd == "resettle-max3d":
        resettle_max3d(db)
    elif cmd == "backup":
        if len(sys.argv) < 3:
            sys.exit("Usage: python crawler/maintain.py backup TARGET")
        backup(db, sys.argv[2])
    elif cmd == "restore":
        if len(sys.argv) < 3:
            sys.exit("Usage: python crawler/maintain.py restore SRC")
        restore(db, sys.argv[2])
