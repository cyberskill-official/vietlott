'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  PICK_HINT,
  parsePick,
  parsePicks,
  parseSmsDrawId,
  parseSmsGame,
  pickFor,
  pickText,
  pickToInputText,
  type Row,
  remainingBudget,
  saveFavorite,
  supabase,
  type Ticket,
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

    setK(1);
    setMomo(lastPaidByMomo(ctx));
    setFee('0');
    setOwn('');
    setSmsText('');
    setMultiPicks(null);
    setNote('');
    setBad('');
    setFavSavedMsg('');
    setFavLabel('');

    if (target.kind === 'slot') {
      setGame(target.row.game);
      setDrawDate(target.row.slot.date);
      setTi(target.row.slot.ti);
      setBingoId(
        target.row.game === 'bingo18' && target.row.slot.expectedId != null
          ? String(target.row.slot.expectedId)
          : '',
      );
    } else {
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

  const activeGame = target?.kind === 'slot' ? target.row.game : game;
  const multi =
    activeGame === 'max3d' ||
    activeGame === 'max3dplus' ||
    activeGame === 'max3dpro' ||
    activeGame === 'bingo18';
  const lineCount = multiPicks && multiPicks.length > 1 ? multiPicks.length : 1;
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
    if (!target) return null;
    if (target.kind === 'slot')
      return { pick: target.row.pick, method: target.row.method };
    if (!resolvedSlot) return null;
    const p = pickFor(activeGame, resolvedSlot, ctx.settings, ctx.signal);
    return { pick: p.pick, method: 'Ngẫu nhiên' };
  }, [target, activeGame, resolvedSlot, ctx.settings, ctx.signal]);

  const ym = (resolvedSlot?.date ?? today).slice(0, 7);
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`
    : '';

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
      const smsDraw = parseSmsDrawId(raw);
      if (smsDraw) {
        void syncDrawFromSmsId(effG, smsDraw);
      }
      const parsedMany = parsePicks(effG, raw);
      if (parsedMany && parsedMany.length > 0) {
        if (parsedMany.length > 1 && target?.kind === 'free') {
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
    const effG = smsG ?? activeGame;
    if (smsG && target?.kind === 'free' && smsG !== game) {
      setGame(smsG);
    }
    const smsDraw = parseSmsDrawId(raw);
    if (smsDraw) {
      void syncDrawFromSmsId(effG, smsDraw);
    }
    const parsedMany = parsePicks(effG, raw);
    if (parsedMany && parsedMany.length > 0) {
      setOwn(pickToInputText(parsedMany[0]));
      setMultiPicks(parsedMany.length > 1 ? parsedMany : null);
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
    if (budgetExceeded) {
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
      resolvedSlot.drawAt <= nowMs - 30 * 86400_000 ||
      resolvedSlot.drawAt >= nowMs + 45 * 86400_000
    ) {
      setBad('Chỉ lưu được vé trong vòng 30 ngày gần đây.');
      return;
    }

    if (
      target.kind === 'free' &&
      (!multiPicks || multiPicks.length <= 1) &&
      ctx.tickets.some(
        (t) => t.game === activeGame && t.draw_key === resolvedSlot.key,
      )
    ) {
      setBad('Kỳ quay này đã có vé trong Sổ vé của bạn.');
      return;
    }

    const picksToSave: { pick: Pick; method: string; key: string }[] = [];
    if (target.kind === 'free' && multiPicks && multiPicks.length > 1) {
      multiPicks.forEach((p, idx) => {
        const key =
          idx === 0 &&
          !ctx.tickets.some(
            (t) => t.game === activeGame && t.draw_key === resolvedSlot.key,
          )
            ? resolvedSlot.key
            : `${resolvedSlot.key}_m${idx + 1}_${nowMs % 10000}`;
        picksToSave.push({ pick: p, method: 'Tự chọn', key });
      });
    } else if (own.trim()) {
      const parsed = parsePick(activeGame, own);
      if (!parsed) {
        setBad(`Số chưa đúng: cần ${PICK_HINT[activeGame]}.`);
        return;
      }
      picksToSave.push({
        pick: parsed,
        method: 'Tự chọn',
        key: resolvedSlot.key,
      });
    } else if (suggested) {
      picksToSave.push({
        pick: suggested.pick,
        method: suggested.method,
        key: resolvedSlot.key,
      });
    } else {
      setBad('Vui lòng nhập bộ số trên vé.');
      return;
    }

    setBad('');

    if (target.kind === 'slot' && act && picksToSave.length === 1) {
      const item = picksToSave[0];
      const slotId = `${activeGame}_${resolvedSlot.key}`;
      if (setActiveSlot) setActiveSlot(slotId);
      const newTicket: Ticket = {
        id: `${slotId}_${ctx.user.id}`,
        game: activeGame,
        draw_key: resolvedSlot.key,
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
              slot: resolvedSlot,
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
    target?.kind === 'free'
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
                  placeholder="Dán tin nhắn SMS để tự điền trò chơi, kỳ quay và các dãy số…"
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
                  placeholder={
                    suggested
                      ? 'bet' in suggested.pick
                        ? String(suggested.pick.bet.num)
                        : pickText(suggested.pick)
                      : ''
                  }
                  hintId="sheet_pick_hint"
                />
              ) : (
                <label className="field">
                  <span>
                    Bộ số tự chọn (để trống nếu dùng số gợi ý
                    {suggested ? ` ${pickText(suggested.pick)}` : ''})
                  </span>
                  <input
                    className="input num"
                    value={own}
                    placeholder={
                      suggested
                        ? 'bet' in suggested.pick
                          ? String(suggested.pick.bet.num)
                          : pickText(suggested.pick)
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

          {(bad || budgetMsg) && (
            <p className="notice is-error" role="alert">
              <Icon name="alert" />
              <span>{bad || budgetMsg}</span>
            </p>
          )}

          <div className="done ticket-sheet__actions">
            <button
              className="btn"
              type="submit"
              disabled={
                busy ||
                budgetExceeded ||
                (target.kind === 'slot' && Boolean(target.disabled))
              }
            >
              {busy
                ? 'Đang lưu…'
                : `${
                    target.kind === 'free'
                      ? lineCount > 1
                        ? `Lưu ${lineCount} vé`
                        : 'Lưu vào Sổ vé'
                      : target.late
                        ? 'Lưu vé đã mua'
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
