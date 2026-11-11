'use client';
import Link from 'next/link';
// Lịch chơi (was Hôm nay): the next ticket to buy, the split-day card, the month in one line, a two-week strip of days, the
// chosen day's tickets with one-tap buying. Guests get the public dashboard.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buy,
  buyMany,
  type Claim,
  type Ctx,
  claims,
  copyText,
  fmtId,
  fmtMoney,
  fmtTime,
  fmtTy,
  getAppHandoff,
  type HowToStep,
  handleAppLaunch,
  hasResult,
  howToSteps,
  isMatrixGame,
  isPaused,
  jackpotsAt,
  jackpotText,
  lastPaidByMomo,
  ledger,
  MAX_FAVORITES_PER_GAME,
  momoFee,
  monthRows,
  PICK_HINT,
  parsePick,
  parsePicks,
  parseSmsDrawId,
  pickText,
  pickToInputText,
  type Row,
  remainingBudget,
  resultOf,
  type SlotState,
  saveFavorite,
  slotState,
  spoken,
  supabase,
  type Ticket,
  todayRows,
  undo,
  undoMany,
  validatePurchase,
} from '@/lib/app';
import {
  type FocusActionType,
  type FocusSource,
  type FocusTarget,
  focusElement,
  resolveFocusTarget,
} from '@/lib/focus';
import type { GameCode, Pick } from '@/lib/picks';
import {
  breakEven,
  gameJackpotEntry,
  isTelemetryStale,
  returnFloor,
  suggestPlan,
} from '@/lib/planner';
import { afterTax } from '@/lib/prizes';
import {
  addDays,
  bingoSlotById,
  GAMES,
  pad,
  vnDate,
  vnParts,
} from '@/lib/schedule';
import { Balls, NumberGrid } from './balls';
import { Clock } from './clock';
import { Upcoming, upcoming } from './community';
import { Fireworks, shareWinCard } from './fireworks';
import { openAuth, useCtx, useNow } from './hooks';
import { Icon } from './icons';
import { per10k, ReturnBars } from './returns';
import { SpeakButton } from './speak';

const dayVN = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});
/** "Hôm nay", "Hôm qua", "Ngày mai", else the weekday and date. */
const dayLabel = (day: string, now: number) =>
  day === vnDate(now)
    ? 'Hôm nay'
    : day === addDays(vnDate(now), -1)
      ? 'Hôm qua'
      : day === addDays(vnDate(now), 1)
        ? 'Ngày mai'
        : dayVN.format(Date.parse(day));
const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
export type OptimisticUpdate = {
  apply: (tickets: Ticket[]) => Ticket[];
  slotId: string;
  source: FocusSource;
  action: FocusActionType;
  announcement?: string;
};
export type Act = (
  id: string,
  f: () => Promise<void>,
  opt?: OptimisticUpdate,
) => void;

/** How the ticket was paid: MoMo adds 3%; any other way, the fee typed in (0 by default). */
function Pay({
  momo,
  setMomo,
  fee,
  setFee,
  each,
}: {
  momo: boolean;
  setMomo: (v: boolean) => void;
  fee: string;
  setFee: (v: string) => void;
  each?: boolean;
}) {
  return (
    <div className="pay">
      <div className="seg" role="group" aria-label="Cách trả tiền">
        <button type="button" aria-pressed={momo} onClick={() => setMomo(true)}>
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
          <span className="meta">
            {each ? 'Phí mỗi vé (nếu có)' : 'Phí (nếu có)'}
          </span>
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
  );
}

/** Sao chép (to paste into MoMo or a note) and Đọc to (the phone's Vietnamese voice) for a ticket's numbers. */
function PickTools({ row }: { row: Row }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (await copyText(pickText(row.pick))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }
  return (
    <span className="picktools">
      <button
        className="iconbtn sm"
        type="button"
        onClick={copy}
        aria-label={copied ? 'Đã chép bộ số' : 'Sao chép bộ số'}
        title={copied ? 'Đã chép' : 'Sao chép bộ số'}
      >
        <Icon name={copied ? 'check' : 'copy'} />
      </button>
      <SpeakButton
        text={() => spoken(row.game, row.pick)}
        label="Đọc to bộ số"
      />
    </span>
  );
}

/** One tap records the ticket with the defaults (suggested numbers, 10.000 đ, the latest purchase's way of paying); the
 *  sliders button opens the price (Max 3D family, Bingo18), the payment, the player's own numbers and a note. */
function BuyForm({
  ctx,
  row,
  act,
  busy,
  disabled = false,
  primary,
  late = false,
  onDone,
  setActiveSlot,
  reload,
}: {
  ctx: Ctx;
  row: Row;
  act: Act;
  busy: boolean;
  disabled?: boolean;
  primary?: boolean;
  late?: boolean;
  onDone?: () => void;
  setActiveSlot?: (slotId: string) => void;
  reload?: () => void;
}) {
  const { game, slot, pick, method } = row;
  const [open, setOpen] = useState(() => Boolean(late && game === 'bingo18'));
  const [k, setK] = useState(1);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [own, setOwn] = useState('');
  const [bingoIdInput, setBingoIdInput] = useState(() =>
    game === 'bingo18' && slot.expectedId != null
      ? String(slot.expectedId)
      : '',
  );
  const [note, setNote] = useState('');
  const [bad, setBad] = useState('');
  const [favSaving, setFavSaving] = useState(false);
  const [favSavedMsg, setFavSavedMsg] = useState('');
  const [favLabel, setFavLabel] = useState('');
  const cleanBingoId = bingoIdInput.replace(/\D/g, '');
  const customBingoId =
    game === 'bingo18' && cleanBingoId ? Number(cleanBingoId) : null;
  const effectiveSlot =
    game === 'bingo18' &&
    customBingoId &&
    Number.isInteger(customBingoId) &&
    customBingoId > 0 &&
    customBingoId !== slot.expectedId
      ? bingoSlotById(customBingoId)
      : slot;
  const multi =
    game === 'max3d' ||
    game === 'max3dplus' ||
    game === 'max3dpro' ||
    game === 'bingo18';
  const stake = GAMES[game].stake * k,
    paidFee = momo ? momoFee(stake) : Number(fee) || 0;
  const ym = effectiveSlot.date.slice(0, 7);
  const totalCost = stake + paidFee;
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`
    : '';
  const handoff = getAppHandoff(game, momo);
  const gameFavorites = ctx.favorites?.filter((f) => f.game === game) ?? [];

  function applyOwnInput(raw: string) {
    setFavSavedMsg('');
    const smsDraw = raw.length > 10 ? parseSmsDrawId(raw) : null;
    const smsPicks = raw.length > 14 ? parsePicks(game, raw) : null;
    if (game === 'bingo18' && smsDraw) setBingoIdInput(String(smsDraw));
    if (smsPicks && smsPicks.length > 0) {
      setOwn(pickToInputText(smsPicks[0]));
      setBad('');
      return;
    }
    setOwn(raw);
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
    const parsed = parsePick(game, trimmed);
    if (!parsed) {
      setBad(`Số chưa đúng: cần ${PICK_HINT[game]}.`);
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
      await saveFavorite(ctx.user.id, game, parsed, favLabel.trim() || null);
      setFavSavedMsg('Đã lưu vào bộ số yêu thích');
      setFavLabel('');
      setTimeout(() => setFavSavedMsg(''), 3000);
      if (reload) reload();
    } catch (e: any) {
      setBad(e.message ?? 'Không thể lưu bộ số yêu thích.');
    } finally {
      setFavSaving(false);
    }
  }
  function submit() {
    if (disabled) return;
    if (budgetExceeded) return setBad(budgetMsg);
    if (game === 'bingo18' && cleanBingoId) {
      const nowMs = Date.now();
      if (
        !customBingoId ||
        effectiveSlot.drawAt <= nowMs - 30 * 86400_000 ||
        effectiveSlot.drawAt >= nowMs + 45 * 86400_000
      ) {
        setOpen(true);
        return setBad('Mã kỳ Bingo18 không hợp lệ hoặc đã quá 30 ngày.');
      }
    }
    let p: Pick = pick,
      m = method;
    if (own.trim()) {
      const x = parsePick(game, own);
      if (!x) {
        setOpen(true);
        return setBad(`Số chưa đúng: cần ${PICK_HINT[game]}.`);
      }
      p = x;
      m = 'Tự chọn';
    }
    setBad('');
    const slotId = `${game}_${effectiveSlot.key}`;
    if (setActiveSlot) setActiveSlot(slotId);
    const newTicket: Ticket = {
      id: `${slotId}_${ctx.user!.id}`,
      game,
      draw_key: effectiveSlot.key,
      draw_date: effectiveSlot.date,
      draw_ti: effectiveSlot.ti,
      draw_id: effectiveSlot.expectedId ?? null,
      draw_at: new Date(effectiveSlot.drawAt).toISOString(),
      pick: p,
      method: m,
      stake,
      fee: paidFee,
      confirmed_at: new Date().toISOString(),
      actual_won: null,
      note: note.trim() || null,
    };
    act(
      slotId,
      async () => {
        await buy(
          ctx.user!.id,
          { game, slot: effectiveSlot, pick: p, method: m, stake, note },
          () => paidFee,
        );
        onDone?.();
      },
      {
        apply: (tickets) => [newTicket, ...tickets],
        slotId,
        source: primary ? 'next' : 'row',
        action: 'buy',
        announcement: `Đã ghi nhận mua vé ${GAMES[game].name}`,
      },
    );
  }
  return (
    <div className={`buy${late ? ' is-late' : ''}`}>
      <div className="buy__row">
        <button
          className={primary ? 'btn' : late ? 'btn ghost sm' : 'btn ghost'}
          type="button"
          disabled={busy || budgetExceeded || disabled}
          onClick={submit}
        >
          {late ? 'Lưu vé đã mua' : 'Tôi đã mua'}
        </button>
        {late ? (
          onDone ? (
            <button className="linkish" type="button" onClick={onDone}>
              Hủy
            </button>
          ) : null
        ) : disabled ? (
          <button
            className="btn ghost sm app-handoff"
            type="button"
            disabled
            aria-disabled="true"
            aria-label={`Mở ứng dụng ${handoff.appName}`}
          >
            <Icon name="external" />
            <span>
              {handoff.target === 'momo' ? 'Mở MoMo' : 'Mở Vietlott SMS'}
            </span>
          </button>
        ) : (
          <a
            className="btn ghost sm app-handoff"
            href={handoff.deepLink}
            data-fallback={handoff.fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) =>
              handleAppLaunch(e, handoff.deepLink, handoff.fallbackUrl)
            }
            aria-label={`Mở ứng dụng ${handoff.appName}`}
          >
            <Icon name="external" />
            <span>
              {handoff.target === 'momo' ? 'Mở MoMo' : 'Mở Vietlott SMS'}
            </span>
          </a>
        )}
        <span className="buy__sum">
          <span className="num">{fmtMoney(stake + paidFee)}</span>
          <span className="meta">
            {momo ? 'qua MoMo' : paidFee ? 'gồm phí' : ''}
            {own.trim() ? ', số tự chọn' : ''}
          </span>
        </span>
        <button
          className="iconbtn"
          type="button"
          aria-expanded={open}
          aria-label="Thêm lựa chọn: mệnh giá, cách trả tiền, số bạn tự chọn, ghi chú"
          onClick={() => setOpen(!open)}
        >
          <Icon name="sliders" />
        </button>
      </div>
      {open && (
        <div className="buy__opts">
          {game === 'bingo18' && (
            <label className="field">
              <span>
                Mã kỳ trên vé / SMS (mỗi 6 phút 1 kỳ, sửa nếu mua lệch kỳ)
              </span>
              <input
                className="input num w-s"
                inputMode="numeric"
                value={bingoIdInput}
                placeholder={
                  slot.expectedId ? String(slot.expectedId) : 'VD: 195377'
                }
                onChange={(e) =>
                  setBingoIdInput(e.target.value.replace(/\D/g, ''))
                }
              />
            </label>
          )}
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
          <Pay momo={momo} setMomo={setMomo} fee={fee} setFee={setFee} />
          {gameFavorites.length > 0 && (
            <div
              className="fav-picks"
              role="group"
              aria-label="Bộ số yêu thích"
            >
              <span className="meta">Số yêu thích:</span>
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
                        const parsed = parsePick(game, inputVal);
                        if (parsed) {
                          setOwn(inputVal);
                          setBad('');
                          setFavSavedMsg('');
                        }
                      }}
                      title={
                        f.label
                          ? `${f.label}: ${pickText(f.pick)}`
                          : pickText(f.pick)
                      }
                    >
                      {f.label ? <strong>{f.label}: </strong> : null}
                      <span>{pickText(f.pick)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {isMatrixGame(game) ? (
            <NumberGrid
              game={game}
              value={own}
              onChange={(val) => applyOwnInput(val)}
              placeholder={
                'bet' in pick ? String(pick.bet.num) : pickText(pick)
              }
              hintId={`h_${game}_${slot.key}`}
            />
          ) : (
            <>
              <label className="field">
                <span>
                  Nếu bạn đánh số khác, nhập số (hoặc dán tin nhắn SMS Vietlott)
                </span>
                <input
                  className="input num"
                  value={own}
                  placeholder={
                    'bet' in pick ? String(pick.bet.num) : pickText(pick)
                  }
                  onChange={(e) => applyOwnInput(e.target.value)}
                  aria-describedby={`h_${game}_${slot.key}`}
                />
              </label>
              <span className="meta" id={`h_${game}_${slot.key}`}>
                {PICK_HINT[game]}
              </span>
            </>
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
          <label className="field">
            <span>Ghi chú (không bắt buộc)</span>
            <input
              className="input"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
      )}
      {(bad || budgetMsg) && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{bad || budgetMsg}</span>
        </p>
      )}
    </div>
  );
}

export default function Plan() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();
  const [busy, setBusy] = useState('');
  const [actErr, setActErr] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [hideSteps, setHideSteps] = useState(false);
  const [optimisticTickets, setOptimisticTickets] = useState<Ticket[] | null>(
    null,
  );
  const pendingFocusRef = useRef<FocusTarget | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem('vf-hide-steps') === '1') setHideSteps(true);
    } catch {}
  }, []);
  const dismissSteps = () => {
    setHideSteps(true);
    try {
      localStorage.setItem('vf-hide-steps', '1');
    } catch {}
  };

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    pendingFocusRef.current = null;
    const { element } = resolveFocusTarget(target, document);
    focusElement(element);
  });

  const effectiveCtx = useMemo(() => {
    if (!ctx) return null;
    return optimisticTickets ? { ...ctx, tickets: optimisticTickets } : ctx;
  }, [ctx, optimisticTickets]);

  const today = vnDate(now),
    p = vnParts(now);
  const rows = useMemo(
    () => (effectiveCtx ? todayRows(effectiveCtx, now) : []),
    [effectiveCtx, now],
  );
  const first = useMemo(
    () => effectiveCtx?.tickets.map((t) => t.draw_date).sort()[0],
    [effectiveCtx?.tickets],
  );
  const start = effectiveCtx?.settings.startDate ?? first ?? today;
  const strip = useMemo(() => {
    const earliest = addDays(today, -3);
    const from = start < today ? (start > earliest ? start : earliest) : today;
    const end = addDays(today, 13);
    const out: string[] = [];
    for (let d = from; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }, [today, start]);
  const months = useMemo(
    () => [...new Set(strip.map((d) => d.slice(0, 7)))],
    [strip],
  );

  const all = useMemo(() => {
    if (!effectiveCtx) return [];
    const boughtBingoDates = new Set(
      effectiveCtx.tickets
        .filter((t) => t.game === 'bingo18')
        .map((t) => t.draw_date),
    );
    const rolledTodayBingo = rows.find(
      (r) => r.game === 'bingo18' && r.slot.date === today && !r.ticket,
    );
    return months
      .flatMap((ymd) => {
        const [yy, mm] = ymd.split('-').map(Number);
        return monthRows(effectiveCtx, yy, mm);
      })
      .map((r) =>
        r.game === 'bingo18' &&
        !r.ticket &&
        r.slot.date === today &&
        rolledTodayBingo &&
        rolledTodayBingo.slot.key !== r.slot.key
          ? rolledTodayBingo
          : r,
      )
      .filter(
        (r) =>
          (r.ticket || r.slot.date >= start) &&
          !(
            r.game === 'bingo18' &&
            !r.ticket &&
            boughtBingoDates.has(r.slot.date)
          ),
      );
  }, [effectiveCtx, months, start, rows, today]);
  const thisMonth = useMemo(
    () => all.filter((r) => r.slot.date.startsWith(`${p.y}-${pad(p.m)}`)),
    [all, p.y, p.m],
  );
  const offlineRows = useMemo(
    () =>
      all.filter(
        (r) => r.slot.date === today || r.slot.date === addDays(today, 1),
      ),
    [all, today],
  );

  if (err)
    return (
      <>
        <h1>Chơi Vietlott có kế hoạch</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  if (!effectiveCtx || !ctx)
    return (
      <>
        <h1>Chơi Vietlott có kế hoạch</h1>
        <p className="loading" role="status">
          Đang tính bộ số…
        </p>
      </>
    );
  if (!ctx.user) return <Guest ctx={effectiveCtx} now={now} />;

  // today's next unbought ticket and split card; a break is shown by its own card instead (paused below)
  const open = rows.filter(
    (r) => r.slot.date === today && slotState(r, now, null) === 'open',
  );
  const next = open.find((r) => !r.slot.split);
  const pausedUntil = effectiveCtx.settings.pauseUntil,
    paused = isPaused(pausedUntil, today);
  const split = rows.filter((r) => r.slot.date === today && r.slot.split);
  // Count from the day the ledger starts (Thiết lập "Sổ vé tính từ ngày", else the first purchase): earlier planned draws were never the player's.
  const sel = day ?? today;
  const stale =
    !effectiveCtx.lastSync ||
    now - Date.parse(effectiveCtx.lastSync) > 36 * 3600_000;
  const curJk = jackpotsAt(effectiveCtx)(now);
  const conflictJackpots = (
    ['power655', 'mega645', 'lotto535'] as GameCode[]
  ).filter((g) => {
    const entry = gameJackpotEntry(g, curJk);
    return entry?.status === 'conflict';
  });
  const staleJackpots = (
    ['power655', 'mega645', 'lotto535'] as GameCode[]
  ).filter((g) => {
    const entry = gameJackpotEntry(g, curJk);
    return (
      entry && isTelemetryStale(entry, 12, now) && entry.status !== 'conflict'
    );
  });
  const isJackpotGame = (g: GameCode) =>
    g === 'power655' || g === 'mega645' || g === 'lotto535';
  const nextIsJackpot = next ? isJackpotGame(next.game) : false;
  const nextEntry =
    next && nextIsJackpot ? gameJackpotEntry(next.game, curJk) : null;
  const nextConflict = nextIsJackpot && nextEntry?.status === 'conflict';
  const nextStale =
    nextIsJackpot &&
    (!nextEntry ||
      !nextEntry.fetched_at ||
      isNaN(Date.parse(nextEntry.fetched_at)) ||
      isTelemetryStale(nextEntry, 12, now));
  const nextBlocked = nextIsJackpot && (nextConflict || nextStale);
  async function act(
    id: string,
    f: () => Promise<void>,
    opt?: OptimisticUpdate,
  ) {
    setBusy(id);
    setActErr('');
    if (opt) {
      setActiveSlot(opt.slotId);
      const prevTickets = effectiveCtx
        ? effectiveCtx.tickets
        : (ctx?.tickets ?? []);
      setOptimisticTickets(opt.apply(prevTickets));
      if (opt.announcement) setLiveAnnouncement(opt.announcement);
      pendingFocusRef.current = {
        slotId: opt.slotId,
        source: opt.source,
        action: opt.action,
        revert: false,
      };
    } else {
      setActiveSlot(id);
    }
    try {
      await f();
      await reload();
      setOptimisticTickets(null);
    } catch (e) {
      setOptimisticTickets(null);
      setActErr((e as Error).message);
      if (opt) {
        setLiveAnnouncement(`Lỗi: ${(e as Error).message}`);
        pendingFocusRef.current = {
          slotId: opt.slotId,
          source: opt.source,
          action: opt.action,
          revert: true,
        };
      }
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <div
        className="visually-hidden"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {liveAnnouncement}
      </div>
      <h1>Lịch chơi</h1>
      {stale && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>
            Kết quả chưa được cập nhật hơn 36 giờ, vé đã quay sẽ được dò sau.
          </span>
        </p>
      )}
      {conflictJackpots.length > 0 && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>
            Số liệu jackpot (
            {conflictJackpots.map((g) => GAMES[g].name).join(', ')}) đang có sai
            lệch giữa các nguồn.
          </span>
        </p>
      )}
      {!stale && staleJackpots.length > 0 && (
        <p className="notice" role="status">
          <Icon name="clock" />
          <span>
            Số liệu jackpot (
            {staleJackpots.map((g) => GAMES[g].name).join(', ')}) đang chờ cập
            nhật mới.
          </span>
        </p>
      )}
      <Claims ctx={effectiveCtx} now={now} reload={reload} act={act} />
      {effectiveCtx.tickets.length === 0 &&
        !hideSteps &&
        effectiveCtx.history.length === 0 && (
          <section className="section" aria-labelledby="start-h">
            <div className="start-head">
              <h2 id="start-h">Bắt đầu trong 3 bước</h2>
              <button className="linkish" type="button" onClick={dismissSteps}>
                Ẩn hướng dẫn
              </button>
            </div>
            <Steps />
          </section>
        )}

      {paused ? (
        <section className="next is-clear">
          <span className="next__ok">
            <Icon name="clock" />
          </span>
          <div>
            <span className="next__t">
              Bạn đang tạm nghỉ đến ngày{' '}
              {pausedUntil!.split('-').reverse().slice(0, 2).join('/')}
            </span>
            <p className="meta">
              Ứng dụng không gợi ý mua vé trong thời gian này.{' '}
              <Link href="/thiet-lap#pause-h">Chơi lại ngay</Link>
            </p>
          </div>
        </section>
      ) : next ? (
        <section
          className="next"
          key={`${next.game}_${next.slot.key}`}
          data-game={next.game}
          aria-label="Vé cần mua tiếp theo"
        >
          <div className="next__info">
            <div className="ticket__head">
              <span className="game lg">{GAMES[next.game].name}</span>
              <span className="next__t">
                quay {fmtTime(next.slot.drawAt)}{' '}
                {dayLabel(vnDate(next.slot.drawAt), now).toLowerCase()}
                {next.game === 'bingo18' && next.slot.expectedId != null
                  ? `, kỳ ${fmtId(next.game, next.slot.expectedId)}`
                  : ''}
              </span>
            </div>
            <div className="pickrow">
              <Balls pick={next.pick} />
              <PickTools row={next} />
            </div>
            {nextBlocked && (
              <p className="notice is-error" role="alert">
                <Icon name="alert" />
                <span>
                  {nextConflict
                    ? 'Số liệu jackpot đang có sai lệch giữa các nguồn, tạm dừng gợi ý mua vé.'
                    : 'Số liệu jackpot đang chờ cập nhật mới, tạm dừng gợi ý mua vé.'}
                </span>
              </p>
            )}
            <BuyForm
              ctx={effectiveCtx}
              row={next}
              act={act}
              busy={!!busy}
              disabled={nextBlocked}
              primary
              setActiveSlot={setActiveSlot}
              reload={reload}
            />
          </div>
          <div className="next__clock">
            <span className="next__l">
              Hạn mua {fmtTime(next.slot.closeAt)}, còn
            </span>
            <Clock target={next.slot.closeAt} big onExpire={reload} />
          </div>
          <Info row={next} />
        </section>
      ) : (
        rows.length > 0 && (
          <section className="next is-clear">
            <span className="next__ok">
              <Icon name="check" />
            </span>
            <div>
              <span className="next__t">Không còn vé nào cần mua lúc này</span>
            </div>
          </section>
        )
      )}
      {effectiveCtx.tickets.length === 0 &&
        !hideSteps &&
        effectiveCtx.history.length > 0 && (
          <details className="more">
            <summary>Xem lại hướng dẫn 3 bước</summary>
            <Steps />
            <p className="meta">
              <button className="linkish" type="button" onClick={dismissSteps}>
                Ẩn hướng dẫn này
              </button>
            </p>
          </details>
        )}
      {!paused && <SplitSoon ctx={effectiveCtx} now={now} />}
      {split.length > 0 && !paused && (
        <SplitCard
          ctx={effectiveCtx}
          rows={split}
          now={now}
          busy={!!busy}
          act={act}
          reload={reload}
          setActiveSlot={setActiveSlot}
        />
      )}
      {actErr && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{actErr}</span>
        </p>
      )}

      <SaveOffline
        rows={offlineRows}
        now={now}
        pausedUntil={paused ? pausedUntil : null}
      />
      <Summary ctx={effectiveCtx} rows={thisMonth} m={p.m} now={now} />
      <section className="section strip" aria-label="Hai tuần tới">
        <Strip>
          {strip.map((d) => {
            const rs = all.filter(
              (r) => r.slot.date === d && (r.ticket || !r.slot.released),
            );
            return (
              <li key={d}>
                <button
                  type="button"
                  className={`strip__d${d === today ? ' is-today' : ''}${d === sel ? ' is-sel' : ''}`}
                  aria-pressed={d === sel}
                  onClick={() => setDay(d)}
                  aria-label={`${dayLabel(d, now)}: ${rs.length ? `${rs.length} vé, đã mua ${rs.filter((r) => r.ticket).length}` : 'không có vé'}${rs.some((r) => r.slot.split) ? ', ngày Lotto chia giải' : ''}`}
                >
                  <span className="strip__w">
                    {d === today
                      ? 'Nay'
                      : WEEK[(new Date(Date.parse(d)).getUTCDay() + 6) % 7]}
                  </span>
                  <span className="strip__n num">{Number(d.slice(8))}</span>
                  <Dots
                    rows={rs}
                    now={now}
                    pausedUntil={paused ? pausedUntil : null}
                  />
                </button>
              </li>
            );
          })}
        </Strip>
        <p className="cal__legend meta" aria-hidden="true">
          <span>
            <i className="dot is-open" /> cần mua
          </span>
          <span>
            <i className="dot is-bought" /> đã mua
          </span>
          <span>
            <i className="dot is-missed" /> bỏ lỡ
          </span>
          {paused && (
            <span>
              <i className="dot is-paused" /> tạm nghỉ
            </span>
          )}
          <span>
            <span className="cal__star">
              <Icon name="star" />
            </span>{' '}
            ngày Lotto chia giải
          </span>
        </p>
      </section>
      <Day
        ctx={effectiveCtx}
        rows={all.filter((r) => r.slot.date === sel)}
        date={sel}
        now={now}
        busy={!!busy}
        act={act}
        top={next && `${next.game}_${next.slot.key}`}
        nextBlocked={nextBlocked}
        pausedUntil={paused ? pausedUntil : null}
        setActiveSlot={setActiveSlot}
        reload={reload}
      />
    </>
  );
}

/** Where to tap in the Vietlott app (or MoMo) to buy this exact ticket, for someone who has never done it. */
function howTo(row: Row): HowToStep[] {
  return howToSteps(row);
}

function renderHowToStep(step: HowToStep) {
  if (!step.links || step.links.length === 0) {
    return step.text;
  }
  const [sms, momo] = step.links;
  return (
    <span>
      Mở ứng dụng{' '}
      <a
        href={sms.deepLink}
        data-fallback={sms.fallbackUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => handleAppLaunch(e, sms.deepLink, sms.fallbackUrl)}
      >
        {sms.label}
      </a>{' '}
      (hoặc{' '}
      <a
        href={momo.deepLink}
        data-fallback={momo.fallbackUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => handleAppLaunch(e, momo.deepLink, momo.fallbackUrl)}
      >
        {momo.label}
      </a>{' '}
      → Vietlott).
    </span>
  );
}

function HowTo({ row }: { row: Row }) {
  return (
    <details className="more howto">
      <summary>Cách mua vé này</summary>
      <ol className="howto__steps">
        {howTo(row).map((x, i) => (
          <li key={i}>{renderHowToStep(x)}</li>
        ))}
      </ol>
    </details>
  );
}
/** The three steps, for a guest and for an account with no ticket yet. */
export function Steps({ guest }: { guest?: boolean }) {
  return (
    <ol className="steps3">
      <li>
        <b>Chọn kế hoạch</b>
        <span>
          Chi tối đa bao nhiêu mỗi tháng, mua lúc nào trong ngày.{' '}
          {guest ? '' : <Link href="/thiet-lap">Mở Thiết lập</Link>}
        </span>
      </li>
      <li>
        <b>Mua vé theo gợi ý</b>
        <span>
          Mỗi ngày ứng dụng chỉ vé nên mua và bộ số, bạn mua trong ứng dụng
          Vietlott trước hạn mua.
        </span>
      </li>
      <li>
        <b>Bấm “Tôi đã mua”</b>
        <span>Ứng dụng tự dò kết quả, tính tiền trúng và báo cho bạn.</span>
      </li>
    </ol>
  );
}

/** The top card's "Cách mua vé này" and "Vì sao bộ số này": two toggles that stay where they are; the open one's text shows
 *  below both (two <details> side by side made the second jump to a new line when the first opened). */
function Info({ row }: { row: Row }) {
  const [open, setOpen] = useState<'how' | 'why' | null>(null);
  const t = (k: 'how' | 'why', label: string) => (
    <button
      type="button"
      className="info__t"
      aria-expanded={open === k}
      onClick={() => setOpen(open === k ? null : k)}
    >
      {label}
    </button>
  );
  const jt = jackpotText(row.game, row.jackpots);
  return (
    <div className="next__why">
      <div className="info__tabs">
        {t('how', 'Cách mua vé này')}
        {t('why', 'Vì sao bộ số này')}
      </div>
      {open === 'how' && (
        <ol className="howto__steps">
          {howTo(row).map((x, i) => (
            <li key={i}>{renderHowToStep(x)}</li>
          ))}
        </ol>
      )}
      {open === 'why' && (
        <p className="meta">
          {row.method}. {jt ? `${jt}. ` : ''}Trung bình mỗi 10.000 đ tiền vé
          nhận lại {per10k(row.rtp)}.
        </p>
      )}
    </div>
  );
}

/** The day strip: swipe on touch, drag with a mouse, or the ‹ › buttons (a mouse wheel scrolls it only sideways with shift). */
function Strip({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const measure = () => {
    const el = ref.current;
    if (el)
      setEdge({
        start: el.scrollLeft <= 2,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
      });
  };
  useEffect(() => {
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, []);
  const by = (dir: number) =>
    ref.current?.scrollBy({
      left: dir * ref.current.clientWidth * 0.8,
      behavior: 'smooth',
    });
  return (
    <div className="strip__wrap">
      <button
        className="iconbtn strip__btn"
        type="button"
        onClick={() => by(-1)}
        disabled={edge.start}
        aria-label="Các ngày trước"
      >
        <Icon name="left" />
      </button>
      <ol
        ref={ref}
        className="strip__days"
        onScroll={measure}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse')
            drag.current = {
              x: e.clientX,
              left: ref.current!.scrollLeft,
              moved: false,
            };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 4) d.moved = true;
          ref.current!.scrollLeft = d.left - dx;
        }}
        onPointerUp={() =>
          setTimeout(() => {
            drag.current = null;
          }, 0)
        }
        onPointerLeave={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (drag.current?.moved) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        {children}
      </ol>
      <button
        className="iconbtn strip__btn"
        type="button"
        onClick={() => by(1)}
        disabled={edge.end}
        aria-label="Các ngày sau"
      >
        <Icon name="right" />
      </button>
    </div>
  );
}

/** One dot per game for a day: ring = to buy, filled = bought, grey = missed; a star on a Lotto split day. */
function Dots({
  rows,
  now,
  pausedUntil,
}: {
  rows: Row[];
  now: number;
  pausedUntil: string | null;
}) {
  const state = (rs: Row[]) => {
    const s = rs.map((r) => slotState(r, now, pausedUntil)),
      has = (...x: SlotState[]) => s.some((v) => x.includes(v));
    return s.every((v) => v === 'bought')
      ? 'is-bought'
      : has('open', 'later')
        ? 'is-open'
        : has('paused')
          ? 'is-paused'
          : 'is-missed';
  };
  const games = [...new Set(rows.map((r) => r.game))];
  return (
    <span className="cal__dots">
      {games.map((g) => (
        <i
          key={g}
          data-game={g}
          className={`dot ${state(rows.filter((r) => r.game === g))}`}
        />
      ))}
      {rows.some((r) => r.slot.split) && (
        <span className="cal__star">
          <Icon name="star" />
        </span>
      )}
    </span>
  );
}

/** "Sắp có ngày chia giải": the Lotto 5/35 jackpot is 11 tỷ or more and no split day is set yet; at 12 tỷ unwon the next
 *  day's 21:00 draw shares it out. Only when the plan has Lotto 5/35; says what to set aside. The crawler emails the same. */
/** "Lĩnh thưởng": a won ticket the player must still claim (claims() in lib/app.ts), with the days left of the 60, where to
 *  go and what to bring, and "Đã nhận tiền" to record the amount and close it. The crawler reminds at 15 and 3 days left. */
function Claims({
  ctx,
  now,
  reload,
  act,
}: {
  ctx: Ctx;
  now: number;
  reload: () => void;
  act: Act;
}) {
  const list = claims(ctx, now);
  const [v, setV] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  async function done(c: Claim) {
    const raw =
      v[c.t.id] ?? (c.amount == null ? '' : String(afterTax(c.amount, true)));
    const n = Math.round(Number(raw.replace(/[.\s]/g, '')));
    if (!raw.trim() || Number.isNaN(n) || n < 0)
      return setErr('Nhập số tiền bạn đã nhận.');
    setErr('');
    act(
      c.t.id,
      async () => {
        const { error } = await supabase
          .from('vietlott_tickets')
          .update({ actual_won: n })
          .eq('id', c.t.id);
        if (error) throw new Error(error.message);
      },
      {
        apply: (tickets) =>
          tickets.map((t) => (t.id === c.t.id ? { ...t, actual_won: n } : t)),
        slotId: c.t.id,
        source: 'claim',
        action: 'claim',
        announcement: `Đã ghi nhận lĩnh thưởng vé ${GAMES[c.t.game].name}`,
      },
    );
  }
  if (!list.length) return null;
  return (
    <section className="section claim" aria-labelledby="claim-h">
      <h2 id="claim-h">
        <Icon name="star" />
        Bạn có vé trúng cần lĩnh thưởng
      </h2>
      {list.map((c) => (
        <div key={c.t.id} className="claim__item" data-game={c.t.game}>
          <p>
            <b>{GAMES[c.t.game].name}</b>, kỳ {fmtId(c.t.game, c.t.draw_id)}{' '}
            ngày {c.t.draw_date.split('-').reverse().join('/')}: {c.label}
            {c.amount != null ? `, ${fmtMoney(c.amount)}` : ''}.
          </p>
          <p className={`claim__left${c.daysLeft <= 7 ? ' is-urgent' : ''}`}>
            Còn <b className="num">{c.daysLeft}</b> ngày (hạn{' '}
            {c.deadline.split('-').reverse().join('/')}). Quá hạn thì vé không
            còn giá trị.
          </p>
          <ol className="claim__steps">
            {c.steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          <div className="claim__done">
            <input
              className="input num w-s"
              inputMode="numeric"
              aria-label="Số tiền đã nhận (đ)"
              placeholder={
                c.amount == null
                  ? 'số tiền đã nhận'
                  : fmtMoney(afterTax(c.amount, true))
              }
              value={v[c.t.id] ?? ''}
              onChange={(e) => setV({ ...v, [c.t.id]: e.target.value })}
            />
            <button
              className="btn ghost sm"
              type="button"
              onClick={() => done(c)}
            >
              <Icon name="check" />
              Đã nhận tiền
            </button>
          </div>
        </div>
      ))}
      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
      <p className="meta">
        Theo quy định lĩnh thưởng của Vietlott. Ghi số tiền đã nhận để ứng dụng
        tính đúng và thôi nhắc.
      </p>
    </section>
  );
}

function SplitSoon({ ctx, now }: { ctx: Ctx; now: number }) {
  const L = jackpotsAt(ctx)(now)?.lotto535,
    lp = ctx.settings.plan.lotto535;
  if (!lp?.on || !L?.jackpot || L.jackpot < 11_000_000_000 || L.split_date)
    return null;
  const n = lp.splitTickets ?? 10;
  return (
    <p className="notice split-soon" data-game="lotto535">
      <Icon name="star" />
      <span>
        <b>Lotto 5/35 sắp có ngày chia giải.</b> Jackpot đang {fmtTy(L.jackpot)}
        , mốc là 12 tỷ. Nếu vượt mốc mà không ai trúng, kỳ 21:00 hôm sau là ngày
        đáng mua nhất. Kế hoạch của bạn mua {n} vé hôm đó: nên để dành khoảng{' '}
        {fmtMoney(n * 10000)}.
      </span>
    </p>
  );
}

/** Keeps today's and tomorrow's tickets on this device (Cache API, /__vf-today) for public/sw.js to show when the app is
 *  opened with no connection: game, time, numbers and where each stands. Rewritten when the list changes. */
function SaveOffline({
  rows,
  now,
  pausedUntil,
}: {
  rows: Row[];
  now: number;
  pausedUntil: string | null;
}) {
  const WORD: Record<SlotState, string> = {
    bought: 'đã mua',
    skip: '',
    missed: 'bỏ lỡ',
    paused: 'tạm nghỉ',
    open: 'cần mua',
    later: 'cần mua',
  };
  const lastWriteRef = useRef(0);
  const rowKey = rows
    .map(
      (r) =>
        `${r.game}:${r.slot.key}:${r.ticket ? `${r.ticket.id}:${r.ticket.actual_won ?? ''}` : 'none'}`,
    )
    .join('|');

  const { days, json } = useMemo(() => {
    const d = [...new Set(rows.map((r) => r.slot.date))].sort().map((date) => ({
      label: `${dayLabel(date, now)}, ${dayVN.format(Date.parse(date))}`,
      items: rows
        .filter(
          (r) =>
            r.slot.date === date &&
            !r.slot.split &&
            slotState(r, now, pausedUntil) !== 'skip',
        )
        .map((r) => {
          const st = slotState(r, now, pausedUntil);
          return {
            game: GAMES[r.game].name,
            time: fmtTime(r.slot.drawAt),
            id:
              r.game === 'bingo18' && r.slot.expectedId != null
                ? fmtId(r.game, r.slot.expectedId)
                : '',
            numbers: pickText(r.ticket?.pick ?? r.pick),
            status:
              st === 'open' || st === 'later'
                ? `cần mua trước ${fmtTime(r.slot.closeAt)}`
                : WORD[st],
          };
        }),
      split: rows.filter(
        (r) => r.slot.date === date && r.slot.split && !r.slot.released,
      ).length,
    }));
    return { days: d, json: JSON.stringify(d) };
  }, [rowKey, pausedUntil]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!('caches' in window)) return;
    const nowTime = Date.now();
    if (nowTime - lastWriteRef.current < 60_000 && lastWriteRef.current !== 0)
      return;
    lastWriteRef.current = nowTime;
    caches
      .open('vf-offline')
      .then((c) =>
        c.put(
          '/__vf-today',
          new Response(JSON.stringify({ savedAt: nowTime, days }), {
            headers: { 'content-type': 'application/json' },
          }),
        ),
      )
      .catch(() => {});
  }, [json]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** This month in one line: tickets bought out of the plan (with a thin bar), money spent and received. */
function Summary({
  ctx,
  rows,
  m,
  now,
}: {
  ctx: Ctx;
  rows: Row[];
  m: number;
  now: number;
}) {
  const live = rows.filter((r) => r.ticket || !r.slot.released),
    bought = live.filter((r) => r.ticket);
  const ym = rows[0]?.slot.date.slice(0, 7) ?? '';
  const got = useMemo(
    () =>
      ledger(ctx, now).rows.reduce(
        (a, r) =>
          a + (r.kind === 'ticket' && r.t.draw_date.startsWith(ym) ? r.got : 0),
        0,
      ),
    [ctx, now, ym],
  );
  const spent = bought.reduce(
    (a, r) => a + r.ticket!.stake + (r.ticket!.fee ?? 0),
    0,
  );
  return (
    <div className="summary" aria-label={`Tháng ${m}`}>
      <span className="summary__t">
        Tháng {m}: đã mua{' '}
        <b className="num">
          {bought.length}/{live.length}
        </b>{' '}
        vé
      </span>
      <span className="summary__bar" aria-hidden="true">
        <i
          style={
            {
              '--p': live.length ? bought.length / live.length : 0,
            } as React.CSSProperties
          }
        />
      </span>
      <span className="meta">
        đã chi <b className="num">{fmtMoney(spent)}</b>, đã nhận{' '}
        <b className="num">{fmtMoney(got)}</b>
      </span>
      {spent > ctx.settings.budget && (
        <p className="notice is-error summary__over" role="status">
          <Icon name="alert" />
          <span>
            Tháng này đã chi {fmtMoney(spent)}, vượt ngân sách{' '}
            {fmtMoney(ctx.settings.budget)}. Nên dừng lại tới tháng sau.
          </span>
        </p>
      )}
    </div>
  );
}

/** Bulk confirmation bar for daily planned tickets: confirms all open tickets in one tap via buyMany. */
function DayBulkBar({
  ctx,
  pending,
  date,
  busy,
  act,
  setActiveSlot,
}: {
  ctx: Ctx;
  pending: Row[];
  date: string;
  busy: boolean;
  act: Act;
  setActiveSlot?: (slotId: string) => void;
}) {
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [bad, setBad] = useState('');
  const ym = date.slice(0, 7);
  const totalStake = pending.reduce((sum, r) => sum + GAMES[r.game].stake, 0);
  const totalFee = pending.reduce(
    (sum, r) => sum + (momo ? momoFee(GAMES[r.game].stake) : 0),
    0,
  );
  const totalCost = totalStake + totalFee;
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const budgetMsg = budgetExceeded
    ? (validatePurchase(ctx, ym, totalCost) ??
      `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`)
    : '';

  function submitBulk() {
    if (budgetExceeded) return setBad(budgetMsg);
    setBad('');
    if (setActiveSlot) setActiveSlot('day-bulk');
    const newTickets: Ticket[] = pending.map((r) => {
      const stake = GAMES[r.game].stake;
      const fee = momo ? momoFee(stake) : 0;
      return {
        id: `${r.game}_${r.slot.key}_${ctx.user!.id}`,
        game: r.game,
        draw_key: r.slot.key,
        draw_date: r.slot.date,
        draw_ti: r.slot.ti,
        draw_id: r.slot.expectedId ?? null,
        draw_at: new Date(r.slot.drawAt).toISOString(),
        pick: r.pick,
        method: r.method,
        stake,
        fee,
        confirmed_at: new Date().toISOString(),
        actual_won: null,
        note: null,
      };
    });
    act(
      'day-bulk',
      () =>
        buyMany(
          ctx.user!.id,
          pending.map((r) => ({
            game: r.game,
            slot: r.slot,
            pick: r.pick,
            method: r.method,
          })),
          (stake) => (momo ? momoFee(stake) : 0),
        ),
      {
        apply: (tickets) => [...newTickets, ...tickets],
        slotId: 'day-bulk',
        source: 'day-bulk',
        action: 'buy',
        announcement: `Đã ghi nhận mua tất cả ${pending.length} vé trong ngày`,
      },
    );
  }

  return (
    <div
      className="day__bulk"
      role="region"
      aria-label="Xác nhận mua tất cả vé"
    >
      <div className="day__bulk-row">
        <button
          className="btn"
          type="button"
          title="Mua tất cả vé hôm nay"
          disabled={busy || budgetExceeded}
          onClick={submitBulk}
        >
          Tôi đã mua tất cả
        </button>
        <span className="buy__sum">
          <span className="num">{fmtMoney(totalCost)}</span>
          <span className="meta">
            ({pending.length} vé{momo ? ', qua MoMo' : ''})
          </span>
        </span>
        <label className="check-line day__bulk-pay">
          <input
            type="checkbox"
            checked={momo}
            onChange={(e) => setMomo(e.target.checked)}
            aria-label="Thanh toán qua MoMo (+3% phí)"
          />
          <span>MoMo (+3% phí)</span>
        </label>
      </div>
      {(bad || budgetMsg) && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{bad || budgetMsg}</span>
        </p>
      )}
    </div>
  );
}

function MissedBuy({
  ctx,
  row,
  act,
  busy,
  setActiveSlot,
  reload,
}: {
  ctx: Ctx;
  row: Row;
  act: Act;
  busy: boolean;
  setActiveSlot?: (slotId: string) => void;
  reload?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const tooOld = row.slot.drawAt <= Date.now() - 30 * 86400_000;
  if (!open)
    return (
      <>
        <span className="status off">
          <Icon name="clock" />
          Bỏ lỡ
        </span>
        {!tooOld && (
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy}
            onClick={() => setOpen(true)}
          >
            Ghi bù
          </button>
        )}
      </>
    );
  return (
    <BuyForm
      ctx={ctx}
      row={row}
      act={act}
      busy={busy}
      late
      onDone={() => setOpen(false)}
      setActiveSlot={setActiveSlot}
      reload={reload}
    />
  );
}

/** The chosen day's tickets: buy, undo, or what happened; skipped draws in one line; a split day as one line. */
function Day({
  ctx,
  rows,
  date,
  now,
  busy,
  act,
  top,
  nextBlocked,
  pausedUntil,
  setActiveSlot,
  reload,
}: {
  ctx: Ctx;
  rows: Row[];
  date: string;
  now: number;
  busy: boolean;
  act: Act;
  top?: string;
  nextBlocked?: boolean;
  pausedUntil: string | null;
  setActiveSlot?: (slotId: string) => void;
  reload?: () => void;
}) {
  const skipped = rows.filter((r) => r.slot.released && !r.ticket),
    splitRows = rows.filter((r) => r.slot.split && !r.slot.released);
  const list = rows.filter(
    (r) => !(r.slot.released && !r.ticket) && !r.slot.split,
  );
  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const [shareMsg, setShareMsg] = useState<Record<string, string>>({});
  const pending = list.filter(
    (r) =>
      !r.ticket &&
      !r.slot.released &&
      now < r.slot.closeAt &&
      (!pausedUntil || r.slot.date >= pausedUntil),
  );
  const eligibleUndo = list.filter((r) => r.ticket && now < r.slot.closeAt);
  const canBatchUndo =
    list.length >= 2 && list.every((r) => r.ticket) && eligibleUndo.length > 0;

  function undoAll() {
    if (setActiveSlot) setActiveSlot('day-bulk');
    const ids = eligibleUndo.map((r) => r.ticket!.id);
    const keys = new Set(eligibleUndo.map((r) => r.slot.key));
    act('day-bulk', () => undoMany(ids), {
      apply: (tickets) =>
        tickets.filter((t) => !ids.includes(t.id) && !keys.has(t.draw_key)),
      slotId: 'day-bulk',
      source: 'day-bulk',
      action: 'undo',
      announcement: `Đã hoàn tác tất cả ${ids.length} vé trong ngày`,
    });
  }

  return (
    <section className="section day" aria-labelledby="day-h">
      <div className="day__head">
        <h2 id="day-h" tabIndex={-1}>
          {dayLabel(date, now)}
          {date !== vnDate(now) &&
          date !== addDays(vnDate(now), -1) &&
          date !== addDays(vnDate(now), 1)
            ? ''
            : `, ${dayVN.format(Date.parse(date))}`}
        </h2>
        {canBatchUndo && (
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy}
            onClick={undoAll}
          >
            Hoàn tác tất cả
          </button>
        )}
      </div>
      {rows.length === 0 && (
        <p className="meta">Không có vé nào trong kế hoạch ngày này.</p>
      )}
      {pending.length >= 2 && (
        <DayBulkBar
          ctx={ctx}
          pending={pending}
          date={date}
          busy={busy}
          act={act}
          setActiveSlot={setActiveSlot}
        />
      )}
      <ul className="dayrows">
        {list.map((r) => {
          const st = slotState(r, now, pausedUntil),
            closed = now >= r.slot.closeAt,
            t = r.ticket;
          const slotId = `${r.game}_${r.slot.key}`;
          const s = t ? ctx.settlements[t.id] : undefined;
          const res = t
            ? resultOf(
                s?.status ?? (r.slot.drawAt > now ? 'open' : 'unverified'),
                s?.prize_label ?? null,
              )
            : null;
          const got =
            t && s && hasResult(s.status)
              ? s.prize_rule == null
                ? (t.actual_won ?? 0)
                : (t.actual_won ?? s.prize_after_tax ?? 0)
              : 0;
          const won = res?.stage === 'won';
          return (
            <li
              key={slotId}
              data-game={r.game}
              data-slot={slotId}
              className={`dayrow${st === 'bought' ? ' is-done' : st === 'missed' || st === 'paused' ? ' is-closed' : ''}${won ? ' is-win' : ''}`}
              onClick={
                won && t
                  ? () =>
                      setFwKey((prev) => ({
                        ...prev,
                        [t.id]: (prev[t.id] ?? 0) + 1,
                      }))
                  : undefined
              }
            >
              {won && t && <Fireworks replayKey={fwKey[t.id] ?? 0} />}
              <span className="game">{GAMES[r.game].name}</span>
              <span className="dayrow__t num">
                {fmtTime(r.slot.drawAt)}
                {r.game === 'bingo18' && r.slot.expectedId != null
                  ? `, kỳ ${fmtId(r.game, r.slot.expectedId)}`
                  : ''}
              </span>
              {st === 'open' || st === 'later' ? (
                <div className="pickrow">
                  <Balls pick={r.pick} mini />
                  <PickTools row={r} />
                </div>
              ) : (
                <Balls pick={t?.pick ?? r.pick} mini />
              )}
              <span className="dayrow__act">
                {t && st === 'bought' ? (
                  <>
                    {won ? (
                      <>
                        <span className="tag win">
                          <span aria-hidden="true">🎉 </span>
                          {res!.text}
                          {got > 0 ? ` (+${fmtMoney(got)})` : ''}
                        </span>
                        <button
                          className="linkish tk__share"
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            setShareMsg((m) => ({ ...m, [t.id]: '' }));
                            const msg = await shareWinCard({
                              id: t.id,
                              game: r.game,
                              drawId: t.draw_id,
                              at: r.slot.drawAt,
                              pick: t.pick,
                              label: s?.prize_label ?? null,
                              got,
                            });
                            if (msg)
                              setShareMsg((m) => ({ ...m, [t.id]: msg }));
                          }}
                        >
                          <Icon name="upload" />
                          Khoe vé trúng
                        </button>
                        {shareMsg[t.id] && (
                          <span className="meta" role="status">
                            {shareMsg[t.id]}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="status ok">
                        <Icon name="check" />
                        Đã mua{t.method === 'Tự chọn' ? ', số tự chọn' : ''}
                      </span>
                    )}
                    {!won && res && res.stage !== 'waiting' && (
                      <span
                        className={`tag${res.stage === 'lost' ? '' : ' wait'}`}
                      >
                        {res.text}
                      </span>
                    )}
                    {t.note && <span className="meta">{t.note}</span>}
                    {!closed && (
                      <button
                        className="btn ghost sm"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (setActiveSlot) setActiveSlot(slotId);
                          act(t.id, () => undo(t.id), {
                            apply: (tickets) =>
                              tickets.filter(
                                (x) =>
                                  x.id !== t.id && x.draw_key !== r.slot.key,
                              ),
                            slotId,
                            source: 'row',
                            action: 'undo',
                            announcement: `Đã hoàn tác vé ${GAMES[r.game].name}`,
                          });
                        }}
                      >
                        Hoàn tác
                      </button>
                    )}
                  </>
                ) : st === 'missed' ? (
                  <MissedBuy
                    ctx={ctx}
                    row={r}
                    act={act}
                    busy={busy}
                    setActiveSlot={setActiveSlot}
                    reload={reload}
                  />
                ) : st === 'paused' ? (
                  <span className="status off">
                    <Icon name="clock" />
                    Tạm nghỉ
                  </span>
                ) : top === slotId || st === 'open' ? (
                  <>
                    {top === slotId && (
                      <span className="tag open">
                        Cần mua trước {fmtTime(r.slot.closeAt)}
                      </span>
                    )}
                    <BuyForm
                      ctx={ctx}
                      row={r}
                      act={act}
                      busy={busy}
                      disabled={top === slotId ? nextBlocked : false}
                      setActiveSlot={setActiveSlot}
                      reload={reload}
                    />
                    <HowTo row={r} />
                  </>
                ) : (
                  <Later>
                    <BuyForm
                      ctx={ctx}
                      row={r}
                      act={act}
                      busy={busy}
                      setActiveSlot={setActiveSlot}
                      reload={reload}
                    />
                  </Later>
                )}
              </span>
            </li>
          );
        })}
        {splitRows.length > 0 && (
          <li data-game="lotto535" className="dayrow">
            <span className="game">{GAMES.lotto535.name}</span>
            <span className="dayrow__t num">
              {fmtTime(splitRows[0].slot.drawAt)}
            </span>
            <span className="tag wait">
              <Icon name="star" />
              Chia giải: {splitRows.length} vé, đã mua{' '}
              {splitRows.filter((r) => r.ticket).length}
            </span>
          </li>
        )}
        {skipped.map((r) => (
          <Skip key={`${r.game}_${r.slot.key}`} ctx={ctx} r={r} />
        ))}
      </ul>
    </section>
  );
}

/** A jackpot draw the plan does not buy (its jackpot is too small to be worth it), greyed, with why: for Power and Mega the
 *  jackpot now against the size that would make a ticket worth buying, and for all the money back per 10.000 đ. */
function Skip({ ctx, r }: { ctx: Ctx; r: Row }) {
  const g = r.game,
    j = r.jackpots,
    cur =
      g === 'power655'
        ? j?.power655?.jackpot1
        : g === 'mega645'
          ? j?.mega645?.jackpot
          : null;
  const need =
    (g === 'power655' || g === 'mega645') && cur
      ? breakEven(g, j, returnFloor(ctx.settings, j))
      : null;
  return (
    <li data-game={g} className="dayrow is-skip">
      <span className="game">{GAMES[g].name}</span>
      <span className="dayrow__t num">{fmtTime(r.slot.drawAt)}</span>
      <span className="dayrow__why">
        {cur && need ? (
          <span className="meter">
            <span className="meter__l">
              <span>
                Jackpot đang <b className="num">{fmtTy(cur)}</b>
              </span>
              <span>
                cần khoảng <b className="num">{fmtTy(need)}</b>
              </span>
            </span>
            <span className="meter__b" aria-hidden="true">
              <i
                style={
                  { '--w': Math.min(1, cur / need) } as React.CSSProperties
                }
              />
            </span>
          </span>
        ) : null}
        <span>
          {cur && need ? 'Bỏ' : 'Jackpot còn nhỏ: bỏ'} 10.000 đ chỉ nhận lại
          khoảng {per10k(r.rtp)}, chưa đáng mua.
        </span>
      </span>
      <span className="dayrow__act">
        <span className="status off">Không mua</span>
      </span>
    </li>
  );
}

/** Days after tomorrow: tickets are usually bought on the day, so the buy form opens only on request. */
function Later({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <>{children}</>
  ) : (
    <button className="linkish" type="button" onClick={() => setOpen(true)}>
      Tôi đã mua trước
    </button>
  );
}

/** Every ticket of a Lotto 5/35 split draw on one card: the lines grouped by 6 as the Vietlott app takes them (A–F per order),
 *  one button for all of them (or the first n, if fewer were bought), one Hoàn tác for all before sale close. */
function SplitCard({
  ctx,
  rows,
  now,
  busy,
  act,
  reload,
  setActiveSlot,
}: {
  ctx: Ctx;
  rows: Row[];
  now: number;
  busy: boolean;
  act: Act;
  reload?: () => void;
  setActiveSlot?: (slotId: string) => void;
}) {
  const s = rows[0].slot,
    closed = now >= s.closeAt,
    todo = rows.filter((r) => !r.ticket),
    done = rows.length - todo.length;
  const [n, setN] = useState(todo.length);
  const k = Math.min(Math.max(1, n), todo.length);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [bad, setBad] = useState('');
  const each = momo ? momoFee(GAMES.lotto535.stake) : Number(fee) || 0;
  const groups = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) =>
    rows.slice(i * 6, i * 6 + 6),
  );
  const ym = s.date.slice(0, 7);
  const totalCost = k * (GAMES.lotto535.stake + each);
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`
    : '';
  function buySplit() {
    if (budgetExceeded) return setBad(budgetMsg);
    setBad('');
    if (setActiveSlot) setActiveSlot('split');
    const buyItems = todo.slice(0, k);
    const newSplitTickets: Ticket[] = buyItems.map((r) => ({
      id: `lotto535_${r.slot.key}_${ctx.user!.id}`,
      game: 'lotto535',
      draw_key: r.slot.key,
      draw_date: r.slot.date,
      draw_ti: r.slot.ti,
      draw_id: r.slot.expectedId ?? null,
      draw_at: new Date(r.slot.drawAt).toISOString(),
      pick: r.pick,
      method: r.method,
      stake: GAMES.lotto535.stake,
      fee: each,
      confirmed_at: new Date().toISOString(),
      actual_won: null,
      note: null,
    }));
    act(
      'split',
      () =>
        buyMany(
          ctx.user!.id,
          buyItems.map((r) => ({
            game: r.game,
            slot: r.slot,
            pick: r.pick,
            method: r.method,
          })),
          () => each,
        ),
      {
        apply: (tickets) => [...newSplitTickets, ...tickets],
        slotId: 'split',
        source: 'split',
        action: 'buy',
        announcement: `Đã ghi nhận mua ${k} vé Lotto 5/35`,
      },
    );
  }
  function undoSplit() {
    if (setActiveSlot) setActiveSlot('split');
    const splitIds = rows.flatMap((r) => (r.ticket ? [r.ticket.id] : []));
    const splitKeys = new Set(rows.map((r) => r.slot.key));
    act('split', () => undoMany(splitIds), {
      apply: (tickets) =>
        tickets.filter(
          (t) => !splitIds.includes(t.id) && !splitKeys.has(t.draw_key),
        ),
      slotId: 'split',
      source: 'split',
      action: 'undo',
      announcement: 'Đã hoàn tác các vé Lotto 5/35',
    });
  }
  return (
    <section
      className="next split"
      data-game="lotto535"
      aria-label="Kỳ chia giải Lotto 5/35"
    >
      <div className="next__info">
        <div className="ticket__head">
          <span className="game lg">{GAMES.lotto535.name}</span>
          <span className="tag wait">
            <Icon name="star" />
            Chia giải
          </span>
          <span className="next__t">
            quay {fmtTime(s.drawAt)}{' '}
            {dayLabel(vnDate(s.drawAt), now).toLowerCase()}: {rows.length} vé
          </span>
        </div>
        <p className="meta">
          Ngày này mỗi 10.000 đ nhận lại khoảng {per10k(rows[0].rtp)}, tốt nhất
          trong mọi trò. Trong ứng dụng Vietlott, mỗi lần đặt nhập được 6 dãy
          (A–F): nhập lần lượt từng nhóm dưới đây.
        </p>
        <div className="split__groups">
          {groups.map((g, i) => (
            <div key={i} className="split__group">
              <span className="cap">Lần đặt {i + 1}</span>
              <ol>
                {g.map((r, j) => (
                  <li key={r.slot.key} className={r.ticket ? 'is-done' : ''}>
                    <span className="split__l">{'ABCDEF'[j]}</span>
                    <Balls pick={r.pick} mini />
                    {r.ticket && <Icon name="check" />}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <div className="act done">
          {todo.length > 0 && !closed && (
            <>
              <Pay
                momo={momo}
                setMomo={setMomo}
                fee={fee}
                setFee={setFee}
                each
              />
              <label className="buy__k">
                <span className="meta">Số vé đã mua</span>
                <input
                  className="input num w-s"
                  type="number"
                  min={1}
                  max={todo.length}
                  value={k}
                  onChange={(e) => setN(Number(e.target.value) || 1)}
                  aria-label="Số vé đã mua"
                />
                <span className="meta">/ {todo.length}</span>
              </label>
              <button
                className="btn"
                type="button"
                disabled={busy || budgetExceeded}
                onClick={buySplit}
              >
                {k === todo.length
                  ? `Tôi đã mua cả ${k} vé`
                  : `Tôi đã mua ${k} vé đầu`}
              </button>
              <span className="buy__sum num">{fmtMoney(totalCost)}</span>
              {(bad || budgetMsg) && (
                <p className="notice is-error" role="alert">
                  <Icon name="alert" />
                  <span>{bad || budgetMsg}</span>
                </p>
              )}
            </>
          )}
          {done > 0 && (
            <span className="status ok">
              <Icon name="check" />
              Đã mua {done}/{rows.length}
            </span>
          )}
          {done > 0 && !closed && (
            <button
              className="btn ghost sm"
              type="button"
              disabled={busy}
              onClick={undoSplit}
            >
              Hoàn tác
            </button>
          )}
          {closed && todo.length > 0 && (
            <span className="status off">
              <Icon name="clock" />
              Đã hết hạn mua: {todo.length} vé chưa mua
            </span>
          )}
        </div>
      </div>
      {!closed && (
        <div className="next__clock">
          <span className="next__l">Hạn mua {fmtTime(s.closeAt)}, còn</span>
          <Clock target={s.closeAt} big onExpire={reload} />
        </div>
      )}
    </section>
  );
}

/** Public dashboard for guests: what the app is, how to use it, next draws, money back per 10.000 đ. */
function Guest({ ctx, now }: { ctx: Ctx; now: number }) {
  const first = upcoming(ctx, now)[0];
  return (
    <>
      <div className="hero">
        <div className="hero__text">
          <h1>Chơi Vietlott có kế hoạch</h1>
          <p className="lede">
            Đặt mức chi mỗi tháng. Ứng dụng chọn vé đáng mua nhất, nhắc giờ mua
            và tự dò kết quả.
          </p>
          <div className="done">
            <button className="btn" type="button" onClick={openAuth}>
              Bắt đầu lập kế hoạch
            </button>
          </div>
        </div>
        {first && (
          <div className="next hero__draw" data-game={first.g}>
            <div className="next__clock">
              <span className="game lg">{GAMES[first.g].name}</span>
              <span className="next__l">
                Kỳ {fmtId(first.g, first.id)} quay {fmtTime(first.slot.drawAt)},
                còn
              </span>
              <Clock target={first.slot.drawAt} big />
              {first.jt && <span className="next__s">{first.jt}</span>}
            </div>
          </div>
        )}
      </div>
      <GuestPreview ctx={ctx} now={now} />
      <section className="section" aria-labelledby="how-h">
        <h2 id="how-h">Cách dùng</h2>
        <Steps guest />
      </section>
      <Upcoming ctx={ctx} now={now} from={1} />
      <section className="section" aria-labelledby="back-h">
        <h2 id="back-h">Mỗi 10.000 đ tiền vé trả lại bao nhiêu</h2>
        <p className="meta">
          Trung bình lâu dài, sau thuế. Dưới 10.000 đ là lỗ.
        </p>
        <ReturnBars cur={jackpotsAt(ctx)(now)} />
      </section>
      <p className="meta fine links">
        <Link href="/ung-ho">Ủng hộ tác giả</Link>
        <Link href="/chinh-sach-rieng-tu">Chính sách quyền riêng tư</Link>
      </p>
    </>
  );
}

function GuestPreview({ ctx, now }: { ctx: Ctx; now: number }) {
  const [budget, setBudget] = useState(500_000);
  const p = vnParts(now);
  const sampleCtx = useMemo<Ctx>(
    () => ({
      ...ctx,
      history: [],
      tickets: [],
      settings: {
        ...ctx.settings,
        budget,
        plan: suggestPlan('return', budget),
      },
    }),
    [ctx, budget],
  );
  const month = useMemo(
    () => monthRows(sampleCtx, p.y, p.m).filter((r) => !r.slot.released),
    [sampleCtx, p.y, p.m],
  );
  const sample = useMemo(
    () =>
      todayRows(sampleCtx, now)
        .filter((r) => !r.slot.split)
        .slice(0, 3),
    [sampleCtx, now],
  );
  return (
    <section className="section guest-preview" aria-labelledby="preview-h">
      <div className="start-head">
        <h2 id="preview-h">Xem thử gợi ý vé hôm nay</h2>
        <div className="chips" role="group" aria-label="Mức chi thử nghiệm">
          {[300_000, 500_000, 1_000_000].map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={budget === b}
              onClick={() => setBudget(b)}
            >
              {fmtMoney(b)}
            </button>
          ))}
        </div>
      </div>
      <p className="meta">
        Với ngân sách <b className="num">{fmtMoney(budget)}/tháng</b>, kế hoạch
        dự kiến <b className="num">{month.length} vé</b> còn lại trong tháng{' '}
        {p.m} (<b className="num">{fmtMoney(month.length * 10_000)}</b>):
      </p>
      {sample.length > 0 ? (
        <ul className="guest-preview__list">
          {sample.map((r) => (
            <li
              key={`${r.game}_${r.slot.key}`}
              data-game={r.game}
              className="guest-preview__row"
            >
              <span className="game">{GAMES[r.game].name}</span>
              <span className="dayrow__t num">
                {fmtTime(r.slot.drawAt)}{' '}
                {dayLabel(vnDate(r.slot.drawAt), now).toLowerCase()}
              </span>
              <Balls pick={r.pick} mini />
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">
          Các kỳ mở thưởng kế tiếp sẽ được lên lịch tự động khi bạn lưu kế
          hoạch.
        </p>
      )}
      <div className="done">
        <button className="btn ghost sm" type="button" onClick={openAuth}>
          Lưu kế hoạch {fmtMoney(budget)}/tháng này
        </button>
      </div>
    </section>
  );
}
