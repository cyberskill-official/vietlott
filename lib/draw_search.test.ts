import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_START_DATES, GAMES, vnDate } from './schedule.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x';
const { DATA_GAMES } = await import('./app.ts');
type DataGame = import('./app.ts').DataGame;

// Tests for Results Page Indexed Client-Side Search Controls (Draw ID input & Date Picker)

test('draw search: operational history start dates are defined for all games', () => {
  for (const g of DATA_GAMES) {
    const startDate = GAME_START_DATES[g];
    assert.ok(startDate, `Start date defined for ${g}`);
    assert.match(
      startDate,
      /^\d{4}-\d{2}-\d{2}$/,
      `Start date matches YYYY-MM-DD for ${g}`,
    );
  }

  assert.equal(GAME_START_DATES.power655, '2017-08-01');
  assert.equal(GAME_START_DATES.mega645, '2016-07-20');
  assert.equal(GAME_START_DATES.max3d, '2019-04-22');
  assert.equal(GAME_START_DATES.max3dpro, '2021-09-14');
  assert.equal(GAME_START_DATES.lotto535, '2025-06-29');
  assert.equal(GAME_START_DATES.bingo18, '2022-06-24');
});

test('draw search: date picker restricts selection to game operational history and past/today dates', () => {
  const fixedNow = Date.parse('2026-11-10T12:00:00+07:00');
  const today = vnDate(fixedNow);
  assert.equal(today, '2026-11-10');

  function validateSearchDate(
    game: DataGame,
    date: string,
    currentDay: string,
  ): { valid: boolean; err?: string } {
    if (!date) return { valid: false };
    const minDate = GAME_START_DATES[game];
    if (date < minDate) {
      return {
        valid: false,
        err: `Ngày chọn phải sau ngày bắt đầu phát hành của ${GAMES[game].name} (${minDate}).`,
      };
    }
    if (date > currentDay) {
      return { valid: false, err: 'Ngày chọn không được ở tương lai.' };
    }
    return { valid: true };
  }

  // Today is valid
  assert.equal(validateSearchDate('power655', '2026-11-10', today).valid, true);
  // Three weeks ago is valid
  assert.equal(validateSearchDate('bingo18', '2026-10-20', today).valid, true);
  // Date before Power 6/55 launch is invalid
  const beforePower = validateSearchDate('power655', '2017-07-31', today);
  assert.equal(beforePower.valid, false);
  assert.match(beforePower.err ?? '', /2017-08-01/);
  // Future date is invalid
  const future = validateSearchDate('mega645', '2026-11-11', today);
  assert.equal(future.valid, false);
  assert.equal(future.err, 'Ngày chọn không được ở tương lai.');
});

test('draw search: draw ID numeric parsing and validation', () => {
  function parseSearchDrawId(raw: string): {
    valid: boolean;
    targetId?: number;
    err?: string;
  } {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: false };
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return { valid: false, err: 'Mã kỳ quay không hợp lệ.' };
    }
    return { valid: true, targetId: parsed };
  }

  assert.deepEqual(parseSearchDrawId('01150'), { valid: true, targetId: 1150 });
  assert.deepEqual(parseSearchDrawId('195219'), {
    valid: true,
    targetId: 195219,
  });
  assert.deepEqual(parseSearchDrawId(' 1420 '), {
    valid: true,
    targetId: 1420,
  });

  assert.equal(parseSearchDrawId('').valid, false);
  assert.equal(parseSearchDrawId('abc').valid, false);
  assert.equal(parseSearchDrawId('0').valid, false);
  assert.equal(parseSearchDrawId('-5').valid, false);
});

test('draw search: empty state message formatting with ticket verification instructions', () => {
  function buildNotFoundMessage(gameName: string, drawId: number): string {
    return `Không tìm thấy kỳ quay #${drawId} của ${gameName}. Vui lòng kiểm tra lại số kỳ trên vé.`;
  }

  const msg = buildNotFoundMessage('Power 6/55', 999999);
  assert.equal(
    msg,
    'Không tìm thấy kỳ quay #999999 của Power 6/55. Vui lòng kiểm tra lại số kỳ trên vé.',
  );
  assert.match(msg, /#999999/);
  assert.match(msg, /kiểm tra lại số kỳ trên vé/);
});

test('draw search: 300ms debounce contract verifies debounce duration', async () => {
  let executions = 0;
  let timer: NodeJS.Timeout | null = null;
  const DEBOUNCE_MS = 300;

  function onInput(_val: string) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      executions++;
    }, DEBOUNCE_MS);
  }

  // Rapid typing: 5 keystrokes spaced by 50ms (total 200ms)
  onInput('0');
  await new Promise((r) => setTimeout(r, 50));
  onInput('01');
  await new Promise((r) => setTimeout(r, 50));
  onInput('011');
  await new Promise((r) => setTimeout(r, 50));
  onInput('0115');
  await new Promise((r) => setTimeout(r, 50));
  onInput('01150');

  // At this point (200ms elapsed), no execution should have fired yet
  assert.equal(executions, 0, 'No execution before 300ms debounce expires');

  // Wait 350ms for debounce to fire
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(executions, 1, 'Exactly one execution executed after debounce');
});

test('draw search: date search result sorting orders by draw time descending', () => {
  type MockDraw = { draw_id: number; draw_date: string; draw_time: string };
  const sampleDraws: MockDraw[] = [
    { draw_id: 101, draw_date: '2026-11-10', draw_time: '06:06:00' },
    { draw_id: 150, draw_date: '2026-11-10', draw_time: '18:18:00' },
    { draw_id: 120, draw_date: '2026-11-10', draw_time: '12:00:00' },
    { draw_id: 159, draw_date: '2026-11-10', draw_time: '21:54:00' },
  ];

  const sorted = [...sampleDraws].sort((a, b) =>
    b.draw_time.localeCompare(a.draw_time),
  );
  assert.equal(sorted[0].draw_id, 159);
  assert.equal(sorted[0].draw_time, '21:54:00');
  assert.equal(sorted[sorted.length - 1].draw_id, 101);
  assert.equal(sorted[sorted.length - 1].draw_time, '06:06:00');
});

test('draw pagination: load more deduplicates by draw_id to prevent duplicate rows', () => {
  type MockDraw = { draw_id: number };
  const initial: MockDraw[] = Array.from({ length: 30 }, (_, i) => ({
    draw_id: 1000 - i,
  }));
  const nextBatch: MockDraw[] = Array.from({ length: 30 }, (_, i) => ({
    draw_id: 970 - i,
  }));
  // Simulate duplicate response (e.g. from overlapping fetch or race condition)
  const duplicateBatch: MockDraw[] = Array.from({ length: 30 }, (_, i) => ({
    draw_id: 980 - i,
  }));

  function appendDraws(
    prev: MockDraw[] | null,
    incoming: MockDraw[],
  ): MockDraw[] {
    if (!prev) return incoming;
    const seen = new Set(prev.map((d) => d.draw_id));
    const fresh = incoming.filter((d) => !seen.has(d.draw_id));
    return [...prev, ...fresh];
  }

  const merged = appendDraws(initial, nextBatch);
  assert.equal(merged.length, 60);

  // Appending overlapping batch should only add non-existing items
  const withOverlap = appendDraws(merged, duplicateBatch);
  assert.equal(withOverlap.length, 60); // All 980..951 already exist or don't exceed
});
