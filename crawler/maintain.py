#!/usr/bin/env python3
"""Maintenance (handoff M5). Env: SUPABASE_URL, SUPABASE_SERVICE_KEY; optional RESEND_API_KEY, RESEND_FROM, NOTIFY_EMAIL.
  python crawler/maintain.py watchdog        exit 1 (and email) when the last successful crawl is older than 36 h
  python crawler/maintain.py backup DIR      dump the data that cannot be re-crawled (settings and their history, tickets, settlements, pools and members, profiles, reactions, manual results) to DIR/*.json
  python crawler/maintain.py restore DIR     upsert those files back (service key: bypasses RLS, so past tickets restore too)
Draws are not backed up: data/*.csv + crawler/seed.py + crawl.py rebuild them from public mirrors."""
import datetime, json, os, sys
import requests
from crawl import Supa, VN

STALE_HOURS = 36  # crawls run 3x/day; 36 h = ~4 missed runs in a row, caught by the daily watchdog within ~2 days
TABLES = {  # file -> (table, filters, order, on_conflict); restore order matters (tickets reference pools, settlements reference tickets)
    'settings': ('settings', {}, 'owner', 'owner'),
    'settings_history': ('settings_history', {}, 'owner,effective_from', 'owner,effective_from'),
    'pools': ('pools', {}, 'id', 'id'),
    'tickets': ('tickets', {}, 'id', 'id'),
    'settlements': ('settlements', {}, 'ticket_id', 'ticket_id'),
    # handoff 2: nicknames, pool membership, 🎉
    'profiles': ('profiles', {}, 'owner', 'owner'),
    'pool_members': ('pool_members', {}, 'pool_id,owner', 'pool_id,owner'),
    'reactions': ('reactions', {}, 'key,owner', 'key,owner'),
    'manual_sources': ('draw_sources', {'source': 'in.(official:vietlott.vn,official:vietlott-sms,manual,press)'}, 'game,draw_id,source', 'game,draw_id,source'),  # html:* rows are re-crawlable (backfill.py)
}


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
        with open(path) as f: rows = json.load(f)
        db.upsert(table, rows, conflict); print(f'{name}: {len(rows)} rows upserted')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    db = Supa(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_KEY'])
    if cmd == 'watchdog': sys.exit(0 if watchdog(db) else 1)
    elif cmd == 'backup': backup(db, sys.argv[2])
    elif cmd == 'restore': restore(db, sys.argv[2])
    else: sys.exit(__doc__)
