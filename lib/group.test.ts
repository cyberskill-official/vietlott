import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampGroupMembers,
  formatGroupNote,
  MAX_GROUP_MEMBERS,
  MAX_TICKET_NOTE_LEN,
  MIN_GROUP_MEMBERS,
  parseGroupNote,
  splitGroupMoney,
} from './group.ts';

test('clampGroupMembers bounds member counts between 2 and 20', () => {
  assert.equal(clampGroupMembers(Number.NaN), MIN_GROUP_MEMBERS);
  assert.equal(clampGroupMembers(0), MIN_GROUP_MEMBERS);
  assert.equal(clampGroupMembers(1), MIN_GROUP_MEMBERS);
  assert.equal(clampGroupMembers(4.6), 5);
  assert.equal(clampGroupMembers(25), MAX_GROUP_MEMBERS);
});

test('parseGroupNote extracts group metadata without losing clean notes', () => {
  assert.deepEqual(parseGroupNote(null), { group: null, cleanNote: '' });
  assert.deepEqual(parseGroupNote('  Mua ở điểm bán Q1  '), {
    group: null,
    cleanNote: 'Mua ở điểm bán Q1',
  });
  assert.deepEqual(parseGroupNote('[Nhóm 4 người]'), {
    group: { members: 4 },
    cleanNote: '',
  });
  assert.deepEqual(
    parseGroupNote('[Nhóm 6 người · Team Dev] Chia đều đầu tuần'),
    {
      group: { members: 6, name: 'Team Dev' },
      cleanNote: 'Chia đều đầu tuần',
    },
  );
  // Out-of-range group sizes are ignored safely rather than corrupted
  assert.deepEqual(parseGroupNote('[Nhóm 1 người] Ghi chú'), {
    group: null,
    cleanNote: '[Nhóm 1 người] Ghi chú',
  });
  assert.deepEqual(parseGroupNote('[Nhóm 25 người] Ghi chú'), {
    group: null,
    cleanNote: '[Nhóm 25 người] Ghi chú',
  });
});

test('formatGroupNote roundtrips clean note, sanitizes group name, and enforces max length', () => {
  assert.equal(formatGroupNote(null, '   '), null);
  assert.equal(
    formatGroupNote(null, '[Nhóm 3 người · Cũ] Vé riêng'),
    'Vé riêng',
  );

  const formatted = formatGroupNote(
    { members: 5, name: 'Phòng [IT] · Tầng\n3' },
    'Mua qua Vietlott SMS',
  );
  assert.ok(formatted);
  assert.ok(formatted.length <= MAX_TICKET_NOTE_LEN);
  const parsed = parseGroupNote(formatted);
  assert.deepEqual(parsed.group, { members: 5, name: 'Phòng IT Tầng 3' });
  assert.equal(parsed.cleanNote, 'Mua qua Vietlott SMS');

  const longFormatted = formatGroupNote(
    { members: 12, name: 'Tên nhóm rất dài vượt mức bình thường để kiểm tra' },
    'Ghi chú '.repeat(40),
  );
  assert.ok(longFormatted);
  assert.ok(longFormatted.length <= MAX_TICKET_NOTE_LEN);
});

test('splitGroupMoney computes integer per-member contribution and payout', () => {
  assert.deepEqual(splitGroupMoney(60_000, 300_000, 4), {
    costEach: 15_000,
    gotEach: 75_000,
  });
  assert.deepEqual(splitGroupMoney(10_000, 50_000, 3), {
    costEach: 3_334,
    gotEach: 16_666,
  });
});
