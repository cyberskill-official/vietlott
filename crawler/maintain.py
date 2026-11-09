#!/usr/bin/env python3
"""Maintenance (handoff M5). Env: SUPABASE_URL, SUPABASE_SERVICE_KEY; optional RESEND_API_KEY, RESEND_FROM, NOTIFY_EMAIL.
  python crawler/maintain.py watchdog        exit 1 (and email) when the last successful crawl is older than 36 h
  python crawler/maintain.py backup DIR      dump the data that cannot be re-crawled (settings and their history, tickets, settlements, profiles, reactions, manual results) to DIR/*.json
  python crawler/maintain.py restore DIR     upsert those files back (service key: bypasses RLS, so past tickets restore too)
  python crawler/maintain.py crawl-failed RUN_URL LOG...   email the end of each log (crawl.yml runs it when a step fails)
  python crawler/maintain.py deploy-check SITE SHA COMMITTED_AT   email when SITE/version is not main's head an hour after its commit
Draws are not backed up: data/*.csv + crawler/seed.py + crawl.py rebuild them from public mirrors."""
import datetime, json, os, sys
import requests
from crawl import Supa, VN

STALE_HOURS = 36  # crawls run 3x/day; 36 h = ~4 missed runs in a row, caught by the daily watchdog within ~2 days
TABLES = {  # file -> (table, filters, order, on_conflict); restore order matters (settlements reference tickets)
    'settings': ('settings', {}, 'owner', 'owner'),
    'settings_history': ('settings_history', {}, 'owner,effective_from', 'owner,effective_from'),
    'tickets': ('tickets', {}, 'id', 'id'),
    'settlements': ('settlements', {}, 'ticket_id', 'ticket_id'),
    # handoff 2: nicknames, 🎉
    'profiles': ('profiles', {}, 'owner', 'owner'),
    'reactions': ('reactions', {}, 'key,owner', 'key,owner'),
    'manual_sources': ('draw_sources', {'source': 'in.(official:vietlott.vn,official:vietlott-sms,manual,press)'}, 'game,draw_id,source', 'game,draw_id,source'),  # html:* rows are re-crawlable (backfill.py)
}


# Columns dropped since older backups were taken (Hội, the fee and cap settings): left out on restore, or the upsert fails.
GONE = {'tickets': ('pool_id',), 'settings': ('fee_pct', 'jackpot_cap')}


def email(subject, body):
    key, to = os.environ.get('RESEND_API_KEY'), os.environ.get('NOTIFY_EMAIL')
    if not (key and to): return print('email skipped (no RESEND_API_KEY/NOTIFY_EMAIL)')
    r = requests.post('https://api.resend.com/emails', timeout=30, headers={'Authorization': f'Bearer {key}'}, json={
        'from': os.environ.get('RESEND_FROM') or 'Vietlott Fortune <onboarding@resend.dev>', 'to': [to], 'subject': subject, 'text': body})
    print(f'email {r.status_code} {r.text[:200]}')


def watchdog(db, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    rows = db.get('sync_runs', {'select': 'id,ran_at', 'order': 'id.desc', 'limit': 1})
    last = datetime.datetime.fromisoformat(rows[0]['ran_at']) if rows else None
    age = (now - last).total_seconds() / 3600 if last else float('inf')
    print(f'last sync {last} ({age:.1f} h ago)')
    if age <= STALE_HOURS: return True
    since = last.astimezone(VN).strftime('%d/%m %H:%M') if last else 'chưa bao giờ'
    email('Vietlott Fortune: crawler không chạy được', f'Lần đồng bộ thành công gần nhất: {since} ({age:.0f} giờ trước).\n'
          'Xem GitHub Actions: https://github.com/cyberskill-official/vietlott/actions\nTrong lúc này kết quả và quyết toán vé không được cập nhật.')
    return False


def crawl_failed(run_url, logs):
    """A failed crawl means tickets are not settled: say so the same evening, not when the 36 h watchdog trips.
    Mails the last 25 lines of each log, with the secrets in the environment masked (a file written by tee is not masked)."""
    parts = []
    for p in logs:
        if os.path.exists(p):
            with open(p, errors='replace') as f: parts.append(f'--- {os.path.basename(p)}\n' + '\n'.join(f.read().splitlines()[-25:]))
    text = '\n\n'.join(parts) or '(không có log: lỗi xảy ra trước bước crawl)'
    for k in ('SUPABASE_SERVICE_KEY', 'RESEND_API_KEY', 'SUPABASE_URL'):
        if os.environ.get(k): text = text.replace(os.environ[k], f'<{k}>')
    body = f'Lần chạy: {run_url}\nVé đã quay chưa được tính kết quả cho tới khi lỗi được sửa; lần chạy kế tiếp sẽ thử lại.\n\n{text}'
    email('Vietlott Fortune: lần cập nhật kết quả bị lỗi', body)
    return body


def deploy_check(site, sha, committed_at, now=None, fetch=None):
    """Vercel twice skipped deploying a merge to main without a word. An hour after main's head was committed, the site's
    /version must report it; otherwise email how to fix it. Returns True when in sync (or too early, or not reported)."""
    now = now if now is not None else datetime.datetime.now(datetime.timezone.utc).timestamp()
    if now - committed_at < 3600: print('main is under 1 h old: the deploy may still be running'); return True
    live = (fetch or (lambda u: requests.get(u, timeout=30).json()))(site.rstrip('/') + '/version').get('commit')
    print(f'live {live}, main {sha}')
    if not live: print('the site reports no commit (VERCEL_GIT_COMMIT_SHA unset): cannot check'); return True
    if live == sha: return True
    email('Vietlott Fortune: Vercel chưa deploy bản mới nhất', f'{site} đang chạy commit {live[:7]}, nhưng main đã ở {sha[:7]} hơn 1 giờ.\n'
          'Cách sửa: Vercel → project vietlott → Deployments → Redeploy bản mới nhất của main, hoặc đẩy một commit rỗng lên main:\n'
          '  git commit --allow-empty -m "Retrigger Vercel deploy" && git push origin main')
    return False


def backup(db, out):
    os.makedirs(out, exist_ok=True)
    for name, (table, flt, order, _) in TABLES.items():
        rows = db.get_all(table, {'select': '*', **flt}, order)
        with open(os.path.join(out, f'{name}.json'), 'w') as f: json.dump(rows, f, ensure_ascii=False, indent=1, sort_keys=True)
        print(f'{name}: {len(rows)} rows')


def restore(db, src):
    for name, (table, _, _, conflict) in TABLES.items():
        path = os.path.join(src, f'{name}.json')
        if not os.path.exists(path): print(f'{name}: no file (older backup), skipped'); continue
        with open(path) as f: rows = [{k: v for k, v in r.items() if k not in GONE.get(name, ())} for r in json.load(f)]
        db.upsert(table, rows, conflict); print(f'{name}: {len(rows)} rows upserted')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'crawl-failed': crawl_failed(sys.argv[2], sys.argv[3:]); sys.exit(0)
    if cmd == 'deploy-check': deploy_check(sys.argv[2], sys.argv[3], int(sys.argv[4])); sys.exit(0)  # it emails; the crawl run stays green
    db = Supa(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_KEY'])
    if cmd == 'watchdog': sys.exit(0 if watchdog(db) else 1)
    elif cmd == 'backup': backup(db, sys.argv[2])
    elif cmd == 'restore': restore(db, sys.argv[2])
    else: sys.exit(__doc__)
