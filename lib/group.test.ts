import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x';

const {
  buildGroupShareUrl,
  clampGroupMembers,
  decodeGroupSharePayload,
  encodeGroupSharePayload,
  formatGroupNote,
  parseGroupNote,
  splitGroupMoney,
} = await import('./group.ts');

test('parseGroupNote and formatGroupNote round-trip with Unicode names and max length limit', () => {
  const formatted = formatGroupNote(
    { members: 6, name: 'Phòng IT [Tầng 3]' },
    'Góp đều cuối tuần',
  );
  assert.equal(formatted, '[Nhóm 6 người · Phòng IT Tầng 3] Góp đều cuối tuần');
  const parsed = parseGroupNote(formatted);
  assert.deepEqual(parsed.group, { members: 6, name: 'Phòng IT Tầng 3' });
  assert.equal(parsed.cleanNote, 'Góp đều cuối tuần');

  assert.equal(clampGroupMembers(1), 2);
  assert.equal(clampGroupMembers(25), 20);
  assert.deepEqual(splitGroupMoney(60_000, 38_000_000, 4), {
    costEach: 15_000,
    gotEach: 9_500_000,
  });
});

test('encodeGroupSharePayload and decodeGroupSharePayload round-trip across games', () => {
  const lottoToken = encodeGroupSharePayload({
    game: 'lotto535',
    drawDate: '2026-11-12',
    drawTime: '21:00',
    drawId: 1004,
    picks: [
      { nums: [2, 9, 17, 25, 33], special: 8 },
      { nums: [4, 11, 18, 26, 35], special: 12 },
    ],
    stake: 10_000,
    fee: 600,
    members: 5,
    name: 'Phòng IT Tầng 3',
  });
  const decodedLotto = decodeGroupSharePayload(lottoToken);
  assert.deepEqual(decodedLotto, {
    v: 1,
    game: 'lotto535',
    drawDate: '2026-11-12',
    drawTime: '21:00',
    drawId: 1004,
    picks: [
      { nums: [2, 9, 17, 25, 33], special: 8 },
      { nums: [4, 11, 18, 26, 35], special: 12 },
    ],
    stake: 10_000,
    fee: 600,
    members: 5,
    name: 'Phòng IT Tầng 3',
  });

  const url = buildGroupShareUrl('https://vietlott.cyberskill.world/', {
    game: 'power655',
    drawDate: '2026-11-14',
    picks: [{ nums: [3, 14, 22, 35, 44, 53] }],
    stake: 20_000,
    members: 4,
    name: 'Team Dev',
  });
  assert.ok(url.startsWith('https://vietlott.cyberskill.world/nhom?v='));
  const powerToken = url.split('?v=')[1];
  const decodedPower = decodeGroupSharePayload(powerToken);
  assert.deepEqual(decodedPower, {
    v: 1,
    game: 'power655',
    drawDate: '2026-11-14',
    picks: [{ nums: [3, 14, 22, 35, 44, 53] }],
    stake: 20_000,
    members: 4,
    name: 'Team Dev',
  });

  const max3dToken = encodeGroupSharePayload({
    game: 'max3dplus',
    drawDate: '2026-11-13',
    picks: [{ a: '123', b: '456' }],
    stake: 10_000,
    members: 3,
  });
  assert.equal(decodeGroupSharePayload(max3dToken)?.game, 'max3dplus');

  const bingoToken = encodeGroupSharePayload({
    game: 'bingo18',
    drawDate: '2026-11-13',
    drawTime: '12:00',
    picks: [{ bet: { type: 'sum', total: 11 } }],
    stake: 10_000,
    members: 2,
  });
  assert.deepEqual(decodeGroupSharePayload(bingoToken)?.picks, [
    { bet: { type: 'sum', total: 11 } },
  ]);
});

test('decodeGroupSharePayload rejects tampered, malformed, and oversized tokens', () => {
  assert.equal(decodeGroupSharePayload(''), null);
  assert.equal(decodeGroupSharePayload('not_valid_base64!'), null);
  assert.equal(decodeGroupSharePayload('a'.repeat(5000)), null);

  const encodeRaw = (obj: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  };

  assert.equal(
    decodeGroupSharePayload(
      encodeRaw({
        v: 2,
        g: 'power655',
        d: '2026-11-12',
        p: ['01 02 03 04 05 06'],
        s: 10_000,
        m: 2,
      }),
    ),
    null,
  );
  assert.equal(
    decodeGroupSharePayload(
      encodeRaw({
        v: 1,
        g: 'unknown',
        d: '2026-11-12',
        p: ['01 02 03 04 05 06'],
        s: 10_000,
        m: 2,
      }),
    ),
    null,
  );
  assert.equal(
    decodeGroupSharePayload(
      encodeRaw({
        v: 1,
        g: 'power655',
        d: '2026-11-12',
        p: ['01 02 03 04 05 99'],
        s: 10_000,
        m: 2,
      }),
    ),
    null,
  );
  assert.equal(
    decodeGroupSharePayload(
      encodeRaw({
        v: 1,
        g: 'power655',
        d: '2026-11-12',
        p: [],
        s: 10_000,
        m: 2,
      }),
    ),
    null,
  );
  assert.equal(
    decodeGroupSharePayload(
      encodeRaw({
        v: 1,
        g: 'power655',
        d: '2026-11-12',
        p: Array.from({ length: 31 }, () => '01 02 03 04 05 06'),
        s: 10_000,
        m: 2,
      }),
    ),
    null,
  );
});
