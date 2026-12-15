import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterCorruptDrawIds,
  mayWriteSyncLatestDraw,
  mergeSafeLiveObs,
  type SyncObs,
  slotKeyStr,
} from './sync_guard.ts';

function megaDatesBack(count: number, endIso: string): string[] {
  const out: string[] = [];
  const d = new Date(`${endIso}T12:00:00Z`);
  while (out.length < count) {
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 3 || wd === 5) {
      out.push(d.toISOString().slice(0, 10));
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

test('filterCorruptDrawIds drops xskt sg duplicate #1600 and shifted #1598/#1599 while keeping clean draws', () => {
  const cleanDates = megaDatesBack(25, '2026-12-02');
  const entries: [number, SyncObs][] = [
    [1601, { date: '2026-12-13', numbers: [15, 29, 33, 37, 42, 43] }],
    [1600, { date: '2026-12-11', numbers: [3, 8, 9, 13, 15, 38] }],
    [1600, { date: '2026-12-09', numbers: [20, 22, 30, 33, 34, 44] }],
    [1599, { date: '2026-12-06', numbers: [14, 26, 27, 29, 30, 39] }],
    [1598, { date: '2026-12-04', numbers: [13, 23, 30, 32, 33, 40] }],
    ...cleanDates.map((d, idx): [number, SyncObs] => [
      1596 - idx,
      { date: d, numbers: [1, 2, 3, 4, 5, 6] },
    ]),
  ];

  const out = filterCorruptDrawIds('mega645', entries);
  assert.equal(out.has(1601), true);
  assert.equal(out.has(1600), false);
  assert.equal(out.has(1599), false);
  assert.equal(out.has(1598), false);
  for (let id = 1572; id <= 1596; id++) {
    assert.equal(out.has(id), true, `expected draw #${id} to be kept`);
  }
  assert.equal(out.size, 26);
});

test('filterCorruptDrawIds drops short (<5 draws) corrupt page and keeps clean pages with gaps', () => {
  const shortCorrupt = filterCorruptDrawIds('mega645', [
    [1600, { date: '2026-12-11', numbers: [3, 8, 9, 13, 15, 38] }],
    [1600, { date: '2026-12-09', numbers: [20, 22, 30, 33, 34, 44] }],
    [1599, { date: '2026-12-06', numbers: [14, 26, 27, 29, 30, 39] }],
  ]);
  assert.equal(shortCorrupt.size, 0);

  const cleanWithGap = filterCorruptDrawIds('mega645', [
    [1599, { date: '2026-12-09', numbers: [20, 22, 30, 33, 34, 44] }],
    [1598, { date: '2026-12-06', numbers: [14, 26, 27, 29, 30, 39] }],
    [1596, { date: '2026-12-02', numbers: [4, 15, 29, 36, 39, 40] }],
    [1595, { date: '2026-11-29', numbers: [2, 15, 31, 36, 43, 44] }],
  ]);
  assert.deepEqual(
    [...cleanWithGap.keys()].sort((a, b) => a - b),
    [1595, 1596, 1598, 1599],
  );
});

test('filterCorruptDrawIds supports lotto535 2-draws/day and bingo18 cross-day ordering', () => {
  const lottoClean = filterCorruptDrawIds('lotto535', [
    [1069, { date: '2026-12-15', numbers: [1, 5, 10, 14, 35, 9] }],
    [1068, { date: '2026-12-14', numbers: [2, 3, 14, 25, 27, 11] }],
    [1067, { date: '2026-12-14', numbers: [1, 14, 16, 30, 31, 5] }],
    [1066, { date: '2026-12-13', numbers: [9, 15, 18, 20, 21, 12] }],
    [1065, { date: '2026-12-13', numbers: [1, 2, 21, 33, 35, 11] }],
  ]);
  assert.deepEqual(
    [...lottoClean.keys()].sort((a, b) => a - b),
    [1065, 1066, 1067, 1068, 1069],
  );

  const bingoClean = filterCorruptDrawIds('bingo18', [
    [201060, { date: '2026-12-15', numbers: [1, 2, 3] }],
    [201059, { date: '2026-12-15', numbers: [4, 5, 6] }],
    [200985, { date: '2026-12-14', numbers: [1, 1, 2] }],
  ]);
  assert.equal(bingoClean.size, 3);

  const bingoCorrupt = filterCorruptDrawIds('bingo18', [
    [201060, { date: '2026-12-15', numbers: [1, 2, 3] }],
    [201059, { date: '2026-12-15', numbers: [4, 5, 6] }],
    [201058, { date: '2026-12-15', numbers: [2, 3, 4] }],
    [201059, { date: '2026-12-14', numbers: [1, 1, 2] }],
    [200984, { date: '2026-12-14', numbers: [3, 3, 3] }],
  ]);
  assert.equal(bingoCorrupt.has(201059), false);
  assert.equal(bingoCorrupt.has(201060), true);
  assert.equal(bingoCorrupt.has(200984), true);
});

test('mergeSafeLiveObs enforces regression guard, slot-collision guard, and preserves genuine conflicts', () => {
  const n97 = [13, 23, 30, 32, 33, 40];
  const n96 = [4, 15, 29, 36, 39, 40];
  const n98 = [14, 26, 27, 29, 30, 39];
  const n00 = [3, 8, 9, 13, 15, 38];
  const n00Diff = [3, 8, 9, 13, 15, 39];

  const s1597 = slotKeyStr('mega645', 1597, '2026-12-04');
  assert.ok(s1597);
  const verifiedSlotToDrawId = new Map<string, number>([[s1597, 1597]]);

  // 1. Regression guard: verified #1597 blocks contradicting live xskt from same source
  const regRes = mergeSafeLiveObs(
    'mega645',
    1597,
    {
      'html:kqdt': { date: '2026-12-04', numbers: n97 },
      'html:xskt': { date: '2026-12-04', numbers: n97 },
    },
    {
      'html:xskt': { date: '2026-12-02', numbers: n96 },
    },
    verifiedSlotToDrawId,
  );
  assert.deepEqual(regRes.acceptedLive, {});
  assert.deepEqual(regRes.merged['html:xskt'], {
    date: '2026-12-04',
    numbers: n97,
  });

  // 2. Slot-collision guard: mis-numbered #1598 claiming 2026-12-04 (owned by #1597) is rejected
  const colRes = mergeSafeLiveObs(
    'mega645',
    1598,
    {
      'html:kqdt': { date: '2026-12-06', numbers: n98 },
    },
    {
      'html:xskt': { date: '2026-12-04', numbers: n97 },
    },
    verifiedSlotToDrawId,
  );
  assert.deepEqual(colRes.acceptedLive, {});
  assert.equal('html:xskt' in colRes.merged, false);

  // 3. Genuine same-date conflict preserved: new source on 2026-12-11 with different numbers IS accepted
  const s1600 = slotKeyStr('mega645', 1600, '2026-12-11');
  assert.ok(s1600);
  const sameDateConflict = mergeSafeLiveObs(
    'mega645',
    1600,
    {
      'html:kqdt': { date: '2026-12-11', numbers: n00 },
      'html:minhngoc': { date: '2026-12-11', numbers: n00 },
    },
    {
      'html:xskt': { date: '2026-12-11', numbers: n00Diff },
    },
    new Map([[s1600, 1600]]),
  );
  assert.deepEqual(sameDateConflict.acceptedLive, {
    'html:xskt': { date: '2026-12-11', numbers: n00Diff },
  });
  assert.deepEqual(sameDateConflict.merged['html:xskt'], {
    date: '2026-12-11',
    numbers: n00Diff,
  });

  // 4. Unseen source reporting a mismatched date against an already-verified draw is rejected
  const s1597Res = mergeSafeLiveObs(
    'mega645',
    1597,
    {
      'html:kqdt': { date: '2026-12-04', numbers: n97 },
      'html:minhngoc': { date: '2026-12-04', numbers: n97 },
    },
    {
      'html:new_unseen': { date: '2026-12-02', numbers: n97 },
    },
    verifiedSlotToDrawId,
  );
  assert.deepEqual(s1597Res.acceptedLive, {});

  // 5. Missing draw gap + duplicate bad slot must NOT drop clean newer draws via rank drift
  const gapAndDup = filterCorruptDrawIds('mega645', [
    [1599, { date: '2026-12-09', numbers: n97 }],
    [1598, { date: '2026-12-06', numbers: n97 }],
    [1596, { date: '2026-12-02', numbers: n97 }],
    [1595, { date: '2026-11-29', numbers: n97 }],
    [1594, { date: '2026-11-27', numbers: n97 }],
    [1594, { date: '2026-11-25', numbers: n97 }],
  ]);
  assert.deepEqual(
    [...gapAndDup.keys()].sort((a, b) => a - b),
    [1595, 1596, 1598, 1599],
  );

  // 6. mayWriteSyncLatestDraw never overwrites 'conflict' with unconfirmed/verified scraper data
  assert.equal(mayWriteSyncLatestDraw('conflict', 'verified'), false);
  assert.equal(mayWriteSyncLatestDraw('conflict', 'single'), false);
  assert.equal(mayWriteSyncLatestDraw('conflict', 'official'), true);
  assert.equal(mayWriteSyncLatestDraw('single', 'verified'), true);
  assert.equal(mayWriteSyncLatestDraw('verified', 'single'), false);
});
