// Walk-forward strategy evaluation Line-for-line port of the first prototype's engine.js evalLotto / evalMax3dFamily / evalBingo:
// draw t is scored using only draws < t, against a random baseline. Walk-forward evaluations serve only as historical audits;
// ticket generation always picks randomly. Runs in CI (scripts/methods.ts), the UI only reads.
import { mulberry32, sampleK } from './picks.ts';
import { afterTax } from './prizes.ts';

export type Draw = { id: number; res: any[] }; // res in vietlott_draws.numbers format; conflicts already excluded
export type Row = {
  key: string;
  name: string;
  n: number;
  mean: number;
  baseline: number;
  z: number;
  halves: [number, number];
  pass: boolean;
  isDigit?: boolean;
  isSpecial?: boolean;
  pooledZ?: number;
  weak?: boolean;
  rtp?: number;
  rtpExp?: number;
  last200?: number | null;
};
export type Result = {
  game: string;
  kind: 'lotto' | 'max3d' | 'bingo';
  T: number;
  tested: number;
  table: Row[];
  active: Row | null;
  baselineText: string;
  metric: string;
  unitsHot?: number;
  pooled?: { z: number; mean: number; n: number };
  uniformity?: { chi2: number; df: number; pApprox: number };
};

export const Z_THRESHOLD = 3.3,
  MIN_N_LOTTO = 300,
  MIN_N_DIGIT = 3000,
  MIN_N_BINGO = 2000;
const zStats = (sum: number, n: number, mu: number, varPer: number) => ({
  mean: n ? sum / n : 0,
  z: n && varPer > 0 ? (sum / n - mu) / Math.sqrt(varPer / n) : 0,
});

/** Wilson–Hilferty upper-tail p-value approximation for chi-square(df). */
function chi2UpperP(chi2: number, df: number): number {
  if (df <= 0 || chi2 <= 0) return 1;
  const k = 2 / (9 * df);
  const z = ((chi2 / df) ** (1 / 3) - (1 - k)) / Math.sqrt(k);
  // Abramowitz & Stegun 7.1.26 normal upper tail 1 - Phi(z) = 0.5 * erfc(z / sqrt(2))
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erfc =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
    Math.exp(-x * x);
  return z >= 0 ? 0.5 * erfc : 1 - 0.5 * erfc;
}

const LOTTO = {
  power655: { N: 55, k: 6, special: 0 },
  mega645: { N: 45, k: 6, special: 0 },
  lotto535: { N: 35, k: 5, special: 12 },
} as const;

export function evalLotto(game: keyof typeof LOTTO, rows: Draw[]): Result {
  const { N, k: K, special } = LOTTO[game];
  const T = rows.length;
  const start = 100;
  const mains = rows.map((d) => d.res.slice(0, K) as number[]);
  const specials = special ? rows.map((d) => d.res[K] as number) : null;
  const mu = (K * K) / N,
    varPer = (K * (K / N) * (1 - K / N) * (N - K)) / (N - 1);
  const names: Record<string, string> = {
    random: 'Chọn bừa (để so sánh)',
    hot_all: 'Số hay ra nhất từ trước tới nay',
    hot_30: 'Số hay ra nhất 30 kỳ gần đây',
    hot_100: 'Số hay ra nhất 100 kỳ gần đây',
    cold_all: 'Số ít ra nhất từ trước tới nay',
    overdue: 'Số lâu chưa ra',
    repeat: 'Lặp lại số kỳ trước',
    pairs: 'Số hay ra cùng số kỳ trước',
    ml: 'Máy tính dự đoán (học máy)',
  };
  const S = Object.keys(names);
  const out: Record<
    string,
    {
      sum: number;
      n: number;
      half: number[];
      hn: number[];
      last200: number;
      l200n: number;
    }
  > = {};
  for (const s of S)
    out[s] = { sum: 0, n: 0, half: [0, 0], hn: [0, 0], last200: 0, l200n: 0 };
  const cntAll = new Float64Array(N + 1),
    cnt30 = new Float64Array(N + 1),
    cnt100 = new Float64Array(N + 1),
    cnt10 = new Float64Array(N + 1),
    lastSeen = new Int32Array(N + 1).fill(-1);
  const pair = Array.from({ length: N + 1 }, () => new Float64Array(N + 1));
  const w = new Float64Array(7);
  w[6] = Math.log(K / (N - K));
  const rnd = mulberry32(20261107);
  const tieRnd = mulberry32(20261108);
  const stdFeats = (t: number) => {
    const raw: number[][] = [];
    for (let x = 1; x <= N; x++)
      raw.push([
        cntAll[x] / Math.max(1, t),
        cnt10[x] / 10,
        cnt30[x] / 30,
        cnt100[x] / 100,
        (t - lastSeen[x]) / Math.max(1, t),
        mains[t - 1]?.includes(x) ? 1 : 0,
      ]);
    for (let j = 0; j < 6; j++) {
      let m = 0;
      for (let i = 0; i < N; i++) m += raw[i][j];
      m /= N;
      let v = 0;
      for (let i = 0; i < N; i++) v += (raw[i][j] - m) ** 2;
      const sd = Math.sqrt(v / N);
      const scale = sd > 1e-8 ? sd : 1;
      for (let i = 0; i < N; i++) raw[i][j] = (raw[i][j] - m) / scale;
    }
    return raw;
  };
  const top = (score: ArrayLike<number>) => {
    const jit = new Float64Array(N + 1);
    const idx: number[] = [];
    for (let x = 1; x <= N; x++) {
      jit[x] = tieRnd();
      idx.push(x);
    }
    idx.sort((a, b) => score[b] - score[a] || jit[b] - jit[a]);
    return idx.slice(0, K);
  };
  const spCnt = special ? new Float64Array(special + 1) : null;
  const bonusCnt = game === 'power655' ? new Float64Array(N + 1) : null;
  let spHits = 0,
    spN = 0;
  const spHalf = [0, 0],
    spHn = [0, 0];
  for (let t = 0; t < T; t++) {
    const actual = new Set(mains[t]);
    const F = t >= 30 ? stdFeats(t) : null;
    if (t >= start && F) {
      const picks: Record<string, number[]> = {};
      picks.random = sampleK(N, K, rnd);
      picks.hot_all = top(cntAll);
      picks.hot_30 = top(cnt30);
      picks.hot_100 = top(cnt100);
      picks.cold_all = top(cntAll.map((v) => -v));
      const gap = new Float64Array(N + 1);
      for (let x = 1; x <= N; x++) gap[x] = t - lastSeen[x];
      picks.overdue = top(gap);
      picks.repeat = mains[t - 1].slice();
      const ps = new Float64Array(N + 1);
      for (const a of mains[t - 1])
        for (let x = 1; x <= N; x++) ps[x] += pair[a][x];
      picks.pairs = top(ps);
      const prob = new Float64Array(N + 1);
      for (let x = 1; x <= N; x++) {
        let z = w[6];
        for (let j = 0; j < 6; j++) z += w[j] * F[x - 1][j];
        prob[x] = 1 / (1 + Math.exp(-z));
      }
      picks.ml = top(prob);
      const half = t < start + (T - start) / 2 ? 0 : 1;
      for (const s of S) {
        const m = picks[s].filter((x) => actual.has(x)).length;
        const o = out[s];
        o.sum += m;
        o.n++;
        o.half[half] += m;
        o.hn[half]++;
        if (t >= T - 200) {
          o.last200 += m;
          o.l200n++;
        }
      }
      if (specials && spCnt) {
        let hot = 1,
          hotJit = tieRnd();
        for (let v = 2; v <= special; v++) {
          const jv = tieRnd();
          if (
            spCnt[v] > spCnt[hot] ||
            (spCnt[v] === spCnt[hot] && jv > hotJit)
          ) {
            hot = v;
            hotJit = jv;
          }
        }
        const h = specials[t] === hot ? 1 : 0;
        spHits += h;
        spN++;
        spHalf[half] += h;
        spHn[half]++;
      }
    }
    if (t >= 30 && F) {
      // Simultaneous batch L2-regularized logistic update on standardized features (after predicting draw t)
      const lr = 0.05,
        l2 = 0.01;
      const grad = new Float64Array(7);
      for (let x = 1; x <= N; x++) {
        let z = w[6];
        for (let j = 0; j < 6; j++) z += w[j] * F[x - 1][j];
        const p = 1 / (1 + Math.exp(-z));
        const err = (actual.has(x) ? 1 : 0) - p;
        for (let j = 0; j < 6; j++) grad[j] += err * F[x - 1][j];
        grad[6] += err;
      }
      for (let j = 0; j < 6; j++) w[j] += lr * (grad[j] / N - l2 * w[j]);
      w[6] += lr * (grad[6] / N);
    }
    for (const x of mains[t]) {
      cntAll[x]++;
      cnt10[x]++;
      cnt30[x]++;
      cnt100[x]++;
      lastSeen[x] = t;
      for (const y of mains[t]) if (y !== x) pair[x][y]++;
    }
    if (t >= 10) for (const x of mains[t - 10]) cnt10[x]--;
    if (t >= 30) for (const x of mains[t - 30]) cnt30[x]--;
    if (t >= 100) for (const x of mains[t - 100]) cnt100[x]--;
    if (specials && spCnt) spCnt[specials[t]]++;
    if (bonusCnt && rows[t].res[6] != null) bonusCnt[Number(rows[t].res[6])]++;
  }
  const table: Row[] = S.map((s) => {
    const o = out[s];
    const st = zStats(o.sum, o.n, mu, varPer);
    const h0 = o.hn[0] ? o.half[0] / o.hn[0] - mu : 0,
      h1 = o.hn[1] ? o.half[1] / o.hn[1] - mu : 0;
    return {
      key: s,
      name: names[s],
      n: o.n,
      mean: st.mean,
      baseline: mu,
      z: st.z,
      halves: [h0, h1],
      last200: o.l200n ? o.last200 / o.l200n : null,
      pass:
        s !== 'random' &&
        st.z >= Z_THRESHOLD &&
        o.n >= MIN_N_LOTTO &&
        h0 > 0 &&
        h1 > 0,
    };
  });
  if (specials && spN) {
    const mu2 = 1 / special;
    const st2 = zStats(spHits, spN, mu2, mu2 * (1 - mu2));
    table.push({
      key: 'special_hot',
      name: 'Số đặc biệt hay ra nhất (1–12)',
      n: spN,
      mean: st2.mean,
      baseline: mu2,
      z: st2.z,
      isSpecial: true,
      halves: [
        spHn[0] ? spHalf[0] / spHn[0] - mu2 : 0,
        spHn[1] ? spHalf[1] / spHn[1] - mu2 : 0,
      ],
      pass:
        st2.z >= Z_THRESHOLD &&
        spN >= MIN_N_LOTTO &&
        spHalf[0] / Math.max(1, spHn[0]) > mu2 &&
        spHalf[1] / Math.max(1, spHn[1]) > mu2,
    });
  }
  let uniformity: Result['uniformity'];
  if (T >= 30) {
    if (spCnt && special) {
      const exp = T / special;
      let chi2 = 0;
      for (let v = 1; v <= special; v++) chi2 += (spCnt[v] - exp) ** 2 / exp;
      uniformity = {
        chi2,
        df: special - 1,
        pApprox: chi2UpperP(chi2, special - 1),
      };
    } else if (bonusCnt) {
      let totalB = 0;
      for (let v = 1; v <= N; v++) totalB += bonusCnt[v];
      if (totalB >= 30) {
        const exp = totalB / N;
        let chi2 = 0;
        for (let v = 1; v <= N; v++) chi2 += (bonusCnt[v] - exp) ** 2 / exp;
        uniformity = { chi2, df: N - 1, pApprox: chi2UpperP(chi2, N - 1) };
      }
    } else {
      const exp = (T * K) / N;
      let chi2 = 0;
      for (let v = 1; v <= N; v++)
        chi2 += ((cntAll[v] - exp) ** 2 / exp) * ((N - 1) / (N - K));
      uniformity = { chi2, df: N - 1, pApprox: chi2UpperP(chi2, N - 1) };
    }
  }
  return {
    game,
    kind: 'lotto',
    T,
    tested: Math.max(0, T - start),
    table,
    active: table.find((r) => r.pass && !r.isSpecial) ?? null,
    baselineText: `trung bình trúng ${mu.toFixed(2).replace('.', ',')} số mỗi kỳ`,
    metric: `số trúng trung bình mỗi kỳ (${K} số)`,
    ...(uniformity ? { uniformity } : {}),
  };
}

export function evalMax3dFamily(rowsByGame: {
  max3d: Draw[];
  max3dpro: Draw[];
}): { max3d: Result; max3dpro: Result } {
  const res: Record<string, Result> = {};
  const units: Record<string, { sum: number; n: number; sumH2: number }> = {};
  for (const game of ['max3d', 'max3dpro'] as const) {
    const rows = rowsByGame[game];
    const T = rows.length;
    const start = 100;
    const all20 = rows.map((d) => d.res as string[]);
    const digit = [
      new Float64Array(10),
      new Float64Array(10),
      new Float64Array(10),
    ];
    const numCnt = new Float64Array(1000);
    const lastSeen = new Int32Array(1000).fill(-1);
    const names: Record<string, string> = {
      random: 'Chọn bừa (để so sánh)',
      hot_num: 'Số hay ra nhất',
      cold_num: 'Số ít ra nhất',
      overdue_num: 'Số lâu chưa ra',
      repeat_db: 'Lặp lại số giải Đặc biệt kỳ trước',
      units_hot: 'Đuôi (chữ số cuối) hay ra nhất',
      units_cold: 'Đuôi ít ra nhất',
      tens_hot: 'Chữ số giữa hay ra nhất',
      hund_hot: 'Chữ số đầu hay ra nhất',
    };
    const S = Object.keys(names);
    const out: Record<
      string,
      { sum: number; n: number; sumH2: number; half: number[]; hn: number[] }
    > = {};
    for (const s of S)
      out[s] = { sum: 0, n: 0, sumH2: 0, half: [0, 0], hn: [0, 0] };
    const rnd = mulberry32(20261107);
    const tieRnd = mulberry32(20261109);
    const pHit = 1 - 0.999 ** 20;
    const argmax = (a: ArrayLike<number>, sign = 1) => {
      let b = 0,
        bestJit = tieRnd();
      for (let i = 1; i < a.length; i++) {
        const j = tieRnd();
        const si = sign * a[i],
          sb = sign * a[b];
        if (si > sb || (si === sb && j > bestJit)) {
          b = i;
          bestJit = j;
        }
      }
      return b;
    };
    for (let t = 0; t < T; t++) {
      const nums = all20[t];
      if (t >= start) {
        const half = t < start + (T - start) / 2 ? 0 : 1;
        const numPicks: Record<string, string> = {
          random: String(Math.floor(rnd() * 1000)).padStart(3, '0'),
          hot_num: String(argmax(numCnt)).padStart(3, '0'),
          cold_num: String(argmax(numCnt, -1)).padStart(3, '0'),
          overdue_num: String(argmax(lastSeen, -1)).padStart(3, '0'),
          repeat_db: all20[t - 1][0],
        };
        for (const s in numPicks) {
          const hit = nums.includes(numPicks[s]) ? 1 : 0;
          const o = out[s];
          o.sum += hit;
          o.n++;
          o.half[half] += hit;
          o.hn[half]++;
        }
        const dPicks: Record<string, [number, number]> = {
          units_hot: [2, argmax(digit[2])],
          units_cold: [2, argmax(digit[2], -1)],
          tens_hot: [1, argmax(digit[1])],
          hund_hot: [0, argmax(digit[0])],
        };
        for (const s in dPicks) {
          const [pos, dg] = dPicks[s];
          let h = 0;
          for (const x of nums) if (Number(x[pos]) === dg) h++;
          const o = out[s];
          o.sum += h;
          o.n += 20;
          o.sumH2 += h * h;
          o.half[half] += h;
          o.hn[half] += 20;
        }
      }
      for (const x of nums) {
        const v = Number(x);
        numCnt[v]++;
        lastSeen[v] = t;
        for (let p = 0; p < 3; p++) digit[p][Number(x[p])]++;
      }
    }
    const digitClusterVar = (o: { sum: number; n: number; sumH2: number }) => {
      const M = o.n / 20;
      if (M <= 1) return 0.09;
      const pBar = o.sum / o.n;
      const drawVar = (o.sumH2 / 400 - M * pBar * pBar) / (M - 1);
      return Math.max(0.09, 20 * drawVar);
    };
    const table: Row[] = S.map((s) => {
      const o = out[s];
      const isDigit = s.endsWith('_hot') || s.endsWith('_cold');
      const mu = isDigit ? 0.1 : pHit;
      const varPer = isDigit ? digitClusterVar(o) : mu * (1 - mu);
      const st = zStats(o.sum, o.n, mu, varPer);
      const h0 = o.hn[0] ? o.half[0] / o.hn[0] - mu : 0,
        h1 = o.hn[1] ? o.half[1] / o.hn[1] - mu : 0;
      return {
        key: s,
        name: names[s],
        n: o.n,
        mean: st.mean,
        baseline: mu,
        z: st.z,
        halves: [h0, h1],
        isDigit,
        pass:
          s !== 'random' &&
          st.z >= Z_THRESHOLD &&
          o.n >= (isDigit ? MIN_N_DIGIT : MIN_N_LOTTO) &&
          h0 > 0 &&
          h1 > 0,
      };
    });
    units[game] = out.units_hot;
    res[game] = {
      game,
      kind: 'max3d',
      T,
      tested: Math.max(0, T - start),
      table,
      active: null,
      unitsHot: argmax(digit[2]),
      baselineText: `${(pHit * 100).toFixed(2).replace('.', ',')}% số trúng một giải; mỗi chữ số cuối ra 10%`,
      metric: 'tỷ lệ trúng (số) hoặc tỷ lệ chữ số xuất hiện (chữ số)',
    };
  }
  // Pre-registered pooling of the two products of the family with draw-level cluster-robust variance
  const pooled = {
    sum: units.max3d.sum + units.max3dpro.sum,
    n: units.max3d.n + units.max3dpro.n,
    sumH2: units.max3d.sumH2 + units.max3dpro.sumH2,
  };
  const Mpool = pooled.n / 20;
  const pPool = pooled.n ? pooled.sum / pooled.n : 0.1;
  const poolVarPer =
    Mpool > 1
      ? Math.max(
          0.09,
          20 * ((pooled.sumH2 / 400 - Mpool * pPool * pPool) / (Mpool - 1)),
        )
      : 0.09;
  const ps = zStats(pooled.sum, pooled.n, 0.1, poolVarPer);
  for (const game of ['max3d', 'max3dpro']) {
    const r = res[game];
    const row = r.table.find((x) => x.key === 'units_hot')!;
    const own = row.z;
    row.pooledZ = ps.z;
    row.pass =
      row.pass ||
      (ps.z >= Z_THRESHOLD &&
        own >= 2.0 &&
        row.n >= MIN_N_DIGIT &&
        row.halves[0] > 0 &&
        row.halves[1] > 0);
    row.weak = row.pass && own < Z_THRESHOLD;
    r.active = null;
    r.pooled = { z: ps.z, mean: ps.mean, n: pooled.n };
  }
  return res as { max3d: Result; max3dpro: Result };
}

const SUM_P: Record<number, number> = {
  3: 1,
  4: 3,
  5: 6,
  6: 10,
  7: 15,
  8: 21,
  9: 25,
  10: 27,
  11: 27,
  12: 25,
  13: 21,
  14: 15,
  15: 10,
  16: 6,
  17: 3,
  18: 1,
};
const SUM_PAY: Record<number, number> = {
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
};
const ONE_PAY = [0, 1.2, 2.0, 3.0];

export function evalBingo(rows: Draw[]): Result {
  const T = rows.length;
  const start = 500;
  const names: Record<string, string> = {
    ln_random: 'Lớn/Nhỏ chọn bừa (để so sánh)',
    ln_follow: 'Lớn/Nhỏ theo kỳ trước',
    ln_reverse: 'Lớn/Nhỏ ngược kỳ trước',
    sum_hot: 'Tổng hay ra nhất 200 kỳ',
    sum_cold: 'Tổng ít ra nhất 200 kỳ',
    one_hot: '1 số: số hay ra nhất 200 kỳ',
  };
  const S = Object.keys(names);
  const out: Record<
    string,
    {
      sum: number;
      n: number;
      half: number[];
      hn: number[];
      ret: number;
      pExp: number;
      varSum: number;
      rtpExp: number;
    }
  > = {};
  for (const s of S)
    out[s] = {
      sum: 0,
      n: 0,
      half: [0, 0],
      hn: [0, 0],
      ret: 0,
      pExp: 0,
      varSum: 0,
      rtpExp: 0,
    };
  const rnd = mulberry32(7);
  const tieRnd = mulberry32(20261110);
  const sums = rows.map((d) => d.res[0] + d.res[1] + d.res[2]);
  const win200 = new Float64Array(19);
  const num200 = new Float64Array(7);
  for (let t = 0; t < T; t++) {
    const s = sums[t],
      big = s >= 12,
      small = s <= 9;
    const consecutive = t > 0 && rows[t].id === rows[t - 1].id + 1;
    if (t >= start && consecutive) {
      const half = t < start + (T - start) / 2 ? 0 : 1;
      const prevBig = sums[t - 1] >= 12,
        prevSmall = sums[t - 1] <= 9;
      const drawFallback = tieRnd() < 0.5 ? 'big' : 'small';
      const picks: Record<string, string> = {
        ln_random: rnd() < 0.5 ? 'big' : 'small',
        ln_follow: prevBig ? 'big' : prevSmall ? 'small' : drawFallback,
        ln_reverse: prevBig
          ? 'small'
          : prevSmall
            ? 'big'
            : drawFallback === 'big'
              ? 'small'
              : 'big',
      };
      for (const k in picks) {
        const hit =
          (picks[k] === 'big' && big) || (picks[k] === 'small' && small)
            ? 1
            : 0;
        const o = out[k];
        o.sum += hit;
        o.n++;
        o.half[half] += hit;
        o.hn[half]++;
        o.ret += hit * 1.5;
      }
      let hs = 3,
        hsJit = tieRnd(),
        cs = 3,
        csJit = tieRnd();
      for (let v = 4; v <= 18; v++) {
        const jh = tieRnd(),
          jc = tieRnd();
        if (
          win200[v] > win200[hs] ||
          (win200[v] === win200[hs] && jh > hsJit)
        ) {
          hs = v;
          hsJit = jh;
        }
        if (
          win200[v] < win200[cs] ||
          (win200[v] === win200[cs] && jc > csJit)
        ) {
          cs = v;
          csJit = jc;
        }
      }
      for (const [k, sv] of [
        ['sum_hot', hs],
        ['sum_cold', cs],
      ] as const) {
        const hit = s === sv ? 1 : 0;
        const pt = SUM_P[sv] / 216;
        const o = out[k];
        o.sum += hit;
        o.n++;
        o.half[half] += hit;
        o.hn[half]++;
        o.ret += hit * SUM_PAY[sv];
        o.pExp += pt;
        o.varSum += pt * (1 - pt);
        o.rtpExp += pt * SUM_PAY[sv];
      }
      let hn = 1,
        hnJit = tieRnd();
      for (let v = 2; v <= 6; v++) {
        const jn = tieRnd();
        if (
          num200[v] > num200[hn] ||
          (num200[v] === num200[hn] && jn > hnJit)
        ) {
          hn = v;
          hnJit = jn;
        }
      }
      const c = rows[t].res.filter((x: number) => x === hn).length;
      const o = out.one_hot;
      o.sum += c ? 1 : 0;
      o.n++;
      o.half[half] += c ? 1 : 0;
      o.hn[half]++;
      o.ret += ONE_PAY[c];
    }
    win200[s]++;
    for (const x of rows[t].res) num200[x]++;
    if (t >= 200) {
      win200[sums[t - 200]]--;
      for (const x of rows[t - 200].res) num200[x]--;
    }
  }
  const table: Row[] = S.map((s) => {
    const o = out[s];
    const isSum = s.startsWith('sum');
    const mu = s.startsWith('ln')
      ? 81 / 216
      : isSum
        ? o.n
          ? o.pExp / o.n
          : 0
        : 91 / 216;
    const varPer = isSum ? (o.n ? o.varSum / o.n : 0) : mu * (1 - mu);
    const st = zStats(o.sum, o.n, mu, varPer);
    const h0 = o.hn[0] ? o.half[0] / o.hn[0] - mu : 0,
      h1 = o.hn[1] ? o.half[1] / o.hn[1] - mu : 0;
    const rtpExp = s.startsWith('ln')
      ? 0.5625
      : isSum
        ? o.n
          ? o.rtpExp / o.n
          : 0
        : 0.5694;
    return {
      key: s,
      name: names[s],
      n: o.n,
      mean: st.mean,
      baseline: mu,
      z: st.z,
      halves: [h0, h1],
      rtp: o.n ? o.ret / o.n : 0,
      rtpExp,
      pass:
        s !== 'ln_random' &&
        st.z >= Z_THRESHOLD &&
        o.n >= MIN_N_BINGO &&
        h0 > 0 &&
        h1 > 0,
    };
  });
  return {
    game: 'bingo18',
    kind: 'bingo',
    T,
    tested: out.ln_follow.n,
    table,
    active: table.find((r) => r.pass) ?? null,
    baselineText: 'trúng đúng theo xác suất của từng cửa (Lớn hoặc Nhỏ 37,5%)',
    metric: 'tỷ lệ trúng của cược so với xác suất lý thuyết; hoàn trả thực tế',
  };
}

/** What the pick derivation reads: the units digit to use per Max 3D product, or null for random. Max 3D+ follows Max 3D. */
export function signalOf(_fam: { max3d: Result; max3dpro: Result }) {
  return { max3d: null, max3dpro: null };
}

// ---- Market: what the planner and split-draw picks read (rules, not predictions). Fitted on vietlott_draws.prizes.
export type PrizeDraw = {
  id: number;
  res: any[];
  date?: string;
  time?: string;
  prizes: { tier: string; winners: number; value: number }[] | null;
};
const C = (n: number, k: number) => {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};
const tierOf = (d: PrizeDraw, t: string) => d.prizes?.find((x) => x.tier === t);
// Tickets sold ≈ winners of a fixed tier ÷ its odds: 3 of 6 (Power/Mega), 3 of 5 without the special (Lotto 5/35 Giải Năm).
const P3 = {
  power655: (C(6, 3) * C(49, 3)) / C(55, 6),
  mega645: (C(6, 3) * C(39, 3)) / C(45, 6),
};
const P_G5 = ((C(5, 3) * C(30, 2)) / C(35, 5)) * (11 / 12);
const P_KK = (C(30, 5) + 5 * C(30, 4) + C(5, 2) * C(30, 3)) / C(35, 5) / 12; // special number, at most 2 of 5

/** Exponentially weighted log-log regression (EWLS, half-life = 180 draws) with Duan (1983) smearing E[S|J] = exp(a0) * mean_w(exp(e_i)) * J^b. */
function fitLogSales(
  pts: [number, number][],
  halfLife = 180,
): [number, number] | null {
  const n = pts.length;
  if (n < 50) return null;
  const w = new Float64Array(n);
  let sw = 0;
  for (let i = 0; i < n; i++) {
    const wi = halfLife > 0 ? 2 ** ((i - (n - 1)) / halfLife) : 1;
    w[i] = wi;
    sw += wi;
  }
  let mx = 0,
    my = 0;
  for (let i = 0; i < n; i++) {
    mx += w[i] * pts[i][0];
    my += w[i] * pts[i][1];
  }
  mx /= sw;
  my /= sw;
  let sxx = 0,
    sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = pts[i][0] - mx;
    sxx += w[i] * dx * dx;
    sxy += w[i] * dx * (pts[i][1] - my);
  }
  if (sxx <= 1e-4) return null;
  const b = sxy / sxx;
  if (!Number.isFinite(b) || b <= 1e-3) return null;
  const a0 = my - b * mx;
  let smear = 0;
  for (let i = 0; i < n; i++) {
    smear += w[i] * Math.exp(pts[i][1] - (a0 + b * pts[i][0]));
  }
  return [Math.exp(a0) * (smear / sw), b];
}

function fitDowFactor(
  obs: { j: number; s: number; date?: string }[],
  fit: [number, number],
): Record<number, number> | null {
  const byDow: Record<number, number[]> = {};
  for (const o of obs) {
    if (!o.date) continue;
    const ms = Date.parse(`${o.date}T00:00:00Z`);
    if (Number.isNaN(ms)) continue;
    const pred = fit[0] * o.j ** fit[1];
    if (!(pred > 0)) continue;
    const dow = new Date(ms).getUTCDay();
    (byDow[dow] ??= []).push(o.s / pred);
  }
  const active = Object.entries(byDow).filter(([, v]) => v.length >= 10);
  if (active.length < 2) return null;
  const raw: Record<number, number> = {};
  let sum = 0;
  for (const [dStr, vals] of active) {
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const clamped = Math.min(1.4, Math.max(0.7, mean));
    raw[Number(dStr)] = clamped;
    sum += clamped;
  }
  const norm = sum / active.length;
  if (!(norm > 0)) return null;
  const out: Record<number, number> = {};
  let spread = 0;
  for (const [dStr, v] of Object.entries(raw)) {
    const f = Math.round((v / norm) * 1000) / 1000;
    out[Number(dStr)] = f;
    spread = Math.max(spread, Math.abs(f - 1));
  }
  return spread >= 0.01 ? out : null;
}

/** sales: EWLS Duan-smeared log-log fit of tickets on the jackpot over the last 600 unwon draws (Power, Mega, non-split Lotto 5/35).
 *  splitReturn: Empirical-Bayes shrunk realised return after tax of the last 6 split-day draws (prior 1.0 with pseudo-count 3).
 *  special / specials: least-picked Lotto special numbers from Khuyến khích winners ÷ expected (up to Top-3 with ratio ≤ 0.90). */
export function evalMarket(d: {
  power655: PrizeDraw[];
  mega645: PrizeDraw[];
  lotto535: PrizeDraw[];
}) {
  const sales: Record<string, [number, number]> = {};
  const dowFactor: Partial<
    Record<'power655' | 'mega645' | 'lotto535', Record<number, number>>
  > = {};
  for (const g of ['power655', 'mega645'] as const) {
    const obs = d[g]
      .flatMap((x) => {
        const j = tierOf(x, 'J.pot'),
          t3 = tierOf(x, 'G.3');
        return j && t3 && j.winners === 0 && j.value > 0 && t3.winners > 0
          ? [{ j: j.value, s: t3.winners / P3[g], date: x.date }]
          : [];
      })
      .slice(-600);
    const fit = fitLogSales(obs.map((o) => [Math.log(o.j), Math.log(o.s)]));
    if (fit) {
      sales[g] = fit;
      const df = fitDowFactor(obs, fit);
      if (df) dowFactor[g] = df;
    }
  }
  // Split day: the 21:00 draw of the day after an unwon jackpot passed 12 tỷ (same rule as crawler split_date).
  const rets: number[] = [];
  const splitJ: number[] = [];
  const lottoObs: { j: number; s: number; date?: string }[] = [];
  const kk: Record<number, number[]> = {};
  let cross: string | null = null;
  let carryPool = 0;
  const nextDay = (day: string) =>
    new Date(Date.parse(day + 'T00:00:00Z') + 86400_000)
      .toISOString()
      .slice(0, 10);
  for (const x of d.lotto535) {
    const g5 = tierOf(x, 'G.5'),
      k = tierOf(x, 'KK'),
      j = tierOf(x, 'J.pot');
    const S = g5?.winners ? g5.winners / P_G5 : 0;
    if (S && k) (kk[x.res[5]] ??= []).push(k.winners / (S * P_KK));
    const splitDay: boolean =
      cross != null && x.date === nextDay(cross) && !!x.time?.startsWith('21');
    if (S && !splitDay && j && j.winners === 0 && j.value > 0)
      lottoObs.push({ j: j.value, s: S, date: x.date });
    if (S && splitDay) {
      rets.push(
        x.prizes!.reduce(
          (a, t) =>
            a + (t.winners || 0) * afterTax(t.value || 0, false, x.date),
          0,
        ) /
          S /
          10000,
      );
      const pool = j && j.value > 12e9 ? j.value : carryPool;
      if (pool > 12e9) splitJ.push(pool);
    }
    if (j) {
      if (j.winners || j.value <= 12e9 || splitDay) {
        cross = null;
        carryPool = 0;
      } else {
        cross = cross ?? x.date ?? null;
        carryPool = j.value;
      }
    }
  }
  const lottoWin = lottoObs.slice(-600);
  const fit535 = fitLogSales(
    lottoWin.map((o) => [Math.log(o.j), Math.log(o.s)]),
  );
  if (fit535) {
    sales.lotto535 = fit535;
    const df535 = fitDowFactor(lottoWin, fit535);
    if (df535) dowFactor.lotto535 = df535;
  }
  const med = (v: number[]) => v.slice().sort((a, b) => a - b)[v.length >> 1];
  const pop = Object.entries(kk)
    .filter(([, v]) => v.length >= 30)
    .map(([n, v]) => ({ special: Number(n), ratio: med(v) }))
    .sort((a, b) => a.ratio - b.ratio);
  const under90 = pop.filter((s) => s.ratio <= 0.9).slice(0, 3);
  const splitSpecials = under90.length ? under90 : pop.slice(0, 1);
  const specials = pop.filter((x) => x.ratio < 1).slice(0, 5);
  const last = rets.slice(-6);
  const lastJ = splitJ.slice(-6);
  const ebWeight = last.length / (last.length + 3);
  const rawMean = last.length
    ? last.reduce((a, b) => a + b, 0) / last.length
    : 1.0;
  return {
    market: {
      sales,
      splitReturn: last.length
        ? ebWeight * rawMean + (1 - ebWeight) * 1.0
        : 1.0,
      splitN: last.length,
      ...(lastJ.length
        ? {
            splitJackpot: Math.round(
              lastJ.reduce((a, b) => a + b, 0) / lastJ.length,
            ),
          }
        : {}),
      ...(Object.keys(dowFactor).length ? { dowFactor } : {}),
    },
    special: pop[0] ? { ...pop[0], specials: splitSpecials } : null,
    specials,
  };
}
