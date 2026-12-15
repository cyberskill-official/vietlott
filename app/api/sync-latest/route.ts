import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import type { DataGame } from '@/lib/app';
import {
  bingoSlotById,
  pad,
  setBingoRefs,
  vnDate,
  vnParts,
  weekday,
} from '@/lib/schedule';
import {
  canonNumbers,
  filterCorruptDrawIds,
  mayWriteSyncLatestDraw,
  mergeSafeLiveObs,
  type SyncObs,
  slotKeyStr,
} from '@/lib/sync_guard';

const COOLDOWN_MS = 20_000;
let lastSyncAt = 0;

const WEB_UA =
  'Mozilla/5.0 (compatible; vietlott-fortune/1.0; personal results checker)';

const MINHNGOC_SLUG: Record<DataGame, string> = {
  power655: 'power-655',
  mega645: 'mega-645',
  lotto535: 'lotto-535',
  max3d: 'max3d',
  max3dpro: 'max3d-pro',
  bingo18: 'bingo18',
};

const XSKT_SLUG: Record<Exclude<DataGame, 'bingo18'>, string> = {
  power655: 'xspower',
  mega645: 'xsmega645',
  lotto535: 'xslotto-5-35',
  max3d: 'xsmax3d',
  max3dpro: 'xsmax3dpro',
};

// Sunday=0 .. Saturday=6 (matching lib/schedule.ts weekday())
const JS_WEEKDAYS: Record<Exclude<DataGame, 'bingo18'>, number[]> = {
  power655: [2, 4, 6],
  mega645: [0, 3, 5],
  max3d: [1, 3, 5],
  max3dpro: [2, 4, 6],
  lotto535: [0, 1, 2, 3, 4, 5, 6],
};

type Obs = SyncObs;

function normaliseNumbers(
  game: DataGame,
  balls: (number | string)[],
): (number | string)[] | null {
  if (game === 'max3d' || game === 'max3dpro') {
    return balls.length === 20 &&
      balls.every((x) => typeof x === 'string' && /^\d{3}$/.test(x))
      ? balls
      : null;
  }
  const nums = balls.map(Number);
  if (nums.some((x) => !Number.isInteger(x))) return null;
  if (game === 'power655') {
    const main = nums.slice(0, 6);
    return nums.length === 7 &&
      new Set(main).size === 6 &&
      nums.every((x) => x >= 1 && x <= 55) &&
      !main.includes(nums[6])
      ? [...main].sort((a, b) => a - b).concat(nums[6])
      : null;
  }
  if (game === 'mega645') {
    return nums.length === 6 &&
      new Set(nums).size === 6 &&
      nums.every((x) => x >= 1 && x <= 45)
      ? [...nums].sort((a, b) => a - b)
      : null;
  }
  if (game === 'lotto535') {
    const main = nums.slice(0, 5);
    return nums.length === 6 &&
      new Set(main).size === 5 &&
      main.every((x) => x >= 1 && x <= 35) &&
      nums[5] >= 1 &&
      nums[5] <= 12
      ? [...main].sort((a, b) => a - b).concat(nums[5])
      : null;
  }
  if (game === 'bingo18') {
    return nums.length === 3 && nums.every((x) => x >= 1 && x <= 6)
      ? nums
      : null;
  }
  return null;
}

function drawTimeOf(game: DataGame, drawId: number): string {
  if (game === 'lotto535') return drawId % 2 === 1 ? '13:00' : '21:00';
  if (game === 'bingo18') {
    const sl = bingoSlotById(drawId);
    const p = vnParts(sl.drawAt);
    return `${pad(p.h)}:${pad(p.mi)}`;
  }
  return '18:00';
}

function parseMinhNgoc(game: DataGame, html: string): Map<number, Obs> {
  const entries: [number, Obs][] = [];
  for (const block of html.split('<article class="vk ').slice(1)) {
    const h = block.match(
      /Mở thưởng (?:(\d+) giờ, )?[^<]*?ngày (\d{2})\/(\d{2})\/(\d{4})<\/p>[\s\S]*?#0*(\d+)<\/b>/,
    );
    if (!h) continue;
    const drawId = Number(h[5]);
    const date = `${h[4]}-${h[3]}-${h[2]}`;
    if (game !== 'bingo18' && !JS_WEEKDAYS[game].includes(weekday(date)))
      continue;
    if (game === 'max3d' || game === 'max3dpro') {
      const tb = block.match(
        /<table class="vk-bo">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/,
      );
      const nums = tb
        ? [...tb[1].matchAll(/<span>(\d{3})<\/span>/g)].map((m) => m[1])
        : [];
      const norm = normaliseNumbers(game, nums);
      if (norm) entries.push([drawId, { date, numbers: norm }]);
      continue;
    }
    const ul = block.match(/<ul class="vk-bong">([\s\S]*?)<\/ul>/);
    const balls = ul
      ? [...ul[1].matchAll(/<li[^>]*>(\d+)<\/li>/g)].map((m) => Number(m[1]))
      : [];
    const norm = normaliseNumbers(game, balls);
    if (!norm) continue;
    if (game === 'lotto535') {
      if (!h[1] || drawTimeOf(game, drawId) !== `${pad(Number(h[1]))}:00`)
        continue;
    }
    if (game === 'bingo18') {
      const sm = block.match(/Tổng 3 số:\s*(\d+)/);
      const total = (norm as number[]).reduce((a, b) => a + b, 0);
      if (!sm || total !== Number(sm[1])) continue;
    }
    entries.push([drawId, { date, numbers: norm }]);
  }
  return filterCorruptDrawIds(game, entries);
}

function parseMinhChinhBingo(html: string): Map<number, Obs> {
  const entries: [number, Obs][] = [];
  for (const block of html.split('class="keno_header"').slice(1)) {
    const m = block.match(
      /class="kq_ky"[^>]*>#0*(\d+)<\/a>[\s\S]*?<span class="kq_ngay">(\d{2})\/(\d{2})\/(\d{4})<\/span>[\s\S]*?id="ball_1">(\d+)<\/span><span class="keno_ball" id="ball_2">(\d+)<\/span><span class="keno_ball" id="ball_3">(\d+)<\/span>[\s\S]*?TỔNG\s*(\d+)/,
    );
    if (!m) continue;
    const norm = normaliseNumbers('bingo18', [
      Number(m[5]),
      Number(m[6]),
      Number(m[7]),
    ]);
    if (!norm) continue;
    const total = (norm as number[]).reduce((a, b) => a + b, 0);
    if (total !== Number(m[8])) continue;
    entries.push([
      Number(m[1]),
      {
        date: `${m[4]}-${m[3]}-${m[2]}`,
        numbers: norm,
      },
    ]);
  }
  return filterCorruptDrawIds('bingo18', entries);
}

function parseXskt(
  game: Exclude<DataGame, 'bingo18'>,
  html: string,
): Map<number, Obs> {
  const entries: [number, Obs][] = [];
  for (const block of html.split('class="kmt"').slice(1)) {
    const m = block.match(
      /^[^#]*?\/ngay-(\d{1,2})-(\d{1,2})-(\d{4})"[^#]*#0*(\d+)/,
    );
    if (!m) continue;
    const date = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    const drawId = Number(m[4]);
    if (!JS_WEEKDAYS[game].includes(weekday(date))) continue;
    if (game === 'max3d' || game === 'max3dpro') {
      const pairs = [
        ...block.matchAll(/<b(?: class="red")?>(\d{3}) (\d{3})<\/b>/g),
      ].map((x) => [x[1], x[2]]);
      let filtered = pairs;
      if (game === 'max3dpro') {
        if (
          pairs.length !== 11 ||
          pairs[1][0] !== pairs[0][1] ||
          pairs[1][1] !== pairs[0][0]
        )
          continue;
        filtered = [pairs[0], ...pairs.slice(2)];
      }
      const nums = filtered.flat();
      const norm = normaliseNumbers(game, nums);
      if (norm) entries.push([drawId, { date, numbers: norm }]);
      continue;
    }
    const r = block.match(/<em>([\d ]+?)(?: ?<span>(\d+)<\/span>)?<\/em>/);
    if (!r) continue;
    const main = r[1].trim().split(/\s+/).map(Number);
    let raw: number[] = [];
    if (game === 'lotto535') {
      if (!r[2]) continue;
      const hm = block.slice(0, 300).match(/\((\d+)h\)/);
      if (!hm || drawTimeOf(game, drawId) !== `${hm[1]}:00`) continue;
      raw = [...main, Number(r[2])];
    } else if (game === 'power655') {
      const jp2 = block.match(/Số JP2<\/td><td class="megaresult">(\d+)</);
      if (!jp2) continue;
      raw = [...main, Number(jp2[1])];
    } else {
      raw = main;
    }
    const norm = normaliseNumbers(game, raw);
    if (norm) entries.push([drawId, { date, numbers: norm }]);
  }
  return filterCorruptDrawIds(game, entries);
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': WEB_UA },
      signal: AbortSignal.timeout(6_000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function computeConsensus(
  game: DataGame,
  observations: Record<string, Obs>,
): {
  status: 'official' | 'verified' | 'single' | 'conflict';
  best: Obs;
  note: string | null;
} {
  const canonObs: Record<string, Obs> = {};
  const votes = new Map<string, string[]>();
  for (const [src, o] of Object.entries(observations)) {
    const c = { date: o.date, numbers: canonNumbers(game, o.numbers) };
    canonObs[src] = c;
    const k = `${JSON.stringify(c.numbers)}|${c.date}`;
    votes.set(k, [...(votes.get(k) ?? []), src]);
  }
  let bestKey = '';
  let bestCount = -1;
  for (const [k, srcs] of votes.entries()) {
    if (srcs.length > bestCount) {
      bestKey = k;
      bestCount = srcs.length;
    }
  }
  const bestSrc = votes.get(bestKey)?.[0];
  if (!bestSrc) throw new Error('No observations available to pick result');
  const best = canonObs[bestSrc];
  const official = Object.keys(canonObs).find((s) => s.startsWith('official:'));
  if (official) {
    return { status: 'official', best: canonObs[official], note: null };
  }
  if (votes.size > 1) {
    return {
      status: 'conflict',
      best,
      note: 'Nguồn mâu thuẫn đang chờ đối chiếu lại.',
    };
  }
  return {
    status: bestCount >= 2 ? 'verified' : 'single',
    best,
    note: null,
  };
}

function noStoreSyncJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isSameOriginPost(req: Request): boolean {
  const sfs = req.headers.get('sec-fetch-site');
  if (sfs === 'cross-site') return false;
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(req.url).origin) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function POST(req: Request) {
  if (!isSameOriginPost(req)) {
    return noStoreSyncJson({ ok: false, error: 'forbidden' }, 403);
  }

  const url =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey =
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!url || !serviceKey) {
    return noStoreSyncJson({
      ok: true,
      synced: false,
      mode: 'client-only',
    });
  }

  const now = Date.now();
  if (now - lastSyncAt < COOLDOWN_MS) {
    return noStoreSyncJson({
      ok: true,
      synced: false,
      throttled: true,
    });
  }
  lastSyncAt = now;

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load latest verified bingo_ref before bingoSlotById computes Bingo18 draw times
  const { data: syncRefRow } = await admin
    .from('vietlott_sync_runs')
    .select('summary')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  const bref = (
    syncRefRow?.summary as {
      bingo_ref?: { date?: string; first_id?: number };
    } | null
  )?.bingo_ref;
  if (bref?.date && typeof bref.first_id === 'number') {
    setBingoRefs([{ date: bref.date, firstId: bref.first_id }]);
  }

  const today = vnDate(now);
  const parts = vnParts(now);
  const [yyyy, mm, dd] = today.split('-');
  const ddmmyyyy = `${dd}-${mm}-${yyyy}`;
  const hm = parts.h * 60 + parts.mi;

  const dueGames: DataGame[] = [];
  if (hm >= 6 * 60 + 5 && hm <= 22 * 60 + 15) {
    dueGames.push('bingo18');
  }
  if (hm >= 13 * 60) {
    dueGames.push('lotto535');
  }
  if (hm >= 18 * 60) {
    const wd = weekday(today);
    for (const g of ['power655', 'mega645', 'max3d', 'max3dpro'] as const) {
      if (JS_WEEKDAYS[g].includes(wd)) dueGames.push(g);
    }
  }

  let updated = 0;

  for (const game of dueGames) {
    const liveByDraw = new Map<number, Record<string, Obs>>();
    const addMap = (src: string, m: Map<number, Obs>) => {
      for (const [id, obs] of m.entries()) {
        if (obs.date !== today) continue;
        const cur = liveByDraw.get(id) ?? {};
        cur[src] = obs;
        liveByDraw.set(id, cur);
      }
    };

    if (game === 'bingo18') {
      const [mnHtml, mcHtml] = await Promise.all([
        fetchPage(`https://xosominhngoc.net.vn/kqxs-bingo18-ngay-${ddmmyyyy}`),
        fetchPage(`https://www.minhchinh.com/kqxs-bingo18-ngay-${ddmmyyyy}`),
      ]);
      if (mnHtml) addMap('html:minhngoc', parseMinhNgoc('bingo18', mnHtml));
      if (mcHtml) addMap('html:minhchinh', parseMinhChinhBingo(mcHtml));
    } else {
      const [mnHtml, xsHtml] = await Promise.all([
        fetchPage(
          `https://xosominhngoc.net.vn/kqxs-${MINHNGOC_SLUG[game]}-ngay-${ddmmyyyy}`,
        ),
        fetchPage(
          `https://xskt.com.vn/${XSKT_SLUG[game]}/ngay-${Number(dd)}-${Number(mm)}-${yyyy}`,
        ),
      ]);
      if (mnHtml) addMap('html:minhngoc', parseMinhNgoc(game, mnHtml));
      if (xsHtml) addMap('html:xskt', parseXskt(game, xsHtml));
    }

    if (!liveByDraw.size) continue;
    const ids = [...liveByDraw.keys()];

    const [{ data: prevSources }, { data: verifiedDraws }] = await Promise.all([
      admin
        .from('vietlott_draw_sources')
        .select('draw_id,source,numbers,draw_date')
        .eq('game', game)
        .in('draw_id', ids),
      game === 'bingo18'
        ? Promise.resolve({
            data: [] as { draw_id: number; draw_date: string }[],
          })
        : admin
            .from('vietlott_draws')
            .select('draw_id,draw_date')
            .eq('game', game)
            .eq('draw_date', today)
            .in('status', ['verified', 'official']),
    ]);

    const storedByDraw = new Map<number, Record<string, Obs>>();
    for (const row of prevSources ?? []) {
      const cur = storedByDraw.get(row.draw_id) ?? {};
      cur[row.source] = {
        date: String(row.draw_date),
        numbers: row.numbers as (number | string)[],
      };
      storedByDraw.set(row.draw_id, cur);
    }

    const slotClaims = new Map<string, Set<number>>();
    for (const row of verifiedDraws ?? []) {
      const slot = slotKeyStr(game, row.draw_id, String(row.draw_date));
      if (!slot) continue;
      const set = slotClaims.get(slot) ?? new Set<number>();
      set.add(row.draw_id);
      slotClaims.set(slot, set);
    }
    const verifiedSlotToDrawId = new Map<string, number>();
    for (const [slot, dids] of slotClaims.entries()) {
      if (dids.size === 1) {
        const [onlyId] = dids;
        verifiedSlotToDrawId.set(slot, onlyId);
      }
    }

    const sourceRows = [];
    const drawRows = [];
    for (const [drawId, liveObs] of liveByDraw.entries()) {
      const { merged, acceptedLive } = mergeSafeLiveObs(
        game,
        drawId,
        storedByDraw.get(drawId) ?? {},
        liveObs,
        verifiedSlotToDrawId,
      );
      if (Object.keys(acceptedLive).length === 0) continue;
      for (const [src, o] of Object.entries(acceptedLive)) {
        if (src.startsWith('html:')) {
          sourceRows.push({
            game,
            draw_id: drawId,
            source: src,
            numbers: o.numbers,
            draw_date: o.date,
            fetched_at: new Date().toISOString(),
          });
        }
      }
      const { status, best, note } = computeConsensus(game, merged);
      const drawTime = drawTimeOf(game, drawId);
      drawRows.push({
        game,
        draw_id: drawId,
        draw_date: best.date,
        draw_time: drawTime,
        draw_at: `${best.date}T${drawTime}:00+07:00`,
        numbers: best.numbers,
        status,
        note,
        updated_at: new Date().toISOString(),
      });
    }

    if (sourceRows.length > 0) {
      const { error: srcErr } = await admin
        .from('vietlott_draw_sources')
        .upsert(sourceRows, { onConflict: 'game,draw_id,source' });
      if (srcErr) {
        console.error(
          'sync-latest: draw_sources upsert failed',
          game,
          srcErr.message,
        );
        continue;
      }
    }
    // This route runs right at draw time, when pages are still being typed in or served from a stale cache, so one bad
    // read must not override the crawler: never write 'conflict' and never clear a stored 'conflict' via unconfirmed scrapers.
    const { data: existing, error: readErr } = await admin
      .from('vietlott_draws')
      .select('draw_id,status')
      .eq('game', game)
      .in('draw_id', ids);
    if (readErr) {
      // without the current statuses every row would look new and could overwrite a verified one: skip this game
      console.error('sync-latest: status read failed', game, readErr.message);
      continue;
    }
    const prev = new Map(
      (existing ?? []).map((r) => [r.draw_id as number, String(r.status)]),
    );
    const writable = drawRows.filter((r) =>
      mayWriteSyncLatestDraw(prev.get(r.draw_id), r.status),
    );
    if (writable.length > 0) {
      const { error } = await admin
        .from('vietlott_draws')
        .upsert(writable, { onConflict: 'game,draw_id' });
      if (error)
        console.error('sync-latest: draw upsert failed', game, error.message);
      else updated += writable.length;
    }
  }

  return noStoreSyncJson({
    ok: true,
    synced: true,
    updated,
  });
}
