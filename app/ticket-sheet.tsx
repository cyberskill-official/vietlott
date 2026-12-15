'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  adaptPickTextForGame,
  BINGO_SAFE_LEAD_MS,
  baseSlotKey,
  buy,
  buyMany,
  type Ctx,
  consecutiveSlots,
  describeBaoMode,
  detectSmsSlotMismatch,
  expectedBaoStake,
  findFavorite,
  fmtId,
  fmtMoney,
  fmtTime,
  formatGridSelection,
  isMatrixGame,
  isNetworkError,
  isSystemBetGame,
  lastPaidByMomo,
  MAX_FAVORITES_PER_GAME,
  MAX_TICKET_NOTE_LEN,
  momoFee,
  nextAvailableSlotKey,
  PICK_HINT,
  parseAnyPick,
  parseGridSelection,
  parsePicks,
  parseSmsDate,
  parseSmsDrawId,
  parseSmsDrawRange,
  parseSmsGame,
  parseSmsStake,
  parseSystemPick,
  pickFor,
  pickText,
  pickToInputText,
  type QuickPickHistorySummary,
  quickCheckPickHistory,
  type Row,
  remainingBudget,
  slotFromDrawId,
  slotTimingNotice,
  supabase,
  systemBetMeta,
  type Ticket,
  ticketsForSlot,
  toggleFavoritePick,
  toSystemPick,
  translateApiError,
  uiGameOptionLabel,
  updateTicket,
} from '@/lib/app';
import {
  type FocusActionType,
  type FocusSource,
  focusElement,
} from '@/lib/focus';
import { parseGroupNote } from '@/lib/group';
import {
  canvasToOcrFile,
  type OcrRotation,
  type OcrScanResult,
  scanTicketCanvas,
  scanTicketImage,
} from '@/lib/ocr';
import { enqueueOutbox } from '@/lib/outbox';
import {
  type CrowdRiskAnalysis,
  derivePick,
  describeCrowdRisk,
  type GameCode,
  type Pick,
} from '@/lib/picks';
import {
  addDays,
  bingoSlotAt,
  bingoSlotById,
  dataGameOf,
  expectedIdForSlot,
  GAMES,
  type Slot,
  slotOf,
  slotsBetween,
  vnDate,
  weekday,
} from '@/lib/schedule';
import { Balls, NumberGrid } from './balls';
import { openAuth } from './hooks';
import { Icon } from './icons';

const OcrCropDialog = dynamic(
  () => import('./ocr-crop').then((m) => m.OcrCropDialog),
  { ssr: false },
);

const LiveCameraGuide = dynamic(
  () => import('./live-camera-guide').then((m) => m.LiveCameraGuide),
  { ssr: false },
);

export type SheetOptimisticUpdate = {
  apply: (tickets: Ticket[]) => Ticket[];
  slotId: string;
  source: FocusSource;
  action: FocusActionType;
  announcement?: string;
  allowOfflineOptimistic?: boolean;
};

export type SheetAct = (
  id: string,
  f: () => Promise<void>,
  opt?: SheetOptimisticUpdate,
) => void;

export type TicketSheetTarget =
  | {
      kind: 'slot';
      row: Row;
      late?: boolean;
      openSms?: boolean;
      primary?: boolean;
      disabled?: boolean;
      initialPick?: Pick;
      initialPicks?: Pick[];
    }
  | {
      kind: 'free';
      defaultGame?: GameCode;
      initialPick?: Pick;
      initialPicks?: Pick[];
    }
  | {
      kind: 'edit';
      ticket: Ticket;
    };

const TICKET_GAMES: GameCode[] = [
  'power655',
  'mega645',
  'lotto535',
  'max3d',
  'max3dpro',
  'bingo18',
];

const DAY_NAMES = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
];

const isMultiStakeGame = (g: GameCode) =>
  g === 'max3d' || g === 'max3dplus' || g === 'max3dpro' || g === 'bingo18';

export function TicketSheet({
  ctx,
  now,
  target,
  onClose,
  onSaved,
  act,
  setActiveSlot,
}: {
  ctx: Ctx;
  now: number;
  target: TicketSheetTarget | null;
  onClose: () => void;
  onSaved: () => void;
  act?: SheetAct;
  setActiveSlot?: (slotId: string) => void;
}) {
  const dlgRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const today = vnDate(now);
  const minDate = addDays(today, -29);
  const maxDate = addDays(today, 14);

  const [game, setGame] = useState<GameCode>('bingo18');
  const [drawDate, setDrawDate] = useState(today);
  const [ti, setTi] = useState(1);
  const [bingoId, setBingoId] = useState('');
  const [slotOverride, setSlotOverride] = useState<{
    game: GameCode;
    slot: Slot;
  } | null>(null);
  const [smsText, setSmsText] = useState('');
  const [smsOpen, setSmsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sheetStep, setSheetStep] = useState<1 | 2>(1);
  // The pasted text that could not be read (message shows only while it is still in the box), and whether the
  // numbers now in the form came from a paste (so a later unreadable paste clears them, but never typed ones).
  const [smsBadText, setSmsBadText] = useState('');
  // date worked out from the kỳ number alone (no date in the SMS): shown with a hint until the user changes it
  const [guessedDate, setGuessedDate] = useState('');
  const smsFilledRef = useRef<string | false>(false);
  const [multiPicks, setMultiPicks] = useState<Pick[] | null>(null);
  const [checkedCands, setCheckedCands] = useState<number[]>([]);
  const [rerollSeq, setRerollSeq] = useState(0);
  const [own, setOwn] = useState('');
  const [k, setK] = useState(1);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [note, setNote] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');
  const [lastOcrFile, setLastOcrFile] = useState<File | null>(null);
  const [ocrRotation, setOcrRotation] = useState<OcrRotation>(0);
  const [cropOpen, setCropOpen] = useState(false);
  const [liveCamOpen, setLiveCamOpen] = useState(false);
  const [drawCount, setDrawCount] = useState(1);
  const [baoMode, setBaoMode] = useState<'single' | 'db' | number>('single');
  const [allowOverBudget, setAllowOverBudget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState('');
  const [favSaving, setFavSaving] = useState(false);
  const [favSavedMsg, setFavSavedMsg] = useState('');
  const [favLabel, setFavLabel] = useState('');
  const [ownRangeHint, setOwnRangeHint] = useState('');
  const initSnapRef = useRef({ ctx, today, now });
  initSnapRef.current = { ctx, today, now };

  useEffect(() => {
    const {
      ctx: latestCtx,
      today: latestToday,
      now: latestNow,
    } = initSnapRef.current;
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (!target) {
      if (dlg.open) dlg.close();
      // the form unmounts now: a fold left open must not come back open on the next ticket
      setMoreOpen(false);
      setSheetStep(1);
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    triggerRef.current = active && active !== document.body ? active : null;

    setSlotOverride(null);
    setSmsText('');
    setSmsBadText('');
    setGuessedDate('');
    setSmsOpen(
      target.kind === 'slot' && Boolean(target.late || target.openSms),
    );
    setMoreOpen(false);
    setSheetStep(1);
    smsFilledRef.current = false;
    setMultiPicks(null);
    setCheckedCands([]);
    setRerollSeq(0);
    setBad('');
    setOcrMsg('');
    setLastOcrFile(null);
    setOcrRotation(0);
    setCropOpen(false);
    setDrawCount(1);
    setBaoMode('single');
    setAllowOverBudget(false);
    setFavSavedMsg('');
    setFavLabel('');
    setOwnRangeHint('');

    if (target.kind === 'edit') {
      const t = target.ticket;
      setGame(t.game);
      setDrawDate(t.draw_date);
      setTi(t.draw_ti);
      setBingoId(
        t.game === 'bingo18' && t.draw_id != null
          ? String(t.draw_id)
          : t.game === 'bingo18'
            ? baseSlotKey(t.draw_key)
            : '',
      );
      setOwn(pickToInputText(t.pick));
      const sp = toSystemPick(t.game, t.pick);
      if (sp) {
        setBaoMode(
          sp.game === 'lotto535'
            ? sp.nums.length === 5 && sp.specials.length > 1
              ? 'db'
              : sp.nums.length
            : sp.bao,
        );
      }
      setK(Math.max(1, Math.round(t.stake / GAMES[t.game].stake)));
      const paidMomo = (t.fee ?? 0) === momoFee(t.stake) && (t.fee ?? 0) > 0;
      setMomo(paidMomo);
      setFee(String(t.fee ?? 0));
      const parsedNote = parseGroupNote(t.note);
      setNote(parsedNote.cleanNote);
    } else if (target.kind === 'slot') {
      setK(1);
      setMomo(lastPaidByMomo(latestCtx));
      setFee('0');
      setNote('');
      setGame(target.row.game);
      setDrawDate(target.row.slot.date);
      setTi(target.row.slot.ti);
      setBingoId(
        target.row.game === 'bingo18' && target.row.slot.expectedId != null
          ? String(target.row.slot.expectedId)
          : '',
      );
      const cands = target.row.candidates ?? [];
      if (target.initialPicks && target.initialPicks.length > 1) {
        setMultiPicks(target.initialPicks);
        setOwn(pickToInputText(target.initialPicks[0]));
        const initKeys = new Set(
          target.initialPicks.map((p) => pickToInputText(p)),
        );
        const idxs = cands
          .map((c, idx) => (initKeys.has(pickToInputText(c.pick)) ? idx : -1))
          .filter((idx) => idx >= 0);
        setCheckedCands(idxs);
      } else if (target.initialPick) {
        const inp = pickToInputText(target.initialPick);
        setOwn(inp === pickToInputText(target.row.pick) ? '' : inp);
        const matchIdx = cands.findIndex(
          (c) => pickToInputText(c.pick) === inp,
        );
        if (matchIdx >= 0) setCheckedCands([matchIdx]);
      } else {
        setOwn('');
        if (cands.length > 0) {
          const boughtKeys = new Set(
            ticketsForSlot(
              latestCtx.tickets,
              target.row.game,
              baseSlotKey(target.row.slot.key),
            ).map((t) => pickToInputText(t.pick)),
          );
          const nextIdx =
            boughtKeys.size > 0
              ? cands.findIndex((c) => !boughtKeys.has(pickToInputText(c.pick)))
              : 0;
          setCheckedCands([Math.max(nextIdx, 0)]);
        }
      }
    } else {
      setK(1);
      setMomo(lastPaidByMomo(latestCtx));
      setFee('0');
      setOwn('');
      setNote('');
      const savedLastGame = (() => {
        try {
          const g = sessionStorage.getItem('vf_last_game');
          return g &&
            (
              [
                'power655',
                'mega645',
                'lotto535',
                'max3d',
                'max3dplus',
                'max3dpro',
                'bingo18',
              ] as string[]
            ).includes(g)
            ? (g as GameCode)
            : null;
        } catch {
          return null;
        }
      })();
      const defG = target.defaultGame ?? savedLastGame ?? 'bingo18';
      setGame(defG);
      setTi(1);
      const liveB =
        bingoSlotAt(latestNow, BINGO_SAFE_LEAD_MS)?.expectedId ??
        bingoSlotAt(latestNow)?.expectedId;
      const lastB = latestCtx.last.bingo18?.draw_id;
      setBingoId(
        liveB != null ? String(liveB) : lastB != null ? String(lastB) : '',
      );
      if (target.initialPicks && target.initialPicks.length > 1) {
        setMultiPicks(target.initialPicks);
        setOwn(pickToInputText(target.initialPicks[0]));
        setBaoMode('single');
        if (defG !== 'bingo18') {
          const nextSlot =
            slotsBetween(defG, latestToday, addDays(latestToday, 14)).find(
              (s) => s.drawAt >= latestNow,
            ) ?? slotsBetween(defG, latestToday, addDays(latestToday, 7))[0];
          if (nextSlot) {
            setDrawDate(nextSlot.date);
            setTi(nextSlot.ti);
          } else {
            setDrawDate(latestToday);
          }
        } else {
          setDrawDate(latestToday);
        }
      } else if (target.initialPick) {
        setOwn(pickToInputText(target.initialPick));
        const sp = toSystemPick(defG, target.initialPick);
        if (sp) {
          setBaoMode(
            sp.game === 'lotto535'
              ? sp.nums.length === 5 && sp.specials.length > 1
                ? 'db'
                : sp.nums.length
              : sp.bao,
          );
        } else {
          setBaoMode('single');
        }
        if (defG !== 'bingo18') {
          const nextSlot =
            slotsBetween(defG, latestToday, addDays(latestToday, 14)).find(
              (s) => s.drawAt >= latestNow,
            ) ?? slotsBetween(defG, latestToday, addDays(latestToday, 7))[0];
          if (nextSlot) {
            setDrawDate(nextSlot.date);
            setTi(nextSlot.ti);
          } else {
            setDrawDate(latestToday);
          }
        } else {
          setDrawDate(latestToday);
        }
      } else {
        setOwn('');
        setBaoMode('single');
        if (defG !== 'bingo18') {
          const nextSlot =
            slotsBetween(defG, latestToday, addDays(latestToday, 14)).find(
              (s) => s.drawAt >= latestNow,
            ) ?? slotsBetween(defG, latestToday, addDays(latestToday, 7))[0];
          if (nextSlot) {
            setDrawDate(nextSlot.date);
            setTi(nextSlot.ti);
          } else {
            setDrawDate(latestToday);
          }
        } else {
          setDrawDate(latestToday);
        }
      }
    }

    if (!dlg.open) {
      dlg.showModal();
    }
  }, [target]);

  function closeAndRestore() {
    const dlg = dlgRef.current;
    if (dlg?.open) dlg.close();
    onClose();
    setTimeout(() => {
      if (triggerRef.current?.isConnected) {
        focusElement(triggerRef.current);
      }
      triggerRef.current = null;
    }, 0);
  }

  const activeGame = slotOverride
    ? slotOverride.game
    : target?.kind === 'slot'
      ? target.row.game
      : target?.kind === 'edit'
        ? target.ticket.game
        : game;
  const explicitBaoText =
    /\bbao\b|\bb(?:5|6|7|8|9|10|11|12|13|14|15|18)\b/iu.test(own);
  const rawSysParsed =
    checkedCands.length < 2 &&
    !(multiPicks && multiPicks.length > 1) &&
    own.trim() &&
    isSystemBetGame(activeGame)
      ? parseSystemPick(activeGame, own)
      : null;
  // Guard against accidental Bao 5 (500k/400k) while tapping 5 of 6 balls in standard Vé đơn mode:
  // 5 plain numbers only count as Bao 5 when the user chose baoMode === 5 or typed/pasted "Bao 5".
  const isAccidentalBao5InSingle =
    baoMode === 'single' &&
    !explicitBaoText &&
    rawSysParsed?.ok &&
    rawSysParsed.pick.game !== 'lotto535' &&
    rawSysParsed.pick.bao === 5;
  const activeSysParsed = isAccidentalBao5InSingle ? null : rawSysParsed;
  const activeSysPick =
    activeSysParsed?.ok &&
    (typeof baoMode !== 'number' ||
      (activeSysParsed.pick.game === 'lotto535'
        ? activeSysParsed.pick.nums.length === baoMode
        : activeSysParsed.pick.bao === baoMode)) &&
    (baoMode !== 'db' ||
      (activeSysParsed.pick.game === 'lotto535' &&
        activeSysParsed.pick.nums.length === 5 &&
        activeSysParsed.pick.specials.length >= 2))
      ? activeSysParsed.pick
      : null;
  const gridSpecialCount = useMemo(() => {
    if (activeGame !== 'lotto535' || !own.trim()) return 1;
    const sel = parseGridSelection('lotto535', own, {
      primary: 15,
      special: 12,
    });
    return sel.specials?.length || (sel.special != null ? 1 : 0) || 1;
  }, [activeGame, own]);
  const plannedBaoStake =
    checkedCands.length < 2 && !(multiPicks && multiPicks.length > 1)
      ? expectedBaoStake(activeGame, baoMode, gridSpecialCount)
      : null;
  const multi =
    isMultiStakeGame(activeGame) && !activeSysPick && baoMode === 'single';
  const lineCount =
    target?.kind !== 'edit' && multiPicks && multiPicks.length > 1
      ? multiPicks.length
      : 1;
  const effectiveDrawCount = target?.kind === 'edit' ? 1 : drawCount;
  const stakePerLine = activeSysPick
    ? systemBetMeta(activeSysPick).stake
    : (plannedBaoStake ?? GAMES[activeGame].stake * (multi ? k : 1));
  const feePerLine = momo ? momoFee(stakePerLine) : Number(fee) || 0;
  const totalCost =
    (stakePerLine + feePerLine) * lineCount * effectiveDrawCount;

  const resolvedSlot = useMemo(() => {
    if (!target) return null;
    if (slotOverride) return slotOverride.slot;
    if (target.kind === 'slot') {
      const baseSlot = target.row.slot;
      if (target.row.game === 'bingo18') {
        const clean = bingoId.replace(/\D/g, '');
        const customId = clean ? Number(clean) : null;
        if (
          customId &&
          Number.isInteger(customId) &&
          customId > 0 &&
          customId !== baseSlot.expectedId
        ) {
          return bingoSlotById(customId);
        }
      }
      return baseSlot;
    }
    if (activeGame === 'bingo18') {
      const id = Number(bingoId.replace(/\D/g, ''));
      if (!Number.isInteger(id) || id <= 0) return null;
      return bingoSlotById(id);
    }
    if (!drawDate) return null;
    const wd = weekday(drawDate);
    if (!GAMES[activeGame].days.includes(wd)) return null;
    const slotTi = activeGame === 'lotto535' ? ti : 0;
    const s = slotOf(activeGame, drawDate, slotTi);
    const last = ctx.last[dataGameOf(activeGame)];
    s.expectedId = expectedIdForSlot(
      activeGame,
      drawDate,
      slotTi,
      last ? { id: last.draw_id, date: last.draw_date } : null,
    );
    return s;
  }, [target, slotOverride, activeGame, bingoId, drawDate, ti, ctx.last]);

  const smsMismatch = useMemo(
    () =>
      target && target.kind !== 'free' && smsText.trim()
        ? detectSmsSlotMismatch(smsText, activeGame, resolvedSlot, ctx.last)
        : null,
    [target, smsText, activeGame, resolvedSlot, ctx.last],
  );

  const suggested = useMemo(() => {
    if (!target || target.kind === 'edit') return null;
    if (target.kind === 'slot' && !slotOverride)
      return { pick: target.row.pick, method: target.row.method };
    if (!resolvedSlot) return null;
    const p = pickFor(activeGame, resolvedSlot, ctx.settings, ctx.signal);
    return { pick: p.pick, method: 'Ngẫu nhiên' };
  }, [
    target,
    slotOverride,
    activeGame,
    resolvedSlot,
    ctx.settings,
    ctx.signal,
  ]);

  const slotCandidates =
    target?.kind === 'slot' && !target.late && !slotOverride
      ? (target.row.candidates ?? [])
      : [];

  const activeCheckedCandidate =
    checkedCands.length === 1 && !own.trim()
      ? slotCandidates[checkedCands[0]]
      : undefined;

  const fallbackSingle = activeCheckedCandidate
    ? {
        pick: activeCheckedCandidate.pick,
        method: activeCheckedCandidate.note,
      }
    : suggested;

  const ym = (resolvedSlot?.date ?? today).slice(0, 7);
  const remaining = remainingBudget(ctx, ym);
  const existingCost =
    target?.kind === 'edit' && target.ticket.draw_date.startsWith(ym)
      ? target.ticket.stake + (target.ticket.fee ?? 0)
      : 0;
  const netAddedCost = Math.max(0, totalCost - existingCost);
  const budgetExceeded = netAddedCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần thêm ${fmtMoney(netAddedCost)}.`
    : '';

  const slotExistingTickets = useMemo(() => {
    if (!resolvedSlot || target?.kind === 'edit') return [];
    return ticketsForSlot(
      ctx.tickets,
      activeGame,
      baseSlotKey(resolvedSlot.key),
    );
  }, [ctx.tickets, activeGame, resolvedSlot, target]);

  const existingSlotCount = slotExistingTickets.length;
  const existingPickedKeys = useMemo(
    () => new Set(slotExistingTickets.map((t) => pickToInputText(t.pick))),
    [slotExistingTickets],
  );

  const gameFavorites =
    ctx.favorites?.filter((f) => f.game === activeGame) ?? [];

  const effectiveSinglePick = useMemo<Pick | null>(() => {
    if (checkedCands.length >= 2 || (multiPicks && multiPicks.length > 1)) {
      return null;
    }
    const trimmed = own.trim();
    if (trimmed) {
      if (isAccidentalBao5InSingle) return null;
      const parsed = parseAnyPick(activeGame, trimmed);
      return parsed && 'pick' in parsed ? parsed.pick : null;
    }
    return baoMode === 'single' ? (fallbackSingle?.pick ?? null) : null;
  }, [
    checkedCands.length,
    multiPicks,
    own,
    activeGame,
    fallbackSingle,
    isAccidentalBao5InSingle,
    baoMode,
  ]);

  const matchedFav = useMemo(
    () =>
      effectiveSinglePick
        ? findFavorite(ctx.favorites, activeGame, effectiveSinglePick)
        : null,
    [ctx.favorites, activeGame, effectiveSinglePick],
  );

  const crowdRisk = useMemo<CrowdRiskAnalysis | null>(() => {
    // Only parimutuel jackpot games have crowd prize dilution risk
    if (
      activeGame !== 'power655' &&
      activeGame !== 'mega645' &&
      activeGame !== 'lotto535'
    ) {
      return null;
    }
    // Suppress under-grid evaluation in multi-line / candidate multi-select mode
    if (checkedCands.length >= 2 || (multiPicks && multiPicks.length > 1)) {
      return null;
    }

    const trimmed = own.trim();
    if (!trimmed) {
      return null;
    }

    const gridSel = parseGridSelection(activeGame, trimmed, {
      primary: typeof baoMode === 'number' ? baoMode : undefined,
    });
    const nums = gridSel.nums;

    // Minimum required count to evaluate (prevent incomplete picks from alerting prematurely)
    const requiredCount =
      typeof baoMode === 'number' ? baoMode : activeGame === 'lotto535' ? 5 : 6;

    if (nums.length < requiredCount) {
      return null;
    }

    return describeCrowdRisk(activeGame, nums);
  }, [activeGame, checkedCands.length, multiPicks, own, baoMode]);

  const [pickHist, setPickHist] = useState<{
    key: string;
    summary: QuickPickHistorySummary;
  } | null>(null);
  const [pickHistBusy, setPickHistBusy] = useState(false);
  const activePickHistKey = effectiveSinglePick
    ? `${activeGame}:${pickToInputText(effectiveSinglePick)}`
    : '';
  const visiblePickHist =
    pickHist && pickHist.key === activePickHistKey ? pickHist.summary : null;

  async function syncDrawFromSmsId(g: GameCode, smsId: number) {
    if (g === 'bingo18') {
      setBingoId(String(smsId));
      return;
    }
    const { data } = await supabase
      .from('vietlott_draws')
      .select('draw_date,draw_time')
      .eq('game', dataGameOf(g))
      .eq('draw_id', smsId)
      .maybeSingle();
    if (data?.draw_date) {
      setDrawDate(data.draw_date);
      if (g === 'lotto535' && data.draw_time) {
        setTi(String(data.draw_time).startsWith('13') ? 0 : 1);
      }
    }
  }

  function applySmsMetadata(raw: string, effG: GameCode) {
    const smsStake = parseSmsStake(raw);
    if (smsStake && isMultiStakeGame(effG)) {
      const units = Math.round(smsStake / GAMES[effG].stake);
      if (units >= 1 && units <= 50) setK(units);
    }
    const smsRange = parseSmsDrawRange(raw);
    if (smsRange && target?.kind !== 'edit') {
      setDrawCount(smsRange.count);
    }
    if (target?.kind === 'free') {
      const smsDate = parseSmsDate(raw);
      if (smsDate) {
        setDrawDate(smsDate.date);
        if (effG === 'lotto535' && smsDate.ti != null) setTi(smsDate.ti);
      }
      const smsDraw =
        parseSmsDrawId(raw) ??
        (smsRange && smsRange.startId > 0 ? smsRange.startId : null);
      if (smsDraw) {
        // An upcoming draw is not in the results table yet: with no date in the text, work it out from the kỳ.
        const last = ctx.last[dataGameOf(effG)];
        const ahead =
          !smsDate && effG !== 'bingo18' && last && smsDraw > last.draw_id
            ? slotFromDrawId(effG, smsDraw, {
                id: last.draw_id,
                date: last.draw_date,
              })
            : null;
        if (ahead) {
          setDrawDate(ahead.date);
          setGuessedDate(ahead.date);
          if (effG === 'lotto535') setTi(ahead.ti);
        } else {
          void syncDrawFromSmsId(effG, smsDraw);
        }
      }
    }
  }

  function applySmsSlotSwitch() {
    if (!smsMismatch || !target) return;
    if (target.kind === 'edit') {
      if (smsMismatch.game === activeGame) {
        if (activeGame === 'bingo18' && smsMismatch.slot.expectedId != null) {
          setBingoId(String(smsMismatch.slot.expectedId));
        } else {
          setDrawDate(smsMismatch.slot.date);
          setTi(smsMismatch.slot.ti);
        }
      } else {
        setSlotOverride({
          game: smsMismatch.game,
          slot: smsMismatch.slot,
        });
      }
    } else {
      setSlotOverride({
        game: smsMismatch.game,
        slot: smsMismatch.slot,
      });
      if (
        smsMismatch.game === 'bingo18' &&
        smsMismatch.slot.expectedId != null
      ) {
        setBingoId(String(smsMismatch.slot.expectedId));
      }
    }
    if (smsText.trim()) {
      const parsedMany = parsePicks(smsMismatch.game, smsText);
      if (parsedMany && parsedMany.length > 0) {
        setOwn(pickToInputText(parsedMany[0]));
        setMultiPicks(
          parsedMany.length > 1 && target.kind !== 'edit' ? parsedMany : null,
        );
      }
    }
    setBad('');
  }

  function selectSingleCandidate(idx: number) {
    const c = slotCandidates[idx];
    if (!c) return;
    setCheckedCands([idx]);
    setMultiPicks(null);
    setOwn(idx === 0 ? '' : pickToInputText(c.pick));
    setBad('');
    setFavSavedMsg('');
  }

  function toggleCandidateCheck(idx: number) {
    if (!slotCandidates[idx]) return;
    const exists = checkedCands.includes(idx);
    const next = exists
      ? checkedCands.filter((x) => x !== idx)
      : [...checkedCands, idx].sort((a, b) => a - b);
    setCheckedCands(next);
    setBad('');
    setFavSavedMsg('');
    if (next.length >= 2) {
      setMultiPicks(next.map((i) => slotCandidates[i].pick));
      setOwn(pickToInputText(slotCandidates[next[0]].pick));
    } else if (next.length === 1) {
      setMultiPicks(null);
      setOwn(
        next[0] === 0 ? '' : pickToInputText(slotCandidates[next[0]].pick),
      );
    } else {
      setMultiPicks(null);
      setOwn('');
    }
  }

  function rollCleanPick(tag: 'reroll' | 'anticrowd', forceAvoid: boolean) {
    const seq = rerollSeq + 1;
    setRerollSeq(seq);
    const avoid = forceAvoid || ctx.settings.avoidPopular;
    const specials =
      activeGame === 'lotto535'
        ? (ctx.signal?.lotto535Specials ??
          ctx.signal?.lotto535?.specials ??
          null)
        : null;
    let nextPick: Pick | null = null;
    for (let attempt = 0; attempt < 16; attempt++) {
      const seed = `${resolvedSlot?.key ?? today}:${activeGame}:${tag}:${seq}:${attempt}`;
      const cand = derivePick(activeGame, seed, {
        salt: ctx.settings.salt || 'VF-anticrowd',
        avoidPopular: avoid,
        specials: avoid ? specials : null,
        splitCount: avoid && specials ? 1 : 0,
        crowdWeights: ctx.signal?.crowdWeights ?? null,
        dispersed: avoid,
        strictCrowd: avoid,
      });
      nextPick = cand;
      if (
        !avoid ||
        !('nums' in cand) ||
        !describeCrowdRisk(activeGame, cand.nums).isPopular
      ) {
        break;
      }
    }
    if (!nextPick) return;
    if (forceAvoid) setBaoMode('single');
    setCheckedCands([]);
    setMultiPicks(null);
    setOwn(pickToInputText(nextPick));
    setBad('');
    setFavSavedMsg('');
  }

  function rollAnotherRandom() {
    rollCleanPick('reroll', false);
  }

  function rollAntiCrowdPick() {
    rollCleanPick('anticrowd', true);
  }

  function syncBaoModeFromPick(g: GameCode, p: Pick) {
    const sp = toSystemPick(g, p);
    if (!sp) {
      setBaoMode('single');
      return;
    }
    setBaoMode(
      sp.game === 'lotto535'
        ? sp.nums.length === 5 && sp.specials.length > 1
          ? 'db'
          : sp.nums.length
        : sp.bao,
    );
  }

  function handleSelectBaoMode(nextMode: 'single' | 'db' | number) {
    setBaoMode(nextMode);
    if (nextMode === 'single' && isMatrixGame(activeGame)) {
      const sel = parseGridSelection(activeGame, own);
      const maxMain = activeGame === 'lotto535' ? 5 : 6;
      const trimmedNums = sel.nums.slice(0, maxMain);
      const spList =
        sel.specials && sel.specials.length > 0
          ? sel.specials
          : sel.special != null
            ? [sel.special]
            : [];
      const trimmedSp = activeGame === 'lotto535' ? spList.slice(0, 1) : [];
      const formatted = formatGridSelection(activeGame, {
        nums: trimmedNums,
        specials: trimmedSp,
      });
      if (formatted !== own.trim()) setOwn(formatted);
    }
  }

  function applyOwnInput(raw: string) {
    smsFilledRef.current = false;
    setFavSavedMsg('');
    setBad('');
    setOwnRangeHint('');
    setCheckedCands([]);
    setMultiPicks(null);
    const hasSmsOrBaoMarker =
      raw.includes('\n') ||
      /\bbao\b/i.test(raw) ||
      parseSmsGame(raw) !== null ||
      parseSmsDrawId(raw) !== null ||
      parseSmsDate(raw) !== null;
    if (raw.length > 10) {
      const smsG = target?.kind === 'free' ? parseSmsGame(raw) : null;
      const effG = smsG ?? activeGame;
      if (smsG && target?.kind === 'free' && smsG !== game) {
        setGame(smsG);
      }
      if (target?.kind !== 'free' && hasSmsOrBaoMarker) {
        setSmsText(raw);
      }
      if (hasSmsOrBaoMarker) {
        applySmsMetadata(raw, effG);
      }
      const parsedMany = parsePicks(effG, raw);
      if (parsedMany && parsedMany.length > 0) {
        if (parsedMany.length > 1 && target?.kind !== 'edit') {
          setMultiPicks(parsedMany);
        } else if (hasSmsOrBaoMarker) {
          syncBaoModeFromPick(effG, parsedMany[0]);
        }
        setOwn(pickToInputText(parsedMany[0]));
        return;
      }
      if (hasSmsOrBaoMarker) {
        const anyParsed = parseAnyPick(effG, raw);
        if (anyParsed && 'pick' in anyParsed) {
          syncBaoModeFromPick(effG, anyParsed.pick);
          setOwn(pickToInputText(anyParsed.pick));
          return;
        }
      }
    }
    setOwn(raw);
  }

  function handleSmsPasteBox(raw: string) {
    setSmsText(raw);
    setBad('');
    setCheckedCands([]);
    if (!raw.trim()) {
      setMultiPicks(null);
      return;
    }
    const smsG = parseSmsGame(raw);
    const effG = target?.kind === 'free' && smsG ? smsG : activeGame;
    if (smsG && target?.kind === 'free' && smsG !== game) {
      setGame(smsG);
    }
    applySmsMetadata(raw, effG);
    const parsedMany =
      parsePicks(effG, raw) ?? (smsG ? parsePicks(smsG, raw) : null);
    if (parsedMany && parsedMany.length > 0) {
      smsFilledRef.current = pickToInputText(parsedMany[0]);
      setOwn(smsFilledRef.current);
      setMultiPicks(
        parsedMany.length > 1 && target?.kind !== 'edit' ? parsedMany : null,
      );
      if (parsedMany.length === 1) syncBaoModeFromPick(effG, parsedMany[0]);
      return;
    }
    const anyParsed = parseAnyPick(effG, raw);
    if (anyParsed && 'pick' in anyParsed) {
      smsFilledRef.current = pickToInputText(anyParsed.pick);
      setMultiPicks(null);
      syncBaoModeFromPick(effG, anyParsed.pick);
      setOwn(smsFilledRef.current);
      return;
    }
    setSmsBadText(raw);
    if (smsFilledRef.current && smsFilledRef.current === own) {
      smsFilledRef.current = false;
      setOwn('');
      setMultiPicks(null);
      setBaoMode('single');
      setK(1);
      setDrawCount(1);
      if (target?.kind === 'free') setDrawDate(today);
    }
  }

  function applyOcrScanResult(scan: OcrScanResult, manualRot?: OcrRotation) {
    if (!target) return;
    const effectiveRot = scan.rotation ?? manualRot ?? 0;
    setOcrRotation(effectiveRot);
    if (scan.picks.length === 0) {
      setBad(
        'Chưa đọc được số trên ảnh. Hãy bấm “Cắt vùng số” hoặc “Xoay ảnh”, hoặc tự chọn số.',
      );
      return;
    }
    const nextGame = scan.game ?? activeGame;
    setCheckedCands([]);
    if (target.kind === 'free' && nextGame !== game) {
      setGame(nextGame);
    } else if (target.kind !== 'free' && scan.rawText) {
      setSmsText(scan.rawText);
    }
    if (scan.stake && isMultiStakeGame(nextGame)) {
      const units = Math.round(scan.stake / GAMES[nextGame].stake);
      if (units >= 1 && units <= 50) setK(units);
    }
    if (scan.drawCount > 1 && target.kind !== 'edit') {
      setDrawCount(scan.drawCount);
    }
    if (target.kind === 'free') {
      if (scan.drawDate) {
        setDrawDate(scan.drawDate.date);
        if (nextGame === 'lotto535' && scan.drawDate.ti != null)
          setTi(scan.drawDate.ti);
      }
      if (scan.drawId) void syncDrawFromSmsId(nextGame, scan.drawId);
    }
    setOwn(pickToInputText(scan.picks[0]));
    setMultiPicks(
      scan.picks.length > 1 && target.kind !== 'edit' ? scan.picks : null,
    );
    if (scan.picks.length === 1) {
      syncBaoModeFromPick(nextGame, scan.picks[0]);
    }
    const rotNote = effectiveRot ? `, đã xoay ${effectiveRot}°` : '';
    const countNote = scan.drawCount > 1 ? `, ${scan.drawCount} kỳ` : '';
    setOcrMsg(
      `Đã đọc ${scan.picks.length} bộ số ${GAMES[nextGame].name}${scan.drawId != null ? `, kỳ #${scan.drawId}` : ''}${countNote}${rotNote}. Xem lại số trước khi lưu.`,
    );
  }

  async function runOcrFile(file: File, manualRot?: OcrRotation) {
    if (!target) return;
    setLastOcrFile(file);
    setOcrBusy(true);
    setOcrMsg('');
    setBad('');
    try {
      const scan = await scanTicketImage(
        file,
        manualRot != null
          ? { fallbackGame: activeGame, rotation: manualRot, autoRotate: false }
          : { fallbackGame: activeGame },
      );
      applyOcrScanResult(scan, manualRot);
    } catch (ex: unknown) {
      setBad(ex instanceof Error ? ex.message : 'Không đọc được ảnh vé.');
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleCropConfirm(
    croppedCanvas: HTMLCanvasElement,
    rot: OcrRotation,
  ) {
    setCropOpen(false);
    setOcrBusy(true);
    setOcrMsg('');
    setBad('');
    try {
      const scan = scanTicketCanvas(croppedCanvas, {
        fallbackGame: activeGame,
        rotation: rot,
        autoRotate: true,
      });
      applyOcrScanResult(scan, rot);
    } catch (ex: unknown) {
      setBad(
        ex instanceof Error ? ex.message : 'Không đọc được vùng ảnh đã cắt.',
      );
    } finally {
      setOcrBusy(false);
    }
  }

  async function handleOcrFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !target) return;
    await runOcrFile(file);
  }

  async function handleSaveFavorite() {
    if (!ctx.user) {
      openAuth();
      return;
    }
    if (!effectiveSinglePick) {
      const trimmed = own.trim();
      if (!trimmed) {
        setBad('Vui lòng nhập hoặc chọn bộ số trước khi lưu.');
        return;
      }
      const anyFav = parseAnyPick(activeGame, trimmed);
      setBad(
        anyFav && 'err' in anyFav
          ? anyFav.err
          : `Số chưa đúng: cần ${PICK_HINT[activeGame]}.`,
      );
      return;
    }
    if (!matchedFav && gameFavorites.length >= MAX_FAVORITES_PER_GAME) {
      setBad(
        `Mỗi trò chỉ được lưu tối đa ${MAX_FAVORITES_PER_GAME} bộ số yêu thích.`,
      );
      return;
    }
    setFavSaving(true);
    setBad('');
    try {
      const res = await toggleFavoritePick(
        ctx.user.id,
        ctx.favorites,
        activeGame,
        effectiveSinglePick,
        favLabel.trim() || null,
      );
      setFavSavedMsg(
        res.saved ? 'Đã lưu vào bộ số yêu thích' : 'Đã bỏ lưu bộ số yêu thích',
      );
      setFavLabel('');
      onSaved();
    } catch (e: unknown) {
      setBad(translateApiError(e, 'Không thể lưu bộ số yêu thích.'));
    } finally {
      setFavSaving(false);
    }
  }

  async function handleCheckPickHistory() {
    if (!effectiveSinglePick) return;
    if (visiblePickHist) {
      setPickHist(null);
      return;
    }
    const key = activePickHistKey;
    setPickHistBusy(true);
    setBad('');
    try {
      const summary = await quickCheckPickHistory(
        activeGame,
        effectiveSinglePick,
      );
      setPickHist({ key, summary });
    } catch (e: unknown) {
      setBad(
        e instanceof Error ? e.message : 'Không tra được lịch sử kỳ quay.',
      );
    } finally {
      setPickHistBusy(false);
    }
  }

  function validateBaoAndInput(rawText: string) {
    if (isAccidentalBao5InSingle) {
      return {
        err: `Vé đơn ${GAMES[activeGame].name} cần chọn đủ 6 số, đang có 5 số. Nếu bạn mua vé Bao 5, hãy bấm Chuyển sang Bao 5 bên dưới.`,
      };
    }
    const anyInput = parseAnyPick(activeGame, rawText);
    if (!anyInput || 'err' in anyInput) {
      if (baoMode !== 'single' && isSystemBetGame(activeGame)) {
        const sel = parseGridSelection(activeGame, rawText, {
          primary:
            baoMode === 'db'
              ? 5
              : typeof baoMode === 'number'
                ? baoMode
                : undefined,
          special: activeGame === 'lotto535' ? 12 : undefined,
        });
        if (baoMode === 'db') {
          const spCnt = sel.specials?.length || (sel.special != null ? 1 : 0);
          return {
            err: `Bao ĐB Lotto 5/35 cần đủ 5 số chính và ít nhất 2 số ĐB, đang chọn ${sel.nums.length}/5 số chính và ${spCnt} số ĐB.`,
          };
        }
        if (typeof baoMode === 'number') {
          return {
            err: `Bao ${baoMode} cần chọn đủ ${baoMode} số${activeGame === 'lotto535' ? ' chính và ít nhất 1 số ĐB' : ''}, đang chọn ${sel.nums.length}/${baoMode} số.`,
          };
        }
      }
      return {
        err:
          anyInput && 'err' in anyInput
            ? anyInput.err
            : `Số chưa đúng: cần ${PICK_HINT[activeGame]}.`,
      };
    }
    if (baoMode === 'db') {
      if (
        anyInput.system?.game !== 'lotto535' ||
        anyInput.system.nums.length !== 5 ||
        anyInput.system.specials.length < 2
      ) {
        return {
          err: 'Bao ĐB Lotto 5/35 cần đủ 5 số chính và ít nhất 2 số đặc biệt.',
        };
      }
    } else if (typeof baoMode === 'number') {
      const gotLen = anyInput.system
        ? anyInput.system.game === 'lotto535'
          ? anyInput.system.nums.length
          : anyInput.system.bao
        : 'nums' in anyInput.pick
          ? anyInput.pick.nums.length
          : 0;
      if (!anyInput.system || gotLen !== baoMode) {
        return {
          err: `Bao ${baoMode} cần chọn đủ ${baoMode} số, đang có ${gotLen} số.`,
        };
      }
    }
    return anyInput;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || !ctx.user || busy) return;
    if (target.kind === 'slot' && target.disabled) return;
    if (budgetExceeded && !allowOverBudget) {
      setBad(budgetMsg);
      return;
    }
    if (!resolvedSlot) {
      if (activeGame === 'bingo18') {
        setBad('Nhập mã kỳ Bingo18 in trên vé hoặc trong tin nhắn.');
      } else {
        const allowed = GAMES[activeGame].days
          .map((d) => DAY_NAMES[d])
          .join(', ');
        setBad(
          `${GAMES[activeGame].name} chỉ mở thưởng vào ${allowed}. Vui lòng chọn đúng ngày quay trên vé.`,
        );
      }
      return;
    }

    const nowMs = Date.now();
    if (
      target.kind !== 'edit' &&
      (resolvedSlot.drawAt <= nowMs - 30 * 86400_000 ||
        resolvedSlot.drawAt >= nowMs + 45 * 86400_000)
    ) {
      setBad('Chỉ lưu được vé trong vòng 30 ngày gần đây.');
      return;
    }

    if (target.kind === 'edit') {
      const anyEdited = validateBaoAndInput(own);
      if ('err' in anyEdited) {
        setBad(anyEdited.err);
        return;
      }
      const parsed = anyEdited.pick;
      const old = target.ticket;
      const baseChanged =
        baseSlotKey(old.draw_key) !== baseSlotKey(resolvedSlot.key);
      const otherTickets = ctx.tickets.filter((x) => x.id !== old.id);
      const nextKey = baseChanged
        ? nextAvailableSlotKey(otherTickets, activeGame, resolvedSlot.key)
        : old.draw_key;
      setBusy(true);
      setBad('');
      const finalNote = note.trim().slice(0, MAX_TICKET_NOTE_LEN) || null;
      try {
        await updateTicket(old.id, {
          pick: parsed,
          method: 'Tự chọn',
          stake: anyEdited.system ? anyEdited.stake : stakePerLine,
          fee: feePerLine,
          note: finalNote,
          draw_id: resolvedSlot.expectedId ?? null,
          draw_date: resolvedSlot.date,
          draw_ti: resolvedSlot.ti,
          draw_key: nextKey,
          draw_at: new Date(resolvedSlot.drawAt).toISOString(),
        });
        onSaved();
        closeAndRestore();
      } catch (err: unknown) {
        setBad(translateApiError(err, 'Không cập nhật được vé.'));
      } finally {
        setBusy(false);
      }
      return;
    }

    const basePicks: { pick: Pick; method: string; stake: number }[] = [];
    const methodOfPick = (p: Pick, fallback: string) => {
      const inp = pickToInputText(p);
      const hit = slotCandidates.find((c) => pickToInputText(c.pick) === inp);
      return hit ? hit.note : fallback;
    };

    if (multiPicks && multiPicks.length > 1) {
      for (const p of multiPicks) {
        basePicks.push({
          pick: p,
          method: methodOfPick(p, 'Tự chọn'),
          stake: stakePerLine,
        });
      }
    } else if (own.trim() || baoMode !== 'single') {
      const anyInput = validateBaoAndInput(own);
      if ('err' in anyInput) {
        setBad(anyInput.err);
        return;
      }
      basePicks.push({
        pick: anyInput.pick,
        method: anyInput.system
          ? 'Tự chọn'
          : methodOfPick(anyInput.pick, 'Tự chọn'),
        stake: anyInput.system ? anyInput.stake : stakePerLine,
      });
    } else if (fallbackSingle) {
      basePicks.push({
        pick: fallbackSingle.pick,
        method: fallbackSingle.method,
        stake: stakePerLine,
      });
    } else {
      setBad('Vui lòng nhập bộ số trên vé.');
      return;
    }

    const workingTickets: { game: GameCode; draw_key: string }[] = [
      ...ctx.tickets.map((t) => ({ game: t.game, draw_key: t.draw_key })),
    ];
    const targetSlots = consecutiveSlots(
      activeGame,
      resolvedSlot,
      effectiveDrawCount,
    );
    if (
      targetSlots.some(
        (sl) =>
          sl.drawAt <= nowMs - 30 * 86400_000 ||
          sl.drawAt >= nowMs + 45 * 86400_000,
      )
    ) {
      setBad('Các kỳ mua phải nằm trong khoảng 30 ngày qua đến 45 ngày tới.');
      return;
    }
    const itemsToSave: {
      game: GameCode;
      slot: Slot;
      pick: Pick;
      method: string;
      stake: number;
      note?: string;
    }[] = [];
    const finalNote = note.trim().slice(0, MAX_TICKET_NOTE_LEN) || null;
    for (const sl of targetSlots) {
      for (const item of basePicks) {
        const key = nextAvailableSlotKey(workingTickets, activeGame, sl.key);
        workingTickets.push({ game: activeGame, draw_key: key });
        itemsToSave.push({
          game: activeGame,
          slot: { ...sl, key },
          pick: item.pick,
          method: item.method,
          stake: item.stake,
          note: finalNote ?? undefined,
        });
      }
    }

    setBad('');

    const user = ctx.user;
    if (!user) return;

    if (
      target.kind === 'slot' &&
      !slotOverride &&
      act &&
      itemsToSave.length === 1
    ) {
      const only = itemsToSave[0];
      const slotId = `${activeGame}_${resolvedSlot.key}`;
      if (setActiveSlot) setActiveSlot(slotId);
      const newTicket: Ticket = {
        id: `${activeGame}_${only.slot.key}_${user.id}`,
        game: activeGame,
        draw_key: only.slot.key,
        draw_date: only.slot.date,
        draw_ti: only.slot.ti,
        draw_id: only.slot.expectedId ?? null,
        draw_at: new Date(only.slot.drawAt).toISOString(),
        pick: only.pick,
        method: only.method,
        stake: only.stake,
        fee: feePerLine,
        confirmed_at: new Date().toISOString(),
        actual_won: null,
        note: finalNote,
      };
      const userId = user.id;
      let singleEnqueued = false;
      const enqueueSingle = () => {
        if (singleEnqueued) return true;
        const ok = enqueueOutbox({
          id: newTicket.id,
          type: 'buy',
          userId,
          payload: {
            id: newTicket.id,
            game: activeGame,
            draw_key: only.slot.key,
            draw_date: only.slot.date,
            draw_ti: only.slot.ti,
            draw_id: only.slot.expectedId ?? null,
            draw_at: newTicket.draw_at,
            pick: only.pick,
            method: only.method,
            stake: only.stake,
            fee: feePerLine,
            note: finalNote ?? null,
          },
          createdAt: Date.now(),
        });
        if (ok) singleEnqueued = true;
        return ok;
      };
      const isOfflineAct =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOfflineAct) {
        if (!enqueueSingle()) {
          setBad('Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.');
          return;
        }
        onSaved();
        closeAndRestore();
        return;
      }
      closeAndRestore();
      act(
        slotId,
        async () => {
          try {
            await buy(
              userId,
              {
                game: activeGame,
                slot: only.slot,
                pick: only.pick,
                method: only.method,
                stake: only.stake,
                note: finalNote ?? undefined,
              },
              () => feePerLine,
            );
          } catch (err: unknown) {
            if (isNetworkError(err) && !enqueueSingle()) {
              throw new Error(
                'Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.',
              );
            }
            throw err;
          }
        },
        {
          apply: (tickets) => [newTicket, ...tickets],
          slotId,
          source: target.primary ? 'next' : 'row',
          action: 'buy',
          announcement: `Đã ghi nhận mua vé ${GAMES[activeGame].name}`,
          allowOfflineOptimistic: true,
        },
      );
      return;
    }

    setBusy(true);
    const buildManyOutboxPayload = () =>
      itemsToSave.map((item) => {
        const slot = item.slot;
        const g = item.game;
        const owner = user.id;
        const stake = Math.max(
          10000,
          Math.round((item.stake ?? 10000) / 10000) * 10000,
        );
        return {
          id: `${g}_${slot.key}_${owner}`,
          game: g,
          draw_key: slot.key,
          draw_date: slot.date,
          draw_ti: slot.ti,
          draw_id: slot.expectedId ?? null,
          draw_at: new Date(slot.drawAt).toISOString(),
          pick: item.pick,
          method: item.method ?? 'Tự chọn',
          stake,
          fee: feePerLine,
          note: item.note?.trim() || null,
        };
      });
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      const ok = enqueueOutbox({
        id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'buyMany',
        userId: user.id,
        payload: buildManyOutboxPayload(),
        createdAt: Date.now(),
      });
      setBusy(false);
      if (!ok) {
        setBad('Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.');
        return;
      }
      onSaved();
      closeAndRestore();
      return;
    }

    try {
      await buyMany(user.id, itemsToSave, () => feePerLine);
      onSaved();
      closeAndRestore();
    } catch (err: unknown) {
      const isNet =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        isNetworkError(err);
      if (isNet) {
        const ok = enqueueOutbox({
          id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: 'buyMany',
          userId: user.id,
          payload: buildManyOutboxPayload(),
          createdAt: Date.now(),
        });
        if (!ok) {
          setBad('Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.');
          return;
        }
        onSaved();
        closeAndRestore();
        return;
      }
      setBad(translateApiError(err, 'Không lưu được vé.'));
    } finally {
      setBusy(false);
    }
  }

  const hasOcrError = Boolean(
    bad &&
      bad !== budgetMsg &&
      lastOcrFile &&
      bad.startsWith('Chưa đọc được số'),
  );

  function switchSheetGame(nextGame: GameCode) {
    if (nextGame === activeGame || target?.kind === 'edit') return;
    const adapted = adaptPickTextForGame(own, activeGame, nextGame);
    setGame(nextGame);
    setOwn(adapted.text);
    setOwnRangeHint(
      adapted.outOfRange.length > 0
        ? `Số ${adapted.outOfRange.map((n) => String(n).padStart(2, '0')).join(', ')} vượt quá giới hạn của ${GAMES[nextGame].name}. Hãy chỉnh lại số này.`
        : '',
    );
    setMultiPicks(null);
    setBaoMode('single');
    setBad('');
    setSmsBadText('');
    setGuessedDate('');
    if (nextGame !== 'bingo18') {
      const nextSlot =
        slotsBetween(nextGame, today, addDays(today, 14)).find(
          (s) => s.drawAt >= now,
        ) ?? slotsBetween(nextGame, today, addDays(today, 7))[0];
      if (nextSlot) {
        setDrawDate(nextSlot.date);
        setTi(nextSlot.ti);
      } else {
        setDrawDate(today);
      }
    } else {
      setDrawDate(today);
    }
    try {
      sessionStorage.setItem('vf_last_game', nextGame);
    } catch {}
  }

  const title =
    target?.kind === 'edit'
      ? 'Sửa vé'
      : target?.kind === 'free'
        ? 'Ghi vé'
        : target?.late
          ? 'Ghi bù vé'
          : existingSlotCount > 0
            ? 'Ghi thêm vé'
            : 'Đổi số';
  const smsShown = smsOpen || Boolean(smsText);

  return (
    <>
      <dialog
        ref={dlgRef}
        className="modal ticket-sheet"
        aria-modal="true"
        aria-labelledby={target ? 'ticket-sheet-h' : undefined}
        aria-label={target ? undefined : 'Ghi vé'}
        onClose={() => onClose()}
        onCancel={() => closeAndRestore()}
      >
        <div className="sheet-drag-handle" aria-hidden="true" />
        <button
          className="iconbtn modal__x"
          type="button"
          aria-label="Đóng"
          onClick={closeAndRestore}
        >
          <Icon name="close" />
        </button>
        {target && (
          <form
            className="ticket-sheet__form"
            data-game={activeGame}
            onSubmit={handleSubmit}
          >
            <h2 id="ticket-sheet-h">{title}</h2>

            <div
              className="ticket-sheet__steps"
              role="tablist"
              aria-label="Các bước ghi vé"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sheetStep === 1}
                onClick={() => setSheetStep(1)}
              >
                1. Trò &amp; bộ số
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sheetStep === 2}
                onClick={() => {
                  setSheetStep(2);
                  setMoreOpen(true);
                }}
              >
                2. Tùy chọn thêm
              </button>
            </div>

            <div className="ticket-sheet__step1" hidden={sheetStep !== 1}>
              <div className="ticket-sheet__scan">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={ocrBusy}
                  onClick={() => setLiveCamOpen(true)}
                >
                  Mở máy ảnh
                </button>
                <label className="btn ghost sm">
                  <span>{ocrBusy ? 'Đang đọc ảnh…' : 'Chọn ảnh'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="visually-hidden"
                    disabled={ocrBusy}
                    onChange={handleOcrFile}
                    aria-label="Quét ảnh vé hoặc ảnh chụp màn hình"
                  />
                </label>
                <button
                  type="button"
                  className="btn ghost sm"
                  aria-expanded={smsShown}
                  onClick={async () => {
                    const opening = !smsShown;
                    setSmsOpen(opening);
                    if (opening) {
                      requestAnimationFrame(() => {
                        const el = document.getElementById('sheet-sms');
                        el?.focus();
                        el?.scrollIntoView({
                          block: 'nearest',
                          behavior: 'auto',
                        });
                      });
                    }
                    // one tap: open the box and fill it from the clipboard when the browser allows reading it
                    if (smsShown || !navigator.clipboard?.readText) return;
                    try {
                      const text = await navigator.clipboard.readText();
                      if (text?.trim()) handleSmsPasteBox(text.trim());
                    } catch {}
                  }}
                >
                  Dán tin nhắn
                </button>
                {!hasOcrError && lastOcrFile && (
                  <>
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={ocrBusy}
                      onClick={() => setCropOpen(true)}
                    >
                      Cắt vùng số
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={ocrBusy}
                      onClick={() =>
                        void runOcrFile(
                          lastOcrFile,
                          ((ocrRotation + 90) % 360) as OcrRotation,
                        )
                      }
                    >
                      Xoay ảnh
                    </button>
                  </>
                )}
                {ocrMsg && (
                  <span className="meta ok" role="status">
                    <Icon name="check" />
                    <span>{ocrMsg}</span>
                  </span>
                )}
              </div>

              {smsShown && (
                <div className="field">
                  <div className="field__row">
                    <label htmlFor="sheet-sms">Tin nhắn Vietlott</label>
                    {smsText && (
                      <button
                        type="button"
                        className="linkish"
                        onClick={() => {
                          setSmsText('');
                          setSmsBadText('');
                        }}
                      >
                        Xóa tin nhắn
                      </button>
                    )}
                  </div>
                  <textarea
                    id="sheet-sms"
                    className="input num ticket-sheet__sms"
                    rows={2}
                    value={smsText}
                    placeholder="Dán tin nhắn mua vé vào đây, ứng dụng tự điền bộ số và kỳ quay"
                    onChange={(e) => handleSmsPasteBox(e.target.value)}
                  />
                  {smsBadText.trim().length >= 6 && smsBadText === smsText && (
                    <p className="notice is-error" role="alert">
                      <Icon name="alert" />
                      <span>
                        Không đọc được tin nhắn này. Hãy dán đúng phần tin nhắn
                        từ tổng đài Vietlott 9969 hoặc MoMo, hoặc tự chọn số bên
                        dưới.
                      </span>
                    </p>
                  )}
                </div>
              )}

              {target.kind === 'free' ? (
                <div className="ticket-sheet__row">
                  <label className="field">
                    <span>Trò chơi</span>
                    <select
                      className="input"
                      value={game === 'max3dplus' ? 'max3d' : game}
                      onChange={(e) =>
                        switchSheetGame(e.target.value as GameCode)
                      }
                    >
                      {TICKET_GAMES.map((g) => (
                        <option key={g} value={g}>
                          {uiGameOptionLabel(g)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(activeGame === 'max3d' || activeGame === 'max3dplus') && (
                    <div className="field">
                      <span>Kiểu chơi Max 3D</span>
                      <fieldset className="seg" aria-label="Kiểu chơi Max 3D">
                        <button
                          type="button"
                          data-subgame="max3d"
                          aria-pressed={activeGame === 'max3d'}
                          onClick={() => switchSheetGame('max3d')}
                        >
                          3D Cơ bản (1 bộ)
                        </button>
                        <button
                          type="button"
                          data-subgame="max3dplus"
                          aria-pressed={activeGame === 'max3dplus'}
                          onClick={() => switchSheetGame('max3dplus')}
                        >
                          3D+ (2 bộ)
                        </button>
                      </fieldset>
                      <span className="meta">
                        {activeGame === 'max3dplus'
                          ? 'Chọn 2 bộ 3 chữ số, giải Đặc biệt 1 tỷ đ mỗi vé 10.000 đ.'
                          : 'Chọn 1 bộ 3 chữ số, giải Đặc biệt 1 triệu đ mỗi vé 10.000 đ.'}
                      </span>
                    </div>
                  )}
                  {activeGame === 'bingo18' ? (
                    <label className="field">
                      <span>Mã kỳ trên vé</span>
                      <input
                        className="input num"
                        inputMode="numeric"
                        value={bingoId}
                        placeholder="195376"
                        onChange={(e) => {
                          setBingoId(e.target.value.replace(/\D/g, ''));
                          setBad('');
                        }}
                      />
                    </label>
                  ) : (
                    <label className="field">
                      <span>Ngày quay trên vé</span>
                      <input
                        className="input"
                        type="date"
                        min={minDate}
                        max={maxDate}
                        value={drawDate}
                        onChange={(e) => {
                          setDrawDate(e.target.value);
                          setBad('');
                        }}
                      />
                      {guessedDate && guessedDate === drawDate && (
                        <span className="meta" role="status">
                          Ngày này được tính từ số kỳ. Hãy xem lại nếu Vietlott
                          có nghỉ quay, ví dụ dịp Tết.
                        </span>
                      )}
                    </label>
                  )}
                  {activeGame === 'lotto535' && (
                    <div className="field">
                      <span>Giờ quay</span>
                      <fieldset
                        className="seg"
                        aria-label="Giờ quay Lotto 5/35"
                      >
                        <button
                          type="button"
                          aria-pressed={ti === 0}
                          onClick={() => setTi(0)}
                        >
                          13:00
                        </button>
                        <button
                          type="button"
                          aria-pressed={ti === 1}
                          onClick={() => setTi(1)}
                        >
                          21:00
                        </button>
                      </fieldset>
                    </div>
                  )}
                </div>
              ) : (
                <div className="ticket-sheet__slot">
                  <span className="game" data-game={activeGame}>
                    {GAMES[activeGame].name}
                  </span>
                  {resolvedSlot && (
                    <span className="meta num">
                      quay {fmtTime(resolvedSlot.drawAt)} ngày{' '}
                      {resolvedSlot.date.split('-').reverse().join('/')}
                      {resolvedSlot.expectedId != null
                        ? `, kỳ ${fmtId(activeGame, resolvedSlot.expectedId)}`
                        : ''}
                    </span>
                  )}
                  {slotOverride && (
                    <span className="meta ok">
                      <Icon name="check" />
                      Đã chuyển sang đúng kỳ trên tin nhắn
                    </span>
                  )}
                  {target.kind === 'edit' ? (
                    <div className="ticket-sheet__row">
                      {activeGame === 'bingo18' ? (
                        <label className="field">
                          <span>Mã kỳ trên vé</span>
                          <input
                            className="input num"
                            inputMode="numeric"
                            value={bingoId}
                            onChange={(e) => {
                              setBingoId(e.target.value.replace(/\D/g, ''));
                              setBad('');
                            }}
                          />
                        </label>
                      ) : (
                        <label className="field">
                          <span>Ngày quay trên vé</span>
                          <input
                            className="input"
                            type="date"
                            value={drawDate}
                            onChange={(e) => {
                              setDrawDate(e.target.value);
                              setBad('');
                            }}
                          />
                          {guessedDate && guessedDate === drawDate && (
                            <span className="meta" role="status">
                              Ngày này được tính từ số kỳ. Hãy xem lại nếu
                              Vietlott có nghỉ quay, ví dụ dịp Tết.
                            </span>
                          )}
                        </label>
                      )}
                      {activeGame === 'lotto535' && (
                        <div className="field">
                          <span>Giờ quay</span>
                          <fieldset
                            className="seg"
                            aria-label="Giờ quay Lotto 5/35"
                          >
                            <button
                              type="button"
                              aria-pressed={ti === 0}
                              onClick={() => setTi(0)}
                            >
                              13:00
                            </button>
                            <button
                              type="button"
                              aria-pressed={ti === 1}
                              onClick={() => setTi(1)}
                            >
                              21:00
                            </button>
                          </fieldset>
                        </div>
                      )}
                    </div>
                  ) : (
                    activeGame === 'bingo18' && (
                      <label className="field">
                        <span>Mã kỳ trên vé</span>
                        <input
                          className="input num w-s"
                          inputMode="numeric"
                          value={bingoId}
                          placeholder={
                            target.row.slot.expectedId
                              ? String(target.row.slot.expectedId)
                              : '195377'
                          }
                          onChange={(e) =>
                            setBingoId(e.target.value.replace(/\D/g, ''))
                          }
                        />
                      </label>
                    )
                  )}
                </div>
              )}

              {smsMismatch && (
                <p className="notice is-error" role="alert">
                  <Icon name="alert" />
                  <span>
                    Tin nhắn SMS là của {smsMismatch.label}, khác kỳ đang chọn
                    {resolvedSlot
                      ? `, ${GAMES[activeGame].name}${resolvedSlot.expectedId != null ? ` kỳ ${fmtId(activeGame, resolvedSlot.expectedId)}` : ''} quay ${fmtTime(resolvedSlot.drawAt)} ngày ${resolvedSlot.date.split('-').reverse().slice(0, 2).join('/')}`
                      : ''}
                    .{' '}
                    <button
                      className="linkish"
                      type="button"
                      onClick={applySmsSlotSwitch}
                    >
                      Chuyển sang lưu đúng {smsMismatch.label}
                    </button>
                  </span>
                </p>
              )}

              {target.kind === 'slot' &&
                !slotOverride &&
                target.row.slot.released &&
                !target.late && (
                  <p className="notice" role="status">
                    <Icon name="clock" />
                    <span>
                      {activeGame === 'lotto535'
                        ? 'Kỳ này chưa đáng mua, nên chờ ngày chia giải. Nếu vẫn muốn chơi, chọn bộ số bên dưới.'
                        : 'Kỳ này chưa đáng mua vì jackpot còn nhỏ. Nếu vẫn muốn chơi, chọn bộ số bên dưới.'}
                    </span>
                  </p>
                )}

              {(() => {
                const timingMsg =
                  resolvedSlot &&
                  resolvedSlot.closeAt > now &&
                  target.kind !== 'edit' &&
                  !(target.kind === 'slot' && target.late)
                    ? slotTimingNotice(activeGame, resolvedSlot, now)
                    : null;
                return timingMsg ? (
                  <p className="notice" role="status">
                    <Icon name="clock" />
                    <span>{timingMsg}</span>
                  </p>
                ) : null;
              })()}

              {resolvedSlot && target.kind === 'free' && (
                <p className="meta ticket-sheet__slot-hint">
                  Kỳ {fmtId(activeGame, resolvedSlot.expectedId)} ·{' '}
                  {fmtTime(resolvedSlot.drawAt)}{' '}
                  {resolvedSlot.date.split('-').reverse().slice(0, 2).join('/')}
                  {suggested && !own.trim() ? (
                    <>
                      {' '}
                      · Mặc định{' '}
                      <b className="num">{pickText(suggested.pick)}</b>
                    </>
                  ) : null}
                </p>
              )}

              {existingSlotCount > 0 && (
                <p className="meta ok" role="status">
                  <Icon name="check" /> Kỳ này đã có {existingSlotCount} vé, vé
                  mới sẽ được lưu thêm.
                </p>
              )}

              {slotCandidates.length > 1 && (
                <fieldset
                  className="cand-sheet"
                  aria-label="Gợi ý bộ số cho kỳ này"
                >
                  <span className="meta">
                    Chọn một bộ số, hoặc tích nhiều ô để mua cùng lúc.
                  </span>
                  <ul className="plain cand-list">
                    {slotCandidates.map((c, idx) => {
                      const candInput = pickToInputText(c.pick);
                      const currentInput = effectiveSinglePick
                        ? pickToInputText(effectiveSinglePick)
                        : '';
                      const isSingleActive =
                        checkedCands.length < 2 &&
                        !multiPicks &&
                        currentInput === candInput;
                      const isChecked = checkedCands.includes(idx);
                      const alreadyBought = existingPickedKeys.has(candInput);
                      return (
                        <li
                          key={candInput}
                          className={`cand-item${isSingleActive || isChecked ? ' is-sel' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleCandidateCheck(idx)}
                            aria-label={`Chọn mua bộ số gợi ý ${idx + 1}`}
                          />
                          <button
                            type="button"
                            className="cand-item__btn"
                            aria-pressed={isSingleActive}
                            onClick={() => selectSingleCandidate(idx)}
                          >
                            <Balls pick={c.pick} mini />
                            <span className="meta cand-item__note">
                              {c.note}
                            </span>
                            {alreadyBought && (
                              <span className="tag">Đã mua</span>
                            )}
                            {(activeGame === 'power655' ||
                              activeGame === 'mega645' ||
                              activeGame === 'lotto535') && (
                              <span
                                className="cand-item__dilution-chip tag ok"
                                title="Bộ số tránh các mẫu đám đông để giảm rủi ro chia giải Độc đắc"
                              >
                                Ít trùng đám đông
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {checkedCands.length >= 2 && (
                    <div className="cand-sheet__foot">
                      <span className="meta">
                        Đang chọn {checkedCands.length} bộ số
                      </span>
                      <button
                        className="linkish"
                        type="button"
                        onClick={() =>
                          selectSingleCandidate(checkedCands[0] ?? 0)
                        }
                      >
                        Chỉ mua một bộ
                      </button>
                    </div>
                  )}
                </fieldset>
              )}

              {checkedCands.length >= 2 ? null : multiPicks &&
                multiPicks.length > 1 ? (
                <div className="ticket-sheet__multi">
                  <span className="meta">
                    {smsText.trim()
                      ? `Đã đọc ${multiPicks.length} bộ số từ tin nhắn`
                      : `Đang chọn ${multiPicks.length} bộ số`}
                  </span>
                  <ul className="plain ticket-sheet__lines">
                    {multiPicks.map((p, i) => (
                      <li key={`${'ABCDEF'[i] ?? i + 1}-${pickToInputText(p)}`}>
                        <span className="meta">{'ABCDEF'[i] ?? i + 1}</span>
                        <Balls pick={p} mini />
                      </li>
                    ))}
                  </ul>
                  <button
                    className="linkish"
                    type="button"
                    onClick={() => {
                      setMultiPicks(null);
                      setCheckedCands([]);
                    }}
                  >
                    Chỉ lưu bộ đầu
                  </button>
                </div>
              ) : (
                <>
                  {gameFavorites.length > 0 && (
                    <fieldset
                      className="fav-picks"
                      aria-label="Bộ số yêu thích"
                    >
                      <span className="meta">Số ruột đã lưu:</span>
                      <div className="chips plain">
                        {gameFavorites.map((f) => {
                          const inputVal = pickToInputText(f.pick);
                          const isSelected = own.trim() === inputVal.trim();
                          return (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                const anyF = parseAnyPick(activeGame, inputVal);
                                if (anyF && 'pick' in anyF) {
                                  setCheckedCands([]);
                                  syncBaoModeFromPick(activeGame, anyF.pick);
                                  setOwn(inputVal);
                                  setBad('');
                                  setFavSavedMsg('');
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

                  {isMatrixGame(activeGame) ? (
                    <>
                      {isSystemBetGame(activeGame) &&
                        !(multiPicks && multiPicks.length > 1) && (
                          <div className="field">
                            <span>Loại vé</span>
                            <fieldset
                              className="chips plain check__bao-modes"
                              aria-label="Chọn loại vé đơn hoặc vé Bao"
                            >
                              <button
                                type="button"
                                aria-pressed={baoMode === 'single'}
                                onClick={() => handleSelectBaoMode('single')}
                              >
                                {activeGame === 'lotto535'
                                  ? 'Vé đơn 5+1'
                                  : 'Vé đơn 6 số'}
                              </button>
                              {activeGame === 'lotto535' ? (
                                <>
                                  <button
                                    type="button"
                                    aria-pressed={baoMode === 'db'}
                                    onClick={() => handleSelectBaoMode('db')}
                                  >
                                    Bao ĐB
                                  </button>
                                  {[6, 7, 8, 9, 10, 12, 15].map((n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      aria-pressed={baoMode === n}
                                      onClick={() => handleSelectBaoMode(n)}
                                    >
                                      {`Bao ${n}`}
                                    </button>
                                  ))}
                                </>
                              ) : (
                                [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18].map(
                                  (n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      aria-pressed={baoMode === n}
                                      onClick={() => handleSelectBaoMode(n)}
                                    >
                                      {`Bao ${n}`}
                                    </button>
                                  ),
                                )
                              )}
                            </fieldset>
                          </div>
                        )}
                      {(activeSysPick ||
                        (baoMode !== 'single' &&
                          isSystemBetGame(activeGame))) && (
                        <p className="meta bao-explain" role="status">
                          {activeSysPick
                            ? (() => {
                                const meta = systemBetMeta(activeSysPick);
                                return `${describeBaoMode(activeGame, baoMode === 'single' ? (activeSysPick.game === 'lotto535' ? (activeSysPick.nums.length === 5 ? 'db' : activeSysPick.nums.length) : activeSysPick.bao) : baoMode, activeSysPick.game === 'lotto535' ? activeSysPick.specials.length : 1)} Đang chọn đủ ${meta.label} (${meta.combinations.toLocaleString('vi-VN')} bộ số, ${fmtMoney(meta.stake)} mỗi kỳ).`;
                              })()
                            : describeBaoMode(
                                activeGame,
                                baoMode,
                                gridSpecialCount,
                              )}
                        </p>
                      )}
                      <NumberGrid
                        game={activeGame}
                        value={own}
                        onChange={applyOwnInput}
                        collapsibleInput
                        placeholder={
                          baoMode === 'single' && fallbackSingle
                            ? pickToInputText(fallbackSingle.pick)
                            : ''
                        }
                        hintId="sheet_pick_hint"
                        primaryLimit={
                          baoMode === 'single'
                            ? undefined
                            : baoMode === 'db'
                              ? 5
                              : baoMode
                        }
                        specialLimit={
                          activeGame === 'lotto535' && baoMode !== 'single'
                            ? 12
                            : undefined
                        }
                      />
                      {ownRangeHint && (
                        <p className="meta" role="status">
                          {ownRangeHint}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <label className="field">
                        <span>
                          {fallbackSingle
                            ? `Bộ số, để trống là dùng ${pickText(fallbackSingle.pick)}`
                            : 'Bộ số trên vé'}
                        </span>
                        <input
                          className="input num"
                          inputMode="numeric"
                          value={own}
                          placeholder={
                            fallbackSingle
                              ? pickToInputText(fallbackSingle.pick)
                              : PICK_HINT[activeGame]
                          }
                          onChange={(e) => applyOwnInput(e.target.value)}
                          aria-describedby="sheet_pick_hint"
                        />
                        <span className="meta" id="sheet_pick_hint">
                          {PICK_HINT[activeGame]}
                        </span>
                      </label>
                      {ownRangeHint && (
                        <p className="meta" role="status">
                          {ownRangeHint}
                        </p>
                      )}
                    </>
                  )}
                  {multi && (
                    <div className="field">
                      <span>Mệnh giá mỗi vé</span>
                      <fieldset className="chips plain" aria-label="Mệnh giá">
                        {[1, 2, 5, 10].map((x) => (
                          <button
                            key={x}
                            type="button"
                            aria-pressed={k === x}
                            onClick={() => setK(x)}
                          >
                            {fmtMoney(x * 10_000)}
                          </button>
                        ))}
                      </fieldset>
                    </div>
                  )}

                  {/* --- Crowd Risk Warning Alert & Reassurance UI --- */}
                  {crowdRisk &&
                    (crowdRisk.level === 'low' ? (
                      <div className="crowd-reassurance-chip" role="status">
                        <Icon name="check" size={14} />
                        <span>Bộ số phân tán tốt, ít trùng đám đông</span>
                      </div>
                    ) : (
                      <div
                        className={`crowd-risk-alert is-${crowdRisk.level === 'extreme' ? 'danger' : 'warning'}`}
                        role="alert"
                        aria-live="polite"
                      >
                        <div className="crowd-risk-alert__badge">
                          <Icon name="alert" size={14} />
                          <span>
                            {crowdRisk.level === 'extreme'
                              ? 'Nguy cơ đụng hàng cực cao'
                              : 'Nguy cơ đụng hàng cao'}
                          </span>
                        </div>
                        <p className="crowd-risk-alert__summary">
                          {crowdRisk.summary} Xác suất trúng vẫn bằng mọi bộ số
                          khác.
                        </p>
                        {crowdRisk.warnings.length > 0 && (
                          <ul className="crowd-risk-alert__warnings plain">
                            {crowdRisk.warnings.map((w) => (
                              <li
                                key={w.code}
                                className={`crowd-risk-alert__item is-${w.severity}`}
                              >
                                <strong>{w.label}: </strong>
                                <span>{w.detail}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="crowd-risk-alert__rec">
                          <Icon name="sparkles" size={14} />
                          <span>{crowdRisk.recommendation}</span>
                          {target.kind !== 'edit' && (
                            <button
                              type="button"
                              className="linkish crowd-risk-alert__reroll"
                              onClick={rollAntiCrowdPick}
                            >
                              Đổi bộ ít trùng
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                  <div className="ticket-sheet__pick-tools">
                    {target.kind !== 'edit' && (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={rollAnotherRandom}
                      >
                        Đổi bộ số khác
                      </button>
                    )}
                    {effectiveSinglePick && (
                      <>
                        <button
                          type="button"
                          className="btn ghost sm"
                          aria-pressed={Boolean(matchedFav)}
                          disabled={favSaving}
                          onClick={handleSaveFavorite}
                        >
                          <Icon
                            name="star"
                            size={15}
                            filled={Boolean(matchedFav)}
                          />{' '}
                          {favSaving
                            ? 'Đang lưu…'
                            : matchedFav
                              ? 'Đã lưu yêu thích'
                              : 'Lưu số yêu thích'}
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          disabled={pickHistBusy}
                          onClick={handleCheckPickHistory}
                        >
                          {pickHistBusy
                            ? 'Đang tra…'
                            : visiblePickHist
                              ? 'Ẩn lịch sử'
                              : 'Từng về chưa?'}
                        </button>
                      </>
                    )}
                  </div>
                  {favSavedMsg && (
                    <p className="meta ok" role="status">
                      <Icon name="check" /> {favSavedMsg}
                    </p>
                  )}
                  {visiblePickHist && (
                    <p className="meta fav-item__hist" role="status">
                      {visiblePickHist.totalDraws === 0 ? (
                        'Chưa có dữ liệu kỳ quay để đối chiếu.'
                      ) : visiblePickHist.winCount === 0 ? (
                        <>
                          Trong{' '}
                          <b className="num">
                            {visiblePickHist.totalDraws.toLocaleString('vi-VN')}
                          </b>{' '}
                          kỳ đã qua: chưa trúng giải lần nào.
                        </>
                      ) : (
                        <>
                          Trong{' '}
                          <b className="num">
                            {visiblePickHist.totalDraws.toLocaleString('vi-VN')}
                          </b>{' '}
                          kỳ đã qua: trúng{' '}
                          <b className="num">{visiblePickHist.winCount}</b> lần
                          {visiblePickHist.best ? (
                            <>
                              , cao nhất <b>{visiblePickHist.best.label}</b>
                              {visiblePickHist.best.amount != null
                                ? ` (${fmtMoney(visiblePickHist.best.amount)}, kỳ ${fmtId(activeGame, visiblePickHist.best.drawId)})`
                                : ` (kỳ ${fmtId(activeGame, visiblePickHist.best.drawId)})`}
                            </>
                          ) : null}
                          .
                        </>
                      )}
                    </p>
                  )}
                </>
              )}

              <label className="field ticket-sheet__note-inline">
                <span>Ghi chú ngắn (tùy chọn)</span>
                <input
                  className="input"
                  maxLength={200}
                  placeholder="VD: Mua ở đại lý Quận 1"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            </div>

            <details
              className="more ticket-sheet__more"
              open={moreOpen || effectiveDrawCount > 1 || sheetStep === 2}
              onToggle={(e) => setMoreOpen(e.currentTarget.open)}
            >
              <summary>Tùy chọn vé: nhiều kỳ, trả tiền</summary>
              <div className="ticket-sheet__opts">
                {target.kind !== 'edit' && (
                  <div className="field ticket-sheet__draws">
                    <span>Số kỳ liên tiếp</span>
                    <fieldset
                      className="chips plain"
                      aria-label="Số kỳ liên tiếp"
                    >
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={drawCount === n}
                          onClick={() => setDrawCount(n)}
                        >
                          {n} kỳ
                        </button>
                      ))}
                    </fieldset>
                  </div>
                )}
                <div className="field">
                  <span>Trả tiền</span>
                  <div className="ticket-sheet__pay">
                    <fieldset className="seg" aria-label="Cách trả tiền">
                      <button
                        type="button"
                        aria-pressed={momo}
                        onClick={() => setMomo(true)}
                      >
                        MoMo +3%
                      </button>
                      <button
                        type="button"
                        aria-pressed={!momo}
                        onClick={() => setMomo(false)}
                      >
                        Cách khác
                      </button>
                    </fieldset>
                    {!momo && (
                      <label className="buy__k">
                        <span className="meta">Phí</span>
                        <input
                          className="input num w-s"
                          inputMode="numeric"
                          value={fee}
                          onChange={(e) =>
                            setFee(e.target.value.replace(/\D/g, ''))
                          }
                          aria-label="Phí (đ)"
                        />
                        <span className="meta">đ</span>
                      </label>
                    )}
                  </div>
                </div>
                {effectiveSinglePick && !matchedFav ? (
                  <div className="fav-save">
                    <input
                      className="input sm"
                      placeholder="Tên gợi nhớ"
                      value={favLabel}
                      onChange={(e) => setFavLabel(e.target.value)}
                      maxLength={30}
                      aria-label="Tên gợi nhớ cho bộ số yêu thích"
                    />
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={favSaving}
                      onClick={handleSaveFavorite}
                    >
                      <Icon name="star" />
                      {favSaving ? 'Đang lưu…' : 'Lưu kèm tên'}
                    </button>
                  </div>
                ) : null}
              </div>
            </details>

            {target.kind !== 'edit' && (
              <p className="meta">
                Tự mua vé trên Vietlott SMS, MoMo hoặc đại lý rồi bấm nút dưới
                đây để lưu vào sổ (nơi này không bán vé).
              </p>
            )}
            <div className="done ticket-sheet__actions">
              {bad && bad !== budgetMsg && (
                <div className="sheet-alert-stack">
                  <p className="notice is-error" role="alert">
                    <Icon name="alert" />
                    <span>{bad}</span>
                  </p>
                  {isAccidentalBao5InSingle && (
                    <div className="ocr-recovery-actions">
                      <button
                        type="button"
                        className="linkish"
                        onClick={() => {
                          setBaoMode(5);
                          setBad('');
                        }}
                      >
                        Chuyển sang Bao 5 (
                        {fmtMoney(expectedBaoStake(activeGame, 5) ?? 500_000)})
                      </button>
                    </div>
                  )}
                  {hasOcrError && lastOcrFile && (
                    <div className="ocr-recovery-actions">
                      <button
                        type="button"
                        className="linkish"
                        disabled={ocrBusy}
                        onClick={() => setCropOpen(true)}
                      >
                        Cắt vùng số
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
                        Xoay ảnh 90°
                      </button>
                      <button
                        type="button"
                        className="linkish"
                        disabled={ocrBusy}
                        onClick={() => setLiveCamOpen(true)}
                      >
                        Chụp lại
                      </button>
                    </div>
                  )}
                </div>
              )}
              {budgetExceeded && (
                <div
                  className={`budget-override${allowOverBudget ? ' is-allowed' : ''}`}
                >
                  {!allowOverBudget && (
                    <p className="notice is-error" role="alert">
                      <Icon name="alert" />
                      <span>{budgetMsg}</span>
                    </p>
                  )}
                  <label className="check-line budget-override__check">
                    <input
                      type="checkbox"
                      checked={allowOverBudget}
                      onChange={(e) => {
                        setAllowOverBudget(e.target.checked);
                        if (e.target.checked && bad === budgetMsg) setBad('');
                      }}
                    />
                    <span>Vẫn ghi vé này dù vượt mức chi tháng</span>
                  </label>
                </div>
              )}
              <button
                className="btn"
                type="submit"
                disabled={
                  busy ||
                  (budgetExceeded && !allowOverBudget) ||
                  (target.kind === 'slot' && Boolean(target.disabled))
                }
              >
                {busy ? (
                  'Đang lưu…'
                ) : budgetExceeded && !allowOverBudget ? (
                  'Cần xác nhận ở trên'
                ) : (
                  <>
                    {target.kind === 'edit'
                      ? 'Cập nhật vé'
                      : target.kind === 'free' || target.late
                        ? lineCount * effectiveDrawCount > 1
                          ? `Lưu ${lineCount * effectiveDrawCount} vé`
                          : 'Lưu vé'
                        : lineCount * effectiveDrawCount > 1
                          ? `Tôi đã mua ${lineCount * effectiveDrawCount} vé`
                          : 'Tôi đã mua'}{' '}
                    · <span className="num">{fmtMoney(totalCost)}</span>
                  </>
                )}
              </button>
              <button
                className="btn ghost"
                type="button"
                onClick={closeAndRestore}
              >
                Hủy
              </button>
            </div>
          </form>
        )}
      </dialog>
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
          onSelectFile={(file) => {
            setLiveCamOpen(false);
            void runOcrFile(file);
          }}
          onCapture={async (c) => {
            setLiveCamOpen(false);
            const capturedFile = await canvasToOcrFile(c);
            if (capturedFile) setLastOcrFile(capturedFile);
            await handleCropConfirm(c, 0);
          }}
        />
      )}
    </>
  );
}
