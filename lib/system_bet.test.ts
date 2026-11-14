import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x';

const { settle, nCr, systemBetMeta, settleSystemBet } = await import(
  './prizes.ts'
);
const { isSystemBetGame, parseSystemPick, paidSystemPrize } = await import(
  './app.ts'
);
const { default: robots } = await import('../app/robots.ts');
const { default: sitemap } = await import('../app/sitemap.ts');
const { default: manifest } = await import('../app/manifest.ts');
const { POST: postShareTarget, GET: getShareTarget } = await import(
  '../app/share-target/route.ts'
);

/** Generates all r-combinations of elements from arr. */
function combinations<T>(arr: readonly T[], r: number): T[][] {
  const out: T[][] = [];
  const buf: T[] = [];
  function walk(start: number) {
    if (buf.length === r) {
      out.push([...buf]);
      return;
    }
    for (let i = start; i <= arr.length - (r - buf.length); i++) {
      buf.push(arr[i]);
      walk(i + 1);
      buf.pop();
    }
  }
  walk(0);
  return out;
}

test('Vé Bao combinatorial settlement matches brute-force ticket expansion', () => {
  // Power 6/55 Bao 5 (50 combinations): 5/5 main (also tests bonus excluded/included)
  const drawPower = [4, 11, 19, 25, 33, 41, 52];
  const bao5Hit5 = settleSystemBet(
    { game: 'power655', bao: 5, nums: [4, 11, 19, 25, 33] },
    drawPower,
  );
  assert.equal(bao5Hit5.combinations, 50);
  assert.equal(bao5Hit5.stake, 500_000);
  assert.deepEqual(
    bao5Hit5.tiers.map((t) => [t.label, t.count]),
    [
      ['Jackpot 1', 1],
      ['Jackpot 2', 1],
      ['Trúng 5/6', 48],
    ],
  );

  // Power 6/55 Bao 5 hitting 4/5 main
  const bao5Hit4 = settleSystemBet(
    { game: 'power655', bao: 5, nums: [4, 11, 19, 25, 50] },
    drawPower,
  );
  const bruteBao5 = new Map<string, number>();
  for (let x = 1; x <= 55; x++) {
    if ([4, 11, 19, 25, 50].includes(x)) continue;
    const res = settle('power655', { nums: [4, 11, 19, 25, 50, x] }, drawPower);
    if (res.amount !== 0) {
      bruteBao5.set(res.label, (bruteBao5.get(res.label) ?? 0) + 1);
    }
  }
  assert.deepEqual(
    Object.fromEntries(bao5Hit4.tiers.map((t) => [t.label, t.count])),
    Object.fromEntries(bruteBao5),
  );

  // Power 6/55 Bao 7 (7 combos) with Jackpot 1 + Jackpot 2 + Giải Nhất (bonus + 6 main)
  const bao7Pick = {
    game: 'power655' as const,
    bao: 7,
    nums: [4, 11, 19, 25, 33, 41, 52],
  };
  const bao7Settled = settleSystemBet(bao7Pick, drawPower);
  const bruteBao7 = new Map<string, number>();
  for (const c of combinations(bao7Pick.nums, 6)) {
    const res = settle('power655', { nums: c }, drawPower);
    if (res.amount !== 0) {
      bruteBao7.set(res.label, (bruteBao7.get(res.label) ?? 0) + 1);
    }
  }
  assert.equal(bao7Settled.combinations, 7);
  assert.deepEqual(
    Object.fromEntries(bao7Settled.tiers.map((t) => [t.label, t.count])),
    Object.fromEntries(bruteBao7),
  );

  // Power 6/55 Bao 18 (18,564 combinations = 185,640,000 đ)
  const nums18 = Array.from({ length: 18 }, (_, i) => i + 1);
  const bao18Meta = systemBetMeta({ game: 'power655', bao: 18, nums: nums18 });
  assert.equal(bao18Meta.combinations, nCr(18, 6));
  assert.equal(bao18Meta.combinations, 18_564);
  assert.equal(bao18Meta.stake, 185_640_000);
  const bao18Settled = settleSystemBet(
    { game: 'power655', bao: 18, nums: nums18 },
    [1, 2, 3, 20, 21, 22, 18],
  );
  const expected3 = nCr(3, 3) * nCr(15, 3);
  assert.equal(bao18Settled.wonCombinations, expected3);
  assert.equal(bao18Settled.knownGross, expected3 * 50_000);

  // Mega 6/45 Bao 5 (40 combinations) and Bao 8 (28 combinations)
  const drawMega = [2, 8, 15, 22, 31, 44];
  const megaBao5Meta = systemBetMeta({
    game: 'mega645',
    bao: 5,
    nums: [2, 8, 15, 22, 30],
  });
  assert.equal(megaBao5Meta.combinations, 40);
  const megaBao8Pick = {
    game: 'mega645' as const,
    bao: 8,
    nums: [2, 8, 15, 22, 30, 31, 40, 44],
  };
  const megaBao8 = settleSystemBet(megaBao8Pick, drawMega);
  assert.equal(megaBao8.combinations, 28);
  const bruteMega8 = new Map<string, number>();
  for (const c of combinations(megaBao8Pick.nums, 6)) {
    const res = settle('mega645', { nums: c }, drawMega);
    if (res.amount !== 0) {
      bruteMega8.set(res.label, (bruteMega8.get(res.label) ?? 0) + 1);
    }
  }
  assert.deepEqual(
    Object.fromEntries(megaBao8.tiers.map((t) => [t.label, t.count])),
    Object.fromEntries(bruteMega8),
  );
});

test('Lotto 5/35 Vé Bao (Bao 7, Bao ĐB, Bao 6 × 3 ĐB) & paidSystemPrize split overrides', () => {
  const drawLotto = [2, 9, 17, 25, 33, 8];

  // Bao 7 (21 combinations)
  const l7 = {
    game: 'lotto535' as const,
    nums: [2, 9, 17, 25, 30, 31, 33],
    specials: [8],
  };
  const s7 = settleSystemBet(l7, drawLotto);
  assert.equal(s7.label, 'Bao 7');
  assert.equal(s7.combinations, 21);
  const bruteL7 = new Map<string, number>();
  for (const c of combinations(l7.nums, 5)) {
    const res = settle('lotto535', { nums: c, special: 8 }, drawLotto);
    if (res.amount !== 0) {
      bruteL7.set(res.label, (bruteL7.get(res.label) ?? 0) + 1);
    }
  }
  assert.deepEqual(
    Object.fromEntries(s7.tiers.map((t) => [t.label, t.count])),
    Object.fromEntries(bruteL7),
  );

  // Bao ĐB (4 số)
  const lDb = {
    game: 'lotto535' as const,
    nums: [2, 9, 17, 25, 33],
    specials: [1, 4, 8, 12],
  };
  const sDb = settleSystemBet(lDb, drawLotto);
  assert.equal(sDb.label, 'Bao ĐB (4 số)');
  assert.equal(sDb.combinations, 4);
  assert.deepEqual(
    sDb.tiers.map((t) => [t.label, t.count]),
    [
      ['Độc đắc', 1],
      ['Giải Nhất', 3],
    ],
  );

  // Bao 6 × 3 ĐB (18 combinations) with paidSystemPrize split override
  const lMix = {
    game: 'lotto535' as const,
    nums: [2, 9, 17, 25, 30, 33],
    specials: [5, 8, 11],
  };
  const paid = paidSystemPrize(lMix, {
    numbers: drawLotto,
    prizes: [
      { tier: 'J.pot', winners: 0, value: 14_000_000_000 },
      { tier: 'G.1', winners: 2, value: 15_000_000 },
      { tier: 'G.3', winners: 50, value: 850_000 },
    ],
  });
  assert.equal(paid.label, 'Bao 6 × 3 ĐB');
  assert.equal(paid.combinations, 18);
  assert.equal(paid.hasUnresolvedJackpot, true);
  assert.equal(
    paid.tiers.find((t) => t.label === 'Giải Nhất')?.unitAmount,
    15_000_000,
  );
  assert.equal(
    paid.tiers.find((t) => t.label === 'Giải Ba')?.unitAmount,
    850_000,
  );
});

test('isSystemBetGame & parseSystemPick validation and rejection messages', () => {
  assert.equal(isSystemBetGame('power655'), true);
  assert.equal(isSystemBetGame('mega645'), true);
  assert.equal(isSystemBetGame('lotto535'), true);
  assert.equal(isSystemBetGame('max3d'), false);
  assert.equal(isSystemBetGame('bingo18'), false);

  const p7 = parseSystemPick(
    'power655',
    'Power 6/55 Ky #01421 Bao 7: 04 11 19 25 33 41 52',
  );
  assert.deepEqual(p7, {
    ok: true,
    pick: { game: 'power655', bao: 7, nums: [4, 11, 19, 25, 33, 41, 52] },
  });

  const lMix = parseSystemPick('lotto535', '02 09 17 25 33 34 / 05 08');
  assert.deepEqual(lMix, {
    ok: true,
    pick: {
      game: 'lotto535',
      nums: [2, 9, 17, 25, 33, 34],
      specials: [5, 8],
    },
  });

  // Invalid Bao 16 / 17 rejected clearly
  const bad16 = parseSystemPick(
    'power655',
    Array.from({ length: 16 }, (_, i) => i + 1).join(' '),
  );
  assert.equal(bad16?.ok, false);
  if (bad16 && !bad16.ok) {
    assert.match(bad16.reason, /Bao 16, 17/);
  }

  // Duplicate ball rejected clearly
  const dup = parseSystemPick('mega645', '01 02 03 04 05 06 06');
  assert.equal(dup?.ok, false);
  if (dup && !dup.ok) {
    assert.match(dup.reason, /trùng nhau/);
  }
});

test('SEO privacy & PWA metadata: robots, sitemap, manifest, and /share-target route', async () => {
  const r = robots();
  const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
  const disallowed = Array.isArray(rule.disallow)
    ? rule.disallow
    : [rule.disallow];
  assert.ok(disallowed.includes('/nhom'));
  assert.ok(disallowed.includes('/so-ve'));
  assert.ok(disallowed.includes('/share-target'));

  const urls = sitemap().map((x) => x.url);
  assert.ok(urls.some((u) => u.endsWith('/ket-qua')));
  assert.ok(urls.some((u) => u.endsWith('/thiet-lap')));
  assert.ok(!urls.some((u) => u.includes('/nhom')));
  assert.ok(!urls.some((u) => u.includes('/so-ve')));

  const m = manifest();
  assert.ok(m.shortcuts?.some((s) => s.url === '/so-ve'));
  assert.equal(m.share_target?.action, '/share-target');
  assert.equal(m.share_target?.method, 'POST');

  const form = new FormData();
  form.set('text', 'Power 6/55 Ky #01421 A: 05 14 27 28 33 36');
  const postRes = await postShareTarget(
    new Request('https://vietlott.cyberskill.world/share-target', {
      method: 'POST',
      body: form,
    }),
  );
  assert.equal(postRes.status, 303);
  const loc = new URL(postRes.headers.get('location') ?? '');
  assert.equal(loc.pathname, '/ket-qua');
  assert.equal(loc.hash, '#check-h');
  assert.equal(loc.searchParams.get('shared'), '1');
  assert.match(loc.searchParams.get('sms') ?? '', /Power 6\/55/);

  const getRes = getShareTarget(
    new Request('https://vietlott.cyberskill.world/share-target'),
  );
  assert.equal(getRes.status, 303);
});
