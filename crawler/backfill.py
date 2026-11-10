#!/usr/bin/env python3
"""One-off backfill of the web sources (a draw is 'verified' only when >= 2 sources agree, including a web source).
For each game, walks every scheduled draw date from the game's first draw to today (newest first), fetches the per-date
page of xosominhngoc.net.vn (html:minhngoc; all 6 games, including all 159 Bingo18 draws/day), ketquadientoan.com
(html:kqdt, 5 draws per page) and xskt.com.vn (html:xskt), stores them in vietlott_draw_sources, then re-runs consensus()
over ALL stored sources of the game and rewrites vietlott_draws (status/note, plus prizes/jackpot where a page gives them).
Resumable: a date already stored for a source is skipped.
  set -a; . ./.env.local; set +a
  python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE]
~1 request/s with a descriptive User-Agent, one retry on 5xx / network errors. Pages with no draw for the asked date
(holidays, the 2021 suspension) are listed in the report, never invented."""

import argparse, collections, datetime, hashlib, json, os, time
import requests
from crawl import (
    FIRST_DRAW,
    VN,
    WEB_UA,
    WEEKDAYS,
    Supa,
    consensus,
    draw_time,
    kqdt_url,
    minhngoc_url,
    parse_kqdt,
    parse_minhngoc,
    parse_xskt,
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


def backfill_source(db, game, src, dates, rep):
    per_day = 2 if game == "lotto535" else 1
    seen = collections.Counter(
        r["draw_date"]
        for r in db.get_all("draw_sources", {"select": "draw_date", "game": f"eq.{game}", "source": f"eq.{src}"})
    )
    today = datetime.datetime.now(VN).date()
    stat = rep[src] = {"requests": 0, "rows": 0, "no_draw": [], "failed": []}
    extras = {}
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
                extras[did] = {**extras.get(did, {}), **ex}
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
    return extras


def reconcile(db, game, extras, rep):
    """Re-run consensus over every stored source of the game and rewrite draws (same row shape as crawl.run)."""
    rep["before"] = dict(
        collections.Counter(
            r["status"]
            for r in db.get_all("draws", {"select": "draw_id,status", "game": f"eq.{game}"}, order="draw_id")
        )
    )
    obs = collections.defaultdict(dict)
    for r in db.get_all("draw_sources", {"select": "draw_id,source,numbers,draw_date", "game": f"eq.{game}"}):
        obs[r["draw_id"]][r["source"]] = {"date": datetime.date.fromisoformat(r["draw_date"]), "numbers": r["numbers"]}
    day_first = {}
    if game == "bingo18":
        for did, o in obs.items():
            d = next(iter(o.values()))["date"]
            day_first[d] = min(day_first.get(d, did), did)
    draws = collections.defaultdict(list)
    after = collections.Counter()
    rep["conflicts"] = []
    for did in sorted(obs):
        status, best, note = consensus(obs[did], game)
        after[status] += 1
        ref = (best["date"].isoformat(), day_first[best["date"]]) if game == "bingo18" else None
        t = draw_time(game, did, best["date"], ref)
        draw_at = datetime.datetime.combine(best["date"], datetime.time.fromisoformat(t), VN)
        row = {
            "game": game,
            "draw_id": did,
            "draw_date": best["date"].isoformat(),
            "draw_time": t,
            "draw_at": draw_at.isoformat(),
            "numbers": best["numbers"],
            "status": status,
            "note": note,
            "updated_at": datetime.datetime.now(VN).isoformat(),
            **extras.get(did, {}),
        }
        draws[tuple(sorted(row))].append(row)  # PostgREST bulk upsert needs identical keys per batch
        if status == "conflict":
            rep["conflicts"].append(f"#{did} {note}")
    for rows in draws.values():
        db.upsert("draws", rows, "game,draw_id")
    rep["after"] = dict(after)
    rep["draws"] = sum(after.values())
    print(
        f"{game}: {rep['draws']} draws {rep['before']} -> {rep['after']}, {len(rep['conflicts'])} conflicts", flush=True
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", default=",".join(GAMES))
    ap.add_argument("--since")
    ap.add_argument("--no-fetch", action="store_true")
    ap.add_argument("--report")
    a = ap.parse_args()
    db = Supa(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
    report = {}
    today = datetime.datetime.now(VN).date()
    for game in a.games.split(","):
        rep = report[game] = {}
        extras = {}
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
                for did, ex in backfill_source(db, game, src, dates, rep).items():
                    extras[did] = {**extras.get(did, {}), **ex}
        reconcile(db, game, extras, rep)
        if a.report:
            json.dump(report, open(a.report, "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
    print(json.dumps(report, ensure_ascii=False, default=str))


if __name__ == "__main__":
    main()
