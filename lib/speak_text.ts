// Helpers for Vietnamese spoken lottery text normalization and MP3 TTS chunking.

const BRAND_PRONUNCIATION: readonly [RegExp, string][] = [
  [/\bMax\s*3D\+/gi, 'Mắc ba đê cộng'],
  [/\bMax\s*3D\s*Pro\b/gi, 'Mắc ba đê Pờ rô'],
  [/\bMax\s*3D\b/gi, 'Mắc ba đê'],
  [/\bPower\b/gi, 'Pao ơ'],
  [/\bMega\b/gi, 'Mê ga'],
  [/\bLotto\b/gi, 'Lô tô'],
  [/\bBingo\s*18\b/gi, 'Bin gô 18'],
];

/** Normalizes lottery text for natural Vietnamese TTS pronunciation without altering UI display text. */
export function normalizeSpokenVi(raw: string): string {
  let out = raw.replace(/\s+/g, ' ').trim();
  if (!out) return '';
  for (const [pattern, replacement] of BRAND_PRONUNCIATION) {
    out = out.replace(pattern, replacement);
  }
  // Strip leading zeros after "kỳ" (e.g. "kỳ 01421" -> "kỳ 1421") so TTS reads natural numbers.
  out = out.replace(/\bkỳ\s+0+(\d+)/gi, 'kỳ $1');
  // Strip leading zeros on standalone 2-digit lotto balls after spaces/punctuation (e.g. "05" -> "5"),
  // while leaving single-digit sequences like "0 5 6" untouched.
  out = out.replace(/(^|[,:;]\s*)0(\d)(?=[,.;:\s]|$)/g, '$1$2');
  return out;
}

/** Splits long Vietnamese spoken text (such as 20-prize Max 3D results) into <= maxLen chunks at natural pauses. */
export function splitTtsChunks(text: string, maxLen = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > maxLen) {
    const slice = rest.slice(0, maxLen + 1);
    let cut = Math.max(
      slice.lastIndexOf('; '),
      slice.lastIndexOf('. '),
      slice.lastIndexOf(': '),
    );
    if (cut < maxLen * 0.35) {
      cut = slice.lastIndexOf(', ');
    }
    if (cut < maxLen * 0.35) {
      cut = slice.lastIndexOf(' ');
    }
    if (cut <= 0) {
      cut = maxLen;
    } else if (
      rest[cut] === ';' ||
      rest[cut] === '.' ||
      rest[cut] === ',' ||
      rest[cut] === ':'
    ) {
      cut += 1; // keep punctuation attached to preceding phrase for natural prosody
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Strips an optional leading ID3v2 tag from an MP3 buffer when concatenating multi-chunk MPEG streams. */
export function stripLeadingId3(buf: Uint8Array): Uint8Array {
  if (
    buf.length >= 10 &&
    buf[0] === 0x49 && // 'I'
    buf[1] === 0x44 && // 'D'
    buf[2] === 0x33 // '3'
  ) {
    const size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    const offset = 10 + size;
    if (offset < buf.length) return buf.subarray(offset);
  }
  return buf;
}
