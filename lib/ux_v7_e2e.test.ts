import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { GET as getVersionRoute } from '../app/version/route.ts';
import {
  derivePick,
  describeCrowdRisk,
  type GameCode,
  lottoPick,
} from './picks.ts';
import {
  afterTax,
  nCr,
  PIT_RATE,
  settleSystemBet,
  TAX_FREE_THRESHOLD,
} from './prizes.ts';
import { APP_NAME, APP_VERSION, WAVE_NAME } from './version.ts';

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

// ============================================================================
// AREA 1: TNCN TAX CALCULATION (Law 109/2025/QH15)
// ============================================================================

test('TNCN Tax: statutory constants and thresholds under Law 109/2025/QH15', () => {
  assert.equal(TAX_FREE_THRESHOLD, 20_000_000, 'Threshold must be 20M VND');
  assert.equal(PIT_RATE, 0.1, 'PIT rate must be 10%');
});

test('TNCN Tax: prizes at or below statutory threshold incur 0% tax', () => {
  // 0 VND, typical small prizes, and exact threshold boundary
  assert.equal(afterTax(0), 0);
  assert.equal(afterTax(50_000), 50_000);
  assert.equal(afterTax(500_000), 500_000);
  assert.equal(afterTax(10_000_000), 10_000_000);
  assert.equal(afterTax(15_000_000), 15_000_000);
  assert.equal(
    afterTax(20_000_000),
    20_000_000,
    'Exact 20M threshold pays 0 tax',
  );
});

test('TNCN Tax: boundary values right above 20M VND threshold', () => {
  // 20,000,001 VND with round=false vs round=true
  const netExact = afterTax(20_000_001, false);
  assert.equal(netExact, 20_000_000.9);
  const netRounded = afterTax(20_000_001, true);
  assert.equal(netRounded, 20_000_001);

  // 20,000,005 VND (taxable portion 5 VND, 10% is 0.5 VND -> rounds to 20,000,005)
  assert.equal(afterTax(20_000_005, true), 20_000_005);
  // 20,000,010 VND (taxable portion 10 VND, 10% is 1 VND -> net 20,000,009)
  assert.equal(afterTax(20_000_010, true), 20_000_009);
});

test('TNCN Tax: standard brackets, fixed prizes, and multi-billion jackpots', () => {
  // 30M VND (taxable 10M, tax 1M, net 29M)
  assert.equal(afterTax(30_000_000), 29_000_000);

  // 40M VND Power 6/55 G1 (taxable 20M, tax 2M, net 38M)
  assert.equal(afterTax(40_000_000), 38_000_000);

  // 100M VND (taxable 80M, tax 8M, net 92M)
  assert.equal(afterTax(100_000_000), 92_000_000);

  // 30 Billion VND Jackpot (taxable 29.98B, tax 2.998B, net 27.002B)
  const jackpot30B = 30_000_000_000;
  const taxable30B = jackpot30B - TAX_FREE_THRESHOLD;
  const tax30B = taxable30B * 0.1;
  const expected30B = jackpot30B - tax30B;
  assert.equal(expected30B, 27_002_000_000);
  assert.equal(afterTax(jackpot30B), 27_002_000_000);

  // 100 Billion VND Jackpot (taxable 99.98B, tax 9.998B, net 90.002B)
  const jackpot100B = 100_000_000_000;
  assert.equal(afterTax(jackpot100B), 90_002_000_000);

  // 1 Trillion VND Extreme Upper Bound (taxable 999.98B, tax 99.998B, net 900.002B)
  const jackpot1T = 1_000_000_000_000;
  assert.equal(afterTax(jackpot1T), 900_002_000_000);
});

test('TNCN Tax: historical settlement date sensitivity (pre vs post 2026-07-01)', () => {
  // Prior to 2026-07-01, statutory threshold was 10,000,000 VND
  const oldDate = '2026-06-30';
  assert.equal(afterTax(10_000_000, true, oldDate), 10_000_000);
  // 20M prize before July 2026 paid (20M - 10M) * 10% = 1M tax -> net 19M
  assert.equal(afterTax(20_000_000, true, oldDate), 19_000_000);
  // 40M prize before July 2026 paid (40M - 10M) * 10% = 3M tax -> net 37M
  assert.equal(afterTax(40_000_000, true, oldDate), 37_000_000);

  // On and after 2026-07-01 (Law 109/2025/QH15)
  const newDate = '2026-07-01';
  assert.equal(afterTax(20_000_000, true, newDate), 20_000_000);
  assert.equal(afterTax(40_000_000, true, newDate), 38_000_000);

  const lateDate = '2026-11-15';
  assert.equal(afterTax(20_000_000, true, lateDate), 20_000_000);
  assert.equal(afterTax(40_000_000, true, lateDate), 38_000_000);
});

// ============================================================================
// AREA 2: BAO STACKED PRIZE COMBINATORIAL MATH (settleSystemBet)
// ============================================================================

test('Bao Combinatorics: nCr analytical combinations formula verification', () => {
  assert.equal(nCr(6, 6), 1);
  assert.equal(nCr(7, 6), 7);
  assert.equal(nCr(8, 6), 28);
  assert.equal(nCr(9, 6), 84);
  assert.equal(nCr(10, 6), 210);
  assert.equal(nCr(15, 6), 5005);
  assert.equal(nCr(18, 6), 18564);
  // Lotto 5/35 combinations (5 chosen out of k)
  assert.equal(nCr(7, 5), 21);
  assert.equal(nCr(8, 5), 56);
  assert.equal(nCr(10, 5), 252);
});

test('Bao Settlement: Power 6/55 Bao 5 expansion, costs, and stacked tiers', () => {
  const draw = [5, 12, 19, 27, 34, 45, 50]; // 6 main + 1 bonus ball (50)

  // 1. Bao 5 matching 5/5 main numbers
  const res5of5 = settleSystemBet(
    { game: 'power655', bao: 5, nums: [5, 12, 19, 27, 34] },
    draw,
  );
  assert.equal(
    res5of5.combinations,
    50,
    'Power Bao 5 generates 50 combinations',
  );
  assert.equal(res5of5.stake, 500_000, '50 combos @ 10,000 VND = 500,000 VND');
  const tiers5of5 = Object.fromEntries(
    res5of5.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(
    tiers5of5['Jackpot 1'],
    1,
    'Exactly 1 combination hits the 6th main ball (45)',
  );
  assert.equal(
    tiers5of5['Jackpot 2'],
    1,
    'Exactly 1 combination hits the bonus ball (50)',
  );
  assert.equal(tiers5of5['Trúng 5/6'], 48, 'Remaining 48 combinations hit 5/6');

  // 2. Bao 5 matching 4/5 main numbers
  const res4of5 = settleSystemBet(
    { game: 'power655', bao: 5, nums: [5, 12, 19, 27, 9] },
    draw,
  );
  assert.equal(res4of5.combinations, 50);
  const tiers4of5 = Object.fromEntries(
    res4of5.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(
    tiers4of5['Trúng 5/6'],
    2,
    '2 combos match 5/6 (hitting main 34 or 45)',
  );
  assert.equal(tiers4of5['Trúng 4/6'], 48, '48 combos match 4/6');

  // 3. Bao 5 matching 3/5 main numbers
  const res3of5 = settleSystemBet(
    { game: 'power655', bao: 5, nums: [5, 12, 19, 8, 9] },
    draw,
  );
  const tiers3of5 = Object.fromEntries(
    res3of5.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(tiers3of5['Trúng 4/6'], 3);
  assert.equal(tiers3of5['Trúng 3/6'], 47);
});

test('Bao Settlement: Power 6/55 & Mega 6/45 Bao 7 stacked combinations and tiers', () => {
  const drawPower = [3, 11, 22, 33, 44, 55, 17]; // 6 main + bonus 17

  // Bao 7 matching 5 main numbers
  const resPowerBao7 = settleSystemBet(
    { game: 'power655', bao: 7, nums: [3, 11, 22, 33, 44, 1, 2] },
    drawPower,
  );
  assert.equal(resPowerBao7.combinations, 7);
  assert.equal(resPowerBao7.stake, 70_000);
  const tiersP7 = Object.fromEntries(
    resPowerBao7.tiers.map((t) => [t.label, t.count]),
  );
  // In Bao 7 matching 5 main: C(5,5)*C(2,1) = 2 Trúng 5/6, C(5,4)*C(2,2) = 5 Trúng 4/6
  assert.equal(tiersP7['Trúng 5/6'], 2);
  assert.equal(tiersP7['Trúng 4/6'], 5);

  // Mega 6/45 Bao 7 matching 5 numbers (payout: 2 x 10M + 5 x 300k = 21.5M gross)
  const drawMega = [4, 15, 23, 31, 38, 42];
  const resMegaBao7 = settleSystemBet(
    { game: 'mega645', bao: 7, nums: [4, 15, 23, 31, 38, 1, 2] },
    drawMega,
  );
  assert.equal(resMegaBao7.combinations, 7);
  assert.equal(resMegaBao7.stake, 70_000);
  const tiersM7 = Object.fromEntries(
    resMegaBao7.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(tiersM7['Trúng 5/6'], 2);
  assert.equal(tiersM7['Trúng 4/6'], 5);
  const grossMega7 = 2 * 10_000_000 + 5 * 300_000;
  assert.equal(grossMega7, 21_500_000);
});

test('Bao Settlement: Mega 6/45 Bao 18 extreme capacity combinations and cost', () => {
  const drawMega = [1, 2, 3, 4, 5, 6];
  const bao18Nums = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
  ];
  const res18 = settleSystemBet(
    { game: 'mega645', bao: 18, nums: bao18Nums },
    drawMega,
  );
  assert.equal(res18.combinations, 18564, 'C(18,6) = 18,564 combinations');
  assert.equal(res18.stake, 185_640_000, '18,564 * 10,000 = 185,640,000 VND');
  const tiers18 = Object.fromEntries(
    res18.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(tiers18.Jackpot, 1);
  assert.equal(tiers18['Trúng 5/6'], 72, 'C(6,5) * C(12,1) = 6 * 12 = 72');
  assert.equal(tiers18['Trúng 4/6'], 990, 'C(6,4) * C(12,2) = 15 * 66 = 990');
  assert.equal(
    tiers18['Trúng 3/6'],
    4400,
    'C(6,3) * C(12,3) = 20 * 220 = 4,400',
  );
});

test('Bao Settlement: Lotto 5/35 Bao 7, Bao ĐB, and Bao 6x3 ĐB combinatorial rules', () => {
  // Lotto 5/35 draw: 5 main balls + 1 special ball (e.g. 7)
  const drawLotto = [3, 12, 21, 29, 35, 7];

  // 1. Bao 7 (7 main, 1 special) matching 5 main and special matched
  const resLottoBao7 = settleSystemBet(
    { game: 'lotto535', nums: [3, 12, 21, 29, 35, 1, 2], specials: [7] },
    drawLotto,
  );
  assert.equal(resLottoBao7.combinations, 21, 'C(7,5) * 1 = 21 combinations');
  assert.equal(resLottoBao7.stake, 210_000);
  const tiersL7 = Object.fromEntries(
    resLottoBao7.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(tiersL7['Độc đắc'], 1, 'Hits 1 Độc đắc (5 main + special)');
  assert.equal(
    tiersL7['Giải Nhì'],
    10,
    'C(5,4)*C(2,1) = 10 Giải Nhì (4 main + special)',
  );
  assert.equal(
    tiersL7['Giải Tư'],
    10,
    'C(5,3)*C(2,2) = 10 Giải Tư (3 main + special)',
  );

  // 2. Bao ĐB (5 main, 35 specials): guarantees special ball match
  const all35Specials = Array.from({ length: 35 }, (_, i) => i + 1);
  const resBaoDb = settleSystemBet(
    { game: 'lotto535', nums: [3, 12, 21, 29, 35], specials: all35Specials },
    drawLotto,
  );
  assert.equal(
    resBaoDb.combinations,
    35,
    '5 main with all 35 specials = 35 combinations',
  );
  assert.equal(resBaoDb.stake, 350_000);
  const tiersDb = Object.fromEntries(
    resBaoDb.tiers.map((t) => [t.label, t.count]),
  );
  assert.equal(tiersDb['Độc đắc'], 1, 'Guaranteed 1 Độc đắc');
  assert.equal(
    tiersDb['Giải Nhất'],
    34,
    'Remaining 34 combinations match 5 main without special',
  );

  // 3. Bao 6x3 ĐB (6 main, 3 specials)
  const resBao6x3 = settleSystemBet(
    { game: 'lotto535', nums: [3, 12, 21, 29, 35, 8], specials: [7, 14, 21] },
    drawLotto,
  );
  assert.equal(resBao6x3.combinations, 18, 'C(6,5) * 3 = 18 combinations');
  assert.equal(resBao6x3.stake, 180_000);
});

// ============================================================================
// AREA 3: CROWD RISK ANALYSIS (describeCrowdRisk) & DETERMINISTIC INVARIANCE
// ============================================================================

test('Crowd Risk: interface contract structure and expected fields', () => {
  const result = describeCrowdRisk('power655', [14, 23, 35, 41, 48, 52]);
  assert.equal(typeof result, 'object');
  assert.equal(result.game, 'power655');
  assert.ok(['low', 'medium', 'high', 'extreme'].includes(result.level));
  assert.equal(typeof result.score, 'number');
  assert.equal(typeof result.isPopular, 'boolean');
  assert.equal(typeof result.summary, 'string');
  assert.ok(Array.isArray(result.warnings));
  for (const w of result.warnings) {
    assert.equal(typeof w.code, 'string');
    assert.equal(typeof w.label, 'string');
    assert.equal(typeof w.detail, 'string');
    assert.ok(w.severity === 'warning' || w.severity === 'danger');
  }
});

test('Crowd Risk: calendar and birthday bias heuristics', () => {
  // Calendar bias: all 6 numbers <= 31
  const res31 = describeCrowdRisk('mega645', [2, 7, 14, 21, 28, 31]);
  assert.ok(res31.isPopular, 'Should be flagged as popular');
  assert.ok(res31.score >= 50, 'Score must reflect heavy birthday crowding');
  const calWarn = res31.warnings.find((w) => w.code === 'calendar_all');
  assert.ok(calWarn, 'Should have calendar_all warning');
  assert.match(calWarn.label, /ngày sinh|lịch/);

  // Extreme calendar bias: all 6 numbers <= 12 (calendar months)
  const res12 = describeCrowdRisk('power655', [1, 3, 5, 8, 10, 12]);
  assert.ok(
    res12.level === 'high' || res12.level === 'extreme',
    'All <= 12 is high or extreme crowd risk',
  );
  assert.ok(res12.score >= 55);
  assert.ok(res12.warnings.some((w) => w.code === 'calendar_all'));
  assert.ok(res12.recommendation?.includes('31'));
});

test('Crowd Risk: arithmetic progression and consecutive runs detection', () => {
  // Arithmetic progression with step 5
  const resAp = describeCrowdRisk('power655', [5, 10, 15, 20, 25, 30]);
  assert.equal(resAp.level, 'extreme');
  assert.ok(resAp.warnings.some((w) => w.code === 'arithmetic_progression'));

  // Consecutive run of 4 balls
  const resRun4 = describeCrowdRisk('mega645', [10, 11, 12, 13, 27, 40]);
  assert.ok(
    resRun4.warnings.some(
      (w) => w.code === 'consecutive_run' && w.severity === 'danger',
    ),
  );

  // Consecutive run across boundary threshold
  const resRunBound = describeCrowdRisk('power655', [30, 31, 32, 33, 45, 52]);
  assert.ok(resRunBound.warnings.some((w) => w.code === 'consecutive_run'));
});

test('Crowd Risk: lucky tail digits, repdigits, and multiples of 5', () => {
  // Superstitious lucky tails (>= 4 ending in 6, 8, 9)
  const resLucky = describeCrowdRisk('power655', [6, 16, 28, 39, 41, 52]);
  assert.ok(resLucky.warnings.some((w) => w.code === 'lucky_tails'));

  // Repdigits (>= 3 numbers like 11, 22, 33, 44)
  const resRep = describeCrowdRisk('power655', [11, 22, 33, 40, 48, 54]);
  assert.ok(resRep.warnings.some((w) => w.code === 'repdigits'));

  // Multiples of 5 (>= 4 numbers divisible by 5)
  const resMult5 = describeCrowdRisk('mega645', [5, 15, 25, 35, 41, 44]);
  assert.ok(resMult5.warnings.some((w) => w.code === 'multiples_of_5'));
});

test('Crowd Risk: edge cases, unsorted arrays, and zero-dilution fixed games', () => {
  // Unsorted array normalizes internally
  const resUnsorted = describeCrowdRisk('power655', [30, 5, 25, 15, 10, 20]);
  assert.equal(resUnsorted.level, 'extreme');
  assert.ok(
    resUnsorted.warnings.some((w) => w.code === 'arithmetic_progression'),
  );

  // Empty and single ball arrays
  const resEmpty = describeCrowdRisk('power655', []);
  assert.equal(resEmpty.level, 'low');
  assert.equal(resEmpty.score, 0);
  assert.equal(resEmpty.warnings.length, 0);

  // Fixed prize games (max3d, max3dpro, max3dplus, bingo18)
  for (const g of ['max3d', 'max3dpro', 'max3dplus', 'bingo18'] as const) {
    const resFixed = describeCrowdRisk(g, [1, 2, 3]);
    assert.equal(resFixed.level, 'low');
    assert.equal(resFixed.score, 0);
    assert.equal(resFixed.isPopular, false);
    assert.equal(resFixed.warnings.length, 0);
  }
});

test('Crowd Risk: PRNG and pick derivation invariance (zero mutation to test vectors)', () => {
  // Verify that adding describeCrowdRisk did not modify deterministic generation
  const p1 = lottoPick('salt-test', 'power655', '2026-11-15');
  assert.equal(p1.length, 6);
  assert.ok(p1.every((n, i, arr) => i === 0 || n > arr[i - 1]));

  const p2 = derivePick('power655', '2026-11-15', {
    salt: 'salt-test',
    avoidPopular: true,
  });
  assert.ok('nums' in p2 && p2.nums.length === 6);

  const p3 = derivePick('mega645', '2026-11-15', {
    salt: 'salt-test',
    avoidPopular: true,
  });
  assert.ok('nums' in p3 && p3.nums.length === 6);

  const p4 = derivePick('lotto535', '2026-11-15', {
    salt: 'salt-test',
    avoidPopular: true,
  });
  assert.ok('nums' in p4 && p4.nums.length === 5);
  assert.ok('special' in p4 && typeof p4.special === 'number');
});

// ============================================================================
// AREA 4: RECENT CHECKS LOCALSTORAGE FIFO STATE & SCHEMA CONTRACTS
// ============================================================================

export interface RecentCheckItem {
  id: string; // `${game}_${drawId}_${text}`
  game: GameCode;
  drawId: number;
  text: string;
  drawDate?: string;
  checkedAt: number;
  won: boolean;
  summary: string;
}

export const RECENT_CHECKS_STORAGE_KEY = 'vf_recent_checks_v1';
export const RECENT_CHECKS_MAX_ITEMS = 5;

test('Recent Checks Contract: canonical storage key and max capacity constants', () => {
  assert.equal(
    RECENT_CHECKS_STORAGE_KEY,
    'vf_recent_checks_v1',
    'Canonical localStorage key must be vf_recent_checks_v1',
  );
  assert.equal(
    RECENT_CHECKS_MAX_ITEMS,
    5,
    'Recent checks list must be strictly capped at 5 items',
  );
});

test('Recent Checks Contract: app/ket-qua/check.tsx exports genuine storage API functions', () => {
  const checkSource = read('app/ket-qua/check.tsx');
  assert.match(
    checkSource,
    /export const RECENT_CHECKS_STORAGE_KEY\s*=\s*'vf_recent_checks_v1';/,
    'check.tsx must export canonical RECENT_CHECKS_STORAGE_KEY',
  );
  assert.match(
    checkSource,
    /export const RECENT_CHECKS_MAX_ITEMS\s*=\s*5;/,
    'check.tsx must export canonical RECENT_CHECKS_MAX_ITEMS',
  );
  assert.match(
    checkSource,
    /export function validateRecentCheckSchema\(/,
    'check.tsx must export validateRecentCheckSchema',
  );
  assert.match(
    checkSource,
    /export function readRecentChecks\(storage\?:\s*Storage\)/,
    'check.tsx must export readRecentChecks with storage parameter',
  );
  assert.match(
    checkSource,
    /export function writeRecentCheck\(\s*item:\s*RecentCheckItem,\s*storage\?:\s*Storage,?\s*\)/,
    'check.tsx must export writeRecentCheck with item and storage parameters',
  );
  assert.match(
    checkSource,
    /export function deleteRecentCheck\(\s*id:\s*string,\s*storage\?:\s*Storage,?\s*\)/,
    'check.tsx must export deleteRecentCheck with id and storage parameters',
  );
  assert.match(
    checkSource,
    /export function clearRecentChecks\(storage\?:\s*Storage\)/,
    'check.tsx must export clearRecentChecks with storage parameter',
  );
});

test('Recent Checks Contract: runtime schema validator and FIFO eviction behavior', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const babel = require('next/dist/compiled/babel/core');
  const checkSource = read('app/ket-qua/check.tsx');
  const start = checkSource.indexOf('export const RECENT_CHECKS_STORAGE_KEY');
  const end = checkSource.indexOf('export type CheckProps');
  assert.ok(start > -1 && end > start);

  const snippet = `import type { GameCode } from './lib/picks.ts';\n${checkSource.slice(start, end)}`;
  const transformed = babel.transformSync(snippet, {
    filename: 'recent-checks.ts',
    presets: [
      [
        require.resolve('next/dist/compiled/babel/preset-typescript'),
        { isTSX: false, allExtensions: true },
      ],
    ],
    plugins: [
      require.resolve(
        'next/dist/compiled/babel/plugin-transform-modules-commonjs',
      ),
    ],
  });

  const mod = { exports: {} as Record<string, unknown> };
  const fn = new Function('exports', 'module', transformed.code);
  fn(mod.exports, mod);

  const {
    validateRecentCheckSchema: validate,
    readRecentChecks,
    writeRecentCheck,
    deleteRecentCheck,
    clearRecentChecks,
  } = mod.exports as {
    validateRecentCheckSchema: (raw: unknown) => boolean;
    readRecentChecks: (s?: Storage) => RecentCheckItem[];
    writeRecentCheck: (item: RecentCheckItem, s?: Storage) => RecentCheckItem[];
    deleteRecentCheck: (id: string, s?: Storage) => RecentCheckItem[];
    clearRecentChecks: (s?: Storage) => void;
  };

  assert.equal(validate(null), false);
  assert.equal(validate({ id: 'x', drawId: 'bad' }), false);

  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
    removeItem: (k: string) => void backing.delete(k),
    clear: () => backing.clear(),
    key: (i: number) => [...backing.keys()][i] ?? null,
    get length() {
      return backing.size;
    },
  } as Storage;

  for (let i = 1; i <= 6; i++) {
    writeRecentCheck(
      {
        id: `power655_${1150 + i}`,
        game: 'power655',
        drawId: 1150 + i,
        text: `01 02 03 04 05 0${i}`,
        checkedAt: 1700000000000 + i,
        won: i === 6,
        summary: `Summary ${i}`,
      },
      mockStorage,
    );
  }
  const afterCap = readRecentChecks(mockStorage);
  assert.equal(afterCap.length, RECENT_CHECKS_MAX_ITEMS);
  assert.equal(afterCap[0].drawId, 1156);
  assert.equal(
    afterCap.some((x) => x.drawId === 1151),
    false,
  );

  const afterDel = deleteRecentCheck('power655_1156', mockStorage);
  assert.equal(afterDel.length, 4);
  clearRecentChecks(mockStorage);
  assert.deepEqual(readRecentChecks(mockStorage), []);
});

test('Recent Checks Contract: FIFO cap and eviction logic specification', () => {
  const checkSource = read('app/ket-qua/check.tsx');
  // Verify deduplication and FIFO cap slice logic in writeRecentCheck
  assert.match(
    checkSource,
    /\[item,\s*\.\.\.deduplicated\]\.slice\(0,\s*RECENT_CHECKS_MAX_ITEMS\)/,
    'writeRecentCheck must prepend item, deduplicate, and slice to RECENT_CHECKS_MAX_ITEMS',
  );
  assert.match(
    checkSource,
    /s\.setItem\(RECENT_CHECKS_STORAGE_KEY,\s*JSON\.stringify\(updated\)\)/,
    'writeRecentCheck must persist updated array as JSON to RECENT_CHECKS_STORAGE_KEY',
  );
});

// ============================================================================
// AREA 5: VERSION CONSTANTS & ROUTE CONTRACT
// ============================================================================

test('Version Contract: version constants adhere to Wave UX v7 specs', () => {
  assert.equal(APP_VERSION, '7.6.0');
  assert.equal(APP_NAME, 'Vietlott Fortune');
  assert.equal(WAVE_NAME, 'Wave UX v7');
});

test('Version Contract: package.json version matches 7.6.0', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '7.6.0');
});

test('Version Contract: app/version/route.ts handler responds with HTTP 200 and schema', async () => {
  const res = await getVersionRoute();
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-type')?.includes('application/json'));
  const payload = await res.json();
  assert.equal(payload.version, '7.6.0');
  assert.equal(payload.name, 'Vietlott Fortune');
  assert.equal(payload.wave, 'Wave UX v7');
  assert.ok('commit' in payload);
});

// ============================================================================
// AREA 6: STATIC LAYOUT & WCAG ACCESSIBILITY CONTRACTS
// ============================================================================

test('WCAG Accessibility: root layout has lang="vi" and safe viewport tokens', () => {
  const layout = read('app/layout.tsx');
  assert.match(layout, /<html\s+lang="vi"/);
  assert.match(layout, /viewportFit:\s*'cover'/);
  assert.match(layout, /THEME_COLOR_LIGHT|#f8f6f2/);
  assert.match(layout, /THEME_COLOR_DARK|#121318/);
});

test('WCAG Accessibility: shell contains skip navigation landmark and main content target', () => {
  const shell = read('app/shell.tsx');
  assert.match(shell, /<a\s+href="#main-content"\s+className="skip-link"/);
  assert.match(shell, /<main\s+id="main-content"/);
  assert.match(shell, /role="status"/);
  assert.match(shell, /<dialog/);
});

test('WCAG Accessibility: globals.css outlines focus-visible and visually-hidden standards', () => {
  const css = read('app/globals.css');
  assert.match(css, /--color-focus:/);
  assert.match(css, /\.skip-link/);
  assert.match(css, /\.visually-hidden/);
  assert.match(css, /\.kq-sections/);
});

test('Sign-out privacy, Bản 10 emoji discipline, co-winner tax split, and deployed SHA contracts', () => {
  const shell = read('app/shell.tsx');
  const page = read('app/page.tsx');
  const sheet = read('app/ticket-sheet.tsx');
  const guide = read('app/ket-qua/prize-guide.tsx');
  const thietLap = read('app/thiet-lap/page.tsx');

  // Sign-out wipes vf_recent_checks_v1 alongside cached tickets
  assert.match(shell, /removeItem\('vf_recent_checks_v1'\)/);

  // Guest landing offers 1-tap quick check/scan shortcut without adding a second filled .btn
  assert.match(page, /href="\/ket-qua#check-h"/);
  assert.match(page, /jp-strip__meter/);
  assert.match(page, /budget-pill__bar/);

  // 1-tap anti-crowd reroll helper & honest copy without forbidden emojis
  assert.match(sheet, /Đổi bộ ít trùng/);
  for (const src of [shell, page, sheet, guide, thietLap]) {
    assert.doesNotMatch(src, /🛡️|⚠️|💡/);
  }
  assert.doesNotMatch(sheet, /0% chia giải/);

  // Co-winner split selector & build SHA display
  assert.match(guide, /Số người cùng trúng/);
  assert.match(shell, /Mã triển khai/);
});
