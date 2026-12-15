"""Daily buying reminder by web push: at each player's buying time minus their "Nhắc trước … phút" (Thiết lập), to every
device they turned notifications on for; and "Bạn đã mua chưa?" 45 minutes after the buying time when no ticket of that
day is recorded yet. Automatically pauses reminders for 7 days after 3 consecutive missed scheduled play days ("Smart Auto-Snooze"),
and attaches 1-tap Web Push snooze actions ("Bỏ qua hôm nay" / "Nghỉ 1 tuần"). Also runs crawl.run(db) when any bought ticket
drawn in the last 12 h is still unsettled.
Run: python crawler/remind.py [--selftest]"""

import datetime
import hashlib
import hmac
import os
import sys
import requests
from crawl import VN, Supa, acquire_crawl_lock, push, release_crawl_lock, require_supa_env, run as run_crawl

SLOT = 15  # minutes between runs
NUDGE = 45  # minutes after the buying time for "Bạn đã mua chưa?"
AUTO_SNOOZE_MISSED_DAYS = 3
AUTO_SNOOZE_PAUSE_DAYS = 7

# Python weekday(): Monday=0 .. Sunday=6
GAME_WEEKDAYS = {
    "power655": {1, 3, 5},  # Tue, Thu, Sat
    "mega645": {2, 4, 6},  # Wed, Fri, Sun
    "max3d": {0, 2, 4},  # Mon, Wed, Fri
    "max3dplus": {0, 2, 4},  # Mon, Wed, Fri
    "max3dpro": {1, 3, 5},  # Tue, Thu, Sat
    "bingo18": {0, 1, 2, 3, 4, 5, 6},
}


def derive_snooze_secret(env=None):
    """Return SNOOZE_SECRET when set, otherwise a domain-separated HMAC-SHA256 derived from the service key
    (matches lib/snooze_token.ts deriveSnoozeSecret)."""
    env = env if env is not None else os.environ
    explicit = (env.get("SNOOZE_SECRET") or "").strip()
    if explicit:
        return explicit
    svc = (env.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_SERVICE_KEY") or "").strip()
    if not svc:
        return ""
    return hmac.new(svc.encode("utf-8"), b"vf-snooze-v1", hashlib.sha256).hexdigest()


def _clamp_reminder_min(val):
    try:
        return max(0, min(1440, int(val or 0)))
    except (TypeError, ValueError):
        return 0


def sign_snooze_token(owner, days, exp_sec, secret):
    """HMAC-SHA256 snooze token matching lib/snooze_token.ts (`owner.days.expSec.hexSig`)."""
    clean_owner = str(owner).strip()
    payload = f"{clean_owner}.{int(days)}.{int(exp_sec)}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def build_push_actions(owner, now, secret):
    """Builds Web Push action buttons and signed /api/snooze URLs for 1-tap notification snoozing."""
    exp_sec = int((now + datetime.timedelta(days=3)).timestamp())
    actions = [
        {"action": "skip_today", "title": "Bỏ qua hôm nay"},
        {"action": "snooze_7d", "title": "Nghỉ 1 tuần"},
    ]
    if not secret:
        return {"actions": actions, "snoozeUrls": None}
    return {
        "actions": actions,
        "snoozeUrls": {
            "skip_today": f"/api/snooze?token={sign_snooze_token(owner, 1, exp_sec, secret)}",
            "snooze_7d": f"/api/snooze?token={sign_snooze_token(owner, 7, exp_sec, secret)}",
        },
    }


def scheduled_weekdays_for_plan(plan):
    """Returns the set of Python weekdays (0=Mon..6=Sun) that have regular recurring draws in `plan`."""
    if not isinstance(plan, dict) or not plan:
        return {0, 1, 2, 3, 4, 5, 6}
    has_fixed = any(
        isinstance(plan.get(fg), dict) and plan[fg].get("on") for fg in ("bingo18", "max3d", "max3dplus", "max3dpro")
    )
    days = set()
    for g, gp in plan.items():
        if not isinstance(gp, dict) or not gp.get("on"):
            continue
        if g == "lotto535":
            # Jackpot-only mode (no fixed-prize floor) buys Lotto 5/35 every day unless explicitly split-only (`everyDraw: False`)
            if gp.get("everyDraw") is True or (not has_fixed and gp.get("everyDraw") is not False):
                days.update({0, 1, 2, 3, 4, 5, 6})
        elif g in GAME_WEEKDAYS:
            days.update(GAME_WEEKDAYS[g])
    return days


def auto_snooze_inactive(settings, tickets, now, missed_threshold=AUTO_SNOOZE_MISSED_DAYS):
    """Pure: checks players in their primary reminder slot. If they missed `missed_threshold` consecutive
    scheduled play days strictly before today (with no recent pause or plan update in between) and recorded 0 tickets,
    returns ({owner: pause_until_iso}, {owner: [polite_notice]})."""
    start = now.replace(minute=now.minute // SLOT * SLOT, second=0, microsecond=0)
    end = start + datetime.timedelta(minutes=SLOT)
    today_date = now.date()
    today = today_date.isoformat()

    ticket_dates_by_owner = {}
    for t in tickets:
        ow = t.get("owner")
        dd = str(t.get("draw_date") or "")[:10]
        if ow and dd:
            ticket_dates_by_owner.setdefault(ow, set()).add(dd)

    snooze_updates = {}
    snooze_notices = {}
    pause_until_target = (today_date + datetime.timedelta(days=AUTO_SNOOZE_PAUSE_DAYS)).isoformat()

    for r in settings:
        owner = r.get("owner")
        if not owner or (r.get("pause_until") or "") > today or not r.get("buy_time"):
            continue
        h, m = (int(x) for x in str(r["buy_time"])[:5].split(":"))
        buy = now.replace(hour=h, minute=m, second=0, microsecond=0)
        rem_min = _clamp_reminder_min(r.get("reminder_min"))
        if not (start <= buy - datetime.timedelta(minutes=rem_min) < end):
            continue

        weekdays = scheduled_weekdays_for_plan(r.get("plan"))
        if not weekdays:
            continue

        # Grace floor: do not count days before start_date, previous pause_until, or last settings update
        floor_str = "1970-01-01"
        for field in ("start_date", "pause_until"):
            val = str(r.get(field) or "")[:10]
            if len(val) == 10 and val > floor_str:
                floor_str = val
        updated_raw = r.get("updated_at")
        if updated_raw:
            try:
                upd_vn = datetime.datetime.fromisoformat(str(updated_raw)).astimezone(VN).date().isoformat()
                if upd_vn > floor_str:
                    floor_str = upd_vn
            except ValueError:
                pass

        owner_dates = ticket_dates_by_owner.get(owner, set())
        if today in owner_dates:
            continue

        scheduled_past = []
        for back in range(1, 22):
            cand = today_date - datetime.timedelta(days=back)
            cand_str = cand.isoformat()
            if cand_str < floor_str:
                break
            if cand.weekday() in weekdays:
                scheduled_past.append(cand_str)
                if len(scheduled_past) >= missed_threshold:
                    break

        if len(scheduled_past) < missed_threshold:
            continue

        earliest = scheduled_past[-1]
        if any(d >= earliest for d in owner_dates):
            continue

        snooze_updates[owner] = pause_until_target
        snooze_notices[owner] = [
            "Tạm ngưng nhắc mua vé 1 tuần vì bạn bận 3 kỳ gần đây. Khi nào bạn ghi vé mới, lịch nhắc sẽ tự bật lại."
        ]

    return snooze_updates, snooze_notices


def due(settings, now, bought=frozenset(), skip_owners=frozenset()):
    """Pure: {owner: [text]} for players whose scheduled plan plays today and whose reminder/nudge time falls in the
    15-minute window starting at `now`'s slot."""
    start = now.replace(minute=now.minute // SLOT * SLOT, second=0, microsecond=0)
    end = start + datetime.timedelta(minutes=SLOT)
    today_date = now.date()
    today = today_date.isoformat()
    wd = today_date.weekday()
    out = {}
    for r in settings:
        owner = r.get("owner")
        if not owner or owner in skip_owners:
            continue
        if (r.get("pause_until") or "") > today or not r.get("buy_time"):
            continue
        if wd not in scheduled_weekdays_for_plan(r.get("plan")):
            continue
        h, m = (int(x) for x in str(r["buy_time"])[:5].split(":"))
        buy = now.replace(hour=h, minute=m, second=0, microsecond=0)
        rem_min = _clamp_reminder_min(r.get("reminder_min"))
        if start <= buy - datetime.timedelta(minutes=rem_min) < end:
            out[owner] = [
                f"Đến giờ mua vé hôm nay ({h:02d}:{m:02d}). Mở Vietlott Fortune để xem vé cần mua và bấm “Tôi đã mua”."
            ]
        elif owner not in bought and start <= buy + datetime.timedelta(minutes=NUDGE) < end:
            out[owner] = [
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
    """Pure: True if no sync run is recorded or the last sync run was >= 180 minutes ago (safety fallback if cron missed)."""
    if not last_ran_at:
        return True
    return (now - datetime.datetime.fromisoformat(last_ran_at).astimezone(VN)) >= datetime.timedelta(minutes=180)


def load_settings_for_remind(db, since_date):
    """Fetches vietlott_settings using only schema.sql columns and enriches recent plan-save timestamps
    from vietlott_settings_history.saved_at so auto-snooze respects recent plan updates without requiring
    an updated_at column on vietlott_settings."""
    rows = db.get_all(
        "settings",
        {"select": "owner,buy_time,reminder_min,pause_until,start_date,plan"},
        order="owner",
    )
    latest_saved = {}
    try:
        hist = db.get_all(
            "settings_history",
            {
                "select": "owner,saved_at,effective_from",
                "saved_at": f"gte.{since_date}",
            },
            order="owner,effective_from",
        )
        for h in hist:
            ow = h.get("owner")
            ts = h.get("saved_at") or h.get("effective_from")
            if ow and ts and str(ts) > str(latest_saved.get(ow, "")):
                latest_saved[ow] = str(ts)
    except requests.HTTPError:
        pass
    out = []
    for r in rows:
        item = dict(r)
        ow = item.get("owner")
        if ow in latest_saved and not item.get("updated_at"):
            item["updated_at"] = latest_saved[ow]
        out.append(item)
    return out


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
        and needs_sync(at(9, 29).isoformat(), at(12, 30))
        and not needs_sync(at(12, 15).isoformat(), at(12, 30))
    )

    # Smart Auto-Snooze, weekday, clamp & HMAC token selftests
    sec1 = derive_snooze_secret({"SUPABASE_SERVICE_KEY": "svc-raw-secret"})
    sec2 = derive_snooze_secret({"SNOOZE_SECRET": "explicit-secret", "SUPABASE_SERVICE_KEY": "svc-raw-secret"})
    assert sec1 and sec1 != "svc-raw-secret" and len(sec1) == 64
    assert sec2 == "explicit-secret"
    tok = sign_snooze_token("usr_123", 7, 1900000000, "sec-key")
    assert tok.startswith("usr_123.7.1900000000.") and len(tok.split(".")[-1]) == 64
    assert scheduled_weekdays_for_plan({"power655": {"on": True}, "lotto535": {"on": True, "everyDraw": False}}) == {
        1,
        3,
        5,
    }
    assert scheduled_weekdays_for_plan({"power655": {"on": True}, "lotto535": {"on": True}}) == {0, 1, 2, 3, 4, 5, 6}
    assert scheduled_weekdays_for_plan({"lotto535": {"on": True, "everyDraw": False}}) == set()
    assert _clamp_reminder_min(-500) == 0 and _clamp_reminder_min(999999) == 1440
    assert (
        due(
            [{"owner": "tue_only", "buy_time": "17:30:00", "reminder_min": 15, "plan": {"power655": {"on": True}}}],
            datetime.datetime(2026, 11, 9, 17, 15, tzinfo=VN),
        )
        == {}
    )

    # 2026-11-10 is Tuesday. Past 3 Power 6/55 days are Sat 11-07, Thu 11-05, Tue 11-03.
    s_auto = [
        {
            "owner": "idle_user",
            "buy_time": "12:00:00",
            "reminder_min": 30,
            "start_date": "2026-10-01",
            "plan": {"power655": {"on": True}},
        },
        {
            "owner": "active_user",
            "buy_time": "12:00:00",
            "reminder_min": 30,
            "start_date": "2026-10-01",
            "plan": {"power655": {"on": True}},
        },
        {
            "owner": "just_resumed",
            "buy_time": "12:00:00",
            "reminder_min": 30,
            "start_date": "2026-10-01",
            "pause_until": "2026-11-09",
            "plan": {"power655": {"on": True}},
        },
    ]
    upd, notices = auto_snooze_inactive(
        s_auto,
        [{"owner": "active_user", "draw_date": "2026-11-07"}],
        at(11, 31),
    )
    assert upd == {"idle_user": "2026-11-17"}, upd
    assert "Tạm ngưng nhắc mua vé 1 tuần" in notices["idle_user"][0]
    assert list(due(s_auto, at(11, 31), skip_owners=frozenset(upd))) == ["active_user", "just_resumed"]

    # Schema-strict DB selftest: vietlott_settings has NO updated_at column in supabase/schema.sql
    valid_settings_cols = {
        "owner",
        "salt",
        "budget",
        "buy_time",
        "email",
        "avoid_popular",
        "start_date",
        "reminder_min",
        "plan",
        "pause_until",
        "fee_pct",
        "jackpot_cap",
        "calendar_token",
    }

    class StrictRemindDb:
        def __init__(self, fail_history=False):
            self.fail_history = fail_history

        def get_all(self, table, params, order=None):
            return self.get(table, params)

        def get(self, table, params):
            sel = {c.strip() for c in str(params.get("select", "")).split(",") if c.strip()}
            if table == "settings":
                bad = sel - valid_settings_cols
                if bad:
                    raise requests.HTTPError(f"400 Bad Request: unknown settings columns {sorted(bad)}")
                return [
                    {
                        "owner": "reconfigured_user",
                        "buy_time": "12:00:00",
                        "reminder_min": 30,
                        "start_date": "2026-10-01",
                        "pause_until": None,
                        "plan": {"power655": {"on": True}},
                    },
                    {
                        "owner": "idle_user",
                        "buy_time": "12:00:00",
                        "reminder_min": 30,
                        "start_date": "2026-10-01",
                        "pause_until": None,
                        "plan": {"power655": {"on": True}},
                    },
                ]
            if table == "settings_history":
                if self.fail_history:
                    raise requests.HTTPError("404 Not Found")
                return [
                    {
                        "owner": "reconfigured_user",
                        "saved_at": "2026-11-09T10:00:00+07:00",
                        "effective_from": "2026-11-09",
                    }
                ]
            raise AssertionError(f"Unexpected table {table}")

    enriched = load_settings_for_remind(StrictRemindDb(), "2026-10-19")
    upd2, _ = auto_snooze_inactive(enriched, [], at(11, 31))
    assert upd2 == {"idle_user": "2026-11-17"}, upd2  # reconfigured_user saved plan on 11-09 -> protected
    fallback_rows = load_settings_for_remind(StrictRemindDb(fail_history=True), "2026-10-19")
    assert len(fallback_rows) == 2

    print("remind selftest OK")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
        sys.exit()
    supa_url, supa_key = require_supa_env("python crawler/remind.py")
    db = Supa(supa_url, supa_key)
    now = datetime.datetime.now(VN)
    today = now.date().isoformat()
    since_22d = (now.date() - datetime.timedelta(days=22)).isoformat()
    tickets = db.get_all(
        "tickets",
        {
            "select": "id,owner,draw_date,draw_at,settlements:vietlott_settlements(status)",
            "draw_date": f"gte.{since_22d}",
        },
        order="id",
    )
    settings_rows = load_settings_for_remind(db, since_22d)
    snooze_updates, snooze_notices = auto_snooze_inactive(settings_rows, tickets, now)
    for owner_id, pause_until_val in snooze_updates.items():
        db.patch(
            "settings",
            {
                "owner": f"eq.{owner_id}",
                "or": f"(pause_until.is.null,pause_until.lte.{pause_until_val})",
            },
            {"pause_until": pause_until_val},
        )
    if snooze_updates:
        print(f"{now:%H:%M}: auto-snoozed {len(snooze_updates)} inactive player(s)")

    bought = frozenset(t["owner"] for t in tickets if t["draw_date"] == today)
    new = due(settings_rows, now, bought, skip_owners=frozenset(snooze_updates))
    slot_key = f"{today}:{now.hour:02d}:{now.minute // SLOT * SLOT:02d}"
    already_sent = set()
    try:
        recent_remind = db.get("alert_log", {"select": "alerts", "kind": "eq.remind", "order": "id.desc", "limit": 20})
        for row in recent_remind:
            al = (row or {}).get("alerts") or {}
            if al.get("slot") == slot_key:
                already_sent.update(al.get("owners") or [])
    except requests.HTTPError as e:
        if e.response is None or e.response.status_code != 404:
            raise
    if already_sent:
        new = {o: v for o, v in new.items() if o not in already_sent}

    snooze_secret = derive_snooze_secret()
    extra_by_owner = {owner_id: build_push_actions(owner_id, now, snooze_secret) for owner_id in new}
    merged_alerts = {**new, **snooze_notices}
    print(f"{now:%H:%M}: {len(new)} reminder(s), {len(snooze_notices)} auto-snooze notice(s)")
    push(db, merged_alerts, extra_by_owner=extra_by_owner, ttl=3600)
    if new:
        try:
            db.upsert("alert_log", [{"kind": "remind", "alerts": {"slot": slot_key, "owners": sorted(new)}}], "id")
        except requests.HTTPError as e:
            if e.response is None or e.response.status_code != 404:
                raise
    recent_tickets = [
        t for t in tickets if str(t.get("draw_date") or "") >= (now.date() - datetime.timedelta(days=1)).isoformat()
    ]
    last = db.get("sync_runs", {"select": "ran_at", "order": "id.desc", "limit": 1})
    if has_unsettled_due(recent_tickets, now) or needs_sync(last[0].get("ran_at") if last else None, now):
        holder = f"remind:{os.getpid()}"
        if acquire_crawl_lock(db, holder):
            try:
                print("sync due or unsettled ticket(s) past draw time: running crawl")
                run_crawl(db, lock_holder=holder)
            finally:
                release_crawl_lock(db, holder)
        else:
            print("crawl skipped in remind: vietlott_crawl_lock already held")
