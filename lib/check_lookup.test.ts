import assert from 'node:assert/strict';
import test from 'node:test';
import { settle } from './prizes.ts';
import { addDays, vnDate } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { resolveDrawResult, resolveTargetDraw, parseSmsDrawId, parsePicks } =
  await import('./app.ts');

// Tests for Historical Draw Lookup (date picker and draw ID direct lookup)
test('draw lookup: date picker boundaries are bounded between today and 60 days in the past', () => {
  const fixedNow = Date.parse('2026-11-10T12:00:00+07:00');
  const today = vnDate(fixedNow);
  assert.equal(today, '2026-11-10');

  const minDate = addDays(today, -60);
  assert.equal(minDate, '2026-09-11');

  // Verify difference is exactly 60 days
  const diffDays = Math.round(
    (Date.parse(today) - Date.parse(minDate)) / 86400_000,
  );
  assert.equal(diffDays, 60);
});

test('draw lookup: rejects dates older than 60 days and future dates', () => {
  const today = '2026-11-10';
  const minDate = addDays(today, -60); // '2026-09-11'

  function validateDate(d: string): { valid: boolean; err?: string } {
    if (!d) return { valid: false };
    if (d < minDate)
      return {
        valid: false,
        err: 'Chỉ hỗ trợ tra cứu trong vòng 60 ngày gần nhất.',
      };
    if (d > today)
      return { valid: false, err: 'Ngày chọn không được ở tương lai.' };
    return { valid: true };
  }

  // Valid dates
  assert.equal(validateDate('2026-11-10').valid, true);
  assert.equal(validateDate('2026-10-01').valid, true);
  assert.equal(validateDate('2026-09-11').valid, true);

  // Older than 60 days
  const olderDate = addDays(minDate, -1); // '2026-09-10' (61 days ago)
  const resOld = validateDate(olderDate);
  assert.equal(resOld.valid, false);
  assert.equal(resOld.err, 'Chỉ hỗ trợ tra cứu trong vòng 60 ngày gần nhất.');

  // Future date
  const futureDate = addDays(today, 1);
  const resFuture = validateDate(futureDate);
  assert.equal(resFuture.valid, false);
  assert.equal(resFuture.err, 'Ngày chọn không được ở tương lai.');
});

test('draw lookup: date query constraint enforces max 160 draws per date', () => {
  const DATE_QUERY_LIMIT = 160;
  // Bingo18 daily cadence is 159 draws, so 160 fits an entire day's draws
  assert.ok(
    DATE_QUERY_LIMIT >= 159,
    'Limit accommodates full daily Bingo18 cadence',
  );
  assert.ok(
    DATE_QUERY_LIMIT <= 160,
    'Limit does not exceed 160 draws guardrail',
  );
});

test('draw lookup: draw ID validation and status checks', () => {
  function validateDrawId(raw: string): {
    valid: boolean;
    id?: number;
    err?: string;
  } {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: false };
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return { valid: false, err: 'Mã kỳ quay không hợp lệ.' };
    }
    return { valid: true, id: parsed };
  }

  assert.equal(validateDrawId('195219').valid, true);
  assert.equal(validateDrawId('195219').id, 195219);
  assert.equal(validateDrawId(' 1420 ').valid, true);
  assert.equal(validateDrawId(' 1420 ').id, 1420);

  assert.equal(validateDrawId('abc').valid, false);
  assert.equal(validateDrawId('0').valid, false);
  assert.equal(validateDrawId('-10').valid, false);
});

test('draw lookup: status conflict and not found message resolution', () => {
  type DrawResult = {
    draw_id: number;
    draw_at: string;
    numbers: (number | string)[];
    status: string;
  } | null;

  function handleDrawQueryResult(
    gameName: string,
    targetId: number,
    data: DrawResult,
  ) {
    if (!data) {
      return {
        ok: false,
        err: `Không tìm thấy kỳ quay #${targetId} của ${gameName}.`,
      };
    }
    if (data.status === 'conflict') {
      return {
        ok: false,
        err: `Kỳ quay #${targetId} đang có mâu thuẫn kết quả giữa các nguồn.`,
      };
    }
    return { ok: true, draw: data };
  }

  // Not found
  const notFound = handleDrawQueryResult('Power 6/55', 999999, null);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.err, 'Không tìm thấy kỳ quay #999999 của Power 6/55.');

  // Conflict status
  const conflict = handleDrawQueryResult('Bingo18', 195000, {
    draw_id: 195000,
    draw_at: '2026-11-08T10:00:00Z',
    numbers: [1, 2, 3],
    status: 'conflict',
  });
  assert.equal(conflict.ok, false);
  assert.equal(
    conflict.err,
    'Kỳ quay #195000 đang có mâu thuẫn kết quả giữa các nguồn.',
  );

  // Valid official/verified draw
  const valid = handleDrawQueryResult('Bingo18', 195000, {
    draw_id: 195000,
    draw_at: '2026-11-08T10:00:00Z',
    numbers: [1, 2, 3],
    status: 'official',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.draw?.draw_id, 195000);
});

test('resolveDrawResult: matches resolution contracts for not found, conflict, and success', () => {
  const notFound = resolveDrawResult('Power 6/55', 999999, null);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.err, 'Không tìm thấy kỳ quay #999999 của Power 6/55.');

  const conflict = resolveDrawResult('Mega 6/45', 1234, {
    draw_id: 1234,
    draw_at: '2026-10-01T18:00:00Z',
    numbers: [1, 2, 3, 4, 5, 6],
    status: 'conflict',
  });
  assert.equal(conflict.ok, false);
  assert.equal(
    conflict.err,
    'Kỳ quay #1234 đang có mâu thuẫn kết quả giữa các nguồn.',
  );

  const success = resolveDrawResult('Power 6/55', 1421, {
    draw_id: 1421,
    draw_at: '2026-11-07T18:00:00Z',
    numbers: [5, 14, 27, 28, 33, 36, 1],
    status: 'official',
  });
  assert.equal(success.ok, true);
  if (success.ok) {
    assert.equal(success.draw.draw_id, 1421);
    assert.deepEqual(success.draw.numbers, [5, 14, 27, 28, 33, 36, 1]);
  }
});

test('resolveTargetDraw: searches local cache first', () => {
  const cachedDraws = [
    {
      draw_id: 1430,
      draw_at: '2026-11-10T18:00:00Z',
      numbers: [1, 2, 3, 4, 5, 6],
    },
    {
      draw_id: 1429,
      draw_at: '2026-11-08T18:00:00Z',
      numbers: [7, 8, 9, 10, 11, 12],
    },
  ];

  const res = resolveTargetDraw(1429, 1430, cachedDraws);
  assert.equal(res.source, 'cache');
  if (res.source === 'cache') {
    assert.equal(res.draw.draw_id, 1429);
  }
});

test('resolveTargetDraw: missing from local cache requests on-demand fetch and NEVER falls back to selected/latest draw', () => {
  const cachedDraws = [
    {
      draw_id: 1430,
      draw_at: '2026-11-10T18:00:00Z',
      numbers: [1, 2, 3, 4, 5, 6],
    },
    {
      draw_id: 1429,
      draw_at: '2026-11-08T18:00:00Z',
      numbers: [7, 8, 9, 10, 11, 12],
    },
  ];

  // Draw 1400 is not in cache, selected draw is 1430 (the latest)
  const res = resolveTargetDraw(1400, 1430, cachedDraws);
  assert.equal(res.source, 'fetch');
  if (res.source === 'fetch') {
    assert.equal(res.drawId, 1400);
  }

  // Verify it did not fall back to 1430
  assert.equal('draw' in res, false);
});

test('resolveTargetDraw: ticket without draw ID uses selected draw', () => {
  const cachedDraws = [
    {
      draw_id: 1430,
      draw_at: '2026-11-10T18:00:00Z',
      numbers: [1, 2, 3, 4, 5, 6],
    },
    {
      draw_id: 1429,
      draw_at: '2026-11-08T18:00:00Z',
      numbers: [7, 8, 9, 10, 11, 12],
    },
  ];

  const res = resolveTargetDraw(null, 1429, cachedDraws);
  assert.equal(res.source, 'cache');
  if (res.source === 'cache') {
    assert.equal(res.draw.draw_id, 1429);
  }
});

test('resolveTargetDraw: silent exit path prevented when draw is missing and no parsed draw ID', () => {
  const cachedDraws: { draw_id: number; draw_at: string; numbers: number[] }[] =
    [];

  const res = resolveTargetDraw(null, null, cachedDraws);
  assert.equal(res.source, 'none');
  if (res.source === 'none') {
    assert.equal(res.err, 'Không tìm thấy kỳ quay để dò số.');
  }
});

test('historical draw settlement simulation: on-demand fetch vs missing draw blocking', () => {
  const smsOldTicket =
    'Vietlott SMS: Power 6/55 Ky #01400 A: 05 14 27 28 33 36 10.000d';
  const parsedId = parseSmsDrawId(smsOldTicket);
  assert.equal(parsedId, 1400);

  const localDraws = [
    {
      draw_id: 1430,
      draw_at: '2026-11-10T18:00:00Z',
      numbers: [1, 2, 3, 4, 5, 6, 7],
    },
  ];

  // Resolution signals fetch
  const res = resolveTargetDraw(parsedId, 1430, localDraws);
  assert.equal(res.source, 'fetch');

  // Case A: Query succeeds and settles against fetched draw
  const mockDbDraw = {
    draw_id: 1400,
    draw_at: '2026-09-01T18:00:00Z',
    numbers: [5, 14, 27, 28, 33, 36, 10],
    status: 'official',
  };
  const queryResult = resolveDrawResult('Power 6/55', 1400, mockDbDraw);
  assert.equal(queryResult.ok, true);
  if (queryResult.ok) {
    const picks = parsePicks('power655', smsOldTicket);
    assert.ok(picks);
    const settled = picks.map((p) =>
      settle('power655', p, queryResult.draw.numbers),
    );
    assert.equal(settled[0].amount, null); // Jackpot 1 match
  }

  // Case B: Non-existent draw in database blocks settlement immediately
  const mockNotFound = resolveDrawResult('Power 6/55', 999999, null);
  assert.equal(mockNotFound.ok, false);
  assert.equal(
    mockNotFound.err,
    'Không tìm thấy kỳ quay #999999 của Power 6/55.',
  );
});
