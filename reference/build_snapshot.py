#!/usr/bin/env python3
"""Hợp nhất nhiều nguồn công khai thành snapshot đa nguồn, kèm trạng thái xác minh từng kỳ.
Trạng thái: 'verified' (>=2 nguồn hợp lệ khớp nhau, không mâu thuẫn), 'single' (1 nguồn), 'conflict' (nguồn mâu thuẫn).
Không tự điền kỳ thiếu: kỳ không có ở nguồn nào thì không xuất hiện trong snapshot.
"""
import json, csv, datetime, collections, os, re
import openpyxl

R = '/home/claude/repos'
OUT = '/home/claude/snapshot'
os.makedirs(OUT, exist_ok=True)
SRC = {}  # game -> source -> {id: {'date':..., 'res':...}}
SOURCES = {
    'gh:vietvudanh': {'label': 'GitHub vietvudanh/vietlott-data (cào từ vietlott.vn, cập nhật hằng ngày)', 'url': 'https://github.com/vietvudanh/vietlott-data', 'kind': 'mirror'},
    'gh:thanhnhu': {'label': 'GitHub thanhnhu/vietlott (bản cào độc lập, 12/2024 trở đi)', 'url': 'https://github.com/thanhnhu/vietlott', 'kind': 'mirror'},
    'gh:Cyndaquil322': {'label': 'GitHub Cyndaquil322/vietlott-data (bản cào riêng, đến 09/2026)', 'url': 'https://github.com/Cyndaquil322/vietlott-data', 'kind': 'mirror'},
    'gh:Hai4320': {'label': 'GitHub Hai4320/vietlot-suggestion (bản cào riêng, đến 04/2026)', 'url': 'https://github.com/Hai4320/vietlot-suggestion', 'kind': 'mirror'},
    'gh:WhiteKing': {'label': 'GitHub WhiteKingDataScience/Crawl_Analyst_And_Predict_Vietlott (cào vietlott.vn, đến 04/2024)', 'url': 'https://github.com/WhiteKingDataScience/Crawl_Analyst_And_Predict_Vietlott', 'kind': 'mirror'},
    'gh:TruongPhanNT': {'label': 'GitHub TruongPhanNT/Vietlott (cào vietlott.vn, đến 08/2020)', 'url': 'https://github.com/TruongPhanNT/Vietlott', 'kind': 'mirror'},
    'press': {'label': 'Báo chí (Thanh Niên, Tuổi Trẻ, Lao Động) – đối chiếu thủ công ngày 07/11/2026', 'url': '', 'kind': 'press'},
}
WD = {'power655': {1, 3, 5}, 'mega645': {2, 4, 6}, 'max3d': {0, 2, 4}, 'max3dpro': {1, 3, 5}}  # Mon=0


def put(game, src, id_, date, res):
    SRC.setdefault(game, {}).setdefault(src, {})[int(id_)] = {'date': date, 'res': res}


def load_jsonl(path):
    out = []
    for l in open(path):
        l = l.strip()
        if l:
            try: out.append(json.loads(l))
            except Exception: pass
    return out


def norm3d(res):
    keys = ('Giải Đặc biệt', 'Giải Nhất', 'Giải Nhì', 'Giải ba')
    if not all(k in res for k in keys): return None
    s = ''.join(''.join(res[k]) for k in keys)
    return s if len(s) == 60 and s.isdigit() else None


# ---- lotto mirrors (jsonl) ----
for src, path, game in [
    ('gh:vietvudanh', '/home/claude/data/power655.jsonl', 'power655'), ('gh:vietvudanh', '/home/claude/data/power645.jsonl', 'mega645'),
    ('gh:thanhnhu', f'{R}/thanhnhu_vietlott/vietlott-master/data/power655.jsonl', 'power655'), ('gh:thanhnhu', f'{R}/thanhnhu_vietlott/vietlott-master/data/power645.jsonl', 'mega645'),
    ('gh:Cyndaquil322', f'{R}/Cyndaquil322_vietlott-data/vietlott-data-main/data/power655.jsonl', 'power655'), ('gh:Cyndaquil322', f'{R}/Cyndaquil322_vietlott-data/vietlott-data-main/data/power645.jsonl', 'mega645'),
    ('gh:Hai4320', f'{R}/Hai4320_vietlot-suggestion/vietlot-suggestion-main/data/power655.jsonl', 'power655'), ('gh:Hai4320', f'{R}/Hai4320_vietlot-suggestion/vietlot-suggestion-main/data/power645.jsonl', 'mega645')]:
    for r in load_jsonl(path):
        put(game, src, r['id'], r['date'], list(r['result']))
# ---- 3D mirrors ----
for src, path, game in [
    ('gh:vietvudanh', '/home/claude/data/3d.jsonl', 'max3d'), ('gh:vietvudanh', '/home/claude/data/3d_pro.jsonl', 'max3dpro'),
    ('gh:Cyndaquil322', f'{R}/Cyndaquil322_vietlott-data/vietlott-data-main/data/3d.jsonl', 'max3d'), ('gh:Cyndaquil322', f'{R}/Cyndaquil322_vietlott-data/vietlott-data-main/data/3d_pro.jsonl', 'max3dpro'),
    ('gh:Hai4320', f'{R}/Hai4320_vietlot-suggestion/vietlot-suggestion-main/data/3d.jsonl', 'max3d'), ('gh:Hai4320', f'{R}/Hai4320_vietlot-suggestion/vietlot-suggestion-main/data/3d_pro.jsonl', 'max3dpro')]:
    for r in load_jsonl(path):
        s = norm3d(r['result'])
        if s: put(game, src, r['id'], r['date'], s)
# ---- Bingo18 mirrors ----
for src, path in [('gh:vietvudanh', '/home/claude/data/bingo18.jsonl'), ('gh:Cyndaquil322', f'{R}/Cyndaquil322_vietlott-data/vietlott-data-main/data/bingo18.jsonl'),
                  ('gh:Hai4320', f'{R}/Hai4320_vietlot-suggestion/vietlot-suggestion-main/data/bingo18.jsonl')]:
    for r in load_jsonl(path):
        put('bingo18', src, r['id'], r['date'], list(r['result']))
# ---- TruongPhanNT csv (Mega #1-624) ----
with open(f'{R}/TruongPhanNT_Vietlott/Vietlott-master/data/result645.csv') as f:
    for r in csv.DictReader(f):
        put('mega645', 'gh:TruongPhanNT', r['draw_id'], r['draw_date_format'][:10], [int(r[f'ball_{i}']) for i in range(1, 7)])
# ---- WhiteKing xlsx ----
WK = f'{R}/WhiteKingDataScience_Crawl_Analyst_And_Predict_Vietlott/Crawl_Analyst_And_Predict_Vietlott-main/Data/'
rows = list(openpyxl.load_workbook(WK + 'draw_result_mega.xlsx', read_only=True).worksheets[0].iter_rows(values_only=True))[1:]
for r in rows: put('mega645', 'gh:WhiteKing', r[0], r[1].strftime('%Y-%m-%d'), [int(x) for x in r[2:8]])
rows = list(openpyxl.load_workbook(WK + 'draw_result_power.xlsx', read_only=True).worksheets[0].iter_rows(values_only=True))[1:]
for r in rows: put('power655', 'gh:WhiteKing', r[0], r[1].strftime('%Y-%m-%d'), [int(x) for x in r[2:9]])
for fname, game in [('prize_result_max3d.xlsx', 'max3d'), ('prize_result_max3dpro.xlsx', 'max3dpro')]:
    rows = list(openpyxl.load_workbook(WK + fname, read_only=True).worksheets[0].iter_rows(values_only=True))[1:]
    by = collections.defaultdict(dict)
    order = {'Special Prize': 0, 'First prize': 1, 'Second prize': 2, 'Third prize': 3}
    for r in rows:
        if r[2] in order:
            by[(r[0], r[1].strftime('%Y-%m-%d'))][order[r[2]]] = [str(x) for x in r[5:25] if x is not None and str(x).isdigit()]
    for (id_, date), parts in by.items():
        if set(parts) == {0, 1, 2, 3} and [len(parts[i]) for i in range(4)] == [2, 4, 6, 8]:
            s = ''.join(''.join(parts[i]) for i in range(4))
            if len(s) == 60 and s.isdigit(): put(game, 'gh:WhiteKing', id_, date, s)

KNOWN_BAD = {('max3d', 'gh:WhiteKing', 346)}  # WhiteKing gán nhầm ID 346 cho một kỳ năm 2023
for (g, s, i) in KNOWN_BAD:
    SRC.get(g, {}).get(s, {}).pop(i, None)
# ---- Press cross-checks (thủ công, 07/11/2026) ----
put('power655', 'press', 1350, '2026-05-26', [1, 14, 15, 19, 23, 34, 29])  # Thanh Niên 09/06/2026 (kỳ 01350 tối 26.5)
put('mega645', 'press', 1584, '2026-11-04', [7, 14, 20, 30, 34, 40])  # Tuổi Trẻ 04/11/2026
PRESS_NOTES = {('max3d', 346): 'Nguồn gh:WhiteKing gán nhầm ID 346 cho kỳ ngày 01/12/2023; đã loại, 3 nguồn còn lại khớp.',
               ('power655', 1355): 'Thanh Niên 09/06/2026 nêu bộ số 03-11-16-37-39-41+28 là kỳ 01355 "tối 9.6"; dữ liệu các kho ghi kỳ 01355 ngày 06/06. Bộ số trùng khớp, ngày lệch 1 kỳ – chưa phân định.',
               ('max3dpro', 767): 'Lao Động 18/08/2026 xác nhận kỳ 00767 quay ngày 18/08/2026 (khớp ngày; số chưa đối chiếu).',
               ('mega645', 1571): 'Báo chí 04/10/2026: kỳ 01571 có người trúng Jackpot 199,5 tỷ (khớp ngày; số chưa đối chiếu).'}


def valid(game, rec):
    try: d = datetime.date.fromisoformat(rec['date'])
    except Exception: return False
    res = rec['res']
    if game == 'power655':
        return len(res) == 7 and len(set(res[:6])) == 6 and all(1 <= x <= 55 for x in res) and res[6] not in res[:6] and d.weekday() in WD[game]
    if game == 'mega645':
        return len(res) == 6 and len(set(res)) == 6 and all(1 <= x <= 45 for x in res) and d.weekday() in WD[game]
    if game in ('max3d', 'max3dpro'):
        return isinstance(res, str) and len(res) == 60 and d.weekday() in WD[game]
    if game == 'bingo18':
        return len(res) == 3 and all(1 <= x <= 6 for x in res)
    return False


def key(game, res):
    if game in ('power655',): return tuple(sorted(res[:6])) + (res[6],)
    if game == 'mega645': return tuple(sorted(res))
    return tuple(res) if isinstance(res, list) else res


snapshot = {'built': datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ'), 'sources': SOURCES, 'games': {}, 'stats': {}}
for game in ['power655', 'mega645', 'max3d', 'max3dpro', 'bingo18']:
    ids = sorted(set(i for s in SRC[game].values() for i in s))
    rows = []; st = collections.Counter(); conflicts = []
    for i in ids:
        votes = {}  # key -> {'srcs': [...], 'rec': rec}
        invalid = []
        for src, recs in SRC[game].items():
            if i in recs:
                rec = recs[i]
                if not valid(game, rec): invalid.append(src); continue
                k = (key(game, rec['res']), rec['date'])
                votes.setdefault(k, {'srcs': [], 'rec': rec})['srcs'].append(src)
        if not votes:
            continue  # chỉ có bản ghi không hợp lệ -> bỏ, không điền
        best = max(votes.values(), key=lambda v: len(v['srcs']))
        if len(votes) > 1:
            status = 'conflict'; conflicts.append({'id': i, 'votes': {str(k): v['srcs'] for k, v in votes.items()}})
        elif len(best['srcs']) >= 2: status = 'verified'
        else: status = 'single'
        rec = best['rec']; res = rec['res']
        if game == 'power655': res = sorted(res[:6]) + [res[6]]
        elif game == 'mega645': res = sorted(res)
        note = PRESS_NOTES.get((game, i))
        row = [i, rec['date'], res, status, best['srcs']]
        if note: row.append(note)
        rows.append(row); st[status] += 1
    snapshot['games'][game] = rows
    snapshot['stats'][game] = {'n': len(rows), 'first': rows[0][:2], 'last': rows[-1][:2], 'status': dict(st), 'conflicts': conflicts[:20], 'n_conflicts': len(conflicts)}
    print(game, snapshot['stats'][game]['n'], snapshot['stats'][game]['first'], snapshot['stats'][game]['last'], dict(st), 'conflicts:', len(conflicts))
    for c in conflicts[:5]: print('   conflict', c)

# Bingo18: nén theo ngày -> [[date, [[firstId, 'digits...'], ...], status-digits]]
b = snapshot['games']['bingo18']
days = collections.OrderedDict()
for i, date, res, status, srcs, *_ in b:
    days.setdefault(date, []).append((i, ''.join(map(str, res)), status))
packed = []
for date, lst in days.items():
    runs = []; cur = None
    for i, s, status in lst:
        code = {'verified': 'v', 'single': 's', 'conflict': 'c'}[status]
        if cur and i == cur[0] + len(cur[1]) // 3:
            cur[1] += s; cur[2] += code
        else:
            cur = [i, s, code]; runs.append(cur)
    packed.append([date, runs])
snapshot['games']['bingo18'] = packed
json.dump(snapshot, open(f'{OUT}/snapshot.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('snapshot bytes:', os.path.getsize(f'{OUT}/snapshot.json'))
