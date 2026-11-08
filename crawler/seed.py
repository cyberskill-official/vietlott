#!/usr/bin/env python3
"""Seed vietlott_draws + vietlott_draw_sources from data/*.csv (run once, before the first crawl; safe to re-run: upserts).
Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.  Usage: python crawler/seed.py [game ...]"""
import csv, datetime, hashlib, json, os, sys
from crawl import Supa, VN, draw_time

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')


def numbers(game, r):
    if game in ('max3d', 'max3dpro'):
        return [r[k] for k in ('DB1', 'DB2', *(f'G1_{i}' for i in range(1, 5)), *(f'G2_{i}' for i in range(1, 7)), *(f'G3_{i}' for i in range(1, 9)))]
    if game == 'bingo18': return [int(r['d1']), int(r['d2']), int(r['d3'])]
    k = 5 if game == 'lotto535' else 6
    main = sorted(int(r[f'n{i}']) for i in range(1, k + 1))
    return main + [int(r['special'])] if game in ('power655', 'lotto535') else main


def rows(game):
    draws, sources = [], []
    with open(os.path.join(DATA, f'{game}.csv'), newline='') as f:
        for r in csv.DictReader(f):
            did, date, nums = int(r['draw_id']), datetime.date.fromisoformat(r['date']), numbers(game, r)
            t = r.get('draw_time') or draw_time(game, did, date)
            at = datetime.datetime.combine(date, datetime.time.fromisoformat(t), VN)
            draws.append({'game': game, 'draw_id': did, 'draw_date': r['date'], 'draw_time': t, 'draw_at': at.isoformat(), 'numbers': nums, 'status': r['status']})
            h = hashlib.sha1(json.dumps(nums).encode()).hexdigest()
            for src in r['sources'].split('|'):
                sources.append({'game': game, 'draw_id': did, 'source': src, 'numbers': nums, 'draw_date': r['date'], 'payload_hash': h})
    return draws, sources


if __name__ == '__main__':
    db = Supa(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_KEY'])
    for game in sys.argv[1:] or ('power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'):
        d, s = rows(game)
        db.upsert('draw_sources', s, 'game,draw_id,source'); db.upsert('draws', d, 'game,draw_id')
        print(f'{game}: {len(d)} draws, {len(s)} sources', flush=True)
