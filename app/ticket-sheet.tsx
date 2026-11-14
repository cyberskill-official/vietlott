'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BINGO_SAFE_LEAD_MS,
  baseSlotKey,
  buy,
  buyMany,
  type Ctx,
  consecutiveSlots,
  detectSmsSlotMismatch,
  FAMILY_TAGS,
  fmtId,
  fmtMoney,
  fmtTime,
  formatGridSelection,
  hasFamilyTag,
  isMatrixGame,
  isSystemBetGame,
  lastPaidByMomo,
  MAX_FAVORITES_PER_GAME,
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
  type Row,
  remainingBudget,
  saveFavorite,
  slotFromDrawId,
  slotTimingNotice,
  supabase,
  systemBetMeta,
  type Ticket,
  ticketsForSlot,
  toggleFamilyTag,
  toSystemPick,
  updateTicket,
} from '@/lib/app';
import {
  type FocusActionType,
  type FocusSource,
  focusElement,
} from '@/lib/focus';
import {
  clampGroupMembers,
  formatGroupNote,
  parseGroupNote,
  splitGroupMoney,
} from '@/lib/group';
import {
  type OcrRotation,
  type OcrScanResult,
  scanTicketCanvas,
  scanTicketImage,
} from '@/lib/ocr';
import { enqueueOutbox } from '@/lib/outbox';
import { derivePick, type GameCode, type Pick } from '@/lib/picks';
import {
  addDays,
  bingoSlotAt,
  bingoSlotById,
  dataGameOf,
  expectedIdForSlot,
  GAMES,
  type Slot,
  slotOf,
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
  'max3dplus',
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
  const maxDate = addDays(today, 1);

  const [game, setGame] = useState<GameCode>('bingo18');
  const [drawDate, setDrawDate] = useState(today);
  const [ti, setTi] = useState(1);
  const [bingoId, setBingoId] = useState('');
  const [slotOverride, setSlotOverride] = useState<{
    game: GameCode;
    slot: Slot;
  } | null>(null);
  const [smsText, setSmsText] = useState('');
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
  const [groupOn, setGroupOn] = useState(false);
  const [groupMembers, setGroupMembers] = useState(4);
  const [groupName, setGroupName] = useState('');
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
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    triggerRef.current = active && active !== document.body ? active : null;

    setSlotOverride(null);
    setSmsText('');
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
      setGroupOn(Boolean(parsedNote.group));
      setGroupMembers(parsedNote.group?.members ?? 4);
      setGroupName(parsedNote.group?.name ?? '');
      setNote(parsedNote.cleanNote);
    } else if (target.kind === 'slot') {
      setK(1);
      setMomo(lastPaidByMomo(latestCtx));
      setFee('0');
      setNote('');
      setGroupOn(false);
      setGroupMembers(4);
      setGroupName('');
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
        if (cands.length > 0) setCheckedCands([0]);
      }
    } else {
      setK(1);
      setMomo(lastPaidByMomo(latestCtx));
      setFee('0');
      setOwn('');
      setNote('');
      setGroupOn(false);
      setGroupMembers(4);
      setGroupName('');
      const defG = target.defaultGame ?? 'bingo18';
      setGame(defG);
      setDrawDate(latestToday);
      setTi(1);
      const liveB =
        bingoSlotAt(latestNow, BINGO_SAFE_LEAD_MS)?.expectedId ??
        bingoSlotAt(latestNow)?.expectedId;
      const lastB = latestCtx.last.bingo18?.draw_id;
      setBingoId(
        liveB != null ? String(liveB) : lastB != null ? String(lastB) : '',
      );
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
  const activeSysParsed =
    checkedCands.length < 2 &&
    !(multiPicks && multiPicks.length > 1) &&
    own.trim() &&
    isSystemBetGame(activeGame)
      ? parseSystemPick(activeGame, own)
      : null;
  const activeSysPick = activeSysParsed?.ok ? activeSysParsed.pick : null;
  const multi = isMultiStakeGame(activeGame) && !activeSysPick;
  const lineCount =
    target?.kind !== 'edit' && multiPicks && multiPicks.length > 1
      ? multiPicks.length
      : 1;
  const effectiveDrawCount = target?.kind === 'edit' ? 1 : drawCount;
  const stakePerLine = activeSysPick
    ? systemBetMeta(activeSysPick).stake
    : GAMES[activeGame].stake * (multi ? k : 1);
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

  const existingSlotCount = useMemo(() => {
    if (!resolvedSlot || target?.kind === 'edit') return 0;
    return ticketsForSlot(
      ctx.tickets,
      activeGame,
      baseSlotKey(resolvedSlot.key),
    ).length;
  }, [ctx.tickets, activeGame, resolvedSlot, target]);

  const gameFavorites =
    ctx.favorites?.filter((f) => f.game === activeGame) ?? [];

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

  const slotCandidates =
    target?.kind === 'slot' && !target.late && !slotOverride
      ? (target.row.candidates ?? [])
      : [];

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

  function rollAnotherRandom() {
    const seq = rerollSeq + 1;
    setRerollSeq(seq);
    const seed = `${resolvedSlot?.key ?? today}:${activeGame}:reroll:${seq}`;
    const nextPick = derivePick(activeGame, seed, {
      salt: ctx.settings.salt,
      avoidPopular: ctx.settings.avoidPopular,
    });
    setCheckedCands([]);
    setMultiPicks(null);
    setOwn(pickToInputText(nextPick));
    setBad('');
    setFavSavedMsg('');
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
        'Chưa nhận diện rõ số trên ảnh. Hãy bấm “Cắt vùng số” hoặc “Xoay ảnh 90°” nếu ảnh chụp rộng/ngược, hoặc nhập/dán SMS.',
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
    const rotNote = effectiveRot ? ` (xoay ${effectiveRot}°)` : '';
    const countNote = scan.drawCount > 1 ? ` · ${scan.drawCount} kỳ` : '';
    setOcrMsg(
      `Đã đọc ${scan.picks.length} dãy ${GAMES[nextGame].name}${scan.drawId != null ? ` · kỳ #${scan.drawId}` : ''}${countNote}${rotNote} — kiểm tra lại số trước khi lưu.`,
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
    const trimmed = own.trim();
    if (!trimmed) {
      setBad('Vui lòng nhập bộ số trước khi lưu.');
      return;
    }
    const anyFav = parseAnyPick(activeGame, trimmed);
    if (!anyFav || 'err' in anyFav) {
      setBad(
        anyFav && 'err' in anyFav
          ? anyFav.err
          : `Số chưa đúng: cần ${PICK_HINT[activeGame]}.`,
      );
      return;
    }
    const parsed = anyFav.pick;
    if (gameFavorites.length >= MAX_FAVORITES_PER_GAME) {
      setBad(
        `Mỗi trò chỉ được lưu tối đa ${MAX_FAVORITES_PER_GAME} bộ số yêu thích.`,
      );
      return;
    }
    setFavSaving(true);
    setBad('');
    try {
      await saveFavorite(
        ctx.user.id,
        activeGame,
        parsed,
        favLabel.trim() || null,
      );
      setFavSavedMsg('Đã lưu vào bộ số ruột');
      setFavLabel('');
      onSaved();
    } catch (e: unknown) {
      setBad(e instanceof Error ? e.message : 'Không thể lưu bộ số yêu thích.');
    } finally {
      setFavSaving(false);
    }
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
        setBad('Nhập mã kỳ Bingo18 in trên vé hoặc trong tin nhắn SMS.');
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
      const anyEdited = parseAnyPick(activeGame, own);
      if (!anyEdited || 'err' in anyEdited) {
        setBad(
          anyEdited && 'err' in anyEdited
            ? anyEdited.err
            : `Số chưa đúng: cần ${PICK_HINT[activeGame]}.`,
        );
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
      const finalNote = formatGroupNote(
        groupOn
          ? { members: clampGroupMembers(groupMembers), name: groupName }
          : null,
        note,
      );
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
        setBad(err instanceof Error ? err.message : 'Không cập nhật được vé.');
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
    } else if (own.trim()) {
      const anyInput = parseAnyPick(activeGame, own);
      if (!anyInput || 'err' in anyInput) {
        setBad(
          anyInput && 'err' in anyInput
            ? anyInput.err
            : `Số chưa đúng: cần ${PICK_HINT[activeGame]}.`,
        );
        return;
      }
      basePicks.push({
        pick: anyInput.pick,
        method: anyInput.system
          ? 'Tự chọn'
          : methodOfPick(anyInput.pick, 'Tự chọn'),
        stake: anyInput.system ? anyInput.stake : stakePerLine,
      });
    } else if (suggested) {
      basePicks.push({
        pick: suggested.pick,
        method: suggested.method,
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
    const itemsToSave: {
      game: GameCode;
      slot: Slot;
      pick: Pick;
      method: string;
      stake: number;
      note?: string;
    }[] = [];
    const finalNote = formatGroupNote(
      groupOn
        ? { members: clampGroupMembers(groupMembers), name: groupName }
        : null,
      note,
    );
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
      const isOfflineAct =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOfflineAct) {
        enqueueOutbox({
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
        onSaved();
        closeAndRestore();
        return;
      }
      closeAndRestore();
      act(
        slotId,
        async () => {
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
        },
        {
          apply: (tickets) => [newTicket, ...tickets],
          slotId,
          source: target.primary ? 'next' : 'row',
          action: 'buy',
          announcement: `Đã ghi nhận mua vé ${GAMES[activeGame].name}`,
        },
      );
      return;
    }

    setBusy(true);
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      enqueueOutbox({
        id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'buyMany',
        userId: user.id,
        payload: itemsToSave.map((item) => {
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
        }),
        createdAt: Date.now(),
      });
      setBusy(false);
      onSaved();
      closeAndRestore();
      return;
    }

    try {
      await buyMany(user.id, itemsToSave, () => feePerLine);
      onSaved();
      closeAndRestore();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const isNet =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        /failed to fetch|network|offline|abort|connection/i.test(errMsg);
      if (isNet) {
        enqueueOutbox({
          id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: 'buyMany',
          userId: user.id,
          payload: itemsToSave.map((item) => {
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
          }),
          createdAt: Date.now(),
        });
        onSaved();
        closeAndRestore();
        return;
      }
      setBad(err instanceof Error ? err.message : 'Không lưu được vé.');
    } finally {
      setBusy(false);
    }
  }

  const title =
    target?.kind === 'edit'
      ? 'Sửa thông tin vé đã ghi'
      : target?.kind === 'free'
        ? 'Ghi vé đã mua / Dán SMS'
        : target?.late
          ? 'Ghi bù vé đã mua'
          : 'Đổi số & Chi tiết vé';

  return (
    <>
      <dialog
        ref={dlgRef}
        className="modal ticket-sheet"
        aria-labelledby="ticket-sheet-h"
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

            <div className="ticket-sheet__scan">
              <button
                type="button"
                className="btn ghost sm"
                disabled={ocrBusy}
                onClick={() => setLiveCamOpen(true)}
              >
                <Icon name="camera" />
                <span>Mở máy ảnh</span>
              </button>
              <label className="btn ghost sm">
                <Icon name="camera" />
                <span>
                  {ocrBusy ? 'Đang đọc ảnh…' : 'Quét ảnh vé / màn hình'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  disabled={ocrBusy}
                  onChange={handleOcrFile}
                  aria-label="Quét ảnh vé hoặc ảnh chụp màn hình"
                />
              </label>
              {lastOcrFile && (
                <>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={ocrBusy}
                    onClick={() => setCropOpen(true)}
                  >
                    <Icon name="crop" />
                    <span>Cắt vùng số</span>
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
                    <Icon name="refresh" />
                    <span>Xoay ảnh 90°</span>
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

            {target.kind === 'free' ? (
              <>
                <div className="field">
                  <div className="field__row">
                    <label htmlFor="sheet-sms-free">
                      Dán nhanh tin nhắn SMS Vietlott (không bắt buộc)
                    </label>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={async () => {
                        if (
                          typeof navigator === 'undefined' ||
                          !navigator.clipboard?.readText
                        )
                          return;
                        try {
                          const text = await navigator.clipboard.readText();
                          if (text?.trim()) handleSmsPasteBox(text.trim());
                        } catch {}
                      }}
                      title="Dán tin nhắn từ bộ nhớ tạm"
                    >
                      <Icon name="copy" size={14} /> Dán SMS / bộ nhớ tạm
                    </button>
                  </div>
                  <textarea
                    id="sheet-sms-free"
                    className="input num ticket-sheet__sms"
                    rows={2}
                    value={smsText}
                    placeholder="Dán tin nhắn SMS để tự điền trò chơi, kỳ quay, mệnh giá và các dãy số…"
                    onChange={(e) => handleSmsPasteBox(e.target.value)}
                  />
                  {smsBadText.trim().length >= 6 && smsBadText === smsText && (
                    <p className="notice is-error" role="alert">
                      <Icon name="alert" />
                      <span>
                        Không đọc được tin nhắn này. Hãy dán nguyên tin nhắn
                        Vietlott, hoặc tự chọn số bên dưới.
                      </span>
                    </p>
                  )}
                </div>
                <div className="ticket-sheet__row">
                  <label className="field">
                    <span>Trò chơi</span>
                    <select
                      className="input"
                      value={game}
                      onChange={(e) => {
                        setGame(e.target.value as GameCode);
                        setOwn('');
                        setMultiPicks(null);
                        setBaoMode('single');
                        setBad('');
                      }}
                    >
                      {TICKET_GAMES.map((g) => (
                        <option key={g} value={g}>
                          {GAMES[g].name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {activeGame === 'bingo18' ? (
                    <label className="field">
                      <span>Mã kỳ trên vé / SMS</span>
                      <input
                        className="input num"
                        inputMode="numeric"
                        value={bingoId}
                        placeholder="VD: 195376"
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
                          có nghỉ quay (ví dụ dịp Tết).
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
              </>
            ) : target.kind === 'edit' ? (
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
                <div
                  className="ticket-sheet__row"
                  style={{ marginTop: 'var(--space-2xs)' }}
                >
                  {activeGame === 'bingo18' ? (
                    <label className="field">
                      <span>Mã kỳ trên vé / SMS</span>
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
                          Ngày này được tính từ số kỳ. Hãy xem lại nếu Vietlott
                          có nghỉ quay (ví dụ dịp Tết).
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
                  <span
                    className="tag ok"
                    style={{ marginTop: 'var(--space-2xs)' }}
                  >
                    Đã chuyển sang lưu đúng kỳ trên SMS
                  </span>
                )}
                {activeGame === 'bingo18' && (
                  <label
                    className="field"
                    style={{ marginTop: 'var(--space-2xs)' }}
                  >
                    <span>
                      Mã kỳ trên vé / SMS (sửa nếu mua lệch kỳ 6 phút)
                    </span>
                    <input
                      className="input num w-s"
                      inputMode="numeric"
                      value={bingoId}
                      placeholder={
                        target.row.slot.expectedId
                          ? String(target.row.slot.expectedId)
                          : 'VD: 195377'
                      }
                      onChange={(e) =>
                        setBingoId(e.target.value.replace(/\D/g, ''))
                      }
                    />
                  </label>
                )}
                <details
                  className="more"
                  open={Boolean(target.late || target.openSms || smsText)}
                  style={{ marginTop: 'var(--space-2xs)' }}
                >
                  <summary>
                    Dán SMS Vietlott đã mua để tự điền số & kiểm tra kỳ
                  </summary>
                  <div
                    className="field"
                    style={{ marginTop: 'var(--space-2xs)' }}
                  >
                    <div className="field__row">
                      <span className="meta">
                        Nội dung SMS (9969 / MoMo / ZaloPay)
                      </span>
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={async () => {
                          if (
                            typeof navigator === 'undefined' ||
                            !navigator.clipboard?.readText
                          )
                            return;
                          try {
                            const text = await navigator.clipboard.readText();
                            if (text?.trim()) handleSmsPasteBox(text.trim());
                          } catch {}
                        }}
                        title="Dán tin nhắn từ bộ nhớ tạm"
                      >
                        <Icon name="copy" size={14} /> Dán SMS / bộ nhớ tạm
                      </button>
                    </div>
                    <textarea
                      className="input num ticket-sheet__sms"
                      rows={2}
                      value={smsText}
                      placeholder="Dán tin nhắn SMS (9969 / MoMo) để tự điền bộ số và kiểm tra đúng kỳ quay…"
                      onChange={(e) => handleSmsPasteBox(e.target.value)}
                    />
                    {smsBadText.trim().length >= 6 &&
                      smsBadText === smsText && (
                        <p className="notice is-error" role="alert">
                          <Icon name="alert" />
                          <span>
                            Không đọc được tin nhắn này. Hãy dán nguyên tin nhắn
                            Vietlott, hoặc tự chọn số bên dưới.
                          </span>
                        </p>
                      )}
                  </div>
                </details>
              </div>
            )}

            {smsMismatch && (
              <p className="notice is-error" role="alert">
                <Icon name="alert" />
                <span>
                  <b>Khác kỳ quay!</b> Tin nhắn SMS là của{' '}
                  <b>{smsMismatch.label}</b>, khác với kỳ đang chọn
                  {resolvedSlot
                    ? ` (${GAMES[activeGame].name}${resolvedSlot.expectedId != null ? ` kỳ ${fmtId(activeGame, resolvedSlot.expectedId)}` : ''} · ${fmtTime(resolvedSlot.drawAt)} ngày ${resolvedSlot.date.split('-').reverse().slice(0, 2).join('/')})`
                    : ''}
                  .{' '}
                  <button
                    className="linkish"
                    type="button"
                    onClick={applySmsSlotSwitch}
                  >
                    Chuyển sang lưu đúng {smsMismatch.label} →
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
                      ? 'Kỳ Lotto 5/35 này đang đánh dấu “Chưa đáng mua” (Jackpot chưa vượt mốc 12 tỷ để mở kỳ Chia giải, là kỳ nhận lại gần đủ tiền vé). Nếu vẫn muốn chơi, bạn có thể chọn 1 hoặc nhiều dãy gợi ý bên dưới.'
                      : `Kỳ ${GAMES[activeGame].name} này đang đánh dấu “Chưa đáng mua” do Jackpot chưa đạt ngưỡng kỳ vọng. Bạn vẫn có thể chọn 1 hoặc nhiều dãy gợi ý bên dưới để mua.`}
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
              <p className="meta">
                Kỳ {fmtId(activeGame, resolvedSlot.expectedId)}, quay{' '}
                {fmtTime(resolvedSlot.drawAt)} ngày{' '}
                {resolvedSlot.date.split('-').reverse().join('/')}
                {suggested && !own.trim() ? (
                  <>
                    {' · '}để trống ô số sẽ lưu số gợi ý{' '}
                    <b>{pickText(suggested.pick)}</b>
                  </>
                ) : null}
              </p>
            )}

            {existingSlotCount > 0 && (
              <p className="meta ok" role="status">
                <Icon name="check" /> Đã có {existingSlotCount} vé ở kỳ này — vé
                mới sẽ được lưu thêm (#{existingSlotCount + 1}).
              </p>
            )}

            {slotCandidates.length > 1 && (
              <fieldset
                className="cand-sheet"
                aria-label="Gợi ý bộ số cho kỳ này"
              >
                <div className="cand-sheet__head">
                  <span className="cand-sheet__title">
                    Gợi ý tối ưu cho kỳ này ({slotCandidates.length} dãy)
                  </span>
                  <span className="meta">
                    Chạm để chọn 1 dãy hoặc tích chọn nhiều dãy mua cùng lúc
                  </span>
                </div>
                <ul className="plain cand-list">
                  {slotCandidates.map((c, idx) => {
                    const candInput = pickToInputText(c.pick);
                    const currentInput = own.trim()
                      ? own.trim()
                      : suggested
                        ? pickToInputText(suggested.pick)
                        : '';
                    const isSingleActive =
                      checkedCands.length < 2 &&
                      !multiPicks &&
                      currentInput === candInput;
                    const isChecked = checkedCands.includes(idx);
                    return (
                      <li
                        key={candInput}
                        className={`cand-item${isSingleActive || isChecked ? ' is-sel' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCandidateCheck(idx)}
                          aria-label={`Chọn mua dãy gợi ý ${idx + 1}`}
                        />
                        <button
                          type="button"
                          className="cand-item__btn"
                          aria-pressed={isSingleActive}
                          onClick={() => selectSingleCandidate(idx)}
                        >
                          <span className="cand-item__idx num">#{idx + 1}</span>
                          <Balls pick={c.pick} mini />
                          <span className="meta cand-item__note">{c.note}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {checkedCands.length >= 2 && (
                  <div className="cand-sheet__foot">
                    <span className="tag ok">
                      Đang chọn mua cùng lúc {checkedCands.length} dãy gợi ý
                    </span>
                    <button
                      className="linkish"
                      type="button"
                      onClick={() =>
                        selectSingleCandidate(checkedCands[0] ?? 0)
                      }
                    >
                      Chỉ mua 1 dãy / tự chỉnh tay
                    </button>
                  </div>
                )}
              </fieldset>
            )}

            {checkedCands.length >= 2 ? null : multiPicks &&
              multiPicks.length > 1 ? (
              <div className="ticket-sheet__multi">
                <span className="tag ok">
                  {smsText.trim()
                    ? `Đã nhận diện ${multiPicks.length} dãy số từ SMS`
                    : `Đang chọn ${multiPicks.length} dãy số để mua cùng lúc`}
                </span>
                <ul className="plain ticket-sheet__lines">
                  {multiPicks.map((p, i) => (
                    <li key={`${'ABCDEF'[i] ?? i + 1}-${pickToInputText(p)}`}>
                      <span className="meta">Dãy {'ABCDEF'[i] ?? i + 1}</span>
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
                  Chỉ lưu 1 dãy đầu / sửa tay
                </button>
              </div>
            ) : (
              <>
                {gameFavorites.length > 0 && (
                  <fieldset className="fav-picks" aria-label="Bộ số yêu thích">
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
                    {isSystemBetGame(activeGame) && (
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
                            ? 'Vé đơn (5+1)'
                            : 'Vé đơn (6 số)'}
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
                          [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18].map((n) => (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={baoMode === n}
                              onClick={() => handleSelectBaoMode(n)}
                            >
                              {`Bao ${n}`}
                            </button>
                          ))
                        )}
                      </fieldset>
                    )}
                    {isSystemBetGame(activeGame) && (
                      <p className="meta">
                        Vé Bao: chọn nhiều số hơn (hoặc ít hơn) một vé thường,
                        máy tự ghép thành mọi bộ số có thể và tính tiền theo số
                        bộ.
                      </p>
                    )}
                    {activeSysPick && (
                      <p className="meta" role="status">
                        {(() => {
                          const meta = systemBetMeta(activeSysPick);
                          return `Đang chọn ${meta.label} · ${meta.combinations.toLocaleString('vi-VN')} bộ vé đơn · ${fmtMoney(meta.stake)}/kỳ`;
                        })()}
                      </p>
                    )}
                    <NumberGrid
                      game={activeGame}
                      value={own}
                      onChange={applyOwnInput}
                      placeholder={
                        suggested ? pickToInputText(suggested.pick) : ''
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
                  </>
                ) : (
                  <label className="field">
                    <span>
                      Bộ số tự chọn (
                      {suggested
                        ? `để trống nếu dùng số gợi ý ${pickText(suggested.pick)}`
                        : 'nhập bộ số trên vé'}
                      )
                    </span>
                    <input
                      className="input num"
                      inputMode="numeric"
                      value={own}
                      placeholder={
                        suggested
                          ? pickToInputText(suggested.pick)
                          : PICK_HINT[activeGame]
                      }
                      onChange={(e) => applyOwnInput(e.target.value)}
                      aria-describedby="sheet_pick_hint"
                    />
                    <span className="meta" id="sheet_pick_hint">
                      {PICK_HINT[activeGame]}
                    </span>
                  </label>
                )}

                {target.kind !== 'edit' && (
                  <div className="cand-reroll">
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={rollAnotherRandom}
                    >
                      Đổi bộ ngẫu nhiên khác
                    </button>
                    {slotCandidates.length === 1 && (
                      <span className="meta">
                        Trò giải cố định không chia thưởng — mọi bộ số có cùng
                        tỷ lệ kỳ vọng nên hệ thống gợi ý 1 bộ chuẩn.
                      </span>
                    )}
                  </div>
                )}

                {own.trim() ? (
                  <div className="fav-save">
                    <input
                      className="input sm"
                      placeholder="Tên gợi nhớ (không bắt buộc)"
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
                      {favSaving ? 'Đang lưu…' : 'Lưu số yêu thích'}
                    </button>
                    {favSavedMsg && (
                      <span className="meta ok" role="status">
                        <Icon name="check" />
                        {favSavedMsg}
                      </span>
                    )}
                  </div>
                ) : null}
              </>
            )}

            <div className="ticket-sheet__pay">
              {target.kind !== 'edit' && (
                <div className="ticket-sheet__draws">
                  <span className="meta">Mua nhiều kỳ liên tiếp</span>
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
                        {n === 1 ? '1 kỳ' : `${n} kỳ`}
                      </button>
                    ))}
                  </fieldset>
                </div>
              )}
              {multi && (
                <fieldset className="seg" aria-label="Mệnh giá">
                  {[1, 2, 5, 10].map((x) => (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={k === x}
                      onClick={() => setK(x)}
                    >
                      {x * 10}k
                    </button>
                  ))}
                </fieldset>
              )}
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
                    onChange={(e) => setFee(e.target.value.replace(/\D/g, ''))}
                    aria-label="Phí (đ)"
                  />
                  <span className="meta">đ</span>
                </label>
              )}
            </div>

            <div className="group-box">
              <div className="group-box__head">
                <button
                  type="button"
                  className="btn ghost sm"
                  aria-pressed={groupOn}
                  onClick={() => setGroupOn((v) => !v)}
                >
                  <Icon name="users" />
                  <span>
                    {groupOn
                      ? `Đang bật Mua chung (${clampGroupMembers(groupMembers)} người)`
                      : 'Mua chung nhóm bạn'}
                  </span>
                </button>
                {groupOn && (
                  <span className="meta">
                    Mỗi người góp:{' '}
                    <b className="num">
                      {fmtMoney(
                        splitGroupMoney(totalCost, 0, groupMembers).costEach,
                      )}
                    </b>
                  </span>
                )}
              </div>
              {groupOn && (
                <div className="group-pool__fields">
                  <label className="buy__k">
                    <span className="meta">Số người (2–20)</span>
                    <input
                      className="input num w-s"
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={20}
                      value={groupMembers}
                      onChange={(e) =>
                        setGroupMembers(
                          clampGroupMembers(Number(e.target.value) || 2),
                        )
                      }
                      aria-label="Số người góp mua chung"
                    />
                  </label>
                  <input
                    className="input sm"
                    type="text"
                    maxLength={30}
                    placeholder="Tên nhóm (VD: Phòng IT)"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    aria-label="Tên nhóm mua chung"
                  />
                </div>
              )}
            </div>

            <label className="field">
              <span>Ghi chú (không bắt buộc)</span>
              <input
                className="input"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>

            <div
              className="ticket-sheet__family-tags"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2xs)',
                marginTop: 'calc(-1 * var(--space-2xs))',
              }}
            >
              <span className="meta" style={{ fontSize: 'var(--text-xs)' }}>
                Nhãn người thân:
              </span>
              <fieldset
                className="chips plain family-chips"
                aria-label="Nhãn người thân"
              >
                {FAMILY_TAGS.map((tag) => {
                  const active = hasFamilyTag(note, tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setNote((prev) => toggleFamilyTag(prev, tag))
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </fieldset>
            </div>

            {(bad || (budgetMsg && !allowOverBudget)) && (
              <p className="notice is-error" role="alert">
                <Icon name="alert" />
                <span>{bad || budgetMsg}</span>
              </p>
            )}

            {budgetExceeded && (
              <label className="check meta">
                <input
                  type="checkbox"
                  checked={allowOverBudget}
                  onChange={(e) => {
                    setAllowOverBudget(e.target.checked);
                    if (e.target.checked && bad === budgetMsg) setBad('');
                  }}
                />
                <span>Vẫn ghi vé này dù vượt hạn mức tháng ({budgetMsg})</span>
              </label>
            )}

            <div className="done ticket-sheet__actions">
              <button
                className="btn"
                type="submit"
                disabled={
                  busy ||
                  (budgetExceeded && !allowOverBudget) ||
                  (target.kind === 'slot' && Boolean(target.disabled))
                }
              >
                {busy
                  ? 'Đang lưu…'
                  : target.kind === 'edit'
                    ? `Cập nhật vé (${fmtMoney(totalCost)})`
                    : `${
                        target.kind === 'free'
                          ? lineCount * effectiveDrawCount > 1
                            ? `Lưu ${lineCount * effectiveDrawCount} vé`
                            : 'Lưu vào Sổ vé'
                          : target.late
                            ? 'Lưu vé đã mua'
                            : lineCount * effectiveDrawCount > 1
                              ? `Tôi đã mua ${lineCount * effectiveDrawCount} vé`
                              : 'Tôi đã mua'
                      } (${fmtMoney(totalCost)})`}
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
          onCapture={async (c) => {
            setLiveCamOpen(false);
            await handleCropConfirm(c, 0);
          }}
        />
      )}
    </>
  );
}
