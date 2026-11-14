import assert from 'node:assert/strict';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';

const { fillRandomMissing } = await import('../lib/app.ts');

console.log(
  '--- Starting Empirical Stress Challenge for fillRandomMissing() ---',
);

// 1. targetCount < current.length
console.log('[Test 1] targetCount < current.length');
{
  const res1 = fillRandomMissing('mega645', [1, 5, 10, 15, 20, 25], 3);
  assert.deepEqual(res1, [1, 5, 10], 'Must truncate to first 3 elements');

  const res2 = fillRandomMissing('mega645', [30, 20, 10], 2);
  assert.deepEqual(res2, [10, 20], 'Must sort existing and take lowest 2');

  const res3 = fillRandomMissing('power655', [1, 2, 3], 1);
  assert.deepEqual(res3, [1]);

  const res4 = fillRandomMissing('lotto535', [1, 2, 3], 0);
  assert.deepEqual(res4, []);

  const res5 = fillRandomMissing('mega645', [1, 2, 3], -5);
  assert.deepEqual(res5, []);
}
console.log(
  '✓ Test 1 passed: Truncation and zero/negative targetCount correctly handled.',
);

// 2. Negative numbers in current
console.log('[Test 2] Negative numbers in current');
{
  const res = fillRandomMissing(
    'mega645',
    [-100, -5, -1, 7, 14, 21],
    6,
    () => 0.5,
  );
  assert.equal(res.length, 6);
  assert.ok(res.includes(7) && res.includes(14) && res.includes(21));
  assert.ok(!res.some((n) => n <= 0));
  for (let i = 0; i < res.length - 1; i++) {
    assert.ok(res[i] < res[i + 1], 'Must be strictly sorted');
  }

  const allNegative = fillRandomMissing('mega645', [-1, -2, -3], 6, () => 0.1);
  assert.equal(allNegative.length, 6);
  assert.ok(allNegative.every((n) => n >= 1 && n <= 45));
}
console.log('✓ Test 2 passed: Negative numbers strictly filtered out.');

// 3. Out of bounds numbers in current
console.log('[Test 3] Out of bounds numbers in current');
{
  // mega645 bounds: 1..45
  const resMega = fillRandomMissing(
    'mega645',
    [0, 45, 46, 50, 999],
    6,
    () => 0.2,
  );
  assert.equal(resMega.length, 6);
  assert.ok(resMega.includes(45));
  assert.ok(!resMega.includes(0));
  assert.ok(!resMega.includes(46));
  assert.ok(!resMega.includes(50));
  assert.ok(!resMega.includes(999));
  assert.ok(resMega.every((n) => n >= 1 && n <= 45));

  // lotto535 bounds: 1..35
  const resLotto = fillRandomMissing('lotto535', [1, 35, 36, 45], 5, () => 0.3);
  assert.equal(resLotto.length, 5);
  assert.ok(resLotto.includes(1) && resLotto.includes(35));
  assert.ok(!resLotto.includes(36));
  assert.ok(!resLotto.includes(45));
  assert.ok(resLotto.every((n) => n >= 1 && n <= 35));

  // power655 bounds: 1..55
  const resPower = fillRandomMissing('power655', [1, 46, 55, 56], 6, () => 0.4);
  assert.equal(resPower.length, 6);
  assert.ok(
    resPower.includes(1) && resPower.includes(46) && resPower.includes(55),
  );
  assert.ok(!resPower.includes(56));
  assert.ok(resPower.every((n) => n >= 1 && n <= 55));
}
console.log(
  '✓ Test 3 passed: Out of bounds numbers strictly filtered out per game bounds.',
);

// 4. Empty inputs
console.log('[Test 4] Empty inputs');
{
  const res = fillRandomMissing('mega645', [], 6, () => 0.5);
  assert.equal(res.length, 6);
  assert.ok(res.every((n) => n >= 1 && n <= 45));
  assert.equal(new Set(res).size, 6);

  const resZero = fillRandomMissing('mega645', [], 0);
  assert.deepEqual(resZero, []);

  const resNeg = fillRandomMissing('mega645', [], -10);
  assert.deepEqual(resNeg, []);
}
console.log('✓ Test 4 passed: Empty inputs handled cleanly.');

// 5. Full and overfull inputs
console.log('[Test 5] Full and overfull inputs');
{
  let rngCalled = false;
  const mockRng = () => {
    rngCalled = true;
    return 0;
  };

  const full = fillRandomMissing('mega645', [1, 2, 3, 4, 5, 6], 6, mockRng);
  assert.deepEqual(full, [1, 2, 3, 4, 5, 6]);
  assert.equal(
    rngCalled,
    false,
    'RNG must NOT be called when input is already full',
  );

  const overfull = fillRandomMissing(
    'mega645',
    [6, 5, 4, 3, 2, 1, 7, 8],
    6,
    mockRng,
  );
  assert.deepEqual(overfull, [1, 2, 3, 4, 5, 6]);
  assert.equal(
    rngCalled,
    false,
    'RNG must NOT be called when input is overfull',
  );
}
console.log(
  '✓ Test 5 passed: Full inputs return sorted and do not invoke RNG.',
);

// 6. Duplicate numbers in current
console.log('[Test 6] Duplicate numbers in current');
{
  const dupes = fillRandomMissing(
    'mega645',
    [10, 10, 10, 10, 10],
    6,
    () => 0.5,
  );
  assert.equal(dupes.length, 6);
  assert.equal(new Set(dupes).size, 6, 'Must contain 6 unique numbers');
  assert.ok(dupes.includes(10));

  const dupesSmall = fillRandomMissing('mega645', [5, 5, 5], 3, () => 0.2);
  assert.equal(dupesSmall.length, 3);
  assert.equal(new Set(dupesSmall).size, 3);
  assert.ok(dupesSmall.includes(5));
}
console.log(
  '✓ Test 6 passed: Duplicate numbers deduplicated and filled to target count.',
);

// 7. Non-integer and malformed types in current
console.log('[Test 7] Non-integer and malformed types in current');
{
  const malformed = [
    3.14,
    NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    null as unknown as number,
    undefined as unknown as number,
    '12' as unknown as number,
    true as unknown as number,
    false as unknown as number,
    {} as unknown as number,
    15,
  ];
  const res = fillRandomMissing('mega645', malformed, 6, () => 0.5);
  assert.equal(res.length, 6);
  assert.ok(res.includes(15));
  assert.equal(new Set(res).size, 6);
  assert.ok(
    res.every(
      (n) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 45,
    ),
  );
}
console.log(
  '✓ Test 7 passed: Non-integer and malformed types safely filtered.',
);

// 8. targetCount larger than total game pool
console.log('[Test 8] targetCount larger than total game pool');
{
  // mega645 pool is 45
  const allMega = fillRandomMissing('mega645', [], 100);
  assert.equal(allMega.length, 45);
  assert.deepEqual(
    allMega,
    Array.from({ length: 45 }, (_, i) => i + 1),
  );

  // lotto535 pool is 35
  const allLotto = fillRandomMissing('lotto535', [], 50);
  assert.equal(allLotto.length, 35);
  assert.deepEqual(
    allLotto,
    Array.from({ length: 35 }, (_, i) => i + 1),
  );
}
console.log(
  '✓ Test 8 passed: targetCount exceeding pool capacity returns full pool without errors.',
);

// 9. Non-matrix game fallback
console.log('[Test 9] Non-matrix game fallback');
{
  const resBingo = fillRandomMissing(
    'bingo18' as unknown as 'mega645',
    [2, 3],
    6,
    () => 0.1,
  );
  assert.equal(resBingo.length, 6);
  assert.ok(resBingo.includes(2) && resBingo.includes(3));
  assert.ok(resBingo.every((n) => n >= 1 && n <= 45));

  const resUnknown = fillRandomMissing(
    'unknown_game' as unknown as 'mega645',
    [10],
    6,
    () => 0.1,
  );
  assert.equal(resUnknown.length, 6);
  assert.ok(resUnknown.includes(10));
}
console.log('✓ Test 9 passed: Non-matrix games fall back gracefully.');

// 10. Custom deterministic RNG test
console.log('[Test 10] Custom deterministic RNG test');
{
  // Always pick lowest available (rng returns 0)
  const lowest = fillRandomMissing('mega645', [5, 10], 5, () => 0);
  // Pool is 1..45 excluding 5, 10.
  // First pick: pool[0] = 1.
  // Second pick: pool[0] = 2.
  // Third pick: pool[0] = 3.
  // Combined: [1, 2, 3, 5, 10]
  assert.deepEqual(lowest, [1, 2, 3, 5, 10]);

  // Always pick highest available (rng returns 0.999999)
  const highest = fillRandomMissing('mega645', [5, 10], 5, () => 0.999999);
  // Pool excluding 5, 10 has 43 elements. Highest are 45, 44, 43.
  assert.deepEqual(highest, [5, 10, 43, 44, 45]);
}
console.log(
  '✓ Test 10 passed: Deterministic RNG edge values pick exact expected elements.',
);

// 11. Monte Carlo randomized fuzzing: 5,000 iterations
console.log('[Test 11] Monte Carlo fuzzing (5,000 runs)');
const games: ('mega645' | 'power655' | 'lotto535')[] = [
  'mega645',
  'power655',
  'lotto535',
];
const maxPools = { mega645: 45, power655: 55, lotto535: 35 };

let totalTested = 0;
for (let i = 0; i < 5000; i++) {
  const game = games[i % games.length];
  const maxPool = maxPools[game];

  // Random targetCount between -5 and 60
  const targetCount = Math.floor(Math.random() * 66) - 5;

  // Random current array with noisy values
  const currentLen = Math.floor(Math.random() * 20);
  const current: number[] = [];
  for (let j = 0; j < currentLen; j++) {
    const r = Math.random();
    if (r < 0.1) {
      current.push(-Math.floor(Math.random() * 50)); // Negative
    } else if (r < 0.2) {
      current.push(0); // Zero
    } else if (r < 0.3) {
      current.push(maxPool + Math.floor(Math.random() * 50)); // Out of bounds high
    } else {
      current.push(Math.floor(Math.random() * maxPool) + 1); // Valid
    }
  }

  const result = fillRandomMissing(game, current, targetCount);
  totalTested++;

  // INVARIANT ASSERTIONS
  assert.ok(Array.isArray(result), `Run ${i}: result must be an array`);

  if (targetCount <= 0) {
    assert.equal(
      result.length,
      0,
      `Run ${i}: result must be empty for targetCount <= 0`,
    );
    continue;
  }

  // Deduplicate and filter current to know expected existing
  const validExisting = Array.from(
    new Set(
      current.filter((n) => Number.isInteger(n) && n >= 1 && n <= maxPool),
    ),
  ).sort((a, b) => a - b);

  if (validExisting.length >= targetCount) {
    assert.equal(
      result.length,
      targetCount,
      `Run ${i}: must truncate to targetCount`,
    );
    assert.deepEqual(result, validExisting.slice(0, targetCount));
  } else {
    const expectedLen = Math.min(targetCount, maxPool);
    assert.equal(
      result.length,
      expectedLen,
      `Run ${i}: expected length ${expectedLen}, got ${result.length}`,
    );
    // Check that all valid existing numbers are in result
    for (const v of validExisting) {
      assert.ok(
        result.includes(v),
        `Run ${i}: result must preserve valid existing ball ${v}`,
      );
    }
  }

  // Strictly sorted (which implies uniqueness)
  for (let k = 0; k < result.length - 1; k++) {
    assert.ok(
      result[k] < result[k + 1],
      `Run ${i}: not strictly sorted at index ${k}: ${result[k]} >= ${result[k + 1]} in [${result.join(', ')}]`,
    );
  }

  // Bounds
  for (const n of result) {
    assert.ok(Number.isInteger(n), `Run ${i}: non-integer ball ${n}`);
    assert.ok(
      n >= 1 && n <= maxPool,
      `Run ${i}: ball ${n} out of bounds for ${game} (1..${maxPool})`,
    );
  }
}

console.log(
  `✓ Test 11 passed: ${totalTested} Monte Carlo randomized fuzz runs completed with 0 invariant violations.`,
);
console.log(
  '======================================================================',
);
console.log('ALL EMPIRICAL CHALLENGES FOR fillRandomMissing() PASSED!');
console.log(
  '======================================================================',
);
