'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  baseSlotKey,
  buildSms9969Href,
  buy,
  buyMany,
  type Ctx,
  fmtId,
  fmtMoney,
  fmtTime,
  isMatrixGame,
  lastPaidByMomo,
  MAX_FAVORITES_PER_GAME,
  momoFee,
  nextAvailableSlotKey,
  PICK_HINT,
  parsePick,
  parsePicks,
  parseSmsDate,
  parseSmsDrawId,
  parseSmsGame,
  parseSmsStake,
  pickFor,
  pickText,
  pickToInputText,
  type Row,
  remainingBudget,
  saveFavorite,
  supabase,
  type Ticket,
  ticketsForSlot,
  updateTicket,
} from '@/lib/app';
import {
  type FocusActionType,
  type FocusSource,
  focusElement,
} from '@/lib/focus';
import type { GameCode, Pick } from '@/lib/picks';
import {
  addDays,
  bingoSlotAt,
  bingoSlotById,
  dataGameOf,
  expectedIdForSlot,
  GAMES,
  slotOf,
  vnDate,
  weekday,
} from '@/lib/schedule';
import { Balls, NumberGrid } from './balls';
import { openAuth } from './hooks';
import { Icon } from './icons';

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
      primary?: boolean;
      disabled?: boolean;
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
  const [smsText, setSmsText] = useState('');
  const [multiPicks, setMultiPicks] = useState<Pick[] | null>(null);
  const [own, setOwn] = useState('');
  const [k, setK] = useState(1);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [note, setNote] = useState('');
  const [allowOverBudget, setAllowOverBudget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState('');
  const [favSaving, setFavSaving] = useState(false);
  const [favSavedMsg, setFavSavedMsg] = useState('');
  const [favLabel, setFavLabel] = useState('');

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (!target) {
      if (dlg.open) dlg.close();
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    triggerRef.current = active && active !== document.body ? active : null;

    setSmsText('');
    setMultiPicks(null);
    setBad('');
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
      setK(Math.max(1, Math.round(t.stake / GAMES[t.game].stake)));
      const paidMomo = (t.fee ?? 0) === momoFee(t.stake) && (t.fee ?? 0) > 0;
      setMomo(paidMomo);
      setFee(String(t.fee ?? 0));
      setNote(t.note ?? '');
    } else if (target.kind === 'slot') {
      setK(1);
      setMomo(lastPaidByMomo(ctx));
      setFee('0');
      setOwn('');
      setNote('');
      setGame(target.row.game);
      setDrawDate(target.row.slot.date);
      setTi(target.row.slot.ti);
      setBingoId(
        target.row.game === 'bingo18' && target.row.slot.expectedId != null
          ? String(target.row.slot.expectedId)
          : '',
      );
    } else {
      setK(1);
      setMomo(lastPaidByMomo(ctx));
      setFee('0');
      setOwn('');
      setNote('');
      const defG = target.defaultGame ?? 'bingo18';
      setGame(defG);
      setDrawDate(today);
      setTi(1);
      const nextB = bingoSlotAt(now)?.expectedId ?? ctx.last.bingo18?.draw_id;
      setBingoId(nextB ? String(Math.max(1, nextB - 1)) : '');
    }

    if (!dlg.open) {
      dlg.showModal();
    }
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const activeGame =
    target?.kind === 'slot'
      ? target.row.game
      : target?.kind === 'edit'
        ? target.ticket.game
        : game;
  const multi = isMultiStakeGame(activeGame);
  const lineCount =
    target?.kind !== 'edit' && multiPicks && multiPicks.length > 1
      ? multiPicks.length
      : 1;
  const stakePerLine = GAMES[activeGame].stake * (multi ? k : 1);
  const feePerLine = momo ? momoFee(stakePerLine) : Number(fee) || 0;
  const totalCost = (stakePerLine + feePerLine) * lineCount;

  const resolvedSlot = useMemo(() => {
    if (!target) return null;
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
  }, [target, activeGame, bingoId, drawDate, ti, ctx.last]);

  const suggested = useMemo(() => {
    if (!target || target.kind === 'edit') return null;
    if (target.kind === 'slot')
      return { pick: target.row.pick, method: target.row.method };
    if (!resolvedSlot) return null;
    const p = pickFor(activeGame, resolvedSlot, ctx.settings, ctx.signal);
    return { pick: p.pick, method: 'Ngẫu nhiên' };
  }, [target, activeGame, resolvedSlot, ctx.settings, ctx.signal]);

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

  const activeSinglePick = useMemo(() => {
    if (own.trim()) return parsePick(activeGame, own);
    return suggested?.pick ?? null;
  }, [activeGame, own, suggested]);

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
    if (target?.kind === 'free') {
      const smsDate = parseSmsDate(raw);
      if (smsDate) {
        setDrawDate(smsDate.date);
        if (effG === 'lotto535' && smsDate.ti != null) setTi(smsDate.ti);
      }
    }
    const smsDraw = parseSmsDrawId(raw);
    if (smsDraw && (target?.kind === 'free' || effG === 'bingo18')) {
      void syncDrawFromSmsId(effG, smsDraw);
    }
  }

  function applyOwnInput(raw: string) {
    setFavSavedMsg('');
    setBad('');
    setMultiPicks(null);
    if (raw.length > 10) {
      const smsG = target?.kind === 'free' ? parseSmsGame(raw) : null;
      const effG = smsG ?? activeGame;
      if (smsG && target?.kind === 'free' && smsG !== game) {
        setGame(smsG);
      }
      applySmsMetadata(raw, effG);
      const parsedMany = parsePicks(effG, raw);
      if (parsedMany && parsedMany.length > 0) {
        if (parsedMany.length > 1 && target?.kind !== 'edit') {
          setMultiPicks(parsedMany);
        }
        setOwn(pickToInputText(parsedMany[0]));
        return;
      }
    }
    setOwn(raw);
  }

  function handleSmsPasteBox(raw: string) {
    setSmsText(raw);
    setBad('');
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
    const parsedMany = parsePicks(effG, raw);
    if (parsedMany && parsedMany.length > 0) {
      setOwn(pickToInputText(parsedMany[0]));
      setMultiPicks(
        parsedMany.length > 1 && target?.kind !== 'edit' ? parsedMany : null,
      );
    }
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
    const parsed = parsePick(activeGame, trimmed);
    if (!parsed) {
      setBad(`Số chưa đúng: cần ${PICK_HINT[activeGame]}.`);
      return;
    }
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
    } catch (e: any) {
      setBad(e.message ?? 'Không thể lưu bộ số yêu thích.');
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
      const parsed = parsePick(activeGame, own);
      if (!parsed) {
        setBad(`Số chưa đúng: cần ${PICK_HINT[activeGame]}.`);
        return;
      }
      const old = target.ticket;
      const baseChanged =
        baseSlotKey(old.draw_key) !== baseSlotKey(resolvedSlot.key);
      const otherTickets = ctx.tickets.filter((x) => x.id !== old.id);
      const nextKey = baseChanged
        ? nextAvailableSlotKey(otherTickets, activeGame, resolvedSlot.key)
        : old.draw_key;
      setBusy(true);
      setBad('');
      try {
        await updateTicket(old.id, {
          pick: parsed,
          method: 'Tự chọn',
          stake: stakePerLine,
          fee: feePerLine,
          note: note.trim() || null,
          draw_id: resolvedSlot.expectedId ?? null,
          draw_date: resolvedSlot.date,
          draw_ti: resolvedSlot.ti,
          draw_key: nextKey,
          draw_at: new Date(resolvedSlot.drawAt).toISOString(),
        });
        onSaved();
        closeAndRestore();
      } catch (err: any) {
        setBad(err.message ?? 'Không cập nhật được vé.');
      } finally {
        setBusy(false);
      }
      return;
    }

    const picksToSave: { pick: Pick; method: string; key: string }[] = [];
    const workingTickets: { game: GameCode; draw_key: string }[] = [
      ...ctx.tickets.map((t) => ({ game: t.game, draw_key: t.draw_key })),
    ];
    const allocKey = () => {
      const key = nextAvailableSlotKey(
        workingTickets,
        activeGame,
        resolvedSlot.key,
      );
      workingTickets.push({ game: activeGame, draw_key: key });
      return key;
    };

    if (multiPicks && multiPicks.length > 1) {
      for (const p of multiPicks) {
        picksToSave.push({ pick: p, method: 'Tự chọn', key: allocKey() });
      }
    } else if (own.trim()) {
      const parsed = parsePick(activeGame, own);
      if (!parsed) {
        setBad(`Số chưa đúng: cần ${PICK_HINT[activeGame]}.`);
        return;
      }
      picksToSave.push({
        pick: parsed,
        method: 'Tự chọn',
        key: allocKey(),
      });
    } else if (suggested) {
      picksToSave.push({
        pick: suggested.pick,
        method: suggested.method,
        key: allocKey(),
      });
    } else {
      setBad('Vui lòng nhập bộ số trên vé.');
      return;
    }

    setBad('');

    if (target.kind === 'slot' && act && picksToSave.length === 1) {
      const item = picksToSave[0];
      const targetSlot = { ...resolvedSlot, key: item.key };
      const slotId = `${activeGame}_${resolvedSlot.key}`;
      if (setActiveSlot) setActiveSlot(slotId);
      const newTicket: Ticket = {
        id: `${activeGame}_${item.key}_${ctx.user.id}`,
        game: activeGame,
        draw_key: item.key,
        draw_date: resolvedSlot.date,
        draw_ti: resolvedSlot.ti,
        draw_id: resolvedSlot.expectedId ?? null,
        draw_at: new Date(resolvedSlot.drawAt).toISOString(),
        pick: item.pick,
        method: item.method,
        stake: stakePerLine,
        fee: feePerLine,
        confirmed_at: new Date().toISOString(),
        actual_won: null,
        note: note.trim() || null,
      };
      closeAndRestore();
      act(
        slotId,
        async () => {
          await buy(
            ctx.user!.id,
            {
              game: activeGame,
              slot: targetSlot,
              pick: item.pick,
              method: item.method,
              stake: stakePerLine,
              note,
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
    try {
      await buyMany(
        ctx.user.id,
        picksToSave.map((x) => ({
          game: activeGame,
          slot: { ...resolvedSlot, key: x.key },
          pick: x.pick,
          method: x.method,
          stake: stakePerLine,
          note,
        })),
        () => feePerLine,
      );
      onSaved();
      closeAndRestore();
    } catch (err: any) {
      setBad(err.message ?? 'Không lưu được vé.');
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
    <dialog
      ref={dlgRef}
      className="modal ticket-sheet"
      aria-labelledby="ticket-sheet-h"
      onClose={() => onClose()}
      onCancel={() => closeAndRestore()}
    >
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

          {target.kind === 'free' ? (
            <>
              <label className="field">
                <span>Dán nhanh tin nhắn SMS Vietlott (không bắt buộc)</span>
                <textarea
                  className="input num ticket-sheet__sms"
                  rows={2}
                  value={smsText}
                  placeholder="Dán tin nhắn SMS để tự điền trò chơi, kỳ quay, mệnh giá và các dãy số…"
                  onChange={(e) => handleSmsPasteBox(e.target.value)}
                />
              </label>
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
                  </label>
                )}
                {activeGame === 'lotto535' && (
                  <div className="field">
                    <span>Giờ quay</span>
                    <div
                      className="seg"
                      role="group"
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
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : target.kind === 'edit' ? (
            <div className="ticket-sheet__slot">
              <span className="game" data-game={activeGame}>
                {GAMES[activeGame].name}
              </span>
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
                  </label>
                )}
                {activeGame === 'lotto535' && (
                  <div className="field">
                    <span>Giờ quay</span>
                    <div
                      className="seg"
                      role="group"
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
                    </div>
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
              {activeGame === 'bingo18' && (
                <label
                  className="field"
                  style={{ marginTop: 'var(--space-2xs)' }}
                >
                  <span>Mã kỳ trên vé / SMS (sửa nếu mua lệch kỳ 6 phút)</span>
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
            </div>
          )}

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

          {multiPicks && multiPicks.length > 1 ? (
            <div className="ticket-sheet__multi">
              <span className="tag ok">
                Đã nhận diện {multiPicks.length} dãy số từ SMS
              </span>
              <ul className="plain ticket-sheet__lines">
                {multiPicks.map((p, i) => (
                  <li key={i}>
                    <span className="meta">Dãy {'ABCDEF'[i] ?? i + 1}</span>
                    <Balls pick={p} mini />
                  </li>
                ))}
              </ul>
              <button
                className="linkish"
                type="button"
                onClick={() => setMultiPicks(null)}
              >
                Chỉ lưu 1 dãy đầu / sửa tay
              </button>
            </div>
          ) : (
            <>
              {gameFavorites.length > 0 && (
                <div
                  className="fav-picks"
                  role="group"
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
                            if (parsePick(activeGame, inputVal)) {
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
                </div>
              )}

              {isMatrixGame(activeGame) ? (
                <NumberGrid
                  game={activeGame}
                  value={own}
                  onChange={applyOwnInput}
                  placeholder={suggested ? pickToInputText(suggested.pick) : ''}
                  hintId="sheet_pick_hint"
                />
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

              {activeSinglePick &&
                resolvedSlot &&
                resolvedSlot.closeAt > now &&
                target.kind !== 'edit' && (
                  <p className="meta">
                    <a
                      className="linkish"
                      href={buildSms9969Href(
                        activeGame,
                        activeSinglePick,
                        stakePerLine,
                      )}
                    >
                      Soạn nhanh tin nhắn SMS 9969 cho bộ số này →
                    </a>
                  </p>
                )}
            </>
          )}

          <div className="ticket-sheet__pay">
            {multi && (
              <div className="seg" role="group" aria-label="Mệnh giá">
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
              </div>
            )}
            <div className="seg" role="group" aria-label="Cách trả tiền">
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
            </div>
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

          <label className="field">
            <span>Ghi chú (không bắt buộc)</span>
            <input
              className="input"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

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
                        ? lineCount > 1
                          ? `Lưu ${lineCount} vé`
                          : 'Lưu vào Sổ vé'
                        : target.late
                          ? 'Lưu vé đã mua'
                          : lineCount > 1
                            ? `Tôi đã mua ${lineCount} vé`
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
  );
}
