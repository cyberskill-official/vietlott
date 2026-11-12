"""Daily buying reminder by web push: at each player's buying time minus their "Nhắc trước … phút" (Thiết lập), to every
device they turned notifications on for; and "Bạn đã mua chưa?" 45 minutes after the buying time when no ticket of that
day is recorded yet. Also runs crawl.run(db) when any bought ticket drawn in the last 12 h is still unsettled, so Bingo18
and daytime tickets settle within ≤ 15 minutes of their draw. Run every 15 minutes by .github/workflows/remind.yml.
Skips players on a break. Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, VAPID_PRIVATE_KEY (optional RESEND_API_KEY, RESEND_FROM).
Run: python crawler/remind.py [--selftest]"""

import datetime, sys
from crawl import VN, Supa, push, require_supa_env, run as run_crawl

SLOT = 15  # minutes between runs
NUDGE = 45  # minutes after the buying time for "Bạn đã mua chưa?"


def due(settings, now, bought=frozenset()):
    """Pure: {owner: [text]} for players whose reminder time today, or nudge time if they have no ticket of today yet
    (bought: owners with one), falls in the 15-minute window starting at `now`'s slot."""
    start = now.replace(minute=now.minute // SLOT * SLOT, second=0, microsecond=0)
    end = start + datetime.timedelta(minutes=SLOT)
    today = now.date().isoformat()
    out = {}
    for r in settings:
        if (r.get("pause_until") or "") > today or not r.get("buy_time"):
            continue
        h, m = (int(x) for x in str(r["buy_time"])[:5].split(":"))
        buy = now.replace(hour=h, minute=m, second=0, microsecond=0)
        if start <= buy - datetime.timedelta(minutes=r.get("reminder_min") or 0) < end:
            out[r["owner"]] = [
                f"Đến giờ mua vé hôm nay ({h:02d}:{m:02d}). Mở Vietlott Fortune để xem vé cần mua và bấm “Tôi đã mua”."
            ]
        elif r["owner"] not in bought and start <= buy + datetime.timedelta(minutes=NUDGE) < end:
            out[r["owner"]] = [
                "Bạn đã mua vé hôm nay chưa? Nếu đã mua, nhớ bấm “Tôi đã mua” để ứng dụng dò kết quả và tính tiền cho bạn."
            ]
    return out


def has_unsettled_due(tickets, now):
    """Pure: True if any ticket drawn in the last 12 h still has no result ('settled', 'provisional' or 'conflict')."""
    cutoff = now - datetime.timedelta(hours=12)
    for t in tickets:
        at = datetime.datetime.fromisoformat(t["draw_at"]).astimezone(VN)
        st = (t.get("settlements") or {}).get("status")
        if cutoff <= at <= now and st not in ("settled", "provisional", "conflict"):
            return True
    return False


def needs_sync(last_ran_at, now):
    """Pure: True if no sync run is recorded or the last sync run was >= 14 minutes ago."""
    if not last_ran_at:
        return True
    return (now - datetime.datetime.fromisoformat(last_ran_at).astimezone(VN)) >= datetime.timedelta(minutes=14)


def selftest():
    s = [
        {"owner": "a", "buy_time": "12:00:00", "reminder_min": 30},
        {"owner": "b", "buy_time": "17:30:00", "reminder_min": 15},
        {"owner": "c", "buy_time": "12:00:00", "reminder_min": 30, "pause_until": "2999-01-01"},
    ]
    at = lambda h, m: datetime.datetime(2026, 11, 10, h, m, tzinfo=VN)
    assert list(due(s, at(11, 31))) == ["a"], due(s, at(11, 31))  # 11:30 slot: a (12:00 − 30); c is on a break
    assert (
        list(due(s, at(17, 15))) == ["b"] and due(s, at(17, 0)) == {}
    )  # 17:15 falls in the 17:15 slot (no longer 15 min early)
    assert (
        due(s, at(12, 45)) == {"a": [due(s, at(12, 45))["a"][0]]}
        and "đã mua vé hôm nay chưa" in due(s, at(12, 45))["a"][0]
    )  # 12:45 nudge
    assert due(s, at(12, 45), frozenset({"a"})) == {}  # a has a ticket today: no nudge
    tk = lambda h, m, st=None: {"draw_at": at(h, m).isoformat(), "settlements": {"status": st} if st else None}
    assert has_unsettled_due([tk(12, 6, "open")], at(12, 30)) and has_unsettled_due([tk(12, 6)], at(12, 30))
    assert not has_unsettled_due([tk(12, 6, "settled"), tk(13, 0, "open")], at(12, 30))  # 13:00 not drawn yet
    assert (
        needs_sync(None, at(12, 30))
        and needs_sync(at(12, 15).isoformat(), at(12, 30))
        and not needs_sync(at(12, 20).isoformat(), at(12, 30))
    )
    print("remind selftest OK")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
        sys.exit()
    supa_url, supa_key = require_supa_env("python crawler/remind.py")
    db = Supa(supa_url, supa_key)
    now = datetime.datetime.now(VN)
    today = now.date().isoformat()
    tickets = db.get(
        "tickets",
        {
            "select": "owner,draw_date,draw_at,settlements:vietlott_settlements(status)",
            "draw_date": f"gte.{(now.date() - datetime.timedelta(days=1)).isoformat()}",
        },
    )
    bought = frozenset(t["owner"] for t in tickets if t["draw_date"] == today)
    new = due(db.get("settings", {"select": "owner,buy_time,reminder_min,pause_until"}), now, bought)
    print(f"{now:%H:%M}: {len(new)} reminder(s)")
    push(db, new)
    last = db.get("sync_runs", {"select": "ran_at", "order": "id.desc", "limit": 1})
    if has_unsettled_due(tickets, now) or needs_sync(last[0].get("ran_at") if last else None, now):
        print("sync due or unsettled ticket(s) past draw time: running crawl")
        run_crawl(db)
