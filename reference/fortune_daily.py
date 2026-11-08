#!/usr/bin/env python3
"""
Vietlott Fortune – tác vụ hằng ngày (chạy bởi Claude trong tác vụ định kỳ, hoặc khi bạn nhắn "Cập nhật Vietlott Fortune").

Làm 4 việc, không việc nào tự điền kết quả chưa có nguồn:
  1. Tải kết quả mới từ hai kho cào vietlott.vn (vietvudanh, thanhnhu), chỉ lấy kỳ sau mốc đã biết.
  2. Đối chiếu: ≥ 2 kho khớp -> "verified"; 1 kho -> "single"; khác nhau -> "conflict". Ghi ra các tài liệu JSON
     cho collection "updates" của artifact (Claude ghi bằng write_db) và một tài liệu meta/sync.
  3. Sinh bộ số của các kỳ hôm nay bằng đúng thuật toán của trang (SHA-256(salt|trò|kỳ|nonce) -> mulberry32),
     nên email và trang luôn cùng một bộ số.
  4. Quyết toán vé đã xác nhận mua (tệp tickets.json do Claude xuất từ collection "tickets") và soạn email nhắc.

Dùng:
  python3 fortune_daily.py --known power655=1420 mega645=1585 max3d=1155 max3dpro=801 bingo18=194953 \
      --salt VF-2026 --bingo-time 18:30 --out ./run [--tickets tickets.json] [--settings settings.json]
Đầu ra trong --out: updates_*.json (ghi vào collection updates), meta_sync.json (ghi vào meta/sync), email.txt, summary.json
"""
import argparse, json, os, subprocess, datetime, collections, hashlib, math

MIRRORS = {'gh:vietvudanh': 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/{f}', 'gh:thanhnhu': 'https://raw.githubusercontent.com/thanhnhu/vietlott/master/data/{f}'}
FILES = {'power655': 'power655.jsonl', 'mega645': 'power645.jsonl', 'lotto535': 'power535.jsonl', 'max3d': '3d.jsonl', 'max3dpro': '3d_pro.jsonl', 'bingo18': 'bingo18.jsonl'}
WD = {'power655': {1, 3, 5}, 'mega645': {2, 4, 6}, 'max3d': {0, 2, 4}, 'max3dplus': {0, 2, 4}, 'max3dpro': {1, 3, 5}, 'lotto535': {0, 1, 2, 3, 4, 5, 6}}  # Monday=0
TIMES = {'power655': [(18, 0)], 'mega645': [(18, 0)], 'max3d': [(18, 0)], 'max3dplus': [(18, 0)], 'max3dpro': [(18, 0)], 'lotto535': [(13, 0), (21, 0)]}
CUTOFF = {'power655': 15, 'mega645': 15, 'max3d': 15, 'max3dplus': 15, 'max3dpro': 15, 'lotto535': 30}
RTP = {'bingo18': 0.5694, 'max3d': 0.546, 'max3dplus': 0.548, 'max3dpro': 0.551, 'lotto535': 0.1735, 'power655': 0.1345, 'mega645': 0.137}
PRIORITY = ['bingo18', 'max3d', 'max3dpro', 'power655', 'mega645', 'lotto535', 'max3dplus']
DEFAULT_PLAN = {'bingo18': {'on': True, 'target': None}, 'max3d': {'on': True, 'target': None}, 'max3dpro': {'on': True, 'target': None}, 'power655': {'on': True, 'target': None}, 'mega645': {'on': True, 'target': None}, 'lotto535': {'on': True, 'target': None}, 'max3dplus': {'on': False, 'target': None}}
NAMES = {'power655': 'Power 6/55', 'mega645': 'Mega 6/45', 'lotto535': 'Lotto 5/35', 'max3d': 'Max 3D', 'max3dplus': 'Max 3D+', 'max3dpro': 'Max 3D Pro', 'bingo18': 'Bingo18'}
DATA_GAME = {'max3dplus': 'max3d'}
VN = datetime.timezone(datetime.timedelta(hours=7))
BINGO_REF_DATE, BINGO_REF_FIRST, BINGO_PER_DAY = datetime.date(2026, 11, 7), 194944, 159
PRIZES_3D = {'DB': 1_000_000, 'G1': 350_000, 'G2': 210_000, 'G3': 100_000}
PRIZES_PLUS = {'DB': 1_000_000_000, 'G1': 40_000_000, 'G2': 10_000_000, 'G3': 5_000_000, 'G4': 1_000_000, 'G5': 150_000, 'G6': 40_000}
PRIZES_535 = {'5': 10_000_000, '4s': 5_000_000, '4': 500_000, '3s': 100_000, '3': 30_000, 'kk': 10_000}
PRIZES_PRO = {'DB': 2_000_000_000, 'PDB': 400_000_000, 'G1': 30_000_000, 'G2': 10_000_000, 'G3': 4_000_000, 'G4': 1_000_000, 'G5': 100_000, 'G6': 40_000}


# ---------- nguồn ----------
def fetch(url):
    try:
        r = subprocess.run(['curl', '-s', '-m', '120', '-f', url], capture_output=True, text=True, timeout=150)
        return r.stdout if r.returncode == 0 else ''
    except Exception:
        return ''


def norm(game, res):
    if game in ('max3d', 'max3dpro'):
        keys = ('Giải Đặc biệt', 'Giải Nhất', 'Giải Nhì', 'Giải ba')
        if not isinstance(res, dict) or not all(k in res for k in keys): return None
        s = ''.join(''.join(res[k]) for k in keys); return s if len(s) == 60 and s.isdigit() else None
    if game == 'power655': return list(res) if len(res) == 7 and len(set(res[:6])) == 6 and all(1 <= x <= 55 for x in res) and res[6] not in res[:6] else None
    if game == 'mega645': return sorted(res) if len(res) == 6 and len(set(res)) == 6 and all(1 <= x <= 45 for x in res) else None
    if game == 'lotto535': return sorted(res[:5]) + [res[5]] if len(res) == 6 and len(set(res[:5])) == 5 and all(1 <= x <= 35 for x in res[:5]) and 1 <= res[5] <= 12 else None
    if game == 'bingo18': return list(res) if len(res) == 3 and all(1 <= x <= 6 for x in res) else None


def load_mirrors(game):
    """{src: {id: (date, res)}} cho toàn bộ lịch sử có trong kho (hợp lệ)."""
    out = {}
    for src, pat in MIRRORS.items():
        text = fetch(pat.format(f=FILES[game])); d = {}
        for line in text.splitlines():
            try: r = json.loads(line)
            except Exception: continue
            res = norm(game, r.get('result'))
            if res is None: continue
            try: wd = datetime.date.fromisoformat(r['date']).weekday()
            except Exception: continue
            if game in WD and wd not in WD[game]: continue
            d[int(r['id'])] = (r['date'], res)
        if d: out[src] = d
    return out


# ---------- bộ số xác định (giống trang) ----------
def mulberry32(a):
    a &= 0xFFFFFFFF
    def rnd():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF; t = a
        t = ((t ^ (t >> 15)) * (1 | t)) & 0xFFFFFFFF
        t = (t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) ^ t; t &= 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return rnd
def seed_of(salt, game, key, nonce): return int.from_bytes(hashlib.sha256(f"{salt}|{game}|{key}|{nonce}".encode()).digest()[:4], 'big')
def sample_k(N, k, rnd):
    pool = list(range(1, N + 1))
    for i in range(k):
        j = i + int(rnd() * (N - i)); pool[i], pool[j] = pool[j], pool[i]
    return sorted(pool[:k])
def is_popular(nums):
    if all(x <= 31 for x in nums): return True
    run = 1
    for i in range(1, len(nums)):
        run = run + 1 if nums[i] == nums[i - 1] + 1 else 1
        if run >= 4: return True
    step = nums[1] - nums[0]
    return all(i == 0 or nums[i] - nums[i - 1] == step for i in range(len(nums)))
def lotto_pick(salt, game, key, N, avoid):
    for nonce in range(100):
        nums = sample_k(N, 6, mulberry32(seed_of(salt, game, key, nonce)))
        if not avoid or not is_popular(nums): return nums
def pick_3d(salt, game, key, hot_units, pair):
    rnd = mulberry32(seed_of(salt, game, key, 0))
    def mk():
        s = ''.join(str(int(rnd() * 10)) for _ in range(2)); return s + (str(hot_units) if hot_units is not None else str(int(rnd() * 10)))
    a = mk()
    if not pair: return a
    b = mk()
    while b == a: b = mk()
    return a, b
def bingo_num(salt, key): return 1 + int(mulberry32(seed_of(salt, 'bingo18', key, 0))() * 6)
def lotto535_pick(salt, key):
    rnd = mulberry32(seed_of(salt, 'lotto535', key, 0)); nums = sample_k(35, 5, rnd); return nums, 1 + int(rnd() * 12)


# ---------- tín hiệu chữ số hàng đơn vị (quy tắc đã đăng ký: z ≥ 3,3, ≥ 3.000 số, dương cả hai nửa; gộp hai sản phẩm) ----------
def split20(s): return [s[i:i + 3] for i in range(0, 60, 3)]
def units_signal(rows_by_game):
    stats = {}
    for game, rows in rows_by_game.items():
        rows = [r for r in sorted(rows, key=lambda x: x[0])]; all20 = [split20(r[2]) for r in rows]; start = 100
        cnt = [0] * 10; hits = n = 0; half = [0, 0]; hn = [0, 0]; T = len(all20)
        for t, nums in enumerate(all20):
            if t >= start:
                hot = max(range(10), key=lambda i: (cnt[i], -i)); h = sum(1 for x in nums if int(x[2]) == hot)
                hidx = 0 if t < start + (T - start) / 2 else 1; hits += h; n += 20; half[hidx] += h; hn[hidx] += 20
            for x in nums: cnt[int(x[2])] += 1
        z = (hits / n - 0.1) / math.sqrt(0.09 / n) if n else 0
        stats[game] = {'z': z, 'n': n, 'mean': hits / n if n else 0, 'halves': [half[i] / hn[i] - 0.1 if hn[i] else 0 for i in range(2)], 'hot': max(range(10), key=lambda i: (cnt[i], -i))}
    pooled_n = sum(s['n'] for s in stats.values()); pooled_hits = sum(s['mean'] * s['n'] for s in stats.values())
    pz = (pooled_hits / pooled_n - 0.1) / math.sqrt(0.09 / pooled_n) if pooled_n else 0
    for game, s in stats.items():
        own = s['z'] >= 3.3 and s['n'] >= 3000 and all(h > 0 for h in s['halves'])
        pooled = pz >= 3.3 and s['z'] >= 2.0 and s['n'] >= 3000 and all(h > 0 for h in s['halves'])
        s['active'] = own or pooled; s['weak'] = pooled and not own; s['pooled_z'] = pz
    return stats


# ---------- lịch ----------
def draw_dates(game, start, days):
    out = []; d = start
    for _ in range(days):
        if d.weekday() in WD[game]: out.append(d)
        d += datetime.timedelta(days=1)
    return out
def bingo_slot(date, hhmm, offset_min=0):
    hh, mm = map(int, hhmm.split(':')); k = math.ceil(((hh - 6) * 60 + mm + offset_min) / 6) + 1; k = min(max(k, 1), BINGO_PER_DAY)
    first = BINGO_REF_FIRST + BINGO_PER_DAY * (date - BINGO_REF_DATE).days
    minutes = (k - 1) * 6; return first + k - 1, datetime.datetime.combine(date, datetime.time(6 + minutes // 60, minutes % 60), VN)


# ---------- quyết toán vé (giống trang) ----------
def prize_lotto(game, nums, res):
    main = res[:6]; m = len([x for x in nums if x in main])
    if game == 'power655':
        if m == 6: return 'Jackpot 1', None
        if m == 5 and res[6] in nums: return 'Jackpot 2', None
    elif m == 6: return 'Jackpot', None
    table = {'power655': {5: 40_000_000, 4: 500_000, 3: 50_000}, 'mega645': {5: 10_000_000, 4: 300_000, 3: 30_000}}[game]
    return (f'Trúng {m}/6', table[m]) if m in table else ('Không trúng', 0)
def prize_3d(num, s):
    r = split20(s); groups = {'DB': r[:2], 'G1': r[2:6], 'G2': r[6:12], 'G3': r[12:20]}
    for g, lab in (('DB', 'Giải Đặc biệt'), ('G1', 'Giải Nhất'), ('G2', 'Giải Nhì'), ('G3', 'Giải Ba')):
        if num in groups[g]: return lab, PRIZES_3D[g]
    return 'Không trúng', 0
def prize_pro(a, b, s):
    r = split20(s); DB, G1, G2, G3 = r[:2], r[2:6], r[6:12], r[12:20]
    if a == DB[0] and b == DB[1]: return 'Giải Đặc biệt', PRIZES_PRO['DB']
    if a == DB[1] and b == DB[0]: return 'Giải Phụ Đặc biệt', PRIZES_PRO['PDB']
    for grp, key, lab in ((G1, 'G1', 'Giải Nhất'), (G2, 'G2', 'Giải Nhì'), (G3, 'G3', 'Giải Ba')):
        if a in grp and b in grp and (a != b or grp.count(a) >= 2): return lab, PRIZES_PRO[key]
    allr = DB + G1 + G2 + G3
    if a in allr and b in allr and (a != b or allr.count(a) >= 2): return 'Giải Tư', PRIZES_PRO['G4']
    if a in DB or b in DB: return 'Giải Năm', PRIZES_PRO['G5']
    if a in G1 + G2 + G3 or b in G1 + G2 + G3: return 'Giải Sáu', PRIZES_PRO['G6']
    return 'Không trúng', 0
def prize_535(pick, res):
    main = res[:5]; m = len([x for x in pick['nums'] if x in main]); sp = pick['special'] == res[5]
    if m == 5 and sp: return 'Độc đắc', None
    if m == 5: return 'Giải Nhất', PRIZES_535['5']
    if m == 4 and sp: return 'Giải Nhì', PRIZES_535['4s']
    if m == 4: return 'Giải Ba', PRIZES_535['4']
    if m == 3 and sp: return 'Giải Tư', PRIZES_535['3s']
    if m == 3: return 'Giải Năm', PRIZES_535['3']
    if sp: return 'Khuyến khích', PRIZES_535['kk']
    return 'Không trúng', 0
def prize_plus(a, b, s):
    r = split20(s); DB, G1, G2, G3 = r[:2], r[2:6], r[6:12], r[12:20]
    def both(grp): return a in grp and b in grp and (a != b or grp.count(a) >= 2)
    if both(DB): return 'Giải Đặc biệt', PRIZES_PLUS['DB']
    if both(G1): return 'Giải Nhất', PRIZES_PLUS['G1']
    if both(G2): return 'Giải Nhì', PRIZES_PLUS['G2']
    if both(G3): return 'Giải Ba', PRIZES_PLUS['G3']
    if both(DB + G1 + G2 + G3): return 'Giải Tư', PRIZES_PLUS['G4']
    amt = 0
    for x in (a, b):
        if x in DB: amt += PRIZES_PLUS['G5']
        elif x in G1 + G2 + G3: amt += PRIZES_PLUS['G6']
    return ('Giải Năm/Sáu' if amt else 'Không trúng'), amt
def prize_bingo(bet, res, stake):
    c = res.count(bet['num']); mult = [0, 1.2, 2.0, 3.0][c]; return (f'Trúng x{mult}' if mult else 'Không trúng'), round(mult * stake)
def after_tax(a): return a if a is None or a <= 10_000_000 else round(a - 0.1 * (a - 10_000_000))
def fmt(v): return f"{v:,.0f} đ".replace(',', '.')


def slot_close(game, date, ti):
    h, m = TIMES[game][ti]; draw_at = datetime.datetime.combine(date, datetime.time(h, m), VN); return draw_at, draw_at - datetime.timedelta(minutes=CUTOFF[game])
def eligible_slots(game, y, m, buy_min):
    import calendar
    days = calendar.monthrange(y, m)[1]; out = []
    for d in range(1, days + 1):
        date = datetime.date(y, m, d)
        if game == 'bingo18':
            bid, bat = bingo_slot(date, f"{buy_min // 60:02d}:{buy_min % 60:02d}", offset_min=3); out.append({'game': game, 'date': date, 'ti': 0, 'draw_at': bat, 'close_at': bat - datetime.timedelta(minutes=1), 'id': bid, 'key': str(bid)}); continue
        if date.weekday() not in WD[game]: continue
        for ti in range(len(TIMES[game])):
            draw_at, close_at = slot_close(game, date, ti)
            if close_at.hour * 60 + close_at.minute >= buy_min + 2: out.append({'game': game, 'date': date, 'ti': ti, 'draw_at': draw_at, 'close_at': close_at, 'key': date.isoformat() + (f"T{TIMES[game][ti][0]:02d}" if len(TIMES[game]) > 1 else '')})
    return out
def pick_even(lst, n):
    if n >= len(lst): return list(lst)
    return [lst[int((i + 0.5) * len(lst) / n)] for i in range(n)]
def month_plan(y, m, settings):
    budget = int(settings.get('budget', 1_000_000)); buy = settings.get('buyTime', '17:30'); hh, mm = map(int, buy.split(':')); buy_min = hh * 60 + mm
    plan_cfg = dict(DEFAULT_PLAN); plan_cfg.update(settings.get('plan') or {})
    remaining = budget // 10000; plan = {}
    for g in PRIORITY:
        ps = plan_cfg.get(g) or {}
        if not ps.get('on'): continue
        E = eligible_slots(g, y, m, buy_min); target = E and (int(ps['target']) if ps.get('target') is not None else len(E))
        n = max(0, min(target or 0, len(E), remaining)); remaining -= n; plan[g] = pick_even(E, n)
    return plan
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--known', nargs='+', required=True, help='mốc kỳ đã có, vd power655=1420'); ap.add_argument('--out', default='./run')
    ap.add_argument('--salt', default='VF-2026'); ap.add_argument('--bingo-time', default='18:30'); ap.add_argument('--no-avoid-popular', action='store_true'); ap.add_argument('--tickets', help='JSON: danh sách tài liệu collection tickets'); ap.add_argument('--settings', help='JSON: tài liệu settings/main (ghi đè --salt, --bingo-time)')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    salt, bingo_time, avoid = a.salt, a.bingo_time, not a.no_avoid_popular; settings = {'budget': 1_000_000, 'buyTime': bingo_time, 'email': 'anh.trinh@phoenix-dx.com'}
    if a.settings and os.path.exists(a.settings):
        s = json.load(open(a.settings)); settings.update(s); salt = s.get('salt', salt); bingo_time = s.get('buyTime', s.get('bingoTime', bingo_time)); avoid = bool(s.get('avoidPopular', avoid))
    known = {k: int(v) for k, v in (x.split('=') for x in a.known)}
    now = datetime.datetime.now(VN); stamp = now.strftime('%Y%m%dT%H%M'); summary = {'runAt': now.isoformat(), 'games': {}}
    mirrors = {g: load_mirrors(g) for g in FILES}; mirrors['max3dplus'] = mirrors['max3d']
    latest = {}  # kết quả khả dụng (mọi kỳ) để quyết toán: {game: {id: (date,res,status)}}
    for game in FILES:
        votes = collections.defaultdict(dict)
        for src, d in mirrors[game].items():
            for i, (date, res) in d.items():
                k = (json.dumps(res), date); v = votes[i].setdefault(k, {'date': date, 'res': res, 'srcs': []}); v['srcs'].append(src)
        rows_new = []; avail = {}
        for i in sorted(votes):
            vs = list(votes[i].values()); best = max(vs, key=lambda v: len(v['srcs']))
            status = 'conflict' if len(vs) > 1 else ('verified' if len(best['srcs']) >= 2 else 'single')
            avail[i] = (best['date'], best['res'], status)
            if i > known.get(game, 0):
                note = 'Nguồn mâu thuẫn: ' + ' | '.join(f"{v['srcs']}: {v['res']} {v['date']}" for v in vs) if status == 'conflict' else None
                rows_new.append([i, best['date'], best['res'], status, best['srcs']] + ([note] if note else []))
        latest[game] = avail
        st = collections.Counter(r[3] for r in rows_new); summary['games'][game] = {'new': len(rows_new), 'status': dict(st), 'sources': sorted(mirrors[game].keys())}
        for c in range(0, len(rows_new), 1000):
            chunk = rows_new[c:c + 1000]
            json.dump({'game': game, 'src': 'claude-update', 'writtenAt': now.isoformat(), 'rows': chunk, 'note': f'Cập nhật {stamp}: kỳ #{chunk[0][0]} đến #{chunk[-1][0]}'}, open(os.path.join(a.out, f'updates_{game}_{stamp}_{c // 1000}.json'), 'w'), ensure_ascii=False)
    latest['max3dplus'] = latest['max3d']
    json.dump({'lastRunAt': int(now.timestamp() * 1000), 'note': 'Tác vụ fortune_daily ' + stamp + ': ' + ', '.join(f"{NAMES[g]} +{summary['games'][g]['new']}" for g in FILES), 'pipeline': 'fortune_daily'}, open(os.path.join(a.out, 'meta_sync.json'), 'w'), ensure_ascii=False)

    # --- kế hoạch mua hôm nay (cùng thuật toán với trang) ---
    signal = units_signal({g: [(i, d, r) for i, (d, r, s) in latest[g].items() if s != 'conflict'] for g in ('max3d', 'max3dpro')})
    today = now.date(); picks = []; plan = month_plan(today.year, today.month, settings)
    nxt = today + datetime.timedelta(days=1); plan_next = month_plan(nxt.year, nxt.month, settings) if nxt.month != today.month else plan
    def slots_for(date): return [s for g in PRIORITY for s in (plan if date.month == today.month else plan_next).get(g, []) if s['date'] == date]
    target_date = today if any(s['close_at'] > now for s in slots_for(today)) else nxt
    for s in sorted(slots_for(target_date), key=lambda s: s['close_at']):
        if s['close_at'] <= now: continue
        game = s['game']; key = s['key']
        if game in ('power655', 'mega645'):
            nums = lotto_pick(salt, game, key, 55 if game == 'power655' else 45, avoid); text = ' '.join(f'{x:02d}' for x in nums); method = 'ngẫu nhiên có mã kiểm tra' + (', tránh bộ số phổ biến' if avoid else '')
        elif game == 'lotto535':
            nums, sp = lotto535_pick(salt, key); text = ' '.join(f'{x:02d}' for x in nums) + f' và ĐB {sp:02d}'; method = 'ngẫu nhiên có mã kiểm tra'
        elif game in ('max3d', 'max3dplus', 'max3dpro'):
            sg = signal['max3d' if game == 'max3dplus' else game]; hot = sg['hot'] if sg['active'] else None; p = pick_3d(salt, game, key, hot, game != 'max3d')
            text = p if game == 'max3d' else f'{p[0]} và {p[1]}'; method = (f'đuôi {hot} theo tín hiệu chữ số hàng đơn vị' + (' (yếu)' if sg['weak'] else '')) if hot is not None else 'ngẫu nhiên có mã kiểm tra'
        else:
            text = f"cược “1 số”: số {bingo_num(salt, key)} (kỳ #{s['id']} ước tính)"; method = 'loại cược hoàn trả cao nhất, số từ mã băm'
        picks.append({'game': game, 'name': NAMES[game], 'key': key, 'drawAt': s['draw_at'].isoformat(), 'closeAt': s['close_at'].isoformat(), 'pick': text, 'method': method})
    summary['plan_month'] = {g: len(v) for g, v in plan.items()}; summary['plan_cost'] = sum(len(v) for v in plan.values()) * 10000
    summary['picks'] = picks; summary['signal'] = signal

    # --- quyết toán vé đã xác nhận mua ---
    settled = []; total_cost = total_got = 0; pending = 0
    if a.tickets and os.path.exists(a.tickets):
        tickets = json.load(open(a.tickets)); tickets = tickets if isinstance(tickets, list) else list(tickets.values())
        for t in tickets:
            if not t.get('bought', True): continue
            total_cost += t.get('stake', 10000); g = t['game']; res = None
            if g == 'bingo18': res = latest[g].get(int(t['drawId'])) if t.get('drawId') else None
            else:
                for i, (date, r, s) in latest[DATA_GAME.get(g, g)].items():
                    if date == t.get('drawDate') and (g != 'lotto535' or (i % 2 == 1) == (int(t.get('ti', 0)) == 0)): res = (date, r, s); break
            if not res or res[2] == 'conflict': pending += 1; continue
            p = t['pick']
            if g in ('power655', 'mega645'): lab, amt = prize_lotto(g, p['nums'], res[1])
            elif g == 'max3d': lab, amt = prize_3d(p['num'], res[1])
            elif g == 'max3dpro': lab, amt = prize_pro(p['a'], p['b'], res[1])
            elif g == 'max3dplus': lab, amt = prize_plus(p['a'], p['b'], res[1])
            elif g == 'lotto535': lab, amt = prize_535(p, res[1])
            else: lab, amt = prize_bingo(p['bet'], res[1], t.get('stake', 10000))
            got = t['actual'] if t.get('actual') is not None else (after_tax(amt) if amt is not None else 0); total_got += got
            settled.append({'game': NAMES[g], 'draw': t.get('drawDate') or t.get('drawId'), 'pick': t.get('pick'), 'result': lab, 'got': got, 'status': res[2]})
    summary['settled'] = settled; summary['pl'] = {'cost': total_cost, 'got': total_got, 'net': total_got - total_cost, 'pending': pending}

    # --- email ---
    lines = [f"Vietlott Fortune – {now.strftime('%d/%m/%Y %H:%M')} (giờ Việt Nam)", '', f"Kế hoạch mua ngày {target_date.strftime('%d/%m')} (mua một lần lúc {bingo_time}, mỗi vé 10.000 đ; tháng này {sum(len(v) for v in plan.values())} vé = {fmt(summary['plan_cost'])}):"]
    for p in picks:
        close = datetime.datetime.fromisoformat(p['closeAt']).strftime('%d/%m %H:%M'); lines.append(f"- {p['name']}: {p['pick']}  (khóa bán {close}; {p['method']})")
    lines += ['', 'Bấm “Đã mua vé này” trong Vietlott Fortune trước giờ khóa; không bấm thì kỳ đó ghi là không chơi. Các trò 18:00 khóa bán 17:45; Lotto 5/35 21:00 khóa 20:30.', '']
    if settled:
        lines.append('Vé đã có kết quả:')
        for s in settled: lines.append(f"- {s['game']} {s['draw']}: {s['result']}, thực nhận {fmt(s['got'])} ({'khớp 2 nguồn' if s['status']=='verified' else 'mới 1 nguồn, tạm tính'})")
        lines.append(f"Lũy kế: chi {fmt(total_cost)}, nhận {fmt(total_got)}, lãi/lỗ {fmt(total_got - total_cost)}; {pending} vé chưa có kết quả xác minh.")
    lines += ['', 'Đồng bộ: ' + ', '.join(f"{NAMES[g]} +{summary['games'][g]['new']} kỳ mới" for g in FILES), 'Nhắc lại: không có cơ sở để kỳ vọng có lãi; mọi vé đều lỗ kỳ vọng.']
    open(os.path.join(a.out, 'email.txt'), 'w').write('\n'.join(lines)); json.dump(summary, open(os.path.join(a.out, 'summary.json'), 'w'), ensure_ascii=False, indent=1)
    print('\n'.join(lines)); print('\nFiles:', sorted(os.listdir(a.out)))


if __name__ == '__main__':
    main()
