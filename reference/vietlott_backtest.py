#!/usr/bin/env python3
"""
Kiểm định "chọn số" cho các trò chơi Vietlott bằng dữ liệu lịch sử, theo đúng thứ tự thời gian
(walk-forward: tại kỳ t chỉ dùng dữ liệu của các kỳ < t).

Đầu vào : clean/power655.json, clean/power645.json, clean/max3d.json, clean/max3dpro.json, clean/bingo18.json
Đầu ra  : results/summary.json  + bảng in ra màn hình

Chạy: python3 vietlott_backtest.py
"""
import json, math, os, random, sys, collections
import numpy as np
from scipy import stats
from scipy.stats import hypergeom
from sklearn.linear_model import LogisticRegression

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "..", "clean")
OUT = os.path.join(ROOT, "..", "results")
os.makedirs(OUT, exist_ok=True)
SUMMARY = {}
rng = np.random.default_rng(20261107)


def load(name):
    with open(os.path.join(DATA, name)) as f:
        return json.load(f)


# =============================================================================
# 1. LOTTO 6/N (Mega 6/45, Power 6/55)
# =============================================================================
def lotto_analysis(label, draws, N, start=100):
    """draws: list of dicts with 'result' (6 main numbers [+bonus]). Only the 6 main numbers are used."""
    mains = [sorted(d["result"][:6]) for d in draws]
    T = len(mains)
    res = {"n_draws": T, "first": draws[0]["id"] + " " + draws[0]["date"], "last": draws[-1]["id"] + " " + draws[-1]["date"]}

    # ---- 1a. Kiểm định đồng đều (uniformity) -------------------------------------------------
    counts = np.zeros(N + 1, dtype=int)
    for m in mains:
        for x in m:
            counts[x] += 1
    c = counts[1:]
    exp = T * 6 / N
    chi2, p = stats.chisquare(c, f_exp=np.full(N, exp))
    res["uniformity"] = {"expected_per_number": round(exp, 1), "min_count": int(c.min()), "max_count": int(c.max()),
                         "sd_observed": round(float(c.std(ddof=0)), 2),
                         "sd_theory": round(math.sqrt(T * 6 / N * (1 - 6 / N) * (N - 6) / (N - 1)), 2),
                         "chi2": round(float(chi2), 1), "df": N - 1, "p_value": round(float(p), 3),
                         "hottest": [int(i + 1) for i in np.argsort(-c)[:6]], "coldest": [int(i + 1) for i in np.argsort(c)[:6]]}
    # ---- 1b. "Số nóng" có giữ nóng không? Tương quan tần suất nửa đầu / nửa sau ---------------
    half = T // 2
    c1 = np.zeros(N); c2 = np.zeros(N)
    for m in mains[:half]:
        for x in m: c1[x - 1] += 1
    for m in mains[half:]:
        for x in m: c2[x - 1] += 1
    rho, prho = stats.spearmanr(c1, c2)
    res["split_half_spearman"] = {"rho": round(float(rho), 3), "p_value": round(float(prho), 3)}

    # ---- 1c. Tần suất quá khứ có dự báo kỳ kế tiếp? (walk-forward, toàn bộ lịch sử) ----------
    hits_top = hits_bot = n_tests = 0
    xs, ys = [], []
    run = np.zeros(N)
    for t, m in enumerate(mains):
        if t >= start:
            order = np.argsort(-run)  # 0-based index, descending frequency
            top = set(int(i + 1) for i in order[:6]); bot = set(int(i + 1) for i in order[-6:])
            hits_top += len(top & set(m)); hits_bot += len(bot & set(m)); n_tests += 1
            z = (run - run.mean()) / (run.std() + 1e-9)
            for num in range(1, N + 1):
                xs.append(z[num - 1]); ys.append(1 if num in m else 0)
        for x in m: run[x - 1] += 1
    base = 6 / N
    bt_top = stats.binomtest(hits_top, n_tests * 6, base)
    bt_bot = stats.binomtest(hits_bot, n_tests * 6, base)
    lr = LogisticRegression().fit(np.array(xs).reshape(-1, 1), np.array(ys))
    res["freq_predicts_next"] = {
        "draws_tested": n_tests, "baseline_hit_rate": round(base, 4),
        "top6_by_frequency_hit_rate": round(hits_top / (n_tests * 6), 4), "top6_p_value": round(bt_top.pvalue, 3),
        "bottom6_by_frequency_hit_rate": round(hits_bot / (n_tests * 6), 4), "bottom6_p_value": round(bt_bot.pvalue, 3),
        "logit_coef_on_standardized_freq": round(float(lr.coef_[0][0]), 4)}

    # ---- 1d. Walk-forward backtest các chiến lược chọn 6 số ---------------------------------
    def hot(hist, w=None):
        cnt = np.zeros(N)
        for m in (hist if w is None else hist[-w:]):
            for x in m: cnt[x - 1] += 1
        cnt += rng.random(N) * 1e-6  # tie-break ngẫu nhiên
        return set(int(i + 1) for i in np.argsort(-cnt)[:6])

    def cold(hist, w=None):
        cnt = np.zeros(N)
        for m in (hist if w is None else hist[-w:]):
            for x in m: cnt[x - 1] += 1
        cnt += rng.random(N) * 1e-6
        return set(int(i + 1) for i in np.argsort(cnt)[:6])

    def overdue(hist):
        last = np.full(N, -1)
        for i, m in enumerate(hist):
            for x in m: last[x - 1] = i
        gap = len(hist) - last + rng.random(N) * 1e-6
        return set(int(i + 1) for i in np.argsort(-gap)[:6])

    def repeat_last(hist):
        return set(hist[-1])

    pair = np.zeros((N + 1, N + 1))

    def pair_affinity(hist):  # số hay "đi cùng" các số của kỳ trước
        score = np.zeros(N)
        for x in hist[-1]:
            score += pair[x, 1:]
        score += rng.random(N) * 1e-6
        return set(int(i + 1) for i in np.argsort(-score)[:6])

    def rnd(hist):
        return set(int(x) for x in rng.choice(np.arange(1, N + 1), 6, replace=False))

    def birthday(hist):  # chỉ chọn 1..31 (mô phỏng người chơi ngày sinh)
        return set(int(x) for x in rng.choice(np.arange(1, 32), 6, replace=False))

    # Mô hình ML: hồi quy logistic dự đoán xác suất mỗi số xuất hiện, đặc trưng tính từ quá khứ
    def features(hist):
        H = len(hist)
        f = np.zeros((N, 6))
        cnt_all = np.zeros(N); cnt10 = np.zeros(N); cnt30 = np.zeros(N); cnt100 = np.zeros(N); last = np.full(N, -1)
        for i, m in enumerate(hist):
            for x in m:
                cnt_all[x - 1] += 1
                if i >= H - 10: cnt10[x - 1] += 1
                if i >= H - 30: cnt30[x - 1] += 1
                if i >= H - 100: cnt100[x - 1] += 1
                last[x - 1] = i
        f[:, 0] = cnt_all / H; f[:, 1] = cnt10 / 10; f[:, 2] = cnt30 / 30; f[:, 3] = cnt100 / 100
        f[:, 4] = (H - last) / 10.0; f[:, 5] = [1 if (n + 1) in hist[-1] else 0 for n in range(N)]
        return f

    ml_state = {"model": None, "feats": {}, "next_fit": start}

    def feat_cached(hist, t):  # đặc trưng tại kỳ t chỉ phụ thuộc hist[:t] -> tính một lần
        if t not in ml_state["feats"]:
            ml_state["feats"][t] = features(hist[:t])
        return ml_state["feats"][t]

    def ml(hist):
        H = len(hist)
        if ml_state["model"] is None or H >= ml_state["next_fit"]:
            # Tập huấn luyện: các kỳ 30..H-1; nhãn = số có xuất hiện ở kỳ đó không; đặc trưng chỉ từ trước kỳ đó
            X = np.vstack([feat_cached(hist, t) for t in range(30, H)])
            y = np.array([1 if (n + 1) in hist[t] else 0 for t in range(30, H) for n in range(N)])
            ml_state["model"] = LogisticRegression(max_iter=500).fit(X, y)
            ml_state["next_fit"] = H + 50  # huấn luyện lại mỗi 50 kỳ
        p = ml_state["model"].predict_proba(feat_cached(hist, H))[:, 1] + rng.random(N) * 1e-9
        return set(int(i + 1) for i in np.argsort(-p)[:6])

    strategies = collections.OrderedDict([
        ("ngau_nhien", rnd), ("ngay_sinh_1-31", birthday),
        ("nong_toan_bo", lambda h: hot(h)), ("nong_30_ky", lambda h: hot(h, 30)), ("nong_100_ky", lambda h: hot(h, 100)),
        ("lanh_toan_bo", lambda h: cold(h)), ("lanh_100_ky", lambda h: cold(h, 100)),
        ("lau_chua_ra_gan", overdue), ("lap_lai_ky_truoc", repeat_last), ("cap_so_di_cung", pair_affinity),
        ("ML_logistic", ml)])
    prizes = {"Mega 6/45": {5: 10_000_000, 4: 300_000, 3: 30_000}, "Power 6/55": {5: 40_000_000, 4: 500_000, 3: 50_000}}[label]
    jackpot_note = {"Mega 6/45": "6/6 = Jackpot (không gặp)", "Power 6/55": "6/6 = Jackpot 1 (không gặp)"}[label]
    tally = {k: {"matches": 0, "draws": 0, "win3plus": 0, "prize": 0, "hist": collections.Counter()} for k in strategies}
    for t in range(start, T):
        hist = mains[:t]; actual = set(mains[t])
        for name, strat in strategies.items():
            pick = strat(hist)
            k = len(pick & actual)
            tl = tally[name]; tl["matches"] += k; tl["draws"] += 1; tl["hist"][k] += 1
            if k >= 3: tl["win3plus"] += 1
            tl["prize"] += prizes.get(k, 0) if k < 6 else 0
        for a in mains[t]:
            for b in mains[t]:
                if a != b: pair[a, b] += 1
    n = T - start
    mean_th = 36 / N
    var_th = 6 * (6 / N) * (1 - 6 / N) * (N - 6) / (N - 1)
    se = math.sqrt(var_th / n)
    p3 = sum(hypergeom.pmf(k, N, 6, 6) for k in range(3, 7))
    table = []
    for name, tl in tally.items():
        mean = tl["matches"] / tl["draws"]
        z = (mean - mean_th) / se
        table.append({"strategy": name, "mean_matches": round(mean, 4), "z_vs_random": round(z, 2),
                      "p_two_sided": round(2 * (1 - stats.norm.cdf(abs(z))), 3),
                      "win_rate_3plus": round(tl["win3plus"] / tl["draws"], 4),
                      "prize_per_10k_ticket": round(tl["prize"] / tl["draws"], 0),
                      "dist": {str(k): v for k, v in sorted(tl["hist"].items())}})
    # Phân phối của 'trung bình số trúng' nếu chọn hoàn toàn ngẫu nhiên (mô phỏng 2000 người chơi)
    sims = []
    for _ in range(2000):
        tot = 0
        for t in range(start, T):
            pick = rng.choice(np.arange(1, N + 1), 6, replace=False)
            tot += len(set(pick.tolist()) & set(mains[t]))
        sims.append(tot / n)
    sims = np.array(sims)
    res["backtest"] = {"draws_tested": n, "expected_mean_matches_random": round(mean_th, 4),
                       "se_of_mean": round(se, 4), "expected_win_rate_3plus": round(p3, 4),
                       "expected_prize_per_10k_ticket_fixed_prizes_only": round(sum(prizes[k] * hypergeom.pmf(k, N, 6, 6) for k in prizes), 0),
                       "random_sim_2000_players": {"mean": round(float(sims.mean()), 4), "p2.5": round(float(np.percentile(sims, 2.5)), 4),
                                                   "p97.5": round(float(np.percentile(sims, 97.5)), 4), "max": round(float(sims.max()), 4)},
                       "jackpot_note": jackpot_note, "strategies": table}
    SUMMARY[label] = res
    return res


# =============================================================================
# 2. MAX 3D / MAX 3D PRO (bộ ba số 000-999)
# =============================================================================
def max3d_analysis(label, draws, start=100):
    T = len(draws)
    res = {"n_draws": T, "first": draws[0]["id"] + " " + draws[0]["date"], "last": draws[-1]["id"] + " " + draws[-1]["date"]}
    all20 = [d["result"]["DB"] + d["result"]["G1"] + d["result"]["G2"] + d["result"]["G3"] for d in draws]
    # 2a. đồng đều: 1000 bộ ba số, và từng chữ số theo vị trí
    cnt = collections.Counter(x for lst in all20 for x in lst)
    c = np.array([cnt.get(f"{i:03d}", 0) for i in range(1000)])
    chi2, p = stats.chisquare(c)
    digit_p = []
    for pos in range(3):
        dc = collections.Counter(x[pos] for lst in all20 for x in lst)
        dchi, dp = stats.chisquare([dc.get(str(d), 0) for d in range(10)])
        digit_p.append(round(float(dp), 3))
    res["uniformity"] = {"numbers_drawn": int(c.sum()), "expected_per_number": round(float(c.mean()), 2), "min": int(c.min()), "max": int(c.max()),
                         "chi2": round(float(chi2), 1), "df": 999, "p_value": round(float(p), 3),
                         "digit_position_p_values": digit_p,
                         "hottest": [f"{i:03d}" for i in np.argsort(-c)[:5]], "never_drawn": int((c == 0).sum())}
    half = T // 2
    c1 = collections.Counter(x for lst in all20[:half] for x in lst); c2 = collections.Counter(x for lst in all20[half:] for x in lst)
    rho, prho = stats.spearmanr([c1.get(f"{i:03d}", 0) for i in range(1000)], [c2.get(f"{i:03d}", 0) for i in range(1000)])
    res["split_half_spearman"] = {"rho": round(float(rho), 3), "p_value": round(float(prho), 3)}

    # 2b. walk-forward: chọn 1 bộ ba số (Max 3D cơ bản) hoặc 1 cặp (Max 3D Pro)
    prize_3d = {"DB": 1_000_000, "G1": 350_000, "G2": 210_000, "G3": 100_000}

    def payout_3d(x, r):  # Max 3D cơ bản, vé 10.000đ, chỉ lĩnh 1 giải cao nhất
        for k in ("DB", "G1", "G2", "G3"):
            if x in r[k]: return prize_3d[k]
        return 0

    def payout_3dpro(a, b, r):  # Max 3D Pro, vé 10.000đ, 1 giải cao nhất
        DB, G1, G2, G3 = r["DB"], r["G1"], r["G2"], r["G3"]
        if a == DB[0] and b == DB[1]: return 2_000_000_000
        if a == DB[1] and b == DB[0]: return 400_000_000
        for grp, val in ((G1, 30_000_000), (G2, 10_000_000), (G3, 4_000_000)):
            if a in grp and b in grp and (a != b or grp.count(a) >= 2): return val
        a20 = DB + G1 + G2 + G3
        if a in a20 and b in a20 and (a != b or a20.count(a) >= 2): return 1_000_000
        if a in DB or b in DB: return 100_000
        rest = G1 + G2 + G3
        if a in rest or b in rest: return 40_000
        return 0

    def hot(hist, w=None):
        cc = collections.Counter(x for lst in (hist if w is None else hist[-w:]) for x in lst)
        best = max(cc.items(), key=lambda kv: (kv[1], rng.random()))[0]
        second = max((kv for kv in cc.items() if kv[0] != best), key=lambda kv: (kv[1], rng.random()))[0]
        return best, second

    def cold(hist):
        cc = collections.Counter(x for lst in hist for x in lst)
        order = sorted((cc.get(f"{i:03d}", 0) + rng.random() * 1e-6, f"{i:03d}") for i in range(1000))
        return order[0][1], order[1][1]

    def overdue(hist):
        last = {}
        for i, lst in enumerate(hist):
            for x in lst: last[x] = i
        order = sorted(((last.get(f"{i:03d}", -1) + rng.random() * 1e-6), f"{i:03d}") for i in range(1000))
        return order[0][1], order[1][1]

    def repeat_db(hist):
        return hist[-1][0], hist[-1][1]

    def hot_digits(hist):
        picks = []
        for pos in range(3):
            dc = collections.Counter(x[pos] for lst in hist for x in lst)
            picks.append(max(dc.items(), key=lambda kv: (kv[1], rng.random()))[0])
        a = "".join(picks)
        b = "".join(str((int(ch) + 1) % 10) for ch in picks)
        return a, b

    def rnd(hist):
        return f"{rng.integers(1000):03d}", f"{rng.integers(1000):03d}"

    strategies = collections.OrderedDict([("ngau_nhien", rnd), ("nong_toan_bo", lambda h: hot(h)), ("nong_100_ky", lambda h: hot(h, 100)),
                                          ("lanh_toan_bo", cold), ("lau_chua_ra_gan", overdue), ("lap_lai_DB_ky_truoc", repeat_db),
                                          ("chu_so_nong_tung_vi_tri", hot_digits)])
    tally = {k: {"hit": 0, "pay": 0, "pay_pro": 0, "win_pro": 0, "n": 0} for k in strategies}
    for t in range(start, T):
        hist = all20[:t]; r = draws[t]["result"]
        for name, s in strategies.items():
            a, b = s(hist)
            tl = tally[name]; tl["n"] += 1
            if a in all20[t]: tl["hit"] += 1
            tl["pay"] += payout_3d(a, r)
            pp = payout_3dpro(a, b, r); tl["pay_pro"] += pp
            if pp > 0: tl["win_pro"] += 1
    n = T - start
    p_hit = 1 - (999 / 1000) ** 20
    se_hit = math.sqrt(p_hit * (1 - p_hit) / n)
    table = []
    for name, tl in tally.items():
        hr = tl["hit"] / tl["n"]
        table.append({"strategy": name, "hit_rate_any_of_20": round(hr, 4), "z_vs_random": round((hr - p_hit) / se_hit, 2),
                      "max3d_prize_per_10k_ticket": round(tl["pay"] / tl["n"], 0),
                      "max3dpro_prize_per_10k_ticket": round(tl["pay_pro"] / tl["n"], 0), "max3dpro_win_any_rate": round(tl["win_pro"] / tl["n"], 4)})
    exp_pay_3d = (2 * 1_000_000 + 4 * 350_000 + 6 * 210_000 + 8 * 100_000) / 1000
    # Kỳ vọng Max 3D Pro (giả định 20 bộ số đôi một khác nhau): xác suất mỗi hạng giải theo cặp có thứ tự (a,b) trong 10^6 cặp
    pDB = 1e-6; pPDB = 1e-6; pG1 = 12e-6; pG2 = 30e-6; pG3 = 56e-6; pG4 = 280e-6
    pNam = (2 * 2 * 1000 - 4 - 2 * 2 * 19) / 1e6  # ít nhất 1 trong a,b thuộc DB, nhưng không thuộc giải cao hơn (xấp xỉ)
    pSau = (2 * 18 * 1000 - 18 * 18 - 2 * 18 * 2) / 1e6  # xấp xỉ
    exp_pay_pro = pDB * 2e9 + pPDB * 4e8 + pG1 * 3e7 + pG2 * 1e7 + pG3 * 4e6 + pG4 * 1e6 + pNam * 1e5 + pSau * 4e4
    res["backtest"] = {"draws_tested": n, "expected_hit_rate_random": round(p_hit, 4), "se_hit_rate": round(se_hit, 4),
                       "expected_max3d_prize_per_10k": round(exp_pay_3d, 0), "expected_max3d_RTP": round(exp_pay_3d / 10000, 3),
                       "expected_max3dpro_prize_per_10k_approx": round(exp_pay_pro, 0), "expected_max3dpro_RTP_approx": round(exp_pay_pro / 10000, 3),
                       "strategies": table}
    SUMMARY[label] = res
    return res


# =============================================================================
# 3. BINGO18 (3 số 1-6, có thể trùng)
# =============================================================================
def bingo_analysis(draws):
    T = len(draws)
    ids = [int(d["id"]) for d in draws]
    res = {"n_draws": T, "first": draws[0]["id"] + " " + draws[0]["date"], "last": draws[-1]["id"] + " " + draws[-1]["date"],
           "missing_ids_in_range": int(ids[-1] - ids[0] + 1 - T)}
    R = np.array([d["result"] for d in draws])
    # 3a. đồng đều từng vị trí, tổng, và 216 tổ hợp
    pos_p = []
    for pos in range(3):
        cc = np.bincount(R[:, pos], minlength=7)[1:]
        pos_p.append(round(float(stats.chisquare(cc).pvalue), 3))
    sums = R.sum(axis=1)
    sum_counts = np.bincount(sums, minlength=19)[3:]
    sum_th = np.array([1, 3, 6, 10, 15, 21, 25, 27, 27, 25, 21, 15, 10, 6, 3, 1]) / 216
    chi_s, p_s = stats.chisquare(sum_counts, f_exp=sum_th * T)
    trip = collections.Counter(tuple(r) for r in R.tolist())
    tc = np.array([trip.get((a, b, c), 0) for a in range(1, 7) for b in range(1, 7) for c in range(1, 7)])
    chi_t, p_t = stats.chisquare(tc)
    res["uniformity"] = {"position_p_values": pos_p, "sum_chi2_p": round(float(p_s), 3), "triple216_chi2_p": round(float(p_t), 3),
                         "triple_expected": round(T / 216, 1), "triple_min": int(tc.min()), "triple_max": int(tc.max()),
                         "share_big": round(float((sums >= 12).mean()), 4), "share_tie": round(float(((sums >= 10) & (sums <= 11)).mean()), 4),
                         "share_small": round(float((sums <= 9).mean()), 4), "share_triple": round(float(sum(1 for r in R.tolist() if r[0] == r[1] == r[2]) / T), 4),
                         "theory_big_small": 81 / 216, "theory_tie": 54 / 216, "theory_triple": 6 / 216}
    # 3b. độc lập giữa kỳ liên tiếp (chỉ các cặp ID liền kề)
    prev_big = []; next_big = []; prev_sum = []; next_sum = []
    for i in range(1, T):
        if ids[i] == ids[i - 1] + 1:
            prev_sum.append(sums[i - 1]); next_sum.append(sums[i])
    prev_sum = np.array(prev_sum); next_sum = np.array(next_sum)
    r_ac, p_ac = stats.pearsonr(prev_sum, next_sum)
    big_after_big = float((next_sum[prev_sum >= 12] >= 12).mean()); big_after_small = float((next_sum[prev_sum <= 9] >= 12).mean())
    res["independence"] = {"consecutive_pairs": int(len(prev_sum)), "lag1_corr_of_sum": round(float(r_ac), 4), "p_value": round(float(p_ac), 3),
                           "P(big | prev big)": round(big_after_big, 4), "P(big | prev small)": round(big_after_small, 4)}
    # 3c. RTP theo bảng thưởng (vé 10.000đ) - lý thuyết và thực nghiệm
    pay_sum = {3: 1_200_000, 18: 1_200_000, 4: 400_000, 17: 400_000, 5: 200_000, 16: 200_000, 6: 120_000, 15: 120_000,
               7: 80_000, 14: 80_000, 8: 55_000, 13: 55_000, 9: 47_000, 12: 47_000, 10: 44_000, 11: 44_000}
    rtp = {}
    for s_, pay in pay_sum.items():
        rtp[f"tong_{s_}"] = {"theory": round(sum_th[s_ - 3] * pay / 10000, 4), "empirical": round(float((sums == s_).mean()) * pay / 10000, 4)}
    rtp["nho_3-9"] = {"theory": round(81 / 216 * 1.5, 4), "empirical": round(float((sums <= 9).mean()) * 1.5, 4)}
    rtp["lon_12-18"] = {"theory": round(81 / 216 * 1.5, 4), "empirical": round(float((sums >= 12).mean()) * 1.5, 4)}
    rtp["hoa_10-11"] = {"theory": round(54 / 216 * 2.0, 4), "empirical": round(float(((sums >= 10) & (sums <= 11)).mean()) * 2.0, 4)}
    # 1 số (ví dụ số 1): 12k/20k/30k theo số lần xuất hiện
    one = {}
    for num in range(1, 7):
        k = (R == num).sum(axis=1)
        emp = (float((k == 1).mean()) * 12000 + float((k == 2).mean()) * 20000 + float((k == 3).mean()) * 30000) / 10000
        one[num] = round(emp, 4)
    rtp["mot_so_(1..6)"] = {"theory": round((75 * 12000 + 15 * 20000 + 1 * 30000) / 216 / 10000, 4), "empirical": one}
    rtp["hai_so_trung_cu_the"] = {"theory": round(16 / 216 * 7.5, 4)}
    rtp["ba_so_trung_cu_the"] = {"theory": round(1 / 216 * 120, 4)}
    rtp["ba_so_trung_bat_ky"] = {"theory": round(6 / 216 * 20, 4), "empirical": round(float(sum(1 for r in R.tolist() if r[0] == r[1] == r[2]) / T) * 20, 4)}
    res["RTP_per_bet"] = rtp
    # 3d. walk-forward: các "chiến lược" chọn tổng để cược Cộng tổng, và chọn Lớn/Nhỏ
    start = 500
    strat_ret = {"tong_ngau_nhien": 0.0, "tong_nong_200_ky": 0.0, "tong_lanh_200_ky": 0.0, "tong_co_dinh_10": 0.0, "tong_co_dinh_3": 0.0,
                 "lon_nho_ngau_nhien": 0.0, "lon_nho_theo_ky_truoc": 0.0, "lon_nho_nguoc_ky_truoc": 0.0}
    n = 0
    for t in range(start, T):
        if ids[t] != ids[t - 1] + 1:  # chỉ dùng khi biết đúng kỳ liền trước
            continue
        n += 1
        s = sums[t]
        win = pay_sum[s] / 10000
        strat_ret["tong_ngau_nhien"] += win if int(rng.integers(3, 19)) == s else 0
        w = np.bincount(sums[t - 200:t], minlength=19)[3:]
        hot_s = int(np.argmax(w + rng.random(16) * 1e-6) + 3); cold_s = int(np.argmin(w + rng.random(16) * 1e-6) + 3)
        strat_ret["tong_nong_200_ky"] += win if hot_s == s else 0
        strat_ret["tong_lanh_200_ky"] += win if cold_s == s else 0
        strat_ret["tong_co_dinh_10"] += win if s == 10 else 0
        strat_ret["tong_co_dinh_3"] += win if s == 3 else 0
        big = s >= 12; small = s <= 9
        pick = rng.random() < 0.5  # True=Lớn
        strat_ret["lon_nho_ngau_nhien"] += 1.5 if (pick and big) or ((not pick) and small) else 0
        pb = sums[t - 1] >= 12
        strat_ret["lon_nho_theo_ky_truoc"] += 1.5 if (pb and big) or ((not pb) and small) else 0
        strat_ret["lon_nho_nguoc_ky_truoc"] += 1.5 if ((not pb) and big) or (pb and small) else 0
    res["backtest"] = {"draws_tested": n, "return_per_1_dong_bet": {k: round(v / n, 4) for k, v in strat_ret.items()}}
    SUMMARY["Bingo18"] = res
    return res


if __name__ == "__main__":
    lotto_analysis("Mega 6/45", load("power645.json"), 45)
    lotto_analysis("Power 6/55", load("power655.json"), 55)
    max3d_analysis("Max 3D", load("max3d.json"))
    max3d_analysis("Max 3D Pro", load("max3dpro.json"))
    bingo_analysis(load("bingo18.json"))
    with open(os.path.join(OUT, "summary.json"), "w") as f:
        json.dump(SUMMARY, f, ensure_ascii=False, indent=1)
    print(json.dumps(SUMMARY, ensure_ascii=False, indent=1))
