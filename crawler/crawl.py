#!/usr/bin/env python3
"""
Vietlott Fortune crawler (GitHub Actions). Never invents results: a draw exists in `draws` only if at least one
source reported it. Status: 'conflict' when sources disagree; 'verified' when >= 2 sources agree and at least one of them
is a web source (html:*, official:*, press, manual); 'mirror' when only GitHub mirrors agree; 'single' otherwise.

Online web sources (vietlott.vn blocks non-Vietnamese IPs and bots, so CI reads independent public web sites directly;
GitHub mirrors were retired in 11/2026 after cross-checking the full history against the web sources):
  html:xskt       https://xskt.com.vn             30-day pages (regular runs) and per-date pages back to draw #1 (backfill.py)
  html:kqdt       https://www.ketquadientoan.com  per-date pages (5 latest draws up to that date) back to draw #1
  html:minhngoc   https://xosominhngoc.net.vn     all 6 games (latest + per-date pages; all 159 Bingo18 draws/day live)
  html:minhchinh  https://www.minhchinh.com       live Bingo18 per-date (15 latest), ajax pages (10/page) and per-draw (/kqxs-bingo18-ky-<id>)

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (service-role, CI only). Optional RESEND_API_KEY (+ RESEND_FROM): alerts go to each user's settings.email.
Run `python crawl.py --selftest` for an offline test of validation, consensus and settlement.
"""

import concurrent.futures
import argparse
import collections
import datetime
import hashlib
import json
import math
import os
import re
import sys
import tempfile
import time
import urllib.parse
import uuid
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

VN = datetime.timezone(datetime.timedelta(hours=7))
GAMES = ("power655", "mega645", "lotto535", "max3d", "max3dpro", "bingo18")
WEEKDAYS = {
    "power655": {1, 3, 5},
    "mega645": {2, 4, 6},
    "max3d": {0, 2, 4},
    "max3dpro": {1, 3, 5},
    "lotto535": {0, 1, 2, 3, 4, 5, 6},
}  # Monday = 0
DRAW_TIME = {"power655": "18:00", "mega645": "18:00", "max3d": "18:00", "max3dpro": "18:00"}
BINGO_REF = (
    datetime.date(2026, 11, 7),
    194944,
    159,
)  # (date, first id of that day, draws per day); id -> time mapping is an estimate


# ----------------------------------------------------------------------------- validation / normalisation
def normalise(game, raw):
    """Return canonical numbers for a draw row, or None if the row is malformed (malformed rows are dropped, never fixed)."""
    res = raw.get("result")
    if game in ("max3d", "max3dpro"):
        keys = ("Giải Đặc biệt", "Giải Nhất", "Giải Nhì", "Giải ba")
        if not isinstance(res, dict) or not all(k in res for k in keys):
            return None
        nums = [x for k in keys for x in res[k]]
        return nums if len(nums) == 20 and all(len(x) == 3 and x.isdigit() for x in nums) else None
    if not isinstance(res, list):
        return None
    if game == "power655":
        return (
            sorted(res[:6]) + [res[6]]
            if len(res) == 7 and len(set(res[:6])) == 6 and all(1 <= x <= 55 for x in res) and res[6] not in res[:6]
            else None
        )
    if game == "mega645":
        return sorted(res) if len(res) == 6 and len(set(res)) == 6 and all(1 <= x <= 45 for x in res) else None
    if game == "lotto535":
        return (
            sorted(res[:5]) + [res[5]]
            if len(res) == 6 and len(set(res[:5])) == 5 and all(1 <= x <= 35 for x in res[:5]) and 1 <= res[5] <= 12
            else None
        )
    if game == "bingo18":
        return list(res) if len(res) == 3 and all(1 <= x <= 6 for x in res) else None


def bingo_ref(rows):
    """Latest (date 'YYYY-MM-DD', first id of that day) the data proves: a day whose lowest id is the previous day-with-draws'
    highest id + 1. Ids run on across breaks (Tết) while the days off have no draws, so this re-anchors after a break; a draw
    missing at either end of the boundary just leaves the previous anchor in force. rows: [{'draw_id', 'draw_date'}]."""
    by = collections.defaultdict(list)
    for r in rows:
        by[str(r["draw_date"])].append(r["draw_id"])
    days = sorted(by)
    ref = None
    for a, b in zip(days, days[1:]):
        if min(by[b]) == max(by[a]) + 1:
            ref = (b, min(by[b]))
    return ref


def draw_time(game, draw_id, date, ref=None):
    if game == "lotto535":
        return (
            "13:00" if draw_id % 2 == 1 else "21:00"
        )  # observed pattern; override from an official source when available
    if game == "bingo18":
        ref_date, ref_first, per_day = BINGO_REF
        if ref and datetime.date.fromisoformat(ref[0]) <= date:
            ref_date, ref_first = datetime.date.fromisoformat(ref[0]), ref[1]
        off = draw_id - (ref_first + per_day * (date - ref_date).days)
        k = max(0, min(per_day - 1, off))
        m = 6 * 60 + 6 + 6 * k
        return f"{m // 60:02d}:{m % 60:02d}"  # first draw 06:06 (see lib/schedule.ts)
    return DRAW_TIME[game]


def canon(game, nums):
    """Order-insensitive form where order carries no prize meaning: within each Max 3D tier (and the ĐB pair of Max 3D, not of Pro,
    whose ĐB order is the giải phụ). Sources list a tier's numbers in different orders; that must not count as a conflict."""
    if game not in ("max3d", "max3dpro") or len(nums) != 20:
        return nums
    db = sorted(nums[:2]) if game == "max3d" else nums[:2]
    return db + sorted(nums[2:6]) + sorted(nums[6:12]) + sorted(nums[12:20])


def _slot_key(game, did, date):
    """Unique (date, time) slot for non-Bingo18 games so duplicate/shifted draw IDs on the same page can be detected."""
    if game == "bingo18":
        return None
    if game == "lotto535":
        return (date, draw_time("lotto535", did, date))
    return (date, "")


def _scheduled_slot_index(game, draw_date, did=None):
    """Deterministic scheduled draw index since FIRST_DRAW[game], immune to page gaps or duplicate rows."""
    base = FIRST_DRAW.get(game)
    if base is None:
        return 0
    delta_days = (draw_date - base).days
    if game == "lotto535":
        t = draw_time("lotto535", did, draw_date) if did is not None else "13:00"
        return delta_days * 2 + (0 if t == "13:00" else 1)
    wds = WEEKDAYS.get(game)
    if not wds:
        return delta_days
    if delta_days < 0:
        return -sum(1 for k in range(1, -delta_days + 1) if (draw_date + datetime.timedelta(days=k)).weekday() in wds)
    full_weeks, rem = divmod(delta_days, 7)
    return full_weeks * len(wds) + sum(1 for k in range(rem) if (base + datetime.timedelta(days=k)).weekday() in wds)


def filter_corrupt_draw_ids(game, entries):
    """Reject corrupt/shifted/duplicated draw_id mappings from a scraped page while keeping legitimate clean pages intact.
    entries: list of (draw_id, obs_dict) in page order -> {draw_id: obs_dict}."""
    if not entries:
        return {}
    uniq = []
    seen = set()
    for did, obs in entries:
        key = (did, obs["date"], json.dumps(canon(game, obs["numbers"])))
        if key in seen:
            continue
        seen.add(key)
        uniq.append((len(uniq), did, obs))

    by_did = collections.defaultdict(list)
    for idx, did, obs in uniq:
        by_did[did].append((idx, obs))
    bad_dids = {did for did, items in by_did.items() if len(items) > 1}
    bad_slots = set()

    if game == "bingo18":
        days = collections.defaultdict(list)
        for _, did, obs in uniq:
            days[obs["date"]].append(did)
        sorted_days = sorted(days)
        prev_max = None
        for d in sorted_days:
            if prev_max is not None:
                for did in days[d]:
                    if did <= prev_max:
                        bad_dids.add(did)
            day_max = max(days[d])
            prev_max = day_max if prev_max is None else max(prev_max, day_max)
        next_min = None
        for d in reversed(sorted_days):
            if next_min is not None:
                for did in days[d]:
                    if did >= next_min:
                        bad_dids.add(did)
            day_min = min(days[d])
            next_min = day_min if next_min is None else min(next_min, day_min)
        if not bad_dids:
            return {did: obs for _, did, obs in uniq}
        if len(uniq) < 5:
            print(
                f"WARNING: dropping corrupt {game} page with only {len(uniq)} draws (bad_dids={sorted(bad_dids)})",
                flush=True,
            )
            return {}
        kept = {did: obs for _, did, obs in uniq if did not in bad_dids}
        print(
            f"WARNING: dropped {len(uniq) - len(kept)} corrupt {game} draw(s) (bad_dids={sorted(bad_dids)})",
            flush=True,
        )
        return kept

    by_slot = collections.defaultdict(list)
    for _, did, obs in uniq:
        by_slot[_slot_key(game, did, obs["date"])].append(did)
    for slot, dids in by_slot.items():
        if len(dids) > 1:
            bad_slots.add(slot)
            bad_dids.update(dids)

    sorted_uniq = sorted(uniq, key=lambda x: (_slot_key(game, x[1], x[2]["date"]), x[1], -x[0]))
    slots_grouped = []
    for idx, did, obs in sorted_uniq:
        slot = _slot_key(game, did, obs["date"])
        if not slots_grouped or slots_grouped[-1][0] != slot:
            slots_grouped.append((slot, [(idx, did, obs)]))
        else:
            slots_grouped[-1][1].append((idx, did, obs))

    prev_max = None
    for slot, items in slots_grouped:
        if prev_max is not None:
            for _, did, _ in items:
                if did <= prev_max:
                    bad_dids.add(did)
                    bad_slots.add(slot)
        slot_max = max(did for _, did, _ in items)
        prev_max = slot_max if prev_max is None else max(prev_max, slot_max)

    next_min = None
    for slot, items in reversed(slots_grouped):
        if next_min is not None:
            for _, did, _ in items:
                if did >= next_min:
                    bad_dids.add(did)
                    bad_slots.add(slot)
        slot_min = min(did for _, did, _ in items)
        next_min = slot_min if next_min is None else min(next_min, slot_min)

    if not bad_dids and not bad_slots:
        return {did: obs for _, did, obs in uniq}

    if len(sorted_uniq) < 5:
        print(
            f"WARNING: dropping corrupt {game} page with only {len(sorted_uniq)} draws (bad_dids={sorted(bad_dids)})",
            flush=True,
        )
        return {}

    offsets = [did - _scheduled_slot_index(game, obs["date"], did) for _, did, obs in sorted_uniq]
    mode_off, mode_count = collections.Counter(offsets).most_common(1)[0]
    if mode_count * 5 < len(sorted_uniq) * 3:
        print(
            f"WARNING: dropping corrupt {game} page without clear majority offset ({mode_count}/{len(sorted_uniq)}, bad_dids={sorted(bad_dids)})",
            flush=True,
        )
        return {}

    kept = {}
    dropped_dids = set(bad_dids)
    for (_, did, obs), off in zip(sorted_uniq, offsets):
        slot = _slot_key(game, did, obs["date"])
        if did in bad_dids or slot in bad_slots or off != mode_off:
            dropped_dids.add(did)
            continue
        kept[did] = obs
    print(
        f"WARNING: dropped {len(sorted_uniq) - len(kept)} corrupt {game} draw(s) (bad_dids={sorted(dropped_dids)})",
        flush=True,
    )
    return kept


def consensus(observations, game=None):
    """observations: {source: {'date','numbers'}} -> (status, winning_obs, note).
    'verified' needs >= 2 agreeing independent sources; a single source gives 'single' (provisional)."""
    votes = collections.defaultdict(list)
    observations = {s: {**o, "numbers": canon(game, o["numbers"])} for s, o in observations.items()}
    for src, o in observations.items():
        votes[(json.dumps(o["numbers"]), o["date"].isoformat())].append(src)
    best_key = max(votes, key=lambda k: len(votes[k]))
    best = observations[votes[best_key][0]]
    official = [s for s in observations if s.startswith("official:")]
    if (
        official
    ):  # vietlott.vn is the issuer: it settles any disagreement among scrapers (that is what manual entry is for)
        others = [f"{v}: {k[0]} {k[1]}" for k, v in votes.items() if official[0] not in v]
        return (
            "official",
            observations[official[0]],
            ("Nguồn khác lệch, lấy theo vietlott.vn: " + " | ".join(others)) if others else None,
        )
    if len(votes) > 1:
        return "conflict", best, "Nguồn mâu thuẫn: " + " | ".join(f"{v}: {k[0]} {k[1]}" for k, v in votes.items())
    return ("verified" if len(votes[best_key]) >= 2 else "single"), best, None


# ----------------------------------------------------------------------------- online web sources
# html:xskt      xskt.com.vn: 30-day pages for regular runs, per-date pages (/{slug}/ngay-D-M-YYYY, no zero padding) for backfill.py.
# html:kqdt      ketquadientoan.com: per-date pages /ket-qua-xo-so-dien-toan-{slug}/DD-MM-YYYY.html, each listing the 5 latest draws
#                up to that date (Lotto: both 13:00 and 21:00).
# html:minhngoc  xosominhngoc.net.vn: /kqxs-{slug} and /kqxs-{slug}-ngay-DD-MM-YYYY for all 6 games (all 159 Bingo18 draws/day).
# html:minhchinh minhchinh.com: /kqxs-bingo18-ngay-DD-MM-YYYY (15 latest), /ajax/?view=ketqua&id=bingo18&page=P (10/page), /kqxs-bingo18-ky-<id>.
XSKT_DAYS = os.environ.get("XSKT_DAYS", "30")  # 30 | 90 | 100 | 200; larger only for a one-off backfill (with REREAD)
XSKT_SLUG = {
    "power655": "xspower",
    "mega645": "xsmega645",
    "lotto535": "xslotto-5-35",
    "max3d": "xsmax3d",
    "max3dpro": "xsmax3dpro",
}
XSKT = {g: f"https://xskt.com.vn/{p}/{XSKT_DAYS}-ngay" for g, p in XSKT_SLUG.items()}
KQDT_HOME = "https://www.ketquadientoan.com/"
KQDT_HOME_LABELS = {
    "lotto535": r"Lotto\s*5/35",
    "mega645": r"Mega\s*6/45",
    "power655": r"Power\s*6/55",
}
KQDT_SLUG = {
    "power655": "power-655",
    "mega645": "mega-6-45",
    "lotto535": "lotto-535",
    "max3d": "max-3d",
    "max3dpro": "max3d-pro",
}
MINHNGOC_SLUG = {
    "power655": "power-655",
    "mega645": "mega-645",
    "lotto535": "lotto-535",
    "max3d": "max3d",
    "max3dpro": "max3d-pro",
    "bingo18": "bingo18",
}
WEB_UA = "Mozilla/5.0 (compatible; vietlott-fortune/1.0; personal results checker)"
FIRST_DRAW = {
    "power655": datetime.date(2017, 8, 1),
    "mega645": datetime.date(2016, 7, 20),
    "lotto535": datetime.date(2025, 6, 29),
    "max3d": datetime.date(2019, 4, 22),
    "max3dpro": datetime.date(2021, 9, 14),
    "bingo18": datetime.date(2022, 6, 24),
}
KQDT_TIERS = {
    "Độc đắc": "J.pot",
    "Giải nhất": "G.1",
    "Giải nhì": "G.2",
    "Giải ba": "G.3",
    "Giải tư": "G.4",
    "Giải năm": "G.5",
    "Giải KK": "KK",
}


def xskt_url(game, date):
    return f"https://xskt.com.vn/{XSKT_SLUG[game]}/ngay-{date.day}-{date.month}-{date.year}"


def kqdt_url(game, date):
    return f"https://www.ketquadientoan.com/ket-qua-xo-so-dien-toan-{KQDT_SLUG[game]}/{date:%d-%m-%Y}.html"


def minhngoc_url(game, date=None):
    s = MINHNGOC_SLUG[game]
    return (
        f"https://xosominhngoc.net.vn/kqxs-{s}-ngay-{date:%d-%m-%Y}"
        if date
        else f"https://xosominhngoc.net.vn/kqxs-{s}"
    )


def minhchinh_bingo_url(date=None, draw_id=None, page=None):
    if page:
        return f"https://www.minhchinh.com/ajax/?view=ketqua&id=bingo18&page={page}"
    return (
        f"https://www.minhchinh.com/kqxs-bingo18-ky-{draw_id}"
        if draw_id
        else f"https://www.minhchinh.com/kqxs-bingo18-ngay-{date:%d-%m-%Y}"
    )


def _vnd(x):
    return int(re.sub(r"[.,]", "", x))


def parse_xskt(game, page):
    """-> ({draw_id: {'date','numbers','prizes'?, 'jackpot'?}}, current_jackpot or None). Malformed blocks are dropped, never fixed.
    Works for the 30-day pages and the per-date pages (one 'Kỳ mở thưởng' block per draw; a Lotto date holds two)."""
    entries = []
    for block in page.split('class="kmt"')[1:]:
        m = re.match(r'[^#]*?/ngay-(\d{1,2})-(\d{1,2})-(\d{4})"[^#]*#0*(\d+)', block)
        if not m:
            continue
        date = datetime.date(int(m[3]), int(m[2]), int(m[1]))
        did = int(m[4])
        if game in ("max3d", "max3dpro"):
            pairs = re.findall(r'<b(?: class="red")?>(\d{3}) (\d{3})</b>', block)
            if game == "max3dpro":
                if len(pairs) != 11 or pairs[1] != pairs[0][::-1]:
                    continue  # 2nd row is the reversed ĐB (giải phụ), not a result
                pairs = pairs[:1] + pairs[2:]
            nums = [x for p in pairs for x in p]
            if len(nums) != 20:
                continue
            entries.append((did, {"date": date, "numbers": nums}))
            continue
        r = re.search(r"<em>([\d ]+?)(?: ?<span>(\d+)</span>)?</em>", block)
        if not r:
            continue
        main = [int(x) for x in r[1].split()]
        if game == "lotto535":
            raw = {"result": main + [int(r[2])]} if r[2] else {}
            hm = re.search(
                r"\((\d+)h\)", block[:300]
            )  # '#00983 (13h)': the hour must match the id parity (odd = 13:00)
            if not hm or draw_time(game, did, date) != f"{hm[1]}:00":
                continue
        elif game == "power655":
            jp2 = re.search(r'Số JP2</td><td class="megaresult">(\d+)<', block)
            raw = {"result": main + [int(jp2[1])]} if jp2 else {}
        else:
            raw = {"result": main}
        nums = normalise(game, raw)
        if nums is None:
            continue
        tiers = re.findall(
            r"<tr><td>([^<]+)</td><td>.*?</td><td><(?:b|em)>([\d,]+)</(?:b|em)></td><td>(?:<em>)?([\d,]+)", block
        )
        prizes = [{"tier": t, "winners": _vnd(w), "value": _vnd(v)} for t, w, v in tiers]
        # the J.pot cell is the pot only when nobody won it (otherwise the per-winner share); kqdt states the pot explicitly
        entries.append(
            (
                did,
                {
                    "date": date,
                    "numbers": nums,
                    "prizes": prizes or None,
                    "jackpot": prizes[0]["value"]
                    if prizes and prizes[0]["tier"] == "J.pot" and prizes[0]["winners"] == 0
                    else None,
                },
            )
        )
    out = filter_corrupt_draw_ids(game, entries)
    cur = re.search(r"Jackpot [^<]*? hiện tại: <strong>([\d,]+)", page)
    return out, (_vnd(cur[1]) if cur else None)


def parse_kqdt(game, page):
    """-> {draw_id: {'date','numbers','prizes'?, 'jackpot'?}} for every 'Kỳ vé' block on a ketquadientoan.com page. Malformed blocks are dropped."""
    entries = []
    for block in page.split("Kỳ vé #")[1:]:
        h = re.match(r"0*(\d+) \|[^<]*?(\d{2})/(\d{2})/(\d{4})(?: - (\d{2})H)?", block)
        if not h:
            continue
        did = int(h[1])
        date = datetime.date(int(h[4]), int(h[3]), int(h[2]))
        if game in ("max3d", "max3dpro"):
            tds = [
                re.findall(r"<span>(\d)</span>", td)
                for td in re.findall(r'class="max3d_number[^"]*">(.*?)</td>', block, re.S)
            ]
            groups = [["".join(d[i : i + 3]) for i in range(0, len(d), 3)] for d in tds]
            if game == "max3dpro":
                if len(groups) != 5 or groups[1] != groups[0][::-1]:
                    continue  # "ĐB Phụ" row = reversed ĐB, not a result
                groups = groups[:1] + groups[2:]
            nums = [x for g in groups for x in g]
            if len(groups) != 4 or len(nums) != 20 or not all(len(x) == 3 for x in nums):
                continue
            entries.append((did, {"date": date, "numbers": nums}))
            continue
        balls = [int(x) for x in re.findall(r'<span class="ball [^"]*">(\d+)</span>', block)]
        if len(balls) != {"power655": 7, "mega645": 6, "lotto535": 6}[game]:
            continue
        if game == "lotto535" and draw_time(game, did, date) != f"{h[5]}:00":
            continue
        nums = normalise(game, {"result": balls})
        if nums is None:
            continue
        jp = re.search(
            r"(?:Độc đắc|Jackpot|Jackpot 1): (?:</td>\s*<td[^>]*><span[^>]*>)?([\d.,]+) đồng", block
        )  # the pot for this draw
        o = {"date": date, "numbers": nums, "jackpot": _vnd(jp[1]) if jp else None}
        if game == "lotto535":
            rows = [
                re.match(
                    r'\s*<td align="left"[^>]*>([^<]+)</td>.*<td align="center">([\d.,]+)</td>\s*<td align="right">(?:<span>)?([\d.,]+)đ',
                    tr,
                    re.S,
                )
                for tr in re.findall(r"<tr>(.*?)</tr>", block, re.S)
            ]
            o["prizes"] = [
                {"tier": KQDT_TIERS[m[1]], "winners": _vnd(m[2]), "value": _vnd(m[3])}
                for m in rows
                if m and m[1] in KQDT_TIERS
            ] or None  # row-scoped: a malformed row is dropped, never merged into the next
        entries.append((did, o))
    return filter_corrupt_draw_ids(game, entries)


def parse_minhngoc(game, page):
    """-> {draw_id: {'date', 'numbers'}} for every draw card on an xosominhngoc.net.vn page (all 6 games).
    Checks Lotto 5/35's hour against draw_id parity and Bingo18's printed sum against the 3 dice; malformed cards are dropped."""
    entries = []
    for block in page.split('<article class="vk ')[1:]:
        h = re.search(r"Mở thưởng (?:(\d+) giờ, )?[^<]*?ngày (\d{2})/(\d{2})/(\d{4})</p>.*?#0*(\d+)</b>", block, re.S)
        if not h:
            continue
        did, date = int(h[5]), datetime.date(int(h[4]), int(h[3]), int(h[2]))
        if game in ("max3d", "max3dpro"):
            tb = re.search(r'<table class="vk-bo">.*?<tbody>(.*?)</tbody>', block, re.S)
            nums = re.findall(r"<span>(\d{3})</span>", tb[1]) if tb else []
            if len(nums) == 20:
                entries.append((did, {"date": date, "numbers": nums}))
            continue
        ul = re.search(r'<ul class="vk-bong">(.*?)</ul>', block, re.S)
        balls = [int(x) for x in re.findall(r"<li[^>]*>(\d+)</li>", ul[1])] if ul else []
        nums = normalise(game, {"result": balls})
        if nums is None:
            continue
        if game == "lotto535" and (not h[1] or draw_time(game, did, date) != f"{int(h[1]):02d}:00"):
            continue
        if game == "bingo18":
            sm = re.search(r"Tổng 3 số:\s*(\d+)", block)
            if not sm or sum(nums) != int(sm[1]):
                continue
        entries.append((did, {"date": date, "numbers": nums}))
    return filter_corrupt_draw_ids(game, entries)


def parse_minhchinh_bingo(page):
    """-> {draw_id: {'date', 'numbers'}} for every Bingo18 block on a minhchinh.com page (date page: 15 latest draws;
    ajax page: 10 draws/page; per-draw page /kqxs-bingo18-ky-<id>). Checks the printed sum against the 3 dice."""
    entries = []
    for block in page.split('class="keno_header"')[1:]:
        m = re.search(
            r'class="kq_ky"[^>]*>#0*(\d+)</a>.*?<span class="kq_ngay">(\d{2})/(\d{2})/(\d{4})</span>.*?id="ball_1">(\d+)</span><span class="keno_ball" id="ball_2">(\d+)</span><span class="keno_ball" id="ball_3">(\d+)</span>.*?TỔNG\s*(\d+)',
            block,
            re.S,
        )
        if not m:
            continue
        nums = normalise("bingo18", {"result": [int(m[5]), int(m[6]), int(m[7])]})
        if nums is None or sum(nums) != int(m[8]):
            continue
        entries.append((int(m[1]), {"date": datetime.date(int(m[4]), int(m[3]), int(m[2])), "numbers": nums}))
    return filter_corrupt_draw_ids("bingo18", entries)


def parse_kqdt_home_jackpot(game, page):
    """Parse upcoming jackpot from ketquadientoan.com home banner (`next-price-title` -> `next-price`)."""
    label = KQDT_HOME_LABELS.get(game)
    if not label or not page:
        return None
    m = re.search(
        rf'<span[^>]*class="next-price-title"[^>]*>[^<]*{label}[^<]*sắp tới[^<]*</span>\s*<span[^>]*class="next-price"[^>]*>([\d.,]+)',
        page,
        re.I | re.S,
    )
    if not m:
        return None
    val = _vnd(m[1])
    return val if val >= 1_000_000_000 else None


def fetch_kqdt_home_jackpot(game):
    """Fetch live upcoming jackpot from ketquadientoan.com home; returns None on error so callers degrade cleanly."""
    if game not in KQDT_HOME_LABELS:
        return None
    try:
        r = requests.get(KQDT_HOME, timeout=20, headers={"User-Agent": WEB_UA})
        r.raise_for_status()
        return parse_kqdt_home_jackpot(game, r.text)
    except Exception as e:
        print(f"  html:kqdt-home {game}: fetch failed ({e})")
        return None


def extract_kqdt_cur(game, page, out):
    """Current jackpot (for the upcoming draw) from ketquadientoan HTML or its latest draw block."""
    if not out or game not in ("power655", "mega645", "lotto535"):
        return None
    cur_m = re.search(r"(?:Jackpot [^<]*?|Độc đắc) hiện tại:.*?([\d.,]{6,})", page)
    if cur_m:
        return _vnd(cur_m[1])
    latest_id = max(out.keys())
    latest = out[latest_id]
    block = ""
    for b in page.split("Kỳ vé #")[1:]:
        if re.match(rf"0*{latest_id}\b", b):
            block = b
            break
    if not block:
        block = page
    if game == "power655":
        w = re.search(r"<td[^>]*>Jackpot 1</td>.*?<td[^>]*align=\"center\"[^>]*>([\d.,]+)</td>", block, re.S)
        if w and _vnd(w[1]) > 0:
            return 30_000_000_000
        return latest.get("jackpot")
    if game == "mega645":
        w = re.search(r"<td[^>]*>Jackpot</td>.*?<td[^>]*align=\"center\"[^>]*>([\d.,]+)</td>", block, re.S)
        if w and _vnd(w[1]) > 0:
            return 12_000_000_000
        return latest.get("jackpot")
    if game == "lotto535":
        j_row = next((p for p in (latest.get("prizes") or []) if p.get("tier") == "J.pot"), None)
        if j_row:
            return 6_000_000_000 if (j_row.get("winners") or 0) > 0 else latest.get("jackpot")
        w = re.search(r"<td[^>]*>Độc đắc</td>.*?<td[^>]*align=\"center\"[^>]*>([\d.,]+)</td>", block, re.S)
        if w and _vnd(w[1]) > 0:
            return 6_000_000_000
        return latest.get("jackpot")
    return None


def fetch_web(src, game, date=None, draw_id=None, page=None):
    """One page -> ({draw_id: obs}, current_jackpot). src 'html:xskt', 'html:kqdt', 'html:minhngoc' or 'html:minhchinh'."""
    today = datetime.datetime.now(VN).date()
    url = (
        (XSKT[game] if date is None else xskt_url(game, date))
        if src == "html:xskt"
        else minhngoc_url(game, date)
        if src == "html:minhngoc"
        else minhchinh_bingo_url(date or today, draw_id, page)
        if src == "html:minhchinh"
        else kqdt_url(game, date or today)
    )
    try:
        r = requests.get(url, timeout=60, headers={"User-Agent": WEB_UA})
        r.raise_for_status()
        out, cur = (
            parse_xskt(game, r.text)
            if src == "html:xskt"
            else (parse_minhngoc(game, r.text), None)
            if src == "html:minhngoc"
            else (parse_minhchinh_bingo(r.text), None)
            if src == "html:minhchinh"
            else ((lambda o: (o, extract_kqdt_cur(game, r.text, o)))(parse_kqdt(game, r.text)))
        )
        if src == "html:kqdt" and game == "lotto535":
            cur = fetch_kqdt_home_jackpot("lotto535") if (date is None and out) else None
        if game in WEEKDAYS:
            out = {k: v for k, v in out.items() if v["date"].weekday() in WEEKDAYS[game]}
        print(f"  {src} {game}: {len(out)} draws")
        return out, cur
    except Exception as e:
        print(f"  {src} {game}: fetch failed ({e})")
        return {}, None


# ----------------------------------------------------------------------------- Supabase (PostgREST)
PREFIX = "vietlott_"  # tables live in the shared 'playground' project


def uniform(rows):
    """PostgREST rejects a bulk insert whose rows have different keys (PGRST102): give every row every key, missing = null.
    E.g. settlements mix open tickets {ticket_id, status} with settled ones that also carry prize fields."""
    keys = list(dict.fromkeys(k for r in rows for k in r))
    return [{k: r.get(k) for k in keys} for r in rows]


def group_by_keys(rows):
    """Split rows into homogeneous-key batches so PostgREST bulk upsert neither raises PGRST102 nor pads omitted optional
    columns (e.g. prizes, jackpot) with null via uniform(), which would overwrite stored values on conflict."""
    groups = collections.defaultdict(list)
    for r in rows:
        groups[tuple(sorted(r.keys()))].append(r)
    return [groups[k] for k in sorted(groups)]


class Supa:
    def __init__(self, url, key):
        self.base_url = url.rstrip("/")
        self.url = self.base_url + "/rest/v1"
        self.h = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        self.sess = requests.Session()
        retry = Retry(
            total=3,
            backoff_factor=0.5,
            status_forcelist=(429, 500, 502, 503, 504),
            allowed_methods=frozenset({"GET", "HEAD"}),
        )
        adapter = HTTPAdapter(max_retries=retry)
        self.sess.mount("https://", adapter)
        self.sess.mount("http://", adapter)

    def get(self, table, params):
        r = self.sess.get(f"{self.url}/{PREFIX}{table}", headers=self.h, params=params, timeout=60)
        r.raise_for_status()
        return r.json()

    def get_all(self, table, params, order="draw_id,source"):  # PostgREST caps a response at 1000 rows
        out = []
        while True:
            page = self.get(table, {**params, "order": order, "offset": len(out), "limit": 1000})
            out += page
            if len(page) < 1000:
                return out

    def rpc(self, fn, payload=None):
        r = self.sess.post(f"{self.url}/rpc/{fn}", headers=self.h, json=payload or {}, timeout=60)
        r.raise_for_status()
        return r.json() if r.content else None

    def auth_users(self):
        """List Auth users via GoTrue Admin API (service-role key)."""
        out, page = [], 1
        while True:
            r = self.sess.get(
                f"{self.base_url}/auth/v1/admin/users",
                headers=self.h,
                params={"page": page, "per_page": 1000},
                timeout=60,
            )
            r.raise_for_status()
            data = r.json()
            users = data.get("users", []) if isinstance(data, dict) else data
            out += users
            if len(users) < 1000:
                return out
            page += 1

    def patch(self, table, params, row):
        r = self.sess.patch(
            f"{self.url}/{PREFIX}{table}",
            headers={**self.h, "Prefer": "return=minimal"},
            params=params,
            data=json.dumps(row, default=str),
            timeout=60,
        )
        if r.status_code >= 300:
            raise RuntimeError(f"{table} patch failed {r.status_code}: {r.text[:300]}")

    def insert_one(self, table, row):
        r = self.sess.post(
            f"{self.url}/{PREFIX}{table}",
            headers={**self.h, "Prefer": "return=representation"},
            data=json.dumps(row, default=str),
            timeout=60,
        )
        if r.status_code >= 300:
            raise RuntimeError(f"{table} insert failed {r.status_code}: {r.text[:300]}")
        data = r.json()
        return data[0] if isinstance(data, list) and data else data

    def delete(self, table, params):
        r = self.sess.delete(
            f"{self.url}/{PREFIX}{table}", headers={**self.h, "Prefer": "return=minimal"}, params=params, timeout=60
        )
        if r.status_code >= 300:
            raise RuntimeError(f"{table} delete failed {r.status_code}: {r.text[:300]}")

    def upsert(self, table, rows, on_conflict):
        if not rows:
            return
        rows = uniform(rows)
        for i in range(0, len(rows), 500):
            self._post(table, rows[i : i + 500], on_conflict)

    def _post(self, table, batch, on_conflict):
        h = {**self.h, "Prefer": "resolution=merge-duplicates,return=minimal"}
        r = self.sess.post(
            f"{self.url}/{PREFIX}{table}?on_conflict={on_conflict}",
            headers=h,
            data=json.dumps(batch, default=str),
            timeout=120,
        )
        if r.status_code >= 300:
            raise RuntimeError(f"{table} upsert failed {r.status_code}: {r.text[:300]}")

    def max_id(self, game):
        rows = self.get("draws", {"select": "draw_id", "game": f"eq.{game}", "order": "draw_id.desc", "limit": 1})
        return rows[0]["draw_id"] if rows else 0


# ----------------------------------------------------------------------------- settlement (same rules as the app)
PRIZES = {
    "power655": {5: 40_000_000, 4: 500_000, 3: 50_000},
    "mega645": {5: 10_000_000, 4: 300_000, 3: 30_000},
    "lotto535": {"5": 10_000_000, "4s": 5_000_000, "4": 500_000, "3s": 100_000, "3": 30_000, "kk": 10_000},
    "max3d": {"DB": 1_000_000, "G1": 350_000, "G2": 210_000, "G3": 100_000},
    "max3dplus": {
        "DB": 1_000_000_000,
        "G1": 40_000_000,
        "G2": 10_000_000,
        "G3": 5_000_000,
        "G4": 1_000_000,
        "G5": 150_000,
        "G6": 40_000,
    },
    "max3dpro": {
        "DB": 2_000_000_000,
        "PDB": 400_000_000,
        "G1": 30_000_000,
        "G2": 10_000_000,
        "G3": 4_000_000,
        "G4": 1_000_000,
        "G5": 100_000,
        "G6": 40_000,
    },
}


# Prize-table rows (xskt / ketquadientoan) -> PRIZES keys, for the fixed tiers only (jackpots are pari-mutuel).
TIER_KEY = {
    "power655": {"G.1": 5, "G.2": 4, "G.3": 3},
    "mega645": {"G.1": 5, "G.2": 4, "G.3": 3},
    "lotto535": {"G.1": "5", "G.2": "4s", "G.3": "4", "G.4": "3s", "G.5": "3", "KK": "kk"},
}


def prize_mismatches(game, draws):
    """Fixed tiers actually paid that differ from PRIZES -> [(draw_id, tier, expected, paid)]. A Lotto 5/35 draw whose pool is
    above 12 tỷ is skipped: on a split day those tiers share the pool. Max 3D and Bingo18 publish no prize table to check."""
    out = []
    for d in draws:
        p = d.get("prizes") or []
        j = next((t for t in p if t["tier"] == "J.pot"), None)
        if game == "lotto535" and j and (j["value"] or 0) > 12_000_000_000:
            continue
        for t in p:
            k = TIER_KEY[game].get(t["tier"])
            if k is not None and t["value"] and t["value"] != PRIZES[game][k]:
                out.append((d["draw_id"], t["tier"], PRIZES[game][k], t["value"]))
    return out


# settle() labels -> prize-table tiers whose paid amount can differ from PRIZES: a won jackpot's share per winner, and every
# Lotto 5/35 tier on a split day (the pool is shared out). None of these needs typing in by hand any more.
PAID_TIER = {
    "lotto535": {
        "Độc đắc": "J.pot",
        "Giải Nhất": "G.1",
        "Giải Nhì": "G.2",
        "Giải Ba": "G.3",
        "Giải Tư": "G.4",
        "Giải Năm": "G.5",
        "Khuyến khích": "KK",
    },
    "power655": {"Jackpot 1": "J.pot", "Jackpot 2": "Jpot2"},
    "mega645": {"Jackpot": "J.pot"},
}


def paid(game, label, prizes):
    """What Vietlott paid each winning 10.000 đ ticket of that tier at that draw (its prize table), or None if not published.
    A tier nobody won shows the pot, not a payment, so it is ignored."""
    tier = PAID_TIER.get(game, {}).get(label)
    t = next((p for p in prizes or [] if p["tier"] == tier), None) if tier else None
    return t["value"] if t and t.get("winners") and t.get("value") else None


SYSTEM_SIZES_6 = {5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18}


def _to_system_pick(game, pick):
    if not isinstance(pick, dict) or not isinstance(pick.get("nums"), list):
        return None
    nums = pick["nums"]
    if game in ("power655", "mega645"):
        if len(nums) != 6 and len(nums) in SYSTEM_SIZES_6:
            return {"game": game, "bao": len(nums), "nums": nums}
        return None
    if game == "lotto535":
        sps = (
            pick.get("specials")
            if isinstance(pick.get("specials"), list) and pick["specials"]
            else ([pick["special"]] if pick.get("special") is not None else [])
        )
        if 5 <= len(nums) <= 15 and 1 <= len(sps) <= 12 and (len(nums) > 5 or len(sps) > 1):
            return {"game": "lotto535", "nums": nums, "specials": sps}
    return None


def settle_system(game, sp, numbers, prizes=None):
    """Exact combinatorial Vé Bao settlement mirroring lib/prizes.ts settleSystemBet() & paidSystemPrize()."""
    raw_counts = []
    if game == "lotto535":
        k = len(sp["nums"])
        s = len(sp["specials"])
        main = [int(x) for x in numbers[:5]]
        drawn_sp = int(numbers[5])
        m = len([x for x in sp["nums"] if x in main])
        sp_hit = 1 if drawn_sp in sp["specials"] else 0
        sp_miss = s - sp_hit

        def c(j):
            return math.comb(m, j) * math.comb(k - m, 5 - j)

        P = PRIZES["lotto535"]
        sys_label = f"Bao ĐB ({s} số)" if k == 5 and s > 1 else (f"Bao {k}" if s == 1 else f"Bao {k} × {s} ĐB")
        raw_counts.extend(
            [
                ("Độc đắc", c(5) * sp_hit, None),
                ("Giải Nhất", c(5) * sp_miss, P["5"]),
                ("Giải Nhì", c(4) * sp_hit, P["4s"]),
                ("Giải Ba", c(4) * sp_miss, P["4"]),
                ("Giải Tư", c(3) * sp_hit, P["3s"]),
                ("Giải Năm", c(3) * sp_miss, P["3"]),
                ("Khuyến khích", (c(2) + c(1) + c(0)) * sp_hit, P["kk"]),
            ]
        )
    elif sp["bao"] == 5:
        max_n = 55 if game == "power655" else 45
        sys_label = "Bao 5"
        tally = {}
        for x in range(1, max_n + 1):
            if x in sp["nums"]:
                continue
            lbl, unit = _settle(game, {"nums": sorted([*sp["nums"], x])}, numbers)
            if unit == 0:
                continue
            if lbl in tally:
                tally[lbl] = (tally[lbl][0] + 1, tally[lbl][1])
            else:
                tally[lbl] = (1, unit)
        for lbl in ("Jackpot 1", "Jackpot 2", "Jackpot", "Trúng 5/6", "Trúng 4/6", "Trúng 3/6"):
            if lbl in tally:
                raw_counts.append((lbl, tally[lbl][0], tally[lbl][1]))
    else:
        k = len(sp["nums"])
        sys_label = f"Bao {k}"
        main = [int(x) for x in numbers[:6]]
        m = len([x for x in sp["nums"] if x in main])
        if game == "mega645":
            P = PRIZES["mega645"]
            raw_counts.extend(
                [
                    ("Jackpot", math.comb(m, 6), None),
                    ("Trúng 5/6", math.comb(m, 5) * math.comb(k - m, 1), P[5]),
                    ("Trúng 4/6", math.comb(m, 4) * math.comb(k - m, 2), P[4]),
                    ("Trúng 3/6", math.comb(m, 3) * math.comb(k - m, 3), P[3]),
                ]
            )
        else:
            P = PRIZES["power655"]
            bonus = int(numbers[6])
            b = 1 if bonus in sp["nums"] else 0
            u = k - m - b
            raw_counts.extend(
                [
                    ("Jackpot 1", math.comb(m, 6), None),
                    ("Jackpot 2", math.comb(m, 5) if b == 1 else 0, None),
                    ("Trúng 5/6", math.comb(m, 5) * math.comb(u, 1), P[5]),
                    ("Trúng 4/6", math.comb(m, 4) * math.comb(k - m, 2), P[4]),
                    ("Trúng 3/6", math.comb(m, 3) * math.comb(k - m, 3), P[3]),
                ]
            )

    won_tiers = []
    won_combos = 0
    known_gross = 0
    has_unresolved = False
    for lbl, count, default_unit in raw_counts:
        if count <= 0:
            continue
        override = paid(game, lbl, prizes) if prizes is not None else None
        unit = override if override is not None else default_unit
        won_combos += count
        if unit is None:
            has_unresolved = True
        else:
            known_gross += count * unit
        won_tiers.append((lbl, count, unit))

    if won_combos == 0 and not has_unresolved:
        return "Không trúng", 0
    top = won_tiers[0][0] if won_tiers else "Trúng thưởng"
    extra = f" (+{won_combos - 1} giải)" if won_combos > 1 else ""
    return f"{sys_label}: {top}{extra}", (None if has_unresolved else known_gross)


def settle(game, pick, numbers, stake=10000):
    """-> (label, amount or None for jackpot-type prizes). PRIZES are per 10.000 đ; Max 3D family sells multiples, prizes scale."""
    if game == "bingo18":
        return settle_bingo(pick["bet"], numbers, stake)
    if (sp := _to_system_pick(game, pick)) is not None:
        return settle_system(game, sp, numbers)
    label, amt = _settle(game, pick, numbers)
    return label, (amt * stake // 10000 if amt else amt)


def _format_multi_prize(won):
    if not won:
        return "Không trúng", 0
    total_count = sum(c for _, c, _ in won)
    total_amt = sum(a for _, _, a in won)
    top = won[0][0]
    if total_count == 1:
        return top, total_amt
    if len(won) == 1:
        return f"{top} (x{total_count})", total_amt
    return f"{top} (+{total_count - 1} giải)", total_amt


def _settle(game, pick, numbers):
    """Jackpot/Lotto games pay highest tier only; Max 3D family accumulates all matched tiers per Vietlott rules."""
    if game in ("power655", "mega645"):
        main = numbers[:6]
        m = len([x for x in pick["nums"] if x in main])
        if game == "power655" and m == 6:
            return "Jackpot 1", None
        if game == "power655" and m == 5 and numbers[6] in pick["nums"]:
            return "Jackpot 2", None
        if game == "mega645" and m == 6:
            return "Jackpot", None
        return (f"Trúng {m}/6", PRIZES[game][m]) if m in PRIZES[game] else ("Không trúng", 0)
    if game == "lotto535":
        main = numbers[:5]
        m = len([x for x in pick["nums"] if x in main])
        sp = pick["special"] == numbers[5]
        P = PRIZES[game]
        if m == 5 and sp:
            return "Độc đắc", None
        if m == 5:
            return "Giải Nhất", P["5"]
        if m == 4:
            return ("Giải Nhì", P["4s"]) if sp else ("Giải Ba", P["4"])
        if m == 3:
            return ("Giải Tư", P["3s"]) if sp else ("Giải Năm", P["3"])
        return ("Khuyến khích", P["kk"]) if sp else ("Không trúng", 0)
    DB, G1, G2, G3 = numbers[:2], numbers[2:6], numbers[6:12], numbers[12:20]
    if game == "max3d":
        P = PRIZES[game]
        x = pick["num"]
        won = [
            (lab, c, c * P[key])
            for grp, lab, key in (
                (DB, "Giải Đặc biệt", "DB"),
                (G1, "Giải Nhất", "G1"),
                (G2, "Giải Nhì", "G2"),
                (G3, "Giải Ba", "G3"),
            )
            if (c := grp.count(x)) > 0
        ]
        return _format_multi_prize(won)
    a, b = pick["a"], pick["b"]
    P = PRIZES[game]
    ALL = numbers[:20]
    G123 = numbers[2:20]

    def pair_hits(grp):
        ca = grp.count(a)
        return ca * (ca - 1) if a == b else ca * grp.count(b)

    won = []
    if game == "max3dpro":
        if len(DB) >= 2 and a == DB[0] and b == DB[1]:
            won.append(("Giải Đặc biệt", 1, P["DB"]))
        if len(DB) >= 2 and a == DB[1] and b == DB[0]:
            won.append(("Giải Phụ Đặc biệt", 1, P["PDB"]))
    else:
        if (c := pair_hits(DB)) > 0:
            won.append(("Giải Đặc biệt", c, c * P["DB"]))
    for grp, lab, key in (
        (G1, "Giải Nhất", "G1"),
        (G2, "Giải Nhì", "G2"),
        (G3, "Giải Ba", "G3"),
        (ALL, "Giải Tư", "G4"),
    ):
        if (c := pair_hits(grp)) > 0:
            won.append((lab, c, c * P[key]))
    if (c5 := DB.count(a) + DB.count(b)) > 0:
        won.append(("Giải Năm", c5, c5 * P["G5"]))
    if (c6 := G123.count(a) + G123.count(b)) > 0:
        won.append(("Giải Sáu", c6, c6 * P["G6"]))
    return _format_multi_prize(won)


BINGO_SUM_MULT = {
    3: 120,
    18: 120,
    4: 40,
    17: 40,
    5: 20,
    16: 20,
    6: 12,
    15: 12,
    7: 8,
    14: 8,
    8: 5.5,
    13: 5.5,
    9: 4.7,
    12: 4.7,
    10: 4.4,
    11: 4.4,
}


def settle_bingo(bet, numbers, stake):
    bt = bet.get("type")
    if bt == "one":
        c = numbers.count(bet["num"])
        mult = [0, 1.2, 2.0, 3.0][c]
    elif bt == "two":
        mult = 7.5 if numbers.count(bet["num"]) >= 2 else 0
    elif bt == "three":
        mult = 120 if numbers.count(bet["num"]) == 3 else 0
    elif bt == "triple_any":
        mult = 20 if len(numbers) == 3 and numbers[0] == numbers[1] == numbers[2] else 0
    elif bt == "sum":
        s = sum(numbers)
        mult = BINGO_SUM_MULT.get(s, 0) if s == bet["total"] else 0
    elif bt == "size":
        s = sum(numbers)
        sz = bet["size"]
        hit = (sz == "small" and 3 <= s <= 9) or (sz == "draw" and s in (10, 11)) or (sz == "big" and 12 <= s <= 18)
        mult = (2.0 if sz == "draw" else 1.5) if hit else 0
    else:
        raise ValueError(f"unsupported Bingo18 bet type: {bt!r}")
    return (f"Trúng x{mult}" if mult else "Không trúng"), round(mult * stake)


def after_tax(amount, day=None):
    """10% personal income tax on the part of one ticket's prize above the threshold: 10 tr until 30/6/2026,
    20 tr from 1/7/2026 (Luật Thuế TNCN 109/2025/QH15). day: draw date 'YYYY-MM-DD' (None = today's law)."""
    free = 10_000_000 if day and day < "2026-07-01" else 20_000_000
    return amount if amount is None or amount <= free else round(amount - 0.1 * (amount - free))


def split_date(draws):
    """Lotto 5/35 split day ('YYYY-MM-DD') from recent draws (ascending dicts: draw_date, draw_time, prizes), or None.
    When an unwon jackpot passes 12 tỷ at a draw, the 21:00 draw of the NEXT day shares the whole pool out; a jackpot
    passing 12 tỷ at 13:00 leaves that evening's 21:00 an ordinary draw (every split since 2025-07 follows this)."""
    cross = None
    nxt = lambda d: (datetime.date.fromisoformat(d) + datetime.timedelta(days=1)).isoformat()
    for d in draws:
        j = next((p for p in d.get("prizes") or [] if p["tier"] == "J.pot"), None)
        if j is None:
            continue
        if (
            j["winners"]
            or j["value"] <= 12_000_000_000
            or (cross and d["draw_date"] == nxt(cross) and d["draw_time"].startswith("21"))
        ):
            cross = None
        elif cross is None:
            cross = d["draw_date"]
    return cross and nxt(cross)


# ----------------------------------------------------------------------------- main
def consensus_jackpot(obs, game=None):
    """
    Consensus verification across multiple jackpot mirrors.
    obs: {source_id: jackpot_int_amount}
    Returns: (val, status, sources, note)
      status: 'verified' (>=2 sources agreeing), 'single_source' (1 source), or 'conflict'
    """
    valid = {s: v for s, v in obs.items() if v is not None}
    if not valid:
        return None, "single_source", [], "no data"
    sources = sorted(valid.keys())
    if len(valid) == 1:
        s, v = next(iter(valid.items()))
        return v, "single_source", [s], None
    vals = set(valid.values())
    if len(vals) == 1:
        return next(iter(vals)), "verified", sources, None
    note = f"discrepancy: {', '.join(f'{s}={v:,}' for s, v in valid.items())}"
    print(f"WARNING: {game or 'game'} jackpot {note}", flush=True)
    fallback = valid.get("html:xskt") or next(iter(valid.values()))
    return fallback, "conflict", sources, note


def prune_slot_collisions(game, obs):
    """Remove single-source mis-numbered observations whose (date, time) slot is anchored by another draw_id."""
    if game == "bingo18":
        return []
    slot_claims = collections.defaultdict(set)
    for did, src_map in obs.items():
        if not src_map:
            continue
        votes = collections.defaultdict(int)
        for src, o in src_map.items():
            if src.startswith("official:"):
                slot_claims[_slot_key(game, did, o["date"])].add(did)
            votes[(json.dumps(canon(game, o["numbers"])), o["date"])] += 1
        for (_, d_v), cnt in votes.items():
            if cnt >= 2:
                slot_claims[_slot_key(game, did, d_v)].add(did)
    anchored_slot = {slot: next(iter(dids)) for slot, dids in slot_claims.items() if len(dids) == 1}
    pruned = []
    for did in sorted(list(obs)):
        src_map = obs[did]
        vote_counts = collections.Counter((json.dumps(canon(game, o["numbers"])), o["date"]) for o in src_map.values())
        for src in list(src_map):
            if src.startswith("official:"):
                continue
            o = src_map[src]
            key = (json.dumps(canon(game, o["numbers"])), o["date"])
            slot = _slot_key(game, did, o["date"])
            if slot in anchored_slot and anchored_slot[slot] != did and vote_counts[key] == 1:
                print(
                    f"WARNING: pruning slot-colliding {src} {game} #{did} ({o['date']}, slot belongs to #{anchored_slot[slot]})",
                    flush=True,
                )
                del src_map[src]
                pruned.append((did, src))
        if not src_map:
            del obs[did]
    return pruned


def _accept_live_obs(game, did, src, o, stored_verified, stored_anchored_slots):
    """Reject a live observation if its date contradicts an already-verified/official draw (even from a new source),
    if the same source contradicts its stored verified numbers, or if it collides with another anchored draw_id."""
    if did in stored_verified:
        _, v_date, v_nums, v_srcs = stored_verified[did]
        if o["date"] != v_date:
            print(
                f"WARNING: ignoring {src} {game} #{did} date mismatch ({o['date']} vs verified {v_date})",
                flush=True,
            )
            return False
        if src in v_srcs and canon(game, o["numbers"]) != v_nums:
            print(
                f"WARNING: ignoring {src} {game} #{did} regression ({o['date']} vs verified {v_date})",
                flush=True,
            )
            return False
    if game != "bingo18":
        slot = _slot_key(game, did, o["date"])
        if slot in stored_anchored_slots and stored_anchored_slots[slot] != did:
            print(
                f"WARNING: ignoring slot-colliding {src} {game} #{did} ({o['date']}, slot belongs to #{stored_anchored_slots[slot]})",
                flush=True,
            )
            return False
    return True


def acquire_crawl_lock(db, holder, name="crawl", ttl_sec=600):
    """Acquire exclusive PostgreSQL lease lock via vietlott_acquire_crawl_lock RPC (tolerates 404 if undeployed)."""
    if not db:
        return True
    try:
        res = db.rpc("vietlott_acquire_crawl_lock", {"p_name": name, "p_holder": holder, "p_ttl_sec": ttl_sec})
        return bool(res)
    except requests.HTTPError as e:
        if e.response is not None and e.response.status_code == 404:
            return True
        raise


def release_crawl_lock(db, holder, name="crawl"):
    """Release PostgreSQL lease lock via vietlott_release_crawl_lock RPC (best effort)."""
    if not db or not holder:
        return
    try:
        db.rpc("vietlott_release_crawl_lock", {"p_name": name, "p_holder": holder})
    except requests.HTTPError as e:
        if e.response is not None and e.response.status_code == 404:
            return
        print(f"WARNING: failed to release crawl lock ({e})", flush=True)
    except Exception as e:
        print(f"WARNING: failed to release crawl lock ({e})", flush=True)


def run(db, games=None, lock_holder=None, sync_run_id=None, _track_run_id=None):
    own_lock = None
    if db and not lock_holder:
        own_lock = f"crawl:{os.getpid()}:{uuid.uuid4().hex[:8]}"
        if not acquire_crawl_lock(db, own_lock):
            print("crawl skipped: another runner holds vietlott_crawl_lock", flush=True)
            return {"skipped": True, "reason": "lock_held"}
    try:
        return _run_locked(db, games=games, sync_run_id=sync_run_id, _track_run_id=_track_run_id)
    finally:
        if db and own_lock:
            release_crawl_lock(db, own_lock)


def _run_locked(db, games=None, sync_run_id=None, _track_run_id=None):
    target_games = tuple(g for g in GAMES if games is None or g in games)
    summary = {
        "ran_at": datetime.datetime.now(VN).isoformat(),
        "games": {},
        "jackpots": {
            "power655": {"jackpot1": None, "jackpot2": None},
            "mega645": {"jackpot": None},
            "lotto535": {"jackpot": None, "split_next": False},
        },
    }
    for game in target_games:
        since = db.max_id(game) if db else 0
        # Re-read recent ids too (200 for Bingo18 = over a full day of 159 draws), so second sources upgrade 'single' -> 'verified'.
        window = max(0, since - int(os.environ.get("REREAD", 200 if game == "bingo18" else 60)))
        obs = collections.defaultdict(dict)
        stored_keys = set()
        if db:  # stored observations still vote, so a re-read never downgrades a draw verified by an older source
            stored = db.get_all(
                "draw_sources",
                {"select": "draw_id,source,numbers,draw_date", "game": f"eq.{game}", "draw_id": f"gt.{window}"},
            )
            # results entered by hand/official/press in the app (any draw, however old) are re-reconciled with all stored sources
            old = sorted(
                {
                    r["draw_id"]
                    for r in db.get_all(
                        "draw_sources",
                        {
                            "select": "draw_id,source",
                            "game": f"eq.{game}",
                            "source": "in.(official:vietlott.vn,official:vietlott-sms,manual,press)",
                            "draw_id": f"lte.{window}",
                        },
                    )
                }
            )
            for i in range(0, len(old), 200):
                stored += db.get_all(
                    "draw_sources",
                    {
                        "select": "draw_id,source,numbers,draw_date",
                        "game": f"eq.{game}",
                        "draw_id": f"in.({','.join(map(str, old[i : i + 200]))})",
                    },
                )
            for r in stored:
                stored_keys.add((r["draw_id"], r["source"]))
                obs[r["draw_id"]][r["source"]] = {
                    "date": datetime.date.fromisoformat(r["draw_date"]),
                    "numbers": r["numbers"],
                }
        stored_verified = {}
        slot_claims = collections.defaultdict(set)
        for did, src_map in obs.items():
            st_s, best_s, _ = consensus(src_map, game)
            if st_s in ("verified", "official"):
                stored_verified[did] = (st_s, best_s["date"], best_s["numbers"], frozenset(src_map))
                if game != "bingo18":
                    slot_claims[_slot_key(game, did, best_s["date"])].add(did)
        stored_anchored_slots = {slot: next(iter(dids)) for slot, dids in slot_claims.items() if len(dids) == 1}
        extra = {}
        extra_by_src = collections.defaultdict(dict)
        if game in XSKT:
            jk_obs, jk_did = {}, {}
            sources = ("html:minhngoc", "html:kqdt", "html:xskt")
            results = {}
            with concurrent.futures.ThreadPoolExecutor(max_workers=len(sources)) as pool:
                futures = {pool.submit(fetch_web, src, game): src for src in sources}
                for fut in concurrent.futures.as_completed(futures):
                    src = futures[fut]
                    try:
                        results[src] = fut.result()
                    except Exception as e:
                        print(f"  {src} {game}: fetch failed ({e})")
                        results[src] = ({}, None)
            for src in sources:  # xskt last: its Lotto prize table wins in `extra`
                got, cur = results.get(src, ({}, None))
                accepted_got = {}
                for did, o in got.items():
                    if did > window and not _accept_live_obs(game, did, src, o, stored_verified, stored_anchored_slots):
                        continue
                    accepted_got[did] = o
                    if did > window:
                        obs[did][src] = {"date": o["date"], "numbers": o["numbers"]}
                    ex_o = {k: o[k] for k in ("prizes", "jackpot") if o.get(k) is not None}
                    if ex_o:
                        extra_by_src[did][src] = ex_o
                    extra[did] = {**extra.get(did, {}), **{k: v for k, v in o.items() if v is not None}}
                if cur is not None and accepted_got:
                    jk_obs[src] = cur
                    jk_did[src] = max(accepted_got)
            if game == "lotto535":
                for src in ("html:xskt", "html:kqdt"):
                    if src not in jk_obs:
                        continue
                    s_got, s_cur = results.get(src, ({}, None))
                    if s_got and s_cur is not None:
                        top_id = max(s_got)
                        top_jp = s_got[top_id].get("jackpot")
                        prev_jp = s_got.get(top_id - 1, {}).get("jackpot")
                        stale_prev = (
                            top_jp is not None and prev_jp is not None and prev_jp != top_jp and s_cur == prev_jp
                        )
                        stale_below = top_jp is not None and top_jp <= 12_000_000_000 and s_cur < top_jp
                        if stale_prev or stale_below:
                            print(
                                f"WARNING: ignoring stale {src.removeprefix('html:')} lotto535 banner jackpot {s_cur:,} (latest #{top_id} is {top_jp:,})",
                                flush=True,
                            )
                            jk_obs[src] = top_jp
            if jk_did:
                top_did = max(jk_did.values())
                jk_obs = {s: v for s, v in jk_obs.items() if jk_did.get(s) == top_did}
            val, status, sources, note = consensus_jackpot(jk_obs, game)
            now_iso = datetime.datetime.now(VN).isoformat()
            if game == "power655":
                summary["jackpots"][game]["jackpot1"] = val
                summary["jackpots"][game]["fetched_at"] = now_iso
                summary["jackpots"][game]["sources"] = sources
                summary["jackpots"][game]["status"] = status
                if note:
                    summary["jackpots"][game]["note"] = note
            elif game == "mega645":
                summary["jackpots"][game]["jackpot"] = val
                summary["jackpots"][game]["fetched_at"] = now_iso
                summary["jackpots"][game]["sources"] = sources
                summary["jackpots"][game]["status"] = status
                if note:
                    summary["jackpots"][game]["note"] = note
            elif game == "lotto535":
                summary["jackpots"][game] = {
                    "jackpot": val,
                    "split_next": bool(val and val > 12_000_000_000),
                    "fetched_at": now_iso,
                    "sources": sources,
                    "status": status,
                    **({"note": note} if note else {}),
                }
                summary["lotto_jackpot"] = val
            for d in sorted(
                {
                    next(iter(v.values()))["date"]
                    for k, v in obs.items()
                    if k > window and len(v) < 2 and "html:minhngoc" not in v
                }
            ):
                for did, o in fetch_web("html:minhngoc", game, d)[0].items():
                    if did > window and _accept_live_obs(
                        game, did, "html:minhngoc", o, stored_verified, stored_anchored_slots
                    ):
                        obs[did]["html:minhngoc"] = o
        bref = None
        if (
            game == "bingo18"
        ):  # live web sources: minhngoc (all 159 draws/day) + minhchinh (date page + ajax pages + per-draw)
            today = datetime.datetime.now(VN).date()
            for d in (today - datetime.timedelta(days=1), today):
                for did, o in fetch_web("html:minhngoc", game, d)[0].items():
                    if did > window and _accept_live_obs(
                        game, did, "html:minhngoc", o, stored_verified, stored_anchored_slots
                    ):
                        obs[did]["html:minhngoc"] = o
            for did, o in fetch_web("html:minhchinh", game, today)[0].items():
                if did > window and _accept_live_obs(
                    game, did, "html:minhchinh", o, stored_verified, stored_anchored_slots
                ):
                    obs[did]["html:minhchinh"] = o
            for p in range(2, 22):  # 10 draws/page: walk back until every recent draw in window has html:minhchinh
                need_mc = [k for k, v in obs.items() if k > window and "html:minhchinh" not in v]
                if not need_mc:
                    break
                got = fetch_web("html:minhchinh", game, page=p)[0]
                for did, o in got.items():
                    if did > window and _accept_live_obs(
                        game, did, "html:minhchinh", o, stored_verified, stored_anchored_slots
                    ):
                        obs[did]["html:minhchinh"] = o
                if not got or min(got) <= min(need_mc):
                    break
            if db:  # verify any bought Bingo18 ticket whose draw was older than the ajax pages
                need = {
                    r["draw_id"]
                    for r in db.get_all(
                        "tickets",
                        {"select": "draw_id", "game": "eq.bingo18", "draw_id": f"gt.{window}"},
                        order="id",
                    )
                    if r.get("draw_id")
                }
                for did in sorted(need - {k for k, v in obs.items() if "html:minhchinh" in v}):
                    for k, o in fetch_web("html:minhchinh", game, draw_id=did)[0].items():
                        if k > window and _accept_live_obs(
                            game, k, "html:minhchinh", o, stored_verified, stored_anchored_slots
                        ):
                            obs[k]["html:minhchinh"] = o
            seen = [
                {"draw_id": did, "draw_date": next(iter(o.values()))["date"].isoformat()} for did, o in obs.items() if o
            ]
            bref = bingo_ref(
                (
                    db.get(
                        "draws",
                        {"select": "draw_id,draw_date", "game": "eq.bingo18", "order": "draw_id.desc", "limit": 800},
                    )
                    if db
                    else []
                )
                + seen
            )
            if bref:
                summary["bingo_ref"] = {
                    "date": bref[0],
                    "first_id": bref[1],
                }  # read by the app's Bingo18 ids (setBingoRefs)
        pruned = prune_slot_collisions(game, obs)
        if db and pruned:
            for did, src in pruned:
                if (did, src) in stored_keys:
                    db.delete("draw_sources", {"game": f"eq.{game}", "draw_id": f"eq.{did}", "source": f"eq.{src}"})
            emptied_dids = {did for did, _ in pruned if did not in obs}
            for did in sorted(emptied_dids):
                db.delete("draws", {"game": f"eq.{game}", "draw_id": f"eq.{did}"})
        pruned_set = set(pruned)
        if game == "power655" and obs:
            # Recompute Jackpot 2 AFTER pruning slot-colliding sources so corrupted sources cannot override it
            for did in sorted((k for k in obs if k > window), reverse=True):
                prizes_cand = None
                for src_ex in ("html:xskt", "html:kqdt", "html:minhngoc"):
                    if (did, src_ex) in pruned_set:
                        continue
                    prizes_cand = extra_by_src.get(did, {}).get(src_ex, {}).get("prizes")
                    if prizes_cand:
                        break
                if prizes_cand:
                    j2 = next((p for p in prizes_cand if p.get("tier") == "Jpot2"), None)
                    if j2:
                        summary["jackpots"][game]["jackpot2"] = j2["value"] if j2["winners"] == 0 else 3_000_000_000
                        break
        draws, sources = [], []
        st = collections.Counter()
        for did in sorted(obs):
            status, best, note = consensus(obs[did], game)
            st[status] += 1
            t = draw_time(game, did, best["date"], bref)
            draw_at = datetime.datetime.combine(best["date"], datetime.time.fromisoformat(t), VN)
            # Actual prize table / jackpot (Lotto split draws, Power/Mega pots), merged into the full draw row because
            # Postgres INSERT ... ON CONFLICT checks NOT NULL columns (draw_date, draw_time, draw_at, numbers) before conflict.
            ex = {}
            if did > window:
                for src_ex in ("html:minhngoc", "html:kqdt", "html:xskt"):
                    o_src = obs[did].get(src_ex)
                    if not o_src:
                        continue
                    if o_src["date"] == best["date"] and canon(game, o_src["numbers"]) == best["numbers"]:
                        for k in ("prizes", "jackpot"):
                            if extra_by_src.get(did, {}).get(src_ex, {}).get(k):
                                ex[k] = extra_by_src[did][src_ex][k]
            draws.append(
                {
                    "game": game,
                    "draw_id": did,
                    "draw_date": best["date"].isoformat(),
                    "draw_time": t,
                    "draw_at": draw_at.isoformat(),
                    "numbers": best["numbers"],
                    "status": status,
                    "note": note,
                    "updated_at": datetime.datetime.now(VN).isoformat(),
                    **ex,
                }
            )
            for src, o in obs[did].items():
                sources.append(
                    {
                        "game": game,
                        "draw_id": did,
                        "source": src,
                        "numbers": o["numbers"],
                        "draw_date": o["date"].isoformat(),
                        "payload_hash": hashlib.sha1(json.dumps(o["numbers"]).encode()).hexdigest(),
                    }
                )
        summary["games"][game] = {"since": since, "rows": len(draws), "status": dict(st)}
        print(f"{game}: {len(draws)} rows from id>{window} {dict(st)}")
        if db:
            db.upsert("draw_sources", sources, "game,draw_id,source")
            for batch in group_by_keys(draws):
                db.upsert("draws", batch, "game,draw_id")
    if db:
        prev = db.get("sync_runs", {"select": "summary", "order": "id.desc", "limit": 1})
        prev_sum = (prev[0].get("summary") or {}) if prev else {}
        if games is not None:
            for g in ("power655", "mega645", "lotto535"):
                if g not in target_games and (prev_sum.get("jackpots") or {}).get(g):
                    summary["jackpots"][g] = dict(prev_sum["jackpots"][g])
                    if g == "lotto535" and summary["jackpots"][g].get("jackpot") is not None:
                        summary["lotto_jackpot"] = summary["jackpots"][g]["jackpot"]
            if "bingo18" not in target_games and prev_sum.get("bingo_ref"):
                summary["bingo_ref"] = prev_sum["bingo_ref"]
        for k in ("methods", "signal", "market", "worth", "backtest"):
            if prev_sum.get(k) is not None:
                summary[k] = prev_sum[k]
        if "backtest" not in summary:
            bt = db.get(
                "sync_runs", {"select": "summary", "summary->>backtest": "not.is.null", "order": "id.desc", "limit": 1}
            )
            if bt and (bt[0].get("summary") or {}).get("backtest") is not None:
                summary["backtest"] = bt[0]["summary"]["backtest"]
        sd = split_date(
            db.get(
                "draws",
                {"select": "draw_date,draw_time,prizes", "game": "eq.lotto535", "order": "draw_id.desc", "limit": 12},
            )[::-1]
        )
        summary["jackpots"]["lotto535"]["split_date"] = (
            sd  # the planner buys split tickets on that day's 21:00 draw only
        )
        settle_tickets(db)
        notify(db, summary.get("lotto_jackpot"), sd, summary.get("jackpots"))
        # Never store summary['alerts'] in public vietlott_sync_runs (alerts live in private vietlott_alert_log)
        if sync_run_id is not None:
            db.patch("sync_runs", {"id": f"eq.{sync_run_id}"}, {"ran_at": summary["ran_at"], "summary": summary})
        elif callable(_track_run_id):
            inserted = db.insert_one("sync_runs", {"summary": summary})
            if isinstance(inserted, dict) and inserted.get("id") is not None:
                _track_run_id(inserted["id"])
        else:
            db.upsert("sync_runs", [{"summary": summary}], "id")
    return summary


def due_draws_today(now):
    """Scheduled (game, draw_date, draw_time) slots whose draw time has arrived on `now`'s VN date."""
    now_vn = now.astimezone(VN)
    d = now_vn.date()
    out = []
    for game, wds in WEEKDAYS.items():
        if d.weekday() not in wds:
            continue
        times = ("13:00", "21:00") if game == "lotto535" else (DRAW_TIME[game],)
        for t in times:
            at = datetime.datetime.combine(d, datetime.time.fromisoformat(t), VN)
            if at <= now_vn:
                out.append((game, d.isoformat(), t))
    return out


def pending_due_games(db, now):
    """Games with a scheduled draw today (<= now) not yet 'verified', or a bought ticket drawn in the last 12 h still unsettled."""
    if not db:
        return set()
    now_vn = now.astimezone(VN)
    today = now_vn.date().isoformat()
    today_draws = db.get("draws", {"select": "game,draw_date,draw_time,status", "draw_date": f"eq.{today}"})
    verified = {
        (r["game"], r["draw_date"], str(r.get("draw_time") or "")[:5])
        for r in today_draws
        if r.get("status") in ("verified", "official")
    }
    pending = {game for game, d, t in due_draws_today(now_vn) if (game, d, t) not in verified}
    # A 'conflict' today (often a scrape of a half-typed page) must be re-read while sources settle, or it stays until the next
    # cron run and every ticket on that draw reads "đang kiểm tra" for hours.
    # Only recent ones (draw time within 2 h): Bingo18 draws ~160 times a day, and one old conflict must not pin every
    # --watch run to its full max-wait.
    recent = now_vn - datetime.timedelta(hours=2)
    for r in today_draws:
        if r.get("status") != "conflict":
            continue
        try:
            at = datetime.datetime.combine(
                datetime.date.fromisoformat(r["draw_date"]),
                datetime.time.fromisoformat(str(r.get("draw_time") or "00:00")[:5]),
                VN,
            )
        except (TypeError, ValueError):
            continue
        if recent <= at <= now_vn:
            pending.add(r["game"])
    # Final daily Bingo18 sweep (21:54–22:10 ICT): wait until the 21:54 draw reaches verified
    if datetime.time(21, 54) <= now_vn.time() <= datetime.time(22, 10):
        if ("bingo18", today, "21:54") not in verified:
            pending.add("bingo18")
    # Also poll any game where a player has a bought ticket drawn in the last 12 h not yet settled/conflict
    cutoff = now_vn - datetime.timedelta(hours=12)
    tickets = db.get_all("tickets", {"select": "id,game,draw_date,draw_at"}, order="id")
    settled_or_conflict = {
        r["ticket_id"]
        for r in db.get_all("settlements", {"select": "ticket_id,status"}, order="ticket_id")
        if r.get("status") in ("settled", "conflict")
    }
    for t in tickets:
        if t["id"] in settled_or_conflict or not t.get("draw_at"):
            continue
        at = datetime.datetime.fromisoformat(t["draw_at"]).astimezone(VN)
        if cutoff <= at <= now_vn:
            pending.add("max3d" if t["game"] == "max3dplus" else t["game"])
    return pending


def watch(
    db, max_wait_sec=1200, interval_sec=25, sleep_fn=time.sleep, now_fn=lambda: datetime.datetime.now(VN), runner=run
):
    """Post-draw watch loop: runs an initial full crawl immediately (persisting provisional results as soon as 1 source
    publishes), then polls only pending due games every `interval_sec` until all reach `verified` or `max_wait_sec` expires."""
    lock_holder = f"watch:{os.getpid()}:{uuid.uuid4().hex[:8]}"
    if db and not acquire_crawl_lock(db, lock_holder, ttl_sec=max(600, max_wait_sec + 180)):
        print("watch skipped: another runner holds vietlott_crawl_lock", flush=True)
        return {"skipped": True, "reason": "lock_held"}
    tracked_run_id = [None]
    try:
        if runner is run:
            summary = runner(
                db,
                lock_holder=lock_holder,
                _track_run_id=lambda rid: tracked_run_id.__setitem__(0, rid),
            )
        else:
            summary = runner(db)
        if not db or max_wait_sec <= 0:
            return summary
        elapsed = 0
        while elapsed < max_wait_sec:
            pending = pending_due_games(db, now_fn())
            if not pending:
                print("watch: all due draws and tickets verified")
                break
            wait = min(interval_sec, max_wait_sec - elapsed)
            print(
                f"watch: waiting {wait}s for verified results of {sorted(pending)} ({elapsed}/{max_wait_sec}s)...",
                flush=True,
            )
            sleep_fn(wait)
            elapsed += wait
            if runner is run:
                acquire_crawl_lock(db, lock_holder, ttl_sec=max(600, max_wait_sec - elapsed + 180))
                summary = runner(db, games=pending, lock_holder=lock_holder, sync_run_id=tracked_run_id[0])
            else:
                summary = runner(db, games=pending)
        return summary
    finally:
        release_crawl_lock(db, lock_holder)


VALID_TICKET_GAMES = frozenset({"power655", "mega645", "lotto535", "max3d", "max3dplus", "max3dpro", "bingo18"})
_STATUS_RANK = {"official": 0, "verified": 1, "single": 2, "mirror": 3, "conflict": 4}


def settle_tickets(db):
    all_tickets = db.get_all("tickets", {"select": "*"}, order="id")
    if not all_tickets:
        db.upsert("settlements", [], "ticket_id")
        print("settled 0 tickets")
        return

    # Incremental settlement: skip tickets already permanently 'settled' > 14 days ago unless
    # a manual/official/press draw source updated those draws.
    settled_rows = db.get_all("settlements", {"select": "ticket_id,status,settled_at"}, order="ticket_id")
    settled_at_by_id = {
        r["ticket_id"]: r.get("settled_at") for r in settled_rows if r.get("ticket_id") and r.get("status") == "settled"
    }
    reconciled_draws = set()
    try:
        latest_manual = db.get_all(
            "draw_sources",
            {
                "select": "game,draw_id,fetched_at",
                "source": "in.(official:vietlott.vn,official:vietlott-sms,manual,press)",
            },
            order="game,draw_id",
        )
        for src_r in latest_manual:
            reconciled_draws.add((src_r.get("game"), src_r.get("draw_id")))
    except Exception:
        latest_manual = []

    recent_cutoff = (datetime.datetime.now(VN).date() - datetime.timedelta(days=14)).isoformat()
    tickets = []
    for t in all_tickets:
        game = t.get("game")
        if game not in VALID_TICKET_GAMES:
            print(f"WARNING: skipping ticket {t.get('id')} with invalid game {game!r}", flush=True)
            continue
        data_game = "max3d" if game == "max3dplus" else game
        if (
            t["id"] not in settled_at_by_id
            or (t.get("draw_date") or "9999-12-31") >= recent_cutoff
            or (t.get("draw_id") is not None and (data_game, t["draw_id"]) in reconciled_draws)
        ):
            tickets.append(t)
    if not tickets:
        print(f"settled 0 active tickets ({len(all_tickets)} historical already settled)")
        return

    dates_by_game = collections.defaultdict(set)
    bingo_ids = set()
    for t in tickets:
        game = t["game"]
        if game == "bingo18":
            if t.get("draw_id") is not None:
                bingo_ids.add(t["draw_id"])
        elif t.get("draw_date"):
            data_game = "max3d" if game == "max3dplus" else game
            dates_by_game[data_game].add(t["draw_date"])

    draws_by_game_date = collections.defaultdict(list)
    for data_game, dates in dates_by_game.items():
        dates_list = sorted(dates)
        for i in range(0, len(dates_list), 200):
            chunk = dates_list[i : i + 200]
            rows = db.get_all(
                "draws",
                {
                    "select": "*",
                    "game": f"eq.{data_game}",
                    "draw_date": f"in.({','.join(chunk)})",
                },
                order="draw_id",
            )
            for d in rows:
                draws_by_game_date[(d["game"], d["draw_date"])].append(d)

    draws_by_bingo_id = collections.defaultdict(list)
    if bingo_ids:
        bingo_list = sorted(bingo_ids)
        for i in range(0, len(bingo_list), 200):
            chunk = bingo_list[i : i + 200]
            rows = db.get_all(
                "draws",
                {
                    "select": "*",
                    "game": "eq.bingo18",
                    "draw_id": f"in.({','.join(map(str, chunk))})",
                },
                order="draw_id",
            )
            for d in rows:
                draws_by_bingo_id[d["draw_id"]].append(d)

    out = []
    for t in tickets:
        try:
            game = t["game"]
            data_game = "max3d" if game == "max3dplus" else game
            if game == "bingo18":
                rows = list(draws_by_bingo_id.get(t.get("draw_id"), []))
            else:
                rows = list(draws_by_game_date.get((data_game, t.get("draw_date")), []))
                if game == "lotto535":
                    target_hhmm = "13:00" if t.get("draw_ti", 0) == 0 else "21:00"
                    rows = [r for r in rows if str(r.get("draw_time") or "")[:5] == target_hhmm]
            if not rows:
                status = (
                    "open"
                    if datetime.datetime.fromisoformat(t["draw_at"]) > datetime.datetime.now(VN)
                    else "unverified"
                )
                out.append(
                    {
                        "ticket_id": t["id"],
                        "status": status,
                        "prize_label": None,
                        "prize_rule": None,
                        "prize_after_tax": None,
                        "draw_status": None,
                    }
                )
                continue
            rows.sort(key=lambda r: (_STATUS_RANK.get(r.get("status"), 99), r.get("draw_id") or 0))
            d = rows[0]
            if d["status"] == "conflict":
                out.append(
                    {
                        "ticket_id": t["id"],
                        "status": "conflict",
                        "prize_label": None,
                        "prize_rule": None,
                        "prize_after_tax": None,
                        "draw_status": "conflict",
                    }
                )
                continue
            if game == "bingo18":
                label, amt = settle_bingo(t["pick"]["bet"], d["numbers"], t["stake"])
            elif (sp := _to_system_pick(game, t["pick"])) is not None:
                label, amt = settle_system(game, sp, d["numbers"], d.get("prizes"))
            else:
                label, amt = settle(game, t["pick"], d["numbers"], t["stake"])
                v = paid(game, label, d.get("prizes"))
                if v is not None:
                    amt = v * t["stake"] // 10000
            out.append(
                {
                    "ticket_id": t["id"],
                    "status": "provisional" if d["status"] in ("single", "mirror") else "settled",
                    "prize_label": label,
                    "prize_rule": amt,
                    "prize_after_tax": after_tax(amt, t["draw_date"]),
                    "draw_status": d["status"],
                }
            )
        except Exception as e:
            print(f"WARNING: failed to settle ticket {t.get('id')}: {e}", flush=True)
    db.upsert("settlements", out, "ticket_id")
    print(f"settled {len(out)} tickets")


# ----------------------------------------------------------------------------- email alerts (Resend, optional)
def due_missing(last_at, now):
    """Scheduled draws (non-Bingo) drawn more than 3 h ago, i.e. still without a result after the next crawl, newest last."""
    out = []
    for game, at0 in last_at.items():
        d = at0.astimezone(VN).date()
        while d <= now.astimezone(VN).date():
            if d.weekday() in WEEKDAYS[game]:
                for t in ("13:00", "21:00") if game == "lotto535" else (DRAW_TIME[game],):
                    at = datetime.datetime.combine(d, datetime.time.fromisoformat(t), VN)
                    if at0 < at <= now - datetime.timedelta(hours=3):
                        out.append(f"{game} {d.isoformat()} {t}")
            d += datetime.timedelta(days=1)
    return out


NAMES = {
    "power655": "Power 6/55",
    "mega645": "Mega 6/45",
    "lotto535": "Lotto 5/35",
    "max3d": "Max 3D",
    "max3dplus": "Max 3D+",
    "max3dpro": "Max 3D Pro",
    "bingo18": "Bingo18",
}


def month_report(tickets, now):
    """Pure: during the first 3 days of a month, {owner: {'month:YYYY-MM': text}} summing each owner's tickets of the month
    before (count, spent incl. fee, received as the ledger counts it: actual_won, else the prize after tax once settled)."""
    if now.day > 3:
        return {}
    last = now.replace(day=1) - datetime.timedelta(days=1)
    ym = f"{last.year}-{last.month:02d}"
    out = {}
    for t in tickets:
        if not t["draw_date"].startswith(ym):
            continue
        s = t.get("settlements") or {}
        o = out.setdefault(t["owner"], [0, 0, 0])
        o[0] += 1
        o[1] += t.get("stake", 10000) + (t.get("fee") or 0)
        if s.get("status") in ("settled", "provisional"):
            o[2] += t["actual_won"] if t.get("actual_won") is not None else (s.get("prize_after_tax") or 0)

    def vnd(v):
        return f"{v:,} đ".replace(",", ".")

    return {
        o: {
            f"month:{ym}": f"Tổng kết tháng {last.month}/{last.year}: mua {n} vé, chi {vnd(sp)}, nhận {vnd(g)}, "
            + (f"lỗ {vnd(sp - g)}." if g < sp else f"lãi {vnd(g - sp)}." if g > sp else "hòa vốn.")
            + (f" Xem cả năm ở “Năm {last.year} của bạn” trong Sổ vé." if last.month == 12 else "")
        }
        for o, (n, sp, g) in out.items()
    }


def claim_alerts(tickets, today):
    """Pure: {owner: {'claim:<id>:<15|14|7|3>': text}} once a won ticket the player must still claim (as claims() in lib/app.ts:
    a shop ticket, fee 0, with any prize, or over 10 triệu via Vietlott SMS/MoMo; amount received not recorded yet) has 15,
    14, 7, then 3, of its 60 days left (vietlott.vn quy định lĩnh thưởng: void after 60 days from the draw)."""
    out = collections.defaultdict(dict)
    for t in tickets:
        s = t.get("settlements") or {}
        label = s.get("prize_label") or ""
        if (
            s.get("status") not in ("settled", "provisional")
            or not label
            or "không trúng" in label.lower()
            or s.get("prize_rule") == 0
            or t.get("actual_won") is not None
        ):
            continue
        amount = s.get("prize_rule") if s.get("prize_rule") is not None else s.get("prize_after_tax")
        if (t.get("fee") or 0) > 0 and amount is not None and amount <= 10_000_000:
            continue
        deadline = datetime.date.fromisoformat(t["draw_date"]) + datetime.timedelta(days=60)
        left = (deadline - today).days
        for n in (15, 14, 7, 3):
            if 0 <= left <= n:
                out[t["owner"]][f"claim:{t['id']}:{n}"] = (
                    f"Còn {left} ngày để lĩnh thưởng vé {NAMES.get(t['game'], t['game'])} ngày {'/'.join(reversed(t['draw_date'].split('-')))} "
                    f"({label}), hạn {deadline:%d/%m/%Y}. Xem cách lĩnh ở trang Hôm nay; đã nhận tiền thì bấm “Đã nhận tiền” để thôi nhắc."
                )
    return out


FIXED_RTP = {"bingo18": 0.5694, "max3dpro": 0.551, "max3dplus": 0.548, "max3d": 0.546}
DEFAULT_SALES = {"power655": (0.127, 0.655), "mega645": (2.597, 0.536)}
POWER655_OVERFLOW_CAP = 300_000_000_000


def _shared_after_tax(pot, lam):
    if not (pot and pot > 0):
        return 0.0
    if lam < 1e-9:
        return float(after_tax(pot))
    if lam > 80:
        return float(after_tax(pot / (1.0 + lam)))
    p, total, mass = math.exp(-lam), 0.0, 0.0
    max_k = min(120, max(25, math.ceil(lam + 8.0 * math.sqrt(lam))))
    for k in range(max_k + 1):
        total += p * after_tax(pot / (1 + k))
        mass += p
        p = p * lam / (k + 1)
    if mass < 1.0:
        total += (1.0 - mass) * after_tax(pot / (1.0 + lam))
    return total


def _expected_return_jp(game, j_main, j2=0, market=None):
    sales_map = (market or {}).get("sales") or DEFAULT_SALES
    fit = sales_map.get(game) or DEFAULT_SALES[game]
    sales = float(fit[0]) * (max(0.0, float(j_main)) ** float(fit[1])) if fit else 0.0
    if game == "power655":
        odds1, odds2 = 28_989_675.0, 28_989_675.0 / 6.0
        lam1, lam2 = sales / odds1, sales / odds2
        r = 0.1345 + _shared_after_tax(j_main, lam1) / odds1 / 10_000.0
        j2_val = float(j2 or 0)
        p_over = math.exp(-lam1) if j_main > POWER655_OVERFLOW_CAP else 0.0
        jp2_pay = (
            (1.0 - p_over) * _shared_after_tax(j2_val, lam2)
            + p_over * _shared_after_tax(j2_val + (j_main - POWER655_OVERFLOW_CAP), lam2)
            if p_over > 0
            else _shared_after_tax(j2_val, lam2)
        )
        return r + jp2_pay / odds2 / 10_000.0
    odds = 8_145_060.0
    return 0.137 + _shared_after_tax(j_main, sales / odds) / odds / 10_000.0


def _break_even_jp(game, jackpots, market, floor):
    j2 = ((jackpots.get("power655") or {}).get("jackpot2") or 0) if game == "power655" else 0
    lo, hi = 0.0, 1e12
    if _expected_return_jp(game, hi, j2, market) < floor:
        return None
    for _ in range(50):
        mid = (lo + hi) / 2.0
        if _expected_return_jp(game, mid, j2, market) >= floor:
            hi = mid
        else:
            lo = mid
    return int(math.ceil(hi / 1e9) * 1_000_000_000)


def worth_alerts(jackpots, worth, settings, now=None, market=None):
    """Pure: {owner: {'worth:game:jackpot': text}} when a Power/Mega jackpot reaches each player's personal break-even
    threshold (computed from their enabled fixed-game floor, live Power 6/55 Jackpot 2 / >300 tỷ overflow, and market.sales;
    falling back to summary.worth when neither market nor fixed-game plan entries are present)."""
    out = {}
    now_dt = now or datetime.datetime.now(VN)
    ty = lambda v: f"{v / 1e9:.1f}".replace(".", ",") + " tỷ"
    need_cache = {}
    for g, cur in (
        ("power655", (jackpots.get("power655") or {}).get("jackpot1")),
        ("mega645", (jackpots.get("mega645") or {}).get("jackpot")),
    ):
        if not cur:
            continue
        entry = jackpots.get(g) or {}
        if entry.get("status") == "conflict":
            continue
        if entry.get("fetched_at"):
            try:
                fa = datetime.datetime.fromisoformat(entry["fetched_at"])
                if (now_dt - fa).total_seconds() > 24 * 3600:
                    continue
            except Exception:
                continue
        for r in settings:
            plan = r.get("plan") or {}
            if not (plan.get(g) or {}).get("on"):
                continue
            has_fixed_cfg = any(fg in plan for fg in FIXED_RTP)
            if market is not None or has_fixed_cfg:
                floor = max((FIXED_RTP[fg] for fg in FIXED_RTP if (plan.get(fg) or {}).get("on")), default=0.0)
                if floor > 0:
                    ck = (g, floor)
                    if ck not in need_cache:
                        need_cache[ck] = _break_even_jp(g, jackpots, market, floor)
                    need = need_cache[ck]
                else:
                    need = (worth or {}).get(g)
                    if need is None and market is not None:
                        ck = (g, FIXED_RTP["bingo18"])
                        if ck not in need_cache:
                            need_cache[ck] = _break_even_jp(g, jackpots, market, FIXED_RTP["bingo18"])
                        need = need_cache[ck]
            else:
                need = (worth or {}).get(g)
            if need and cur >= need:
                out.setdefault(r["owner"], {})[f"worth:{g}:{cur}"] = (
                    f"{NAMES[g]} đáng mua: jackpot đang {ty(cur)}, vượt mức khoảng {ty(need)}. Kế hoạch của bạn có vé {NAMES[g]} ở kỳ tới."
                )
    return out


ALLOWED_PUSH_DOMAINS = (
    "googleapis.com",
    "push.apple.com",
    "push.services.mozilla.com",
    "notify.windows.com",
)


def is_valid_push_endpoint(endpoint):
    """Check that a web push subscription endpoint uses HTTPS and targets an allowed
    browser push service domain (Google, Apple, Mozilla, Microsoft)."""
    if not isinstance(endpoint, str) or not endpoint.strip():
        return False
    try:
        p = urllib.parse.urlparse(endpoint)
        if (p.scheme or "").lower() != "https":
            return False
        host = (p.hostname or "").lower()
        if not host:
            return False
        return any(host == d or host.endswith("." + d) for d in ALLOWED_PUSH_DOMAINS)
    except Exception:
        return False


valid_push_endpoint = is_valid_push_endpoint
is_valid_endpoint = is_valid_push_endpoint
valid_endpoint = is_valid_push_endpoint


def push(db, new, extra_by_owner=None, ttl=86400):
    """Web push of each owner's new alerts ({owner: [text]}) to every phone they turned notifications on for
    (vietlott_push). Needs VAPID_PRIVATE_KEY (the public half is NEXT_PUBLIC_VAPID_PUBLIC_KEY in the app); a subscription
    the browser dropped (404/410) or with an invalid endpoint is deleted."""
    key = os.environ.get("VAPID_PRIVATE_KEY")
    if not key or not any(new.values()):
        return print("push skipped" + ("" if key else " (no VAPID_PRIVATE_KEY)"))
    from pywebpush import webpush, WebPushException  # only in CI (crawler/requirements.txt); tests never get this far

    for s in db.get_all("push", {"select": "endpoint,owner,p256dh,auth"}, order="endpoint"):
        endpoint = s.get("endpoint")
        if not is_valid_push_endpoint(endpoint):
            print(f"invalid push endpoint pruned: {endpoint}")
            if endpoint:
                db.delete("push", {"endpoint": f"eq.{endpoint}"})
            continue
        texts = list(dict.fromkeys(new.get(s["owner"]) or []))
        if not texts:
            continue
        won = any(t.startswith(("🎉 Trúng", "Trúng")) for t in texts)
        title = "🎉 Chúc mừng bạn vừa trúng thưởng!" if won else "Vietlott Fortune"
        extra = (extra_by_owner or {}).get(s["owner"]) or {}
        payload = {
            "title": title,
            "body": "\n".join(texts)[:400],
            "url": "/so-ve" if any(t.startswith(("🎉 Trúng", "Trúng", "Tổng kết", "Còn ")) for t in texts) else "/",
            "win": won,
            **extra,
        }
        data = json.dumps(payload, ensure_ascii=False)
        try:
            webpush(
                {"endpoint": endpoint, "keys": {"p256dh": s["p256dh"], "auth": s["auth"]}},
                data,
                vapid_private_key=key,
                vapid_claims={"sub": "mailto:info@cyberskill.world"},
                ttl=ttl,
                timeout=15,
            )
            print("push sent")
        except WebPushException as e:
            code = e.response.status_code if e.response is not None else None
            print(f"push failed {code}")
            if code in (404, 410):
                db.delete("push", {"endpoint": f"eq.{endpoint}"})
        except Exception as e:
            print(f"push error for {endpoint}: {e}")
            if isinstance(e, ValueError):
                db.delete("push", {"endpoint": f"eq.{endpoint}"})


def split_soon_alerts(jp, split, settings):
    """Pure: {owner: {'lotto_soon:jackpot': text}} while the Lotto 5/35 jackpot is 11 tỷ or more and no split day is set yet
    (at 12 tỷ unwon, the next day's 21:00 draw shares it out), for players whose plan has Lotto 5/35, with what to set aside
    for their split-day tickets (plan splitTickets, 10 by default)."""
    if split or not jp or jp < 11_000_000_000:
        return {}
    out = {}
    for r in settings:
        lp = (r.get("plan") or {}).get("lotto535") or {}
        if not lp.get("on"):
            continue
        n = lp.get("splitTickets") or 10
        out[r["owner"]] = {
            f"lotto_soon:{jp}": f"Lotto 5/35 sắp có ngày chia giải: jackpot đang {jp / 1e9:.1f} tỷ, mốc là 12 tỷ. ".replace(
                ".", ",", 1
            )
            + f"Nếu jackpot vượt 12 tỷ mà không ai trúng, kỳ 21:00 hôm sau là ngày chia giải, ngày đáng mua nhất. Kế hoạch của bạn mua {n} vé hôm đó: nên để dành khoảng {n * 10000:,} đ.".replace(
                ",", "."
            )
        }
    return out


def per_user(wins, shared, emails, ops=None, admins=()):
    """Pure: {owner: {key: text}} for every owner in `emails` or `admins`: that owner's wins, shared alerts (Lotto split)
    for everyone, and operational alerts (missing results, source conflicts) only for verified admins."""
    owners = {o for o in (set(emails) | set(admins)) if o}
    return {o: {**shared, **((ops or {}) if o in admins else {}), **wins.get(o, {})} for o in owners}


def send_resend_email(api_key, to_email, subject, body, post_fn=None, sleep_fn=time.sleep):
    """Send an email via Resend with bounded retry on 429/5xx/network errors. Returns 'ok', 'permanent_err', or 'transient_err'."""
    post = post_fn or requests.post
    from_addr = os.environ.get("RESEND_FROM") or "Vietlott Fortune <onboarding@resend.dev>"
    for attempt in range(3):
        try:
            r = post(
                "https://api.resend.com/emails",
                timeout=30,
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "from": from_addr,
                    "to": [to_email],
                    "subject": subject,
                    "text": body,
                },
            )
            print(f"email {r.status_code} {r.text[:200]}")
            if 200 <= r.status_code < 300:
                return "ok"
            if r.status_code == 403 and "onboarding@resend.dev" in from_addr:
                print(
                    "WARNING: Resend rejected onboarding@resend.dev; configure verified domain in RESEND_FROM secret",
                    flush=True,
                )
            if r.status_code == 429 or r.status_code >= 500:
                if attempt < 2:
                    sleep_fn(1 << attempt)
                    continue
                return "transient_err"
            return "permanent_err"
        except requests.RequestException as e:
            print(f"email error ({e})", flush=True)
            if attempt < 2:
                sleep_fn(1 << attempt)
                continue
            return "transient_err"
    return "transient_err"


def notify(db, jp=None, split=None, jackpots=None):
    """Per-user alerts; email/push each user only the keys recent runs did not already record for them. Returns {owner: [keys]}."""
    now = datetime.datetime.now(VN)
    wins, shared, ops = collections.defaultdict(dict), {}, {}
    tickets = db.get_all(
        "tickets",
        {
            "select": "id,game,draw_date,owner,stake,fee,actual_won,settlements:vietlott_settlements(status,prize_label,prize_rule,prize_after_tax)"
        },
        order="id",
    )
    for o, m in month_report(tickets, now).items():
        wins[o].update(m)
    for o, m in claim_alerts(tickets, now.date()).items():
        wins[o].update(m)
    for t in tickets:
        s = t.get("settlements") or {}
        if s.get("status") in ("settled", "provisional") and s.get("prize_rule") != 0:
            amt = (
                "nhập số tiền thực nhận (jackpot/chia giải)"
                if s["prize_rule"] is None
                else f"+{s['prize_after_tax']:,} đ sau thuế".replace(",", ".")
            )
            day = "/".join(reversed(t["draw_date"].split("-")))
            wins[t["owner"]][f"win:{t['id']}"] = (
                f"🎉 Trúng: {NAMES.get(t['game'], t['game'])} ngày {day}, {s['prize_label']} ({amt})"
                + ("" if s["status"] == "settled" else " (tạm tính)")
            )
    last_at = {}
    for game in DRAW_TIME | {"lotto535": ""}:
        r = db.get(
            "draws",
            {"select": "draw_at", "game": f"eq.{game}", "status": "neq.conflict", "order": "draw_id.desc", "limit": 1},
        )
        if r:
            last_at[game] = datetime.datetime.fromisoformat(r[0]["draw_at"])
    for k in due_missing(last_at, now):
        ops[f"missing:{k}"] = f"Chưa có kết quả sau 2 lần đồng bộ: {k}"
    # ponytail: Bingo18 gaps are not alerted (mirrors skip draws routinely).
    if split:  # above 12 tỷ the Lotto 5/35 jackpot is shared out ("kỳ chia giải") the next day at 21:00; lower tiers pay far more
        shared[f"lotto_split:{split}"] = (
            f"Lotto 5/35: kỳ 21:00 ngày {'/'.join(reversed(split.split('-')))} là kỳ chia giải (jackpot {jp or 0:,} đ không ai trúng được chia cho giải Nhất đến Năm).".replace(
                ",", "."
            )
        )
    for r in db.get_all("draws", {"select": "game,draw_id,note", "status": "eq.conflict"}, order="game,draw_id"):
        ops[f"conflict:{r['game']}:{r['draw_id']}"] = f"Nguồn mâu thuẫn {r['game']} #{r['draw_id']}: {r['note']}"
    for game in TIER_KEY:  # Vietlott changing a fixed prize would silently mis-settle tickets and mis-rank games
        for did, tier, want, paid in prize_mismatches(
            game,
            db.get("draws", {"select": "draw_id,prizes", "game": f"eq.{game}", "order": "draw_id.desc", "limit": 3}),
        ):
            ops[f"prizes:{game}:{tier}:{paid}"] = (
                f"Bảng giải {NAMES[game]} {tier}: kỳ #{did} trả {paid:,} đ, app tính {want:,} đ. "
                "Kiểm tra cơ cấu giải mới rồi sửa PRIZES trong crawler/crawl.py."
            ).replace(",", ".")
    settings = db.get_all("settings", {"select": "owner,email,pause_until,plan"}, order="owner")
    emails = {r["owner"]: r["email"] for r in settings}
    paused = {
        r["owner"] for r in settings if (r.get("pause_until") or "") > now.date().isoformat()
    }  # no buying alerts while on a break
    last = db.get("sync_runs", {"select": "summary->worth,summary->market", "order": "id.desc", "limit": 1})
    for o, a in worth_alerts(
        jackpots or {},
        (last[0].get("worth") if last else None),
        [r for r in settings if r["owner"] not in paused],
        now=now,
        market=(last[0].get("market") if last else None),
    ).items():
        wins[o].update(a)
    for o, a in split_soon_alerts(jp, split, [r for r in settings if r["owner"] not in paused]).items():
        wins[o].update(a)
    admins = resolve_admin_owners(db)
    alerts = per_user(wins, shared, emails, ops, admins)
    for o in paused & alerts.keys():
        alerts[o] = {k: v for k, v in alerts[o].items() if k not in shared}
    try:
        recent_alert_runs = db.get(
            "alert_log", {"select": "alerts", "kind": "eq.crawl", "order": "id.desc", "limit": 200}
        )
    except requests.HTTPError as e:
        if e.response is not None and e.response.status_code == 404:
            recent_alert_runs = db.get("sync_runs", {"select": "summary->alerts", "order": "id.desc", "limit": 200})
        else:
            raise
    seen_by_owner = collections.defaultdict(set)
    for row in recent_alert_runs:
        row_alerts = (row or {}).get("alerts")
        if isinstance(row_alerts, list):
            for o in alerts:
                seen_by_owner[o].update(row_alerts)
        elif isinstance(row_alerts, dict):
            for o, ks in row_alerts.items():
                if isinstance(ks, list):
                    seen_by_owner[o].update(ks)
    key, out, log_out, pushed = os.environ.get("RESEND_API_KEY"), {}, {}, {}
    sent_email_count = 0
    for o, a in alerts.items():
        new = sorted(set(a) - seen_by_owner.get(o, set()))
        out[o] = sorted(a)
        log_out[o] = sorted(a)
        unique_msgs = list(dict.fromkeys(a[k] for k in new))
        pushed[o] = unique_msgs
        email_addr = emails.get(o)
        print(f"alerts {email_addr or o}: {len(a)} current, {len(new)} new")
        if unique_msgs and key and email_addr:
            if sent_email_count > 0:
                time.sleep(0.55)
            body = "\n".join(unique_msgs) + "\n\nMở Vietlott Fortune: https://vietlott.cyberskill.world"
            status_mail = send_resend_email(
                key,
                email_addr,
                f"Vietlott Fortune: {len(unique_msgs)} thông báo mới",
                body,
            )
            sent_email_count += 1
            if status_mail == "transient_err":
                log_out[o] = sorted(set(a) - set(new))
    if out:
        try:
            db.upsert("alert_log", [{"kind": "crawl", "alerts": log_out}], "id")
        except requests.HTTPError as e:
            if e.response is None or e.response.status_code != 404:
                raise
    push(db, pushed)
    return out


def resolve_admin_owners(db):
    """Return verified admin owner UUIDs via service_role RPC vietlott_get_admin_owners(); if not deployed yet (HTTP 404),
    falls back to vietlott_members + GoTrue Admin API (/auth/v1/admin/users) requiring email_confirmed_at."""
    admin_rows = None
    try:
        admin_rows = db.rpc("vietlott_get_admin_owners")
    except requests.HTTPError as e:
        if e.response is None or e.response.status_code != 404:
            raise
    if admin_rows is None:
        print(
            "WARNING: vietlott_get_admin_owners RPC missing (404); resolving via vietlott_members + Auth API",
            flush=True,
        )
        member_rows = db.get("members", {"select": "email"})
        try:
            users = db.auth_users()
        except Exception as auth_err:
            print(f"WARNING: Auth Admin API unavailable ({auth_err}); skipping operator alerts", flush=True)
            return set()
        by_email = collections.defaultdict(list)
        for u in users:
            if u.get("id") and u.get("email") and u.get("email_confirmed_at"):
                by_email[u["email"].strip().lower()].append(u["id"])
        admin_rows = []
        for r in member_rows:
            ids = by_email.get((r.get("email") or "").strip().lower())
            if ids:
                admin_rows.extend({"owner": uid, "email": r.get("email")} for uid in ids)
            else:
                admin_rows.append({"owner": None, "email": r.get("email")})
    admins = set()
    for r in admin_rows:
        o = r.get("owner")
        if not o:
            print(f"WARNING: admin account {r.get('email')} missing or unconfirmed in auth.users", flush=True)
            continue
        admins.add(o)
    return admins


class FakeDB(Supa):
    """In-memory stand-in for PostgREST in selftest: supports filtering, sorting, offset/limit, rpc(), patch(), insert_one(),
    and NOT NULL + uniform-key checks matching PostgREST."""

    NOT_NULL = {
        "draws": ("game", "draw_id", "draw_date", "draw_time", "draw_at", "numbers"),
        "draw_sources": ("game", "draw_id", "source", "numbers", "draw_date"),
        "settlements": ("ticket_id", "status"),
        "sync_runs": ("summary",),
    }

    def __init__(self, tables, missing=frozenset()):
        self.t, self.missing = tables, set(missing)
        self.posted, self.deleted = collections.defaultdict(list), collections.defaultdict(list)
        self.locks = {}

    def get(self, table, params):
        if table in self.missing:
            resp = requests.Response()
            resp.status_code = 404
            raise requests.HTTPError(f"404 Client Error: Not Found for {table}", response=resp)
        rows = list(self.t.get(table, []))
        for k, v in params.items():
            if not isinstance(v, str):
                continue
            if v.startswith(("eq.", "neq.")):
                op, val = v.split(".", 1)
                rows = [r for r in rows if (str(r.get(k)) == val) == (op == "eq")]
            elif v.startswith("in."):
                raw = v[3:]
                if raw.startswith("(") and raw.endswith(")"):
                    raw = raw[1:-1]
                vals = set(raw.split(",")) if raw else set()
                rows = [r for r in rows if r.get(k) is not None and str(r.get(k)) in vals]
            elif v.startswith("gte."):
                val = v[4:]
                rows = [r for r in rows if r.get(k) is not None and str(r.get(k)) >= val]
            elif v.startswith("gt."):
                val = v[3:]
                rows = [
                    r
                    for r in rows
                    if r.get(k) is not None
                    and (
                        r.get(k) > int(val)
                        if isinstance(r.get(k), int) and val.lstrip("-").isdigit()
                        else str(r.get(k)) > val
                    )
                ]
            elif v.startswith("lte."):
                val = v[4:]
                rows = [
                    r
                    for r in rows
                    if r.get(k) is not None
                    and (
                        r.get(k) <= int(val)
                        if isinstance(r.get(k), int) and val.lstrip("-").isdigit()
                        else str(r.get(k)) <= val
                    )
                ]
            elif v.startswith("lt."):
                val = v[3:]
                rows = [r for r in rows if r.get(k) is not None and str(r.get(k)) < val]
        order = str(params.get("order", ""))
        if order.endswith(".desc"):
            rows.sort(key=lambda r: r.get(order[:-5]), reverse=True)
        start = int(params.get("offset", 0) or 0)
        return rows[start : start + params["limit"]] if "limit" in params else rows[start:]

    def rpc(self, fn, payload=None):
        if fn in self.missing:
            resp = requests.Response()
            resp.status_code = 404
            raise requests.HTTPError(f"404 Client Error: Not Found for {fn}", response=resp)
        payload = payload or {}
        if fn == "vietlott_get_admin_owners":
            return list(self.t.get("admin_owners", []))
        if fn == "vietlott_acquire_crawl_lock":
            name, holder = payload.get("p_name", "crawl"), payload.get("p_holder", "")
            cur = self.locks.get(name)
            if cur is None or cur == holder:
                self.locks[name] = holder
                return True
            return False
        if fn == "vietlott_release_crawl_lock":
            name, holder = payload.get("p_name", "crawl"), payload.get("p_holder", "")
            if self.locks.get(name) == holder:
                del self.locks[name]
            return None
        return None

    def patch(self, table, params, row):
        rows = self.t.get(table, [])
        eqs = [(k, v.split(".", 1)[1]) for k, v in params.items() if isinstance(v, str) and v.startswith("eq.")]
        for r in rows:
            if all(str(r.get(k)) == val for k, val in eqs):
                r.update(row)

    def insert_one(self, table, row):
        rows = self.t.setdefault(table, [])
        next_id = max((r.get("id", 0) for r in rows), default=0) + 1
        rec = {"id": next_id, **row}
        rows.append(rec)
        self.posted[table].append(rec)
        return rec

    def auth_users(self):
        if "auth_users" in self.missing:
            raise RuntimeError("Auth Admin API unavailable")
        return list(self.t.get("auth_users", []))

    def delete(self, table, params):
        rows = list(self.t.get(table, []))
        eqs = [(k, v.split(".", 1)[1]) for k, v in params.items() if isinstance(v, str) and v.startswith("eq.")]
        lts = [(k, v[3:]) for k, v in params.items() if isinstance(v, str) and v.startswith("lt.")]
        if eqs or lts:
            rows = [
                r
                for r in rows
                if not (
                    all(str(r.get(k)) == val for k, val in eqs)
                    and all(r.get(k) is not None and str(r.get(k)) < val for k, val in lts)
                )
            ]
        self.t[table] = rows
        self.deleted[table].append(params)

    def _post(self, table, batch, on_conflict):
        if len({tuple(r) for r in batch}) > 1:
            raise RuntimeError(f"{table} upsert failed 400: PGRST102 All object keys must match")
        for r in batch:
            for col in self.NOT_NULL.get(table, ()):
                if r.get(col) is None:
                    raise RuntimeError(
                        f'{table} upsert failed 400: 23502 null value in column "{col}" violates not-null constraint'
                    )
        self.posted[table] += batch


def selftest_settle_notify():
    """settle_tickets + notify end to end on FakeDB: a settled, an open and a conflicting ticket in one batch."""
    now = datetime.datetime.now(VN)
    later = now + datetime.timedelta(days=1)
    tk = lambda i, o, g, d, at, pick, stake=10000: {
        "id": i,
        "owner": o,
        "game": g,
        "draw_date": d,
        "draw_ti": 0,
        "draw_id": None,
        "draw_at": at,
        "pick": pick,
        "stake": stake,
        "actual_won": None,
    }
    tickets = [
        tk("m3", "a", "max3d", "2026-11-09", "2026-11-09T18:00:00+07:00", {"num": "516"}, 20000),
        tk("pw", "b", "power655", later.date().isoformat(), later.isoformat(), {"nums": [1, 2, 3, 4, 5, 6]}),
        tk("mg", "b", "mega645", "2026-11-08", "2026-11-08T18:00:00+07:00", {"nums": [1, 2, 3, 4, 5, 6]}),
        {
            **tk(
                "lt",
                "a",
                "lotto535",
                "2026-11-09",
                "2026-11-09T21:00:00+07:00",
                {"nums": [1, 2, 3, 10, 11], "special": 7},
            ),
            "draw_ti": 1,
        },
    ]
    m3 = ["111", "222", "516"] + [f"{n:03d}" for n in range(300, 317)]
    db = FakeDB(
        {
            "tickets": tickets,
            "settings": [
                {"owner": "a", "email": "a_changed@x"},
                {"owner": "b", "email": "A@x"},
                {"owner": "c", "email": "c@x", "pause_until": "2999-01-01"},
            ],
            "admin_owners": [
                {"owner": "a", "email": "A@x"},
                {"owner": None, "email": "missing_admin@x"},
            ],
            "sync_runs": [{"id": 1, "alerts": {}}],
            "draws": [
                {
                    "game": "max3d",
                    "draw_id": 1156,
                    "draw_date": "2026-11-09",
                    "draw_at": "2026-11-09T18:00:00+07:00",
                    "numbers": m3,
                    "status": "verified",
                    "note": None,
                },
                {
                    "game": "mega645",
                    "draw_id": 1586,
                    "draw_date": "2026-11-08",
                    "draw_at": "2026-11-08T18:00:00+07:00",
                    "numbers": [1, 2, 3, 4, 5, 6],
                    "status": "conflict",
                    "note": "xskt ≠ kqdt",
                },
                {
                    "game": "lotto535",
                    "draw_id": 998,
                    "draw_date": "2026-11-09",
                    "draw_time": "21:00:00",
                    "draw_at": "2026-11-09T21:00:00+07:00",
                    "numbers": [1, 2, 3, 4, 5, 6],
                    "status": "verified",
                    "note": None,
                    "prizes": [
                        {"tier": "J.pot", "winners": 0, "value": 7_600_000_000},
                        {"tier": "G.5", "winners": 3000, "value": 40_000},
                        {"tier": "KK", "winners": 20000, "value": 10_000},
                    ],
                },
            ],
        }
    )
    try:
        db._post("settlements", [{"a": 1}, {"a": 1, "b": 2}], "x")
        raise AssertionError("FakeDB must reject mixed keys")
    except RuntimeError:
        pass
    settle_tickets(db)  # raised PGRST102 before uniform()
    st = {r["ticket_id"]: r for r in db.posted["settlements"]}
    assert (
        st["m3"]["status"] == "settled" and st["m3"]["prize_label"] == "Giải Nhất" and st["m3"]["prize_rule"] == 700_000
    ), st["m3"]  # 20.000 đ stake: 2 × 350k
    assert st["pw"]["status"] == "open" and st["pw"]["prize_rule"] is None and st["mg"]["status"] == "conflict", st
    assert st["lt"]["prize_label"] == "Giải Năm" and st["lt"]["prize_rule"] == 40_000, st[
        "lt"
    ]  # paid by the prize table, not PRIZES' 30k
    for t in tickets:
        t["settlements"] = st[t["id"]]
    key = os.environ.pop("RESEND_API_KEY", None)  # never email from a test
    try:
        out = notify(db, 13_000_000_000, "2026-11-12")
        # Fallback when vietlott_get_admin_owners RPC is not yet applied (HTTP 404): requires email_confirmed_at
        db_no_view = FakeDB(
            {
                **db.t,
                "members": [{"email": "A@x"}, {"email": "unconf@x"}, {"email": "missing_admin@x"}],
                "auth_users": [
                    {"id": "a", "email": "a@x", "email_confirmed_at": "2026-11-01T00:00:00Z"},
                    {"id": "u_unconf", "email": "unconf@x", "email_confirmed_at": None},
                    {"id": "b", "email": "stranger@x", "email_confirmed_at": "2026-11-01T00:00:00Z"},
                ],
            },
            missing={"vietlott_get_admin_owners"},
        )
        out_fallback = notify(db_no_view, 13_000_000_000, "2026-11-12")
        assert out_fallback == out and "u_unconf" not in out_fallback, (out_fallback, out)
        # Fail-closed when both RPC and Auth Admin API are unavailable: notify() still succeeds without leaking ops alerts
        db_no_auth = FakeDB(
            {**db.t, "members": [{"email": "A@x"}]}, missing={"vietlott_get_admin_owners", "auth_users"}
        )
        out_closed = notify(db_no_auth, 13_000_000_000, "2026-11-12")
        assert "win:m3" in out_closed["a"] and not any(
            k.startswith(("conflict:", "missing:", "prizes:")) for k in out_closed["a"]
        ), out_closed
    finally:
        if key:
            os.environ["RESEND_API_KEY"] = key
    assert "win:m3" in out["a"] and not any(k.startswith("win:") for k in out["b"]), out
    assert (
        "lotto_split:2026-11-12" in out["a"]
        and "lotto_split:2026-11-12" in out["b"]
        and "lotto_split:2026-11-12" not in out["c"]
    ), out  # c is on a break
    assert "conflict:mega645:1586" in out["a"] and not any(
        k.startswith(("conflict:", "missing:", "prizes:")) for k in out["b"]
    ), out  # ops alerts: verified admins only; unauthorized account 'b' claiming admin email receives none
    assert "prizes:lotto535:G.5:40000" in out["a"] and not any(k.startswith("prizes:lotto535:KK") for k in out["a"]), (
        out
    )  # Giải Năm 30k -> 40k
    assert None not in out, out  # missing admin account skipped


def selftest_concurrency():
    """Verify concurrent fetch execution, worker error resilience, deterministic precedence,
    and database batch upsert with grouped key sets."""
    import time

    # 1. Test concurrent scraper fetch with deterministic merge & xskt precedence
    game = "power655"
    d = datetime.date(2026, 11, 7)
    nums = [5, 19, 20, 26, 44, 53, 39]

    def mock_fetch(src, g, **kwargs):
        # Varying delays verify completion order doesn't alter deterministic merge precedence
        if src == "html:xskt":
            time.sleep(0.01)
            return {
                1421: {
                    "date": d,
                    "numbers": nums,
                    "prizes": [{"tier": "J.pot", "winners": 2, "value": 22_636_747_050}],
                    "jackpot": None,
                }
            }, 30_000_000_000
        if src == "html:kqdt":
            time.sleep(0.03)
            return {
                1421: {
                    "date": d,
                    "numbers": nums,
                    "prizes": [{"tier": "G.1", "winners": 10, "value": 40_000_000}],
                    "jackpot": 45_273_494_100,
                }
            }, 45_273_494_100
        if src == "html:minhngoc":
            time.sleep(0.02)
            return {1421: {"date": d, "numbers": nums}}, None
        return {}, None

    sources = ("html:minhngoc", "html:kqdt", "html:xskt")
    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(sources)) as pool:
        futures = {pool.submit(mock_fetch, src, game): src for src in sources}
        for fut in concurrent.futures.as_completed(futures):
            src = futures[fut]
            try:
                results[src] = fut.result()
            except Exception:
                results[src] = ({}, None)

    obs = collections.defaultdict(dict)
    extra = {}
    jk_obs, jk_did = {}, {}
    for src in sources:
        got, cur = results.get(src, ({}, None))
        if cur is not None and got:
            jk_obs[src] = cur
            jk_did[src] = max(got)
        for did, o in got.items():
            obs[did][src] = {"date": o["date"], "numbers": o["numbers"]}
            extra[did] = {**extra.get(did, {}), **{k: v for k, v in o.items() if v is not None}}

    # Parser consensus verification
    status, best, _ = consensus(obs[1421], game)
    assert status == "verified"
    assert best["numbers"] == nums
    # Deterministic order preserves xskt precedence: xskt's prize list overwrote kqdt's
    assert extra[1421]["prizes"][0]["tier"] == "J.pot"
    assert extra[1421]["prizes"][0]["value"] == 22_636_747_050
    assert extra[1421]["jackpot"] == 45_273_494_100

    # 2. Worker thread error resilience: failed/timed-out thread returns empty results without crashing others
    def mock_fetch_failing(src, g, **kwargs):
        if src == "html:minhngoc":
            raise RuntimeError("Scraper timed out")
        return mock_fetch(src, g, **kwargs)

    results_err = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(sources)) as pool:
        futures = {pool.submit(mock_fetch_failing, src, game): src for src in sources}
        for fut in concurrent.futures.as_completed(futures):
            src = futures[fut]
            try:
                results_err[src] = fut.result()
            except Exception:
                results_err[src] = ({}, None)

    assert results_err["html:minhngoc"] == ({}, None)
    assert 1421 in results_err["html:kqdt"][0]
    assert 1421 in results_err["html:xskt"][0]

    # 3. Database batch payloads with grouped key sets and NOT NULL enforcement
    db = FakeDB({"draws": []})
    try:
        db.upsert("draws", [{"game": "power655", "draw_id": 101, "jackpot": 10}], "game,draw_id")
        raise AssertionError("FakeDB must reject partial draws upsert missing NOT NULL columns (23502)")
    except RuntimeError as e:
        assert "23502" in str(e) and "draw_date" in str(e), e

    test_extra = {
        101: {"prizes": [{"tier": "J.pot", "value": 10}], "jackpot": 10},
        102: {"jackpot": 20},
        103: {"prizes": [{"tier": "G.1", "value": 5}]},
        104: {},
        105: {"prizes": [{"tier": "G.2", "value": 3}], "jackpot": 30},
    }
    window = 100
    full_draws = []
    for did in sorted(test_extra):
        ex = (
            {k: test_extra[did][k] for k in ("prizes", "jackpot") if test_extra[did].get(k)}
            if did > window and did in test_extra
            else {}
        )
        full_draws.append(
            {
                "game": "power655",
                "draw_id": did,
                "draw_date": "2026-11-07",
                "draw_time": "18:00",
                "draw_at": "2026-11-07T18:00:00+07:00",
                "numbers": nums,
                "status": "verified",
                "note": None,
                "updated_at": "2026-11-07T18:30:00+07:00",
                **ex,
            }
        )

    batches = group_by_keys(full_draws)
    # 4 distinct key groups: base+prizes+jackpot (101, 105), base+jackpot (102), base+prizes (103), base-only (104)
    assert len(batches) == 4
    for batch in batches:
        db.upsert("draws", batch, "game,draw_id")

    posted_draws = db.posted["draws"]
    assert len(posted_draws) == 5
    by_id = {r["draw_id"]: r for r in posted_draws}
    assert "prizes" not in by_id[102]  # jackpot-only record does not contain prizes=None
    assert "jackpot" not in by_id[103]  # prizes-only record does not contain jackpot=None
    assert "prizes" not in by_id[104] and "jackpot" not in by_id[104]  # base record omits both optional columns
    assert by_id[101]["jackpot"] == 10 and len(by_id[101]["prizes"]) == 1
    assert by_id[105]["jackpot"] == 30 and len(by_id[105]["prizes"]) == 1

    # 4. End-to-end run(db) with FakeDB and mock fetcher under ThreadPoolExecutor
    global fetch_web
    saved_fetch_web = fetch_web
    saved_resend = os.environ.pop("RESEND_API_KEY", None)
    try:

        def fake_fetch_web(src, g, *args, **kwargs):
            if g == "power655":
                return mock_fetch(src, g, *args, **kwargs)
            return {}, None

        fetch_web = fake_fetch_web
        db_full = FakeDB(
            {
                "draw_sources": [],
                "draws": [],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        summary = run(db_full)
        assert summary["jackpots"]["power655"]["status"] == "conflict"
        assert summary["jackpots"]["power655"]["jackpot1"] == 30_000_000_000  # xskt fallback
        assert summary["games"]["power655"]["rows"] == 1
        assert summary["games"]["power655"]["status"] == {"verified": 1}
        assert len(db_full.posted["draws"]) == 1
        row_1421 = db_full.posted["draws"][0]
        assert row_1421["game"] == "power655" and row_1421["draw_id"] == 1421
        assert row_1421["draw_date"] == "2026-11-07" and row_1421["numbers"] == nums
        # verify merged extra fields in run(db_full) preserved xskt precedence and satisfied NOT NULL + PGRST102
        assert row_1421["prizes"][0]["tier"] == "J.pot" and row_1421["jackpot"] == 45_273_494_100
    finally:
        fetch_web = saved_fetch_web
        if saved_resend:
            os.environ["RESEND_API_KEY"] = saved_resend


def selftest_split_brain_and_flap():
    """Verify split-brain corrupt draw_id filtering, slot-collision pruning, verified-draw regression guard,
    stale Lotto 5/35 banner guard, genuine same-date conflict preservation, and multi-run alert dedup."""
    global fetch_web, push
    # 1. Synthetic 30-draw xskt sg corruption for mega645 (#1572..#1596 clean, 04/12 #1598, 06/12 #1599, 09/12 #1600, 11/12 #1600, 13/12 #1601)
    dates_back = []
    cur_d = datetime.date(2026, 12, 2)
    while len(dates_back) < 25:
        if cur_d.weekday() in WEEKDAYS["mega645"]:
            dates_back.append(cur_d)
        cur_d -= datetime.timedelta(days=1)
    clean_entries = list(zip(range(1596, 1571, -1), dates_back))  # newest first
    sg_rows = [
        (1601, datetime.date(2026, 12, 13), "15 29 33 37 42 43"),
        (1600, datetime.date(2026, 12, 11), "03 08 09 13 15 38"),
        (1600, datetime.date(2026, 12, 9), "20 22 30 33 34 44"),
        (1599, datetime.date(2026, 12, 6), "14 26 27 29 30 39"),
        (1598, datetime.date(2026, 12, 4), "13 23 30 32 33 40"),
    ] + [(did, d, "01 02 03 04 05 06") for did, d in clean_entries]
    sg_html = "".join(
        f'<div class="kmt"><a href="/xsmega645/ngay-{d.day}-{d.month}-{d.year}"><b>#{did:05d}</b></a><em>{nums}</em></div>'
        for did, d, nums in sg_rows
    )
    parsed_sg, _ = parse_xskt("mega645", sg_html)
    assert 1601 in parsed_sg and 1598 not in parsed_sg and 1599 not in parsed_sg and 1600 not in parsed_sg, sorted(
        parsed_sg
    )
    assert all(did in parsed_sg for did in range(1572, 1597)), sorted(parsed_sg)

    # 2. Short (<5 draws) corrupt page with duplicate draw_id -> dropped completely
    short_corrupt_html = "".join(
        f'<div class="kmt"><a href="/xsmega645/ngay-{d.day}-{d.month}-{d.year}"><b>#{did:05d}</b></a><em>{nums}</em></div>'
        for did, d, nums in [
            (1600, datetime.date(2026, 12, 11), "03 08 09 13 15 38"),
            (1600, datetime.date(2026, 12, 9), "20 22 30 33 34 44"),
            (1599, datetime.date(2026, 12, 6), "14 26 27 29 30 39"),
        ]
    )
    assert parse_xskt("mega645", short_corrupt_html)[0] == {}

    # 3. Clean page with a legitimate missing draw gap (no duplicate/inversion) -> all kept
    gap_html = "".join(
        f'<div class="kmt"><a href="/xsmega645/ngay-{d.day}-{d.month}-{d.year}"><b>#{did:05d}</b></a><em>01 02 03 04 05 06</em></div>'
        for did, d in [
            (1599, datetime.date(2026, 12, 9)),
            (1598, datetime.date(2026, 12, 6)),
            (1596, datetime.date(2026, 12, 2)),
            (1595, datetime.date(2026, 11, 29)),
        ]
    )
    assert sorted(parse_xskt("mega645", gap_html)[0]) == [1595, 1596, 1598, 1599]

    # 4. FakeDB.delete multi-key AND semantics
    del_db = FakeDB(
        {
            "draw_sources": [
                {"game": "mega645", "draw_id": 1598, "source": "html:xskt"},
                {"game": "mega645", "draw_id": 1598, "source": "html:kqdt"},
                {"game": "mega645", "draw_id": 1599, "source": "html:xskt"},
            ]
        }
    )
    del_db.delete("draw_sources", {"game": "eq.mega645", "draw_id": "eq.1598", "source": "eq.html:xskt"})
    assert [(r["draw_id"], r["source"]) for r in del_db.t["draw_sources"]] == [
        (1598, "html:kqdt"),
        (1599, "html:xskt"),
    ]

    # 5. End-to-end run(db): verified regression guard + stored ghost pruning + genuine conflict + stale lotto535 banner
    saved_fetch_web = fetch_web
    saved_push = push
    saved_resend = os.environ.pop("RESEND_API_KEY", None)
    try:
        # 5a & 5b: Verified draw #1597 ignores regression; stored ghost html:xskt #1598..#1600 pruned to verified;
        # and #1601 has a genuine same-date number disagreement (2 vs 1 on 2026-12-13) -> conflict!
        n97 = [13, 23, 30, 32, 33, 40]
        n98 = [14, 26, 27, 29, 30, 39]
        n99 = [20, 22, 30, 33, 34, 44]
        n00 = [3, 8, 9, 13, 15, 38]
        n01 = [15, 29, 33, 37, 42, 43]
        n01_bad = [15, 29, 33, 37, 42, 44]

        def fake_fetch_sb(src, g, *args, **kwargs):
            if g == "mega645":
                if src == "html:xskt":
                    return {
                        1597: {"date": datetime.date(2026, 12, 2), "numbers": [4, 15, 29, 36, 39, 40], "jackpot": 1},
                        1601: {"date": datetime.date(2026, 12, 13), "numbers": n01_bad, "jackpot": 999},
                    }, 12_000_000_000
                if src == "html:kqdt":
                    return {
                        1597: {"date": datetime.date(2026, 12, 4), "numbers": n97, "jackpot": 31_440_357_500},
                        1601: {"date": datetime.date(2026, 12, 13), "numbers": n01, "jackpot": 52_140_259_500},
                    }, 12_000_000_000
                if src == "html:minhngoc":
                    return {
                        1601: {"date": datetime.date(2026, 12, 13), "numbers": n01},
                    }, None
            if g == "lotto535" and src == "html:xskt":
                return {
                    1068: {
                        "date": datetime.date(2026, 12, 14),
                        "numbers": [2, 3, 14, 25, 27, 11],
                        "jackpot": 22_782_032_500,
                    },
                    1069: {
                        "date": datetime.date(2026, 12, 15),
                        "numbers": [1, 5, 10, 14, 35, 9],
                        "jackpot": 6_153_140_000,
                    },
                }, 22_782_032_500  # stale banner matching #1068
            return {}, None

        fetch_web = fake_fetch_sb
        push = lambda *a, **kw: None
        db_sb = FakeDB(
            {
                "draw_sources": [
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "source": "html:kqdt",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "source": "html:minhngoc",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "source": "html:xskt",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1598,
                        "source": "html:kqdt",
                        "numbers": n98,
                        "draw_date": "2026-12-06",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1598,
                        "source": "html:minhngoc",
                        "numbers": n98,
                        "draw_date": "2026-12-06",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1598,
                        "source": "html:xskt",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1599,
                        "source": "html:kqdt",
                        "numbers": n99,
                        "draw_date": "2026-12-09",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1599,
                        "source": "html:minhngoc",
                        "numbers": n99,
                        "draw_date": "2026-12-09",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1599,
                        "source": "html:xskt",
                        "numbers": n98,
                        "draw_date": "2026-12-06",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1600,
                        "source": "html:kqdt",
                        "numbers": n00,
                        "draw_date": "2026-12-11",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1600,
                        "source": "html:minhngoc",
                        "numbers": n00,
                        "draw_date": "2026-12-11",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1600,
                        "source": "html:xskt",
                        "numbers": n99,
                        "draw_date": "2026-12-09",
                    },
                ],
                "draws": [
                    {
                        "game": "mega645",
                        "draw_id": 1600,
                        "draw_date": "2026-12-11",
                        "draw_time": "18:00:00",
                        "draw_at": "2026-12-11T18:00:00+07:00",
                        "status": "conflict",
                        "note": "old conflict",
                    },
                    {
                        "game": "lotto535",
                        "draw_id": 1069,
                        "draw_date": "2026-12-15",
                        "draw_time": "13:00:00",
                        "draw_at": "2026-12-15T13:00:00+07:00",
                        "status": "verified",
                    },
                ],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        res_sb = run(db_sb, games=("mega645", "lotto535"))
        by_id = {r["draw_id"]: r for r in db_sb.posted["draws"] if r["game"] == "mega645"}
        assert by_id[1597]["status"] == "verified" and by_id[1597]["numbers"] == n97
        assert by_id[1597]["jackpot"] == 31_440_357_500  # contradicting xskt extra blocked
        assert by_id[1598]["status"] == "verified"
        assert by_id[1599]["status"] == "verified"
        assert by_id[1600]["status"] == "verified"
        assert by_id[1601]["status"] == "conflict"  # genuine same-date disagreement preserved
        assert "jackpot" not in by_id[1601] or by_id[1601]["jackpot"] != 999  # dissenting xskt extra excluded
        assert len(db_sb.deleted["draw_sources"]) == 3  # 1598, 1599, 1600 html:xskt ghosts deleted
        assert res_sb["jackpots"]["lotto535"]["jackpot"] == 6_153_140_000, res_sb["jackpots"]["lotto535"]
        assert res_sb["jackpots"]["lotto535"]["split_next"] is False

        # 5b. Lotto 5/35 second jackpot source (ketquadientoan.com home banner) + lagging source exclusion
        kqdt_home_html = (
            '<div class="title_home"><span class="next-price-title">Độc Đắc Lotto 5/35 sắp tới</span>'
            '<span class="next-price">6.347.140.000<sup>đ</sup></span></div>'
        )
        assert parse_kqdt_home_jackpot("lotto535", kqdt_home_html) == 6_347_140_000
        assert parse_kqdt_home_jackpot("lotto535", "<div>broken</div>") is None

        def fake_fetch_lotto2(src, g, *args, **kwargs):
            if g == "lotto535":
                if src == "html:xskt":
                    return {
                        1070: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [5, 7, 26, 28, 35, 2],
                            "jackpot": 6_347_140_000,
                        }
                    }, 6_347_140_000
                if src == "html:kqdt":
                    return {
                        1070: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [5, 7, 26, 28, 35, 2],
                            "jackpot": 6_347_140_000,
                        }
                    }, 6_347_140_000
            return {}, None

        fetch_web = fake_fetch_lotto2
        db_l2 = FakeDB(
            {
                "draw_sources": [],
                "draws": [],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        res_l2 = run(db_l2, games=("lotto535",))
        assert res_l2["jackpots"]["lotto535"]["jackpot"] == 6_347_140_000
        assert res_l2["jackpots"]["lotto535"]["status"] == "verified"
        assert res_l2["jackpots"]["lotto535"]["sources"] == ["html:kqdt", "html:xskt"]

        def fake_fetch_lotto_lag(src, g, *args, **kwargs):
            if g == "lotto535":
                if src == "html:xskt":
                    return {
                        1070: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [5, 7, 26, 28, 35, 2],
                            "jackpot": 6_347_140_000,
                        }
                    }, 6_347_140_000
                if src == "html:kqdt":
                    return {
                        1069: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [1, 5, 10, 14, 35, 9],
                            "jackpot": 6_153_140_000,
                        }
                    }, 6_153_140_000
            return {}, None

        fetch_web = fake_fetch_lotto_lag
        db_ll = FakeDB(
            {
                "draw_sources": [],
                "draws": [],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        res_ll = run(db_ll, games=("lotto535",))
        assert res_ll["jackpots"]["lotto535"]["jackpot"] == 6_347_140_000
        assert res_ll["jackpots"]["lotto535"]["status"] == "single_source"
        assert res_ll["jackpots"]["lotto535"]["sources"] == ["html:xskt"]

        # 5c. Rollover stale-banner guard on Lotto 5/35 (#1069 6.15B -> #1070 6.34B while header banner caches 6.15B)
        def fake_fetch_lotto_rollover_stale(src, g, *args, **kwargs):
            if g == "lotto535":
                if src == "html:xskt":
                    return {
                        1069: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [1, 5, 10, 14, 35, 9],
                            "jackpot": 6_153_140_000,
                        },
                        1070: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [5, 7, 26, 28, 35, 2],
                            "jackpot": 6_347_140_000,
                        },
                    }, 6_153_140_000
                if src == "html:kqdt":
                    return {
                        1070: {
                            "date": datetime.date(2026, 12, 15),
                            "numbers": [5, 7, 26, 28, 35, 2],
                            "jackpot": 6_347_140_000,
                        }
                    }, 6_347_140_000
            return {}, None

        fetch_web = fake_fetch_lotto_rollover_stale
        db_lrs = FakeDB(
            {
                "draw_sources": [],
                "draws": [],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        res_lrs = run(db_lrs, games=("lotto535",))
        assert res_lrs["jackpots"]["lotto535"]["jackpot"] == 6_347_140_000
        assert res_lrs["jackpots"]["lotto535"]["status"] == "verified"
        assert res_lrs["jackpots"]["lotto535"]["sources"] == ["html:kqdt", "html:xskt"]

        # 6. notify() flap protection via private alert_log (and 404 fallback to legacy sync_runs)
        pushed_capture = []
        push = lambda db_arg, pushed_arg, **kw: pushed_capture.append(pushed_arg)
        db_flap = FakeDB(
            {
                "tickets": [],
                "settings": [{"owner": "a", "email": None}],
                "admin_owners": [{"owner": "a", "email": "a@x"}],
                "draws": [
                    {
                        "game": "mega645",
                        "draw_id": 1586,
                        "draw_date": "2026-11-08",
                        "draw_at": "2026-11-08T18:00:00+07:00",
                        "numbers": [1, 2, 3, 4, 5, 6],
                        "status": "conflict",
                        "note": "same-date mismatch",
                    }
                ],
                "alert_log": [
                    {"id": 3, "kind": "crawl", "alerts": {}},
                    {"id": 2, "kind": "crawl", "alerts": {"a": ["conflict:mega645:1586"]}},
                ],
                "sync_runs": [],
            }
        )
        out_flap = notify(db_flap)
        assert "conflict:mega645:1586" in out_flap["a"], out_flap
        assert pushed_capture == [{"a": []}], pushed_capture

        # 7. Ghost draw deletion when prune_slot_collisions empties obs[did], unseen-source date mismatch rejection,
        # and gap-resilient _scheduled_slot_index filtering
        assert not _accept_live_obs(
            "mega645",
            1597,
            "html:new_unseen",
            {"date": datetime.date(2026, 12, 2), "numbers": n97},
            {1597: ("verified", datetime.date(2026, 12, 4), n97, frozenset({"html:kqdt", "html:minhngoc"}))},
            {},
        )
        assert _accept_live_obs(
            "mega645",
            1597,
            "html:new_unseen",
            {"date": datetime.date(2026, 12, 4), "numbers": n01_bad},
            {1597: ("verified", datetime.date(2026, 12, 4), n97, frozenset({"html:kqdt", "html:minhngoc"}))},
            {},
        )
        # Missing draw gap + duplicate bad row must NOT drop clean newer draws via rank drift
        gap_and_dup = [
            (1599, {"date": datetime.date(2026, 12, 9), "numbers": [1, 2, 3, 4, 5, 6]}),
            (1598, {"date": datetime.date(2026, 12, 6), "numbers": [1, 2, 3, 4, 5, 6]}),
            # 1597 missing!
            (1596, {"date": datetime.date(2026, 12, 2), "numbers": [1, 2, 3, 4, 5, 6]}),
            (1595, {"date": datetime.date(2026, 11, 29), "numbers": [1, 2, 3, 4, 5, 6]}),
            (1594, {"date": datetime.date(2026, 11, 27), "numbers": [1, 2, 3, 4, 5, 6]}),
            (1594, {"date": datetime.date(2026, 11, 25), "numbers": [1, 2, 3, 4, 5, 6]}),  # bad duplicate
        ]
        filtered_gap = filter_corrupt_draw_ids("mega645", gap_and_dup)
        assert set(filtered_gap) == {1595, 1596, 1598, 1599}, filtered_gap

        # Supa.rpc URL + empty 204 handling + FakeDB ghost draw deletion + send_resend_email retry + watch single-row reuse
        posted_rpc = []

        class MockRpcSess:
            def post(self, url, headers=None, json=None, timeout=60):
                posted_rpc.append((url, json))
                resp = requests.Response()
                resp.status_code = 204
                resp._content = b""
                return resp

        s_client = Supa("https://demo.supabase.co", "k")
        s_client.sess = MockRpcSess()
        assert s_client.rpc("vietlott_release_crawl_lock", {"p_name": "crawl"}) is None
        assert posted_rpc == [("https://demo.supabase.co/rest/v1/rpc/vietlott_release_crawl_lock", {"p_name": "crawl"})]

        mail_calls = []

        def mock_resend(url, timeout=30, headers=None, json=None):
            mail_calls.append(len(mail_calls))
            resp = requests.Response()
            resp.status_code = 429 if len(mail_calls) < 2 else 200
            resp._content = b'{"id":"ok"}'
            return resp

        assert send_resend_email("k", "a@x", "sub", "body", post_fn=mock_resend, sleep_fn=lambda _: None) == "ok"
        assert len(mail_calls) == 2

        ghost_db = FakeDB(
            {
                "draws": [
                    {"game": "mega645", "draw_id": 1597, "status": "verified"},
                    {"game": "mega645", "draw_id": 1598, "status": "single"},
                ],
                "draw_sources": [
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "source": "html:kqdt",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "source": "html:minhngoc",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                    {
                        "game": "mega645",
                        "draw_id": 1598,
                        "source": "html:xskt",
                        "numbers": n97,
                        "draw_date": "2026-12-04",
                    },
                ],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        obs_g = {
            1597: {
                "html:kqdt": {"date": datetime.date(2026, 12, 4), "numbers": n97},
                "html:minhngoc": {"date": datetime.date(2026, 12, 4), "numbers": n97},
            },
            1598: {"html:xskt": {"date": datetime.date(2026, 12, 4), "numbers": n97}},
        }
        pruned_g = prune_slot_collisions("mega645", obs_g)
        assert pruned_g == [(1598, "html:xskt")] and 1598 not in obs_g
        for did_g in sorted({did_x for did_x, _ in pruned_g if did_x not in obs_g}):
            ghost_db.delete("draws", {"game": "eq.mega645", "draw_id": f"eq.{did_g}"})
        assert [r["draw_id"] for r in ghost_db.t["draws"]] == [1597]

        # watch(db, runner=run) inserts one sync_runs row and patches that same row on poll ticks
        watch_poll_db = FakeDB(
            {
                "draws": [
                    {
                        "game": "mega645",
                        "draw_id": 1597,
                        "draw_date": datetime.datetime.now(VN).date().isoformat(),
                        "draw_time": "18:00:00",
                        "draw_at": f"{datetime.datetime.now(VN).date().isoformat()}T18:00:00+07:00",
                        "status": "single",
                    }
                ],
                "draw_sources": [],
                "tickets": [],
                "settings": [],
                "sync_runs": [],
                "admin_owners": [],
                "members": [],
            }
        )
        orig_pending = globals()["pending_due_games"]
        poll_steps = [0]

        def fake_pending_single(d, nw):
            poll_steps[0] += 1
            return {"mega645"} if poll_steps[0] == 1 else set()

        globals()["pending_due_games"] = fake_pending_single
        try:
            watch(watch_poll_db, max_wait_sec=20, interval_sec=10, sleep_fn=lambda _: None, runner=run)
            assert len(watch_poll_db.t["sync_runs"]) == 1, watch_poll_db.t["sync_runs"]
        finally:
            globals()["pending_due_games"] = orig_pending
    finally:
        fetch_web = saved_fetch_web
        push = saved_push
        if saved_resend:
            os.environ["RESEND_API_KEY"] = saved_resend


def selftest():
    assert normalise("power655", {"result": [20, 6, 34, 41, 49, 52, 36]}) == [6, 20, 34, 41, 49, 52, 36]
    assert normalise("power655", {"result": [1, 12, 21, 28, 30, 44]}) is None  # the known 6-number mis-crawl
    assert normalise("lotto535", {"result": [7, 9, 10, 16, 19, 9]}) == [7, 9, 10, 16, 19, 9]
    d = datetime.date(2026, 11, 7)
    assert (
        consensus({"html:xskt": {"date": d, "numbers": [1, 2, 3]}, "html:kqdt": {"date": d, "numbers": [1, 2, 3]}})[0]
        == "verified"
    )
    assert (
        consensus({"html:xskt": {"date": d, "numbers": [1, 2, 3]}})[0] == "single"
        and consensus({"html:xskt": {"date": d, "numbers": [1, 2, 3]}, "manual": {"date": d, "numbers": [1, 2, 3]}})[0]
        == "verified"
    )
    off = consensus(
        {
            "html:kqdt": {"date": d, "numbers": [1, 2, 3]},
            "html:xskt": {"date": d, "numbers": [4, 5, 6]},
            "official:vietlott.vn": {"date": d, "numbers": [1, 2, 3]},
        }
    )
    assert off[0] == "official" and off[1]["numbers"] == [1, 2, 3] and "html:xskt" in (off[2] or ""), (
        off
    )  # the issuer settles a scraper disagreement
    assert (
        consensus(
            {
                "html:xskt": {"date": d, "numbers": [1, 2, 3]},
                "html:minhngoc": {"date": d, "numbers": [1, 2, 3]},
                "html:kqdt": {"date": d, "numbers": [1, 2, 4]},
            }
        )[0]
        == "conflict"
    )
    s, best, note = consensus(
        {
            "a": {"date": datetime.date(2026, 11, 7), "numbers": [1, 2, 3]},
            "b": {"date": datetime.date(2026, 11, 7), "numbers": [1, 2, 4]},
        }
    )
    assert s == "conflict"
    n = [
        "478",
        "131",
        "273",
        "921",
        "479",
        "617",
        "266",
        "626",
        "519",
        "555",
        "548",
        "546",
        "959",
        "827",
        "782",
        "648",
        "151",
        "103",
        "534",
        "523",
    ]
    assert settle("max3dpro", {"a": "478", "b": "131"}, n) == ("Giải Đặc biệt (+3 giải)", 2_001_200_000)
    assert settle("max3dpro", {"a": "131", "b": "478"}, n) == ("Giải Phụ Đặc biệt (+3 giải)", 401_200_000)
    assert settle("max3dpro", {"a": "131", "b": "478"}, n, 20000) == ("Giải Phụ Đặc biệt (+3 giải)", 802_400_000)
    assert settle("max3dplus", {"a": "131", "b": "478"}, n) == ("Giải Đặc biệt (+3 giải)", 1_001_300_000)
    assert settle("max3dplus", {"a": "478", "b": "000"}, n) == ("Giải Năm", 150_000)
    assert settle("max3dpro", {"a": "000", "b": "959"}, n) == ("Giải Sáu", 40_000)
    assert settle(
        "max3d", {"num": "428"}, ["001", "002"] + ["100"] * 4 + ["200"] * 6 + ["428", "428"] + ["300"] * 6
    ) == (
        "Giải Ba (x2)",
        200_000,
    )
    assert settle(
        "max3d", {"num": "516"}, ["001", "002", "516"] + ["100"] * 3 + ["200"] * 6 + ["516"] + ["300"] * 7
    ) == (
        "Giải Nhất (+1 giải)",
        450_000,
    )
    assert settle("max3dpro", {"a": "876", "b": "876"}, ["876", "876"] + [f"{k:03d}" for k in range(100, 118)]) == (
        "Giải Đặc biệt (+7 giải)",
        2_402_400_000,
    )
    assert settle("lotto535", {"nums": [6, 10, 23, 25, 34], "special": 5}, [6, 10, 23, 25, 33, 5]) == (
        "Giải Nhì",
        5_000_000,
    )
    assert settle("lotto535", {"nums": [1, 2, 3, 4, 5], "special": 5}, [6, 10, 23, 25, 33, 5]) == (
        "Khuyến khích",
        10_000,
    )
    assert settle_bingo({"type": "one", "num": 2}, [2, 2, 5], 10000) == ("Trúng x2.0", 20000)
    assert (
        draw_time("lotto535", 993, datetime.date(2026, 11, 7)) == "13:00"
        and draw_time("bingo18", 194944, datetime.date(2026, 11, 7)) == "06:06"
    )
    assert draw_time("bingo18", 195384, datetime.date(2026, 11, 9)) == "18:18"  # seen on MoMo
    day = lambda d, first, n=159: [{"draw_id": first + k, "draw_date": d} for k in range(n)]
    assert bingo_ref(day("2026-11-08", 195103) + day("2026-11-09", 195262, 40)) == ("2026-11-09", 195262)
    brk = day("2027-02-05", 230000) + day("2027-02-10", 230159, 30)  # Tết: no draws 06–09/02, ids run on
    assert (
        bingo_ref(brk) == ("2027-02-10", 230159)
        and draw_time("bingo18", 230159, datetime.date(2027, 2, 10), bingo_ref(brk)) == "06:06"
    )
    assert (
        bingo_ref(day("2026-11-08", 195103, 158) + day("2026-11-09", 195262, 40)) is None
    )  # 08/11's last draw missing: not proven
    L = lambda d, t, v, w=0: {"draw_date": d, "draw_time": t, "prizes": [{"tier": "J.pot", "winners": w, "value": v}]}
    assert (
        split_date(
            [
                L("2026-09-06", "21:00:00", 11.9e9),
                L("2026-09-07", "13:00:00", 12.3e9),
                L("2026-09-07", "21:00:00", 15e9),
            ]
        )
        == "2026-09-08"
    )  # #871-#874: not the same evening
    assert (
        split_date([L("2026-07-16", "21:00:00", 12.2e9), L("2026-07-17", "13:00:00", 13.6e9)]) == "2026-07-17"
    )  # crossed at 21:00: next day
    assert (
        split_date(
            [
                L("2026-09-07", "13:00:00", 12.3e9),
                L("2026-09-07", "21:00:00", 15e9),
                L("2026-09-08", "13:00:00", 17e9),
                L("2026-09-08", "21:00:00", 36e9),
            ]
        )
        is None
    )  # paid out
    assert (
        split_date([L("2026-05-13", "13:00:00", 12.2e9), L("2026-05-14", "13:00:00", 15.2e9, 1)]) is None
    )  # won before the split
    assert uniform(
        [{"ticket_id": "a", "status": "open"}, {"ticket_id": "b", "status": "settled", "prize_rule": 0}]
    ) == [
        {"ticket_id": "a", "status": "open", "prize_rule": None},
        {"ticket_id": "b", "status": "settled", "prize_rule": 0},
    ]
    selftest_settle_notify()
    selftest_concurrency()
    selftest_split_brain_and_flap()
    fdb = FakeDB(
        {
            "tickets": [
                {
                    "id": "m3p",
                    "owner": "u",
                    "game": "max3dplus",
                    "draw_date": "2026-11-09",
                    "draw_ti": 0,
                    "draw_id": None,
                    "draw_at": "2026-11-09T18:00:00+07:00",
                    "pick": {"a": "111", "b": "222"},
                    "stake": 10000,
                },
                {
                    "id": "b18",
                    "owner": "u",
                    "game": "bingo18",
                    "draw_date": "2026-11-09",
                    "draw_ti": 0,
                    "draw_id": 9999,
                    "draw_at": "2026-11-09T18:00:00+07:00",
                    "pick": {"bet": {"type": "one", "num": 3}},
                    "stake": 10000,
                },
            ],
            "draws": [
                {
                    "game": "max3d",
                    "draw_id": 1156,
                    "draw_date": "2026-11-09",
                    "numbers": ["111", "222", "516"] + [f"{n:03d}" for n in range(300, 317)],
                    "status": "verified",
                },
                {
                    "game": "bingo18",
                    "draw_id": 9999,
                    "draw_date": "2026-11-09",
                    "numbers": [3, 3, 5],
                    "status": "verified",
                },
            ],
        }
    )
    assert len(fdb.get("draws", {"draw_id": "in.(1156,9999)"})) == 2
    assert len(fdb.get("draws", {"draw_id": "in.(9999)"})) == 1
    assert len(fdb.get("draws", {"draw_id": "in.(0)"})) == 0
    settle_tickets(fdb)
    res = {r["ticket_id"]: r for r in fdb.posted["settlements"]}
    assert (
        res["m3p"]["status"] == "settled"
        and res["m3p"]["prize_label"] == "Giải Đặc biệt (+3 giải)"
        and res["m3p"]["prize_rule"] == 1_001_300_000
    )
    assert res["b18"]["status"] == "settled" and res["b18"]["prize_label"] == "Trúng x2.0"
    pz = lambda did, j, **t: {
        "draw_id": did,
        "prizes": [{"tier": "J.pot", "winners": 0, "value": j}]
        + [{"tier": k.replace("_", "."), "winners": 1, "value": v} for k, v in t.items()],
    }
    assert prize_mismatches("power655", [pz(1, 30e9, G_1=40_000_000, G_3=50_000)]) == []
    assert prize_mismatches("mega645", [pz(2, 20e9, G_3=40_000)]) == [(2, "G.3", 30_000, 40_000)]
    assert prize_mismatches("lotto535", [pz(3, 25e9, G_1=3_000_000_000)]) == []  # split day: the pool is shared out
    assert (
        paid("power655", "Jackpot 1", [{"tier": "J.pot", "winners": 2, "value": 22_636_747_050}]) == 22_636_747_050
    )  # #1421: share per winner
    assert (
        paid("mega645", "Jackpot", [{"tier": "J.pot", "winners": 0, "value": 15e9}]) is None
        and paid("max3d", "Giải Nhất", []) is None
    )
    assert (
        after_tax(50_000_000) == 47_000_000
        and after_tax(50_000_000, "2026-06-30") == 46_000_000
        and after_tax(20_000_000) == 20_000_000
    )
    p = [
        "478",
        "131",
        "273",
        "921",
        "479",
        "617",
        "266",
        "626",
        "519",
        "555",
        "548",
        "546",
        "959",
        "827",
        "782",
        "648",
        "151",
        "103",
        "534",
        "523",
    ]
    q = p[:2] + p[2:6][::-1] + p[6:12][::-1] + p[12:20][::-1]  # same draw, tiers listed in another order
    assert (
        consensus({"html:xskt": {"date": d, "numbers": p}, "html:kqdt": {"date": d, "numbers": q}}, "max3dpro")[0]
        == "verified"
    )
    assert (
        consensus(
            {"html:xskt": {"date": d, "numbers": p}, "html:kqdt": {"date": d, "numbers": p[1::-1] + p[2:]}}, "max3dpro"
        )[0]
        == "conflict"
    )  # Pro ĐB order matters
    assert (
        consensus(
            {"html:xskt": {"date": d, "numbers": p}, "html:kqdt": {"date": d, "numbers": p[1::-1] + p[2:]}}, "max3d"
        )[0]
        == "verified"
    )
    m = due_missing(
        {
            "power655": datetime.datetime(2026, 11, 7, 18, 0, tzinfo=VN),
            "lotto535": datetime.datetime(2026, 11, 7, 13, 0, tzinfo=VN),
        },
        datetime.datetime(2026, 11, 8, 0, 30, tzinfo=VN),
    )
    assert m == ["lotto535 2026-11-07 21:00"], m  # Power: next draw is Tuesday; Lotto 21:00 is 3.5 h old
    mr = month_report(
        [
            {
                "owner": "a",
                "draw_date": "2026-10-05",
                "stake": 10000,
                "fee": 300,
                "actual_won": None,
                "settlements": {"status": "settled", "prize_after_tax": 100000},
            },
            {
                "owner": "a",
                "draw_date": "2026-10-20",
                "stake": 20000,
                "fee": 0,
                "actual_won": None,
                "settlements": {"status": "open"},
            },
            {"owner": "b", "draw_date": "2026-11-01", "stake": 10000, "fee": 0, "actual_won": None, "settlements": {}},
        ],
        datetime.datetime(2026, 11, 2, 8, tzinfo=VN),
    )
    assert mr == {
        "a": {"month:2026-10": "Tổng kết tháng 10/2026: mua 2 vé, chi 30.300 đ, nhận 100.000 đ, lãi 69.700 đ."}
    }, mr
    assert month_report([], datetime.datetime(2026, 11, 4, tzinfo=VN)) == {}
    ss = split_soon_alerts(
        11_400_000_000,
        None,
        [
            {"owner": "a", "plan": {"lotto535": {"on": True, "splitTickets": 20}}},
            {"owner": "b", "plan": {"lotto535": {"on": False}}},
        ],
    )
    assert (
        list(ss) == ["a"]
        and "11,4 tỷ" in ss["a"]["lotto_soon:11400000000"]
        and "20 vé" in ss["a"]["lotto_soon:11400000000"]
        and "200.000 đ" in ss["a"]["lotto_soon:11400000000"]
    ), ss
    assert (
        split_soon_alerts(11_400_000_000, "2026-11-12", [{"owner": "a", "plan": {"lotto535": {"on": True}}}]) == {}
    )  # split day known: the split alert says it
    assert split_soon_alerts(9_000_000_000, None, [{"owner": "a", "plan": {"lotto535": {"on": True}}}]) == {}
    won = lambda i, fee, rule, actual=None, label="Giải Nhì": {
        "id": i,
        "owner": "a",
        "game": "max3d",
        "draw_date": "2026-10-01",
        "fee": fee,
        "actual_won": actual,
        "settlements": {"status": "settled", "prize_label": label, "prize_rule": rule, "prize_after_tax": rule},
    }
    T = [
        won("shop", 0, 350_000),
        won("momo_small", 300, 350_000),
        won("momo_big", 300, 50_000_000),
        won("paid", 0, 350_000, 350_000),
        won("lost", 0, 0, label="Không trúng"),
    ]
    # Vé Bao settlement parity (Power Bao 7/5, Mega Bao 8, Lotto Bao ĐB/7)
    assert settle("power655", {"nums": [1, 2, 3, 4, 10, 11, 12]}, [1, 2, 3, 4, 5, 6, 7], 70_000) == (
        "Bao 7: Trúng 4/6 (+6 giải)",
        1_700_000,
    )
    assert settle("power655", {"nums": [1, 2, 3, 4, 5], "bao": 5}, [1, 2, 3, 4, 5, 6, 7], 500_000) == (
        "Bao 5: Jackpot 1 (+49 giải)",
        None,
    )
    assert settle("lotto535", {"nums": [1, 2, 3, 4, 5], "specials": [1, 2, 8]}, [1, 2, 3, 10, 11, 8], 30_000) == (
        "Bao ĐB (3 số): Giải Tư (+2 giải)",
        160_000,
    )
    assert set(claim_alerts(T, datetime.date(2026, 11, 15))["a"]) == {"claim:shop:15", "claim:momo_big:15"}, (
        claim_alerts(T, datetime.date(2026, 11, 15))
    )  # deadline 30/11: 15 days left
    assert set(claim_alerts(T, datetime.date(2026, 11, 20))["a"]) == {
        "claim:shop:15",
        "claim:shop:14",
        "claim:momo_big:15",
        "claim:momo_big:14",
    }  # 10 days left: both 15d & 14d milestones
    assert set(claim_alerts(T, datetime.date(2026, 11, 23))["a"]) == {
        "claim:shop:15",
        "claim:shop:14",
        "claim:shop:7",
        "claim:momo_big:15",
        "claim:momo_big:14",
        "claim:momo_big:7",
    }  # 7 days left
    assert (
        len(claim_alerts(T, datetime.date(2026, 11, 28))["a"]) == 8
        and claim_alerts(T, datetime.date(2026, 12, 1)) == {}
    )  # 2 days left: all 4 milestones per ticket; past the deadline: none
    wa = worth_alerts(
        {"power655": {"jackpot1": 30e9}, "mega645": {"jackpot": 47_000_000_000}},
        {"power655": 129e9, "mega645": 46e9},
        [{"owner": "a", "plan": {"mega645": {"on": True}}}, {"owner": "b", "plan": {"mega645": {"on": False}}}],
    )
    assert wa == {
        "a": {
            "worth:mega645:47000000000": "Mega 6/45 đáng mua: jackpot đang 47,0 tỷ, vượt mức khoảng 46,0 tỷ. Kế hoạch của bạn có vé Mega 6/45 ở kỳ tới."
        }
    }, wa
    # consensus jackpot verification tests
    assert consensus_jackpot({"html:xskt": 12e9, "html:kqdt": 12e9}) == (
        12e9,
        "verified",
        ["html:kqdt", "html:xskt"],
        None,
    )
    assert consensus_jackpot({"html:xskt": 12e9}) == (12e9, "single_source", ["html:xskt"], None)
    c_val, c_st, c_src, c_note = consensus_jackpot({"html:xskt": 12e9, "html:kqdt": 13e9})
    assert c_st == "conflict" and "discrepancy" in c_note and c_src == ["html:kqdt", "html:xskt"]
    # conflict blocks automatic purchase triggers
    assert (
        worth_alerts(
            {"mega645": {"jackpot": 47e9, "status": "conflict"}},
            {"mega645": 46e9},
            [{"owner": "a", "plan": {"mega645": {"on": True}}}],
        )
        == {}
    )
    # data older than 24h blocks automatic purchase triggers
    assert (
        worth_alerts(
            {"mega645": {"jackpot": 47e9, "fetched_at": "2026-11-08T00:00:00+07:00"}},
            {"mega645": 46e9},
            [{"owner": "a", "plan": {"mega645": {"on": True}}}],
            now=datetime.datetime(2026, 11, 10, 0, 0, tzinfo=VN),
        )
        == {}
    )
    assert per_user({"a": {"win:1": "x"}}, {"split": "s"}, {"a": "a@x", "b": None}, {"missing:k": "m"}, {"a"}) == {
        "a": {"split": "s", "missing:k": "m", "win:1": "x"},
        "b": {"split": "s"},
    }  # wins per owner, split for all, ops for admins
    fx = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
    lt, cur = parse_xskt("lotto535", open(f"{fx}/xskt_lotto535.html", encoding="utf-8").read())
    assert (
        lt[993]["numbers"] == [6, 10, 23, 25, 33, 5]
        and lt[994]["date"] == datetime.date(2026, 11, 7)
        and lt[994]["jackpot"] == 7_025_242_500
        and cur == 6_929_145_000
    ), (lt, cur)
    pro, _ = parse_xskt("max3dpro", open(f"{fx}/xskt_max3dpro.html", encoding="utf-8").read())
    assert pro[801]["numbers"] == [
        "478",
        "131",
        "273",
        "921",
        "479",
        "617",
        "266",
        "626",
        "519",
        "555",
        "548",
        "546",
        "959",
        "827",
        "782",
        "648",
        "151",
        "103",
        "534",
        "523",
    ], pro[801]
    m3, _ = parse_xskt("max3d", open(f"{fx}/xskt_max3d.html", encoding="utf-8").read())
    assert m3[1155]["numbers"][:2] == ["962", "391"] and len(m3[1155]["numbers"]) == 20
    assert (
        parse_xskt(
            "max3dpro", 'class="kmt">/ngay-7-11-2026" #00802 <b class="red">810 193</b><b class="red">810 193</b>'
        )[0]
        == {}
    )  # malformed -> dropped
    pw, cur = parse_xskt("power655", open(f"{fx}/xskt_power655.html", encoding="utf-8").read())
    assert (
        pw[1421]
        == {
            "date": datetime.date(2026, 11, 7),
            "numbers": [5, 19, 20, 26, 44, 53, 39],
            "prizes": pw[1421]["prizes"],
            "jackpot": None,
        }
        and cur == 30_000_000_000
        and pw[1421]["prizes"][0] == {"tier": "J.pot", "winners": 2, "value": 22_636_747_050}
    ), (pw, cur)  # won: cell = share, pot unknown
    mg, cur = parse_xskt("mega645", open(f"{fx}/xskt_mega645.html", encoding="utf-8").read())
    assert (
        mg[1585]["numbers"] == [1, 10, 37, 38, 39, 45]
        and mg[1585]["jackpot"] == 13_783_788_500
        and cur == 13_783_788_500
    ), (mg, cur)
    lt2, _ = parse_xskt(
        "lotto535", open(f"{fx}/xskt_lotto535_ngay.html", encoding="utf-8").read()
    )  # per-date page: 13:00 and 21:00 in one box
    assert (
        sorted(lt2) == [983, 984]
        and lt2[983]["numbers"] == [2, 8, 10, 13, 30, 6]
        and lt2[984]["numbers"] == [4, 19, 25, 33, 35, 5]
        and len(lt2[983]["prizes"]) == 7
        and lt2[984]["jackpot"] == 9_849_543_500
    ), lt2
    kq = parse_kqdt("power655", open(f"{fx}/kqdt_power655.html", encoding="utf-8").read())
    assert (
        kq[1421]
        == {"date": datetime.date(2026, 11, 7), "numbers": [5, 19, 20, 26, 44, 53, 39], "jackpot": 45_273_494_100}
        and 1420 in kq
    ), kq
    kq = parse_kqdt("mega645", open(f"{fx}/kqdt_mega645.html", encoding="utf-8").read())
    assert kq[1585] == {
        "date": datetime.date(2026, 11, 6),
        "numbers": [1, 10, 37, 38, 39, 45],
        "jackpot": 13_783_788_500,
    }, kq
    kq = parse_kqdt("lotto535", open(f"{fx}/kqdt_lotto535.html", encoding="utf-8").read())
    assert (
        kq[984]["numbers"] == [4, 19, 25, 33, 35, 5]
        and kq[984]["date"] == datetime.date(2026, 11, 2)
        and kq[983]["numbers"] == [2, 8, 10, 13, 30, 6]
    ), kq
    assert (
        kq[984]["jackpot"] == 9_849_543_500
        and kq[984]["prizes"][0] == {"tier": "J.pot", "winners": 0, "value": 9_849_543_500}
        and kq[984]["prizes"][2] == {"tier": "G.2", "winners": 11, "value": 5_000_000}
        and len(kq[984]["prizes"]) == 7
    ), kq[984]
    # test extract_kqdt_cur
    assert (
        extract_kqdt_cur(
            "mega645",
            open(f"{fx}/kqdt_mega645.html", encoding="utf-8").read(),
            parse_kqdt("mega645", open(f"{fx}/kqdt_mega645.html", encoding="utf-8").read()),
        )
        == 13_783_788_500
    )
    assert (
        extract_kqdt_cur(
            "power655",
            open(f"{fx}/kqdt_power655.html", encoding="utf-8").read(),
            parse_kqdt("power655", open(f"{fx}/kqdt_power655.html", encoding="utf-8").read()),
        )
        == 30_000_000_000
    )
    assert extract_kqdt_cur("lotto535", open(f"{fx}/kqdt_lotto535.html", encoding="utf-8").read(), kq) == 9_849_543_500
    kq = parse_kqdt("max3d", open(f"{fx}/kqdt_max3d.html", encoding="utf-8").read())
    assert kq[1155]["numbers"] == [
        "962",
        "391",
        "752",
        "667",
        "631",
        "564",
        "559",
        "207",
        "819",
        "866",
        "222",
        "900",
        "238",
        "068",
        "874",
        "470",
        "884",
        "246",
        "338",
        "909",
    ], kq
    kq = parse_kqdt("max3dpro", open(f"{fx}/kqdt_max3dpro.html", encoding="utf-8").read())
    assert kq[802]["numbers"] == [
        "810",
        "193",
        "654",
        "602",
        "266",
        "197",
        "174",
        "755",
        "427",
        "978",
        "155",
        "865",
        "582",
        "633",
        "766",
        "263",
        "626",
        "744",
        "479",
        "274",
    ], kq
    assert (
        parse_kqdt("lotto535", 'Kỳ vé #00984 | Thứ hai, 02/11/2026 - 13H<span class="ball ball_lotto">04</span>') == {}
    )  # wrong time for an even id -> dropped
    assert (
        parse_kqdt(
            "max3dpro",
            "Kỳ vé #00802 | Thứ bảy, Ngày 07/11/2026"
            + '<td class="max3d_number"><span>8</span><span>1</span><span>0</span></td>' * 5,
        )
        == {}
    )  # not the reversed ĐB -> dropped
    mn = parse_minhngoc("bingo18", open(f"{fx}/minhngoc_bingo18.html", encoding="utf-8").read())
    mc = parse_minhchinh_bingo(open(f"{fx}/minhchinh_bingo18.html", encoding="utf-8").read())
    assert (
        mn
        == {
            195481: {"date": datetime.date(2026, 11, 10), "numbers": [6, 3, 1]},
            195480: {"date": datetime.date(2026, 11, 10), "numbers": [1, 1, 2]},
        }
        and mc == mn
    ), (mn, mc)
    assert (
        parse_minhngoc(
            "bingo18",
            '<article class="vk ">Mở thưởng ngày 10/11/2026</p><b>#195481</b><ul class="vk-bong"><li>6</li><li>3</li><li>1</li></ul>Tổng 3 số: 99',
        )
        == {}
    )  # wrong sum -> dropped
    assert parse_minhngoc(
        "lotto535",
        '<article class="vk ">Mở thưởng 13 giờ, ngày 02/11/2026</p><b>#00983</b><ul class="vk-bong"><li>02</li><li>08</li><li>10</li><li>13</li><li>30</li><li class="db">06</li></ul>',
    ) == {983: {"date": datetime.date(2026, 11, 2), "numbers": [2, 8, 10, 13, 30, 6]}}
    assert (
        parse_minhngoc(
            "lotto535",
            '<article class="vk ">Mở thưởng 13 giờ, ngày 02/11/2026</p><b>#00984</b><ul class="vk-bong"><li>02</li><li>08</li><li>10</li><li>13</li><li>30</li><li class="db">06</li></ul>',
        )
        == {}
    )  # wrong hour for even id -> dropped
    assert (
        parse_minhchinh_bingo(
            'class="keno_header"><a class="kq_ky">#195481</a><span class="kq_ngay">10/11/2026</span><span id="ball_1">6</span><span class="keno_ball" id="ball_2">3</span><span class="keno_ball" id="ball_3">1</span>TỔNG 99'
        )
        == {}
    )

    # push endpoint allowlist validation tests
    assert is_valid_push_endpoint("https://fcm.googleapis.com/fcm/send/token123")
    assert is_valid_push_endpoint("https://android.googleapis.com/gcm/send/token123")
    assert is_valid_push_endpoint("https://web.push.apple.com/send/token123")
    assert is_valid_push_endpoint("https://push.apple.com/send/token123")
    assert is_valid_push_endpoint("https://updates.push.services.mozilla.com/wpush/v2/token123")
    assert is_valid_push_endpoint("https://push.services.mozilla.com/wpush/v2/token123")
    assert is_valid_push_endpoint("https://wns2-sn1p.notify.windows.com/w/?token=abc")
    assert is_valid_push_endpoint("https://bn2.notify.windows.com/w/?token=abc")
    assert is_valid_push_endpoint("https://fcm.googleapis.com:443/fcm/send/token123")

    # invalid push endpoints: wrong scheme, untrusted host, SSRF, injection attacks, malformed
    assert not is_valid_push_endpoint("http://fcm.googleapis.com/fcm/send/token123")
    assert not is_valid_push_endpoint("ftp://fcm.googleapis.com/test")
    assert not is_valid_push_endpoint("javascript:alert(1)")
    assert not is_valid_push_endpoint("https://evil.com/fcm.googleapis.com")
    assert not is_valid_push_endpoint("https://evil-googleapis.com/test")
    assert not is_valid_push_endpoint("https://fcm.googleapis.com.evil.com/test")
    assert not is_valid_push_endpoint("https://attacker.com")
    assert not is_valid_push_endpoint("https://localhost:8080/push")
    assert not is_valid_push_endpoint("https://127.0.0.1/push")
    assert not is_valid_push_endpoint("https://169.254.169.254/latest/meta-data")
    assert not is_valid_push_endpoint("")
    assert not is_valid_push_endpoint("   ")
    assert not is_valid_push_endpoint(None)
    assert not is_valid_push_endpoint(123)
    assert not is_valid_push_endpoint("not-a-url")

    # push dispatch skips and prunes invalid endpoints in database
    push_test_db = FakeDB(
        {
            "push": [
                {"endpoint": "https://fcm.googleapis.com/fcm/send/ok1", "owner": "u1", "p256dh": "k", "auth": "a"},
                {"endpoint": "https://evil.com/fcm.googleapis.com", "owner": "u1", "p256dh": "k", "auth": "a"},
                {"endpoint": "http://fcm.googleapis.com/bad_scheme", "owner": "u1", "p256dh": "k", "auth": "a"},
            ]
        }
    )
    dispatched = []
    orig_webpush = sys.modules.get("pywebpush")

    class MockWebPushMod:
        class WebPushException(Exception):
            pass

        @staticmethod
        def webpush(sub, data, **kwargs):
            dispatched.append(sub["endpoint"])

    sys.modules["pywebpush"] = MockWebPushMod
    old_vapid = os.environ.get("VAPID_PRIVATE_KEY")
    os.environ["VAPID_PRIVATE_KEY"] = "mock_vapid_key"
    try:
        push(push_test_db, {"u1": ["Alert!"]})
    finally:
        if old_vapid is not None:
            os.environ["VAPID_PRIVATE_KEY"] = old_vapid
        else:
            os.environ.pop("VAPID_PRIVATE_KEY", None)
        if orig_webpush:
            sys.modules["pywebpush"] = orig_webpush
        else:
            sys.modules.pop("pywebpush", None)

    assert dispatched == ["https://fcm.googleapis.com/fcm/send/ok1"], dispatched
    assert [r["endpoint"] for r in push_test_db.get("push", {})] == ["https://fcm.googleapis.com/fcm/send/ok1"]
    assert len(push_test_db.deleted["push"]) == 2
    assert push_test_db.deleted["push"] == [
        {"endpoint": "eq.https://evil.com/fcm.googleapis.com"},
        {"endpoint": "eq.http://fcm.googleapis.com/bad_scheme"},
    ]

    # Bingo18 full bet-type tests
    assert settle_bingo({"type": "two", "num": 4}, [4, 4, 1], 10000) == ("Trúng x7.5", 75000)
    assert settle_bingo({"type": "two", "num": 4}, [4, 4, 4], 10000) == ("Trúng x7.5", 75000)
    assert settle_bingo({"type": "two", "num": 4}, [4, 2, 1], 10000) == ("Không trúng", 0)
    assert settle_bingo({"type": "three", "num": 6}, [6, 6, 6], 10000) == ("Trúng x120", 1200000)
    assert settle_bingo({"type": "triple_any"}, [3, 3, 3], 10000) == ("Trúng x20", 200000)
    assert settle_bingo({"type": "triple_any"}, [3, 3, 2], 10000) == ("Không trúng", 0)
    assert settle_bingo({"type": "sum", "total": 3}, [1, 1, 1], 10000) == ("Trúng x120", 1200000)
    assert settle_bingo({"type": "sum", "total": 10}, [3, 3, 4], 10000) == ("Trúng x4.4", 44000)
    assert settle_bingo({"type": "size", "size": "small"}, [1, 2, 3], 10000) == ("Trúng x1.5", 15000)
    assert settle_bingo({"type": "size", "size": "draw"}, [3, 3, 4], 10000) == ("Trúng x2.0", 20000)
    assert settle_bingo({"type": "size", "size": "big"}, [5, 5, 6], 10000) == ("Trúng x1.5", 15000)

    # watch() post-draw polling selftest: polls only pending due games and exits immediately once verified
    watch_now = datetime.datetime(2026, 11, 11, 18, 5, tzinfo=VN)  # Wednesday: Mega 6/45 + Max 3D + Lotto 13:00 due
    watch_db = FakeDB(
        {
            "draws": [
                {"game": "lotto535", "draw_date": "2026-11-11", "draw_time": "13:00:00", "status": "verified"},
                {"game": "max3d", "draw_date": "2026-11-11", "draw_time": "18:00:00", "status": "verified"},
                {"game": "mega645", "draw_date": "2026-11-11", "draw_time": "18:00:00", "status": "single"},
            ],
            "tickets": [],
            "settlements": [],
        }
    )
    watch_calls = []

    def fake_runner(db, games=None):
        watch_calls.append(games)
        if games is not None:
            db.t["draws"][2]["status"] = "verified"
        return {"ok": True}

    watch(
        watch_db,
        max_wait_sec=120,
        interval_sec=10,
        sleep_fn=lambda _: None,
        now_fn=lambda: watch_now,
        runner=fake_runner,
    )
    assert watch_calls == [None, {"mega645"}], watch_calls

    # Bidirectional lockstep check: crawler settle() must match all TypeScript prize_vectors.json vectors
    pv_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib", "prize_vectors.json")
    with open(pv_path, encoding="utf-8") as f:
        prize_vectors = json.load(f)
    assert len(prize_vectors) >= 400, len(prize_vectors)
    for idx_v, v in enumerate(prize_vectors):
        got_v = settle(v["game"], v["pick"], v["r"], v.get("stake", 10000))
        want_v = (v["label"], v["amount"])
        assert got_v == want_v, f"prize_vectors[{idx_v}] mismatch: got {got_v}, expected {want_v}"

    # Per-user worth_alerts: personal fixed-game floor (Max 3D 54.6% vs Bingo18 56.94%) + live Jackpot 2 / >300 tỷ overflow
    wa_personal = worth_alerts(
        {"mega645": {"jackpot": 41_000_000_000}},
        {"mega645": 43_000_000_000},
        [
            {"owner": "bingo_user", "plan": {"bingo18": {"on": True}, "mega645": {"on": True}}},
            {"owner": "max3d_user", "plan": {"bingo18": {"on": False}, "max3d": {"on": True}, "mega645": {"on": True}}},
        ],
        market={"sales": {"power655": [0.127, 0.655], "mega645": [2.597, 0.536]}},
    )
    assert "max3d_user" in wa_personal and "bingo_user" not in wa_personal, wa_personal
    wa_jp2 = worth_alerts(
        {"power655": {"jackpot1": 90_000_000_000, "jackpot2": 25_000_000_000}},
        {"power655": 135_000_000_000},
        [{"owner": "u1", "plan": {"bingo18": {"on": True}, "power655": {"on": True}}}],
        market={"sales": {"power655": [0.127, 0.655], "mega645": [2.597, 0.536]}},
    )
    assert "u1" in wa_jp2, wa_jp2

    # Verify .env.local / NEXT_PUBLIC_SUPABASE_URL fallback loader without overwriting existing env vars
    with tempfile.TemporaryDirectory() as td_env:
        env_file = os.path.join(td_env, ".env.local")
        with open(env_file, "w", encoding="utf-8") as ef:
            ef.write("export NEXT_PUBLIC_SUPABASE_URL='https://demo.supabase.co'\n")
            ef.write('SUPABASE_SERVICE_KEY="svc_test_key"\n')
        saved_u = os.environ.pop("SUPABASE_URL", None)
        saved_nu = os.environ.pop("NEXT_PUBLIC_SUPABASE_URL", None)
        saved_k = os.environ.pop("SUPABASE_SERVICE_KEY", None)
        try:
            load_dotenv_files(td_env)
            u_got, k_got = resolve_supa_env(td_env)
            assert u_got == "https://demo.supabase.co" and k_got == "svc_test_key", (u_got, k_got)
        finally:
            for k_env, v_env in (
                ("SUPABASE_URL", saved_u),
                ("NEXT_PUBLIC_SUPABASE_URL", saved_nu),
                ("SUPABASE_SERVICE_KEY", saved_k),
            ):
                if v_env is None:
                    os.environ.pop(k_env, None)
                else:
                    os.environ[k_env] = v_env

    print("selftest OK")


def load_dotenv_files(root_dir=None):
    """Load .env.local and .env from the repository root into os.environ without overriding already-set variables."""
    base = root_dir or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for fname in (".env.local", ".env"):
        fpath = os.path.join(base, fname)
        if not os.path.isfile(fpath):
            continue
        try:
            with open(fpath, encoding="utf-8") as f:
                for raw in f:
                    line = raw.strip()
                    if not line or line.startswith("#"):
                        continue
                    if line.startswith("export "):
                        line = line[7:].strip()
                    if "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    k = k.strip()
                    v = v.strip()
                    if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
                        v = v[1:-1]
                    if k and k not in os.environ:
                        os.environ[k] = v
        except OSError:
            pass


def resolve_supa_env(root_dir=None):
    """Load .env.local/.env if needed and return (url, service_key), falling back from SUPABASE_URL to NEXT_PUBLIC_SUPABASE_URL."""
    load_dotenv_files(root_dir)
    url = (os.environ.get("SUPABASE_URL") or os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or "").strip()
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    return url, key


def require_supa_env(script_hint="crawler/maintain.py"):
    """Return (url, service_key) or exit cleanly with an actionable Vietnamese message instead of raising KeyError."""
    url, key = resolve_supa_env()
    missing = []
    if not url:
        missing.append("SUPABASE_URL (hoặc NEXT_PUBLIC_SUPABASE_URL)")
    if not key:
        missing.append("SUPABASE_SERVICE_KEY")
    if missing:
        sys.stderr.write(
            f"Lỗi: Thiếu biến môi trường {', '.join(missing)} khi chạy {script_hint}.\n"
            "Cách 1 (khuyên dùng, không cần cài key trên máy): Mở GitHub → tab Actions → chọn workflow "
            "'vietlott-maintenance' → bấm 'Run workflow' (CI đã có sẵn GitHub Secrets và tự chạy resettle-max3d).\n"
            "Cách 2 (chạy trên máy cá nhân): Thêm SUPABASE_URL (hoặc NEXT_PUBLIC_SUPABASE_URL) và "
            "SUPABASE_SERVICE_KEY (service_role key trong Supabase Dashboard → Project Settings → API) vào file .env.local.\n"
        )
        sys.exit(1)
    return url, key


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--watch", action="store_true", help="poll due games after draw start until verified")
    ap.add_argument("--max-wait", type=int, default=1200, help="max seconds to wait in --watch mode")
    ap.add_argument("--interval", type=int, default=25, help="seconds between polls in --watch mode")
    a = ap.parse_args()
    if a.selftest:
        selftest()
        sys.exit(0)
    url, key = resolve_supa_env()
    db = None if (a.dry_run or not url or not key) else Supa(url, key)
    if db is None:
        print("dry run: no Supabase credentials, fetching only")
    out = watch(db, max_wait_sec=a.max_wait, interval_sec=a.interval) if a.watch else run(db)
    print(json.dumps(out, ensure_ascii=False)[:2000])
