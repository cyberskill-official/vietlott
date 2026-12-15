import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { GET } from '../app/version/route.ts';
import type { Signal } from './app.ts';
import {
  derivePick,
  derivePickCandidates,
  describeCrowdRisk,
  type GameCode,
} from './picks.ts';
import { bingoSlotById, slotOf } from './schedule.ts';
import { APP_NAME, APP_VERSION, isNewBuild, WAVE_NAME } from './version.ts';

test('Wave UX v7: version constants and package.json parity', () => {
  assert.equal(APP_VERSION, '7.6.0');
  assert.equal(APP_NAME, 'Vietlott Fortune');
  assert.equal(WAVE_NAME, 'Wave UX v7');

  const pkg = JSON.parse(
    readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
  );
  assert.equal(pkg.version, '7.6.0');
});

test('Wave UX v7: /version route GET handler returns version, commit, name, and wave', async () => {
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, {
    version: '7.6.0',
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    name: 'Vietlott Fortune',
    wave: 'Wave UX v7',
  });
});

test('isNewBuild: commits decide when both known, version otherwise, junk never prompts', () => {
  const local = { version: '7.6.0', commit: 'abc1234' };
  assert.equal(
    isNewBuild(local, { version: '7.6.0', commit: 'abc1234def' }),
    false,
  );
  assert.equal(
    isNewBuild(local, { version: '7.6.0', commit: 'fff9999aaa' }),
    true,
  );
  assert.equal(
    isNewBuild(
      { version: '7.6.0', commit: null },
      { version: '7.6.0', commit: 'x1' },
    ),
    false,
  );
  assert.equal(
    isNewBuild(
      { version: '7.6.0', commit: null },
      { version: '7.7.0', commit: null },
    ),
    true,
  );
  assert.equal(isNewBuild(local, { version: '7.7.0', commit: null }), true);
  for (const junk of [
    null,
    undefined,
    'html',
    42,
    {},
    { version: '' },
    { version: 7 },
  ]) {
    assert.equal(isNewBuild(local, junk), false);
  }
});

test('describeCrowdRisk: fixed prize games (max3d, max3dplus, max3dpro, bingo18) have zero dilution risk', () => {
  const fixedGames = ['max3d', 'max3dplus', 'max3dpro', 'bingo18'] as const;
  for (const g of fixedGames) {
    const analysis = describeCrowdRisk(g, [1, 2, 3]);
    assert.equal(analysis.game, g);
    assert.equal(analysis.level, 'low');
    assert.equal(analysis.score, 0);
    assert.equal(analysis.isPopular, false);
    assert.equal(analysis.warnings.length, 0);
    assert.match(analysis.summary, /giải thưởng cố định/);
  }
});

test('describeCrowdRisk: edge cases (empty, single element, boundaries)', () => {
  const emptyAnalysis = describeCrowdRisk('power655', []);
  assert.equal(emptyAnalysis.level, 'low');
  assert.equal(emptyAnalysis.score, 0);
  assert.equal(emptyAnalysis.warnings.length, 0);

  const singleAnalysis = describeCrowdRisk('mega645', [15]);
  assert.equal(singleAnalysis.level, 'low');
  assert.equal(singleAnalysis.score, 0);
  assert.equal(singleAnalysis.warnings.length, 0);

  // Boundary numbers across games
  const boundaries55 = describeCrowdRisk('power655', [1, 15, 25, 35, 45, 55]);
  assert.ok(boundaries55.score >= 0);
  assert.equal(boundaries55.game, 'power655');

  const boundaries45 = describeCrowdRisk('mega645', [1, 10, 20, 30, 40, 45]);
  assert.ok(boundaries45.score >= 0);
  assert.equal(boundaries45.game, 'mega645');

  const boundaries35 = describeCrowdRisk('lotto535', [1, 8, 16, 24, 35]);
  assert.ok(boundaries35.score >= 0);
  assert.equal(boundaries35.game, 'lotto535');
});

test('describeCrowdRisk: calendar all <= 31 triggers high/extreme risk and calendar_all danger warning', () => {
  const res = describeCrowdRisk('power655', [3, 7, 14, 21, 28, 31]);
  assert.ok(
    res.level === 'high' || res.level === 'extreme',
    `Expected high or extreme, got ${res.level}`,
  );
  assert.equal(res.isPopular, true);
  const calWarn = res.warnings.find((w) => w.code === 'calendar_all');
  assert.ok(calWarn, 'Must contain calendar_all warning');
  assert.equal(calWarn.severity, 'danger');
  assert.match(calWarn.label, /ngày sinh/);
  assert.ok(res.recommendation?.includes('31'));

  // Lotto 5/35 calendar all <= 24
  const res535 = describeCrowdRisk('lotto535', [2, 5, 11, 19, 24]);
  assert.ok(res535.level === 'high' || res535.level === 'extreme');
  const cal535Warn = res535.warnings.find((w) => w.code === 'calendar_all');
  assert.ok(cal535Warn, 'Must contain calendar_all warning for 5/35');
});

test('describeCrowdRisk: arithmetic progressions [5, 10, 15, 20, 25, 30] triggers extreme risk and arithmetic warning', () => {
  const res = describeCrowdRisk('power655', [5, 10, 15, 20, 25, 30]);
  assert.equal(res.level, 'extreme');
  assert.equal(res.isPopular, true);
  const apWarn = res.warnings.find((w) => w.code === 'arithmetic_progression');
  assert.ok(apWarn, 'Must contain arithmetic_progression warning');
  assert.equal(apWarn.severity, 'danger');
  assert.match(apWarn.label, /Dãy số cách đều/);
  assert.doesNotMatch(apWarn.label, /Cấp số cộng/i);
  assert.doesNotMatch(apWarn.detail, /cấp số cộng/i);
  assert.ok(res.warnings.length >= 2, 'Should detect multiple crowd patterns');
});

test('describeCrowdRisk: consecutive runs [10, 11, 12, 13, 20, 35] triggers high risk and consecutive warning', () => {
  const res = describeCrowdRisk('power655', [10, 11, 12, 13, 20, 35]);
  assert.equal(res.level, 'high');
  assert.equal(res.isPopular, true);
  const runWarn = res.warnings.find((w) => w.code === 'consecutive_run');
  assert.ok(runWarn, 'Must contain consecutive_run warning');
  assert.equal(runWarn.severity, 'danger'); // run length 4 is danger
  assert.match(runWarn.label, /Dãy số liên tiếp/);

  // Run of 3 is warning severity
  const resRun3 = describeCrowdRisk('power655', [10, 11, 12, 22, 35, 48]);
  const run3Warn = resRun3.warnings.find((w) => w.code === 'consecutive_run');
  assert.ok(run3Warn);
  assert.equal(run3Warn.severity, 'warning');
});

test('describeCrowdRisk: slip grid lines with steps of 5, 4, 6 trigger grid_line warning', () => {
  // Step 5 (vertical column)
  const resStep5 = describeCrowdRisk('power655', [5, 10, 15, 23, 37, 48]);
  const grid5 = resStep5.warnings.find((w) => w.code === 'grid_line');
  assert.ok(grid5, 'Step 5 must trigger grid_line');
  assert.equal(grid5.severity, 'warning');
  assert.match(grid5.label, /Hàng thẳng/);

  // Step 4 (anti-diagonal)
  const resStep4 = describeCrowdRisk('power655', [4, 8, 12, 23, 37, 48]);
  const grid4 = resStep4.warnings.find((w) => w.code === 'grid_line');
  assert.ok(grid4, 'Step 4 must trigger grid_line');

  // Step 6 (diagonal)
  const resStep6 = describeCrowdRisk('power655', [1, 7, 13, 23, 37, 48]);
  const grid6 = resStep6.warnings.find((w) => w.code === 'grid_line');
  assert.ok(grid6, 'Step 6 must trigger grid_line');
});

test('describeCrowdRisk: superstitious lucky tails (6, 8, 9) and repdigits trigger appropriate warnings', () => {
  // Lucky tails: >= 4 numbers sharing 6, 8, 9
  const resLucky = describeCrowdRisk('power655', [6, 16, 28, 39, 42, 53]);
  const luckyWarn = resLucky.warnings.find((w) => w.code === 'lucky_tails');
  assert.ok(luckyWarn, 'Must trigger lucky_tails');
  assert.equal(luckyWarn.severity, 'warning');
  assert.match(luckyWarn.label, /Đuôi số may mắn/);

  // Repdigits: >= 3 numbers with repeated digits (11, 22, 33, 44, 55)
  const resRep = describeCrowdRisk('power655', [11, 22, 33, 38, 45, 52]);
  const repWarn = resRep.warnings.find((w) => w.code === 'repdigits');
  assert.ok(repWarn, 'Must trigger repdigits');
  assert.equal(repWarn.severity, 'warning');
  assert.match(repWarn.label, /Số kép/);

  // Multiples of 5: >= 4 divisible by 5
  const resMult5 = describeCrowdRisk('power655', [5, 15, 25, 35, 42, 53]);
  const mult5Warn = resMult5.warnings.find((w) => w.code === 'multiples_of_5');
  assert.ok(mult5Warn, 'Must trigger multiples_of_5');
});

test('describeCrowdRisk: tight cluster span and shared tail trigger tight_cluster warning', () => {
  // Tight cluster span (span <= 12)
  const resTight = describeCrowdRisk('mega645', [20, 22, 24, 26, 29, 31]);
  const tightWarn = resTight.warnings.find((w) => w.code === 'tight_cluster');
  assert.ok(tightWarn, 'Must trigger tight_cluster for span <= 12');

  // Shared tail: >= 4 numbers with same last digit
  const resTails = describeCrowdRisk('power655', [3, 13, 23, 33, 42, 51]);
  const sharedWarn = resTails.warnings.find((w) => w.code === 'tight_cluster');
  assert.ok(sharedWarn, 'Must trigger tight_cluster for shared last digit');
});

test('describeCrowdRisk: diverse/random picks produce low risk, 0 warnings, and isPopular === false', () => {
  const diverse = [3, 17, 28, 39, 44, 52];
  const res = describeCrowdRisk('power655', diverse);
  assert.equal(res.level, 'low');
  assert.equal(res.warnings.length, 0);
  assert.equal(res.isPopular, false);
  assert.ok(res.score < 25);
  assert.match(res.summary, /phân bổ tốt|độc lạ/);
});

test('candidatesFor[0].pick matches pickFor().pick bit-for-bit across non-split and split Lotto 5/35 and all games', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://127.0.0.1:54321';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'test-anon-key';
  const { candidatesFor, pickFor } = await import('./app.ts');
  const signal: Signal = {
    max3d: null,
    max3dpro: null,
    lotto535: {
      special: 1,
      ratio: 0.72,
      specials: [
        { special: 1, ratio: 0.72 },
        { special: 12, ratio: 0.81 },
        { special: 2, ratio: 0.85 },
        { special: 4, ratio: 0.89 },
        { special: 3, ratio: 0.92 },
      ],
    },
    lotto535Specials: [
      { special: 1, ratio: 0.72 },
      { special: 12, ratio: 0.81 },
      { special: 2, ratio: 0.85 },
      { special: 4, ratio: 0.89 },
      { special: 3, ratio: 0.92 },
    ],
    crowdWeights: { calendar: 1.4, pattern: 1.8 },
  };

  const salts = ['VF-2026', 'user-salt-alpha', 'user-salt-beta'];
  const dates = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'];
  const games: GameCode[] = [
    'power655',
    'mega645',
    'lotto535',
    'max3d',
    'max3dplus',
    'max3dpro',
    'bingo18',
  ];

  for (const salt of salts) {
    for (const date of dates) {
      for (const g of games) {
        const slot =
          g === 'bingo18' ? bingoSlotById(196422) : slotOf(g, date, 0);
        const opts = { salt, avoidPopular: true };
        const p = pickFor(g, slot, opts, signal);
        const cands = candidatesFor(g, slot, opts, signal);
        assert.ok(cands.length >= 1, `${g} must yield at least 1 candidate`);
        assert.deepEqual(
          cands[0].pick,
          p.pick,
          `${g} on ${date} (${salt}) non-split candidate[0] must equal pickFor()`,
        );
      }

      // Specifically verify Lotto 5/35 evening split vs non-split and unique special balls across candidates
      const nonSplit = slotOf('lotto535', date, 0);
      const nonSplitPick = pickFor(
        'lotto535',
        nonSplit,
        { salt, avoidPopular: true },
        signal,
      );
      const nonSplitCands = candidatesFor(
        'lotto535',
        nonSplit,
        { salt, avoidPopular: true },
        signal,
      );
      assert.deepEqual(nonSplitCands[0].pick, nonSplitPick.pick);
      const specialsSeen = nonSplitCands.map(
        (c) => (c.pick as { special: number }).special,
      );
      assert.equal(
        new Set(specialsSeen).size,
        specialsSeen.length,
        'Lotto 5/35 candidates must not duplicate special balls',
      );

      const splitSlot = { ...slotOf('lotto535', date, 1), split: true };
      const splitPick = pickFor(
        'lotto535',
        splitSlot,
        { salt, avoidPopular: true },
        signal,
      );
      const splitCands = candidatesFor(
        'lotto535',
        splitSlot,
        { salt, avoidPopular: true },
        signal,
      );
      assert.deepEqual(splitCands[0].pick, splitPick.pick);
    }
  }

  // Direct derivePickCandidates with explicit splitSpecials: null must match derivePick with specials: null
  const directKey = '2026-11-16';
  const expectedPrimary = derivePick('lotto535', directKey, {
    salt: 'VF-2026',
    avoidPopular: true,
    specials: null,
  });
  const directCands = derivePickCandidates('lotto535', directKey, {
    salt: 'VF-2026',
    avoidPopular: true,
    specials: signal.lotto535Specials,
    splitSpecials: null,
  });
  assert.deepEqual(directCands[0].pick, expectedPrimary);
});

test('per-user salt helpers, zero crowd-risk contradiction on recommended picks, and cross-user split dispersion', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://127.0.0.1:54321';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'test-anon-key';
  const {
    candidatesFor,
    generateUserSalt,
    isLegacySharedSalt,
    LEGACY_SHARED_SALT,
    pickFor,
  } = await import('./app.ts');

  assert.equal(isLegacySharedSalt(LEGACY_SHARED_SALT), true);
  assert.equal(isLegacySharedSalt(''), true);
  assert.equal(isLegacySharedSalt(null), true);

  const generated = new Set<string>();
  for (let i = 0; i < 128; i++) {
    const s = generateUserSalt();
    assert.match(s, /^VF-[0-9A-F]{8}$/);
    assert.equal(isLegacySharedSalt(s), false);
    generated.add(s);
  }
  assert.ok(generated.size >= 126, 'Generated user salts must be random');

  const signal: Signal = {
    max3d: null,
    max3dpro: null,
    lotto535: {
      special: 1,
      ratio: 0.72,
      specials: [
        { special: 1, ratio: 0.72 },
        { special: 12, ratio: 0.78 },
        { special: 2, ratio: 0.85 },
        { special: 4, ratio: 0.91 },
        { special: 3, ratio: 0.95 },
      ],
    },
    lotto535Specials: [
      { special: 1, ratio: 0.72 },
      { special: 12, ratio: 0.78 },
      { special: 2, ratio: 0.85 },
      { special: 4, ratio: 0.91 },
      { special: 3, ratio: 0.95 },
    ],
    crowdWeights: null,
  };

  // 1. Zero describeCrowdRisk().isPopular self-contradictions across primary + candidate picks (even when crowdWeights is null)
  for (let i = 0; i < 120; i++) {
    const salt = `VF-AUDIT-${i}`;
    const date = `2026-11-${String((i % 28) + 1).padStart(2, '0')}`;
    for (const g of ['power655', 'mega645', 'lotto535'] as const) {
      const slot = slotOf(g, date, 0);
      const cands = candidatesFor(
        g,
        slot,
        { salt, avoidPopular: true },
        signal,
      );
      for (const c of cands) {
        if ('nums' in c.pick) {
          const risk = describeCrowdRisk(g, c.pick.nums);
          assert.equal(
            risk.isPopular,
            false,
            `${g} candidate [${c.pick.nums.join(',')}] for ${salt} must not trigger crowd risk (${risk.warnings.map((w) => w.code).join(',')})`,
          );
        }
      }
    }
  }

  // 2. Cross-user Lotto 5/35 split dispersion: small-batch players (splitTickets = 2) disperse across multiple under-picked specials
  const splitSlot = { ...slotOf('lotto535', '2026-11-20', 1), split: true };
  const chosenSpecials = new Set<number>();
  for (let i = 0; i < 48; i++) {
    const salt = `VF-PLAYER-${i}`;
    const opts = {
      salt,
      avoidPopular: true,
      plan: { lotto535: { on: true, target: null, splitTickets: 2 } },
    };
    const p = pickFor('lotto535', splitSlot, opts, signal);
    const cands = candidatesFor('lotto535', splitSlot, opts, signal);
    assert.deepEqual(cands[0].pick, p.pick);
    if ('special' in p.pick && p.pick.special != null) {
      chosenSpecials.add(p.pick.special);
    }
  }
  assert.ok(
    chosenSpecials.size >= 3,
    `Expected split-day specials across 48 users to disperse across >= 3 under-picked balls, got ${[...chosenSpecials].join(',')}`,
  );
});

test('Usability audit upgrades: describeBaoMode, expectedBaoStake, uiGameOptionLabel, and SMS carrier noise resilience', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x';
  const {
    describeBaoMode,
    expectedBaoStake,
    parsePicks,
    parseSystemPick,
    stripSmsCarrierNoise,
    uiGameOptionLabel,
  } = await import('./app.ts');

  // 1. Bao 5 & system bet explanations and expected stakes
  assert.equal(expectedBaoStake('power655', 'single'), null);
  assert.equal(expectedBaoStake('power655', 5), 500_000);
  assert.equal(expectedBaoStake('mega645', 5), 400_000);
  assert.equal(expectedBaoStake('power655', 7), 70_000);
  assert.equal(expectedBaoStake('lotto535', 'db', 3), 30_000);
  assert.equal(expectedBaoStake('lotto535', 6, 2), 120_000);

  const p655Bao5 = describeBaoMode('power655', 5);
  assert.match(p655Bao5, /50 số còn lại/);
  assert.match(p655Bao5, /500\.000\s*đ/);

  const m645Bao5 = describeBaoMode('mega645', 5);
  assert.match(m645Bao5, /40 số còn lại/);
  assert.match(m645Bao5, /400\.000\s*đ/);

  const l535Db = describeBaoMode('lotto535', 'db', 4);
  assert.match(l535Db, /40\.000\s*đ/);

  // 2. Max 3D+ selector discoverability
  assert.equal(uiGameOptionLabel('max3d'), 'Max 3D, 3D+');
  assert.equal(uiGameOptionLabel('max3dpro'), 'Max 3D Pro');
  assert.equal(uiGameOptionLabel('power655'), 'Power 6/55');

  // 3. SMS carrier promo/hotline noise resilience (Persona P05)
  const noisySms = [
    '[QC] Viettel tang 20% gia tri the nap hom nay',
    'Vietlott SMS: Mega 6/45 Ky #01586 ngay 15/11/2026',
    'A: 03 11 19 27 38 44',
    'Gia ve: 10.000d. Chuc quy khach may man! Tong dai CSKH 1900558889',
  ].join('\n');
  assert.ok(!stripSmsCarrierNoise(noisySms).includes('1900558889'));
  assert.deepEqual(parsePicks('mega645', noisySms), [
    { nums: [3, 11, 19, 27, 38, 44] },
  ]);

  const noisyBaoSms = [
    '[QC] Khuyen mai 50% goi data 4G',
    'Power 6/55 Ky #01421 Bao 7',
    '04 11 19 25 33 41 52',
    'Lien he hotline 18001090',
  ].join('\n');
  const sysRes = parseSystemPick('power655', noisyBaoSms);
  assert.ok(sysRes?.ok);
  assert.equal(sysRes.pick.game, 'power655');
  assert.deepEqual(sysRes.pick.nums, [4, 11, 19, 25, 33, 41, 52]);

  // Genuine malformed ticket lines inside an SMS are NEVER silently dropped
  const badLineSms = [
    'Mega 6/45 Ky #01586',
    'A: 03 11 19 27 38 44',
    'B: 03 11 19 27 38 99',
  ].join('\n');
  assert.equal(parsePicks('mega645', badLineSms), null);
});

test('Usability audit static contracts: plain Vietnamese, co-located budget override, role clarity, and dark-mode tokens', () => {
  const root = process.cwd();
  const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

  const sheet = read('app/ticket-sheet.tsx');
  const check = read('app/ket-qua/check.tsx');
  const guide = read('app/ket-qua/prize-guide.tsx');
  const nhom = read('app/nhom/page.tsx');
  const page = read('app/page.tsx');
  const pwa = read('app/pwa-prompt-card.tsx');
  const css = read('app/globals.css');

  // Misleading "Vé Bao chọn nhiều số hơn một vé thường" removed
  assert.doesNotMatch(sheet, /Vé Bao chọn nhiều số hơn một vé thường/);
  assert.match(sheet, /budget-override/);
  assert.match(sheet, /canvasToOcrFile/);
  assert.match(check, /canvasToOcrFile/);

  // English finance/math jargon removed from PrizeGuide
  assert.doesNotMatch(guide, /\(Gross\)|\(Net\)|ROI:|C\(m,\s*j\)/);
  assert.doesNotMatch(guide, /--color-danger/);

  // Group share route hidden behind 404 & Split Day source-of-funds transparency
  assert.match(nhom, /notFound/);
  assert.match(page, /phần tiền vượt 12 tỷ được chia cộng/);
  assert.match(page, /Bấm nhầm\?/);

  // Tab naming & dark-mode token purity
  assert.doesNotMatch(pwa, /mục Thiết lập/);
  assert.doesNotMatch(css, /#fee2e2|#991b1b|#fecaca/);
});

test('v7.3.0 functional & usability fixes: feePct sync, SMS vs paper claim steps, dynamic Bao howToSteps, adaptPickTextForGame, memory chunking, and cover-crop math', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x';
  const {
    adaptPickTextForGame,
    chunkPickForMemory,
    claims,
    computeCoverCropRect,
    FEE_PREF_STORAGE_KEY,
    howToSteps,
    lastPaidByMomo,
    recordFeePreference,
  } = await import('./app.ts');
  const { DEFAULT_PLAN } = await import('./planner.ts');

  // 1. FB-02: lastPaidByMomo honors plan.feePct for 0-ticket users & recordFeePreference override
  const mockStore = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: {
      getItem: (k: string) => mockStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mockStore.set(k, v);
      },
      removeItem: (k: string) => {
        mockStore.delete(k);
      },
    },
  });
  try {
    const baseSettings = {
      salt: 'VF-2026',
      budget: 500_000,
      buyTime: '17:30',
      avoidPopular: true,
      startDate: '2026-11-01',
      email: null,
      pauseUntil: null,
      feePct: 3,
      plan: DEFAULT_PLAN,
    };
    const zeroTicketCtx = {
      user: { id: 'u1', email: 'a@b.c' },
      settings: baseSettings,
      history: [],
      tickets: [],
      favorites: [],
      settlements: {},
      jackpots: null,
      last: {},
      lastSync: null,
      signals: {},
    } as unknown as Parameters<typeof lastPaidByMomo>[0];
    assert.equal(
      lastPaidByMomo(zeroTicketCtx),
      true,
      '0-ticket user with plan.feePct = 3 defaults to MoMo +3%',
    );

    const oldMomoTicketCtx = {
      ...zeroTicketCtx,
      settings: { ...baseSettings, plan: { ...DEFAULT_PLAN, feePct: 0 } },
      tickets: [
        {
          id: 't1',
          fee: 300,
          confirmed_at: '2026-11-10T01:00:00.000Z',
        },
      ],
    } as unknown as Parameters<typeof lastPaidByMomo>[0];
    recordFeePreference(0);
    assert.ok(mockStore.has(FEE_PREF_STORAGE_KEY));
    assert.equal(
      lastPaidByMomo(oldMomoTicketCtx),
      false,
      'Saving 0% fee preference overrides older MoMo ticket',
    );
  } finally {
    if (prevDesc) {
      Object.defineProperty(globalThis, 'localStorage', prevDesc);
    } else {
      delete g.localStorage;
    }
  }

  // 2. FB-03: claims() distinguishes Vietlott SMS auto-credit vs paper agency tickets for <= 10M prizes
  const nowMs = Date.parse('2026-11-15T12:00:00+07:00');
  const claimCtx = {
    tickets: [
      {
        id: 't_sms',
        game: 'mega645',
        draw_key: '2026-11-13',
        draw_date: '2026-11-13',
        draw_ti: 0,
        draw_id: 1585,
        draw_at: '2026-11-13T11:00:00.000Z',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        method: 'Dán SMS',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-11-13T08:00:00.000Z',
        actual_won: null,
        note: 'Mua qua Vietlott SMS',
      },
      {
        id: 't_paper',
        game: 'mega645',
        draw_key: '2026-11-13#2',
        draw_date: '2026-11-13',
        draw_ti: 0,
        draw_id: 1585,
        draw_at: '2026-11-13T11:00:00.000Z',
        pick: { nums: [7, 8, 9, 10, 11, 12] },
        method: 'Quét ảnh vé',
        stake: 10_000,
        fee: 0,
        confirmed_at: '2026-11-13T08:00:00.000Z',
        actual_won: null,
        note: null,
      },
    ],
    settlements: {
      t_sms: {
        status: 'settled',
        prize_label: 'Giải Ba',
        prize_before_tax: 300_000,
        prize_after_tax: 300_000,
        prize_rule: 300_000,
      },
      t_paper: {
        status: 'settled',
        prize_label: 'Giải Ba',
        prize_before_tax: 300_000,
        prize_after_tax: 300_000,
        prize_rule: 300_000,
      },
    },
  } as unknown as Parameters<typeof claims>[0];
  const claimList = claims(claimCtx, nowMs);
  const smsClaim = claimList.find((c) => c.t.id === 't_sms');
  const paperClaim = claimList.find((c) => c.t.id === 't_paper');
  assert.ok(smsClaim && paperClaim);
  assert.match(smsClaim.steps[0], /tự chuyển vào tài khoản nhận thưởng/);
  assert.match(paperClaim.steps[0], /đại lý Vietlott/);

  // 3. FB-04: howToSteps dynamic Vé Bao stake & computeCoverCropRect object-fit: cover math
  const baoSteps = howToSteps({
    game: 'power655',
    slot: {
      game: 'power655',
      key: '2026-11-14',
      date: '2026-11-14',
      ti: 0,
      closeAt: 0,
      drawAt: Date.parse('2026-11-14T11:00:00Z'),
      expectedId: 1424,
    },
    pick: { nums: [1, 2, 3, 4, 5, 6, 7, 8], bao: 8 },
  });
  assert.match(baoSteps[2].text, /280\.000\s*đ/);
  assert.match(baoSteps[2].text, /28 bộ/);

  // Portrait 9:16 video (1080×1920) inside 300×400 (3:4) stage with guide inset 10% top (40px), 6% left (18px), 88% w (264px), 80% h (320px)
  const crop = computeCoverCropRect(1080, 1920, 300, 400, {
    left: 18,
    top: 40,
    width: 264,
    height: 320,
  });
  // Scale = max(300/1080, 400/1920) = 300/1080 = 0.27778 -> dispH = 1920 * (300/1080) = 533.33, offY = (533.33 - 400)/2 = 66.67 -> sy = (66.67 + 40) / (300/1080) = 384
  assert.equal(crop.sx, Math.round(0.06 * 1080));
  assert.equal(crop.sw, Math.round(0.88 * 1080));
  assert.equal(crop.sy, 384);
  assert.equal(crop.sh, 1152);

  // 4. UX-05: adaptPickTextForGame preserves numbers across compatible games & reports out-of-range
  assert.deepEqual(adaptPickTextForGame('123 456', 'max3dplus', 'max3d'), {
    text: '123',
    outOfRange: [],
  });
  assert.deepEqual(
    adaptPickTextForGame('123 456', 'max3dplus', 'max3d', { multiLine: true }),
    { text: '123 ; 456', outOfRange: [] },
  );
  assert.deepEqual(
    adaptPickTextForGame('03 14 22 35 44 53', 'power655', 'mega645'),
    { text: '03 14 22 35 44 53', outOfRange: [53] },
  );
  assert.deepEqual(
    adaptPickTextForGame('02 09 17 25 33 / 08', 'lotto535', 'mega645'),
    { text: '02 09 17 25 33', outOfRange: [] },
  );

  // 5. UX-07: chunkPickForMemory formats scannable triplets/pairs
  assert.equal(
    chunkPickForMemory({ nums: [3, 14, 22, 35, 44, 53] }),
    '03 14 22  ·  35 44 53',
  );
  assert.equal(
    chunkPickForMemory({ nums: [2, 9, 17, 25, 33], special: 8 }),
    '02 09 17  ·  25 33  ·  ĐB 08',
  );

  // 6. Static UX contracts across updated app surfaces
  const root = process.cwd();
  const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
  const page = read('app/page.tsx');
  const mine = read('app/ket-qua/mine.tsx');
  const thietLap = read('app/thiet-lap/page.tsx');
  const phuongPhap = read('app/phuong-phap/page.tsx');

  assert.match(page, /Tôi đã mua Lần/);
  assert.match(page, /nơi này không bán vé/);
  assert.doesNotMatch(mine, /confirm\(/);
  assert.match(mine, /Ghi cho kỳ tới/);
  assert.match(thietLap, /chưa bật thông báo nhắc/);
  assert.doesNotMatch(
    phuongPhap,
    /Tái hiện thực nghiệm nhân quả|Kiểm định trượt ngoài mẫu/,
  );
});
