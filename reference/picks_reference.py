"""Deterministic pick derivation — MUST be ported bit-for-bit (page, crawler, email all agree).

seed  = first 4 bytes (big-endian) of SHA-256(f"{salt}|{game}|{key}|{nonce}")
rng   = mulberry32(seed)   (32-bit, identical to the JS reference)
key   = draw key: 'YYYY-MM-DD' for one-draw-a-day games, 'YYYY-MM-DDT21' / 'YYYY-MM-DDT13' for Lotto 5/35,
        the draw id as a string for Bingo18 (e.g. '195219').
"""
import hashlib

def mulberry32(a):
    a &= 0xFFFFFFFF
    def rnd():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF; t = a
        t = ((t ^ (t >> 15)) * (1 | t)) & 0xFFFFFFFF
        t = (t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) ^ t; t &= 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return rnd

def seed_of(salt, game, key, nonce=0):
    return int.from_bytes(hashlib.sha256(f"{salt}|{game}|{key}|{nonce}".encode()).digest()[:4], 'big')

def sample_k(N, k, rnd):
    """Partial Fisher–Yates on [1..N], first k, sorted — same loop as JS sampleK."""
    pool = list(range(1, N + 1))
    for i in range(k):
        j = i + int(rnd() * (N - i)); pool[i], pool[j] = pool[j], pool[i]
    return sorted(pool[:k])

def is_popular(nums):
    """Power/Mega only: all <= 31, or >=4 consecutive, or an arithmetic progression."""
    if all(x <= 31 for x in nums): return True
    run = 1
    for i in range(1, len(nums)):
        run = run + 1 if nums[i] == nums[i - 1] + 1 else 1
        if run >= 4: return True
    step = nums[1] - nums[0]
    return all(i == 0 or nums[i] - nums[i - 1] == step for i in range(len(nums)))

def lotto_pick(salt, game, key, N, avoid_popular=True):
    """Power 6/55 (N=55) and Mega 6/45 (N=45): 6 numbers; nonce increments until not 'popular'."""
    for nonce in range(100):
        nums = sample_k(N, 6, mulberry32(seed_of(salt, game, key, nonce)))
        if not avoid_popular or not is_popular(nums): return nums

def lotto535_pick(salt, key):
    """Lotto 5/35: 5 numbers from 1..35 then special 1..12, from ONE rng stream (no popular filter)."""
    rnd = mulberry32(seed_of(salt, 'lotto535', key, 0)); nums = sample_k(35, 5, rnd); return nums, 1 + int(rnd() * 12)

def pick_3d(salt, game, key, hot_units=None, pair=False):
    """Max 3D (pair=False): one 3-digit number. Max 3D+ / Max 3D Pro (pair=True): two distinct numbers.
    hot_units: when the units-digit signal is active, the last digit is forced to it (2 rng draws per number);
    otherwise 3 rng draws per number."""
    rnd = mulberry32(seed_of(salt, game, key, 0))
    def mk():
        s = ''.join(str(int(rnd() * 10)) for _ in range(2))
        return s + (str(hot_units) if hot_units is not None else str(int(rnd() * 10)))
    a = mk()
    if not pair: return a
    b = mk()
    while b == a: b = mk()
    return a, b

def bingo_num(salt, key):
    """Bingo18 bet '1 số': the number 1..6."""
    return 1 + int(mulberry32(seed_of(salt, 'bingo18', key, 0))() * 6)

if __name__ == '__main__':
    import json
    v = {
        'seed(VF-2026|power655|2026-11-07|0)': seed_of('VF-2026', 'power655', '2026-11-07', 0),
        'power655 2026-11-07': lotto_pick('VF-2026', 'power655', '2026-11-07', 55),
        'mega645 2026-11-08': lotto_pick('VF-2026', 'mega645', '2026-11-08', 45),
        'lotto535 2026-11-09T21': lotto535_pick('VF-2026', '2026-11-09T21'),
        'max3d 2026-11-09 (no signal)': pick_3d('VF-2026', 'max3d', '2026-11-09'),
        'max3d 2026-11-09 (hot units 6)': pick_3d('VF-2026', 'max3d', '2026-11-09', 6),
        'max3dpro 2026-11-10 (hot units 6)': pick_3d('VF-2026', 'max3dpro', '2026-11-10', 6, True),
        'max3dplus 2026-11-09 (hot units 6)': pick_3d('VF-2026', 'max3dplus', '2026-11-09', 6, True),
        'bingo18 195219': bingo_num('VF-2026', '195219'),
    }
    print(json.dumps(v, ensure_ascii=False, indent=1))
