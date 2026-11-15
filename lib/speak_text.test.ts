import assert from 'node:assert/strict';
import test from 'node:test';
import { GET as getTts } from '../app/api/tts/route.ts';
import {
  normalizeSpokenVi,
  splitTtsChunks,
  stripLeadingId3,
} from './speak_text.ts';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x';
const { spoken, spokenResult } = await import('./app.ts');

test('normalizeSpokenVi: converts game names and leading-zero draw IDs naturally', () => {
  const power = spoken('power655', { nums: [5, 14, 27, 28, 33, 36] });
  assert.equal(
    normalizeSpokenVi(power),
    'Pao ơ 6 trên 55: 5, 14, 27, 28, 33, 36.',
  );

  const m3dPlus = spoken('max3dplus', { a: '056', b: '696' });
  assert.equal(normalizeSpokenVi(m3dPlus), 'Mắc ba đê cộng: 0 5 6, rồi 6 9 6.');

  const m3dPro = spokenResult('max3dpro', 412, [
    '012',
    '345',
    ...Array(18).fill('999'),
  ]);
  const normPro = normalizeSpokenVi(m3dPro);
  assert.ok(normPro.startsWith('Mắc ba đê Pờ rô, kỳ 412:'));
  assert.ok(normPro.includes('0 1 2'));
});

test('splitTtsChunks: splits 20-prize Max 3D results under maxLen along natural clause breaks', () => {
  const longResult = normalizeSpokenVi(
    spokenResult('max3d', 1156, ['131', '822', ...Array(18).fill('456')]),
  );
  assert.ok(longResult.length > 180);
  const chunks = splitTtsChunks(longResult, 180);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(
      c.length > 0 && c.length <= 180,
      `Chunk exceeded 180 chars: ${c}`,
    );
  }
  assert.ok(chunks[0].includes('giải đặc biệt'));
});

test('stripLeadingId3: strips ID3v2 tag header while leaving raw MPEG frames intact', () => {
  // ID3v2 header with 4-byte synchsafe size = 6 -> total tag = 16 bytes, followed by 0xff 0xfb MP3 sync word
  const withId3 = new Uint8Array([
    0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 1, 2, 3, 4, 5,
    6, 0xff, 0xfb, 0x90, 0x64,
  ]);
  const stripped = stripLeadingId3(withId3);
  assert.deepEqual([...stripped], [0xff, 0xfb, 0x90, 0x64]);

  const rawMp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
  assert.deepEqual([...stripLeadingId3(rawMp3)], [0xff, 0xfb, 0x90, 0x64]);
});

test('/api/tts route: rejects empty or overly long queries with 400', async () => {
  const emptyRes = await getTts(
    new Request('http://localhost:3000/api/tts?q='),
  );
  assert.equal(emptyRes.status, 400);

  const huge = 'a'.repeat(805);
  const hugeRes = await getTts(
    new Request(`http://localhost:3000/api/tts?q=${huge}`),
  );
  assert.equal(hugeRes.status, 400);
});
