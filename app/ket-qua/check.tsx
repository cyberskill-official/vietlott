'use client';
// "Dò vé": any ticket (paper, bought for someone, not in the plan) against one of the last 30 draws of its game.
// For everyone, guests too; nothing is saved. Prize rules: lib/prizes.ts (same as the crawler's settlement).
// "Dò với mọi kỳ" (bộ số ruột): the same numbers on every draw ever stored (Bingo18: the newest 5.000), against 20
// random picks on the same draws (historyCheck in lib/backtest.ts).
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  adaptPickTextForGame,
  buildQuickCheckBuyItems,
  buyMany,
  CHECK_DRAFT_STORAGE_KEY,
  type Ctx,
  describeBaoMode,
  diagnosePickError,
  type FavoritePick,
  fetchHistoricalDraws,
  fmtId,
  fmtMoney,
  fmtVN,
  formatGridSelection,
  isMatrixGame,
  isSystemBetGame,
  lastPaidByMomo,
  loadCtx,
  momoFee,
  PICK_HINT,
  paidPrize,
  paidSystemPrize,
  parseGridSelection,
  parsePick,
  parsePicks,
  parseSmsDrawId,
  parseSmsDrawRange,
  parseSmsGame,
  parseSmsStake,
  parseSystemPick,
  pickText,
  pickToInputText,
  resolveDrawResult,
  resolveTargetDraw,
  supabase,
  systemBetMeta,
  systemPickToPick,
  type User,
  uiGameOptionLabel,
} from '@/lib/app';
import { historyCheck } from '@/lib/backtest';
import {
  canvasToOcrFile,
  type OcrRotation,
  type OcrScanResult,
  scanTicketCanvas,
  scanTicketImage,
} from '@/lib/ocr';
import { enqueueOutbox } from '@/lib/outbox';
import { describeCrowdRisk, type GameCode, type Pick } from '@/lib/picks';
import {
  afterTax,
  type Prize,
  type SystemPick,
  type SystemSettlement,
} from '@/lib/prizes';
import {
  addDays,
  dataGameOf,
  GAME_START_DATES,
  GAMES,
  UI_GAMES,
  vnDate,
} from '@/lib/schedule';
import { Balls, hitsOf, NumberGrid, ResultBalls, SystemBalls } from '../balls';
import { Fireworks } from '../fireworks-ui';
import { openAuth, useCtx } from '../hooks';
import { Icon } from '../icons';

const OcrCropDialog = dynamic(
  () => import('../ocr-crop').then((m) => m.OcrCropDialog),
  { ssr: false },
);

const LiveCameraGuide = dynamic(
  () => import('../live-camera-guide').then((m) => m.LiveCameraGuide),
  { ssr: false },
);

type Draw = {
  draw_id: number;
  draw_date?: string;
  draw_at: string;
  numbers: (number | string)[];
  prizes?: { tier: string; winners?: number; value?: number }[] | null;
};

type MultiDrawPickOutcome = {
  d: Draw;
  picks: { pick: Pick; prize: Prize }[];
};

type MultiDrawSysOutcome = {
  d: Draw;
  settlement: SystemSettlement;
};

export const RECENT_CHECKS_STORAGE_KEY = 'vf_recent_checks_v1';
export const RECENT_CHECKS_MAX_ITEMS = 5;

export interface RecentCheckItem {
  id: string; // `${game}_${drawId}_${text}`
  game: GameCode;
  drawId: number;
  text: string;
  drawDate?: string;
  checkedAt: number;
  won: boolean;
  summary: string;
}

export function validateRecentCheckSchema(
  raw: unknown,
): raw is RecentCheckItem {
  if (typeof raw !== 'object' || raw === null) return false;
  const item = raw as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.game === 'string' &&
    typeof item.drawId === 'number' &&
    typeof item.text === 'string' &&
    typeof item.checkedAt === 'number' &&
    typeof item.won === 'boolean' &&
    typeof item.summary === 'string' &&
    (item.drawDate === undefined || typeof item.drawDate === 'string')
  );
}

export function readRecentChecks(storage?: Storage): RecentCheckItem[] {
  try {
    const s =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!s) return [];
    const raw = s.getItem(RECENT_CHECKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(validateRecentCheckSchema);
  } catch {
    return [];
  }
}

export function writeRecentCheck(
  item: RecentCheckItem,
  storage?: Storage,
): RecentCheckItem[] {
  try {
    const s =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!s) return [];
    const current = readRecentChecks(s);
    const deduplicated = current.filter((x) => x.id !== item.id);
    const updated = [item, ...deduplicated].slice(0, RECENT_CHECKS_MAX_ITEMS);
    s.setItem(RECENT_CHECKS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function deleteRecentCheck(
  id: string,
  storage?: Storage,
): RecentCheckItem[] {
  try {
    const s =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!s) return [];
    const current = readRecentChecks(s);
    const updated = current.filter((x) => x.id !== id);
    s.setItem(RECENT_CHECKS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function clearRecentChecks(storage?: Storage): void {
  try {
    const s =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!s) return;
    s.removeItem(RECENT_CHECKS_STORAGE_KEY);
  } catch {}
}

export type CheckProps = {
  ctx?: Ctx | null;
  reload?: () => Promise<void> | void;
  favorites?: FavoritePick[];
  prefilledDraw?: { game: GameCode; drawId: number; nonce: number } | null;
};

const noopReload = () => {};

// Controlled when the parent owns useCtx() and passes `ctx` (null while loading):
// no second ctx fetch, auth listener or polling timer. Standalone otherwise.
export function Check(props: CheckProps) {
  if (props.ctx !== undefined)
    return (
      <CheckInner
        ctx={props.ctx}
        reload={props.reload ?? noopReload}
        favorites={props.favorites}
        prefilledDraw={props.prefilledDraw}
      />
    );
  return (
    <CheckWithOwnCtx
      favorites={props.favorites}
      prefilledDraw={props.prefilledDraw}
    />
  );
}

function CheckWithOwnCtx({
  favorites,
  prefilledDraw,
}: {
  favorites?: FavoritePick[];
  prefilledDraw?: { game: GameCode; drawId: number; nonce: number } | null;
}) {
  const fetchCheckCtx = useCallback(() => loadCtx(), []);
  const { ctx, reload } = useCtx(fetchCheckCtx);
  return (
    <CheckInner
      ctx={ctx}
      reload={reload}
      favorites={favorites}
      prefilledDraw={prefilledDraw}
    />
  );
}

function CheckInner({
  ctx,
  reload,
  favorites = [],
  prefilledDraw,
}: {
  ctx: Ctx | null;
  reload: () => Promise<void> | void;
  favorites?: FavoritePick[];
  prefilledDraw?: { game: GameCode; drawId: number; nonce: number } | null;
}) {
  const [game, setGame] = useState<GameCode>('power655');
  const [draws, setDraws] = useState<Draw[]>([]);
  const [id, setId] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [drawCount, setDrawCount] = useState(1);
  const [isSharedSession, setIsSharedSession] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [res, setRes] = useState<{
    picks: { pick: Pick; prize: Prize }[];
    d: Draw;
    span: number;
    perDraw: MultiDrawPickOutcome[];
    pendingIds: number[];
  } | null>(null);
  const [sysRes, setSysRes] = useState<{
    pick: SystemPick;
    settlement: SystemSettlement;
    d: Draw;
    span: number;
    perDraw: MultiDrawSysOutcome[];
    pendingIds: number[];
  } | null>(null);
  const [hist, setHist] = useState<
    (ReturnType<typeof historyCheck> & { first: string; last: string }) | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [baoMode, setBaoMode] = useState<'single' | number | 'db'>('single');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');
  const [lastOcrFile, setLastOcrFile] = useState<File | null>(null);
  const [ocrRotation, setOcrRotation] = useState<OcrRotation>(0);
  const [cropOpen, setCropOpen] = useState(false);
  const [liveCamOpen, setLiveCamOpen] = useState(false);
  const [fwKey, setFwKey] = useState(0);
  const [shareMsg, setShareMsg] = useState('');

  const [dateFilter, setDateFilter] = useState('');
  const [drawIdInput, setDrawIdInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [customDrawId, setCustomDrawId] = useState<number | null>(null);
  const [fetchingDraw, setFetchingDraw] = useState(false);
  const [recentChecks, setRecentChecks] = useState<RecentCheckItem[]>([]);
  const [rangeHint, setRangeHint] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const drawIdInputRef = useRef<HTMLInputElement>(null);
  const draftsRef = useRef<Partial<Record<GameCode, string>>>({});

  useEffect(() => {
    setRecentChecks(readRecentChecks());
  }, []);

  const handleDeleteRecent = (targetId: string) => {
    const updated = deleteRecentCheck(targetId);
    setRecentChecks(updated);
  };

  const handleClearRecent = () => {
    clearRecentChecks();
    setRecentChecks([]);
  };

  const handleRestoreRecent = async (item: RecentCheckItem) => {
    if (item.game !== game) setGame(item.game);
    setId(item.drawId);
    updateText(item.text);
    await runCheck(item.text, item.game, undefined, item.drawId);
  };

  const today = vnDate(Date.now());
  const claimExpiredCutoff = addDays(today, -60);
  const minDate = GAME_START_DATES[dataGameOf(game)] ?? '2016-01-01';

  async function fetchDraw(targetGame: GameCode, targetId: number) {
    const { data, error } = await supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes,status')
      .eq('game', dataGameOf(targetGame))
      .eq('draw_id', targetId)
      .maybeSingle();
    if (error) return { ok: false as const, err: error.message };
    return resolveDrawResult(GAMES[targetGame].name, targetId, data);
  }

  // After every check the result (or the error) is brought into view and focused:
  // on a phone it renders below the buttons, under the fold.
  const outRef = useRef<HTMLDivElement>(null);
  const [outTick, setOutTick] = useState(0);
  useEffect(() => {
    const el = outRef.current?.querySelector<HTMLElement>(
      ':scope > .notice.is-error, :scope > .check__res',
    );
    if (!outTick || !el) return;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  }, [outTick]);

  async function checkAll() {
    if (busy) return;
    await runCheckAll();
    setOutTick((t) => t + 1);
  }

  async function runCheckAll() {
    const gTarget = parseSmsGame(text) ?? game;
    if (gTarget !== game) setGame(gTarget);
    const picks = parsePicks(gTarget, text),
      pick = picks?.[0] ?? null;
    if (!pick) {
      const sys = parseSystemPick(gTarget, text);
      if (sys?.ok) {
        return setErr(
          'Vé Bao hãy bấm “Dò”. “Dò với mọi kỳ” chỉ dùng cho vé đơn 10.000 đ.',
        );
      }
      return setErr(diagnosePickError(gTarget, text));
    }
    setErr('');
    setRes(null);
    setSysRes(null);
    setHist(null);
    setShareMsg('');
    setBusy(true);
    try {
      const g = dataGameOf(gTarget);
      const all = await fetchHistoricalDraws(g, supabase);
      setHist({
        ...historyCheck(gTarget, pick, all),
        first: all[all.length - 1]?.draw_date ?? '',
        last: all[0]?.draw_date ?? '',
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadRecentDraws(targetGame: GameCode = game) {
    setDateFilter('');
    setDrawIdInput('');
    setCustomDrawId(null);
    setErr('');
    setRes(null);
    setSysRes(null);
    setShareMsg('');
    setSaveSuccessMsg('');
    const recentLimit = targetGame === 'bingo18' ? 180 : 30;
    const { data, error } = await supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes')
      .eq('game', dataGameOf(targetGame))
      .neq('status', 'conflict')
      .order('draw_id', { ascending: false })
      .limit(recentLimit);
    if (error) {
      setErr(error.message);
      return;
    }
    const rows = data ?? [];
    setDraws(rows);
    const smsDid = parseSmsDrawId(text);
    setId(
      (smsDid != null && rows.some((x) => x.draw_id === smsDid)
        ? smsDid
        : rows[0]?.draw_id) ?? null,
    );
  }

  const textRef = useRef(text);
  textRef.current = text;
  const pendingPrefillRef = useRef<{ game: GameCode; drawId: number } | null>(
    null,
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: fetchDraw is a module-level function and game change is the primary trigger
  useEffect(() => {
    let live = true;
    setDateFilter('');
    setDrawIdInput('');
    setCustomDrawId(null);
    setRes(null);
    setSysRes(null);
    setBaoMode('single');
    setErr('');
    setHist(null);
    setShareMsg('');
    setSaveSuccessMsg('');
    const recentLimit = game === 'bingo18' ? 180 : 30;
    supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes')
      .eq('game', dataGameOf(game))
      .neq('status', 'conflict')
      .order('draw_id', { ascending: false })
      .limit(recentLimit)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) {
          setErr(error.message);
          return;
        }
        const rows = data ?? [];
        setDraws(rows);
        const pending = pendingPrefillRef.current;
        pendingPrefillRef.current = null;
        if (pending && pending.game === game) {
          if (rows.some((x) => x.draw_id === pending.drawId)) {
            setCustomDrawId(null);
            setId(pending.drawId);
          } else {
            fetchDraw(game, pending.drawId).then((queryRes) => {
              if (!live) return;
              if (queryRes.ok) {
                const d = queryRes.draw;
                setCustomDrawId(d.draw_id);
                setDraws((prev) =>
                  prev.some((x) => x.draw_id === d.draw_id)
                    ? prev
                    : [d, ...prev],
                );
                setId(d.draw_id);
              } else {
                setErr(queryRes.err);
              }
            });
          }
        } else {
          const smsDid = parseSmsDrawId(textRef.current);
          setId(
            (smsDid != null && rows.some((x) => x.draw_id === smsDid)
              ? smsDid
              : rows[0]?.draw_id) ?? null,
          );
        }
      });
    return () => {
      live = false;
    };
  }, [game]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: prefilledDraw.nonce intentionally triggers check prefill synchronization
  useEffect(() => {
    if (!prefilledDraw) return;
    const { game: targetGame, drawId: targetId } = prefilledDraw;

    setRes(null);
    setSysRes(null);
    setErr('');
    setShareMsg('');
    setSaveSuccessMsg('');

    requestAnimationFrame(() => {
      const input = document.getElementById(
        'check-nums-input',
      ) as HTMLInputElement | null;
      input?.focus({ preventScroll: true });
    });

    if (targetGame !== game) {
      pendingPrefillRef.current = { game: targetGame, drawId: targetId };
      setGame(targetGame);
      return;
    }

    if (draws.some((x) => x.draw_id === targetId)) {
      setCustomDrawId(null);
      setId(targetId);
    } else {
      let active = true;
      fetchDraw(targetGame, targetId).then((queryRes) => {
        if (!active) return;
        if (queryRes.ok) {
          const d = queryRes.draw;
          setCustomDrawId(d.draw_id);
          setDraws((prev) =>
            prev.some((x) => x.draw_id === d.draw_id) ? prev : [d, ...prev],
          );
          setId(d.draw_id);
        } else {
          setErr(queryRes.err);
        }
      });
      return () => {
        active = false;
      };
    }
  }, [prefilledDraw?.nonce]);

  async function handleDateChange(val: string) {
    setDateFilter(val);
    setCustomDrawId(null);
    setRes(null);
    setSysRes(null);
    setErr('');
    setShareMsg('');
    setSaveSuccessMsg('');
    if (!val) {
      loadRecentDraws(game);
      return;
    }
    if (val < minDate) {
      const startD = minDate.split('-').reverse().join('/');
      setErr(`${GAMES[game].name} chỉ có dữ liệu từ ngày ${startD}.`);
      return;
    }
    if (val > today) {
      setErr('Ngày chọn không được ở tương lai.');
      return;
    }
    setErr('');
    setLookupBusy(true);
    try {
      const { data, error } = await supabase
        .from('vietlott_draws')
        .select('draw_id,draw_date,draw_at,numbers,prizes')
        .eq('game', dataGameOf(game))
        .eq('draw_date', val)
        .neq('status', 'conflict')
        .order('draw_id', { ascending: false })
        .limit(160);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      setDraws(rows);
      if (!rows.length) {
        setId(null);
        const d = val.split('-').reverse().join('/');
        setErr(`Không tìm thấy kỳ quay ${GAMES[game].name} nào vào ngày ${d}.`);
      } else {
        const smsDid = parseSmsDrawId(text);
        setId(
          (smsDid != null && rows.some((x) => x.draw_id === smsDid)
            ? smsDid
            : rows[0]?.draw_id) ?? null,
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLookupBusy(false);
    }
  }

  async function lookupDrawId() {
    const raw = drawIdInput.trim();
    if (!raw) return;
    const targetId = parseInt(raw, 10);
    if (Number.isNaN(targetId) || targetId <= 0) {
      setErr('Mã kỳ quay không hợp lệ.');
      return;
    }
    setLookupBusy(true);
    try {
      const queryRes = await fetchDraw(game, targetId);
      if (!queryRes.ok) {
        setErr(queryRes.err);
        return;
      }
      const d = queryRes.draw;
      setErr('');
      setRes(null);
      setShareMsg('');
      setSaveSuccessMsg('');
      setCustomDrawId(d.draw_id);
      setId(d.draw_id);
      setDraws((prev) =>
        prev.some((x) => x.draw_id === d.draw_id) ? prev : [d, ...prev],
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLookupBusy(false);
    }
  }

  function updateText(next: string) {
    setText(next);
    setRangeHint('');
    setRes(null);
    setSysRes(null);
    setHist(null);
    setShareMsg('');
    setSaveSuccessMsg('');
    const range = parseSmsDrawRange(next);
    if (range && range.count > 1) {
      setDrawCount(range.count);
    }
    const gSms = parseSmsGame(next);
    if (gSms && gSms !== game) {
      setDraws([]);
      setId(null);
      setSaveSuccessMsg('');
      setGame(gSms);
      return;
    }
    const smsDid = range?.startId ?? parseSmsDrawId(next);
    if (smsDid != null && draws.some((x) => x.draw_id === smsDid))
      setId(smsDid);
  }

  function switchCheckGame(nextGame: GameCode) {
    if (nextGame === game) return;
    draftsRef.current[game] = text;
    const adapted = adaptPickTextForGame(text, game, nextGame, {
      multiLine: true,
    });
    const nextText = adapted.text || draftsRef.current[nextGame] || '';
    draftsRef.current[nextGame] = nextText;
    setGame(nextGame);
    setText(nextText);
    setRangeHint(
      adapted.outOfRange.length > 0
        ? `Số ${adapted.outOfRange.map((n) => String(n).padStart(2, '0')).join(', ')} vượt quá giới hạn của ${GAMES[nextGame].name}. Hãy chỉnh lại số này.`
        : '',
    );
    setRes(null);
    setSysRes(null);
    setHist(null);
    setErr('');
    setShareMsg('');
    setSaveSuccessMsg('');
    try {
      sessionStorage.setItem('vf_last_game', nextGame);
    } catch {}
  }

  async function check(...args: Parameters<typeof runCheck>) {
    if (fetchingDraw) return;
    await runCheck(...args);
    setOutTick((t) => t + 1);
  }

  async function runCheck(
    overrideText?: string,
    overrideGame?: GameCode,
    overrideSpan?: number,
    overrideDrawId?: number | null,
  ) {
    const checkText = overrideText ?? text;
    const gTarget = overrideGame ?? parseSmsGame(checkText) ?? game;
    if (gTarget !== game) setGame(gTarget);

    const picks = parsePicks(gTarget, checkText);
    const sys = picks ? null : parseSystemPick(gTarget, checkText);
    if (!picks && !sys?.ok) {
      setRes(null);
      setSysRes(null);
      setErr(
        sys && !sys.ok ? sys.reason : diagnosePickError(gTarget, checkText),
      );
      return;
    }

    const smsRange = parseSmsDrawRange(checkText);
    const smsDid = smsRange?.startId ?? parseSmsDrawId(checkText);
    const span = Math.max(
      1,
      Math.min(
        6,
        overrideSpan ??
          (smsRange && smsRange.count > 1 ? smsRange.count : drawCount),
      ),
    );
    if (smsRange && smsRange.count > 1 && drawCount !== span) {
      setDrawCount(span);
    }
    const targetDrawId = overrideDrawId !== undefined ? overrideDrawId : id;
    const cachedForGame = gTarget === game ? draws : [];
    let resolution = resolveTargetDraw(smsDid, targetDrawId, cachedForGame);
    if (resolution.source === 'none' && targetDrawId != null) {
      resolution = { source: 'fetch', drawId: targetDrawId };
    }

    let d: Draw;
    const extraFetched: Draw[] = [];
    if (resolution.source === 'cache') {
      d = resolution.draw;
    } else if (resolution.source === 'fetch') {
      setFetchingDraw(true);
      setErr('');
      try {
        const queryRes = await fetchDraw(gTarget, resolution.drawId);
        if (!queryRes.ok) {
          setRes(null);
          setSysRes(null);
          setErr(queryRes.err);
          return;
        }
        d = queryRes.draw;
        extraFetched.push(d);
        setCustomDrawId(d.draw_id);
      } catch (e) {
        setRes(null);
        setSysRes(null);
        setErr((e as Error).message);
        return;
      } finally {
        setFetchingDraw(false);
      }
    } else {
      setRes(null);
      setSysRes(null);
      setErr(resolution.err);
      return;
    }

    const drawMap = new Map<number, Draw>(
      cachedForGame.map((row) => [row.draw_id, row]),
    );
    drawMap.set(d.draw_id, d);

    const perDrawDraws: Draw[] = [d];
    const pendingIds: number[] = [];
    if (span > 1) {
      const subsequentIds = Array.from(
        { length: span - 1 },
        (_, idx) => d.draw_id + idx + 1,
      );
      const missingIds = subsequentIds.filter((tid) => !drawMap.has(tid));
      if (missingIds.length > 0) {
        setFetchingDraw(true);
        try {
          const fetchedResults = await Promise.all(
            missingIds.map(async (tid) => ({
              tid,
              res: await fetchDraw(gTarget, tid),
            })),
          );
          for (const item of fetchedResults) {
            if (item.res.ok && item.res.draw.numbers.length > 0) {
              drawMap.set(item.tid, item.res.draw);
              extraFetched.push(item.res.draw);
            }
          }
        } catch {
          // Leave missing subsequent draws as pending
        } finally {
          setFetchingDraw(false);
        }
      }
      for (const tid of subsequentIds) {
        const found = drawMap.get(tid);
        if (found && found.numbers.length > 0) {
          perDrawDraws.push(found);
        } else {
          pendingIds.push(tid);
        }
      }
    }

    if (extraFetched.length > 0) {
      setDraws((prev) => {
        const existingIds = new Set(prev.map((x) => x.draw_id));
        const added = extraFetched.filter(
          (row) => !existingIds.has(row.draw_id),
        );
        return added.length > 0
          ? [...added, ...prev].sort((a, b) => b.draw_id - a.draw_id)
          : prev;
      });
    }

    if (id !== d.draw_id) setId(d.draw_id);
    setErr('');
    setShareMsg('');
    setFwKey((k) => k + 1);
    if (picks) {
      const stake = parseSmsStake(checkText) ?? GAMES[gTarget].stake;
      const perDraw: MultiDrawPickOutcome[] = perDrawDraws.map((drawRow) => ({
        d: drawRow,
        picks: picks.map((pick) => ({
          pick,
          prize: paidPrize(gTarget, pick, drawRow, stake),
        })),
      }));
      setSysRes(null);
      setRes({
        d,
        picks: perDraw[0].picks,
        span,
        perDraw,
        pendingIds,
      });

      const wonPicks = perDraw.flatMap((entry) =>
        entry.picks.filter((p) => p.prize.amount !== 0),
      );
      const isWon = wonPicks.length > 0;
      let summaryText = 'Không trúng';
      if (isWon) {
        const hasJackpot = wonPicks.some((p) => p.prize.amount == null);
        const knownAmount = wonPicks.reduce(
          (acc, p) => acc + (p.prize.amount ?? 0),
          0,
        );
        if (hasJackpot) {
          summaryText = 'Trúng Jackpot';
        } else if (knownAmount > 0) {
          summaryText = `Trúng ${fmtMoney(knownAmount)}`;
        } else {
          summaryText = 'Trúng thưởng';
        }
      }

      const item: RecentCheckItem = {
        id: `${gTarget}_${d.draw_id}_${checkText.trim()}`,
        game: gTarget,
        drawId: d.draw_id,
        text: checkText.trim(),
        drawDate:
          d.draw_date ??
          (d.draw_at ? vnDate(Date.parse(d.draw_at)) : undefined),
        checkedAt: Date.now(),
        won: isWon,
        summary: summaryText,
      };
      setRecentChecks(writeRecentCheck(item));
    } else if (sys?.ok) {
      const perDraw: MultiDrawSysOutcome[] = perDrawDraws.map((drawRow) => ({
        d: drawRow,
        settlement: paidSystemPrize(sys.pick, drawRow),
      }));
      setRes(null);
      setSysRes({
        pick: sys.pick,
        settlement: perDraw[0].settlement,
        d,
        span,
        perDraw,
        pendingIds,
      });

      const sysWon = perDraw.some(
        (entry) =>
          entry.settlement.wonCombinations > 0 ||
          entry.settlement.hasUnresolvedJackpot,
      );
      let summaryText = 'Không trúng';
      if (sysWon) {
        const hasJackpot = perDraw.some(
          (entry) => entry.settlement.hasUnresolvedJackpot,
        );
        const knownGross = perDraw.reduce(
          (acc, entry) => acc + entry.settlement.knownGross,
          0,
        );
        if (hasJackpot) {
          summaryText = 'Trúng Jackpot';
        } else if (knownGross > 0) {
          summaryText = `Trúng ${fmtMoney(knownGross)}`;
        } else {
          summaryText = 'Trúng thưởng';
        }
      }

      const item: RecentCheckItem = {
        id: `${gTarget}_${d.draw_id}_${checkText.trim()}`,
        game: gTarget,
        drawId: d.draw_id,
        text: checkText.trim(),
        drawDate:
          d.draw_date ??
          (d.draw_at ? vnDate(Date.parse(d.draw_at)) : undefined),
        checkedAt: Date.now(),
        won: sysWon,
        summary: summaryText,
      };
      setRecentChecks(writeRecentCheck(item));
    }
  }
  const g = dataGameOf(game),
    drawDay =
      res?.d.draw_date ??
      (res?.d.draw_at ? vnDate(Date.parse(res.d.draw_at)) : undefined),
    wonPickEntries = res
      ? res.perDraw.flatMap((entry) => {
          const dDay =
            entry.d.draw_date ??
            (entry.d.draw_at ? vnDate(Date.parse(entry.d.draw_at)) : undefined);
          return entry.picks
            .filter((p) => p.prize.amount !== 0)
            .map((p) => ({ ...p, draw: entry.d, drawDay: dDay }));
        })
      : [],
    wonPicks = wonPickEntries,
    won = wonPicks.length > 0;
  const totalRule = wonPicks.reduce((a, p) => a + (p.prize.amount ?? 0), 0);
  const got = wonPicks.reduce(
    (a, p) =>
      a +
      (p.prize.amount != null && p.prize.amount > 0
        ? afterTax(p.prize.amount, true, p.drawDay ?? drawDay)
        : 0),
    0,
  );
  const hasJackpotSplit = wonPicks.some((p) => p.prize.amount == null);
  const bestWon = wonPicks.reduce<(typeof wonPicks)[number] | null>(
    (b, p) =>
      !b || (p.prize.amount ?? Infinity) > (b.prize.amount ?? Infinity) ? p : b,
    null,
  );
  const sysDrawDay =
    sysRes?.d.draw_date ??
    (sysRes?.d.draw_at ? vnDate(Date.parse(sysRes.d.draw_at)) : undefined);
  const sysTotalWonCombs = sysRes
    ? sysRes.perDraw.reduce(
        (sum, entry) => sum + entry.settlement.wonCombinations,
        0,
      )
    : 0;
  const sysTotalKnownGross = sysRes
    ? sysRes.perDraw.reduce(
        (sum, entry) => sum + entry.settlement.knownGross,
        0,
      )
    : 0;
  const sysHasUnresolvedJackpot = Boolean(
    sysRes?.perDraw.some((entry) => entry.settlement.hasUnresolvedJackpot),
  );
  const sysWon = Boolean(
    sysRes && (sysTotalWonCombs > 0 || sysHasUnresolvedJackpot),
  );
  const sysGot = sysRes
    ? sysRes.perDraw.reduce((sum, entry) => {
        const dDay =
          entry.d.draw_date ??
          (entry.d.draw_at ? vnDate(Date.parse(entry.d.draw_at)) : undefined);
        return (
          sum + afterTax(entry.settlement.knownGross, true, dDay ?? sysDrawDay)
        );
      }, 0)
    : 0;
  const rawSysPreview =
    isSystemBetGame(game) && text.trim() && !parsePicks(game, text)
      ? parseSystemPick(game, text)
      : null;
  const sysPreview =
    showGrid &&
    baoMode === 'single' &&
    !/\bbao\b/iu.test(text) &&
    rawSysPreview?.ok &&
    rawSysPreview.pick.game !== 'lotto535' &&
    rawSysPreview.pick.bao === 5
      ? null
      : rawSysPreview;
  const checkSpecialCount =
    game === 'lotto535' && text.trim()
      ? (() => {
          const sel = parseGridSelection('lotto535', text, {
            primary: 15,
            special: 12,
          });
          return sel.specials?.length || (sel.special != null ? 1 : 0) || 1;
        })()
      : 1;
  const isFiltered = Boolean(dateFilter) || customDrawId != null;
  const gameFavorites = favorites.filter(
    (f) => f.game === game || (game === 'max3d' && f.game === 'max3dplus'),
  );

  function handleSelectCheckBaoMode(nextMode: 'single' | 'db' | number) {
    setBaoMode(nextMode);
    if (nextMode === 'single' && isMatrixGame(game)) {
      const sel = parseGridSelection(game, text);
      const maxMain = game === 'lotto535' ? 5 : 6;
      const trimmedNums = sel.nums.slice(0, maxMain);
      const spList =
        sel.specials && sel.specials.length > 0
          ? sel.specials
          : sel.special != null
            ? [sel.special]
            : [];
      const trimmedSp = game === 'lotto535' ? spList.slice(0, 1) : [];
      const formatted = formatGridSelection(game, {
        nums: trimmedNums,
        specials: trimmedSp,
      });
      if (formatted !== text.trim()) updateText(formatted);
    }
  }

  async function applyOcrScan(
    scan: OcrScanResult,
    targetFallback: GameCode,
    manualRot?: OcrRotation,
  ) {
    const effectiveRot = scan.rotation ?? manualRot ?? 0;
    setOcrRotation(effectiveRot);
    if (scan.picks.length === 0) {
      setErr(
        'Chưa nhận diện rõ bộ số trên ảnh. Hãy bấm “Cắt vùng số” hoặc “Xoay ảnh 90°”, hoặc tự nhập số.',
      );
      return;
    }
    const nextGame = scan.game ?? targetFallback;
    const nextText = scan.inputText;
    const nextSpan = Math.max(1, Math.min(6, scan.drawCount || 1));
    if (nextGame !== game) setGame(nextGame);
    if (nextSpan > 1) setDrawCount(nextSpan);
    setText(nextText);
    setRes(null);
    setSysRes(null);
    setHist(null);
    setShareMsg('');
    const rotNote = effectiveRot ? `, xoay ${effectiveRot}°` : '';
    const metaParts = [
      GAMES[nextGame].name,
      `${scan.picks.length} dãy số`,
      nextSpan > 1 ? `${nextSpan} kỳ liên tiếp` : null,
      scan.drawId != null ? `kỳ #${scan.drawId}` : null,
    ].filter(Boolean);
    const missingIdNote =
      scan.drawId == null
        ? ' Chưa nhận diện được mã kỳ — đang dò với kỳ mới nhất.'
        : '';
    setOcrMsg(
      `Đã đọc ${metaParts.join(' · ')}${rotNote} từ ảnh. Hãy kiểm tra lại số trước khi dò.${missingIdNote}`,
    );
    if (scan.drawId != null || nextGame === game) {
      await check(nextText, nextGame, nextSpan);
    }
  }

  async function runOcrFile(
    file: File,
    manualRot?: OcrRotation,
    fallbackOverride?: GameCode,
  ) {
    setLastOcrFile(file);
    setMoreOpen(true);
    setOcrBusy(true);
    setOcrMsg('');
    setErr('');
    try {
      const targetFallback = fallbackOverride ?? game;
      const scan = await scanTicketImage(
        file,
        manualRot != null
          ? {
              fallbackGame: targetFallback,
              rotation: manualRot,
              autoRotate: false,
            }
          : { fallbackGame: targetFallback },
      );
      await applyOcrScan(scan, targetFallback, manualRot);
    } catch (ex) {
      setErr((ex as Error).message || 'Không đọc được ảnh vé.');
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleCropConfirm(
    canvas: HTMLCanvasElement,
    rot: OcrRotation,
  ) {
    setCropOpen(false);
    setOcrBusy(true);
    setOcrMsg('');
    setErr('');
    try {
      const scan = scanTicketCanvas(canvas, {
        fallbackGame: game,
        rotation: rot,
        autoRotate: true,
      });
      await applyOcrScan(scan, game, rot);
    } catch (ex) {
      setErr((ex as Error).message || 'Không đọc được vùng ảnh đã cắt.');
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleScanFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runOcrFile(file);
  }

  async function handleSaveToLedger(overridePending?: {
    game: GameCode;
    text: string;
    targetId: number | null;
    drawCount: number;
  }) {
    if (saving) return;
    const effGame = overridePending?.game ?? game;
    const effText = overridePending?.text ?? text;
    const effTargetId =
      overridePending !== undefined ? overridePending.targetId : id;
    const effDrawCount = overridePending?.drawCount ?? drawCount;

    setSaving(true);
    let currentUser: User | null = ctx?.user ?? null;
    if (!currentUser) {
      try {
        const { data: sessData } = await supabase.auth.getSession();
        if (sessData.session?.user) {
          currentUser = sessData.session.user as unknown as User;
        } else {
          const { data } = await supabase.auth.getUser();
          currentUser = data.user as unknown as User;
        }
      } catch {}
    }
    if (!currentUser) {
      setSaving(false);
      try {
        sessionStorage.setItem(
          'vf_pending_check_save',
          JSON.stringify({
            game: effGame,
            text: effText,
            targetId: effTargetId,
            drawCount: effDrawCount,
            savedAt: Date.now(),
          }),
        );
      } catch {}
      openAuth('quick-check-save');
      setErr('Đăng nhập xong ứng dụng sẽ tự lưu tờ vé này vào Sổ vé.');
      return;
    }
    setErr('');
    setSaveSuccessMsg('');
    const res = buildQuickCheckBuyItems({
      game: effGame,
      text: effText,
      targetId: effTargetId,
      drawCount: effDrawCount,
      draws: effGame === game ? draws : [],
      lastKnown: ctx?.last?.[dataGameOf(effGame)] ?? null,
      existingTickets: ctx?.tickets ?? [],
      today,
    });
    if (!res.ok) {
      setSaving(false);
      setErr(res.err);
      return;
    }
    const useMomo = Boolean(ctx && lastPaidByMomo(ctx));
    try {
      if (typeof window !== 'undefined' && !navigator.onLine) {
        throw new Error('offline');
      }
      await buyMany(currentUser.id, res.items, useMomo ? momoFee : () => 0);
      if (reload) await reload();
      setSaveSuccessMsg(
        overridePending
          ? `Đã tự động lưu ${res.items.length} vé bạn vừa dò vào Sổ vé.`
          : `Đã lưu ${res.items.length} vé vào Sổ vé.`,
      );
      setIsSharedSession(false);
    } catch (e: unknown) {
      if (
        typeof window !== 'undefined' &&
        (!navigator.onLine ||
          (e instanceof Error &&
            (e.message === 'offline' || e.message.includes('fetch'))))
      ) {
        try {
          enqueueOutbox({
            id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            type: 'buyMany',
            userId: currentUser.id,
            payload: res.items,
            createdAt: Date.now(),
          });
          setSaveSuccessMsg(
            `Đang mất mạng. Đã lưu tạm ${res.items.length} vé, sẽ gửi lên khi có mạng.`,
          );
          setIsSharedSession(false);
          return;
        } catch {
          // ignore localStorage error and fall through
        }
      }
      setErr(e instanceof Error ? e.message : 'Không lưu được vé.');
    } finally {
      setSaving(false);
    }
  }

  // Auto-resume pending save when a guest finishes signing in after clicking "Lưu vào Sổ vé"
  const pendingResumeRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: triggers once when signed-in user arrives
  useEffect(() => {
    if (!ctx?.user?.id || pendingResumeRef.current) return;
    try {
      const raw = sessionStorage.getItem('vf_pending_check_save');
      if (!raw) return;
      sessionStorage.removeItem('vf_pending_check_save');
      const parsed = JSON.parse(raw) as {
        game?: GameCode;
        text?: string;
        targetId?: number | null;
        drawCount?: number;
        savedAt?: number;
      };
      if (
        !parsed.game ||
        !parsed.text ||
        typeof parsed.savedAt !== 'number' ||
        Date.now() - parsed.savedAt > 15 * 60_000
      ) {
        return;
      }
      pendingResumeRef.current = true;
      if (parsed.game !== game) setGame(parsed.game);
      setText(parsed.text);
      void handleSaveToLedger({
        game: parsed.game,
        text: parsed.text,
        targetId: parsed.targetId ?? null,
        drawCount: parsed.drawCount ?? 1,
      });
    } catch {}
  }, [ctx?.user?.id]);

  async function pasteClipboard() {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText)
      return;
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip?.trim()) return;
      const cleaned = clip.trim().replace(/\s*[\r\n]+\s*/g, ' ; ');
      const gSms = parseSmsGame(cleaned);
      const targetGame = gSms ?? game;
      if (gSms && gSms !== game) setGame(gSms);
      updateText(cleaned);
      const smsRange = parseSmsDrawRange(cleaned);
      const smsDid = smsRange?.startId ?? parseSmsDrawId(cleaned);
      if (smsDid != null && parsePicks(targetGame, cleaned)) {
        await check(cleaned, targetGame, smsRange?.count ?? drawCount);
      }
    } catch {}
  }

  const shareInitRef = useRef({ runOcrFile, updateText, check });
  shareInitRef.current = { runOcrFile, updateText, check };
  const hasInitialPrefillRef = useRef(Boolean(prefilledDraw));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const isShared = params.get('shared') === '1';
    const smsParam = params.get('sms');
    const coldFile = params.get('shared_file_cold') === '1';
    if (!isShared && !smsParam && !coldFile) {
      if (!hasInitialPrefillRef.current) {
        try {
          const rawDraft = sessionStorage.getItem(CHECK_DRAFT_STORAGE_KEY);
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft) as {
              game?: GameCode;
              text?: string;
              drawCount?: number;
              drafts?: Partial<Record<GameCode, string>>;
            };
            if (parsed.drafts && typeof parsed.drafts === 'object') {
              draftsRef.current = { ...parsed.drafts };
            }
            if (parsed.game && parsed.game in GAMES) {
              setGame(parsed.game);
            }
            if (typeof parsed.text === 'string') {
              setText(parsed.text);
            }
            if (
              typeof parsed.drawCount === 'number' &&
              parsed.drawCount >= 1 &&
              parsed.drawCount <= 6
            ) {
              setDrawCount(parsed.drawCount);
            }
          }
        } catch {}
      }
      setDraftRestored(true);
      return;
    }
    setDraftRestored(true);

    setIsSharedSession(true);

    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}#check-h`,
    );
    requestAnimationFrame(() =>
      document
        .getElementById('check-h')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );

    let cancelled = false;
    (async () => {
      try {
        if ('caches' in window) {
          const cache = await caches.open('vf-share-target');
          const [metaRes, fileRes] = await Promise.all([
            cache.match('/__vf-shared-meta'),
            cache.match('/__vf-shared-file'),
          ]);
          await Promise.all([
            cache.delete('/__vf-shared-meta'),
            cache.delete('/__vf-shared-file'),
          ]);
          const meta = metaRes
            ? ((await metaRes.json()) as {
                text?: string;
                hasFile?: boolean;
                at?: number;
              })
            : null;
          if (
            !cancelled &&
            fileRes &&
            (!meta?.at || Date.now() - meta.at < 600_000)
          ) {
            const blob = await fileRes.blob();
            const rawName = fileRes.headers.get('x-file-name');
            const name = rawName
              ? decodeURIComponent(rawName)
              : 'shared-ticket.jpg';
            const sharedFile = new File([blob], name, {
              type: blob.type || 'image/jpeg',
            });
            await shareInitRef.current.runOcrFile(sharedFile);
            return;
          }
          const sharedText = meta?.text?.trim() || smsParam?.trim() || '';
          if (!cancelled && sharedText) {
            const cleaned = sharedText.replace(/\s*[\r\n]+\s*/g, ' ; ');
            const detected = parseSmsGame(cleaned) ?? undefined;
            shareInitRef.current.updateText(cleaned);
            setOcrMsg('Đã nhận nội dung chia sẻ. Kiểm tra lại số rồi bấm Dò.');
            if (
              parseSmsDrawId(cleaned) != null &&
              detected &&
              parsePicks(detected, cleaned)
            ) {
              await shareInitRef.current.check(cleaned, detected);
            }
            return;
          }
        }
        if (!cancelled && smsParam?.trim()) {
          const cleaned = smsParam.trim().replace(/\s*[\r\n]+\s*/g, ' ; ');
          shareInitRef.current.updateText(cleaned);
          setOcrMsg('Đã nhận nội dung chia sẻ. Kiểm tra lại số rồi bấm Dò.');
          return;
        }
        if (!cancelled && coldFile) {
          setErr(
            'Chưa nhận được ảnh. Hãy mở Thêm và chọn lại ảnh ở “Quét ảnh vé”.',
          );
        }
      } catch {
        // Ignore cache read failures
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!draftRestored || typeof window === 'undefined') return;
    draftsRef.current[game] = text;
    try {
      sessionStorage.setItem(
        CHECK_DRAFT_STORAGE_KEY,
        JSON.stringify({
          game,
          text,
          drawCount,
          drafts: draftsRef.current,
        }),
      );
    } catch {}
  }, [draftRestored, game, text, drawCount]);

  const selectedDraw = draws.find((d) => d.draw_id === id) ?? draws[0] ?? null;
  const hasOcrError = Boolean(
    err && lastOcrFile && err.startsWith('Chưa nhận diện rõ'),
  );

  return (
    <section className="section check-sec" aria-labelledby="check-h">
      <h2 id="check-h">Dò vé</h2>
      <p className="meta">
        Nhập số trên vé, nhiều dãy cách nhau bằng dấu chấm phẩy.
      </p>

      {isSharedSession && (
        <aside
          className="share-target-banner notice is-ok"
          aria-label="Vé được chia sẻ"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-sm)',
            padding: 'var(--space-sm) var(--space-md)',
            marginTop: 'var(--space-sm)',
            marginBottom: 'var(--space-sm)',
            borderRadius: 'var(--radius-inner)',
          }}
        >
          <div
            className="share-target-banner__content"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-sm)',
            }}
          >
            <Icon name="upload" />
            <div>
              <strong>Đã nhận vé chia sẻ</strong>
              <p className="meta" style={{ margin: 0 }}>
                {GAMES[game]?.name}
                {text.trim()
                  ? ` · ${text.trim().slice(0, 36)}${text.trim().length > 36 ? '…' : ''}`
                  : ''}
                {drawCount > 1 ? ` · ${drawCount} kỳ` : ''}
              </p>
            </div>
          </div>
          <div
            className="share-target-banner__actions"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-xs)',
            }}
          >
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => void handleSaveToLedger()}
              disabled={saving || Boolean(saveSuccessMsg)}
            >
              <Icon name="book" />
              <span>
                {saving
                  ? 'Đang lưu…'
                  : saveSuccessMsg
                    ? 'Đã lưu vào Sổ vé'
                    : 'Lưu thẳng vào Sổ vé'}
              </span>
            </button>
            <button
              type="button"
              className="iconbtn sm"
              onClick={() => setIsSharedSession(false)}
              aria-label="Đóng thông báo chia sẻ"
            >
              <Icon name="close" />
            </button>
          </div>
        </aside>
      )}

      {saveSuccessMsg && (
        <p className="notice is-ok toast" role="status">
          <Icon name="check" />
          <span>{saveSuccessMsg} </span>
          <a href="/so-ve" className="linkish">
            Xem trong Sổ vé
          </a>
        </p>
      )}
      <div className="check__assist">
        <div className="check__tools check__fast-tools">
          <label className="linkish">
            <Icon name="image" />
            <span>{ocrBusy ? 'Đang đọc ảnh…' : 'Quét ảnh vé'}</span>
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              disabled={ocrBusy}
              onChange={handleScanFile}
              aria-label="Quét ảnh vé hoặc ảnh chụp màn hình"
            />
          </label>
          <button
            type="button"
            className="linkish"
            disabled={ocrBusy}
            onClick={() => setLiveCamOpen(true)}
          >
            <Icon name="camera" />
            <span>Mở máy ảnh</span>
          </button>
          <button type="button" className="linkish" onClick={pasteClipboard}>
            <Icon name="copy" />
            <span>Dán tin nhắn</span>
          </button>
          {isMatrixGame(game) && (
            <button
              type="button"
              className="linkish"
              aria-expanded={showGrid}
              onClick={() => setShowGrid((v) => !v)}
            >
              <Icon name="grid" />
              <span>{showGrid ? 'Ẩn bảng chọn số' : 'Chọn trên bảng số'}</span>
            </button>
          )}
        </div>

        {showGrid && isMatrixGame(game) && (
          <div className="check__grid-wrap">
            {isSystemBetGame(game) && (
              <>
                <fieldset
                  className="chips plain check__bao-modes"
                  aria-label="Chọn loại vé đơn hoặc vé Bao"
                >
                  <button
                    type="button"
                    aria-pressed={baoMode === 'single'}
                    onClick={() => handleSelectCheckBaoMode('single')}
                  >
                    {game === 'lotto535' ? 'Vé đơn (5+1)' : 'Vé đơn (6 số)'}
                  </button>
                  {game === 'lotto535' ? (
                    <>
                      <button
                        type="button"
                        aria-pressed={baoMode === 'db'}
                        onClick={() => handleSelectCheckBaoMode('db')}
                      >
                        Bao ĐB
                      </button>
                      {[6, 7, 8, 9, 10, 12, 15].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={baoMode === n}
                          onClick={() => handleSelectCheckBaoMode(n)}
                        >
                          {`Bao ${n}`}
                        </button>
                      ))}
                    </>
                  ) : (
                    [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={baoMode === n}
                        onClick={() => handleSelectCheckBaoMode(n)}
                      >
                        {`Bao ${n}`}
                      </button>
                    ))
                  )}
                </fieldset>
                <p className="meta bao-mode-hint">
                  {describeBaoMode(game, baoMode, checkSpecialCount)}
                </p>
              </>
            )}
            <NumberGrid
              game={game}
              value={text}
              onChange={updateText}
              showInput={false}
              primaryLimit={
                baoMode === 'single'
                  ? undefined
                  : baoMode === 'db'
                    ? 5
                    : baoMode
              }
              specialLimit={
                game === 'lotto535' && baoMode !== 'single' ? 12 : undefined
              }
            />
            <div className="check__grid-dock">
              <span className="meta">
                {text.trim() ? 'Đã chọn trên bảng số' : 'Chạm số để chọn nhanh'}
              </span>
              <button
                type="button"
                className="btn sm"
                disabled={!text.trim()}
                onClick={() => {
                  void check(text);
                  setShowGrid(false);
                }}
              >
                Dò ngay
              </button>
            </div>
          </div>
        )}
      </div>

      {gameFavorites.length > 0 && (
        <fieldset className="fav-picks" aria-label="Số ruột đã lưu">
          <span className="meta">Số ruột đã lưu</span>
          <div className="chips plain">
            {gameFavorites.map((f) => {
              const inputVal = pickToInputText(f.pick);
              const isSel = text.trim() === inputVal.trim();
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => {
                    const targetFavGame = f.game;
                    if (
                      parsePick(targetFavGame, inputVal) ||
                      (isSystemBetGame(targetFavGame) &&
                        parseSystemPick(targetFavGame, inputVal)?.ok)
                    ) {
                      if (targetFavGame !== game) setGame(targetFavGame);
                      updateText(inputVal);
                    }
                  }}
                >
                  {f.label ? <strong>{f.label}: </strong> : null}
                  <span>{pickText(f.pick)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="check" ref={outRef}>
        <form
          className="check__form"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <label className="field">
            <span>Trò chơi</span>
            <select
              className="input"
              value={game === 'max3dplus' ? 'max3d' : game}
              onChange={(e) => switchCheckGame(e.target.value as GameCode)}
            >
              {UI_GAMES.map((x) => (
                <option key={x} value={x}>
                  {uiGameOptionLabel(x)}
                </option>
              ))}
            </select>
          </label>
          {(game === 'max3d' || game === 'max3dplus') && (
            <div className="field">
              <span>Kiểu Max 3D</span>
              <fieldset className="seg" aria-label="Kiểu chơi Max 3D">
                <button
                  type="button"
                  data-subgame="max3d"
                  aria-pressed={game === 'max3d'}
                  onClick={() => switchCheckGame('max3d')}
                >
                  3D Cơ bản
                </button>
                <button
                  type="button"
                  data-subgame="max3dplus"
                  aria-pressed={game === 'max3dplus'}
                  onClick={() => switchCheckGame('max3dplus')}
                >
                  3D+ (2 bộ)
                </button>
              </fieldset>
              <span className="meta">
                {game === 'max3dplus'
                  ? 'Chọn 2 bộ 3 chữ số, giải Đặc biệt 1 tỷ đ.'
                  : 'Chọn 1 bộ 3 chữ số, giải Đặc biệt 1 triệu đ.'}
              </span>
            </div>
          )}
          <div className="field">
            <div className="start-head">
              <label htmlFor="check-draw-select">Kỳ quay</label>
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  setMoreOpen(true);
                  requestAnimationFrame(() => {
                    drawIdInputRef.current?.focus();
                  });
                }}
              >
                Tìm mã kỳ cũ
              </button>
            </div>
            <select
              id="check-draw-select"
              className="input"
              value={id ?? ''}
              onChange={(e) => {
                setId(Number(e.target.value));
                setRes(null);
                setShareMsg('');
                setSaveSuccessMsg('');
              }}
            >
              {game === 'bingo18' && !isFiltered && draws.length > 30
                ? (() => {
                    const buckets: Record<
                      'evening' | 'afternoon' | 'morning' | 'older',
                      Draw[]
                    > = {
                      evening: [],
                      afternoon: [],
                      morning: [],
                      older: [],
                    };
                    for (const d of draws) {
                      const dDate =
                        d.draw_date ?? vnDate(Date.parse(d.draw_at));
                      const vnStr = fmtVN(Date.parse(d.draw_at)); // HH:mm DD/MM/YYYY
                      const hr = Number.parseInt(vnStr.slice(0, 2), 10);
                      if (dDate === today) {
                        if (hr >= 18) buckets.evening.push(d);
                        else if (hr >= 12) buckets.afternoon.push(d);
                        else buckets.morning.push(d);
                      } else {
                        buckets.older.push(d);
                      }
                    }
                    const groups: [string, Draw[]][] = [
                      ['Hôm nay · Tối (18:00–22:00)', buckets.evening],
                      ['Hôm nay · Chiều (12:00–18:00)', buckets.afternoon],
                      ['Hôm nay · Sáng (06:00–12:00)', buckets.morning],
                      ['Kỳ ngày trước', buckets.older],
                    ];
                    const newestId = draws[0]?.draw_id;
                    return groups
                      .filter(([, list]) => list.length > 0)
                      .map(([label, list]) => (
                        <optgroup key={label} label={label}>
                          {list.map((d) => (
                            <option key={d.draw_id} value={d.draw_id}>
                              {fmtId(g, d.draw_id)},{' '}
                              {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}
                              {d.draw_id === newestId ? ' (mới nhất)' : ''}
                            </option>
                          ))}
                        </optgroup>
                      ));
                  })()
                : draws.map((d, i) => (
                    <option key={d.draw_id} value={d.draw_id}>
                      {fmtId(g, d.draw_id)},{' '}
                      {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}
                      {i === 0 && !isFiltered ? ' (mới nhất)' : ''}
                    </option>
                  ))}
            </select>
            {drawCount === 1 && selectedDraw && (
              <p className="meta check__draw-peek">
                Đang dò kỳ #{fmtId(g, selectedDraw.draw_id)} (
                {fmtVN(Date.parse(selectedDraw.draw_at)).slice(0, 10)})
                {Array.isArray(selectedDraw.numbers) &&
                selectedDraw.numbers.length > 0 &&
                game !== 'max3d' &&
                game !== 'max3dplus' &&
                game !== 'max3dpro'
                  ? `: ${selectedDraw.numbers.slice(0, 7).join(' · ')}`
                  : ''}
              </p>
            )}
          </div>
          <div className="field check__nums">
            <div className="field__row">
              <label htmlFor="check-nums-input">Số trên vé</label>
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  const next =
                    text.trim() && !/[;\n]\s*$/.test(text)
                      ? `${text.trim()}; `
                      : text;
                  if (next !== text) updateText(next);
                  document.getElementById('check-nums-input')?.focus();
                }}
              >
                + Thêm dãy (;)
              </button>
            </div>
            <input
              id="check-nums-input"
              className="input num"
              inputMode={game === 'bingo18' ? 'text' : 'numeric'}
              value={text}
              placeholder={PICK_HINT[game]}
              aria-invalid={err ? true : undefined}
              aria-describedby={
                [
                  !text.trim() && !err ? 'check-empty-hint' : '',
                  err ? 'check-err-msg' : '',
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onPaste={async (e) => {
                const clip = e.clipboardData?.getData('text');
                if (clip) {
                  e.preventDefault();
                  const cleaned = clip.trim().replace(/\s*[\r\n]+\s*/g, ' ; ');
                  const gSms = parseSmsGame(cleaned);
                  const targetGame = gSms ?? game;
                  if (gSms && gSms !== game) setGame(gSms);
                  updateText(cleaned);
                  const smsRange = parseSmsDrawRange(cleaned);
                  const smsDid = smsRange?.startId ?? parseSmsDrawId(cleaned);
                  if (smsDid != null && parsePicks(targetGame, cleaned)) {
                    await check(
                      cleaned,
                      targetGame,
                      smsRange?.count ?? drawCount,
                    );
                  }
                }
              }}
              onChange={(e) => updateText(e.target.value)}
            />
            {!text.trim() && (
              <span id="check-empty-hint" className="sr-only">
                Nhập dãy số hoặc mở bảng chọn số trước khi bấm Dò.
              </span>
            )}
            {rangeHint && (
              <p id="check-range-hint" className="meta" role="status">
                {rangeHint}
              </p>
            )}
          </div>
          <div className="check__btns">
            <button
              className="btn"
              type="submit"
              disabled={
                fetchingDraw ||
                (!draws.length && parseSmsDrawId(text) == null) ||
                !text.trim()
              }
              aria-busy={fetchingDraw}
            >
              {fetchingDraw ? 'Đang tải kỳ quay…' : 'Dò'}
            </button>
            {/* biome-ignore format: preserve backtest button signature for a11y test */}
            <button className="btn ghost" type="button" disabled={!text.trim()} aria-disabled={busy} onClick={checkAll}><Icon name="clock" /><span>{busy ? 'Đang dò…' : 'Dò với mọi kỳ'}</span></button>
            {(() => {
              const targetSaveGame = parseSmsGame(text) ?? game;
              const hasValidPick = Boolean(
                text.trim() &&
                  (parsePicks(targetSaveGame, text) ||
                    (isSystemBetGame(targetSaveGame) &&
                      parseSystemPick(targetSaveGame, text)?.ok)),
              );
              return (
                <button
                  className="btn ghost tk__save"
                  type="button"
                  disabled={!hasValidPick || saving || Boolean(saveSuccessMsg)}
                  onClick={() => void handleSaveToLedger()}
                >
                  <Icon name="book" />
                  <span>
                    {saving
                      ? 'Đang lưu…'
                      : saveSuccessMsg
                        ? 'Đã lưu vào Sổ vé'
                        : 'Lưu vào Sổ vé'}
                  </span>
                </button>
              );
            })()}
          </div>
        </form>
        {ocrMsg && !res && !sysRes && (
          <p
            className="meta ok check__ocr-msg"
            role="status"
            aria-live="polite"
          >
            <Icon name="check" />
            <span>{ocrMsg}</span>
          </p>
        )}
        {sysPreview?.ok && (
          <p className="meta check__bao-preview" role="status">
            {(() => {
              const meta = systemBetMeta(sysPreview.pick);
              const bao5Note =
                sysPreview.pick.game !== 'lotto535' && sysPreview.pick.bao === 5
                  ? `, giữ 5 số ghép với ${meta.combinations} số còn lại`
                  : '';
              return `Đang nhập ${meta.label}${bao5Note} · ${meta.combinations.toLocaleString('vi-VN')} bộ vé đơn · Giá vé ${fmtMoney(meta.stake)}`;
            })()}
          </p>
        )}
        {err && (
          <p id="check-err-msg" className="notice is-error" role="alert">
            <Icon name="alert" />
            <span>{err}</span>
          </p>
        )}
        {hasOcrError && lastOcrFile && (
          <div className="ocr-recovery-actions">
            <button
              type="button"
              className="linkish"
              disabled={ocrBusy}
              onClick={() => setCropOpen(true)}
            >
              <Icon name="crop" />
              <span>Cắt vùng số</span>
            </button>
            <button
              type="button"
              className="linkish"
              disabled={ocrBusy}
              onClick={() =>
                void runOcrFile(
                  lastOcrFile,
                  ((ocrRotation + 90) % 360) as OcrRotation,
                )
              }
            >
              <Icon name="refresh" />
              <span>Xoay ảnh 90°</span>
            </button>
            <button
              type="button"
              className="linkish"
              disabled={ocrBusy}
              onClick={() => setLiveCamOpen(true)}
            >
              <Icon name="camera" />
              <span>Chụp lại</span>
            </button>
          </div>
        )}
        {hist && <History h={hist} game={game} />}
        {res && (
          <div className={`check__res${won ? ' is-win' : ''}`} data-game={game}>
            {ocrMsg && (
              <p
                className="meta ok check__ocr-msg"
                role="status"
                aria-live="polite"
              >
                <Icon name="check" />
                <span>{ocrMsg}</span>
              </p>
            )}
            {won && <Fireworks replayKey={fwKey} />}
            {res.picks.length === 1 ? (
              <div className="check__row">
                <span className="meta">Vé của bạn</span>
                <Balls
                  pick={res.picks[0].pick}
                  mini
                  hit={hitsOf(g, res.d.numbers)}
                />
              </div>
            ) : (
              res.picks.map((p, i) => (
                <div
                  key={`${'ABCDEF'[i] ?? i + 1}-${pickText(p.pick)}`}
                  className="check__row"
                >
                  <span className="meta">Dãy {'ABCDEF'[i] ?? i + 1}</span>
                  <Balls pick={p.pick} mini hit={hitsOf(g, res.d.numbers)} />
                  {p.prize.amount !== 0 && (
                    <span className="tag win">
                      {p.prize.label.replace(/^Trúng /, '')}
                      {p.prize.amount ? ` · ${fmtMoney(p.prize.amount)}` : ''}
                    </span>
                  )}
                </div>
              ))
            )}
            <div className="check__row">
              <span className="meta">Kỳ {fmtId(g, res.d.draw_id)} ra</span>
              <ResultBalls game={g} r={res.d.numbers} mini />
            </div>
            {(res.perDraw.length > 1 || res.pendingIds.length > 0) && (
              <ul
                className="check__multi-draws plain"
                aria-label="Chi tiết từng kỳ liên tiếp"
              >
                {res.perDraw.map((entry) => {
                  const rowWins = entry.picks.filter(
                    (p) => p.prize.amount !== 0,
                  );
                  const rowTotal = rowWins.reduce(
                    (acc, p) => acc + (p.prize.amount ?? 0),
                    0,
                  );
                  const rowHasSplit = rowWins.some(
                    (p) => p.prize.amount == null,
                  );
                  return (
                    <li key={entry.d.draw_id}>
                      <span className="meta">
                        {`Kỳ ${fmtId(g, entry.d.draw_id)} (${fmtVN(Date.parse(entry.d.draw_at)).slice(0, 10)})`}
                      </span>
                      {rowWins.length > 0 ? (
                        <span className="tag win">
                          {rowHasSplit
                            ? `Trúng ${rowWins.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')} (chia theo kỳ)`
                            : `Trúng ${fmtMoney(rowTotal)}`}
                        </span>
                      ) : (
                        <span className="meta">Không trúng</span>
                      )}
                    </li>
                  );
                })}
                {res.pendingIds.map((pid) => (
                  <li key={pid}>
                    <span className="meta">{`Kỳ ${fmtId(g, pid)}`}</span>
                    <span className="tag open">Chờ quay</span>
                  </li>
                ))}
              </ul>
            )}
            {/* biome-ignore format: preserve button signature for celebration replay test */}
            <div className="check__foot" role="status" aria-live="polite">
              <p className={`check__verdict ${won ? 'is-win' : ''}`}>
                {won && <Icon name="sparkles" />}
                {res.span > 1
                  ? !won
                    ? `Dò ${res.perDraw.length}/${res.span} kỳ liên tiếp (${res.picks.length} dãy): Không trúng.${res.pendingIds.length > 0 ? ` Còn ${res.pendingIds.length} kỳ chưa quay.` : ''}`
                    : hasJackpotSplit
                      ? `Dò ${res.perDraw.length}/${res.span} kỳ: Trúng ${wonPicks.length} lượt (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')}). Tiền thưởng chia đều cho những người cùng trúng.`
                      : `Dò ${res.perDraw.length}/${res.span} kỳ: Trúng ${wonPicks.length} lượt (${fmtMoney(totalRule)})${got < totalRule ? `, sau thuế còn khoảng ${fmtMoney(got)}` : ''}.`
                  : res.picks.length === 1
                    ? res.picks[0].prize.amount === 0
                      ? 'Không trúng.'
                      : res.picks[0].prize.amount == null
                        ? `${res.picks[0].prize.label}. Tiền thưởng chia đều cho những người cùng trúng; xem số tiền ở bảng giải của kỳ này.`
                        : `Trúng ${res.picks[0].prize.label.replace(/^Trúng /, '')}: ${fmtMoney(res.picks[0].prize.amount)}${got < res.picks[0].prize.amount ? `, sau thuế còn khoảng ${fmtMoney(got)}` : ''}.`
                    : !won
                      ? `Cả ${res.picks.length} dãy đều không trúng.`
                      : hasJackpotSplit
                        ? `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')}). Tiền thưởng chia đều cho những người cùng trúng.`
                        : `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')}): tổng ${fmtMoney(totalRule)}${got < totalRule ? `, sau thuế còn khoảng ${fmtMoney(got)}` : ''}.`}
              </p>
              <details className="more check__res-more">
                <summary>
                  {won ? 'Chia sẻ kết quả hoặc bắn pháo hoa' : 'Chia sẻ kết quả'}
                </summary>
                <div className="check__tools">
              {won && (
                <button className="linkish tk__replay" type="button" onClick={() => setFwKey((k) => k + 1)}>
                  <Icon name="sparkles" />Bắn lại pháo hoa
                </button>
              )}
              {won && bestWon && (
                <button
                  className="linkish tk__share"
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    setShareMsg('');
                    const { shareWinCard } = await import('../share-cards');
                    const msg = await shareWinCard({
                      id: `${game}-${bestWon.draw.draw_id}`,
                      game,
                      drawId: bestWon.draw.draw_id,
                      at: Date.parse(bestWon.draw.draw_at),
                      pick: bestWon.pick,
                      label:
                        wonPicks.length > 1
                          ? `${wonPicks.length} lượt trúng (${bestWon.prize.label.replace(/^Trúng /, '')})`
                          : bestWon.prize.label,
                      got,
                    });
                    if (msg) setShareMsg(msg);
                  }}
                >
                  <Icon name="upload" />
                  Khoe vé trúng
                </button>
              )}
              <button
                className="linkish tk__share"
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  setShareMsg('');
                  const { shareCheckCard } = await import('../share-cards');
                  const lastSettled = res.perDraw[res.perDraw.length - 1]?.d ?? res.d;
                  const drawLabel =
                    res.span > 1
                      ? `Kỳ ${fmtId(g, res.d.draw_id)}–${fmtId(g, res.d.draw_id + res.span - 1)}`
                      : `Kỳ ${fmtId(g, res.d.draw_id)}`;
                  const verdictText = !won
                    ? `Không trúng (${res.perDraw.length} kỳ đã quay)`
                    : hasJackpotSplit
                      ? `Trúng giải lớn (chia theo kỳ quay)`
                      : `Trúng ${fmtMoney(got > 0 ? got : totalRule)}`;
                  const subVerdict =
                    res.pendingIds.length > 0
                      ? `Còn ${res.pendingIds.length} kỳ chưa quay`
                      : got < totalRule && got > 0
                        ? `Tổng trước thuế ${fmtMoney(totalRule)}`
                        : undefined;
                  const msg = await shareCheckCard({
                    id: `${game}-${res.d.draw_id}-${res.span}`,
                    game,
                    drawLabel,
                    drawDateLabel: fmtVN(Date.parse(lastSettled.draw_at)).slice(0, 10),
                    ticketLines: res.picks.map((p) => pickText(p.pick)),
                    drawnText:
                      res.perDraw.length === 1
                        ? res.d.numbers.join(' - ')
                        : undefined,
                    verdict: verdictText,
                    subVerdict,
                    won,
                  });
                  if (msg) setShareMsg(msg);
                }}
              >
                <Icon name="image" />
                Gửi ảnh kết quả
              </button>
                </div>
              </details>
            </div>
            {res.picks.length === 1 &&
              (game === 'power655' ||
                game === 'mega645' ||
                game === 'lotto535') &&
              'nums' in res.picks[0].pick &&
              (() => {
                const risk = describeCrowdRisk(game, res.picks[0].pick.nums);
                if (!risk.isPopular) return null;
                return (
                  <p className="meta check__crowd-note">
                    <Icon name="alert" size={14} />{' '}
                    <span>
                      {risk.summary} Xác suất trúng vẫn bằng mọi bộ số khác.
                    </span>
                  </p>
                );
              })()}
            {won &&
              (res.d.draw_date ?? vnDate(Date.parse(res.d.draw_at))) <
                claimExpiredCutoff && (
                <p className="meta check__crowd-note" role="status">
                  <Icon name="clock" size={14} />{' '}
                  <span>
                    Kỳ quay này đã quá thời hạn lĩnh thưởng 60 ngày theo quy
                    định Vietlott.
                  </span>
                </p>
              )}
            {shareMsg && (
              <p className="meta tk__note" role="status">
                {shareMsg}
              </p>
            )}
          </div>
        )}
        {sysRes && (
          <div
            className={`check__res${sysWon ? ' is-win' : ''}`}
            data-game={game}
          >
            {ocrMsg && (
              <p
                className="meta ok check__ocr-msg"
                role="status"
                aria-live="polite"
              >
                <Icon name="check" />
                <span>{ocrMsg}</span>
              </p>
            )}
            {sysWon && <Fireworks replayKey={fwKey} />}
            <div className="check__row">
              <span className="meta">
                {`${sysRes.settlement.label} (${sysRes.settlement.combinations.toLocaleString('vi-VN')} bộ · ${fmtMoney(sysRes.settlement.stake)})`}
              </span>
              <SystemBalls
                pick={sysRes.pick}
                mini
                hit={hitsOf(g, sysRes.d.numbers)}
              />
            </div>
            <div className="check__row">
              <span className="meta">Kỳ {fmtId(g, sysRes.d.draw_id)} ra</span>
              <ResultBalls game={g} r={sysRes.d.numbers} mini />
            </div>
            {(sysRes.perDraw.length > 1 || sysRes.pendingIds.length > 0) && (
              <ul
                className="check__multi-draws plain"
                aria-label="Chi tiết vé Bao từng kỳ liên tiếp"
              >
                {sysRes.perDraw.map((entry) => (
                  <li key={entry.d.draw_id}>
                    <span className="meta">
                      {`Kỳ ${fmtId(g, entry.d.draw_id)} (${fmtVN(Date.parse(entry.d.draw_at)).slice(0, 10)})`}
                    </span>
                    {entry.settlement.wonCombinations > 0 ||
                    entry.settlement.hasUnresolvedJackpot ? (
                      <span className="tag win">
                        {entry.settlement.hasUnresolvedJackpot
                          ? `Trúng ${entry.settlement.wonCombinations} bộ (có Jackpot)`
                          : `Trúng ${entry.settlement.wonCombinations} bộ · ${fmtMoney(entry.settlement.knownGross)}`}
                      </span>
                    ) : (
                      <span className="meta">Không trúng</span>
                    )}
                  </li>
                ))}
                {sysRes.pendingIds.map((pid) => (
                  <li key={pid}>
                    <span className="meta">{`Kỳ ${fmtId(g, pid)}`}</span>
                    <span className="tag open">Chờ quay</span>
                  </li>
                ))}
              </ul>
            )}
            {sysRes.settlement.tiers.length > 0 && (
              <ul className="check__bao-tiers plain">
                {sysRes.settlement.tiers.map((t) => (
                  <li key={t.label}>
                    <span className="tag win">
                      {`${t.count.toLocaleString('vi-VN')} × ${t.label.replace(/^Trúng /, 'Giải ')}`}
                    </span>
                    <span className="num">
                      {t.subtotal != null
                        ? fmtMoney(t.subtotal)
                        : 'Chia theo kỳ quay'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="check__foot" role="status" aria-live="polite">
              <p className={`check__verdict ${sysWon ? 'is-win' : ''}`}>
                {sysWon && <Icon name="sparkles" />}
                {sysRes.span > 1
                  ? !sysWon
                    ? `Dò ${sysRes.perDraw.length}/${sysRes.span} kỳ (${sysRes.settlement.label}): Không trúng.${sysRes.pendingIds.length > 0 ? ` Còn ${sysRes.pendingIds.length} kỳ chưa quay.` : ''}`
                    : sysHasUnresolvedJackpot
                      ? `Dò ${sysRes.perDraw.length}/${sysRes.span} kỳ: Trúng ${sysTotalWonCombs.toLocaleString('vi-VN')} bộ (có Jackpot${sysTotalKnownGross > 0 ? ` + ${fmtMoney(sysTotalKnownGross)} cố định` : ''}).`
                      : `Dò ${sysRes.perDraw.length}/${sysRes.span} kỳ: Trúng ${sysTotalWonCombs.toLocaleString('vi-VN')} bộ · tổng ${fmtMoney(sysTotalKnownGross)}${sysGot < sysTotalKnownGross ? `, sau thuế còn khoảng ${fmtMoney(sysGot)}` : ''}.`
                  : !sysWon
                    ? `${sysRes.settlement.label} (${sysRes.settlement.combinations.toLocaleString('vi-VN')} bộ): Không trúng.`
                    : sysRes.settlement.hasUnresolvedJackpot
                      ? `Trúng ${sysRes.settlement.wonCombinations.toLocaleString('vi-VN')}/${sysRes.settlement.combinations.toLocaleString('vi-VN')} bộ (có giải Jackpot chia theo kỳ quay${sysRes.settlement.knownGross > 0 ? ` + ${fmtMoney(sysRes.settlement.knownGross)} giải cố định` : ''}).`
                      : `Trúng ${sysRes.settlement.wonCombinations.toLocaleString('vi-VN')}/${sysRes.settlement.combinations.toLocaleString('vi-VN')} bộ: tổng ${fmtMoney(sysRes.settlement.knownGross)}${sysGot < sysRes.settlement.knownGross ? `, sau thuế còn khoảng ${fmtMoney(sysGot)}` : ''}.`}
              </p>
              <details className="more check__res-more">
                <summary>
                  {sysWon
                    ? 'Chia sẻ kết quả hoặc bắn pháo hoa'
                    : 'Chia sẻ kết quả'}
                </summary>
                <div className="check__tools">
                  {sysWon && (
                    <button
                      className="linkish tk__replay"
                      type="button"
                      onClick={() => setFwKey((k) => k + 1)}
                    >
                      <Icon name="sparkles" />
                      Bắn lại pháo hoa
                    </button>
                  )}
                  <button
                    className="linkish tk__share"
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      setShareMsg('');
                      const { shareCheckCard } = await import('../share-cards');
                      const lastSettled =
                        sysRes.perDraw[sysRes.perDraw.length - 1]?.d ??
                        sysRes.d;
                      const drawLabel =
                        sysRes.span > 1
                          ? `Kỳ ${fmtId(g, sysRes.d.draw_id)}–${fmtId(g, sysRes.d.draw_id + sysRes.span - 1)}`
                          : `Kỳ ${fmtId(g, sysRes.d.draw_id)}`;
                      const msg = await shareCheckCard({
                        id: `${game}-${sysRes.d.draw_id}-bao-${sysRes.span}`,
                        game,
                        drawLabel,
                        drawDateLabel: fmtVN(
                          Date.parse(lastSettled.draw_at),
                        ).slice(0, 10),
                        ticketLines: [pickText(systemPickToPick(sysRes.pick))],
                        drawnText:
                          sysRes.perDraw.length === 1
                            ? sysRes.d.numbers.join(' - ')
                            : undefined,
                        verdict: !sysWon
                          ? `${sysRes.settlement.label}: Không trúng`
                          : sysHasUnresolvedJackpot
                            ? `Trúng ${sysTotalWonCombs} bộ (có giải Jackpot)`
                            : `Trúng ${sysTotalWonCombs} bộ · ${fmtMoney(sysGot > 0 ? sysGot : sysTotalKnownGross)}`,
                        subVerdict:
                          sysRes.pendingIds.length > 0
                            ? `Còn ${sysRes.pendingIds.length} kỳ chưa quay`
                            : sysGot < sysTotalKnownGross && sysGot > 0
                              ? `Tổng trước thuế ${fmtMoney(sysTotalKnownGross)}`
                              : undefined,
                        won: sysWon,
                      });
                      if (msg) setShareMsg(msg);
                    }}
                  >
                    <Icon name="image" />
                    Gửi ảnh kết quả
                  </button>
                </div>
              </details>
            </div>
            {(game === 'power655' ||
              game === 'mega645' ||
              game === 'lotto535') &&
              (() => {
                const risk = describeCrowdRisk(game, sysRes.pick.nums);
                if (!risk.isPopular) return null;
                return (
                  <p className="meta check__crowd-note">
                    <Icon name="alert" size={14} />{' '}
                    <span>
                      {risk.summary} Xác suất trúng vẫn bằng mọi bộ số khác.
                    </span>
                  </p>
                );
              })()}
            {sysWon &&
              (sysRes.d.draw_date ?? vnDate(Date.parse(sysRes.d.draw_at))) <
                claimExpiredCutoff && (
                <p className="meta check__crowd-note" role="status">
                  <Icon name="clock" size={14} />{' '}
                  <span>
                    Kỳ quay này đã quá thời hạn lĩnh thưởng 60 ngày theo quy
                    định Vietlott.
                  </span>
                </p>
              )}
            {shareMsg && (
              <p className="meta tk__note" role="status">
                {shareMsg}
              </p>
            )}
          </div>
        )}
      </div>

      {recentChecks.length > 0 && (
        <section className="check__recent" aria-labelledby="check-recent-h">
          <div className="check__recent-head">
            <span id="check-recent-h" className="meta">
              Lịch sử dò gần đây ({recentChecks.length}/5)
            </span>
            <button
              type="button"
              className="linkish check__recent-clear"
              onClick={handleClearRecent}
            >
              Xóa lịch sử
            </button>
          </div>
          <ul className="check__recent-list">
            {recentChecks.map((item) => (
              <li
                key={item.id}
                className={`check__recent-item${item.won ? ' is-win' : ''}`}
              >
                <button
                  type="button"
                  className="check__recent-restore"
                  onClick={() => handleRestoreRecent(item)}
                >
                  <span className="check__recent-badge" data-game={item.game}>
                    {GAMES[item.game].name}
                  </span>
                  <span className="check__recent-draw">#{item.drawId}</span>
                  <span className="num check__recent-text">{item.text}</span>
                  <span
                    className={`check__recent-summary${item.won ? ' ok' : ''}`}
                  >
                    {item.summary}
                  </span>
                </button>
                <button
                  type="button"
                  className="linkish check__recent-del"
                  onClick={() => handleDeleteRecent(item.id)}
                  aria-label={`Xóa lần dò kỳ #${item.drawId} số ${item.text}`}
                  title="Xóa lần dò này"
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details
        className="more check__more"
        open={moreOpen}
        onToggle={(e) => setMoreOpen(e.currentTarget.open)}
      >
        <summary>Dò nâng cao: nhiều kỳ, tìm kỳ cũ</summary>
        <div className="check__more-body">
          {!hasOcrError && lastOcrFile && (
            <div className="check__tools">
              <button
                type="button"
                className="linkish"
                disabled={ocrBusy}
                onClick={() => setCropOpen(true)}
              >
                <Icon name="crop" />
                <span>Cắt vùng số</span>
              </button>
              <button
                type="button"
                className="linkish"
                disabled={ocrBusy}
                onClick={() =>
                  void runOcrFile(
                    lastOcrFile,
                    ((ocrRotation + 90) % 360) as OcrRotation,
                  )
                }
              >
                <Icon name="refresh" />
                <span>Xoay ảnh 90°</span>
              </button>
            </div>
          )}
          <label className="field check__draw-count">
            <span>Số kỳ liên tiếp</span>
            <select
              className="input"
              value={drawCount}
              onChange={(e) => {
                setDrawCount(Number(e.target.value));
                setRes(null);
                setSysRes(null);
                setShareMsg('');
                setSaveSuccessMsg('');
              }}
            >
              {[1, 2, 3, 4, 5, 6].map((cnt) => (
                <option key={cnt} value={cnt}>{`${cnt} kỳ`}</option>
              ))}
            </select>
          </label>
          <div className="check__lookup">
            <label className="field">
              <span>Kỳ cũ theo ngày</span>
              <input
                className="input sm"
                type="date"
                min={minDate}
                max={today}
                value={dateFilter}
                onChange={(e) => handleDateChange(e.target.value)}
              />
            </label>
            <form
              className="field"
              onSubmit={(e) => {
                e.preventDefault();
                lookupDrawId();
              }}
            >
              <label htmlFor="check-draw-id-input">Mã kỳ</label>
              <div className="check__id-group">
                <input
                  ref={drawIdInputRef}
                  id="check-draw-id-input"
                  className="input sm num"
                  type="number"
                  inputMode="numeric"
                  placeholder="VD: 195219"
                  value={drawIdInput}
                  onChange={(e) => setDrawIdInput(e.target.value)}
                />
                <button
                  className="btn ghost sm"
                  type="submit"
                  disabled={lookupBusy || !drawIdInput.trim()}
                >
                  {lookupBusy ? 'Đang tìm…' : 'Tìm kỳ'}
                </button>
              </div>
            </form>
            {isFiltered && (
              <button
                className="linkish check__reset"
                type="button"
                onClick={() => loadRecentDraws(game)}
              >
                {game === 'bingo18' ? 'Các kỳ hôm nay' : '30 kỳ gần nhất'}
              </button>
            )}
          </div>
        </div>
      </details>
      {cropOpen && lastOcrFile && (
        <OcrCropDialog
          file={lastOcrFile}
          onClose={() => setCropOpen(false)}
          onConfirm={handleCropConfirm}
        />
      )}
      {liveCamOpen && (
        <LiveCameraGuide
          open={liveCamOpen}
          onClose={() => setLiveCamOpen(false)}
          onCapture={async (c) => {
            if (typeof window !== 'undefined') {
              (
                window as unknown as { __onCaptureCalled?: boolean }
              ).__onCaptureCalled = true;
            }
            setLiveCamOpen(false);
            const capturedFile = await canvasToOcrFile(c);
            if (capturedFile) {
              setLastOcrFile(capturedFile);
              setMoreOpen(true);
            }
            await handleCropConfirm(c, 0);
          }}
        />
      )}
    </section>
  );
}

/** The result of "Dò với mọi kỳ": what the numbers would have won on every draw, set against random numbers. */
function History({
  h,
  game,
}: {
  h: ReturnType<typeof historyCheck> & { first: string; last: string };
  game: GameCode;
}) {
  const d = (x: string) => x.split('-').reverse().join('/');
  const where =
    h.got > h.others.max
      ? 'Bộ số này từng may hơn, nhưng kỳ sau mọi bộ số vẫn như nhau.'
      : h.got < h.others.min
        ? 'Bộ số này từng kém may hơn, nhưng kỳ sau mọi bộ số vẫn như nhau.'
        : 'Bộ số này không hơn gì chọn bừa.';
  const won = Object.entries(h.won).sort((a, b) => a[1] - b[1]);
  // biome-ignore format: preserve History container signature for a11y test
  return (
    <div className="check__res check__hist" data-game={game} role="status" aria-live="polite">
      <p>
        Mua bộ số này ở cả <b className="num">{h.n.toLocaleString('vi-VN')}</b>{' '}
        kỳ {GAMES[game].name} thì chi <b className="num">{fmtMoney(h.spent)}</b>
        , nhận lại <b className="num">{fmtMoney(h.got)}</b>.
      </p>
      <p className="meta">
        Chọn bừa 20 bộ số khác thì nhận lại từ {fmtMoney(h.others.min)} đến{' '}
        {fmtMoney(h.others.max)}. {where}
      </p>
      <details className="more">
        <summary>Chi tiết</summary>
        <p className="meta">
          Từ {d(h.first)} đến {d(h.last)}.{' '}
          {won.length
            ? `Trúng ${won.map(([l, n]) => `${l.replace(/^Trúng /, '')} ${n} lần`).join(', ')}.`
            : 'Chưa trúng lần nào.'}
          {h.best
            ? ` Lớn nhất là ${h.best.label.replace(/^Trúng /, '')} ${fmtMoney(h.best.amount)}, ngày ${d(h.best.draw.draw_date)}.`
            : ''}
        </p>
      </details>
    </div>
  );
}
