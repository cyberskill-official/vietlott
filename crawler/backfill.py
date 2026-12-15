#!/usr/bin/env python3
"""One-off backfill of the web sources (a draw is 'verified' only when >= 2 sources agree, including a web source).
For each game, walks every scheduled draw date from the game's first draw to today (newest first), fetches the per-date
page of xosominhngoc.net.vn (html:minhngoc; all 6 games, including all 159 Bingo18 draws/day), ketquadientoan.com
(html:kqdt, 5 draws per page) and xskt.com.vn (html:xskt), stores them in vietlott_draw_sources, then re-runs consensus()
over ALL stored sources of the game and rewrites vietlott_draws (status/note, plus prizes/jackpot where a page gives them).
Resumable: a date already stored for a source is skipped.
  set -a; . ./.env.local; set +a
  python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE] [--selftest]
~1 request/s with a descriptive User-Agent, one retry on 5xx / network errors. Pages with no draw for the asked date
(holidays, the 2021 suspension) are listed in the report, never invented."""

import argparse
import collections
import datetime
import hashlib
import json
import sys
import time
import requests
from crawl import (
    FIRST_DRAW,
    VN,
    WEB_UA,
    WEEKDAYS,
    FakeDB,
    Supa,
    _accept_live_obs,
    _slot_key,
    bingo_ref,
    canon,
    consensus,
    draw_time,
    group_by_keys,
    kqdt_url,
    minhngoc_url,
    parse_kqdt,
    parse_minhngoc,
    parse_xskt,
    prune_slot_collisions,
    require_supa_env,
    xskt_url,
)

GAMES = ["lotto535", "max3dpro", "max3d", "power655", "mega645", "bingo18"]
_last = 0.0


def get(url):
    global _last
    for _ in (1, 2):
        time.sleep(max(0.0, _last + 1.0 - time.time()))
        _last = time.time()
        try:
            r = requests.get(url, timeout=60, headers={"User-Agent": WEB_UA})
            if r.status_code < 500:
                return r
            print(f"  {r.status_code} {url}", flush=True)
        except requests.RequestException as e:
            print(f"  error {url}: {e}", flush=True)
        time.sleep(5)
    return None


def expected_draws_per_day(game):
    """Number of scheduled draws per active date."""
    if game == "bingo18":
        return 159
    if game == "lotto535":
        return 2
    return 1


def backfill_source(db, game, src, dates, rep):
    per_day = expected_draws_per_day(game)
    seen = collections.Counter(
        r["draw_date"]
        for r in db.get_all(
            "draw_sources",
            {"select": "draw_date", "game": f"eq.{game}", "source": f"eq.{src}"},
            order="draw_id",
        )
    )
    existing_rows = db.get_all(
        "draw_sources",
        {"select": "draw_id,source,numbers,draw_date", "game": f"eq.{game}"},
        order="draw_id,source",
    )
    by_did = collections.defaultdict(dict)
    for er in existing_rows:
        by_did[er["draw_id"]][er["source"]] = {
            "date": datetime.date.fromisoformat(er["draw_date"]),
            "numbers": er["numbers"],
        }
    stored_verified = {}
    slot_claims = collections.defaultdict(set)
    for did, src_map in by_did.items():
        st_s, best_s, _ = consensus(src_map, game)
        if st_s in ("verified", "official"):
            stored_verified[did] = (st_s, best_s["date"], best_s["numbers"], frozenset(src_map))
            if game != "bingo18":
                slot_claims[_slot_key(game, did, best_s["date"])].add(did)
    stored_anchored_slots = {slot: next(iter(dids)) for slot, dids in slot_claims.items() if len(dids) == 1}

    today = datetime.datetime.now(VN).date()
    stat = rep[src] = {"requests": 0, "rows": 0, "no_draw": [], "failed": []}
    extras_by_src = collections.defaultdict(dict)
    for d in dates:  # newest first: a kqdt page also covers the 4 draws before it, so those dates get skipped
        if seen[d.isoformat()] >= per_day and d < today:
            continue
        r = get(
            xskt_url(game, d)
            if src == "html:xskt"
            else minhngoc_url(game, d)
            if src == "html:minhngoc"
            else kqdt_url(game, d)
        )
        stat["requests"] += 1
        if r is None or r.status_code != 200:
            stat["failed"].append(f"{d} http {r.status_code if r else 'error'}")
            continue
        got = (
            parse_xskt(game, r.text)[0]
            if src == "html:xskt"
            else parse_minhngoc(game, r.text)
            if src == "html:minhngoc"
            else parse_kqdt(game, r.text)
        )
        rows = []
        for did, o in got.items():
            if o["date"] < FIRST_DRAW[game] or (game in WEEKDAYS and o["date"].weekday() not in WEEKDAYS[game]):
                continue
            if not _accept_live_obs(game, did, src, o, stored_verified, stored_anchored_slots):
                continue
            rows.append(
                {
                    "game": game,
                    "draw_id": did,
                    "source": src,
                    "numbers": o["numbers"],
                    "draw_date": o["date"].isoformat(),
                    "payload_hash": hashlib.sha1(json.dumps(o["numbers"]).encode()).hexdigest(),
                }
            )
            seen[o["date"].isoformat()] += 1
            ex = {k: o[k] for k in ("prizes", "jackpot") if o.get(k)}
            if ex:
                extras_by_src[did][src] = ex
        if not any(x["draw_date"] == d.isoformat() for x in rows):
            stat["no_draw"].append(d.isoformat())
        db.upsert("draw_sources", rows, "game,draw_id,source")
        stat["rows"] += len(rows)
        if stat["requests"] % 100 == 0:
            print(f"  {src} {game}: {stat['requests']} requests, {stat['rows']} rows, at {d}", flush=True)
    print(
        f"  {src} {game}: {stat['requests']} requests, {stat['rows']} rows, {len(stat['no_draw'])} dates without a draw, {len(stat['failed'])} failed",
        flush=True,
    )
    return extras_by_src


def select_consensus_extras(game, obs_map, best, extras_for_did):
    """Pick prizes/jackpot only from sources whose observation matches the consensus numbers and date (xskt wins last)."""
    ex = {}
    for src_ex in ("html:minhngoc", "html:kqdt", "html:xskt"):
        o_src = obs_map.get(src_ex)
        if not o_src:
            continue
        if o_src["date"] == best["date"] and canon(game, o_src["numbers"]) == best["numbers"]:
            for k in ("prizes", "jackpot"):
                if extras_for_did.get(src_ex, {}).get(k):
                    ex[k] = extras_for_did[src_ex][k]
    return ex


def reconcile(db, game, extras_by_src, rep):
    """Re-run consensus over every stored source of the game and rewrite draws (same row shape as crawl.run)."""
    rep["before"] = dict(
        collections.Counter(
            r["status"]
            for r in db.get_all("draws", {"select": "draw_id,status", "game": f"eq.{game}"}, order="draw_id")
        )
    )
    obs = collections.defaultdict(dict)
    src_rows = db.get_all(
        "draw_sources", {"select": "draw_id,source,numbers,draw_date", "game": f"eq.{game}"}, order="draw_id,source"
    )
    for r in src_rows:
        obs[r["draw_id"]][r["source"]] = {"date": datetime.date.fromisoformat(r["draw_date"]), "numbers": r["numbers"]}

    pruned = prune_slot_collisions(game, obs)
    for did, src in pruned:
        db.delete("draw_sources", {"game": f"eq.{game}", "draw_id": f"eq.{did}", "source": f"eq.{src}"})
    for did in sorted({did for did, _ in pruned if did not in obs}):
        db.delete("draws", {"game": f"eq.{game}", "draw_id": f"eq.{did}"})

    bref = None
    if game == "bingo18":
        seen_rows = [
            {"draw_id": did, "draw_date": next(iter(o.values()))["date"].isoformat()} for did, o in obs.items() if o
        ]
        bref = bingo_ref(seen_rows)

    draws_list = []
    after = collections.Counter()
    rep["conflicts"] = []
    for did in sorted(obs):
        status, best, note = consensus(obs[did], game)
        after[status] += 1
        t = draw_time(game, did, best["date"], bref)
        draw_at = datetime.datetime.combine(best["date"], datetime.time.fromisoformat(t), VN)
        ex = select_consensus_extras(game, obs[did], best, extras_by_src.get(did, {}))
        draws_list.append(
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
        if status == "conflict":
            rep["conflicts"].append(f"#{did} {note}")
    for batch in group_by_keys(draws_list):
        db.upsert("draws", batch, "game,draw_id")
    rep["after"] = dict(after)
    rep["draws"] = sum(after.values())
    print(
        f"{game}: {rep['draws']} draws {rep['before']} -> {rep['after']}, {len(rep['conflicts'])} conflicts", flush=True
    )


def selftest():
    assert FIRST_DRAW["bingo18"] == datetime.date(2022, 6, 24)
    assert expected_draws_per_day("bingo18") == 159
    assert expected_draws_per_day("lotto535") == 2
    assert expected_draws_per_day("mega645") == 1

    # Consensus-matched extras exclude dissenting source prizes/jackpots
    best = {"date": datetime.date(2026, 12, 13), "numbers": [1, 2, 3, 4, 5, 6]}
    obs_map = {
        "html:kqdt": {"date": datetime.date(2026, 12, 13), "numbers": [1, 2, 3, 4, 5, 6]},
        "html:xskt": {"date": datetime.date(2026, 12, 11), "numbers": [7, 8, 9, 10, 11, 12]},
    }
    extras = select_consensus_extras(
        "mega645",
        obs_map,
        best,
        {"html:kqdt": {"jackpot": 50_000_000_000}, "html:xskt": {"jackpot": 999}},
    )
    assert extras == {"jackpot": 50_000_000_000}, extras

    # Reconcile prunes slot collisions and deletes orphaned ghost draw rows
    db = FakeDB(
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
                    "numbers": [1, 2, 3, 4, 5, 6],
                    "draw_date": "2026-12-04",
                },
                {
                    "game": "mega645",
                    "draw_id": 1597,
                    "source": "html:minhngoc",
                    "numbers": [1, 2, 3, 4, 5, 6],
                    "draw_date": "2026-12-04",
                },
                {
                    "game": "mega645",
                    "draw_id": 1598,
                    "source": "html:xskt",
                    "numbers": [1, 2, 3, 4, 5, 6],
                    "draw_date": "2026-12-04",
                },
            ],
        }
    )
    rep = {}
    reconcile(db, "mega645", {1597: {"html:kqdt": {"jackpot": 31_000_000_000}}}, rep)
    assert rep["after"] == {"verified": 1}, rep
    assert {"game": "eq.mega645", "draw_id": "eq.1598"} in db.deleted["draws"], db.deleted["draws"]

    # Reconcile Bingo18 uses bingo_ref without crashing
    db_b = FakeDB(
        {
            "draws": [],
            "draw_sources": [
                {
                    "game": "bingo18",
                    "draw_id": 195103 + k,
                    "source": "html:minhngoc",
                    "numbers": [1, 2, 3],
                    "draw_date": "2026-11-08",
                }
                for k in range(159)
            ]
            + [
                {
                    "game": "bingo18",
                    "draw_id": 195262,
                    "source": "html:minhngoc",
                    "numbers": [2, 3, 4],
                    "draw_date": "2026-11-09",
                },
                {
                    "game": "bingo18",
                    "draw_id": 195262,
                    "source": "html:minhchinh",
                    "numbers": [2, 3, 4],
                    "draw_date": "2026-11-09",
                },
            ],
        }
    )
    rep_b = {}
    reconcile(db_b, "bingo18", {}, rep_b)
    assert rep_b["after"] == {"single": 159, "verified": 1}, rep_b
    posted_b = {r["draw_id"]: r for r in db_b.posted["draws"]}
    assert posted_b[195262]["draw_time"] == "06:06", posted_b[195262]
    print("backfill selftest OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", default=",".join(GAMES))
    ap.add_argument("--since")
    ap.add_argument("--no-fetch", action="store_true")
    ap.add_argument("--report")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        selftest()
        sys.exit(0)
    supa_url, supa_key = require_supa_env("python3 crawler/backfill.py")
    db = Supa(supa_url, supa_key)
    report = {}
    today = datetime.datetime.now(VN).date()
    for game in a.games.split(","):
        rep = report[game] = {}
        extras_by_src = collections.defaultdict(dict)
        start = max(FIRST_DRAW[game], datetime.date.fromisoformat(a.since)) if a.since else FIRST_DRAW[game]
        dates = [
            d
            for d in (start + datetime.timedelta(days=i) for i in range((today - start).days + 1))
            if game not in WEEKDAYS or d.weekday() in WEEKDAYS[game]
        ][::-1]
        print(f"{game}: {len(dates)} draw dates {start}..{today}", flush=True)
        if not a.no_fetch:
            sources = (
                ("html:minhngoc",) if game == "bingo18" else ("html:minhngoc", "html:kqdt", "html:xskt")
            )  # xskt last: its Lotto prize table wins (same as crawl.run)
            for src in sources:
                for did, ex_map in backfill_source(db, game, src, dates, rep).items():
                    extras_by_src[did].update(ex_map)
        reconcile(db, game, extras_by_src, rep)
        if a.report:
            with open(a.report, "w", encoding="utf-8") as f:
                json.dump(report, f, ensure_ascii=False, indent=1, default=str)
    print(json.dumps(report, ensure_ascii=False, default=str))


if __name__ == "__main__":
    main()
