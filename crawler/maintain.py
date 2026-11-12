#!/usr/bin/env python3
"""Maintenance. Env: SUPABASE_URL, SUPABASE_SERVICE_KEY; optional RESEND_API_KEY, RESEND_FROM, NOTIFY_EMAIL, BACKUP_ENCRYPTION_KEY.
  python crawler/maintain.py watchdog        exit 1 (and email) when the last successful crawl is older than 36 h
  python crawler/maintain.py backup TARGET   dump data that cannot be re-crawled, compress and encrypt with AES-256-GCM to TARGET/*.tar.gz.enc
  python crawler/maintain.py restore SRC     decrypt and upsert those files back (service key: bypasses RLS, so past tickets restore too)
  python crawler/maintain.py crawl-failed RUN_URL LOG...   email the end of each log (crawl.yml runs it when a step fails)
  python crawler/maintain.py deploy-check SITE SHA COMMITTED_AT   email when SITE/version is not main's head an hour after its commit
  python crawler/maintain.py resettle-max3d  re-settle all historical max3d/max3dplus/max3dpro tickets (including > 14 days old)
  python crawler/maintain.py --selftest      run offline unit tests for backup encryption, decryption, and integrity checks
Draws are not backed up: crawler/backfill.py + crawl.py rebuild them from the online web sources."""

import base64, collections, datetime, glob, hashlib, hmac, io, json, os, sys, tarfile, tempfile
import requests
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from crawl import Supa, VN, after_tax, require_supa_env, settle

STALE_HOURS = 36  # crawls run 3x/day; 36 h = ~4 missed runs in a row, caught by the daily watchdog within ~2 days
TABLES = {  # file -> (table, filters, order, on_conflict); restore order matters (settlements reference tickets)
    "settings": ("settings", {}, "owner", "owner"),
    "settings_history": ("settings_history", {}, "owner,effective_from", "owner,effective_from"),
    "tickets": ("tickets", {}, "id", "id"),
    "settlements": ("settlements", {}, "ticket_id", "ticket_id"),
    # nicknames, 🎉
    "profiles": ("profiles", {}, "owner", "owner"),
    "reactions": ("reactions", {}, "key,owner", "key,owner"),
    "favorite_picks": ("favorite_picks", {}, "owner,created_at", "id"),
    "manual_sources": (
        "draw_sources",
        {"source": "in.(official:vietlott.vn,official:vietlott-sms,manual,press)"},
        "game,draw_id,source",
        "game,draw_id,source",
    ),  # html:* rows are re-crawlable (backfill.py)
}

ENC_MAGIC = b"VTLOTT_ENC_GCM_1"
DEFAULT_ARCHIVE_NAME = "backup.tar.gz.enc"

# Columns dropped since older backups were taken (Hội, the fee and cap settings): left out on restore, or the upsert fails.
GONE = {"tickets": ("pool_id",), "settings": ("jackpot_cap",)}


def derive_fallback_backup_key(service_key: str) -> bytes:
    """Derive a domain-separated 256-bit AES-GCM key via HMAC-SHA256 when BACKUP_ENCRYPTION_KEY is unset."""
    return hmac.new(service_key.strip().encode("utf-8"), b"vietlott-backup-aes256gcm-v1", hashlib.sha256).digest()


def get_backup_key(key=None) -> bytes:
    """Load and parse the 256-bit encryption key from parameter or BACKUP_ENCRYPTION_KEY env var.
    Falls back to domain-separated HMAC-SHA256(SUPABASE_SERVICE_KEY) when BACKUP_ENCRYPTION_KEY is unset in CI."""
    key_val = key if key is not None else os.environ.get("BACKUP_ENCRYPTION_KEY")
    if key is None and (not key_val or (isinstance(key_val, str) and not key_val.strip())):
        svc = os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
        if svc:
            print(
                "WARNING: BACKUP_ENCRYPTION_KEY is unset; deriving AES-256-GCM backup key via HMAC-SHA256 from SUPABASE_SERVICE_KEY"
            )
            return derive_fallback_backup_key(svc)
    if not key_val:
        raise ValueError("BACKUP_ENCRYPTION_KEY is required but unset")
    if isinstance(key_val, bytes):
        if len(key_val) == 32:
            return key_val
        key_val = key_val.decode("utf-8", errors="replace")
    key_val = key_val.strip()
    if not key_val:
        raise ValueError("BACKUP_ENCRYPTION_KEY cannot be empty")
    if len(key_val) == 64:
        try:
            return bytes.fromhex(key_val)
        except ValueError:
            pass
    try:
        decoded = base64.b64decode(key_val)
        if len(decoded) == 32:
            return decoded
    except Exception:
        pass
    raw = key_val.encode("utf-8")
    if len(raw) == 32:
        return raw
    return hashlib.sha256(raw).digest()


def create_archive(tables_data: dict) -> bytes:
    """Pack table records into a compressed tar.gz archive in memory."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name, rows in tables_data.items():
            payload = json.dumps(rows, ensure_ascii=False, indent=1, sort_keys=True).encode("utf-8")
            ti = tarfile.TarInfo(name=f"{name}.json")
            ti.size = len(payload)
            ti.mtime = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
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
    """Encrypt compressed archive with authenticated AES-256-GCM.
    Prepends magic header and 12-byte random nonce to ciphertext (with 16-byte tag)."""
    nonce = os.urandom(12)
    aesgcm = AESGCM(key)
    ciphertext = aesgcm.encrypt(nonce, plain_data, None)
    return ENC_MAGIC + nonce + ciphertext


def decrypt_archive(encrypted_blob: bytes, key: bytes) -> bytes:
    """Decrypt and verify authenticated AES-256-GCM archive blob.
    Raises ValueError on invalid key or corrupted ciphertext."""
    if encrypted_blob.startswith(ENC_MAGIC):
        header_len = len(ENC_MAGIC)
        if len(encrypted_blob) < header_len + 12 + 16:
            raise ValueError("Corrupted backup archive: payload too short")
        nonce = encrypted_blob[header_len : header_len + 12]
        ciphertext = encrypted_blob[header_len + 12 :]
    elif len(encrypted_blob) >= 28:
        nonce = encrypted_blob[:12]
        ciphertext = encrypted_blob[12:]
    else:
        raise ValueError("Corrupted backup archive: payload too short")

    aesgcm = AESGCM(key)
    try:
        return aesgcm.decrypt(nonce, ciphertext, None)
    except InvalidTag as e:
        raise ValueError("Decryption failed: invalid key or corrupted ciphertext") from e


def email(subject, body):
    key, to = os.environ.get("RESEND_API_KEY"), os.environ.get("NOTIFY_EMAIL")
    if not (key and to):
        return print("email skipped (no RESEND_API_KEY/NOTIFY_EMAIL)")
    r = requests.post(
        "https://api.resend.com/emails",
        timeout=30,
        headers={"Authorization": f"Bearer {key}"},
        json={
            "from": os.environ.get("RESEND_FROM") or "Vietlott Fortune <onboarding@resend.dev>",
            "to": [to],
            "subject": subject,
            "text": body,
        },
    )
    print(f"email {r.status_code} {r.text[:200]}")


def watchdog(db, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    rows = db.get("sync_runs", {"select": "id,ran_at", "order": "id.desc", "limit": 1})
    last = datetime.datetime.fromisoformat(rows[0]["ran_at"]) if rows else None
    age = (now - last).total_seconds() / 3600 if last else float("inf")
    print(f"last sync {last} ({age:.1f} h ago)")
    if age <= STALE_HOURS:
        return True
    since = last.astimezone(VN).strftime("%d/%m %H:%M") if last else "chưa bao giờ"
    email(
        "Vietlott Fortune: crawler không chạy được",
        f"Lần đồng bộ thành công gần nhất: {since} ({age:.0f} giờ trước).\n"
        "Xem GitHub Actions: https://github.com/cyberskill-official/vietlott/actions\nTrong lúc này kết quả và quyết toán vé không được cập nhật.",
    )
    return False


def crawl_failed(run_url, logs):
    """A failed crawl means tickets are not settled: say so the same evening, not when the 36 h watchdog trips.
    Mails the last 25 lines of each log, with the secrets in the environment masked (a file written by tee is not masked)."""
    parts = []
    for p in logs:
        if os.path.exists(p):
            with open(p, errors="replace") as f:
                parts.append(f"--- {os.path.basename(p)}\n" + "\n".join(f.read().splitlines()[-25:]))
    text = "\n\n".join(parts) or "(không có log: lỗi xảy ra trước bước crawl)"
    for k in ("SUPABASE_SERVICE_KEY", "RESEND_API_KEY", "SUPABASE_URL"):
        if os.environ.get(k):
            text = text.replace(os.environ[k], f"<{k}>")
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
    live = (fetch or (lambda u: requests.get(u, timeout=30).json()))(site.rstrip("/") + "/version").get("commit")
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


OPTIONAL_TABLES = {"favorite_picks"}


def backup(db, out, key=None):
    key_bytes = get_backup_key(key)
    tables_data = {}
    for name, (table, flt, order, _) in TABLES.items():
        try:
            rows = db.get_all(table, {"select": "*", **flt}, order)
        except requests.HTTPError as e:
            if name in OPTIONAL_TABLES and e.response is not None and e.response.status_code == 404:
                print(f"{name}: table missing in PostgREST (404), skipped")
                continue
            raise
        tables_data[name] = rows
        print(f"{name}: {len(rows)} rows")

    tar_gz = create_archive(tables_data)
    encrypted_blob = encrypt_archive(tar_gz, key_bytes)

    if out.endswith(".tar.gz.enc"):
        dest_dir = os.path.dirname(out)
        if dest_dir:
            os.makedirs(dest_dir, exist_ok=True)
        dest_file = out
    else:
        os.makedirs(out, exist_ok=True)
        dest_file = os.path.join(out, DEFAULT_ARCHIVE_NAME)

    with open(dest_file, "wb") as f:
        f.write(encrypted_blob)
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
        key_bytes = get_backup_key(key)
        with open(archive_path, "rb") as f:
            blob = f.read()
        try:
            tar_gz = decrypt_archive(blob, key_bytes)
        except ValueError:
            svc = os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
            if key is None and os.environ.get("BACKUP_ENCRYPTION_KEY", "").strip() and svc:
                tar_gz = decrypt_archive(blob, derive_fallback_backup_key(svc))
            else:
                raise
        tables_data = extract_archive(tar_gz)
        for name, (table, _, _, conflict) in TABLES.items():
            if name not in tables_data:
                print(f"{name}: no file (older backup), skipped")
                continue
            rows = [{k: v for k, v in r.items() if k not in GONE.get(name, ())} for r in tables_data[name]]
            db.upsert(table, rows, conflict)
            print(f"{name}: {len(rows)} rows upserted")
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
            db.upsert(table, rows, conflict)
            print(f"{name}: {len(rows)} rows upserted")
        return

    raise FileNotFoundError(f"Backup archive or directory not found: {src}")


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
        and by_id["old_m3pro"]["prize_after_tax"] == after_tax(2_001_200_000, "2026-01-20")
    )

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
    if cmd not in ("watchdog", "backup", "restore", "resettle-max3d"):
        sys.exit(__doc__)
    supa_url, supa_key = require_supa_env(f"python crawler/maintain.py {cmd}")
    db = Supa(supa_url, supa_key)
    if cmd == "watchdog":
        sys.exit(0 if watchdog(db) else 1)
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
