"""Daily buying reminder by web push: at each player's buying time minus their "Nhắc trước … phút" (Thiết lập), to every
device they turned notifications on for. Run every 30 minutes by .github/workflows/remind.yml, so a reminder lands within
the half hour it falls in. Skips players on a break. Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, VAPID_PRIVATE_KEY.
Run: python crawler/remind.py [--selftest]"""
import datetime, os, sys
from crawl import VN, Supa, push

SLOT = 30  # minutes between runs


def due(settings, now):
    """Pure: {owner: [text]} for players whose reminder time today falls in the half hour starting at `now`'s slot."""
    start = now.replace(minute=now.minute // SLOT * SLOT, second=0, microsecond=0); end = start + datetime.timedelta(minutes=SLOT)
    today = now.date().isoformat(); out = {}
    for r in settings:
        if (r.get('pause_until') or '') > today or not r.get('buy_time'): continue
        h, m = (int(x) for x in str(r['buy_time'])[:5].split(':'))
        buy = now.replace(hour=h, minute=m, second=0, microsecond=0)
        if start <= buy - datetime.timedelta(minutes=r.get('reminder_min') or 0) < end:
            out[r['owner']] = [f'Đến giờ mua vé hôm nay ({h:02d}:{m:02d}). Mở Vietlott Fortune để xem vé cần mua và bấm “Tôi đã mua”.']
    return out


def selftest():
    s = [{'owner': 'a', 'buy_time': '12:00:00', 'reminder_min': 30}, {'owner': 'b', 'buy_time': '17:30:00', 'reminder_min': 15},
         {'owner': 'c', 'buy_time': '12:00:00', 'reminder_min': 30, 'pause_until': '2999-01-01'}]
    at = lambda h, m: datetime.datetime(2026, 11, 10, h, m, tzinfo=VN)
    assert list(due(s, at(11, 31))) == ['a'], due(s, at(11, 31))       # 11:30 slot: a (12:00 − 30); c is on a break
    assert list(due(s, at(17, 0))) == ['b'] and due(s, at(12, 0)) == {}  # 17:15 falls in the 17:00 slot
    print('remind selftest OK')


if __name__ == '__main__':
    if '--selftest' in sys.argv: selftest(); sys.exit()
    db = Supa(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_KEY'])
    now = datetime.datetime.now(VN); new = due(db.get('settings', {'select': 'owner,buy_time,reminder_min,pause_until'}), now)
    print(f'{now:%H:%M}: {len(new)} reminder(s)'); push(db, new)
