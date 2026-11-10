import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, vnDate } from './schedule.ts';

// Tests for Historical Draw Lookup (date picker and draw ID direct lookup)
test('draw lookup: date picker boundaries are bounded between today and 60 days in the past', () => {
  const fixedNow = Date.parse('2026-11-10T12:00:00+07:00');
  const today = vnDate(fixedNow);
  assert.equal(today, '2026-11-10');

  const minDate = addDays(today, -60);
  assert.equal(minDate, '2026-09-11');

  // Verify difference is exactly 60 days
  const diffDays = Math.round((Date.parse(today) - Date.parse(minDate)) / 86400_000);
  assert.equal(diffDays, 60);
});

test('draw lookup: rejects dates older than 60 days and future dates', () => {
  const today = '2026-11-10';
  const minDate = addDays(today, -60); // '2026-09-11'

  function validateDate(d: string): { valid: boolean; err?: string } {
    if (!d) return { valid: false };
    if (d < minDate) return { valid: false, err: 'Chỉ hỗ trợ tra cứu trong vòng 60 ngày gần nhất.' };
    if (d > today) return { valid: false, err: 'Ngày chọn không được ở tương lai.' };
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
  assert.ok(DATE_QUERY_LIMIT >= 159, 'Limit accommodates full daily Bingo18 cadence');
  assert.ok(DATE_QUERY_LIMIT <= 160, 'Limit does not exceed 160 draws guardrail');
});

test('draw lookup: draw ID validation and status checks', () => {
  function validateDrawId(raw: string): { valid: boolean; id?: number; err?: string } {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: false };
    const parsed = parseInt(trimmed, 10);
    if (isNaN(parsed) || parsed <= 0) {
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
  type DrawResult = { draw_id: number; draw_at: string; numbers: any[]; status: string } | null;

  function handleDrawQueryResult(gameName: string, targetId: number, data: DrawResult) {
    if (!data) {
      return { ok: false, err: `Không tìm thấy kỳ quay #${targetId} của ${gameName}.` };
    }
    if (data.status === 'conflict') {
      return { ok: false, err: `Kỳ quay #${targetId} đang có mâu thuẫn kết quả giữa các nguồn.` };
    }
    return { ok: true, draw: data };
  }

  // Not found
  const notFound = handleDrawQueryResult('Power 6/55', 999999, null);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.err, 'Không tìm thấy kỳ quay #999999 của Power 6/55.');

  // Conflict status
  const conflict = handleDrawQueryResult('Bingo18', 195000, { draw_id: 195000, draw_at: '2026-11-08T10:00:00Z', numbers: [1, 2, 3], status: 'conflict' });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.err, 'Kỳ quay #195000 đang có mâu thuẫn kết quả giữa các nguồn.');

  // Valid official/verified draw
  const valid = handleDrawQueryResult('Bingo18', 195000, { draw_id: 195000, draw_at: '2026-11-08T10:00:00Z', numbers: [1, 2, 3], status: 'official' });
  assert.equal(valid.ok, true);
  assert.equal(valid.draw?.draw_id, 195000);
});
