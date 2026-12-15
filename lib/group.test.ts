import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGroupNote } from './group.ts';

test('parseGroupNote extracts legacy group metadata and strips prefix safely', () => {
  const withName = parseGroupNote(
    '[Nhóm 6 người · Phòng IT Tầng 3] Góp đều cuối tuần',
  );
  assert.deepEqual(withName, {
    group: { members: 6, name: 'Phòng IT Tầng 3' },
    cleanNote: 'Góp đều cuối tuần',
  });

  const withoutName = parseGroupNote('[Nhóm 4 người] Chỉ mình tôi');
  assert.deepEqual(withoutName, {
    group: { members: 4 },
    cleanNote: 'Chỉ mình tôi',
  });

  const plain = parseGroupNote('Số may mắn tuần này');
  assert.deepEqual(plain, {
    group: null,
    cleanNote: 'Số may mắn tuần này',
  });

  const outOfRange = parseGroupNote('[Nhóm 99 người] Quá giới hạn');
  assert.deepEqual(outOfRange, {
    group: null,
    cleanNote: '[Nhóm 99 người] Quá giới hạn',
  });
});
