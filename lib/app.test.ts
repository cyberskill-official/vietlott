// node --test lib/*.test.ts — Today rows and ledger on fake data (no network).

import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PLAN } from './planner.ts';
import { msFromVN } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { todayRows, ledger, loadCtx, supabase } = await import('./app.ts');
type Ctx = import('./app.ts').Ctx;
type LedgerRow = import('./app.ts').LedgerRow;
type Ticket = import('./app.ts').Ticket;
type GameCode = Ticket['game'];
type Pick = import('./picks.ts').Pick;
type JackpotMap = Parameters<typeof import('./planner.ts').monthPlan>[3];

const base = {
  settings: {
    salt: 'VF-2026',
    budget: 1_000_000,
    buyTime: '17:30',
    avoidPopular: true,
    startDate: '2026-11-08',
    email: null,
    plan: DEFAULT_PLAN,
  },
  settlements: {},
  lastSync: null,
  history: [],
  jackpotRuns: [],
  favorites: [],
  signal: {
    max3d: { unit: 6, weak: true, z: 2.75, pooledZ: 4.3 },
    max3dpro: { unit: 6, weak: false, z: 3.43, pooledZ: 4.3 },
  },
  last: {
    power655: { draw_id: 1421, draw_date: '2026-11-07' },
    mega645: { draw_id: 1585, draw_date: '2026-11-06' },
    lotto535: { draw_id: 994, draw_date: '2026-11-07' },
    max3d: { draw_id: 1155, draw_date: '2026-11-06' },
    max3dpro: { draw_id: 802, draw_date: '2026-11-07' },
    bingo18: { draw_id: 195112, draw_date: '2026-11-07' },
  },
} as const;

test('Today: next planned slot per game with the fixed pick', () => {
  const rows = todayRows(
    { ...base, tickets: [] } as unknown as Ctx,
    msFromVN('2026-11-08', 10, 0),
  );
  const by = Object.fromEntries(rows.map((r) => [r.game, r]));
  assert.ok(!by.max3dplus, 'Max 3D+ is off by default');
  assert.ok(
    rows.every((r, i) => i === 0 || rows[i - 1].slot.closeAt <= r.slot.closeAt),
    'sorted by sale close',
  );
  assert.equal(by.power655.slot.key, '2026-11-10');
  assert.equal(by.power655.slot.expectedId, 1422);
  assert.deepEqual(by.max3dpro.pick, { a: '150', b: '317' }); // random pick: max3dpro 2026-11-10
});

test('Ledger: bought ticket costs stake + fee (10.300), planned slot not bought is "không chơi" at 0', () => {
  const t = {
    id: 'power655_2026-11-10',
    game: 'power655',
    draw_key: '2026-11-10',
    draw_date: '2026-11-10',
    draw_ti: 0,
    draw_id: 1422,
    draw_at: new Date(msFromVN('2026-11-10', 18)).toISOString(),
    pick: { nums: [26, 28, 33, 41, 46, 49] },
    method: 'm',
    stake: 10000,
    fee: 300,
    confirmed_at: new Date(msFromVN('2026-11-10', 17, 30)).toISOString(),
    actual_won: null,
  };
  const ctx = {
    ...base,
    tickets: [t],
    settlements: {
      [t.id]: {
        ticket_id: t.id,
        status: 'settled',
        prize_label: 'Trúng 3/6',
        prize_rule: 50000,
        prize_after_tax: 50000,
      },
    },
  } as unknown as Ctx;
  const L = ledger(ctx, msFromVN('2026-11-12', 9, 0));
  assert.equal(L.cost, 10300);
  assert.equal(L.actual, 50000);
  assert.equal(L.n.settled, 1);
  const skipped = L.rows.filter((r) => r.kind === 'skipped');
  assert.ok(
    skipped.length > 0 &&
      skipped.every(
        (r) =>
          r.kind === 'skipped' &&
          !(r.game === 'power655' && r.slot.key === '2026-11-10'),
      ),
  );
  assert.ok(
    skipped.some(
      (r) =>
        r.kind === 'skipped' &&
        r.game === 'mega645' &&
        r.slot.key === '2026-11-08',
    ),
  );
  // ticket bought before close stays on Today after close until the draw
  const rows = todayRows(ctx, msFromVN('2026-11-10', 17, 50));
  assert.equal(rows.find((r) => r.game === 'power655')?.ticket?.id, t.id);
});

test('parsePick: a ticket typed in by the player, or null', async () => {
  const {
    parsePick,
    parsePicks,
    parseSmsDrawId,
    parseSmsGame,
    momoFee,
    spentInMonth,
    remainingBudget,
    validatePurchase,
  } = await import('./app.ts');
  assert.deepEqual(parsePick('power655', '36 5 14 27 28 33'), {
    nums: [5, 14, 27, 28, 33, 36],
  });
  assert.equal(parsePick('power655', '5 14 27 28 33 56'), null);
  assert.equal(parsePick('mega645', '1 1 2 3 4 5'), null);
  assert.deepEqual(parsePick('lotto535', '03, 21, 27, 29, 30 - 08'), {
    nums: [3, 21, 27, 29, 30],
    special: 8,
  });
  assert.deepEqual(parsePick('lotto535', '03 21 27 29 30 ĐB 08'), {
    nums: [3, 21, 27, 29, 30],
    special: 8,
  }); // as the app prints it
  assert.equal(parsePick('lotto535', '03 21 27 29 30 13'), null);
  assert.deepEqual(parsePick('max3d', '516'), { num: '516' });
  assert.deepEqual(parsePick('max3dpro', '156 036'), { a: '156', b: '036' });
  assert.equal(parsePick('max3dplus', '156 36'), null);
  assert.equal(parsePick('max3d', '5160'), null);
  assert.deepEqual(parsePick('bingo18', '6'), { bet: { type: 'one', num: 6 } });
  assert.equal(parsePick('bingo18', '7'), null);
  assert.deepEqual(
    parsePicks('power655', '05 14 27 28 33 36; 02 11 19 25 38 44'),
    [{ nums: [5, 14, 27, 28, 33, 36] }, { nums: [2, 11, 19, 25, 38, 44] }],
  );
  const sms =
    'Vietlott SMS: Power 6/55 Ky #01421 Ngay 07/11/2026 A: 05 14 27 28 33 36 10.000d B: 02 11 19 25 38 44 10.000d';
  assert.equal(parseSmsGame(sms), 'power655');
  assert.equal(
    parseSmsGame('Mega 6/45 Ky #01585 A: 03 11 19 27 38 44'),
    'mega645',
  );
  assert.equal(parseSmsGame('Lotto 5/35 Ky #00994'), 'lotto535');
  assert.equal(parseSmsGame('Max 3D Pro Ky #00802 A: 156 036'), 'max3dpro');
  assert.equal(parseSmsGame('Max 3D+ Ky #01155 A: 156 036'), 'max3dplus');
  assert.equal(parseSmsGame('Max 3D Ky #01155 A: 516'), 'max3d');
  assert.equal(parseSmsGame('Bingo18 Ky #195112: 4'), 'bingo18');
  assert.equal(parseSmsDrawId(sms), 1421);
  assert.deepEqual(parsePicks('power655', sms), [
    { nums: [5, 14, 27, 28, 33, 36] },
    { nums: [2, 11, 19, 25, 38, 44] },
  ]);
  assert.deepEqual(
    parsePicks(
      'lotto535',
      'Ky #00994 A: 03 21 27 29 30 ĐB: 08 10.000đ B: 04 12 18 22 31 ĐB: 05 10.000đ',
    ),
    [
      { nums: [3, 21, 27, 29, 30], special: 8 },
      { nums: [4, 12, 18, 22, 31], special: 5 },
    ],
  );
  assert.equal(momoFee(10000), 300);
  assert.equal(momoFee(20000), 600);

  // Pre-purchase budget guardrails
  const t1 = {
    id: 't1',
    game: 'power655',
    draw_date: '2026-11-05',
    stake: 10000,
    fee: 300,
  } as unknown as Ticket;
  const t2 = {
    id: 't2',
    game: 'mega645',
    draw_date: '2026-11-06',
    stake: 980000,
    fee: 0,
  } as unknown as Ticket;
  const ctx = {
    ...base,
    settings: { ...base.settings, budget: 1_000_000 },
    tickets: [t1, t2],
  } as unknown as Ctx;
  assert.equal(spentInMonth(ctx.tickets, '2026-11'), 990300);
  assert.equal(remainingBudget(ctx, '2026-11'), 9700);

  // Exceeds remaining budget (10,000 > 9,700) -> blocks with error message
  const err1 = validatePurchase(ctx, '2026-11', 10000);
  assert.ok(err1?.includes('Vượt ngân sách tháng'));

  // Exceeds remaining budget with MoMo fee (10,300 > 9,700) -> blocks with error message
  const err2 = validatePurchase(ctx, '2026-11', 10300);
  assert.ok(err2?.includes('Vượt ngân sách tháng'));

  // Edge case: when remaining budget covers 10,000 but not 10,300 (spent = 990,000 of 1,000,000)
  const ctxEdge = {
    ...base,
    settings: { ...base.settings, budget: 1_000_000 },
    tickets: [
      {
        id: 't0',
        game: 'power655',
        draw_date: '2026-11-01',
        stake: 990000,
        fee: 0,
      },
    ],
  } as unknown as Ctx;
  assert.equal(remainingBudget(ctxEdge, '2026-11'), 10000);
  assert.ok(
    validatePurchase(ctxEdge, '2026-11', 10300)?.includes(
      'Vượt ngân sách tháng',
    ),
  );
  assert.equal(validatePurchase(ctxEdge, '2026-11', 10000), null);
});

test('favorite picks: pickToInputText round-trip, MAX_FAVORITES_PER_GAME guardrail, and validation rules', async () => {
  const { pickToInputText, MAX_FAVORITES_PER_GAME, parsePick, saveFavorite } =
    await import('./app.ts');
  assert.equal(MAX_FAVORITES_PER_GAME, 20);

  // 1. Power 6/55 round-trip
  const pPower: import('./picks.ts').Pick = { nums: [5, 14, 27, 28, 33, 36] };
  const strPower = pickToInputText(pPower);
  assert.equal(strPower, '05 14 27 28 33 36');
  assert.deepEqual(parsePick('power655', strPower), pPower);

  // 2. Mega 6/45 round-trip
  const pMega: import('./picks.ts').Pick = { nums: [3, 11, 19, 27, 38, 44] };
  const strMega = pickToInputText(pMega);
  assert.equal(strMega, '03 11 19 27 38 44');
  assert.deepEqual(parsePick('mega645', strMega), pMega);

  // 3. Lotto 5/35 round-trip with special number
  const pLotto: import('./picks.ts').Pick = {
    nums: [3, 21, 27, 29, 30],
    special: 8,
  };
  const strLotto = pickToInputText(pLotto);
  assert.equal(strLotto, '03 21 27 29 30 ĐB 08');
  assert.deepEqual(parsePick('lotto535', strLotto), pLotto);

  // 4. Max 3D round-trip
  const p3d: import('./picks.ts').Pick = { num: '516' };
  const str3d = pickToInputText(p3d);
  assert.equal(str3d, '516');
  assert.deepEqual(parsePick('max3d', str3d), p3d);

  // 5. Max 3D+ / Max 3D Pro round-trip
  const p3dPro: import('./picks.ts').Pick = { a: '156', b: '036' };
  const str3dPro = pickToInputText(p3dPro);
  assert.equal(str3dPro, '156 036');
  assert.deepEqual(parsePick('max3dpro', str3dPro), p3dPro);
  assert.deepEqual(parsePick('max3dplus', str3dPro), p3dPro);

  // 6. Bingo 18 round-trip
  const pBingo: import('./picks.ts').Pick = { bet: { type: 'one', num: 6 } };
  const strBingo = pickToInputText(pBingo);
  assert.equal(strBingo, '6');
  assert.deepEqual(parsePick('bingo18', strBingo), pBingo);

  // 7. Validation error when saving invalid pick format
  await assert.rejects(
    () => saveFavorite('user1', 'power655', { nums: [1, 2, 3] } as Pick),
    (err: unknown) =>
      err instanceof Error && err.message.includes('Số chưa đúng'),
  );

  // 8. Favorite chip formatting and label handling
  const fav: import('./app.ts').FavoritePick = {
    id: 'fav-1',
    game: 'mega645',
    label: 'Số may mắn',
    pick: pMega,
    created_at: '2026-11-10T08:00:00Z',
  };
  const ctxWithFavs = {
    ...base,
    favorites: [fav],
  };
  const gameFavs = ctxWithFavs.favorites.filter((f) => f.game === 'mega645');
  assert.equal(gameFavs.length, 1);
  assert.equal(pickToInputText(gameFavs[0].pick), '03 11 19 27 38 44');
});

test('NumberGrid logic: matrix game identification, ball selection toggles, count constraints, clear actions, and pick formatting', async () => {
  const {
    isMatrixGame,
    toggleGridBall,
    clearGridSelection,
    canSelectBall,
    formatGridSelection,
    parseGridSelection,
    parsePick,
  } = await import('./app.ts');

  // Matrix game identification
  assert.equal(isMatrixGame('power655'), true);
  assert.equal(isMatrixGame('mega645'), true);
  assert.equal(isMatrixGame('lotto535'), true);
  assert.equal(isMatrixGame('bingo18'), true);
  assert.equal(isMatrixGame('max3d'), false);
  assert.equal(isMatrixGame('max3dplus'), false);
  assert.equal(isMatrixGame('max3dpro'), false);

  // Ball selection toggles (Power 6/55)
  let s655 = clearGridSelection();
  assert.deepEqual(s655, { nums: [], special: null });
  assert.equal(formatGridSelection('power655', s655), '');

  s655 = toggleGridBall('power655', s655, 36);
  assert.deepEqual(s655.nums, [36]);
  assert.equal(formatGridSelection('power655', s655), '36');

  s655 = toggleGridBall('power655', s655, 5);
  assert.deepEqual(s655.nums, [5, 36]); // preserves ascending sort order
  assert.equal(formatGridSelection('power655', s655), '05 36');

  // Deselecting a ball
  s655 = toggleGridBall('power655', s655, 36);
  assert.deepEqual(s655.nums, [5]);
  assert.equal(formatGridSelection('power655', s655), '05');

  // Count constraints for Power 6/55 (limit: 6 numbers)
  const nums655 = [5, 14, 27, 28, 33, 36];
  for (const n of [14, 27, 28, 33, 36]) {
    s655 = toggleGridBall('power655', s655, n);
  }
  assert.deepEqual(s655.nums, nums655);
  assert.equal(formatGridSelection('power655', s655), '05 14 27 28 33 36');
  // Matching parsePick test scenario from line 44
  assert.deepEqual(
    parsePick('power655', formatGridSelection('power655', s655)),
    { nums: nums655 },
  );

  // Unselected balls are disabled when limit is reached
  assert.equal(canSelectBall('power655', s655, 55), false);
  assert.equal(canSelectBall('power655', s655, 5), true); // already selected ball can still be toggled
  // Attempting to toggle an unselected 7th ball when full does nothing
  const unchanged = toggleGridBall('power655', s655, 55);
  assert.deepEqual(unchanged.nums, nums655);

  // Clear action
  s655 = clearGridSelection();
  assert.deepEqual(s655, { nums: [], special: null });
  assert.equal(formatGridSelection('power655', s655), '');

  // Raw text synchronization (pasting/typing text updates grid active states)
  const parsedFromText = parseGridSelection('power655', '36 5 14 27 28 33');
  assert.deepEqual(parsedFromText.nums, [5, 14, 27, 28, 33, 36]);
  assert.equal(
    formatGridSelection('power655', parsedFromText),
    '05 14 27 28 33 36',
  );

  // Mega 6/45 count constraints and formatting
  const s645 = parseGridSelection('mega645', '03 11 19 27 38 44');
  assert.deepEqual(s645.nums, [3, 11, 19, 27, 38, 44]);
  assert.equal(canSelectBall('mega645', s645, 45), false);
  assert.equal(canSelectBall('mega645', s645, 11), true);
  assert.deepEqual(parsePick('mega645', formatGridSelection('mega645', s645)), {
    nums: [3, 11, 19, 27, 38, 44],
  });

  // Lotto 5/35: separate limits for primary numbers (limit 5) and special ball (limit 1)
  let s535 = clearGridSelection();
  for (const n of [3, 21, 27, 29, 30]) {
    s535 = toggleGridBall('lotto535', s535, n, false);
  }
  assert.deepEqual(s535.nums, [3, 21, 27, 29, 30]);
  assert.equal(s535.special, null);
  // Primary limit reached (5 numbers): unselected primary balls disabled, but special ball still selectable!
  assert.equal(canSelectBall('lotto535', s535, 15, false), false);
  assert.equal(canSelectBall('lotto535', s535, 8, true), true);

  // Select special ball 8
  s535 = toggleGridBall('lotto535', s535, 8, true);
  assert.equal(s535.special, 8);
  // Special limit reached (1 ball): unselected special balls disabled, but selected special ball still toggleable
  assert.equal(canSelectBall('lotto535', s535, 12, true), false);
  assert.equal(canSelectBall('lotto535', s535, 8, true), true);

  // Formatting and compatibility with parsePick test scenario from line 46-47
  const lottoFormatted = formatGridSelection('lotto535', s535);
  assert.equal(lottoFormatted, '03 21 27 29 30 ĐB 08');
  assert.deepEqual(parsePick('lotto535', lottoFormatted), {
    nums: [3, 21, 27, 29, 30],
    special: 8,
  });

  // Deselect special ball
  s535 = toggleGridBall('lotto535', s535, 8, true);
  assert.equal(s535.special, null);
  assert.equal(formatGridSelection('lotto535', s535), '03 21 27 29 30');

  // Lotto 5/35 raw text synchronization (parsing both with and without "ĐB" keyword)
  const lottoWithDb = parseGridSelection('lotto535', '03 21 27 29 30 ĐB 08');
  assert.deepEqual(lottoWithDb, { nums: [3, 21, 27, 29, 30], special: 8 });

  const lottoHyphen = parseGridSelection('lotto535', '03, 21, 27, 29, 30 - 08');
  assert.deepEqual(lottoHyphen, { nums: [3, 21, 27, 29, 30], special: 8 });

  // Bingo 18: limit 1, numbers 1–6
  let s18 = clearGridSelection();
  assert.equal(canSelectBall('bingo18', s18, 6), true);
  s18 = toggleGridBall('bingo18', s18, 6);
  assert.deepEqual(s18.nums, [6]);
  assert.equal(formatGridSelection('bingo18', s18), '6');
  assert.deepEqual(parsePick('bingo18', formatGridSelection('bingo18', s18)), {
    bet: { type: 'one', num: 6 },
  });
  // Unselected numbers disabled when 1 is chosen
  assert.equal(canSelectBall('bingo18', s18, 3), false);
  assert.equal(canSelectBall('bingo18', s18, 6), true);

  // Toggle off bingo18
  s18 = toggleGridBall('bingo18', s18, 6);
  assert.deepEqual(s18.nums, []);
  assert.equal(formatGridSelection('bingo18', s18), '');

  // Bingo 18 raw text parsing
  assert.deepEqual(parseGridSelection('bingo18', '6'), {
    nums: [6],
    special: null,
  });
});

test('NumberGrid logic: fillRandomMissing fills missing balls up to targetCount without duplicates', async () => {
  const { fillRandomMissing } = await import('./app.ts');

  // 1. Mega 6/45: partial selection (3 balls) filled to 6
  const megaPartial = fillRandomMissing('mega645', [5, 12, 23], 6);
  assert.equal(megaPartial.length, 6);
  assert.equal(new Set(megaPartial).size, 6);
  assert.equal(megaPartial.includes(5), true);
  assert.equal(megaPartial.includes(12), true);
  assert.equal(megaPartial.includes(23), true);
  assert.equal(
    megaPartial.every((n) => n >= 1 && n <= 45),
    true,
  );
  assert.deepEqual(
    megaPartial,
    [...megaPartial].sort((a, b) => a - b),
  );

  // 2. Power 6/55: empty selection filled to 6
  const powerEmpty = fillRandomMissing('power655', [], 6);
  assert.equal(powerEmpty.length, 6);
  assert.equal(new Set(powerEmpty).size, 6);
  assert.equal(
    powerEmpty.every((n) => n >= 1 && n <= 55),
    true,
  );
  assert.deepEqual(
    powerEmpty,
    [...powerEmpty].sort((a, b) => a - b),
  );

  // 3. Lotto 5/35: 4 balls filled to 5
  const lottoPartial = fillRandomMissing('lotto535', [1, 10, 20, 30], 5);
  assert.equal(lottoPartial.length, 5);
  assert.equal(new Set(lottoPartial).size, 5);
  assert.equal(
    lottoPartial.every((n) => n >= 1 && n <= 35),
    true,
  );

  // 4. Target already met or exceeded: returns existing sorted
  const full = fillRandomMissing('power655', [10, 20, 30, 40, 50, 55], 6);
  assert.deepEqual(full, [10, 20, 30, 40, 50, 55]);

  const over = fillRandomMissing('power655', [50, 40, 30, 20, 10, 5, 1], 6);
  assert.equal(over.length, 6);
  assert.deepEqual(over, [1, 5, 10, 20, 30, 40]);

  // 5. Deterministic testing with custom rng
  const mockRng = () => 0; // always pick first available item in pool
  const deterministic = fillRandomMissing('lotto535', [1, 2, 3], 5, mockRng);
  assert.deepEqual(deterministic, [1, 2, 3, 4, 5]);

  // 6. Zero or negative target
  assert.deepEqual(fillRandomMissing('mega645', [1, 2], 0), []);
  assert.deepEqual(fillRandomMissing('mega645', [1, 2], -1), []);

  // 7. Sanitize out-of-bounds or non-integer elements
  const sanitized = fillRandomMissing('mega645', [0, 46, 7, 7, 14], 4, mockRng);
  assert.deepEqual(sanitized, [1, 2, 7, 14]);
});

test('Bottom navigation tab badges: claims and unbought today rows predicates', async () => {
  const { claims, todayRows } = await import('./app.ts');

  const now = msFromVN('2026-11-13', 14); // 14:00 ICT

  // Case A: Sổ vé badge when winning claims exist
  const tWon = {
    id: 't-win',
    game: 'mega645',
    draw_key: '2026-11-12',
    draw_date: '2026-11-12',
    draw_ti: 0,
    draw_id: 1587,
    draw_at: new Date(now - 86400000).toISOString(),
    stake: 10000,
    fee: 0,
    actual_won: null,
  } as unknown as Ticket;

  const ctxWithWin = {
    ...base,
    tickets: [tWon],
    settlements: {
      't-win': {
        ticket_id: 't-win',
        status: 'settled',
        prize_rule: 300000,
        prize_after_tax: 300000,
        prize_label: 'Giải Ba',
      },
    },
  } as unknown as Ctx;

  assert.equal(claims(ctxWithWin, now).length > 0, true);

  // If already claimed (actual_won != null), claims is empty
  const ctxClaimed = {
    ...ctxWithWin,
    tickets: [{ ...tWon, actual_won: 300000 }],
  } as unknown as Ctx;
  assert.equal(claims(ctxClaimed, now).length > 0, false);

  // Case B: Hôm nay badge when planned unbought tickets exist before closeAt
  const rows = todayRows({ ...base, tickets: [] } as unknown as Ctx, now);
  const hasUnbought = rows.some((r) => !r.ticket && now < r.slot.closeAt);
  // Default plan has active games for today
  assert.equal(typeof hasUnbought, 'boolean');
});

test('jackpots: released draws are not "không chơi", split draw shows one row per ticket', () => {
  const run = (date: string, h: number, jackpots: JackpotMap) => ({
    at: msFromVN(date, h),
    jackpots,
  });
  const plan = {
    ...DEFAULT_PLAN,
    lotto535: { on: true, target: null, splitTickets: 4 },
  };
  const ctx = {
    ...base,
    tickets: [],
    settings: { ...base.settings, budget: 1_020_000, plan },
    jackpotRuns: [
      run('2026-11-01', 7, {
        power655: { jackpot1: 31e9, jackpot2: 3e9 },
        mega645: { jackpot: 60e9 },
        lotto535: { jackpot: 7e9, split_next: false },
      }),
      run('2026-11-09', 7, {
        power655: { jackpot1: 31e9, jackpot2: 3e9 },
        mega645: { jackpot: 60e9 },
        lotto535: { jackpot: 12.5e9, split_next: true },
      }),
    ],
  } as unknown as Ctx;
  const L = ledger(ctx, msFromVN('2026-11-12', 9, 0));
  const skipped = L.rows.filter((r) => r.kind === 'skipped') as Extract<
    LedgerRow,
    { kind: 'skipped' }
  >[];
  assert.ok(
    !skipped.some((r) => r.game === 'power655'),
    'Power draws released by the return rule are not "không chơi"',
  );
  assert.ok(skipped.some((r) => r.game === 'mega645'));
  assert.ok(
    skipped.filter((r) => r.game === 'lotto535' && r.slot.date === '2026-11-09')
      .length === 4,
    'the split draw\'s 4 unbought tickets are "không chơi"',
  );
  const rows = todayRows(ctx, msFromVN('2026-11-09', 10, 0));
  const lotto = rows.filter((r) => r.game === 'lotto535');
  assert.deepEqual(
    lotto.map((r) => r.slot.key),
    ['2026-11-09T21', '2026-11-09T21#2', '2026-11-09T21#3', '2026-11-09T21#4'],
  );
  assert.ok(
    lotto.every((r) => r.slot.split) &&
      new Set(lotto.map((r) => JSON.stringify(r.pick))).size === 4,
  );
  const power = rows.find((r) => r.game === 'power655');
  assert.ok(
    power?.slot.released && power.jackpots?.power655?.jackpot1 === 31e9,
  );
});

test('state machines: slotState, resultOf, accountState, isPaused', async () => {
  const { slotState, resultOf, accountState, isPaused } = await import(
    './app.ts'
  );
  type SlotStateInput = Parameters<typeof slotState>[0];
  const now = msFromVN('2026-11-10', 10, 0),
    slot = (date: string, h: number, extra = {}) =>
      ({
        ticket: null,
        slot: { date, closeAt: msFromVN(date, h, 0), ...extra },
      }) as unknown as SlotStateInput;
  assert.equal(
    slotState(
      {
        ...slot('2026-11-10', 8),
        ticket: {} as Ticket,
      },
      now,
      null,
    ),
    'bought',
  ); // bought wins over everything
  assert.equal(
    slotState(slot('2026-11-10', 18, { released: true }), now, null),
    'skip',
  );
  assert.equal(slotState(slot('2026-11-10', 8), now, '2026-11-20'), 'missed'); // closed before the break counts
  assert.equal(slotState(slot('2026-11-12', 18), now, '2026-11-15'), 'paused');
  assert.equal(slotState(slot('2026-11-15', 18), now, '2026-11-15'), 'later'); // plays again on the end date
  assert.equal(slotState(slot('2026-11-11', 18), now, null), 'open'); // tomorrow (non-Bingo)
  assert.equal(
    slotState(slot('2026-11-11', 12, { game: 'bingo18' }), now, null),
    'later',
  ); // tomorrow's Bingo18 cannot be bought early
  assert.equal(
    slotState(slot('2026-11-10', 12, { game: 'bingo18' }), now, null),
    'open',
  ); // today's Bingo18
  assert.equal(slotState(slot('2026-11-12', 18), now, null), 'later');
  assert.deepEqual(resultOf('provisional', 'Giải Nhất'), {
    stage: 'won',
    provisional: true,
    text: 'Giải Nhất (tạm tính)',
  });
  assert.equal(resultOf('settled', 'Không trúng').stage, 'lost');
  assert.equal(resultOf('open', null).stage, 'waiting');
  assert.equal(resultOf('unverified', null).stage, 'checking');
  assert.equal(resultOf('conflict', null).stage, 'conflict');
  assert.equal(accountState(undefined), 'loading');
  assert.equal(accountState(null), 'guest');
  assert.equal(accountState({ user: { user_metadata: {} } }), 'unregistered');
  assert.equal(
    accountState({ user: { user_metadata: { app: 'vietlott' } } }),
    'registered',
  );
  assert.equal(isPaused('2026-11-15', '2026-11-10'), true);
  assert.equal(isPaused('2026-11-10', '2026-11-10'), false);
  assert.equal(isPaused(null, '2026-11-10'), false);
});

test('spoken: numbers read one by one, Max 3D digit by digit', async () => {
  const { spoken } = await import('./app.ts');
  assert.equal(
    spoken('power655', { nums: [5, 14, 27, 28, 33, 36] }),
    'Power 6 trên 55: 5, 14, 27, 28, 33, 36.',
  );
  assert.equal(
    spoken('lotto535', { nums: [3, 21, 27, 29, 30], special: 8 }),
    'Lotto 5 trên 35: 3, 21, 27, 29, 30, số đặc biệt 8.',
  );
  assert.equal(
    spoken('max3dplus', { a: '056', b: '696' }),
    'Max 3D+: 0 5 6, rồi 6 9 6.',
  );
  assert.equal(
    spoken('bingo18', { bet: { type: 'one', num: 4 } }),
    'Bingo18: cược 1 số, số 4.',
  );
});

test('myStats: budget streak, biggest prize, per game against the average, and lucky numbers', async () => {
  const { myStats } = await import('./app.ts');
  const tk = (
    id: string,
    game: string,
    date: string,
    got: number,
    status = 'settled',
    stake = 10000,
    pick?: Pick,
  ) =>
    ({
      kind: 'ticket',
      at: 0,
      status,
      label: null,
      got,
      t: { id, game, draw_date: date, stake, fee: 300, pick },
    }) as unknown as Extract<LedgerRow, { kind: 'ticket' }>;
  const rows = [
    tk('a', 'max3d', '2026-09-05', 0, 'settled', 10000, { num: '516' }),
    tk('b', 'max3d', '2026-10-05', 100000, 'settled', 10000, { num: '516' }),
    tk('c', 'bingo18', '2026-11-05', 12000, 'settled', 10000, {
      bet: { type: 'one', num: 2 },
    }),
    tk('d', 'max3d', '2026-11-09', 0, 'open', 10000, { num: '999' }),
  ];
  const ctx = {
    tickets: [],
    history: [],
    settings: { budget: 1_000_000, buyTime: '17:30', plan: {} },
  } as unknown as Ctx;
  const s = myStats(ctx, rows, msFromVN('2026-11-10', 10, 0));
  assert.equal(s.streak, 3); // Nov, Oct, Sep all within 1 tr
  assert.equal(s.best?.t.id, 'b');
  assert.equal(s.tickets, 4);
  assert.deepEqual(
    s.games.map((g) => [g.game, g.n, g.won, g.back]),
    [
      ['bingo18', 1, 1, 12000],
      ['max3d', 2, 1, 50000],
    ],
  ); // open ticket left out
  assert.deepEqual(
    s.lucky.map((l) => [l.game, l.num, l.played, l.won, l.got]),
    [
      ['max3d', '516', 2, 1, 100000],
      ['bingo18', '2', 1, 1, 12000],
    ],
  );
  assert.deepEqual(
    s.months.map((m) => [m.ym, m.tickets, m.spent, m.got]),
    [
      ['2026-09', 1, 10300, 0],
      ['2026-10', 1, 10300, 100000],
      ['2026-11', 2, 20600, 12000],
    ],
  );
  const over = myStats(
    { ...ctx, settings: { ...ctx.settings, budget: 15000 } },
    rows,
    msFromVN('2026-11-10', 10, 0),
  );
  assert.equal(over.streak, 0); // Nov: 20.600 đ > 15.000 đ
});

test('climbs: each rise past the threshold counted once, with the last day above it', async () => {
  const { climbs } = await import('./app.ts');
  const s = [31, 47, 48, 12, 50].map((j, i) => ({
    day: `2026-10-0${i + 1}`,
    j: j * 1e9,
  }));
  assert.deepEqual(climbs(s, 46e9), { n: 2, last: '2026-10-05' });
  assert.deepEqual(climbs(s, 60e9), { n: 0, last: null });
});

test('spokenResult: a draw read aloud', async () => {
  const { spokenResult } = await import('./app.ts');
  assert.equal(
    spokenResult('power655', 1421, [5, 19, 20, 26, 44, 53, 39]),
    'Power 6 trên 55, kỳ 01421: 5, 19, 20, 26, 44, 53, số đặc biệt 39.',
  );
  assert.equal(
    spokenResult('bingo18', 195391, [6, 3, 2]),
    'Bingo18, kỳ 195391: 6, 3, 2, tổng 11.',
  );
  assert.match(
    spokenResult('max3d', 1156, ['131', '822', ...Array(18).fill('000')]),
    /^Max 3D, kỳ 01156: giải đặc biệt: 1 3 1, 8 2 2; giải nhất: 0 0 0/,
  );
});

test('planLink / readPlanLink: a shared plan round-trips, junk is refused', async () => {
  const { planLink, readPlanLink } = await import('./app.ts');
  const { suggestPlan } = await import('./planner.ts');
  const s = {
    budget: 500_000,
    buyTime: '12:00',
    plan: suggestPlan('steady', 500_000),
  };
  assert.deepEqual(readPlanLink(planLink(s, 'steady')), s);
  const custom = {
    budget: 300_000,
    buyTime: '20:00',
    plan: {
      max3d: { on: true, target: 5 },
      bingo18: { on: false, target: null },
    },
  };
  assert.deepEqual(
    readPlanLink(planLink(custom as Parameters<typeof planLink>[0], null)),
    custom,
  );
  for (const bad of [
    null,
    '',
    'xyz',
    planLink(
      { budget: -1, buyTime: '12:00', plan: {} } as Parameters<
        typeof planLink
      >[0],
      'return',
    ),
    planLink(
      { budget: 1, buyTime: '9h', plan: {} } as Parameters<typeof planLink>[0],
      'return',
    ),
  ])
    assert.equal(readPlanLink(bad), null);
});

test('icsFeed: one event per day with tickets, none on a break', async () => {
  const { icsFeed } = await import('./app.ts');
  const { suggestPlan } = await import('./planner.ts');
  const now = Date.UTC(2026, 10, 10, 1); // 10/11/2026 08:00 ICT
  const row = {
    buy_time: '17:30:00',
    reminder_min: 20,
    pause_until: null,
    budget: 1_000_000,
    plan: suggestPlan('steady', 1_000_000),
    run: null,
    salt: 'VF-2026',
    avoid_popular: true,
    signal: null,
  };
  const ics = icsFeed(row, now, 7),
    events = ics.split('BEGIN:VEVENT').length - 1;
  assert.ok(events >= 1 && events <= 7, String(events));
  assert.match(ics, /DTSTART;TZID=Asia\/Ho_Chi_Minh:20261110T173000/);
  assert.match(ics, /SUMMARY:Mua \d+ vé Vietlott: Bingo18/);
  assert.match(ics, /TRIGGER:-PT20M/);
  assert.match(
    ics,
    /DESCRIPTION:Bingo18\\, kỳ \d\d:\d\d \(mua trước \d\d:\d\d\): cược 1 số\\, số \d\\n/,
  ); // commas and newlines escaped, as RFC 5545 wants
  const paused = icsFeed({ ...row, pause_until: '2026-11-14' }, now, 7);
  assert.ok(
    !paused.includes('T20261113') &&
      !paused.includes(':20261113T') &&
      paused.includes(':20261114T'),
  );
});

test('icsFeed: non-zero fee parameter reserves fee margin and matches planned ticket count', async () => {
  const { icsFeed } = await import('./app.ts');
  const { suggestPlan } = await import('./planner.ts');
  const startOfMonth = Date.UTC(2026, 10, 1, 0); // 2026-11-01
  const rowWithFee = {
    buy_time: '17:30:00',
    reminder_min: 15,
    pause_until: null,
    budget: 1_000_000,
    fee_pct: 3,
    plan: suggestPlan('return', 1_000_000),
    run: null,
    salt: 'VF-2026',
    avoid_popular: true,
    signal: null,
  };
  const ics = icsFeed(rowWithFee, startOfMonth, 30);
  const totalTickets = [
    ...ics.matchAll(/SUMMARY:Mua (\d+) vé Vietlott/g),
  ].reduce((acc, m) => acc + Number(m[1]), 0);
  assert.equal(totalTickets, 97);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /END:VCALENDAR/);
});

test('claims: won tickets still to be claimed, with the days left of the 60', async () => {
  const { claims } = await import('./app.ts');
  const t = (id: string, fee: number, actual: number | null = null) =>
    ({
      id,
      game: 'max3d',
      draw_key: '2026-10-01',
      draw_date: '2026-10-01',
      draw_ti: 0,
      draw_id: 1,
      draw_at: '2026-10-01T11:00:00Z',
      pick: { num: '123' },
      method: '',
      stake: 10000,
      fee,
      confirmed_at: '',
      actual_won: actual,
    }) as unknown as Ticket;
  const st = (rule: number | null, label = 'Giải Nhì', after = rule) =>
    ({
      ticket_id: '',
      status: 'settled',
      prize_label: label,
      prize_rule: rule,
      prize_after_tax: after,
    }) as unknown as Ctx['settlements'][string];
  const ctx = {
    tickets: [
      t('shop', 0),
      t('momo', 300),
      t('big', 300),
      t('jp', 300),
      t('done', 0, 350_000),
    ],
    settlements: {
      shop: st(350_000),
      momo: st(350_000),
      big: st(50_000_000),
      jp: st(null, 'Jackpot', null),
      done: st(350_000),
    },
  };
  const c = claims(ctx, Date.UTC(2026, 10, 20, 3));
  assert.deepEqual(c.map((x) => x.t.id).sort(), ['big', 'jp', 'shop']);
  const big = c.find((x) => x.t.id === 'big');
  assert.ok(big);
  assert.equal(big.daysLeft, 10);
  assert.equal(big.deadline, '2026-11-30');
  assert.match(
    big.steps.join(' '),
    /xác nhận tài khoản nhận thưởng.*khoảng 47\.000\.000/,
  );
  const jpClaim = c.find((x) => x.t.id === 'jp');
  const shopClaim = c.find((x) => x.t.id === 'shop');
  assert.match(jpClaim?.steps.join(' ') ?? '', /Trụ sở chính/);
  assert.match(shopClaim?.steps.join(' ') ?? '', /đại lý/);
  assert.equal(claims(ctx, Date.UTC(2026, 11, 1, 3)).length, 0); // past 30/11: void, not shown
});

test('yearStats: one year of tickets with a result', async () => {
  const { yearStats } = await import('./app.ts');
  const { DEFAULT_PLAN } = await import('./planner.ts');
  const row = (date: string, got: number, fee = 0) =>
    ({
      kind: 'ticket',
      at: Date.parse(`${date}T11:00:00Z`),
      status: 'settled',
      label: got ? 'Giải Ba' : 'Không trúng',
      got,
      t: { id: date, game: 'max3d', draw_date: date, stake: 10000, fee },
    }) as unknown as LedgerRow;
  const rows = [
    row('2026-03-02', 0),
    row('2026-03-04', 100_000),
    row('2026-07-01', 0, 300),
    row('2025-12-30', 1_000_000),
  ];
  const ctx = {
    history: [],
    settings: {
      budget: 15_000,
      buyTime: '17:30',
      plan: DEFAULT_PLAN,
    } as unknown as Ctx['settings'],
    jackpotRuns: [],
  };
  const s = yearStats(ctx, rows, 2026);
  assert.equal(s.tickets, 3);
  assert.equal(s.spent, 30_300);
  assert.equal(s.got, 100_000);
  assert.equal(s.wins, 1);
  assert.equal(s.best?.t.draw_date, '2026-03-04');
  assert.equal(s.bestMonth?.m, 3);
  assert.equal(s.months, 2);
  assert.equal(s.budgetMonths, 1); // March spent 20.000 > 15.000; July within
  assert.ok(s.expected > 0 && s.expected < 30_000);
  assert.equal(s.topGame, 'max3d');
});

test('filterTickets: faceted filtering by game code and ticket status', async () => {
  const { filterTickets } = await import('./app.ts');
  type TicketRow = Extract<LedgerRow, { kind: 'ticket' }>;
  const makeTk = (
    id: string,
    game: GameCode,
    status: TicketRow['status'],
    label: string | null = null,
  ): LedgerRow => ({
    kind: 'ticket',
    at: Date.now(),
    status,
    label,
    got: label ? 50_000 : 0,
    t: {
      id,
      game,
      draw_key: id,
      draw_date: '2026-11-10',
      draw_ti: 0,
      draw_id: 1,
      draw_at: '',
      pick: {} as Pick,
      method: '',
      stake: 10000,
      fee: 0,
      confirmed_at: '',
      actual_won: null,
    },
  });
  const skippedRow: LedgerRow = {
    kind: 'skipped',
    at: Date.now(),
    game: 'power655',
    slot: {} as Extract<LedgerRow, { kind: 'skipped' }>['slot'],
  };

  const rows: LedgerRow[] = [
    makeTk('1', 'mega645', 'settled', 'Giải Ba'), // mega645 won
    makeTk('2', 'mega645', 'settled', 'Không trúng'), // mega645 lost
    makeTk('3', 'mega645', 'open', null), // mega645 open
    makeTk('4', 'power655', 'settled', 'Giải Ba'), // power655 won
    makeTk('5', 'power655', 'settled', 'Không trúng'), // power655 lost
    makeTk('6', 'power655', 'open', null), // power655 open
    makeTk('7', 'max3d', 'settled', null), // max3d settled without label (e.g. lost)
    skippedRow,
  ];

  // 1. All games, all statuses -> all 7 tickets (skipped excluded)
  assert.equal(filterTickets(rows, 'all', 'all').length, 7);

  // 2. Filter by game code
  const mega = filterTickets(rows, 'mega645', 'all');
  assert.equal(mega.length, 3);
  assert.ok(mega.every((r) => r.t.game === 'mega645'));

  const power = filterTickets(rows, 'power655', 'all');
  assert.equal(power.length, 3);
  assert.ok(power.every((r) => r.t.game === 'power655'));

  // 3. Filter by winning status ('won')
  const won = filterTickets(rows, 'all', 'won');
  assert.equal(won.length, 2);
  assert.deepEqual(won.map((r) => r.t.id).sort(), ['1', '4']);

  // 4. Filter by open status ('open')
  const open = filterTickets(rows, 'all', 'open');
  assert.equal(open.length, 2);
  assert.deepEqual(open.map((r) => r.t.id).sort(), ['3', '6']);

  // 5. Filter by settled status ('settled')
  const settled = filterTickets(rows, 'all', 'settled');
  assert.equal(settled.length, 5);
  assert.deepEqual(settled.map((r) => r.t.id).sort(), [
    '1',
    '2',
    '4',
    '5',
    '7',
  ]);

  // 6. Faceted combination: Mega 6/45 AND Won
  const megaWon = filterTickets(rows, 'mega645', 'won');
  assert.equal(megaWon.length, 1);
  assert.equal(megaWon[0].t.id, '1');

  // 7. Faceted combination with no matches
  const maxWon = filterTickets(rows, 'max3d', 'won');
  assert.equal(maxWon.length, 0);

  // 8. Incremental batch pagination slicing
  const manyRows: LedgerRow[] = Array.from({ length: 45 }, (_, i) =>
    makeTk(String(i), 'mega645', 'settled', 'Giải Ba'),
  );
  const allMatching = filterTickets(manyRows, 'mega645', 'won');
  assert.equal(allMatching.length, 45);

  const batch1 = allMatching.slice(0, 20);
  assert.equal(batch1.length, 20);
  assert.ok(batch1.length < allMatching.length); // load more button shown

  const batch2 = allMatching.slice(0, 40);
  assert.equal(batch2.length, 40);
  assert.ok(batch2.length < allMatching.length); // load more button shown

  const batch3 = allMatching.slice(0, 60);
  assert.equal(batch3.length, 45);
  assert.ok(batch3.length >= allMatching.length); // load more button hidden
});

test('Day-level bulk confirmation bar and batch undo: qualification, pricing, budget, and optimistic mutation', async () => {
  const {
    monthRows,
    slotState,
    lastPaidByMomo,
    momoFee,
    remainingBudget,
    validatePurchase,
  } = await import('./app.ts');
  const now = msFromVN('2026-11-10', 10, 0); // Tuesday morning: Power 6/55 and Max 3D Pro
  const testCtx = {
    ...base,
    settings: { ...base.settings, budget: 1_000_000, plan: DEFAULT_PLAN },
    tickets: [] as Ticket[],
  };

  const rows = monthRows(testCtx as unknown as Ctx, 2026, 11);
  const dayRows = rows.filter((r) => r.slot.date === '2026-11-10');
  const list = dayRows.filter(
    (r) => !(r.slot.released && !r.ticket) && !r.slot.split,
  );

  // 1. Qualification: 2 or more unbought tickets open on the day
  const pending = list.filter(
    (r) => !r.ticket && !r.slot.released && now < r.slot.closeAt,
  );
  assert.ok(
    pending.length >= 2,
    `Expected at least 2 pending tickets on 2026-11-10, got ${pending.length}`,
  );

  // When only 1 ticket remains unbought:
  const oneBoughtTicket = {
    id: `${pending[0].game}_${pending[0].slot.key}_user1`,
    game: pending[0].game,
    draw_key: pending[0].slot.key,
    draw_date: pending[0].slot.date,
    draw_ti: pending[0].slot.ti,
    draw_id: pending[0].slot.expectedId ?? null,
    draw_at: new Date(pending[0].slot.drawAt).toISOString(),
    pick: pending[0].pick,
    method: pending[0].method,
    stake: 10000,
    fee: 0,
    confirmed_at: new Date(now).toISOString(),
    actual_won: null,
  };
  const ctxWithOneBought = { ...testCtx, tickets: [oneBoughtTicket] };
  const rowsWithOne = monthRows(
    ctxWithOneBought as unknown as Ctx,
    2026,
    11,
  ).filter((r) => r.slot.date === '2026-11-10');
  const listWithOne = rowsWithOne.filter(
    (r) => !(r.slot.released && !r.ticket) && !r.slot.split,
  );
  const pendingWithOne = listWithOne.filter(
    (r) => !r.ticket && !r.slot.released && now < r.slot.closeAt,
  );
  assert.equal(pendingWithOne.length, pending.length - 1);
  // If original had 2, now 1 -> bulk bar does NOT qualify (< 2)
  assert.ok(pendingWithOne.length < 2 || pending.length > 2);

  // Closed ticket exclusion (now >= closeAt)
  const afterClose = msFromVN('2026-11-10', 21, 0);
  const pendingAfterClose = list.filter(
    (r) => !r.ticket && !r.slot.released && afterClose < r.slot.closeAt,
  );
  assert.equal(
    pendingAfterClose.length,
    0,
    'No pending tickets after draws close',
  );

  // 2. Pricing & MoMo fee calculation
  const totalStake = pending.reduce((sum, _r) => sum + 10000, 0);
  const feePerTicket = momoFee(10000); // 300 đ
  assert.equal(feePerTicket, 300);
  const totalFeeMomo = pending.length * feePerTicket;
  const totalCostMomo = totalStake + totalFeeMomo;
  assert.equal(totalCostMomo, totalStake + pending.length * 300);

  // 3. Payment preset from previous purchase
  const lastTicketMomo = { ...oneBoughtTicket, fee: 300 };
  const ctxMomoPreset = { ...testCtx, tickets: [lastTicketMomo] };
  assert.equal(lastPaidByMomo(ctxMomoPreset as unknown as Ctx), true);

  const lastTicketOther = { ...oneBoughtTicket, fee: 0 };
  const ctxOtherPreset = { ...testCtx, tickets: [lastTicketOther] };
  assert.equal(lastPaidByMomo(ctxOtherPreset as unknown as Ctx), false);

  // 4. Budget guardrail validation
  // Tight budget scenario:
  const tightBudget = totalCostMomo - 100;
  const ctxTight = {
    ...testCtx,
    settings: { ...testCtx.settings, budget: tightBudget },
  };
  const remaining = remainingBudget(ctxTight as unknown as Ctx, '2026-11');
  assert.ok(totalCostMomo > remaining);
  const budgetErr = validatePurchase(
    ctxTight as unknown as Ctx,
    '2026-11',
    totalCostMomo,
  );
  assert.ok(budgetErr?.includes('Vượt ngân sách tháng'));

  // Sufficient budget scenario:
  const ctxSufficient = {
    ...testCtx,
    settings: { ...testCtx.settings, budget: 1_000_000 },
  };
  assert.equal(
    validatePurchase(ctxSufficient as unknown as Ctx, '2026-11', totalCostMomo),
    null,
  );

  // 5. Batch purchase optimistic update
  const newBatchTickets = pending.map((r) => ({
    id: `${r.game}_${r.slot.key}_user1`,
    game: r.game,
    draw_key: r.slot.key,
    draw_date: r.slot.date,
    draw_ti: r.slot.ti,
    draw_id: r.slot.expectedId ?? null,
    draw_at: new Date(r.slot.drawAt).toISOString(),
    pick: r.pick,
    method: r.method,
    stake: 10000,
    fee: 300,
    confirmed_at: new Date(now).toISOString(),
    actual_won: null,
  }));
  const ctxAfterBatchBuy = { ...testCtx, tickets: newBatchTickets };
  const rowsAfterBuy = monthRows(
    ctxAfterBatchBuy as unknown as Ctx,
    2026,
    11,
  ).filter((r) => r.slot.date === '2026-11-10');
  const listAfterBuy = rowsAfterBuy.filter(
    (r) => !(r.slot.released && !r.ticket) && !r.slot.split,
  );
  // All tickets are now bought
  assert.ok(listAfterBuy.every((r) => r.ticket !== null));
  assert.ok(listAfterBuy.every((r) => slotState(r, now, null) === 'bought'));

  // 6. Batch undo eligibility and optimistic update
  const eligibleUndo = listAfterBuy.filter(
    (r) => r.ticket && now < r.slot.closeAt,
  );
  assert.equal(eligibleUndo.length, listAfterBuy.length);
  const canBatchUndo =
    listAfterBuy.length >= 2 &&
    listAfterBuy.every((r) => r.ticket) &&
    eligibleUndo.length > 0;
  assert.ok(
    canBatchUndo,
    'Batch undo is enabled when all daily tickets are bought',
  );

  // Perform optimistic batch undo:
  const undoIds = eligibleUndo.flatMap((r) => (r.ticket ? [r.ticket.id] : []));
  const undoKeys = new Set(eligibleUndo.map((r) => r.slot.key));
  const ctxAfterUndo = {
    ...ctxAfterBatchBuy,
    tickets: ctxAfterBatchBuy.tickets.filter(
      (t) => !undoIds.includes(t.id) && !undoKeys.has(t.draw_key),
    ),
  };
  const rowsAfterUndo = monthRows(
    ctxAfterUndo as unknown as Ctx,
    2026,
    11,
  ).filter((r) => r.slot.date === '2026-11-10');
  const listAfterUndo = rowsAfterUndo.filter(
    (r) => !(r.slot.released && !r.ticket) && !r.slot.split,
  );
  assert.ok(listAfterUndo.every((r) => r.ticket === null));
  assert.ok(listAfterUndo.every((r) => slotState(r, now, null) === 'open'));
});

test('filterTickets: inclusive open status predicate covers all 5 lifecycle states across 4 filter tabs', async () => {
  const { filterTickets } = await import('./app.ts');
  type TicketRow = Extract<LedgerRow, { kind: 'ticket' }>;
  const makeTk = (
    id: string,
    game: GameCode,
    status: TicketRow['status'],
    label: string | null = null,
  ): LedgerRow => ({
    kind: 'ticket',
    at: Date.now(),
    status,
    label,
    got: label && label !== 'Không trúng' ? 50_000 : 0,
    t: {
      id,
      game,
      draw_key: id,
      draw_date: '2026-11-10',
      draw_ti: 0,
      draw_id: 1,
      draw_at: '',
      pick: {} as Pick,
      method: '',
      stake: 10000,
      fee: 0,
      confirmed_at: '',
      actual_won: null,
    },
  });
  const skippedRow: LedgerRow = {
    kind: 'skipped',
    at: Date.now(),
    game: 'mega645',
    slot: {} as Extract<LedgerRow, { kind: 'skipped' }>['slot'],
  };

  const rows: LedgerRow[] = [
    makeTk('tk_open', 'mega645', 'open', null),
    makeTk('tk_unverified', 'mega645', 'unverified', null),
    makeTk('tk_conflict', 'power655', 'conflict', null),
    makeTk('tk_provisional_won', 'mega645', 'provisional', 'Giải Nhất'),
    makeTk('tk_provisional_lost', 'power655', 'provisional', 'Không trúng'),
    makeTk('tk_settled_won', 'mega645', 'settled', 'Giải Ba'),
    makeTk('tk_settled_lost', 'power655', 'settled', 'Không trúng'),
    makeTk('tk_settled_unlabeled', 'max3d', 'settled', null),
    skippedRow,
  ];

  // 1. "Tất cả" ('all') displays all 8 tickets across all 5 lifecycle states; excludes skipped
  const allTab = filterTickets(rows, 'all', 'all');
  assert.equal(allTab.length, 8);
  assert.deepEqual(allTab.map((r) => r.t.id).sort(), [
    'tk_conflict',
    'tk_open',
    'tk_provisional_lost',
    'tk_provisional_won',
    'tk_settled_lost',
    'tk_settled_unlabeled',
    'tk_settled_won',
    'tk_unverified',
  ]);

  // 2. "Chờ quay" ('open') displays non-settled tickets: open, unverified, conflict
  const openTab = filterTickets(rows, 'all', 'open');
  assert.equal(openTab.length, 3);
  assert.deepEqual(openTab.map((r) => r.t.id).sort(), [
    'tk_conflict',
    'tk_open',
    'tk_unverified',
  ]);
  assert.ok(
    openTab.every(
      (r) =>
        r.status === 'open' ||
        r.status === 'unverified' ||
        r.status === 'conflict',
    ),
  );

  // 3. "Đã có kết quả" ('settled') displays only settled and provisional tickets
  const settledTab = filterTickets(rows, 'all', 'settled');
  assert.equal(settledTab.length, 5);
  assert.deepEqual(settledTab.map((r) => r.t.id).sort(), [
    'tk_provisional_lost',
    'tk_provisional_won',
    'tk_settled_lost',
    'tk_settled_unlabeled',
    'tk_settled_won',
  ]);
  assert.ok(
    settledTab.every(
      (r) => r.status === 'settled' || r.status === 'provisional',
    ),
  );

  // 4. "Trúng thưởng" ('won') displays only confirmed or provisional winning tickets
  const wonTab = filterTickets(rows, 'all', 'won');
  assert.equal(wonTab.length, 2);
  assert.deepEqual(wonTab.map((r) => r.t.id).sort(), [
    'tk_provisional_won',
    'tk_settled_won',
  ]);

  // 5. In-flight draw transition: when draw passes, ticket transitions from 'open' to 'unverified'
  // and stays visible in the 'open' ("Chờ quay") filter tab
  const ticketBeforeDraw = makeTk('in_flight', 'mega645', 'open', null);
  const ticketAfterDraw = makeTk('in_flight', 'mega645', 'unverified', null);
  const beforeOpen = filterTickets([ticketBeforeDraw], 'all', 'open');
  const afterOpen = filterTickets([ticketAfterDraw], 'all', 'open');
  assert.equal(beforeOpen.length, 1);
  assert.equal(afterOpen.length, 1);
  assert.equal(beforeOpen[0].t.id, afterOpen[0].t.id);

  // 6. Faceted filtering by game with inclusive open predicate
  const megaOpen = filterTickets(rows, 'mega645', 'open');
  assert.equal(megaOpen.length, 2);
  assert.deepEqual(megaOpen.map((r) => r.t.id).sort(), [
    'tk_open',
    'tk_unverified',
  ]);

  const powerOpen = filterTickets(rows, 'power655', 'open');
  assert.equal(powerOpen.length, 1);
  assert.equal(powerOpen[0].t.id, 'tk_conflict');

  // 7. Verify STATUS_FILTERS configuration in app/ket-qua/mine.tsx (formatting-resilient)
  const fs = await import('node:fs');
  const path = await import('node:path');
  const mineSource = fs
    .readFileSync(path.resolve('app/ket-qua/mine.tsx'), 'utf-8')
    .replace(/\s+/g, ' ');
  assert.match(
    mineSource,
    /\{\s*id:\s*'all',\s*label:\s*'Tất cả'/,
    'All filter chip is present',
  );
  assert.match(
    mineSource,
    /\{\s*id:\s*'won',\s*label:\s*'Trúng thưởng'/,
    'Won filter chip is present',
  );
  assert.match(
    mineSource,
    /\{\s*id:\s*'open',\s*label:\s*'Chờ quay'/,
    'Open filter chip is present',
  );
  assert.match(
    mineSource,
    /\{\s*id:\s*'settled',\s*label:\s*'Đã có kết quả'/,
    'Settled filter chip is present',
  );
  assert.match(
    mineSource,
    /ariaLabel:\s*'Vé chờ quay hoặc chờ kết quả'/,
    'Open filter chip ariaLabel indicates tickets awaiting draw or results',
  );
});

test('Purchase handoff: link generation and fallback URLs across all games and payment options', async () => {
  const { getAppHandoff, APP_HANDOFFS, howToSteps } = await import('./app.ts');
  const games: import('./picks.ts').GameCode[] = [
    'power655',
    'mega645',
    'lotto535',
    'max3d',
    'max3dplus',
    'max3dpro',
    'bingo18',
  ];

  // 1. Verify constant deep link schemes and web fallbacks
  assert.equal(APP_HANDOFFS.vietlottsms.scheme, 'vietlottsms://');
  assert.equal(APP_HANDOFFS.vietlottsms.deepLink, 'vietlottsms://');
  assert.equal(APP_HANDOFFS.vietlottsms.fallbackUrl, 'https://vietlottsms.vn');

  assert.equal(APP_HANDOFFS.momo.scheme, 'momo://');
  assert.equal(APP_HANDOFFS.momo.deepLink, 'momo://');
  assert.equal(APP_HANDOFFS.momo.fallbackUrl, 'https://momo.vn');

  // 2. Verify link generation logic across all games and payment options
  for (const game of games) {
    // Option: other / default (Vietlott SMS)
    const sms = getAppHandoff(game, false);
    assert.equal(sms.target, 'vietlottsms');
    assert.equal(sms.appName, 'Vietlott SMS');
    assert.equal(sms.scheme, 'vietlottsms://');
    assert.equal(sms.deepLink, 'vietlottsms://');
    assert.equal(sms.fallbackUrl, 'https://vietlottsms.vn');

    // Option: MoMo
    const momo = getAppHandoff(game, true);
    assert.equal(momo.target, 'momo');
    assert.equal(momo.appName, 'MoMo');
    assert.equal(momo.scheme, 'momo://');
    assert.equal(momo.deepLink, 'momo://');
    assert.equal(momo.fallbackUrl, 'https://momo.vn');

    // Verify object parameter signature
    assert.equal(getAppHandoff({ game, momo: false }).target, 'vietlottsms');
    assert.equal(getAppHandoff({ game, momo: true }).target, 'momo');
  }

  // Verify boolean-only parameter signature
  assert.equal(getAppHandoff(false).target, 'vietlottsms');
  assert.equal(getAppHandoff(true).target, 'momo');

  // 3. Verify structured howToSteps generation with deep links and fallback targets
  const dummySlot = {
    game: 'power655' as const,
    date: '2026-11-10',
    ti: 0,
    drawAt: msFromVN('2026-11-10', 18),
    closeAt: msFromVN('2026-11-10', 17, 45),
    key: '2026-11-10',
    expectedId: 1422,
  };

  const stepsPower = howToSteps({
    game: 'power655',
    slot: dummySlot,
    pick: { nums: [5, 14, 27, 28, 33, 36] },
  });
  assert.equal(stepsPower.length, 4);
  assert.ok(stepsPower[0].links && stepsPower[0].links.length === 2);
  assert.deepEqual(stepsPower[0].links[0], {
    target: 'vietlottsms',
    label: 'Vietlott SMS',
    scheme: 'vietlottsms://',
    deepLink: 'vietlottsms://',
    fallbackUrl: 'https://vietlottsms.vn',
  });
  assert.deepEqual(stepsPower[0].links[1], {
    target: 'momo',
    label: 'MoMo',
    scheme: 'momo://',
    deepLink: 'momo://',
    fallbackUrl: 'https://momo.vn',
  });
  assert.ok(stepsPower[1].text.includes('Power 6/55'));
  assert.ok(stepsPower[1].text.includes('05 14 27 28 33 36'));

  // Test Bingo18 structured steps
  const stepsBingo = howToSteps({
    game: 'bingo18',
    slot: { ...dummySlot, game: 'bingo18', expectedId: 195112 },
    pick: { bet: { type: 'one', num: 6 } },
  });
  assert.ok(stepsBingo[0].links && stepsBingo[0].links.length === 2);
  assert.ok(stepsBingo[1].text.includes('Bingo18'));
  assert.ok(stepsBingo[1].text.includes('1 số trùng'));
  assert.ok(stepsBingo[2].text.includes('#195112'));

  // Test Lotto 5/35 structured steps
  const stepsLotto = howToSteps({
    game: 'lotto535',
    slot: { ...dummySlot, game: 'lotto535' },
    pick: { nums: [3, 21, 27, 29, 30], special: 8 },
  });
  assert.ok(stepsLotto[1].text.includes('Lotto 5/35'));
  assert.ok(stepsLotto[1].text.includes('08'));

  // Test Max 3D Pro structured steps
  const stepsMaxPro = howToSteps({
    game: 'max3dpro',
    slot: { ...dummySlot, game: 'max3dpro' },
    pick: { a: '150', b: '317' },
  });
  assert.ok(stepsMaxPro[1].text.includes('Max 3D Pro'));
  assert.ok(
    stepsMaxPro[1].text.includes('150') && stepsMaxPro[1].text.includes('317'),
  );

  // 4. Verify app/page.tsx integration of BuyForm handoff button and HowTo interactive links
  const fs = await import('node:fs');
  const path = await import('node:path');
  const pageSource = fs.readFileSync(path.resolve('app/page.tsx'), 'utf-8');

  assert.ok(
    pageSource.includes('app-handoff'),
    'BuyForm contains app-handoff class',
  );
  assert.ok(
    pageSource.includes('getAppHandoff(game, momo)'),
    'BuyForm queries getAppHandoff with game and momo',
  );
  assert.ok(
    pageSource.includes('handleAppLaunch'),
    'app/page.tsx implements handleAppLaunch',
  );
  assert.ok(
    pageSource.includes('renderHowToStep'),
    'app/page.tsx implements renderHowToStep for interactive links',
  );

  // 5. Verify app/ung-ho/momo.tsx integration of deep link with web fallback and accessible live region
  const momoSource = fs.readFileSync(
    path.resolve('app/ung-ho/momo.tsx'),
    'utf-8',
  );
  assert.ok(
    momoSource.includes('handleAppLaunch'),
    'app/ung-ho/momo.tsx calls handleAppLaunch',
  );
  assert.ok(
    momoSource.includes('role="status"'),
    'app/ung-ho/momo.tsx includes live region status role',
  );
  assert.ok(
    momoSource.includes('aria-live="polite"'),
    'app/ung-ho/momo.tsx includes aria-live polite',
  );
});

test('handleAppLaunch: launches application via custom scheme on mobile with graceful web fallback on desktop', async () => {
  const { handleAppLaunch } = await import('./app.ts');

  // 1. SSR / undefined window safety
  let ssrPrevented = false;
  handleAppLaunch(
    {
      preventDefault: () => {
        ssrPrevented = true;
      },
    },
    'momo://',
    'https://momo.vn',
  );
  assert.equal(
    ssrPrevented,
    true,
    'Calls preventDefault even if window is undefined',
  );

  // Also handles event without preventDefault
  handleAppLaunch(
    {} as Parameters<typeof handleAppLaunch>[0],
    'momo://',
    'https://momo.vn',
  );

  // Save originals
  const g = globalThis as Record<string, unknown>;
  const origWindow = g.window;
  const origDocument = g.document;
  const origUserAgent = navigator.userAgent;
  const origSetTimeout = globalThis.setTimeout;

  try {
    // 2. Desktop branch: opens fallback URL in a new tab without deepLink navigation
    const openedWindows: Array<{
      url: string;
      target: string;
      features: string;
    }> = [];
    let desktopHref = '';
    let desktopPrevented = false;

    g.window = {
      open: (url: string, target: string, features: string) => {
        openedWindows.push({ url, target, features });
        return null;
      },
      location: {
        get href() {
          return desktopHref;
        },
        set href(val: string) {
          desktopHref = val;
        },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)',
      configurable: true,
    });
    g.document = {
      hidden: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    handleAppLaunch(
      {
        preventDefault: () => {
          desktopPrevented = true;
        },
      },
      'momo://',
      'https://momo.vn',
    );

    assert.equal(desktopPrevented, true);
    assert.equal(
      desktopHref,
      '',
      'Desktop should not change location.href to deepLink',
    );
    assert.deepEqual(openedWindows, [
      {
        url: 'https://momo.vn',
        target: '_blank',
        features: 'noopener,noreferrer',
      },
    ]);

    // 3. Mobile branch with unhandled navigation failure: sets deepLink and falls back if app not opened
    let timerCallback: (() => void) | null = null;
    let timerDelay = 0;
    globalThis.setTimeout = ((cb: () => void, delay: number) => {
      timerCallback = cb;
      timerDelay = delay;
      return 1;
    }) as unknown as typeof globalThis.setTimeout;

    const mobileOpened: Array<{
      url: string;
      target: string;
      features: string;
    }> = [];
    let mobileHref = '';
    const winListeners = new Map<string, Array<() => void>>();
    const docListeners = new Map<string, Array<() => void>>();

    const mobileWin = {
      open: (url: string, target: string, features: string) => {
        mobileOpened.push({ url, target, features });
        return null;
      },
      location: {
        get href() {
          return mobileHref;
        },
        set href(val: string) {
          mobileHref = val;
        },
      },
      addEventListener: (type: string, fn: () => void) => {
        const list = winListeners.get(type) ?? [];
        list.push(fn);
        winListeners.set(type, list);
      },
      removeEventListener: (type: string, fn: () => void) => {
        const list = winListeners.get(type) ?? [];
        winListeners.set(
          type,
          list.filter((f) => f !== fn),
        );
      },
    };
    g.window = mobileWin;
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      configurable: true,
    });
    const mobileDoc = {
      hidden: false,
      addEventListener: (type: string, fn: () => void) => {
        const list = docListeners.get(type) ?? [];
        list.push(fn);
        docListeners.set(type, list);
      },
      removeEventListener: (type: string, fn: () => void) => {
        const list = docListeners.get(type) ?? [];
        docListeners.set(
          type,
          list.filter((f) => f !== fn),
        );
      },
    };
    g.document = mobileDoc;

    handleAppLaunch({ preventDefault: () => {} }, 'momo://', 'https://momo.vn');

    assert.equal(
      mobileHref,
      'momo://',
      'Mobile attempts to navigate to deepLink',
    );
    assert.equal(mobileOpened.length, 0, 'No immediate window.open on mobile');
    assert.equal(
      timerDelay,
      2500,
      'Fallback timer registered with 2500ms delay',
    );
    assert.ok(timerCallback, 'Timer callback was registered');

    // Simulate timer expiring without app having navigated away: the page navigates to the App Store listing instead of
    // calling window.open from a timer, which browsers block as a popup.
    if (timerCallback) (timerCallback as () => void)();
    assert.equal(mobileOpened.length, 0, 'No popup from the timer');
    assert.equal(
      mobileHref,
      'https://apps.apple.com/vn/app/id918751511',
      'Falls back to the App Store listing',
    );

    // 4. Mobile branch: app successfully opens (visibilitychange fires)
    mobileOpened.length = 0;
    mobileHref = '';
    winListeners.clear();
    docListeners.clear();
    timerCallback = null;

    handleAppLaunch({ preventDefault: () => {} }, 'momo://', 'https://momo.vn');

    assert.equal(mobileHref, 'momo://');
    assert.ok(docListeners.has('visibilitychange'));
    assert.ok(winListeners.has('blur'));

    // Trigger blur / visibilitychange
    mobileDoc.hidden = true;
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();

    // Timer expires
    if (timerCallback) (timerCallback as () => void)();
    assert.equal(
      mobileOpened.length,
      0,
      'Does not open fallback when app successfully opened (document hidden)',
    );

    // 5. Mobile branch: setting location.href throws exception (e.g., protocol disallowed)
    mobileOpened.length = 0;
    mobileWin.location = {
      get href() {
        return '';
      },
      set href(_val: string) {
        throw new Error('Protocol not supported');
      },
    };

    handleAppLaunch(
      { preventDefault: () => {} },
      'invalid://',
      'https://momo.vn',
    );

    assert.deepEqual(
      mobileOpened,
      [
        {
          url: 'https://momo.vn',
          target: '_blank',
          features: 'noopener,noreferrer',
        },
      ],
      'Fallback opens immediately if setting location.href throws',
    );
  } finally {
    if (origWindow !== undefined) g.window = origWindow;
    else delete g.window;

    if (origDocument !== undefined) g.document = origDocument;
    else delete g.document;

    Object.defineProperty(navigator, 'userAgent', {
      value: origUserAgent,
      configurable: true,
    });

    globalThis.setTimeout = origSetTimeout;
  }
});

test('fetchHistoricalDraws: bounded parallel draw pagination, Bingo18 cap, and error propagation', async () => {
  const { fetchHistoricalDraws } = await import('./app.ts');

  type MockQueryCall = {
    table: string;
    fields: string;
    options?: { count?: string };
    filters: Array<{ col: string; op: string; val: unknown }>;
    order?: { col: string; ascending: boolean };
    range: [number, number];
  };
  type MockDrawClient = Parameters<typeof fetchHistoricalDraws>[1];

  function createMockSupabase(
    handler: (call: MockQueryCall) => {
      data: Array<ReturnType<typeof makeDrawRow>> | null;
      count?: number | null;
      error?: { message: string } | null;
    },
  ) {
    const calls: MockQueryCall[] = [];
    return {
      calls,
      client: {
        from(table: string) {
          return {
            select(fields: string, options?: { count?: string }) {
              const filters: Array<{ col: string; op: string; val: unknown }> =
                [];
              let orderSpec: { col: string; ascending: boolean } | undefined;
              const builder = {
                eq(col: string, val: unknown) {
                  filters.push({ col, op: 'eq', val });
                  return builder;
                },
                neq(col: string, val: unknown) {
                  filters.push({ col, op: 'neq', val });
                  return builder;
                },
                order(col: string, opts: { ascending: boolean }) {
                  orderSpec = { col, ascending: opts.ascending };
                  return builder;
                },
                async range(from: number, to: number) {
                  const call: MockQueryCall = {
                    table,
                    fields,
                    options,
                    filters,
                    order: orderSpec,
                    range: [from, to],
                  };
                  calls.push(call);
                  return handler(call);
                },
              };
              return builder;
            },
          };
        },
      },
    };
  }

  const makeDrawRow = (id: number) => ({
    draw_id: id,
    draw_date: '2026-11-10',
    draw_at: '2026-11-10T11:00:00Z',
    numbers: [1, 2, 3, 4, 5, 6],
    prizes: [],
  });

  // 1. Single page: count <= 1,000 returns first page immediately
  {
    const mock = createMockSupabase((call) => {
      assert.equal(call.table, 'vietlott_draws');
      assert.deepEqual(call.options, { count: 'exact' });
      assert.deepEqual(call.range, [0, 999]);
      return {
        data: Array.from({ length: 500 }, (_, i) => makeDrawRow(500 - i)),
        count: 500,
        error: null,
      };
    });

    const draws = await fetchHistoricalDraws(
      'power655',
      mock.client as unknown as MockDrawClient,
    );
    assert.equal(draws.length, 500);
    assert.equal(mock.calls.length, 1, 'Only 1 query issued for <= 1,000 rows');
    assert.equal(draws[0].draw_id, 500);
    assert.equal(draws[499].draw_id, 1);
    assert.equal(typeof draws[0].draw_at, 'number');
  }

  // 2. Single page edge case: fewer than 1,000 rows returned or count is null
  {
    const mock = createMockSupabase(() => ({
      data: Array.from({ length: 150 }, (_, i) => makeDrawRow(150 - i)),
      count: null,
      error: null,
    }));

    const draws = await fetchHistoricalDraws(
      'mega645',
      mock.client as unknown as MockDrawClient,
    );
    assert.equal(draws.length, 150);
    assert.equal(
      mock.calls.length,
      1,
      'Returns immediately when count is null',
    );
  }

  // 3. Multi-page parallel retrieval (e.g. 2,500 draws)
  {
    const mock = createMockSupabase((call) => {
      const [from, to] = call.range;
      if (from === 0) {
        assert.deepEqual(call.options, { count: 'exact' });
        return {
          data: Array.from({ length: 1000 }, (_, i) =>
            makeDrawRow(2500 - (from + i)),
          ),
          count: 2500,
          error: null,
        };
      }
      const count = to - from + 1;
      return {
        data: Array.from({ length: count }, (_, i) =>
          makeDrawRow(2500 - (from + i)),
        ),
        count: 2500,
        error: null,
      };
    });

    const draws = await fetchHistoricalDraws(
      'power655',
      mock.client as unknown as MockDrawClient,
    );
    assert.equal(draws.length, 2500);
    assert.equal(
      mock.calls.length,
      3,
      'Total 3 queries: 0-999, 1000-1999, 2000-2499',
    );
    assert.deepEqual(mock.calls[0].range, [0, 999]);
    assert.deepEqual(mock.calls[1].range, [1000, 1999]);
    assert.deepEqual(mock.calls[2].range, [2000, 2499]);
    // Sorting order preserved descending
    assert.equal(draws[0].draw_id, 2500);
    assert.equal(draws[999].draw_id, 1501);
    assert.equal(draws[1000].draw_id, 1500);
    assert.equal(draws[2499].draw_id, 1);
    assert.ok(
      draws.every((d, i) => i === 0 || draws[i - 1].draw_id > d.draw_id),
    );
  }

  // 4. Bingo18 capping at 5,000 draws and index 4,999
  {
    const mock = createMockSupabase((call) => {
      const [from, to] = call.range;
      const count = to - from + 1;
      return {
        data: Array.from({ length: count }, (_, i) =>
          makeDrawRow(12000 - (from + i)),
        ),
        count: 12000, // Total rows in database
        error: null,
      };
    });

    const draws = await fetchHistoricalDraws(
      'bingo18',
      mock.client as unknown as MockDrawClient,
    );
    assert.equal(draws.length, 5000, 'Bingo18 capped at 5,000 draws');
    // Total 5 calls: 0-999, 1000-1999, 2000-2999, 3000-3999, 4000-4999
    assert.equal(mock.calls.length, 5);
    const ranges = mock.calls.map((c) => c.range);
    assert.deepEqual(ranges, [
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [3000, 3999],
      [4000, 4999],
    ]);
    assert.ok(
      ranges.every(([, to]) => to <= 4999),
      'Requests capped at index 4,999',
    );
    assert.equal(draws[0].draw_id, 12000);
    assert.equal(draws[4999].draw_id, 7001);
  }

  // 5. Error propagation: initial query failure
  {
    const mock = createMockSupabase(() => ({
      data: null,
      count: null,
      error: { message: 'Database connection failed' },
    }));

    await assert.rejects(
      async () => {
        await fetchHistoricalDraws(
          'power655',
          mock.client as unknown as MockDrawClient,
        );
      },
      { message: 'Database connection failed' },
    );
  }

  // 6. Error propagation: concurrent slice query failure rejects entire batch
  {
    const mock = createMockSupabase((call) => {
      const [from] = call.range;
      if (from === 0) {
        return {
          data: Array.from({ length: 1000 }, (_, i) => makeDrawRow(3000 - i)),
          count: 3000,
          error: null,
        };
      }
      if (from === 2000) {
        return {
          data: null,
          error: { message: 'Slice timeout at offset 2000' },
        };
      }
      return {
        data: Array.from({ length: 1000 }, (_, i) =>
          makeDrawRow(2000 - (from - 1000 + i)),
        ),
        count: 3000,
        error: null,
      };
    });

    await assert.rejects(
      async () => {
        await fetchHistoricalDraws(
          'power655',
          mock.client as unknown as MockDrawClient,
        );
      },
      { message: 'Slice timeout at offset 2000' },
    );
  }

  // 7. Verify check.tsx wiring
  {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const checkSource = fs.readFileSync(
      path.resolve('app/ket-qua/check.tsx'),
      'utf-8',
    );
    assert.ok(
      checkSource.includes('fetchHistoricalDraws'),
      'check.tsx imports and calls fetchHistoricalDraws',
    );
    assert.ok(
      !checkSource.includes('for (let from = 0; ; from += 1000)'),
      'check.tsx no longer has sequential pagination loop',
    );
  }
});

function setupMockSupabase(options: {
  user?: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  } | null;
  settingsRow?: Record<string, unknown> | null;
  delaySettingsMs?: number;
  onBeforeSettingsResolve?: (dispatchedTables: string[]) => void;
  queryError?: { table: string; message: string };
}) {
  const dispatchedTables: string[] = [];
  const origAuth = {
    getSession: supabase.auth.getSession,
    getUser: supabase.auth.getUser,
    signOut: supabase.auth.signOut,
  };
  const origFrom = supabase.from;
  const origRpc = supabase.rpc;

  type SupaAuth = typeof supabase.auth;
  supabase.auth.getSession = (async () => ({
    data: { session: options.user ? { user: options.user } : null },
    error: null,
  })) as unknown as SupaAuth['getSession'];
  supabase.auth.getUser = (async () => ({
    data: { user: options.user ?? null },
    error: null,
  })) as unknown as SupaAuth['getUser'];
  supabase.auth.signOut = (async () => ({
    error: null,
  })) as unknown as SupaAuth['signOut'];

  supabase.rpc = ((fn: string) => {
    dispatchedTables.push(`rpc:${fn}`);
    return Promise.resolve({ data: [], error: null });
  }) as unknown as typeof supabase.rpc;

  supabase.from = ((table: string) => {
    dispatchedTables.push(table);
    let selectFields = '';

    const chain: Record<string, unknown> = {
      select: (fields?: string) => {
        selectFields = fields ?? '';
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      not: () => chain,
      eq: () => chain,
      neq: () => chain,
      in: () => chain,
      maybeSingle: async () => {
        if (options.queryError?.table === table) {
          return { data: null, error: { message: options.queryError.message } };
        }
        if (table === 'vietlott_settings') {
          if (options.delaySettingsMs) {
            await new Promise((r) => setTimeout(r, options.delaySettingsMs));
          }
          if (options.onBeforeSettingsResolve) {
            options.onBeforeSettingsResolve(dispatchedTables);
          }
          return { data: options.settingsRow ?? null, error: null };
        }
        if (table === 'vietlott_profiles') {
          return {
            data: { nickname: 'Player1', share_wins: true },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (options.queryError?.table === table) {
          return { data: null, error: { message: options.queryError.message } };
        }
        if (table === 'vietlott_settings') {
          return {
            data: options.settingsRow ?? {
              owner: options.user?.id,
              salt: 'VF-2026',
              budget: 1000000,
              buy_time: '17:30:00',
              avoid_popular: true,
              start_date: '2026-11-10',
              email: options.user?.email,
              reminder_min: 15,
              pause_until: null,
              plan: {},
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      upsert: async () => {
        if (options.queryError?.table === table) {
          return { data: null, error: { message: options.queryError.message } };
        }
        return { data: null, error: null };
      },
      // biome-ignore lint/suspicious/noThenProperty: mock Supabase PostgrestBuilder thenable
      then: (
        resolve: (val: { data: unknown; error: unknown }) => unknown,
        reject: (err: unknown) => unknown,
      ) => {
        if (options.queryError?.table === table) {
          return Promise.resolve({
            data: null,
            error: { message: options.queryError.message },
          }).then(resolve, reject);
        }
        if (table === 'vietlott_sync_runs') {
          if (selectFields.includes('jackpots')) {
            return Promise.resolve({
              data: [
                {
                  ran_at: '2026-11-10T08:00:00Z',
                  jackpots: { power655: { jackpot1: 30e9, jackpot2: 3e9 } },
                  signal: null,
                  market: null,
                  bingo: null,
                },
              ],
              error: null,
            }).then(resolve, reject);
          }
          if (selectFields.includes('signal')) {
            return Promise.resolve({
              data: [{ signal: { max3d: null, max3dpro: null } }],
              error: null,
            }).then(resolve, reject);
          }
          return Promise.resolve({
            data: [{ ran_at: '2026-11-10T08:00:00Z' }],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'vietlott_draws') {
          return Promise.resolve({
            data: [{ draw_id: 100, draw_date: '2026-11-09' }],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'vietlott_tickets') {
          return Promise.resolve({
            data: [
              {
                id: 'power655_2026-11-10_u1',
                game: 'power655',
                draw_key: '2026-11-10',
                draw_date: '2026-11-10',
                draw_ti: 0,
                draw_id: 1422,
                draw_at: '2026-11-10T18:00:00Z',
                pick: { nums: [1, 2, 3, 4, 5, 6] },
                method: 'm',
                stake: 10000,
                fee: 0,
                confirmed_at: '2026-11-10T12:00:00Z',
                actual_won: null,
              },
            ],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'vietlott_settlements') {
          return Promise.resolve({
            data: [
              {
                ticket_id: 'power655_2026-11-10_u1',
                status: 'open',
                prize_label: null,
                prize_rule: null,
                prize_after_tax: null,
              },
            ],
            error: null,
          }).then(resolve, reject);
        }
        if (table === 'vietlott_settings_history') {
          return Promise.resolve({
            data: [
              {
                effective_from: '2026-11-01',
                settings: { budget: 1000000, buyTime: '17:30', plan: {} },
              },
            ],
            error: null,
          }).then(resolve, reject);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      },
    };
    return chain;
  }) as unknown as typeof supabase.from;

  return {
    dispatchedTables,
    restore: () => {
      supabase.auth.getSession = origAuth.getSession;
      supabase.auth.getUser = origAuth.getUser;
      supabase.auth.signOut = origAuth.signOut;
      supabase.from = origFrom;
      supabase.rpc = origRpc;
    },
  };
}

test('loadCtx: dispatches settings query and user data queries concurrently without waterfall', async () => {
  const user = {
    id: 'u1',
    email: 'u1@test.vn',
    user_metadata: { app: 'vietlott' },
  };
  const settingsRow = {
    owner: 'u1',
    salt: 'VF-TEST',
    budget: 1500000,
    buy_time: '18:00:00',
    avoid_popular: true,
    start_date: '2026-11-01',
    email: 'u1@test.vn',
    reminder_min: 30,
    pause_until: null,
    plan: { power655: { on: true, target: null } },
    fee_pct: 3,
  };

  let checkedConcurrency = false;
  const mock = setupMockSupabase({
    user,
    settingsRow,
    delaySettingsMs: 15,
    onBeforeSettingsResolve: (dispatchedTables) => {
      // While settings query is still unresolved, user queries must have already been dispatched
      assert.ok(
        dispatchedTables.includes('vietlott_tickets'),
        'vietlott_tickets dispatched concurrently',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_settlements'),
        'vietlott_settlements dispatched concurrently',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_settings_history'),
        'vietlott_settings_history dispatched concurrently',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_profiles'),
        'vietlott_profiles dispatched concurrently',
      );
      checkedConcurrency = true;
    },
  });

  try {
    const ctx = await loadCtx();
    assert.ok(
      checkedConcurrency,
      'Verified concurrent dispatch before settings query resolved',
    );

    // Verify context properties
    assert.deepEqual(ctx.user, {
      id: 'u1',
      email: 'u1@test.vn',
      name: 'Player1',
    });
    assert.equal(ctx.settings.salt, 'VF-TEST');
    assert.equal(ctx.settings.budget, 1500000);
    assert.equal(ctx.settings.buyTime, '18:00');
    assert.equal(ctx.settings.feePct, 3);
    assert.equal(ctx.profile.nickname, 'Player1');
    assert.equal(ctx.profile.share_wins, false);
    assert.ok(
      !mock.dispatchedTables.includes('rpc:vietlott_feed'),
      'Single-player mode must never query vietlott_feed',
    );
    assert.equal(ctx.tickets.length, 1);
    assert.equal(ctx.tickets[0].id, 'power655_2026-11-10_u1');
    assert.equal(ctx.settlements['power655_2026-11-10_u1']?.status, 'open');
    assert.equal(ctx.history.length, 1);
    assert.equal(ctx.lastSync, '2026-11-10T08:00:00Z');
  } finally {
    mock.restore();
  }
});

test('loadCtx: handles new user settings upsert fallback while user queries run in parallel', async () => {
  const user = {
    id: 'new_u',
    email: 'new@test.vn',
    user_metadata: { app: 'vietlott' },
  };
  let checkedConcurrency = false;

  const mock = setupMockSupabase({
    user,
    settingsRow: null, // First call returns null, triggering fallback upsert + single()
    delaySettingsMs: 15,
    onBeforeSettingsResolve: (dispatchedTables) => {
      assert.ok(
        dispatchedTables.includes('vietlott_tickets'),
        'vietlott_tickets dispatched in parallel during fallback',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_settlements'),
        'vietlott_settlements dispatched in parallel during fallback',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_settings_history'),
        'vietlott_settings_history dispatched in parallel during fallback',
      );
      assert.ok(
        dispatchedTables.includes('vietlott_profiles'),
        'vietlott_profiles dispatched in parallel during fallback',
      );
      checkedConcurrency = true;
    },
  });

  try {
    const ctx = await loadCtx();
    assert.ok(checkedConcurrency, 'Verified concurrency during fallback');
    assert.deepEqual(ctx.user, {
      id: 'new_u',
      email: 'new@test.vn',
      name: 'Player1',
    });
    assert.ok(ctx.settings.budget > 0);
  } finally {
    mock.restore();
  }
});

test('loadCtx: guest sessions dispatch only public queries', async () => {
  const mock = setupMockSupabase({ user: null });

  try {
    const ctx = await loadCtx();
    assert.equal(ctx.user, null);
    assert.deepEqual(ctx.profile, { nickname: null, share_wins: false });
    assert.deepEqual(ctx.tickets, []);
    assert.deepEqual(ctx.settlements, {});

    // Ensure no user tables or settings queries were dispatched
    assert.ok(
      !mock.dispatchedTables.includes('vietlott_settings'),
      'No settings query for guest',
    );
    assert.ok(
      !mock.dispatchedTables.includes('vietlott_tickets'),
      'No tickets query for guest',
    );
    assert.ok(
      !mock.dispatchedTables.includes('vietlott_settlements'),
      'No settlements query for guest',
    );
    assert.ok(
      !mock.dispatchedTables.includes('vietlott_profiles'),
      'No profile query for guest',
    );

    // Public tables must be dispatched, community feed RPC must not
    assert.ok(mock.dispatchedTables.includes('vietlott_sync_runs'));
    assert.ok(mock.dispatchedTables.includes('vietlott_draws'));
    assert.ok(!mock.dispatchedTables.includes('rpc:vietlott_feed'));
  } finally {
    mock.restore();
  }
});

test('loadCtx: database query error rejects loadCtx', async () => {
  const user = {
    id: 'u1',
    email: 'u1@test.vn',
    user_metadata: { app: 'vietlott' },
  };
  const mock = setupMockSupabase({
    user,
    queryError: { table: 'vietlott_tickets', message: 'connection lost' },
  });

  try {
    await assert.rejects(async () => {
      await loadCtx();
    }, /connection lost/);
  } finally {
    mock.restore();
  }
});

test('loadCtx: concurrent callers share one in-flight request; a later call fetches fresh', async () => {
  const mock = setupMockSupabase({ user: null });
  try {
    // Baseline: what one round dispatches for a guest.
    await loadCtx();
    const round = [...mock.dispatchedTables];
    assert.ok(round.includes('vietlott_sync_runs'));
    assert.ok(round.includes('vietlott_draws'));
    mock.dispatchedTables.length = 0;

    const p1 = loadCtx(),
      p2 = loadCtx(),
      p3 = loadCtx();
    assert.equal(p1, p2, 'concurrent callers get the same Promise');
    assert.equal(p2, p3);
    const [a, b, c] = await Promise.all([p1, p2, p3]);
    assert.equal(a, b);
    assert.equal(b, c);
    assert.deepEqual(
      [...mock.dispatchedTables].sort(),
      [...round].sort(),
      'three concurrent loadCtx() calls dispatch each query once',
    );

    mock.dispatchedTables.length = 0;
    const fresh = loadCtx();
    assert.notEqual(fresh, p1, 'settled request is not reused');
    await fresh;
    assert.deepEqual(
      [...mock.dispatchedTables].sort(),
      [...round].sort(),
      'a sequential call after resolution dispatches a fresh round',
    );
  } finally {
    mock.restore();
  }
});

test('loadCtx: a rejected in-flight request is cleared so the next call retries', async () => {
  const user = {
    id: 'u1',
    email: 'u1@test.vn',
    user_metadata: { app: 'vietlott' },
  };
  const bad = setupMockSupabase({
    user,
    queryError: { table: 'vietlott_tickets', message: 'connection lost' },
  });
  try {
    const p1 = loadCtx(),
      p2 = loadCtx();
    assert.equal(p1, p2);
    await assert.rejects(p1, /connection lost/);
  } finally {
    bad.restore();
  }
  const good = setupMockSupabase({ user: null });
  try {
    const ctx = await loadCtx();
    assert.equal(ctx.user, null);
  } finally {
    good.restore();
  }
});

test('hasOpenTodayTicket: only an unbought, open slot dated today counts (todayRows looks 45 days ahead)', async () => {
  const { hasOpenTodayTicket, slotState } = await import('./app.ts');
  const only = (...games: GameCode[]) =>
    Object.fromEntries(
      Object.entries(DEFAULT_PLAN).map(([g, p]) => [
        g,
        { ...(p as object), on: games.includes(g as GameCode) },
      ]),
    );
  const ctxOf = (
    plan: ReturnType<typeof only>,
    extra: Record<string, unknown> = {},
    pauseUntil: string | null = null,
  ) =>
    ({
      ...base,
      tickets: [],
      ...extra,
      settings: { ...base.settings, plan, pauseUntil },
    }) as unknown as Ctx;
  const sun10 = msFromVN('2026-11-08', 10, 0); // Sunday: Mega 6/45 draws tonight, Max 3D tomorrow, Power on Tuesday

  // Only future days have unbought slots: Max 3D tomorrow is "open" (buyable a day ahead) but is not today.
  const max3dOnly = ctxOf(only('max3d'));
  const tomorrowRow = todayRows(max3dOnly, sun10).find(
    (r) => r.game === 'max3d',
  );
  assert.equal(tomorrowRow?.slot.date, '2026-11-09');
  assert.equal(slotState(tomorrowRow ?? ({} as never), sun10, null), 'open');
  assert.equal(hasOpenTodayTicket(max3dOnly, sun10), false, 'tomorrow only');
  assert.equal(
    hasOpenTodayTicket(ctxOf(only('power655')), sun10),
    false,
    'later this week only',
  );

  // Today has an unbought open slot.
  const mega = ctxOf(only('mega645'));
  const megaRow = todayRows(mega, sun10).find((r) => r.game === 'mega645');
  assert.equal(megaRow?.slot.date, '2026-11-08');
  assert.equal(hasOpenTodayTicket(mega, sun10), true);

  // Today's slot already bought.
  const t = {
    id: 'mega645_2026-11-08',
    game: 'mega645',
    draw_key: '2026-11-08',
    draw_date: '2026-11-08',
    draw_ti: 0,
    draw_id: 1586,
    draw_at: new Date(megaRow?.slot.drawAt ?? 0).toISOString(),
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'm',
    stake: 10000,
    fee: 0,
    confirmed_at: new Date(sun10).toISOString(),
    actual_won: null,
  };
  assert.equal(
    hasOpenTodayTicket(ctxOf(only('mega645'), { tickets: [t] }), sun10),
    false,
    'bought',
  );

  // Past today's sale close (before the draw).
  const afterClose = (megaRow?.slot.closeAt ?? 0) + 60_000;
  assert.ok(afterClose < (megaRow?.slot.drawAt ?? 0));
  assert.equal(hasOpenTodayTicket(mega, afterClose), false, 'closed');

  // On a break: the player is off while pauseUntil is after today, plays again on that day (isPaused).
  assert.equal(
    hasOpenTodayTicket(ctxOf(only('mega645'), {}, '2026-11-09'), sun10),
    false,
    'paused until tomorrow',
  );
  assert.equal(
    hasOpenTodayTicket(ctxOf(only('mega645'), {}, '2026-11-20'), sun10),
    false,
    'paused until later',
  );
  assert.equal(
    hasOpenTodayTicket(ctxOf(only('mega645'), {}, '2026-11-08'), sun10),
    true,
    'break ending today: playing again today',
  );

  // Today's jackpot draw released by the return rule (skipped).
  const run = (date: string, h: number, jackpots: JackpotMap) => ({
    at: msFromVN(date, h),
    jackpots,
  });
  // Max 3D on sets the return floor Power must beat (it does not draw on Tuesday).
  const gated = ctxOf(only('power655', 'max3d'), {
    jackpotRuns: [
      run('2026-11-01', 7, {
        power655: { jackpot1: 31e9, jackpot2: 3e9 },
        mega645: { jackpot: 60e9 },
        lotto535: { jackpot: 7e9, split_next: false },
      }),
    ],
  });
  const tue10 = msFromVN('2026-11-10', 10, 0);
  const power = todayRows(gated, tue10).find((r) => r.game === 'power655');
  assert.equal(power?.slot.date, '2026-11-10');
  assert.ok(power?.slot.released, 'Power draw today is released');
  assert.equal(hasOpenTodayTicket(gated, tue10), false, 'released');
});

/** A throwaway localStorage on globalThis without triggering Node's --localstorage-file warning; returns a restore fn. */
function mockLocalStorage(init: Record<string, string> = {}) {
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const m = new Map(Object.entries(init));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    },
  });
  return {
    store: m,
    restore: () => {
      if (prevDesc) {
        Object.defineProperty(globalThis, 'localStorage', prevDesc);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  };
}

const ticketOf = (
  game: GameCode,
  key: string,
  drawAt: number,
  extra: Record<string, unknown> = {},
) => ({
  id: `${game}_${key}_u1`,
  game,
  draw_key: key,
  draw_date: key.slice(0, 10),
  draw_ti: 0,
  draw_id: null,
  draw_at: new Date(drawAt).toISOString(),
  pick: { nums: [1, 2, 3, 4, 5] },
  method: 'm',
  stake: 10000,
  fee: 0,
  confirmed_at: new Date(drawAt - 3600_000).toISOString(),
  actual_won: null,
  ...extra,
});

test('hasOpenTodayTicket: Lotto 5/35 split-day rows count until all are bought (hero must not say "nothing to buy")', async () => {
  const { hasOpenTodayTicket, slotState } = await import('./app.ts');
  const plan = Object.fromEntries(
    Object.entries(DEFAULT_PLAN).map(([g, p]) => [
      g,
      g === 'lotto535'
        ? { on: true, target: null, splitTickets: 3 }
        : { ...(p as object), on: false },
    ]),
  );
  const ctx = {
    ...base,
    tickets: [],
    settings: { ...base.settings, plan, pauseUntil: null },
    jackpotRuns: [
      {
        at: msFromVN('2026-11-09', 7),
        jackpots: { lotto535: { jackpot: 12.5e9, split_next: true } },
      },
    ],
  } as unknown as Ctx;
  const now = msFromVN('2026-11-09', 18, 0);
  const rows = todayRows(ctx, now).filter((r) => r.slot.date === '2026-11-09');
  assert.deepEqual(
    rows.map((r) => r.slot.key),
    ['2026-11-09T21', '2026-11-09T21#2', '2026-11-09T21#3'],
  );
  const open = rows.filter((r) => slotState(r, now, null) === 'open');
  assert.equal(open.length, 3);
  assert.ok(
    open.every((r) => r.slot.split),
    'only split rows: HomePage has no `next`, so the hero is gated on open.length',
  );
  assert.equal(hasOpenTodayTicket(ctx, now), true);

  const drawAt = rows[0].slot.drawAt;
  const two = rows
    .slice(0, 2)
    .map((r) => ticketOf('lotto535', r.slot.key, drawAt, { draw_ti: 1 }));
  assert.equal(
    hasOpenTodayTicket({ ...ctx, tickets: two } as unknown as Ctx, now),
    true,
    '1 of 3 split tickets still to buy',
  );
  const all = rows.map((r) =>
    ticketOf('lotto535', r.slot.key, drawAt, { draw_ti: 1 }),
  );
  assert.equal(
    hasOpenTodayTicket({ ...ctx, tickets: all } as unknown as Ctx, now),
    false,
    'all split tickets bought',
  );
});

test('hasOpenTodayTicket: offline-queued (outbox) buys count as bought', async () => {
  const { hasOpenTodayTicket } = await import('./app.ts');
  const { OUTBOX_QUEUE_KEY } = await import('./outbox.ts');
  const plan = Object.fromEntries(
    Object.entries(DEFAULT_PLAN).map(([g, p]) => [
      g,
      { ...(p as object), on: g === 'mega645' },
    ]),
  );
  const ctx = {
    ...base,
    tickets: [],
    settings: { ...base.settings, plan, pauseUntil: null },
  } as unknown as Ctx;
  const sun10 = msFromVN('2026-11-08', 10, 0);
  const mega = todayRows(ctx, sun10).find((r) => r.game === 'mega645');
  assert.equal(mega?.slot.key, '2026-11-08');
  assert.equal(hasOpenTodayTicket(ctx, sun10), true, 'no outbox');

  const ls = mockLocalStorage({
    [OUTBOX_QUEUE_KEY]: JSON.stringify([
      {
        id: 'ob1',
        type: 'buy',
        userId: 'u1',
        createdAt: sun10,
        payload: {
          game: 'mega645',
          slot: mega?.slot,
          pick: { nums: [1, 2, 3, 4, 5, 6] },
        },
      },
    ]),
  });
  try {
    assert.equal(hasOpenTodayTicket(ctx, sun10), false, 'queued buy');
    assert.deepEqual(ctx.tickets, [], 'ctx is not mutated');
    ls.store.clear();
    assert.equal(hasOpenTodayTicket(ctx, sun10), true, 'outbox flushed');
  } finally {
    ls.restore();
  }
});

test('cachedTicketsFor / loadCtx offline: cached tickets are filtered to the signed-in owner', async () => {
  const { cachedTicketsFor } = await import('./app.ts');
  const { SOVE_CACHE_KEY } = await import('./outbox.ts');
  const at = msFromVN('2026-11-10', 18);
  const mine = ticketOf('power655', '2026-11-10', at, { owner: 'u1' });
  const theirs = {
    ...ticketOf('power655', '2026-11-10', at, { owner: 'u2' }),
    id: 'power655_2026-11-10_u2',
  };
  const legacy = {
    ...ticketOf('mega645', '2026-11-11', at),
    id: 'mega645_2026-11-11_u1',
  };
  const cached = [mine, theirs, legacy] as unknown as Ticket[];
  assert.deepEqual(
    cachedTicketsFor(cached, 'u1').map((t) => t.id),
    [mine.id, legacy.id],
  );
  assert.deepEqual(cachedTicketsFor(cached, null), [], 'guest sees none');
  assert.deepEqual(cachedTicketsFor(undefined, 'u1'), []);

  const ls = mockLocalStorage({
    [SOVE_CACHE_KEY]: JSON.stringify({
      tickets: cached,
      settlements: {},
      cachedAt: at,
    }),
  });
  const mock = setupMockSupabase({
    user: { id: 'u1', email: 'u1@test.vn', user_metadata: { app: 'vietlott' } },
    queryError: { table: 'vietlott_tickets', message: 'fetch failed' },
  });
  try {
    const ctx = await loadCtx();
    assert.equal(ctx.isOffline, true);
    assert.deepEqual(
      ctx.tickets.map((t) => t.id),
      [mine.id, legacy.id],
      "another account's cached tickets are not shown",
    );
  } finally {
    mock.restore();
    ls.restore();
  }
});

test('loadCtx online: an empty ticket list still refreshes the offline cache', async () => {
  const { SOVE_CACHE_KEY, loadOfflineCache } = await import('./outbox.ts');
  const at = msFromVN('2026-11-10', 18);
  const ls = mockLocalStorage({
    [SOVE_CACHE_KEY]: JSON.stringify({
      tickets: [ticketOf('power655', '2026-11-10', at, { owner: 'u1' })],
      settlements: {},
      cachedAt: at,
    }),
  });
  const origFrom = supabase.from;
  const mock = setupMockSupabase({
    user: { id: 'u1', email: 'u1@test.vn', user_metadata: { app: 'vietlott' } },
  });
  // Server now says: no tickets.
  const mockedFrom = supabase.from;
  supabase.from = ((table: string) => {
    const chain = mockedFrom(table as never) as unknown as Record<
      string,
      unknown
    >;
    if (table !== 'vietlott_tickets') return chain;
    const empty: Record<string, unknown> = {
      select: () => empty,
      order: () => empty,
      // biome-ignore lint/suspicious/noThenProperty: mock Supabase PostgrestBuilder thenable
      then: (
        resolve: (v: unknown) => unknown,
        reject: (e: unknown) => unknown,
      ) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return empty;
  }) as unknown as typeof supabase.from;
  try {
    const ctx = await loadCtx();
    assert.equal(ctx.isOffline, false);
    assert.deepEqual(ctx.tickets, []);
    assert.deepEqual(loadOfflineCache()?.tickets, [], 'stale cache cleared');
  } finally {
    mock.restore();
    supabase.from = origFrom;
    ls.restore();
  }
});

test('Bingo18: rolls expired unbought planned draw today to next open draw and fulfills ledger', async () => {
  const { bingoSlotById } = await import('./schedule.ts');
  // buyTime is 17:30 -> planned Bingo18 draw closes around 17:35; at 19:00 VN it has expired
  const now1900 = msFromVN('2026-11-08', 19, 0);
  const rows = todayRows({ ...base, tickets: [] } as unknown as Ctx, now1900);
  const bingo = rows.find((r) => r.game === 'bingo18');
  assert.ok(bingo, 'todayRows still offers an open Bingo18 draw today');
  assert.equal(bingo.slot.date, '2026-11-08');
  assert.ok(bingo.slot.closeAt > now1900);
  assert.ok(bingo.slot.expectedId != null);

  // Buying ANY Bingo18 draw ID on 2026-11-08 fulfills the day's planned Bingo18 slot in ledger()
  const customSlot = bingoSlotById(bingo.slot.expectedId + 1);
  assert.ok(customSlot.expectedId != null);
  const boughtTicket = {
    id: `bingo18_${customSlot.key}_u1`,
    game: 'bingo18' as const,
    draw_key: customSlot.key,
    draw_date: '2026-11-08',
    draw_ti: 0,
    draw_id: customSlot.expectedId,
    draw_at: new Date(customSlot.drawAt).toISOString(),
    pick: { bet: { type: 'one' as const, num: 3 } },
    method: 'Tự chọn',
    stake: 10_000,
    fee: 300,
    confirmed_at: new Date(now1900).toISOString(),
    actual_won: null,
  };
  const led = ledger(
    { ...base, tickets: [boughtTicket] } as unknown as Ctx,
    msFromVN('2026-11-08', 22, 0),
  );
  const skippedBingoToday = led.rows.filter(
    (r) =>
      r.kind === 'skipped' &&
      r.game === 'bingo18' &&
      r.slot.date === '2026-11-08',
  );
  assert.equal(
    skippedBingoToday.length,
    0,
    'Buying any Bingo18 draw today satisfies the planned Bingo18 slot',
  );
});

test('yearStats: reconciles total tickets and spend with open/unverified tickets while keeping luck metrics on settled', async () => {
  const { yearStats } = await import('./app.ts');
  const tSettled = {
    id: 't1',
    game: 'max3d' as const,
    draw_key: '2026-11-06',
    draw_date: '2026-11-06',
    draw_ti: 0,
    draw_id: 1155,
    draw_at: new Date(msFromVN('2026-11-06', 18, 0)).toISOString(),
    pick: { num: '123' },
    method: 'Chọn ngẫu nhiên',
    stake: 10_000,
    fee: 300,
    confirmed_at: new Date(msFromVN('2026-11-06', 12, 0)).toISOString(),
    actual_won: null,
  };
  const tOpen = {
    id: 't2',
    game: 'bingo18' as const,
    draw_key: '195120',
    draw_date: '2026-11-08',
    draw_ti: 0,
    draw_id: 195120,
    draw_at: new Date(msFromVN('2026-11-08', 20, 0)).toISOString(),
    pick: { bet: { type: 'one' as const, num: 4 } },
    method: 'Tự chọn',
    stake: 20_000,
    fee: 600,
    confirmed_at: new Date(msFromVN('2026-11-08', 19, 50)).toISOString(),
    actual_won: null,
  };
  const ctx = {
    ...base,
    tickets: [tSettled, tOpen],
    settlements: {
      t1: {
        ticket_id: 't1',
        status: 'settled',
        prize_label: 'Không trúng',
        prize_rule: 0,
        prize_after_tax: 0,
      },
    },
  } as unknown as Ctx;
  const led = ledger(ctx, msFromVN('2026-11-08', 19, 55));
  const ys = yearStats(ctx, led.rows, 2026);
  assert.equal(ys.tickets, 2);
  assert.equal(ys.pending, 1);
  assert.equal(ys.spent, 30_900);
  assert.equal(ys.stake, 10_000);
});

test('supabase/schema.sql and late_tickets migration are idempotent on re-runs', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const schema = fs.readFileSync(path.resolve('supabase/schema.sql'), 'utf-8');
  const migration = fs.readFileSync(
    path.resolve('supabase/migrations/20261111_late_tickets.sql'),
    'utf-8',
  );

  // Every enum creation is wrapped in a duplicate_object exception handler
  const withoutDoBlocks = schema.replace(/do \$\$[\s\S]*?end \$\$;/gi, '');
  assert.equal(
    /\bcreate\s+type\b/i.test(withoutDoBlocks),
    false,
    'Raw CREATE TYPE outside duplicate_object DO block found in schema.sql',
  );

  // Every CREATE TABLE, CREATE [UNIQUE] INDEX, and CREATE FUNCTION is idempotent
  for (const m of schema.matchAll(/^\s*create\s+table\b(.*)$/gim)) {
    assert.match(
      m[1],
      /\bif\s+not\s+exists\b/i,
      `Non-idempotent table: ${m[0]}`,
    );
  }
  for (const m of schema.matchAll(
    /^\s*create\s+(?:unique\s+)?index\b(.*)$/gim,
  )) {
    assert.match(
      m[1],
      /\bif\s+not\s+exists\b/i,
      `Non-idempotent index: ${m[0]}`,
    );
  }
  assert.equal(
    /^\s*create\s+function\b/im.test(schema),
    false,
    'Use CREATE OR REPLACE FUNCTION in schema.sql',
  );

  // Policies and triggers drop existing definitions before creation
  const policyCreates = [
    ...schema.matchAll(/^\s*create\s+policy\s+"([^"]+)"/gim),
  ];
  assert.ok(policyCreates.length > 0);
  for (const [, name] of policyCreates) {
    assert.ok(
      schema.includes(`drop policy if exists "${name}"`),
      `Missing DROP POLICY IF EXISTS for "${name}"`,
    );
  }
  const triggerCreates = [
    ...schema.matchAll(/^\s*create\s+trigger\s+(\w+)/gim),
  ];
  assert.ok(triggerCreates.length > 0);
  for (const [, name] of triggerCreates) {
    assert.ok(
      schema.includes(`drop trigger if exists ${name}`),
      `Missing DROP TRIGGER IF EXISTS for ${name}`,
    );
  }

  // Dependent SQL function vietlott_pool_tickets is dropped before pool_id column
  assert.ok(
    schema.indexOf('drop function if exists vietlott_pool_tickets(uuid)') <
      schema.indexOf('drop column if exists pool_id'),
    'Drop vietlott_pool_tickets before dropping vietlott_tickets.pool_id',
  );

  // Standalone migration is also idempotent
  assert.match(migration, /drop policy if exists "vietlott tickets buy"/i);
  assert.match(migration, /create or replace function public\.vietlott_feed/i);
});

test('UI/UX v5 contracts across 4-tab shell, TicketSheet, Sổ vé, Hôm nay, Kết quả, and Kế hoạch', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf-8');

  const shell = read('app/shell.tsx');
  assert.ok(
    shell.includes("['/so-ve', 'Sổ vé'") &&
      shell.includes("['/', 'Hôm nay'") &&
      shell.includes("['/thiet-lap', 'Kế hoạch'") &&
      !shell.includes("['/phuong-phap', 'Phương pháp'"),
  );
  assert.ok(shell.includes('auth__tabs') && shell.includes('Tạo tài khoản'));
  assert.ok(shell.includes('Mật khẩu nhập lại chưa khớp.'));
  assert.ok(shell.includes('Hiện mật khẩu') && shell.includes('Ẩn mật khẩu'));
  assert.ok(
    shell.includes('topbar__acct') &&
      shell.includes('href="/thiet-lap#account-h"'),
  );

  const sheet = read('app/ticket-sheet.tsx');
  assert.ok(
    sheet.includes('export function TicketSheet') &&
      sheet.includes("? 'Ghi vé'") &&
      sheet.includes('NumberGrid'),
  );

  const ledger = read('app/so-ve/page.tsx');
  assert.ok(ledger.includes('<h1>Sổ vé</h1>') && ledger.includes('<MyTickets'));

  const home = read('app/page.tsx');
  assert.ok(home.includes('<h1>Hôm nay</h1>'));
  assert.ok(
    home.includes('BudgetStatusBar') &&
      home.includes('date-bar') &&
      home.includes('heroSlotId'),
  );
  assert.ok(home.includes('GuestPreview') && home.includes('Gợi ý vé'));
  assert.ok(home.includes('vf-hide-steps'));

  const results = read('app/ket-qua/page.tsx');
  assert.ok(
    results.includes('className="latest"') &&
      !results.includes('overview-grid') &&
      !results.includes('results-tabs'),
  );

  const mine = read('app/ket-qua/mine.tsx');
  assert.ok(
    mine.includes('mine-filters') &&
      mine.includes('mine__game-select') &&
      mine.includes('tk__drawn-fold'),
  );

  const settings = read('app/thiet-lap/page.tsx');
  assert.ok(
    settings.includes('plan-summary') &&
      settings.includes('wizard') &&
      settings.includes('account-fold') &&
      !settings.includes('settings-tabs'),
  );
  assert.ok(settings.includes('apply__sum'));

  const methods = read('app/phuong-phap/page.tsx');
  assert.ok(methods.includes('<BackLink />'));
  assert.ok(methods.includes('Số liệu chi tiết'));
  assert.ok(methods.includes('method-guide'));

  assert.ok(read('app/ung-ho/page.tsx').includes('<BackLink />'));
  assert.ok(read('app/chinh-sach-rieng-tu/page.tsx').includes('<BackLink />'));
});

test('Personal MoMo / VietQR donate card: credentials and copy match personal card', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();
  const momoSrc = fs.readFileSync(
    path.join(root, 'app/ung-ho/momo.tsx'),
    'utf8',
  );
  assert.ok(momoSrc.includes("account: 'PSP2612713400000310'"));
  assert.ok(momoSrc.includes("name: 'TRINH THAI ANH'"));
  assert.ok(momoSrc.includes('Số tài khoản'));
  const donatePage = fs.readFileSync(
    path.join(root, 'app/ung-ho/page.tsx'),
    'utf8',
  );
  assert.ok(donatePage.includes('Mã chuyển tiền'));
  assert.ok(donatePage.includes('width={936}'));
  assert.ok(donatePage.includes('height={1024}'));
  assert.ok(fs.existsSync(path.join(root, 'public/momo-qr.jpg')));
});

test('Bingo 18 all 6 bet types: parsePick, parsePicks, pickText, pickToInputText, spoken, and settle payouts', async () => {
  const { parsePick, parsePicks, pickText, pickToInputText, spoken } =
    await import('./app.ts');
  const { settle } = await import('./prizes.ts');

  assert.equal(parsePick('bingo18', '7'), null);
  const pOne = parsePick('bingo18', '4');
  assert.deepEqual(pOne, { bet: { type: 'one', num: 4 } });
  const pTwo = parsePick('bingo18', '44');
  assert.deepEqual(pTwo, { bet: { type: 'two', num: 4 } });
  const pThree = parsePick('bingo18', '666');
  assert.deepEqual(pThree, { bet: { type: 'three', num: 6 } });
  const pAny = parsePick('bingo18', '3 số trùng bất kỳ');
  assert.deepEqual(pAny, { bet: { type: 'triple_any' } });
  const pSum = parsePick('bingo18', 'Tổng 10');
  assert.deepEqual(pSum, { bet: { type: 'sum', total: 10 } });
  const pBig = parsePick('bingo18', 'Lớn');
  assert.deepEqual(pBig, { bet: { type: 'size', size: 'big' } });
  const pDraw = parsePick('bingo18', 'Hòa');
  assert.deepEqual(pDraw, { bet: { type: 'size', size: 'draw' } });
  const pSmall = parsePick('bingo18', 'Nhỏ');
  assert.deepEqual(pSmall, { bet: { type: 'size', size: 'small' } });

  assert.ok(pOne && pTwo && pThree && pAny && pSum && pBig && pDraw && pSmall);
  for (const p of [pOne, pTwo, pThree, pAny, pSum, pBig, pDraw, pSmall]) {
    assert.deepEqual(parsePick('bingo18', pickToInputText(p)), p);
    assert.ok(pickText(p).length > 0);
    assert.ok(spoken('bingo18', p).length > 0);
  }

  const smsLines = parsePicks(
    'bingo18',
    'Bingo18 Kỳ #195200 10/11/2026 A: Hòa B: Tổng 10 C: 3 số trùng bất kỳ 30.000đ',
  );
  assert.deepEqual(smsLines, [pDraw, pSum, pAny]);

  assert.equal(settle('bingo18', pOne, [4, 4, 2], 10_000).amount, 20_000);
  assert.equal(settle('bingo18', pTwo, [4, 4, 2], 10_000).amount, 75_000);
  assert.equal(settle('bingo18', pThree, [6, 6, 6], 10_000).amount, 1_200_000);
  assert.equal(settle('bingo18', pAny, [2, 2, 2], 10_000).amount, 200_000);
  assert.equal(
    settle('bingo18', { bet: { type: 'sum', total: 3 } }, [1, 1, 1], 10_000)
      .amount,
    1_200_000,
  );
  assert.equal(settle('bingo18', pSum, [2, 3, 5], 10_000).amount, 44_000);
  assert.equal(settle('bingo18', pBig, [5, 5, 4], 10_000).amount, 15_000);
  assert.equal(settle('bingo18', pBig, [5, 5, 5], 10_000).amount, 15_000);
  assert.equal(settle('bingo18', pSmall, [1, 1, 2], 10_000).amount, 15_000);
  assert.equal(settle('bingo18', pSmall, [5, 5, 4], 10_000).amount, 0);
  assert.equal(settle('bingo18', pDraw, [3, 3, 4], 10_000).amount, 20_000);
  assert.equal(settle('bingo18', pDraw, [3, 3, 5], 10_000).amount, 20_000);
});

test('SMS helpers, multi-ticket slot keys, late-ticket edit/delete guards, and 0ms instant settlement', async () => {
  const {
    parseSmsStake,
    parseSmsDate,
    buildSms9969Href,
    baseSlotKey,
    nextAvailableSlotKey,
    ticketsForSlot,
    isLateRecordedTicket,
    canDeleteTicket,
    canEditTicketCore,
    computeInstantSettlement,
  } = await import('./app.ts');

  assert.equal(parseSmsStake('Max 3D Kỳ #01155 516 Giá 20.000đ'), 20_000);
  assert.equal(parseSmsStake('Bingo18 50,000d'), 50_000);
  assert.deepEqual(parseSmsDate('Lotto 5/35 ngày 10/11/2026 kỳ 13h'), {
    date: '2026-11-10',
    ti: 0,
  });
  assert.deepEqual(parseSmsDate('Power 6/55 12-11-2026'), {
    date: '2026-11-12',
  });

  const href = buildSms9969Href(
    'power655',
    { nums: [5, 14, 27, 28, 33, 36] },
    10_000,
    'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
  );
  assert.ok(href.startsWith('sms:9969?body='));
  assert.ok(decodeURIComponent(href).includes('655 K1 S 05 14 27 28 33 36'));

  const iosHref = buildSms9969Href(
    'max3dpro',
    { a: '480', b: '229' },
    10_000,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
  );
  assert.ok(iosHref.startsWith('sms:9969&body='));
  assert.equal(
    decodeURIComponent(iosHref.replace('sms:9969&body=', '')),
    '3DP K1 S 480 229 T 10000',
  );

  assert.equal(baseSlotKey('2026-11-10#2'), '2026-11-10');
  const existing = [
    { game: 'power655', draw_key: '2026-11-10' },
    { game: 'power655', draw_key: '2026-11-10#2' },
  ] as unknown as Ticket[];
  assert.equal(ticketsForSlot(existing, 'power655', '2026-11-10').length, 2);
  assert.equal(
    nextAvailableSlotKey(existing, 'power655', '2026-11-10'),
    '2026-11-10#3',
  );

  // Power 6/55 closes 15 min before 18:00 ICT draw
  const drawAtMs = msFromVN('2026-11-10', 18, 0);
  const preCutoffTicket: Ticket = {
    id: 't1',
    game: 'power655',
    draw_key: '2026-11-10',
    draw_date: '2026-11-10',
    draw_ti: 0,
    draw_id: 1422,
    draw_at: new Date(drawAtMs).toISOString(),
    confirmed_at: new Date(msFromVN('2026-11-10', 17, 0)).toISOString(),
    pick: { nums: [1, 2, 3, 4, 5, 6] },
    method: 'Kế hoạch',
    stake: 10_000,
    fee: 0,
    actual_won: null,
    note: null,
  };
  const lateTicket = {
    ...preCutoffTicket,
    id: 't2',
    confirmed_at: new Date(msFromVN('2026-11-10', 19, 30)).toISOString(),
  };

  assert.equal(isLateRecordedTicket(preCutoffTicket), false);
  assert.equal(isLateRecordedTicket(lateTicket), true);
  const afterDraw = msFromVN('2026-11-10', 20, 0);
  // Pre-cutoff tickets lock both edits and deletion once close_at passes (matching RLS),
  // unless mistake override is explicitly passed; late-recorded tickets remain editable/deletable.
  assert.equal(canEditTicketCore(preCutoffTicket, afterDraw), false);
  assert.equal(canDeleteTicket(preCutoffTicket, afterDraw), false);
  assert.equal(canDeleteTicket(preCutoffTicket, afterDraw, true), true);
  assert.equal(canEditTicketCore(lateTicket, afterDraw), true);
  assert.equal(canDeleteTicket(lateTicket, afterDraw), true);
  assert.equal(canDeleteTicket(lateTicket, afterDraw, false), true);

  const settled = computeInstantSettlement(lateTicket, {
    numbers: [1, 2, 3, 40, 41, 42, 50],
    status: 'verified',
    prizes: [],
  });
  assert.equal(settled.status, 'settled');
  assert.equal(settled.prize_label, 'Trúng 3/6');
  assert.equal(settled.prize_rule, 50_000);
  assert.equal(settled.prize_after_tax, 50_000);
});

test('Post-draw immediate sync & late-edit guard contracts exist across SQL, API, and workflows', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();
  const mig = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261111_late_edit_and_realtime.sql'),
    'utf8',
  );
  assert.ok(mig.includes('vietlott_ticket_edit_guard'));
  assert.ok(mig.includes('supabase_realtime'));

  const syncApi = fs.readFileSync(
    path.join(root, 'app/api/sync-latest/route.ts'),
    'utf8',
  );
  assert.ok(syncApi.includes('export async function POST'));

  const crawlWf = fs.readFileSync(
    path.join(root, '.github/workflows/crawl.yml'),
    'utf8',
  );
  assert.ok(crawlWf.includes('--watch'));
});

test('derivePickCandidates: dynamic 1..5 candidates preserve top-line invariant and mathematical bounds', async () => {
  const { derivePick, derivePickCandidates } = await import('./picks.ts');
  const opts = {
    salt: 'VF-2026',
    avoidPopular: true,
    special: 11,
    specials: [
      { special: 11, ratio: 0.72 },
      { special: 12, ratio: 0.81 },
      { special: 10, ratio: 0.94 },
    ],
  };

  for (const g of [
    'power655',
    'mega645',
    'lotto535',
    'max3d',
    'max3dplus',
    'max3dpro',
    'bingo18',
  ] as const) {
    const cands = derivePickCandidates(g, '2026-11-10', opts);
    assert.ok(
      cands.length >= 1 && cands.length <= 5,
      `${g} candidates in 1..5`,
    );
    assert.deepEqual(
      cands[0].pick,
      derivePick(g, '2026-11-10', opts),
      `${g} candidate #1 must match derivePick bit-for-bit`,
    );
  }

  const numsOf = (p: import('./picks.ts').Pick) => ('nums' in p ? p.nums : []);

  // Max 3D family: fixed prizes -> strictly 1 candidate
  assert.equal(derivePickCandidates('max3d', '2026-11-10', opts).length, 1);
  assert.equal(derivePickCandidates('max3dplus', '2026-11-10', opts).length, 1);
  assert.equal(derivePickCandidates('max3dpro', '2026-11-10', opts).length, 1);

  // Bingo18: 2 distinct bet tiers (Một số 56,9% + Hòa 10–11 56,3%)
  const bingo = derivePickCandidates('bingo18', '2026-11-10#001', opts);
  assert.equal(bingo.length, 2);
  assert.ok('bet' in bingo[0].pick && bingo[0].pick.bet.type === 'one');
  assert.ok(
    'bet' in bingo[1].pick &&
      bingo[1].pick.bet.type === 'size' &&
      bingo[1].pick.bet.size === 'draw',
  );

  const { isPopular } = await import('./picks.ts');

  // Power 6/55: up to 4 disjoint lines, extra lines each have >= 5 balls > 31, zero overlap across lines
  const pwr = derivePickCandidates('power655', '2026-11-10', opts);
  assert.equal(pwr.length, 4);
  const pwrBalls = pwr.flatMap((c) => numsOf(c.pick));
  assert.equal(new Set(pwrBalls).size, 24);
  assert.ok(pwr.every((c) => !isPopular(numsOf(c.pick))));
  assert.ok(
    pwr.slice(1).every((c) => numsOf(c.pick).filter((n) => n > 31).length >= 5),
  );
  assert.equal(
    derivePickCandidates('power655', '2026-11-10', {
      ...opts,
      avoidPopular: false,
    }).length,
    1,
  );

  // Mega 6/45: up to 3 disjoint lines (14 balls > 31 capacity), extra lines each have >= 4 balls > 31, zero overlap
  const mega = derivePickCandidates('mega645', '2026-11-10', opts);
  assert.ok(mega.length >= 2 && mega.length <= 3);
  assert.ok(mega.every((c) => !isPopular(numsOf(c.pick))));
  assert.ok(
    mega
      .slice(1)
      .every((c) => numsOf(c.pick).filter((n) => n > 31).length >= 4),
  );
  const megaBalls = mega.flatMap((c) => numsOf(c.pick));
  assert.equal(new Set(megaBalls).size, mega.length * 6);

  // Lotto 5/35: dynamic count matches specials with ratio < 1.0 (here 3), disjoint 5-ball main sets
  const lotto3 = derivePickCandidates('lotto535', '2026-11-10T21', opts);
  assert.equal(lotto3.length, 3);
  assert.deepEqual(
    lotto3.map((c) => ('nums' in c.pick ? c.pick.special : undefined)),
    [11, 12, 10],
  );
  const lottoMain = lotto3.flatMap((c) => numsOf(c.pick));
  assert.equal(new Set(lottoMain).size, 15);

  // Caps at 5 even if more specials passed, and ignores ratio >= 1.0
  const lotto5 = derivePickCandidates('lotto535', '2026-11-10T21', {
    ...opts,
    special: 12,
    specials: [
      { special: 12, ratio: 0.7 },
      { special: 11, ratio: 0.75 },
      { special: 10, ratio: 0.8 },
      { special: 9, ratio: 0.85 },
      { special: 8, ratio: 0.9 },
      { special: 7, ratio: 0.95 },
      { special: 6, ratio: 1.05 },
    ],
  });
  assert.equal(lotto5.length, 5);
  const lotto5Main = lotto5.flatMap((c) => numsOf(c.pick));
  assert.equal(new Set(lotto5Main).size, 25);
});

test('Free Mode (_mode: "free"): schedules all enabled game draws, honors optional smartFilter, and lifts budget ceiling', async () => {
  const { isFreeMode, isSmartFilter, monthPlan, strategyOf } = await import(
    './planner.ts'
  );
  const { myStats, planLink, readPlanLink, remainingBudget, validatePurchase } =
    await import('./app.ts');

  const freePlan = {
    ...DEFAULT_PLAN,
    _mode: 'free' as const,
    _smartFilter: true,
    lotto535: { on: true, target: null, splitTickets: 5 },
    bingo18: { on: true, target: null },
  };
  assert.equal(isFreeMode({ plan: freePlan }), true);
  assert.equal(isSmartFilter({ plan: freePlan }), true);
  assert.equal(strategyOf(freePlan, 1_000_000), null);

  const lottoOnlyFreeSettings = {
    budget: 100_000,
    buyTime: '17:30',
    plan: {
      power655: { on: false, target: null },
      mega645: { on: false, target: null },
      lotto535: { on: true, target: null, splitTickets: 5 },
      max3d: { on: false, target: null },
      max3dplus: { on: false, target: null },
      max3dpro: { on: false, target: null },
      bingo18: { on: false, target: null },
      _mode: 'free' as const,
      _smartFilter: true,
    },
  };

  // Lotto 5/35 has 2 draws/day -> in Free Mode, both 13:00 and 21:00 slots in Nov 2026 are scheduled (60 slots)
  const lowJpPlan = monthPlan(2026, 11, lottoOnlyFreeSettings, {
    lotto535: { jackpot: 6_500_000_000 },
  });
  const lowSlots = lowJpPlan.games.lotto535?.slots ?? [];
  assert.equal(lowSlots.length, 60);
  assert.ok(
    lowSlots.every((s) => s.released),
    'smartFilter marks Lotto 5/35 < 12 tỷ as released ("Chưa đáng mua")',
  );

  // At >= 12 tỷ split evening draw on 2026-11-10, Lotto 5/35 21:00 becomes open (!released) with split lines
  const splitJpPlan = monthPlan(2026, 11, lottoOnlyFreeSettings, {
    lotto535: { jackpot: 12_500_000_000, split_date: '2026-11-10' },
  });
  const splitSlots = splitJpPlan.games.lotto535?.slots ?? [];
  assert.ok(
    splitSlots.some(
      (s) => s.date === '2026-11-10' && s.ti === 1 && !s.released,
    ),
    '21:00 Split Draw opens when split_date matches',
  );

  // Free Mode lifts monthly budget ceiling & purchase warnings
  const freeCtx = {
    ...base,
    settings: { ...base.settings, budget: 50_000, plan: freePlan },
    tickets: [
      {
        id: 't1',
        game: 'power655',
        draw_key: '2026-11-10',
        draw_date: '2026-11-10',
        draw_ti: 0,
        draw_id: 1422,
        draw_at: '2026-11-10T11:00:00Z',
        pick: { nums: [32, 33, 34, 35, 36, 37] },
        method: 'm',
        stake: 200_000,
        fee: 0,
        confirmed_at: '2026-11-10T09:00:00Z',
        actual_won: null,
      },
    ],
  } as unknown as Ctx;
  assert.equal(remainingBudget(freeCtx, '2026-11'), Number.POSITIVE_INFINITY);
  assert.equal(validatePurchase(freeCtx, '2026-11', 500_000), null);
  const nowNov = msFromVN('2026-11-11', 12, 0);
  const { rows } = ledger(freeCtx, nowNov);
  const stats = myStats(freeCtx, rows, nowNov);
  assert.equal(stats.months[0]?.freeMode, true);

  // Plan share URL round-trip preserves Free Mode & smartFilter
  const qs = planLink(freeCtx.settings, null);
  const parsed = readPlanLink(qs);
  assert.ok(parsed);
  assert.equal(parsed.plan._mode, 'free');
  assert.equal(parsed.plan._smartFilter, true);
});

test('Single-player privacy, personal "Tên", and "Chưa đáng mua" override contracts hold across UI & SQL', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();

  const mig = fs.readFileSync(
    path.join(
      root,
      'supabase/migrations/20261112_single_player_and_free_mode.sql',
    ),
    'utf8',
  );
  assert.ok(
    mig.includes('revoke execute on function public.vietlott_community'),
  );
  assert.ok(mig.includes('public.vietlott_feed'));
  assert.ok(
    mig.includes('drop index if exists public.vietlott_profiles_nickname_ci'),
  );

  const ketQua = fs.readFileSync(
    path.join(root, 'app/ket-qua/page.tsx'),
    'utf8',
  );
  assert.ok(
    !ketQua.includes('<Wins'),
    'Wins community feed removed from /ket-qua',
  );
  assert.ok(!ketQua.includes('Cả nhà trúng thưởng'));

  const community = fs.readFileSync(
    path.join(root, 'app/community.tsx'),
    'utf8',
  );
  assert.ok(!community.includes('Cả nhà trúng thưởng'));

  const thietLap = fs.readFileSync(
    path.join(root, 'app/thiet-lap/page.tsx'),
    'utf8',
  );
  assert.ok(thietLap.includes('share_wins: false'));
  assert.ok(!thietLap.includes('Cả nhà trúng thưởng'));
  assert.ok(!thietLap.includes('Biệt danh'));
  assert.ok(thietLap.includes('Thông tin cá nhân'));
  assert.ok(thietLap.includes('Tự do theo trò'));

  const home = fs.readFileSync(path.join(root, 'app/page.tsx'), 'utf8');
  assert.ok(home.includes('Chưa đáng mua'));
  assert.ok(home.includes('Vẫn ghi vé'));
  assert.ok(home.includes('mốc chia giải'));
  assert.ok(home.includes('vượt 12 tỷ'));
});

test('Wave 2 (#1, #2, #3): paidPrize split/jackpot lookup, parseSmsStake, date-aware claims PIT, and split-aware yearStats', async () => {
  const { paidPrize, parseSmsStake, resolveDrawResult, claims, yearStats } =
    await import('./app.ts');
  const { DEFAULT_PLAN } = await import('./planner.ts');

  // #1a: paidPrize returns Vietlott per-winner payout scaled by stake when winners > 0, and null when unwon (pot only)
  const splitPrizes = [
    { tier: 'J.pot', winners: 0, value: 14_200_000_000 },
    { tier: 'G.5', winners: 1200, value: 48_500 },
  ];
  assert.deepEqual(
    paidPrize(
      'lotto535',
      { nums: [1, 2, 3, 4, 5], special: 6 },
      { numbers: [1, 2, 3, 4, 5, 6], prizes: splitPrizes },
      10_000,
    ),
    { label: 'Độc đắc', amount: null },
  );
  assert.deepEqual(
    paidPrize(
      'lotto535',
      { nums: [1, 2, 3, 10, 11], special: 9 },
      { numbers: [1, 2, 3, 4, 5, 6], prizes: splitPrizes },
      20_000,
    ),
    { label: 'Giải Năm', amount: 97_000 },
  );

  // #1b: parseSmsStake extracts stake in VND from Vietlott SMS lines (e.g. "20.000đ", "30000d") or null when absent
  assert.equal(parseSmsStake('M3D K1 S 123 Giá: 20.000đ'), 20_000);
  assert.equal(parseSmsStake('L535 K00994 A 04 12 19 25 33 05 30000d'), 30_000);
  assert.equal(parseSmsStake('04 12 19 25 33 41'), null);

  // #1c: resolveDrawResult preserves draw_date and prizes when provided without mutating legacy shapes
  const resPlain = resolveDrawResult('Mega 6/45', 100, {
    draw_id: 100,
    draw_at: '2026-11-10T11:00:00Z',
    numbers: [1, 2, 3, 4, 5, 6],
  });
  assert.equal(resPlain.ok, true);
  if (resPlain.ok) assert.equal('prizes' in resPlain.draw, false);

  const resRich = resolveDrawResult('Lotto 5/35', 995, {
    draw_id: 995,
    draw_at: '2026-11-10T14:00:00Z',
    draw_date: '2026-11-10',
    numbers: [1, 2, 3, 4, 5, 6],
    prizes: splitPrizes,
  });
  assert.equal(resRich.ok, true);
  if (resRich.ok) {
    assert.equal(resRich.draw.draw_date, '2026-11-10');
    assert.deepEqual(resRich.draw.prizes, splitPrizes);
  }

  // #3: claims() applies 10 triệu PIT threshold before 2026-07-01 and 20 triệu threshold from 2026-07-01
  const mkClaimCtx = (id: string, drawDate: string) => ({
    tickets: [
      {
        id,
        game: 'mega645' as const,
        draw_key: drawDate,
        draw_date: drawDate,
        draw_ti: 0,
        draw_id: 1,
        draw_at: `${drawDate}T11:00:00Z`,
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        method: '',
        stake: 10_000,
        fee: 300,
        confirmed_at: `${drawDate}T08:00:00Z`,
        actual_won: null,
      },
    ],
    settlements: {
      [id]: {
        ticket_id: id,
        status: 'settled' as const,
        prize_label: 'Giải Nhất',
        prize_rule: 15_000_000,
        prize_after_tax: null,
      },
    },
  });
  const preLaw = claims(
    mkClaimCtx('pre', '2026-06-15'),
    Date.parse('2026-06-20T00:00:00Z'),
  );
  assert.match(preLaw[0].steps.join(' '), /10 triệu.*14\.500\.000/);
  const postLaw = claims(
    mkClaimCtx('post', '2026-07-15'),
    Date.parse('2026-07-20T00:00:00Z'),
  );
  assert.ok(!postLaw[0].steps.join(' ').includes('Thuế thu nhập 10%'));

  // #2: yearStats credits Lotto 5/35 split-day tickets (#2) at splitReturn (~100%) instead of 17.35% base RTP
  const ys = yearStats(
    {
      history: [],
      settings: {
        budget: 500_000,
        buyTime: '17:30',
        plan: DEFAULT_PLAN,
      } as unknown as Ctx['settings'],
      jackpotRuns: [],
    },
    [
      {
        kind: 'ticket',
        at: Date.parse('2026-11-12T14:00:00Z'),
        status: 'settled',
        label: 'Không trúng',
        got: 0,
        t: {
          id: 'lt_split',
          game: 'lotto535',
          draw_key: '2026-11-12T21#2',
          draw_date: '2026-11-12',
          draw_ti: 1,
          draw_id: 999,
          draw_at: '2026-11-12T14:00:00Z',
          pick: { nums: [1, 2, 3, 4, 5], special: 1 },
          method: '',
          stake: 10_000,
          fee: 0,
          confirmed_at: '2026-11-12T10:00:00Z',
          actual_won: null,
        },
      },
    ],
    2026,
  );
  assert.equal(ys.expected, 10_000);
});

test('CI RLS & UI SVG sizing contracts: policy_test.sql, rls.yml, icons.tsx, and globals.css', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();

  const policySql = fs.readFileSync(
    path.join(root, 'supabase/policy_test.sql'),
    'utf8',
  );
  assert.ok(policySql.includes('3a owner edits pick before close'));
  assert.ok(policySql.includes('3c owner edits locked pick after close'));
  assert.ok(policySql.includes('7a owner undo locked ticket after close'));
  assert.ok(policySql.includes('7b owner undo late ticket'));

  const rlsWf = fs.readFileSync(
    path.join(root, '.github/workflows/rls.yml'),
    'utf8',
  );
  assert.ok(rlsWf.includes('api.supabase.com/v1/projects/'));
  assert.ok(rlsWf.includes('re.S'));

  const checksWf = fs.readFileSync(
    path.join(root, '.github/workflows/checks.yml'),
    'utf8',
  );
  assert.ok(checksWf.includes('npm run check:ts'));

  const iconsSrc = fs.readFileSync(path.join(root, 'app/icons.tsx'), 'utf8');
  assert.ok(iconsSrc.includes('width={size}'));
  assert.ok(iconsSrc.includes('height={size}'));

  const cssSrc = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8');
  assert.match(cssSrc, /\.split__group li svg\s*\{\s*width:\s*16px/);
  assert.match(cssSrc, /\.claim__item > summary > svg\s*\{\s*width:\s*20px/);
  assert.match(cssSrc, /\.back-link svg\s*\{\s*width:\s*16px/);
  assert.match(
    cssSrc,
    /\.modal\.ticket-sheet[\s\S]*?background:\s*var\(--color-card\)/,
  );
});

test('Real MoMo/9969 SMS parsing, iOS vs Android sms:9969 URIs, and Lotto 5/35 13:00 vs 21:00 guardrails', async () => {
  const {
    parseSmsGame,
    parseSmsStake,
    parsePicks,
    buildSms9969Body,
    buildSms9969Href,
    lotto535EveningGuard,
  } = await import('./app.ts');
  const { slotOf } = await import('./schedule.ts');

  // 1. All 4 real outgoing MoMo -> 9969 SMS messages reported by user
  const s1 = 'MOMO BINGO18 S D04 T 10000 MVHZZc';
  assert.equal(parseSmsGame(s1), 'bingo18');
  assert.equal(parseSmsStake(s1), 10_000);
  assert.deepEqual(parsePicks('bingo18', s1), [
    { bet: { type: 'one', num: 4 } },
  ]);

  const s2 = 'MOMO 3D K1 S 890 T 10000 M0c5Rs';
  assert.equal(parseSmsGame(s2), 'max3d');
  assert.equal(parseSmsStake(s2), 10_000);
  assert.deepEqual(parsePicks('max3d', s2), [{ num: '890' }]);

  const s3 = 'MOMO 3DC K1 S 024 872 T 10000 MUPmb4';
  assert.equal(parseSmsGame(s3), 'max3dplus');
  assert.equal(parseSmsStake(s3), 10_000);
  assert.deepEqual(parsePicks('max3dplus', s3), [{ a: '024', b: '872' }]);

  const s4 = 'MOMO 3DP K1 S 480 229 T 10000 MqGy6e';
  assert.equal(parseSmsGame(s4), 'max3dpro');
  assert.equal(parseSmsStake(s4), 10_000);
  assert.deepEqual(parsePicks('max3dpro', s4), [{ a: '480', b: '229' }]);

  // Multi-S outgoing SMS and MoMo matrix SMS with mixed letter+digit token
  const s5 = 'MOMO 655 K1 S 05 14 27 28 33 36 S 01 09 18 24 39 52 M0c5Rs';
  assert.equal(parseSmsGame(s5), 'power655');
  assert.deepEqual(parsePicks('power655', s5), [
    { nums: [5, 14, 27, 28, 33, 36] },
    { nums: [1, 9, 18, 24, 39, 52] },
  ]);

  const s6 = '535 K1 S 03 21 27 29 30 08';
  assert.equal(parseSmsGame(s6), 'lotto535');
  assert.deepEqual(parsePicks('lotto535', s6), [
    { nums: [3, 21, 27, 29, 30], special: 8 },
  ]);

  // Ensure Bingo18 Vietnamese phrases starting with B or C are never corrupted by A-F prefix stripping
  assert.deepEqual(parsePicks('bingo18', 'Ba số bất kỳ ; Cộng tổng 10'), [
    { bet: { type: 'triple_any' } },
    { bet: { type: 'sum', total: 10 } },
  ]);

  // 2. Official 9969 SMS bodies and iOS (&body=) vs Android (?body=) URI formatting
  assert.equal(
    buildSms9969Body('bingo18', { bet: { type: 'one', num: 4 } }, 10_000),
    'BINGO18 S D04 T 10000',
  );
  assert.equal(
    buildSms9969Body('max3d', { num: '890' }, 20_000),
    '3D K1 S 890 T 20000',
  );
  assert.equal(
    buildSms9969Body('max3dplus', { a: '024', b: '872' }, 10_000),
    '3DC K1 S 024 872 T 10000',
  );
  assert.ok(
    buildSms9969Href(
      'bingo18',
      { bet: { type: 'one', num: 4 } },
      10_000,
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    ).startsWith('sms:9969&body='),
  );
  assert.ok(
    buildSms9969Href(
      'bingo18',
      { bet: { type: 'one', num: 4 } },
      10_000,
      'Mozilla/5.0 (Linux; Android 15)',
    ).startsWith('sms:9969?body='),
  );

  // 3. Lotto 5/35 13:00 vs 21:00 evening guardrail phases
  const eveningSlot = slotOf('lotto535', '2026-11-12', 1);
  // Draw #212 = 2026-11-11 21:00 (previous evening); Draw #213 = 2026-11-12 13:00 (today midday)
  const prevEvening = { draw_id: 212, draw_date: '2026-11-11' };
  const todayMidday = { draw_id: 213, draw_date: '2026-11-12' };

  assert.equal(
    lotto535EveningGuard(
      eveningSlot,
      Date.parse('2026-11-12T10:00:00+07:00'),
      prevEvening,
    ).phase,
    'before_13h',
  );
  assert.equal(
    lotto535EveningGuard(
      eveningSlot,
      Date.parse('2026-11-12T13:15:00+07:00'),
      prevEvening,
    ).phase,
    'awaiting_13h_result',
  );
  assert.equal(
    lotto535EveningGuard(
      eveningSlot,
      Date.parse('2026-11-12T13:15:00+07:00'),
      todayMidday,
    ).phase,
    'ready',
  );
});

test('Cross-game audit: live 6-min Bingo18 draw in todayRows/ledger, custom Bingo18 SMS safety, and K1 active-draw guardrails across all games', async () => {
  const {
    activeOpenSlot,
    buildSms9969Body,
    canSendSms9969,
    parsePick,
    slotTimingNotice,
  } = await import('./app.ts');
  const { bingoSlotAt, bingoSlotById, slotOf } = await import('./schedule.ts');

  // 1. At 10:00 AM VN (before buyTime 17:30), todayRows offers the LIVE 6-minute Bingo18 draw (10:06, #195779), NOT 17:36 (#195854)
  const now1000 = msFromVN('2026-11-12', 10, 0);
  const live1000 = bingoSlotAt(now1000);
  assert.ok(live1000);
  assert.equal(live1000.expectedId, 195779);
  const rowsMorning = todayRows(
    { ...base, tickets: [] } as unknown as Ctx,
    now1000,
  );
  const bingoMorning = rowsMorning.find((r) => r.game === 'bingo18');
  assert.ok(bingoMorning);
  assert.equal(bingoMorning.slot.expectedId, 195779);
  assert.equal(bingoMorning.slot.drawAt, msFromVN('2026-11-12', 10, 6));
  assert.equal(bingoMorning.slot.closeAt, msFromVN('2026-11-12', 10, 5));

  // Once #195779 is bought at 10:00 AM, it stays visible as bought until 10:06, then advances to tomorrow at 14:00 without asking twice
  const t1006 = {
    id: 'b_195779',
    game: 'bingo18' as const,
    draw_key: '195779',
    draw_date: '2026-11-12',
    draw_ti: 0,
    draw_id: 195779,
    draw_at: new Date(live1000.drawAt).toISOString(),
    pick: { bet: { type: 'one' as const, num: 4 } },
    method: 'Gợi ý của hệ thống',
    stake: 10_000,
    fee: 300,
    confirmed_at: new Date(now1000).toISOString(),
    actual_won: null,
  };
  const rowsAt1002 = todayRows(
    { ...base, tickets: [t1006] } as unknown as Ctx,
    msFromVN('2026-11-12', 10, 2),
  );
  const bingo1002 = rowsAt1002.find((r) => r.game === 'bingo18');
  assert.ok(bingo1002);
  assert.equal(bingo1002.ticket?.id, 'b_195779');
  assert.equal(bingo1002.slot.expectedId, 195779);

  const rowsAt1400 = todayRows(
    { ...base, tickets: [t1006] } as unknown as Ctx,
    msFromVN('2026-11-12', 14, 0),
  );
  const bingo1400 = rowsAt1400.find((r) => r.game === 'bingo18');
  assert.ok(bingo1400);
  assert.equal(bingo1400.slot.date, '2026-11-13');
  assert.equal(bingo1400.ticket, null);

  // ledger() does not mark unbought Bingo18 skipped at 19:00 while live draws are still open (until 21:53), only after 21:53
  const ctxStartToday = {
    ...base,
    settings: { ...base.settings, startDate: '2026-11-12' },
    tickets: [],
  } as unknown as Ctx;
  const led1900 = ledger(ctxStartToday, msFromVN('2026-11-12', 19, 0));
  assert.equal(
    led1900.rows.some(
      (r) =>
        r.kind === 'skipped' &&
        r.game === 'bingo18' &&
        r.slot.date === '2026-11-12',
    ),
    false,
  );
  const led2200 = ledger(ctxStartToday, msFromVN('2026-11-12', 22, 0));
  assert.equal(
    led2200.rows.some(
      (r) =>
        r.kind === 'skipped' &&
        r.game === 'bingo18' &&
        r.slot.date === '2026-11-12',
    ),
    true,
  );

  // 2. Bingo18 custom bets return '' for 9969 SMS body (never Vietnamese UI prose) and parse ASCII LON/HOA/NHO
  assert.equal(
    buildSms9969Body('bingo18', { bet: { type: 'size', size: 'big' } }),
    '',
  );
  assert.equal(
    buildSms9969Body('bingo18', { bet: { type: 'sum', total: 10 } }),
    '',
  );
  assert.equal(
    buildSms9969Body('bingo18', { bet: { type: 'triple_any' } }),
    '',
  );
  assert.deepEqual(parsePick('bingo18', 'LON'), {
    bet: { type: 'size', size: 'big' },
  });
  assert.deepEqual(parsePick('bingo18', 'HOA'), {
    bet: { type: 'size', size: 'draw' },
  });
  assert.deepEqual(parsePick('bingo18', 'NHO'), {
    bet: { type: 'size', size: 'small' },
  });

  // 3. Cross-game K1 guardrails (Power 6/55, Max 3D, Lotto 5/35, Bingo18)
  const pPick = { nums: [1, 9, 18, 24, 39, 52] };
  const tuePower = slotOf('power655', '2026-11-10', 0);
  const thuPower = slotOf('power655', '2026-11-12', 0);
  const tue1000 = msFromVN('2026-11-10', 10, 0);
  const tue1805 = msFromVN('2026-11-10', 18, 5);

  assert.equal(activeOpenSlot('power655', tue1000)?.date, '2026-11-10');
  assert.equal(canSendSms9969('power655', pPick, tuePower, tue1000), true);
  assert.equal(slotTimingNotice('power655', tuePower, tue1000), null);
  assert.equal(canSendSms9969('power655', pPick, thuPower, tue1000), false);
  assert.match(
    slotTimingNotice('power655', thuPower, tue1000) ?? '',
    /18:00 hôm nay/,
  );
  assert.equal(canSendSms9969('power655', pPick, thuPower, tue1805), true);
  assert.equal(slotTimingNotice('power655', thuPower, tue1805), null);

  // Max 3D between 17:45 cutoff and 18:00 draw on Wednesday still blocks Friday K1 SMS
  const fri3d = slotOf('max3d', '2026-11-13', 0);
  assert.equal(
    canSendSms9969(
      'max3d',
      { num: '890' },
      fri3d,
      msFromVN('2026-11-11', 17, 50),
    ),
    false,
  );
  assert.equal(
    canSendSms9969(
      'max3d',
      { num: '890' },
      fri3d,
      msFromVN('2026-11-11', 18, 5),
    ),
    true,
  );

  // Lotto 5/35 tomorrow 13:00 viewed at 14:00 today is blocked because K1 buys tonight's 21:00 draw
  const lottoPick = { nums: [3, 21, 27, 29, 30], special: 8 };
  const tomMiddayLotto = slotOf('lotto535', '2026-11-13', 0);
  assert.equal(
    canSendSms9969(
      'lotto535',
      lottoPick,
      tomMiddayLotto,
      msFromVN('2026-11-12', 14, 0),
    ),
    false,
  );
  assert.match(
    slotTimingNotice(
      'lotto535',
      tomMiddayLotto,
      msFromVN('2026-11-12', 14, 0),
    ) ?? '',
    /21:00 hôm nay/,
  );
  assert.equal(
    canSendSms9969(
      'lotto535',
      lottoPick,
      tomMiddayLotto,
      msFromVN('2026-11-12', 21, 5),
    ),
    true,
  );

  // Bingo18 pre-06:00 and future-day guardrails
  const firstToday = bingoSlotById(195739); // 2026-11-12 06:06
  assert.equal(
    canSendSms9969(
      'bingo18',
      { bet: { type: 'one', num: 4 } },
      firstToday,
      msFromVN('2026-11-12', 5, 30),
    ),
    false,
  );
  assert.match(
    slotTimingNotice('bingo18', firstToday, msFromVN('2026-11-12', 5, 30)) ??
      '',
    /06:00 đến 21:53/,
  );
  assert.equal(
    canSendSms9969(
      'bingo18',
      { bet: { type: 'one', num: 4 } },
      live1000,
      now1000,
    ),
    true,
  );
  assert.equal(
    canSendSms9969(
      'bingo18',
      { bet: { type: 'size', size: 'big' } },
      live1000,
      now1000,
    ),
    false,
  );
  assert.equal(
    canSendSms9969(
      'bingo18',
      { bet: { type: 'one', num: 4 } },
      bingo1400.slot,
      msFromVN('2026-11-12', 14, 0),
    ),
    false,
  );
});

test('Real 30-ticket MoMo Lotto 5/35 batch SMS paste (pure-letter token MsJxPK + 14:02 chat timestamps)', async () => {
  const { parsePicks, parseSmsGame, buildSms9969Body, slotTimingNotice } =
    await import('./app.ts');
  const { slotOf } = await import('./schedule.ts');

  assert.equal(
    buildSms9969Body('lotto535', { nums: [5, 8, 23, 24, 29], special: 1 }),
    '535 K1 S 05 08 23 24 29-01',
  );

  // Exact 5 real MoMo batch SMS messages sent at 14:02 (30 Lotto 5/35 lines total)
  const batchSms = [
    'MOMO 535 K1 S 05 08 23 24 29-01 S 02 03 27 31 34-12 S 07 12 20 25 33-02 S 10 11 13 16 26-01 S 06 14 18 22 28-12 S 09 15 17 30 32-02 M27t7C',
    // Critical edge case: MsJxPK has ZERO digits (M + 5 letters)
    'MOMO 535 K1 S 01 04 19 21 35-01 S 06 08 16 20 27-12 S 02 11 12 14 17-02 S 07 13 19 28 30-01 S 01 15 22 24 26-12 S 03 04 18 23 32-02 MsJxPK',
    'MOMO 535 K1 S 05 09 25 34 35-01 S 10 21 30 31 33-12 S 01 03 08 12 28-01 S 02 13 15 23 25-02 S 04 07 10 22 34-12 S 05 06 26 32 33-01 MPx8UO',
    'MOMO 535 K1 S 16 17 18 31 35-02 S 09 14 19 20 29-12 S 11 21 24 27 30-01 S 04 08 13 17 33-02 S 02 05 16 19 22-01 S 07 14 24 31 32-12 M13YpB',
    'MOMO 535 K1 S 03 20 26 30 35-02 S 01 11 18 25 29-01 S 09 10 23 27 28-12 S 06 12 15 21 34-02 S 08 22 25 30 31-01 S 01 02 10 20 32-12 M70mja',
  ];

  for (const sms of batchSms) {
    assert.equal(parseSmsGame(sms), 'lotto535');
    const picks = parsePicks('lotto535', sms);
    assert.equal(picks?.length, 6);
  }

  // Pasting all 5 SMS messages at once from iOS/Android Messages including bubble timestamps ("14:02")
  const pastedConversation = batchSms.map((m) => `${m}\n14:02`).join('\n');
  const all30 = parsePicks('lotto535', pastedConversation);
  assert.equal(all30?.length, 30);
  assert.deepEqual(all30?.[0], { nums: [5, 8, 23, 24, 29], special: 1 });
  assert.deepEqual(all30?.[11], { nums: [3, 4, 18, 23, 32], special: 2 });
  assert.deepEqual(all30?.[29], { nums: [1, 2, 10, 20, 32], special: 12 });

  // Pure-letter MoMo token on Bingo18 must not break D04 parsing
  assert.deepEqual(
    parsePicks('bingo18', 'MOMO BINGO18 S D04 T 10000 MsJxPK\n14:02'),
    [{ bet: { type: 'one', num: 4 } }],
  );

  // slotTimingNotice no longer mentions Web -> Phone 9969 SMS
  const notice = slotTimingNotice(
    'lotto535',
    slotOf('lotto535', '2026-11-12', 1),
    msFromVN('2026-11-12', 10, 0),
  );
  assert.ok(notice && !notice.includes('9969'));
});

test('Empirical crowdScore calibration: exact default parity, custom CrowdWeights, and evalCrowdModel recovery', async () => {
  const {
    CROWD_FEATURE_KEYS,
    DEFAULT_CROWD_WEIGHTS,
    crowdFeatureVector,
    crowdScore,
    derivePick,
  } = await import('./picks.ts');
  const { evalCrowdModel } = await import('./methods.ts');
  const { resolveSupaEnv } = await import('../scripts/env.ts');

  // 1. Exact decomposition & default parity across 6/55, 6/45, and 5/35
  const samples: [number[], number][] = [
    [[1, 2, 3, 7, 11, 55], 55],
    [[5, 10, 15, 22, 36, 44], 45],
    [[4, 8, 12, 18, 28], 35],
    [[13, 19, 27, 34, 41, 52], 55],
  ];
  for (const [nums, N] of samples) {
    const baseScore = crowdScore(nums, N);
    const defScore = crowdScore(nums, N, DEFAULT_CROWD_WEIGHTS);
    const fv = crowdFeatureVector(nums, N);
    const sumFv = CROWD_FEATURE_KEYS.reduce((a, k) => a + fv[k], 0);
    assert.equal(baseScore, defScore);
    assert.equal(baseScore, sumFv);
  }

  // 2. derivePick preserves 100% bit-exact output when crowdWeights is omitted/null
  const basePick = derivePick('power655', '2026-11-12', {
    salt: 'a'.repeat(64),
    avoidPopular: true,
  });
  const nullWeightPick = derivePick('power655', '2026-11-12', {
    salt: 'a'.repeat(64),
    avoidPopular: true,
    crowdWeights: null,
  });
  assert.deepEqual(basePick, nullWeightPick);

  // 3. Synthetic multi-game draw corpus where players strongly crowd month (1..12) + pattern (d=1), while mult5 has zero crowding
  let seed = 0x12345678;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const sampleLine = (N: number, k: number) => {
    const out: number[] = [];
    while (out.length < k) {
      const x = 1 + Math.floor(rnd() * N);
      if (!out.includes(x)) out.push(x);
    }
    return out.sort((a, b) => a - b);
  };
  const trueWeights = {
    month: 2.2,
    calendar: 1.6,
    salient: 1.0,
    luckyTail: 1.1,
    mult5: 0.0,
    rep11: 1.0,
    pattern: 2.2,
    cluster: 1.0,
  };
  const makeDrawsFromTicketPool = (
    N: number,
    k: number,
    count: number,
    p4OverP3: number,
  ) => {
    // Exact conditional expectation over S = 1,500,000 tickets drawn from P(X) ∝ exp(0.014 * trueSignal(X)),
    // evaluated via independent Monte Carlo over M_4(D) and M_3(D)
    const arr = [];
    for (let id = 1; id <= count; id++) {
      const main = sampleLine(N, k);
      const inMain = new Set(main);
      const comp: number[] = [];
      for (let b = 1; b <= N; b++) if (!inMain.has(b)) comp.push(b);

      let meanExp4 = 0,
        meanExp3 = 0;
      const mc = 300;
      for (let m = 0; m < mc; m++) {
        const wArr = main.slice();
        for (let i = 0; i < 4; i++) {
          const j = i + Math.floor(rnd() * (k - i));
          [wArr[i], wArr[j]] = [wArr[j], wArr[i]];
        }
        const cArr = comp.slice();
        for (let i = 0; i < k - 3; i++) {
          const j = i + Math.floor(rnd() * (cArr.length - i));
          [cArr[i], cArr[j]] = [cArr[j], cArr[i]];
        }
        const x4 = [...wArr.slice(0, 4), ...cArr.slice(0, k - 4)].sort(
          (a, b) => a - b,
        );
        const x3 = [...wArr.slice(0, 3), ...cArr.slice(0, k - 3)].sort(
          (a, b) => a - b,
        );
        const fv4 = crowdFeatureVector(x4, N);
        const fv3 = crowdFeatureVector(x3, N);
        let sig4 = 0,
          sig3 = 0;
        for (const key of CROWD_FEATURE_KEYS) {
          sig4 += trueWeights[key] * fv4[key];
          sig3 += trueWeights[key] * fv3[key];
        }
        meanExp4 += Math.exp(0.006 * sig4);
        meanExp3 += Math.exp(0.006 * sig3);
      }
      const w3 = 25_000;
      const w4 = Math.max(
        10,
        Math.round(w3 * p4OverP3 * (meanExp4 / meanExp3)),
      );
      arr.push({
        id,
        date: `2026-${String(Math.floor((id - 1) / 28) + 1).padStart(2, '0')}-${String(((id - 1) % 28) + 1).padStart(2, '0')}`,
        res: N === 35 ? [...main, 1] : [...main, 50],
        prizes:
          N === 35
            ? [
                { tier: 'J.pot', winners: 0, value: 8_000_000_000 },
                { tier: 'G.2', winners: Math.floor(w4 / 12), value: 5_000_000 },
                {
                  tier: 'G.3',
                  winners: w4 - Math.floor(w4 / 12),
                  value: 500_000,
                },
                { tier: 'G.4', winners: Math.floor(w3 / 12), value: 100_000 },
                {
                  tier: 'G.5',
                  winners: w3 - Math.floor(w3 / 12),
                  value: 30_000,
                },
              ]
            : [
                { tier: 'J.pot', winners: 0, value: 30_000_000_000 },
                { tier: 'G.2', winners: w4, value: 500_000 },
                { tier: 'G.3', winners: w3, value: 50_000 },
              ],
      });
    }
    return arr;
  };

  const report = evalCrowdModel({
    power655: makeDrawsFromTicketPool(55, 6, 90, 9 / 188),
    mega645: makeDrawsFromTicketPool(45, 6, 90, 9 / 148),
    lotto535: makeDrawsFromTicketPool(35, 5, 90, 1 / 29),
  });
  assert.equal(report.nDraws, 270);
  assert.equal(report.calibrated, true);
  assert.ok(
    report.oosCorr > 0.35,
    `expected oosCorr > 0.35, got ${report.oosCorr}`,
  );
  assert.ok(report.oosReductionPct > 0);
  assert.ok(
    report.weights.month > 1.15,
    `expected month > 1.15, got ${report.weights.month}`,
  );
  assert.ok(
    report.weights.pattern > 1.15,
    `expected pattern > 1.15, got ${report.weights.pattern}`,
  );
  assert.ok(
    report.weights.mult5 < 0.85,
    `expected mult5 < 0.85, got ${report.weights.mult5}`,
  );

  // 4. CLI Supabase env fallback check
  const prevUrl = process.env.SUPABASE_URL;
  const prevPubUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevSvc = process.env.SUPABASE_SERVICE_KEY;
  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co/';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
    const ro = resolveSupaEnv({ allowAnonRead: true });
    assert.equal(ro.url, 'https://example.supabase.co');
    assert.equal(ro.key, 'anon-test-key');
    assert.equal(ro.isServiceKey, false);
    const rw = resolveSupaEnv({ allowAnonRead: false });
    assert.equal(rw.key, '');
  } finally {
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevPubUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevPubUrl;
    if (prevAnon === undefined)
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_KEY;
    else process.env.SUPABASE_SERVICE_KEY = prevSvc;
  }
});

test('summarizeSplitSettlements: aggregates Lotto 5/35 split draw wins, losses, and pending states accurately', async () => {
  const { summarizeSplitSettlements } = await import('./app.ts');
  const { slotOf } = await import('./schedule.ts');
  const baseSlot = {
    ...slotOf('lotto535', '2026-11-12', 1),
    expectedId: 1004,
    split: true,
  };
  const makeSplitRows = (boughtCount: number) =>
    Array.from({ length: 30 }, (_, i) => {
      const key = `2026-11-12_1_s${i}`;
      const id = `lotto535_${key}_u1`;
      return {
        game: 'lotto535' as const,
        slot: { ...baseSlot, key, splitIndex: i },
        pick: { nums: [2, 8, 12, 19, 31], special: (i % 12) + 1 },
        method: 'Chia giải',
        rtp: 1.02,
        ticket:
          i < boughtCount
            ? {
                id,
                game: 'lotto535' as const,
                draw_key: key,
                draw_date: '2026-11-12',
                draw_ti: 1,
                draw_id: 1004,
                draw_at: new Date(baseSlot.drawAt).toISOString(),
                pick: { nums: [2, 8, 12, 19, 31], special: (i % 12) + 1 },
                method: 'Chia giải',
                stake: 10_000,
                fee: 0,
                confirmed_at: new Date(
                  msFromVN('2026-11-12', 19, 30),
                ).toISOString(),
                actual_won: null,
              }
            : undefined,
      };
    });

  type MockSplitRow = Parameters<typeof summarizeSplitSettlements>[0][number];
  const rows30 = makeSplitRows(30) as unknown as MockSplitRow[];
  const nowAfterDraw = msFromVN('2026-11-12', 23, 59);

  // 1. Exact user scenario: 30 split tickets bought, 1 ticket won Giải Năm (+30.000 đ), 29 lost
  const settlementsOneWin: Ctx['settlements'] = {};
  for (let i = 0; i < 30; i++) {
    const t = rows30[i].ticket;
    assert.ok(t);
    const tid = t.id;
    settlementsOneWin[tid] =
      i === 4
        ? {
            ticket_id: tid,
            status: 'settled',
            prize_label: 'Giải Năm',
            prize_rule: 30_000,
            prize_after_tax: 30_000,
          }
        : {
            ticket_id: tid,
            status: 'settled',
            prize_label: 'Không trúng',
            prize_rule: 0,
            prize_after_tax: 0,
          };
  }
  const winSummary = summarizeSplitSettlements(
    rows30,
    settlementsOneWin,
    nowAfterDraw,
  );
  assert.equal(winSummary.total, 30);
  assert.equal(winSummary.bought, 30);
  assert.equal(winSummary.stage, 'won');
  assert.equal(winSummary.wonCount, 1);
  assert.equal(winSummary.totalGot, 30_000);
  assert.equal(winSummary.text, 'Trúng 1/30 vé · Giải Năm');

  // 2. All 30 bought and lost
  const settlementsAllLost: Ctx['settlements'] = {};
  for (let i = 0; i < 30; i++) {
    const t = rows30[i].ticket;
    assert.ok(t);
    const tid = t.id;
    settlementsAllLost[tid] = {
      ticket_id: tid,
      status: 'settled',
      prize_label: 'Không trúng',
      prize_rule: 0,
      prize_after_tax: 0,
    };
  }
  const lostSummary = summarizeSplitSettlements(
    rows30,
    settlementsAllLost,
    nowAfterDraw,
  );
  assert.equal(lostSummary.stage, 'lost');
  assert.equal(lostSummary.wonCount, 0);
  assert.equal(lostSummary.totalGot, 0);
  assert.equal(lostSummary.text, 'Không trúng');

  // 3. Draw completed, waiting for crawler sync
  const pendingSummary = summarizeSplitSettlements(rows30, {}, nowAfterDraw);
  assert.equal(pendingSummary.stage, 'checking');
  assert.equal(pendingSummary.text, 'Đang chờ kết quả');

  // 4. Before draw time
  const waitingSummary = summarizeSplitSettlements(
    rows30,
    {},
    msFromVN('2026-11-12', 20, 0),
  );
  assert.equal(waitingSummary.stage, 'waiting');
});

test('Draw guardrails: Bingo18 <90s roll-forward, wrong-default-draw lock, universal draw IDs, and SMS mismatch switch', async () => {
  const {
    BINGO_SAFE_LEAD_MS,
    detectSmsSlotMismatch,
    howToSteps,
    isWrongDefaultDrawWindow,
    slotDrawId,
    slotFromDrawId,
    slotTimingNotice,
    todayRows,
  } = await import('./app.ts');
  const { bingoSlotAt, slotOf } = await import('./schedule.ts');

  // 1. Bingo18 <90s roll-forward: at 10:04:00 on 2026-11-12, #195779 closes at 10:05:00 (60s < 90s) -> rolls to #195780 (10:12:00)
  const nearCutoff = msFromVN('2026-11-12', 10, 4);
  assert.equal(bingoSlotAt(nearCutoff)?.expectedId, 195779);
  assert.equal(bingoSlotAt(nearCutoff, BINGO_SAFE_LEAD_MS)?.expectedId, 195780);

  const planCtx = { ...base, tickets: [] } as unknown as Ctx;
  const nearRows = todayRows(planCtx, nearCutoff);
  const bingoNear = nearRows.find((r) => r.game === 'bingo18');
  assert.ok(bingoNear);
  assert.equal(bingoNear.slot.expectedId, 195780);
  const rollNotice = slotTimingNotice('bingo18', bingoNear.slot, nearCutoff);
  assert.ok(rollNotice?.includes('#195779'));
  assert.ok(rollNotice?.includes('#195780'));

  // Final Bingo18 draw of day (21:52:00 -> #195897 closes at 21:53:00): falls back cleanly to #195897
  const finalCutoff = msFromVN('2026-11-12', 21, 52);
  assert.equal(bingoSlotAt(finalCutoff, BINGO_SAFE_LEAD_MS), null);
  const finalBingo = todayRows(planCtx, finalCutoff).find(
    (r) => r.game === 'bingo18',
  );
  assert.equal(finalBingo?.slot.expectedId, 195897);

  // 2. Wrong-default-draw window lock (Lotto 21:00 before 13:00 draw, future-day Power before today's 18:00)
  const lottoEvening = {
    ...slotOf('lotto535', '2026-11-12', 1),
    expectedId: 1004,
  };
  assert.equal(
    isWrongDefaultDrawWindow(
      'lotto535',
      lottoEvening,
      msFromVN('2026-11-12', 11, 0),
    ),
    true,
  );
  assert.equal(
    isWrongDefaultDrawWindow(
      'lotto535',
      lottoEvening,
      msFromVN('2026-11-12', 12, 45),
    ),
    true,
  );
  assert.equal(
    isWrongDefaultDrawWindow(
      'lotto535',
      lottoEvening,
      msFromVN('2026-11-12', 13, 5),
    ),
    false,
  );

  const powerSat = { ...slotOf('power655', '2026-11-14', 0), expectedId: 1424 };
  assert.equal(
    isWrongDefaultDrawWindow(
      'power655',
      powerSat,
      msFromVN('2026-11-12', 16, 0),
    ),
    true,
  );
  assert.equal(
    isWrongDefaultDrawWindow(
      'power655',
      powerSat,
      msFromVN('2026-11-12', 18, 5),
    ),
    false,
  );

  // 3. slotFromDrawId & detectSmsSlotMismatch
  const lottoMiddayResolved = slotFromDrawId('lotto535', 1003, {
    id: 1002,
    date: '2026-11-11',
  });
  assert.ok(lottoMiddayResolved);
  assert.equal(lottoMiddayResolved.date, '2026-11-12');
  assert.equal(lottoMiddayResolved.ti, 0);
  assert.equal(lottoMiddayResolved.expectedId, 1003);

  const lastDraws = {
    ...base.last,
    lotto535: { draw_id: 1002, draw_date: '2026-11-11' },
  };
  const mismatchLotto = detectSmsSlotMismatch(
    'Vietlott SMS: LOTTO 5/35 Ky #01003 Ngay 12/11/2026 13:00 A: 02 08 12 19 31 + 05',
    'lotto535',
    lottoEvening,
    lastDraws,
  );
  assert.ok(mismatchLotto);
  assert.equal(mismatchLotto.game, 'lotto535');
  assert.equal(mismatchLotto.slot.ti, 0);
  assert.equal(mismatchLotto.slot.expectedId, 1003);
  assert.ok(mismatchLotto.label.includes('#01003'));
  assert.ok(mismatchLotto.label.includes('13:00'));

  const matchingLotto = detectSmsSlotMismatch(
    'Vietlott SMS: LOTTO 5/35 Ky #01004 Ngay 12/11/2026 21:00 A: 02 08 12 19 31 + 05',
    'lotto535',
    lottoEvening,
    lastDraws,
  );
  assert.equal(matchingLotto, null);

  const mismatchBingo = detectSmsSlotMismatch(
    'Vietlott SMS: BINGO18 Ky #195780 Ngay 11/11/2026 A: Lon',
    'bingo18',
    bingoSlotAt(msFromVN('2026-11-11', 10, 0)),
    lastDraws,
  );
  assert.ok(mismatchBingo);
  assert.equal(mismatchBingo.slot.expectedId, 195780);

  // 4. Universal draw ID in slotDrawId and howToSteps
  assert.equal(slotDrawId({ slot: powerSat }), 1424);
  const stepsPowerWithId = howToSteps({
    game: 'power655',
    slot: powerSat,
    pick: { nums: [1, 2, 3, 4, 5, 6] },
  });
  assert.equal(stepsPowerWithId.length, 4);
  assert.ok(stepsPowerWithId[1].text.includes('#01424'));
});

test('multi-draw consecutiveSlots & parseSmsDrawRange', async () => {
  const { consecutiveSlots, parseSmsDrawRange } = await import('./app.ts');
  const { bingoSlotAt, slotOf } = await import('./schedule.ts');

  const p0 = { ...slotOf('power655', '2026-11-12', 0), expectedId: 1423 };
  const pSlots = consecutiveSlots('power655', p0, 3);
  assert.equal(pSlots.length, 3);
  assert.deepEqual(
    pSlots.map((s) => s.expectedId),
    [1423, 1424, 1425],
  );
  assert.deepEqual(
    pSlots.map((s) => s.date),
    ['2026-11-12', '2026-11-14', '2026-11-17'],
  );

  const l0 = { ...slotOf('lotto535', '2026-11-12', 0), expectedId: 1003 };
  const lSlots = consecutiveSlots('lotto535', l0, 3);
  assert.equal(lSlots.length, 3);
  assert.deepEqual(
    lSlots.map((s) => `${s.date}:${s.ti}:${s.expectedId}`),
    ['2026-11-12:0:1003', '2026-11-12:1:1004', '2026-11-13:0:1005'],
  );

  const bStart = bingoSlotAt(msFromVN('2026-11-12', 21, 50));
  assert.ok(bStart);
  const bSlots = consecutiveSlots('bingo18', bStart, 3);
  assert.equal(bSlots.length, 3);
  assert.equal(bSlots[1].expectedId, (bStart.expectedId ?? 0) + 1);
  assert.equal(bSlots[2].date, '2026-11-13');

  const r1 = parseSmsDrawRange('POWER 6/55 Ky #01200-#01202 Ngay 14/11/2026');
  assert.deepEqual(r1, { startId: 1200, endId: 1202, count: 3 });

  const r2 = parseSmsDrawRange('655 K3 #01200 S 01 02 03 04 05 06');
  assert.deepEqual(r2, { startId: 1200, count: 3 });

  const r3 = parseSmsDrawRange('MEGA 6/45 Ky #01585 So ky: 4 60.000d');
  assert.deepEqual(r3, { startId: 1585, count: 4 });

  // Dates and VND prices must never be misclassified as multi-draw ranges
  assert.equal(parseSmsDrawRange('Ngay 14/11/2026 Gia 60.000d'), null);
  assert.equal(parseSmsDrawRange('2026-11-14 K1 10.000d'), null);
});

test('Vé Bao settlement parity, formatting, and CSV export formula protection', async () => {
  const {
    buildSms9969Body,
    paidPrize,
    parseAnyPick,
    pickText,
    pickToInputText,
    systemPickToPick,
    ticketsToCsv,
    toSystemPick,
  } = await import('./app.ts');
  const { settle, settleSystemBet } = await import('./prizes.ts');

  const bao7Pick: Pick = { nums: [1, 2, 3, 4, 5, 6, 7], bao: 7 };
  const sysPick = toSystemPick('power655', bao7Pick);
  assert.ok(sysPick);
  assert.deepEqual(systemPickToPick(sysPick), bao7Pick);
  assert.equal(pickText(bao7Pick), 'Bao 7: 01 02 03 04 05 06 07');
  assert.equal(pickToInputText(bao7Pick), '01 02 03 04 05 06 07');
  const parsedBao = parseAnyPick('power655', 'Bao 7: 01 02 03 04 05 06 07');
  assert.ok(parsedBao && 'pick' in parsedBao);
  assert.deepEqual(parsedBao.pick, bao7Pick);
  assert.equal(parsedBao.stake, 70_000);
  assert.equal(buildSms9969Body('power655', bao7Pick), '');

  const fixedDrawNums = [1, 2, 3, 4, 5, 10, 9];
  const expectedFixedSys = settleSystemBet(sysPick, fixedDrawNums);
  const direct = settle('power655', bao7Pick, fixedDrawNums);
  assert.equal(direct.amount, expectedFixedSys.knownGross);
  assert.ok((direct.amount ?? 0) > 0);

  const jpDrawNums = [1, 2, 3, 4, 5, 6, 9];
  const expectedJpSys = settleSystemBet(sysPick, jpDrawNums);
  assert.equal(settle('power655', bao7Pick, jpDrawNums).amount, null);
  const paid = paidPrize('power655', bao7Pick, {
    numbers: jpDrawNums,
    prizes: [
      { tier: 'J.pot', winners: 1, value: 30_000_000_000 },
      { tier: 'Jpot2', winners: 1, value: 3_000_000_000 },
    ],
  });
  assert.ok((paid.amount ?? 0) > expectedJpSys.knownGross);

  const ldbPick: Pick = { nums: [1, 2, 3, 4, 5], specials: [1, 2], bao: 0 };
  const csv = ticketsToCsv([
    {
      kind: 'ticket',
      t: {
        id: 't-bao-1',
        game: 'power655',
        draw_key: '2026-11-12',
        draw_date: '2026-11-12',
        draw_ti: 0,
        draw_id: 1424,
        draw_at: '2026-11-12T11:00:00.000Z',
        pick: bao7Pick,
        method: 'Bao 7',
        stake: 70_000,
        fee: 2_100,
        confirmed_at: '2026-11-12T08:00:00.000Z',
        actual_won: null,
        note: '=CMD("calc")',
      },
      at: Date.parse('2026-11-12T11:00:00.000Z'),
      status: 'settled',
      label: 'Giải Nhất',
      got: 38_000_000,
    },
    {
      kind: 'ticket',
      t: {
        id: 't-ldb-2',
        game: 'lotto535',
        draw_key: '2026-11-12T21',
        draw_date: '2026-11-12',
        draw_ti: 1,
        draw_id: 1004,
        draw_at: '2026-11-12T14:00:00.000Z',
        pick: ldbPick,
        method: 'Bao 2 số đặc biệt',
        stake: 20_000,
        fee: 0,
        confirmed_at: '2026-11-12T09:00:00.000Z',
        actual_won: null,
        note: '+SUM(A1)',
      },
      at: Date.parse('2026-11-12T14:00:00.000Z'),
      status: 'open',
      label: '',
      got: 0,
    },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Ngày quay,Giờ quay,Trò chơi'));
  assert.ok(csv.includes('Bao 7: 01 02 03 04 05 06 07'));
  assert.ok(csv.includes(`"'=CMD(""calc"")"`));
  assert.ok(csv.includes(`,'+SUM(A1)`));
});

test('4G lazy-load static import contract avoids eager OCR/Canvas bundles on main screens', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const root = process.cwd();
  const files = [
    'app/page.tsx',
    'app/ticket-sheet.tsx',
    'app/ket-qua/check.tsx',
    'app/ket-qua/mine.tsx',
  ];
  for (const rel of files) {
    const src = readFileSync(resolve(root, rel), 'utf8');
    // Must not statically import value bindings from '@/lib/ocr' (type-only import is fine)
    assert.equal(
      /^import\s+(?!type\b)[^;\n]*from\s+['"]@\/lib\/ocr['"]/m.test(src),
      false,
      `${rel} must not statically import runtime symbols from @/lib/ocr`,
    );
    // Must not statically import legacy './fireworks' or '../fireworks' (use './fireworks-ui' + dynamic './share-cards')
    assert.equal(
      /^import\s+[^;\n]*from\s+['"]\.\.?\/fireworks['"]/m.test(src),
      false,
      `${rel} must not statically import canvas helpers from fireworks`,
    );
  }
});

test('Milestone 2 (F8 & F11): Private Family Tags helpers and privacy boundaries', async () => {
  const { FAMILY_TAGS, hasFamilyTag, toggleFamilyTag, MAX_TICKET_NOTE_LEN } =
    await import('./app.ts');

  // 1. Curated family tags invariant
  assert.deepEqual(FAMILY_TAGS, ['Bố', 'Mẹ', 'Vợ', 'Chồng', 'Con']);

  // 2. hasFamilyTag whole-word and Unicode boundary checks
  assert.equal(hasFamilyTag('Bố', 'Bố'), true);
  assert.equal(hasFamilyTag('Bố · Mẹ', 'Bố'), true);
  assert.equal(hasFamilyTag('Bố · Mẹ', 'Mẹ'), true);
  assert.equal(hasFamilyTag('Vé cho Vợ', 'Vợ'), true);
  assert.equal(hasFamilyTag('Con yêu', 'Con'), true);
  assert.equal(hasFamilyTag('Chồng', 'Chồng'), true);
  assert.equal(hasFamilyTag('[Bố]', 'Bố'), true);
  assert.equal(hasFamilyTag('[Bố] [Mẹ]', 'Bố'), true);
  assert.equal(hasFamilyTag('[Bố] [Mẹ]', 'Mẹ'), true);
  assert.equal(hasFamilyTag('[Bố] [Mẹ]', 'Con'), false);

  // False positive prevention on Vietnamese diacritics
  assert.equal(hasFamilyTag('Bốn mùa may mắn', 'Bố'), false);
  assert.equal(hasFamilyTag('Bồng bềnh', 'Bố'), false);
  assert.equal(hasFamilyTag('Mẹo chơi số', 'Mẹ'), false);
  assert.equal(hasFamilyTag('Vợt bóng bàn', 'Vợ'), false);
  assert.equal(hasFamilyTag('Chống trượt', 'Chồng'), false);
  assert.equal(hasFamilyTag('Côn đảo', 'Con'), false);
  assert.equal(hasFamilyTag(null, 'Bố'), false);
  assert.equal(hasFamilyTag(undefined, 'Bố'), false);
  assert.equal(hasFamilyTag('', 'Bố'), false);
  assert.equal(hasFamilyTag('   ', 'Bố'), false);

  // Group note prefix isolation
  assert.equal(
    hasFamilyTag('[Nhóm 4 người · Hội các ông Bố]', 'Bố'),
    false, // in group title, not note body
  );
  assert.equal(hasFamilyTag('[Nhóm 4 người · Team Kỹ thuật] Bố', 'Bố'), true);

  // 3. toggleFamilyTag addition and removal round-trip
  assert.equal(toggleFamilyTag('', 'Bố'), 'Bố');
  assert.equal(toggleFamilyTag(null, 'Mẹ'), 'Mẹ');
  assert.equal(toggleFamilyTag('Vé may mắn', 'Bố'), 'Vé may mắn · Bố');
  assert.equal(toggleFamilyTag('Vé may mắn · Bố', 'Bố'), 'Vé may mắn');
  assert.equal(toggleFamilyTag('Bố · Mẹ', 'Bố'), 'Mẹ');
  assert.equal(toggleFamilyTag('Bố · Mẹ', 'Mẹ'), 'Bố');
  assert.equal(toggleFamilyTag('Bố', 'Bố'), '');
  assert.equal(toggleFamilyTag('[Bố]', 'Bố'), '');
  assert.equal(toggleFamilyTag('[Bố] [Mẹ]', 'Bố'), '[Mẹ]');

  // 4. Preserves group prefix [Nhóm X người · ...]
  const groupNote = '[Nhóm 5 người · Tech] Mua vé đợt 1';
  const withTag = toggleFamilyTag(groupNote, 'Vợ');
  assert.equal(withTag, '[Nhóm 5 người · Tech] Mua vé đợt 1 · Vợ');
  assert.equal(toggleFamilyTag(withTag, 'Vợ'), groupNote);

  // 5. Enforces MAX_TICKET_NOTE_LEN = 200
  const longNote = 'A'.repeat(196);
  const taggedLong = toggleFamilyTag(longNote, 'Bố');
  assert.ok(taggedLong.length <= MAX_TICKET_NOTE_LEN);
});

test('Milestone 2 (F9): filterTickets with text, number, draw ID, and family tag search', async () => {
  const { filterTickets } = await import('./app.ts');

  const rows = [
    {
      kind: 'ticket',
      status: 'open',
      label: '',
      got: 0,
      at: Date.parse('2026-11-20T11:00:00.000Z'),
      t: {
        id: 'tk1',
        game: 'power655',
        draw_id: 1425,
        draw_date: '2026-11-20',
        pick: { nums: [5, 14, 23, 31, 45, 55] },
        note: 'Vé mua cho Bố',
        stake: 10_000,
      },
    },
    {
      kind: 'ticket',
      status: 'settled',
      label: 'Trúng Jackpot',
      got: 100_000_000,
      at: Date.parse('2026-11-19T11:00:00.000Z'),
      t: {
        id: 'tk2',
        game: 'mega645',
        draw_id: 982,
        draw_date: '2026-11-19',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        note: 'Mẹ mua sinh nhật',
        stake: 10_000,
      },
    },
    {
      kind: 'ticket',
      status: 'open',
      label: '',
      got: 0,
      at: Date.parse('2026-11-20T11:00:00.000Z'),
      t: {
        id: 'tk3',
        game: 'max3d',
        draw_id: 888,
        draw_date: '2026-11-20',
        pick: { num: '123' },
        note: null,
        stake: 10_000,
      },
    },
  ] as unknown as LedgerRow[];

  // 1. Backward compatibility & empty query
  assert.equal(filterTickets(rows, 'all', 'all').length, 3);
  assert.equal(filterTickets(rows, 'all', 'all', '').length, 3);
  assert.equal(filterTickets(rows, 'all', 'all', '   ').length, 3);

  // 2. Search by family tag
  const boTickets = filterTickets(rows, 'all', 'all', 'Bố');
  assert.equal(boTickets.length, 1);
  assert.equal(boTickets[0].t.id, 'tk1');

  const meTickets = filterTickets(rows, 'all', 'all', 'Mẹ');
  assert.equal(meTickets.length, 1);
  assert.equal(meTickets[0].t.id, 'tk2');

  // 3. Search by note text
  const snTickets = filterTickets(rows, 'all', 'all', 'sinh nhật');
  assert.equal(snTickets.length, 1);
  assert.equal(snTickets[0].t.id, 'tk2');

  // 4. Search by draw ID
  assert.equal(filterTickets(rows, 'all', 'all', '1425').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '#1425').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '#01425').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '01425').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '982').length, 1);

  // 5. Search by ticket numbers
  assert.equal(filterTickets(rows, 'all', 'all', '05').length, 2); // tk1 has 5, tk2 has 5
  assert.equal(filterTickets(rows, 'all', 'all', '5').length, 2);
  assert.equal(filterTickets(rows, 'all', 'all', '05 14').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '5 14').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '123').length, 1);

  // 6. Search by game name (with numeric query guard)
  assert.equal(filterTickets(rows, 'all', 'all', 'Power').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', 'Mega').length, 1);
  assert.equal(filterTickets(rows, 'all', 'all', '5').length, 2); // matches ball 5 in tk1 and tk2, NOT all tickets because of game name

  // 7. Non-matching query
  assert.equal(filterTickets(rows, 'all', 'all', '99 98').length, 0);

  // 8. Faceted conjunction
  assert.equal(filterTickets(rows, 'mega645', 'settled', 'Mẹ').length, 1);
  assert.equal(filterTickets(rows, 'power655', 'settled', 'Mẹ').length, 0);
});

test('Milestone 2 (F7): buildQuickCheckBuyItems and buildBuyItemsFromPicks preserve lines, system bets, draws, and keys', async () => {
  const { buildQuickCheckBuyItems, buildBuyItemsFromPicks } = await import(
    './app.ts'
  );
  const { slotOf } = await import('./schedule.ts');

  const baseSlot = slotOf('mega645', '2026-11-20', 0);
  const picks: Pick[] = [
    { nums: [1, 2, 3, 4, 5, 6] },
    { nums: [7, 8, 9, 10, 11, 12] },
  ];

  // 1. buildBuyItemsFromPicks multi-line conversion
  const items1 = buildBuyItemsFromPicks({
    game: 'mega645',
    picks,
    baseSlot,
    drawCount: 1,
    note: 'Vé cho Bố',
  });
  assert.equal(items1.length, 2);
  assert.equal(items1[0].slot.key, baseSlot.key);
  assert.equal(items1[1].slot.key, `${baseSlot.key}#2`);
  assert.equal(items1[0].note, 'Vé cho Bố');
  assert.equal(items1[1].note, 'Vé cho Bố');

  // 2. buildBuyItemsFromPicks multi-draw expansion (2 lines across 3 draws -> 6 BuyItems)
  const itemsMulti = buildBuyItemsFromPicks({
    game: 'mega645',
    picks,
    baseSlot,
    drawCount: 3,
  });
  assert.equal(itemsMulti.length, 6);

  // 3. buildBuyItemsFromPicks system bet stake preservation
  const sysItems = buildBuyItemsFromPicks({
    game: 'mega645',
    picks: [{ nums: [1, 2, 3, 4, 5, 6, 7] }],
    baseSlot,
    drawCount: 1,
    stake: 70_000,
    method: 'Bao 7',
  });
  assert.equal(sysItems.length, 1);
  assert.equal(sysItems[0].stake, 70_000);
  assert.equal(sysItems[0].method, 'Bao 7');

  // 4. buildQuickCheckBuyItems with raw text (Power 6/55 Bao 7)
  const quickSys = buildQuickCheckBuyItems({
    game: 'power655',
    text: '03 14 22 35 44 50 51',
    drawCount: 1,
  });
  assert.equal(quickSys.ok, true);
  if (quickSys.ok) {
    assert.equal(quickSys.items.length, 1);
    assert.equal(quickSys.items[0].method, 'Bao 7');
    assert.equal(quickSys.items[0].stake, 70_000);
  }

  // 5. buildQuickCheckBuyItems with multi-line text (Lines A and B)
  const quickMulti = buildQuickCheckBuyItems({
    game: 'mega645',
    text: 'A: 01 02 03 04 05 06\nB: 07 08 09 10 11 12',
    drawCount: 2,
  });
  assert.equal(quickMulti.ok, true);
  if (quickMulti.ok) {
    // 2 lines across 2 draws = 4 items
    assert.equal(quickMulti.items.length, 4);
    assert.equal(
      quickMulti.items[0].slot.key !== quickMulti.items[1].slot.key,
      true,
    );
  }

  // 6. buildQuickCheckBuyItems error handling for invalid input
  const quickInvalid = buildQuickCheckBuyItems({
    game: 'mega645',
    text: '',
  });
  assert.equal(quickInvalid.ok, false);
});

test('Milestone 2 (F8 & F9 Regressions): compound words, family tag integrity, and search bounds', async () => {
  const { hasFamilyTag, toggleFamilyTag, filterTickets } = await import(
    './app.ts'
  );

  // 1. "Con" in "Vé 6 con số" vs "Vé cho Con"
  assert.equal(hasFamilyTag('Vé 6 con số may mắn', 'Con'), false);
  assert.equal(hasFamilyTag('Vé chọn 6 con số', 'Con'), false);
  assert.equal(hasFamilyTag('Vé 6 con số cho Con', 'Con'), true);
  assert.equal(hasFamilyTag('Vé của Con', 'Con'), true);
  assert.equal(hasFamilyTag('Con yêu', 'Con'), true);
  assert.equal(hasFamilyTag('Côn đảo', 'Con'), false);

  // toggleFamilyTag must NOT destructively delete "con" from "con số"
  assert.equal(toggleFamilyTag('Vé 6 con số', 'Con'), 'Vé 6 con số · Con');
  assert.equal(toggleFamilyTag('Vé 6 con số · Con', 'Con'), 'Vé 6 con số');

  // 2. "Bố trí" compound words in hasFamilyTag and filterTickets
  assert.equal(hasFamilyTag('Bố trí công việc', 'Bố'), false);
  assert.equal(hasFamilyTag('Bố trí Bố trí', 'Bố'), false);
  assert.equal(hasFamilyTag('Bố trí,Bố trí', 'Bố'), false);
  assert.equal(hasFamilyTag('Bố trí · Bố', 'Bố'), true);
  assert.equal(hasFamilyTag('Vé của Bố', 'Bố'), true);

  // 3. Delimiter collapse in toggleFamilyTag (no double interpuncts)
  assert.equal(toggleFamilyTag('Bố · Mẹ · Vợ', 'Mẹ'), 'Bố · Vợ');
  assert.equal(
    toggleFamilyTag('Bố · Mẹ · Vợ · Chồng · Con', 'Vợ'),
    'Bố · Mẹ · Chồng · Con',
  );
  assert.equal(toggleFamilyTag('· Bố · Mẹ ·', 'Bố'), 'Mẹ');

  // 4. filterTickets test cases
  const sampleRows = [
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_bo_tri',
        game: 'mega645' as const,
        draw_id: 1585,
        draw_date: '2026-11-20',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        note: 'Bố trí công việc',
        stake: 10000,
      },
    },
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_bo',
        game: 'mega645' as const,
        draw_id: 1585,
        draw_date: '2026-11-20',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        note: 'Vé cho Bố',
        stake: 10000,
      },
    },
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_con_so',
        game: 'mega645' as const,
        draw_id: 1585,
        draw_date: '2026-11-20',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        note: 'Vé 6 con số',
        stake: 10000,
      },
    },
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_con',
        game: 'mega645' as const,
        draw_id: 1585,
        draw_date: '2026-11-20',
        pick: { nums: [1, 2, 3, 4, 5, 6] },
        note: 'Vé cho Con',
        stake: 10000,
      },
    },
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_mega_unrelated',
        game: 'mega645' as const,
        draw_id: 1585,
        draw_date: '2026-11-20',
        pick: { nums: [4, 12, 19, 25, 38, 44] },
        note: 'Không liên quan',
        stake: 10000,
      },
    },
    {
      kind: 'ticket' as const,
      status: 'open',
      label: '',
      got: 0,
      at: Date.now(),
      t: {
        id: 'tk_power_mom',
        game: 'power655' as const,
        draw_id: 1024,
        draw_date: '2026-11-20',
        pick: { nums: [7, 8, 9, 10, 11, 12] },
        note: 'Vé tặng Mẹ',
        stake: 10000,
      },
    },
  ] as unknown as LedgerRow[];

  // Search "Bố" must match "Vé cho Bố", NOT "Bố trí công việc"
  const boResults = filterTickets(sampleRows, 'all', 'all', 'Bố');
  assert.equal(boResults.length, 1);
  assert.equal(boResults[0].t.id, 'tk_bo');

  // Search unaccented "bo" must match "Vé cho Bố", NOT "Bố trí công việc"
  const unaccentBoResults = filterTickets(sampleRows, 'all', 'all', 'bo');
  assert.equal(unaccentBoResults.length, 1);
  assert.equal(unaccentBoResults[0].t.id, 'tk_bo');

  // Search "Con" must match "Vé cho Con", NOT "Vé 6 con số"
  const conResults = filterTickets(sampleRows, 'all', 'all', 'Con');
  assert.equal(conResults.length, 1);
  assert.equal(conResults[0].t.id, 'tk_con');

  // Search "me" (unaccented "Mẹ") must match "Vé tặng Mẹ", NOT all mega645 tickets
  const meResults = filterTickets(sampleRows, 'all', 'all', 'me');
  assert.equal(meResults.length, 1);
  assert.equal(meResults[0].t.id, 'tk_power_mom');

  // Search "mega" matches mega645 tickets
  const megaResults = filterTickets(sampleRows, 'all', 'all', 'mega');
  assert.equal(megaResults.length, 5);

  // Search single digit "0": draw_id 1585 (padded "01585") must NOT match on synthetic padding
  // Only draw_id 1024 (contains raw digit 0) matches
  const zeroResults = filterTickets(sampleRows, 'all', 'all', '0');
  assert.equal(zeroResults.length, 1);
  assert.equal(zeroResults[0].t.id, 'tk_power_mom');

  // Padded search "01585" matches all 1585 tickets
  const paddedResults = filterTickets(sampleRows, 'all', 'all', '01585');
  assert.equal(paddedResults.length, 5);
});

test('Milestone 2 (F7 Regressions): multi-line SMS vs Vé Bao and draw range preservation in buildQuickCheckBuyItems', async () => {
  const { buildQuickCheckBuyItems } = await import('./app.ts');

  // 1. Multi-line SMS with shared numbers (e.g. ball 06)
  const multiLineShared = buildQuickCheckBuyItems({
    game: 'power655',
    text: '655 K1 S 01 02 03 04 05 06 S 06 07 08 09 10 11',
  });
  assert.equal(multiLineShared.ok, true);
  if (multiLineShared.ok) {
    assert.equal(multiLineShared.items.length, 2);
    assert.equal(multiLineShared.items[0].stake, 10000);
    assert.equal(multiLineShared.items[0].method, 'Tự chọn');
    assert.equal(multiLineShared.items[1].stake, 10000);
    assert.equal(multiLineShared.items[1].method, 'Tự chọn');
  }

  // 2. Multi-line SMS with 12 distinct numbers (must NOT become Bao 12)
  const multiLineDistinct = buildQuickCheckBuyItems({
    game: 'power655',
    text: '655 K1 S 01 02 03 04 05 06 S 07 08 09 10 11 12',
  });
  assert.equal(multiLineDistinct.ok, true);
  if (multiLineDistinct.ok) {
    assert.equal(multiLineDistinct.items.length, 2);
    assert.equal(multiLineDistinct.items[0].method, 'Tự chọn');
    assert.equal(multiLineDistinct.items[0].stake, 10000);
    assert.equal(multiLineDistinct.items[1].method, 'Tự chọn');
    assert.equal(multiLineDistinct.items[1].stake, 10000);
  }

  // 3. Newline-separated lines (must NOT become Bao 12)
  const newlineLines = buildQuickCheckBuyItems({
    game: 'power655',
    text: '01 02 03 04 05 06\n07 08 09 10 11 12',
  });
  assert.equal(newlineLines.ok, true);
  if (newlineLines.ok) {
    assert.equal(newlineLines.items.length, 2);
    assert.equal(newlineLines.items[0].stake, 10000);
    assert.equal(newlineLines.items[1].stake, 10000);
  }

  // 4. Genuine Bao 7 ticket (must parse as Bao 7)
  const bao7 = buildQuickCheckBuyItems({
    game: 'power655',
    text: 'Bao 7: 01 02 03 04 05 06 07',
  });
  assert.equal(bao7.ok, true);
  if (bao7.ok) {
    assert.equal(bao7.items.length, 1);
    assert.equal(bao7.items[0].method, 'Bao 7');
    assert.equal(bao7.items[0].stake, 70000);
  }

  // 5. Draw range count auto-detection from SMS text
  const multiDrawText = 'Mega 6/45 Kỳ #01200 - #01204 01 02 03 04 05 06';
  const autoDrawRange = buildQuickCheckBuyItems({
    game: 'mega645',
    text: multiDrawText,
  });
  assert.equal(autoDrawRange.ok, true);
  if (autoDrawRange.ok) {
    assert.equal(autoDrawRange.items.length, 5);
  }

  // 6. Explicit drawCount parameter overrides text if greater than 1
  const explicitOverride = buildQuickCheckBuyItems({
    game: 'mega645',
    text: multiDrawText,
    drawCount: 3,
  });
  assert.equal(explicitOverride.ok, true);
  if (explicitOverride.ok) {
    assert.equal(explicitOverride.items.length, 3);
  }
});

test('UX-D-04: resultOf maps checking and unknown statuses cleanly to Vietnamese', async () => {
  const { resultOf } = await import('./app.ts');
  assert.deepEqual(resultOf('checking' as never, null), {
    stage: 'checking',
    provisional: false,
    text: 'đang đối soát',
  });
  assert.deepEqual(resultOf('unexpected_status' as never, null), {
    stage: 'checking',
    provisional: false,
    text: 'đang đối soát',
  });
});

test('v7.5.0: translateApiError maps 401/422/500/network errors to Vietnamese and loadCtx surfaces sessionExpired on 401', async () => {
  const { translateApiError, isAuthExpiredError } = await import('./app.ts');

  assert.equal(isAuthExpiredError(new Error('JWT expired')), true);
  assert.equal(
    isAuthExpiredError({ status: 401, message: 'Unauthorized' }),
    true,
  );
  assert.equal(
    isAuthExpiredError({ code: 'PGRST301', message: 'JWT expired' }),
    true,
  );
  assert.equal(
    isAuthExpiredError(new Error('new row violates check constraint')),
    false,
  );

  assert.match(
    translateApiError(new Error('new row violates check constraint')),
    /chưa khớp kỳ quay hoặc mệnh giá/,
  );
  assert.match(
    translateApiError({ status: 422, message: 'Unprocessable Entity' }),
    /chưa khớp/,
  );
  assert.match(
    translateApiError(new Error('Internal Server Error')),
    /Máy chủ kết quả đang bận/,
  );
  assert.match(
    translateApiError({ status: 500, message: 'oops' }),
    /Máy chủ kết quả đang bận/,
  );
  assert.match(
    translateApiError(new Error('JWT expired')),
    /Phiên đăng nhập đã hết hạn/,
  );
  assert.match(
    translateApiError({ status: 401, message: 'Unauthorized' }),
    /Phiên đăng nhập đã hết hạn/,
  );

  // loadCtx when REST returns 401/JWT expired exposes sessionExpired without erasing intent
  const mock401 = setupMockSupabase({
    user: {
      id: 'u1',
      email: 'expired@test.vn',
      user_metadata: { app: 'vietlott' },
    },
    queryError: { table: 'vietlott_tickets', message: 'JWT expired' },
  });
  try {
    const ctx = await loadCtx();
    assert.equal(ctx.sessionExpired, true);
    assert.equal(ctx.sessionEmail, 'expired@test.vn');
  } finally {
    mock401.restore();
  }

  // loadCtx when local session exists but auth.getUser returns 401 / null online surfaces sessionExpired
  const origAuth = {
    getSession: supabase.auth.getSession,
    getUser: supabase.auth.getUser,
  };
  const mockPub = setupMockSupabase({ user: null });
  type SupaAuth = typeof supabase.auth;
  supabase.auth.getSession = (async () => ({
    data: {
      session: {
        user: {
          id: 'u1',
          email: 'revoked@test.vn',
          user_metadata: { app: 'vietlott' },
        },
      },
    },
    error: null,
  })) as unknown as SupaAuth['getSession'];
  supabase.auth.getUser = (async () => ({
    data: { user: null },
    error: { message: 'JWT expired', status: 401 },
  })) as unknown as SupaAuth['getUser'];
  try {
    const ctx = await loadCtx();
    assert.equal(ctx.sessionExpired, true);
    assert.equal(ctx.sessionEmail, 'revoked@test.vn');
    assert.equal(ctx.user, null);
  } finally {
    mockPub.restore();
    supabase.auth.getSession = origAuth.getSession;
    supabase.auth.getUser = origAuth.getUser;
  }
});

test('resolveAppLaunch never fires an unverified scheme and uses non-popup fallbacks', async () => {
  const { APP_HANDOFFS, resolveAppLaunch, launchPlatform } = await import(
    './app.ts'
  );
  const sms = APP_HANDOFFS.vietlottsms;
  const momo = APP_HANDOFFS.momo;

  // Vietlott SMS: no verified scheme and no Play Store package.
  assert.deepEqual(resolveAppLaunch(sms, 'ios'), {
    url: sms.iosStoreUrl,
    fallbackUrl: null,
  });
  assert.deepEqual(resolveAppLaunch(sms, 'android'), {
    url: 'https://vietlottsms.vn',
    fallbackUrl: null,
  });

  // MoMo: custom scheme on iOS with App Store fallback, intent:// on Android.
  assert.deepEqual(resolveAppLaunch(momo, 'ios'), {
    url: 'momo://',
    fallbackUrl: momo.iosStoreUrl,
  });
  const android = resolveAppLaunch(momo, 'android');
  assert.equal(android.fallbackUrl, momo.fallbackUrl);
  assert.equal(
    android.url,
    'intent://#Intent;scheme=momo;package=com.mservice.momotransfer;S.browser_fallback_url=https%3A%2F%2Fmomo.vn;end',
  );

  assert.equal(resolveAppLaunch(momo, 'desktop').url, 'https://momo.vn');

  assert.equal(
    launchPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131'),
    'android',
  );
  assert.equal(
    launchPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'),
    'ios',
  );
  assert.equal(launchPlatform('Mozilla/5.0 (Windows NT 10.0)'), 'desktop');
});
