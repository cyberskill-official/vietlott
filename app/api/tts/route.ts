import {
  normalizeSpokenVi,
  splitTtsChunks,
  stripLeadingId3,
} from '../../../lib/speak_text.ts';

const MAX_QUERY_LEN = 800;
const MAX_NORMALIZED_LEN = 900;
const MAX_CHUNKS = 6;
const TTS_UPSTREAM = 'https://translate.google.com/translate_tts';

async function fetchChunkMp3(chunk: string): Promise<Uint8Array> {
  const url = new URL(TTS_UPSTREAM);
  url.searchParams.set('ie', 'UTF-8');
  url.searchParams.set('tl', 'vi');
  url.searchParams.set('client', 'tw-ob');
  url.searchParams.set('q', chunk);

  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`upstream_status_${res.status}`);
  }
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.startsWith('audio/')) {
    throw new Error(`upstream_invalid_content_type:${contentType}`);
  }
  const ab = await res.arrayBuffer();
  if (ab.byteLength < 64) {
    throw new Error('upstream_empty_audio');
  }
  return new Uint8Array(ab);
}

export async function GET(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json(
      { error: 'forbidden' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get('q') ?? '').trim();
  if (!raw || raw.length > MAX_QUERY_LEN) {
    return Response.json(
      { error: 'invalid_query' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const normalized = normalizeSpokenVi(raw);
  if (!normalized || normalized.length > MAX_NORMALIZED_LEN) {
    return Response.json(
      { error: 'invalid_query' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const chunks = splitTtsChunks(normalized, 180);
  if (chunks.length === 0 || chunks.length > MAX_CHUNKS) {
    return Response.json(
      { error: 'invalid_query' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const buffers = await Promise.all(chunks.map((c) => fetchChunkMp3(c)));
    const cleaned = buffers.map((b, idx) =>
      idx === 0 ? b : stripLeadingId3(b),
    );
    const totalLen = cleaned.reduce((sum, b) => sum + b.byteLength, 0);
    if (totalLen === 0) {
      return Response.json(
        { error: 'tts_unavailable' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const b of cleaned) {
      merged.set(b, offset);
      offset += b.byteLength;
    }

    return new Response(merged, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(merged.byteLength),
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable',
      },
    });
  } catch {
    return Response.json(
      { error: 'tts_unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
