'use client';
import Link from 'next/link';
// Hôm nay: 1-line budget bar, compact quick date bar (with optional 14-day strip), and ONE unified ticket list (no duplicate hero/day ticket),
// backed by the shared TicketSheet modal for custom picks, SMS paste, and late ticket recording.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  baseSlotKey,
  buy,
  buyMany,
  type Claim,
  type Ctx,
  canDeleteTicket,
  canEditTicketCore,
  chunkPickForMemory,
  claims,
  copyText,
  findFavorite,
  fmtId,
  fmtMoney,
  fmtTime,
  fmtTy,
  fmtVN,
  getAppHandoff,
  type HowToStep,
  handleAppLaunch,
  hasResult,
  howToSteps,
  isMobileAppDevice,
  isNetworkError,
  isPaused,
  isWrongDefaultDrawWindow,
  jackpotsAt,
  jackpotText,
  lastPaidByMomo,
  lotto535EveningGuard,
  momoFee,
  monthRows,
  pickText,
  pickToInputText,
  type Row,
  remainingBudget,
  restoreDeletedTicket,
  resultOf,
  type SlotState,
  signOutSafely,
  slotDrawId,
  slotState,
  slotTimingNotice,
  spoken,
  summarizeSplitSettlements,
  supabase,
  type Ticket,
  ticketsForSlot,
  todayRows,
  toggleFavoritePick,
  translateApiError,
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
import {
  enqueueOutbox,
  getOutboxTickets,
  OFFLINE_CACHE_NAME,
  registerOutboxAutoFlush,
} from '@/lib/outbox';
import type { GameCode, Pick } from '@/lib/picks';
import {
  breakEven,
  expectedReturn,
  gameJackpotEntry,
  isFreeMode,
  isTelemetryStale,
  mainJackpot,
  returnFloor,
  settingsFor,
  suggestPlan,
} from '@/lib/planner';
import { afterTax } from '@/lib/prizes';
import {
  addDays,
  bingoSlotById,
  GAMES,
  pad,
  type Slot,
  slotsBetween,
  vnDate,
  vnParts,
} from '@/lib/schedule';
import { APP_BUILD_SHA, APP_NAME, APP_VERSION } from '@/lib/version';
import { Balls } from './balls';
import { Clock } from './clock';
import { upcoming } from './community';
import { Fireworks } from './fireworks-ui';
import { GameLogo } from './game-logo';
import { openAuth, useCtx, useNow } from './hooks';
import { Icon } from './icons';
import { PwaPromptCard } from './pwa-prompt-card';
import { per10k, ReturnBars } from './returns';
import { SpeakButton } from './speak';
import { TicketSheet, type TicketSheetTarget } from './ticket-sheet';

type PendingHandoff = {
  game: GameCode;
  slotKey: string;
  pickLabel: string;
  appName: string;
  at: number;
  expectedId?: number | null;
  drawAt?: number;
  pick?: Pick;
  method?: string;
  copiedOnly?: boolean;
};
const HANDOFF_STORAGE_KEY = 'vf-pending-handoff';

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
  allowOfflineOptimistic?: boolean;
};
export type Act = (
  id: string,
  f: () => Promise<void>,
  opt?: OptimisticUpdate,
) => void;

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
      <fieldset className="seg" aria-label="Cách trả tiền">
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
      </fieldset>
      {!momo && (
        <label className="buy__k">
          <span className="meta">{each ? 'Phí mỗi vé' : 'Phí'}</span>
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

/** The other suggested number sets for one draw: tap one to use it, or tick several to buy them together. */
function CandidatePanel({
  row,
  selIdx,
  onSelect,
  onOpenSheet,
  primary,
  disabled,
}: {
  row: Row;
  selIdx: number;
  onSelect: (idx: number) => void;
  onOpenSheet?: (target: TicketSheetTarget) => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const cands = row.candidates ?? [];
  const [checked, setChecked] = useState<number[]>([0]);

  function toggleCheck(idx: number) {
    setChecked((prev) =>
      prev.includes(idx)
        ? prev.filter((x) => x !== idx)
        : [...prev, idx].sort((a, b) => a - b),
    );
  }

  return (
    <section
      className="cand-panel"
      aria-label={`Các bộ số gợi ý cho ${GAMES[row.game].name}`}
    >
      <ul className="cand-list">
        {cands.map((c, idx) => {
          const isSel = selIdx === idx;
          return (
            <li
              key={pickToInputText(c.pick)}
              className={`cand-item${isSel ? ' is-sel' : ''}`}
            >
              {onOpenSheet && (
                <input
                  type="checkbox"
                  checked={checked.includes(idx)}
                  disabled={disabled}
                  onChange={() => toggleCheck(idx)}
                  aria-label={`Chọn mua bộ số ${idx + 1}`}
                />
              )}
              <button
                type="button"
                className="cand-item__btn"
                aria-pressed={isSel}
                onClick={() => onSelect(idx)}
              >
                <Balls pick={c.pick} mini />
                <span className="meta cand-item__note">{c.note}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {onOpenSheet && checked.length >= 2 && (
        <button
          type="button"
          className="btn ghost sm"
          disabled={disabled}
          onClick={() =>
            onOpenSheet({
              kind: 'slot',
              row,
              primary,
              disabled,
              initialPicks: checked.map((i) => cands[i].pick),
            })
          }
        >
          Ghi {checked.length} bộ số{' '}
          <span className="num">
            {fmtMoney(checked.length * GAMES[row.game].stake)}
          </span>
        </button>
      )}
    </section>
  );
}

/** Primary quick action surfaced directly on open ticket cards: Đổi số (with Copy, Speak, Save Favorite, Candidates, and How-to folded under TicketMore). */
function TicketQuickActions({
  row,
  baseRow,
  onOpenSheet,
  primary,
  disabled,
  busy,
}: {
  row: Row;
  baseRow: Row;
  onOpenSheet: (target: TicketSheetTarget) => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="ticket-quick">
      <button
        className="linkish"
        type="button"
        disabled={busy || disabled}
        aria-label="Đổi số, dán SMS, chọn mệnh giá hoặc cách trả tiền"
        onClick={() =>
          onOpenSheet({
            kind: 'slot',
            row: baseRow,
            initialPick: row.pick,
            primary,
            disabled,
          })
        }
      >
        Đổi số
      </button>
    </div>
  );
}

/** Secondary actions folded under "Tùy chọn vé": Copy, Speak, Favorite, other candidate sets, how to buy, and expected-return rationale. */
function TicketMore({
  ctx,
  reload,
  row,
  baseRow,
  selIdx,
  onSelect,
  onOpenSheet,
  onStartHandoff,
  primary,
  disabled,
}: {
  ctx: Ctx;
  reload: () => void;
  row: Row;
  baseRow: Row;
  selIdx: number;
  onSelect: (idx: number) => void;
  onOpenSheet: (target: TicketSheetTarget) => void;
  onStartHandoff?: (h: PendingHandoff) => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const [panel, setPanel] = useState<'cand' | 'how' | 'why' | null>(null);
  const [copied, setCopied] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const favHit = ctx.user
    ? findFavorite(ctx.favorites, row.game, row.pick)
    : undefined;

  async function copy() {
    if (await copyText(pickToInputText(row.pick))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      onStartHandoff?.({
        game: row.game,
        slotKey: row.slot.key,
        pickLabel: pickText(row.pick),
        appName: 'ứng dụng mua vé',
        at: Date.now(),
        expectedId: row.slot.expectedId ?? null,
        drawAt: row.slot.drawAt,
        pick: row.pick,
        method: row.method,
        copiedOnly: true,
      });
    }
  }

  const tab = (k: 'cand' | 'how' | 'why', label: string) => (
    <button
      type="button"
      className="linkish"
      aria-expanded={panel === k}
      onClick={() => setPanel(panel === k ? null : k)}
    >
      {label}
    </button>
  );
  const jt = jackpotText(row.game, row.jackpots);
  return (
    <details className="more ticket-more">
      <summary aria-label={`Tùy chọn vé ${GAMES[row.game].name}`}>
        Tùy chọn vé
      </summary>
      <div className="ticket-more__links">
        <button
          className="linkish"
          type="button"
          onClick={copy}
          aria-label={copied ? 'Đã chép bộ số' : 'Sao chép bộ số'}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} />
          <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
        </button>
        <SpeakButton
          text={() => spoken(row.game, row.pick)}
          label="Đọc to bộ số"
        >
          Đọc to
        </SpeakButton>
        {ctx.user && (
          <button
            className={`linkish ticket-quick__fav${favHit ? ' is-saved' : ''}`}
            type="button"
            aria-label={
              favHit
                ? 'Đã lưu số yêu thích — chạm để bỏ lưu'
                : 'Lưu số yêu thích'
            }
            aria-pressed={Boolean(favHit)}
            disabled={favBusy}
            onClick={async () => {
              if (!ctx.user) return;
              setFavBusy(true);
              try {
                await toggleFavoritePick(
                  ctx.user.id,
                  ctx.favorites,
                  row.game,
                  row.pick,
                );
                reload();
              } catch {
                // Silent fallback; user can retry
              } finally {
                setFavBusy(false);
              }
            }}
          >
            <Icon name="star" size={15} filled={Boolean(favHit)} />
            <span>{favHit ? 'Đã lưu' : 'Lưu số'}</span>
          </button>
        )}
        {(baseRow.candidates?.length ?? 0) > 1 && tab('cand', 'Bộ số khác')}
        {tab('how', 'Cách mua')}
        {tab('why', 'Vì sao')}
      </div>
      {panel === 'cand' && (
        <CandidatePanel
          row={baseRow}
          selIdx={selIdx}
          onSelect={onSelect}
          onOpenSheet={onOpenSheet}
          primary={primary}
          disabled={disabled}
        />
      )}
      {panel === 'how' && (
        <ol className="howto__steps">
          {howToSteps(row).map((x) => (
            <li key={JSON.stringify(x)}>{renderHowToStep(x)}</li>
          ))}
        </ol>
      )}
      {panel === 'why' && (
        <p className="meta">
          {row.method}. {jt ? `${jt}. ` : ''}Mỗi 10.000 đ mua vé nhận lại khoảng{' '}
          {per10k(row.rtp)}. <Link href="/phuong-phap">Xem phương pháp</Link>
        </p>
      )}
    </details>
  );
}

const LOTTO_SPLIT_THRESHOLD = 12_000_000_000;

/** Compact live Jackpot strip on signed-in Today view: shows Power 6/55, Mega 6/45, and Lotto 5/35 jackpots with 1-tap TicketSheet launch. */
function LiveJackpotStrip({
  ctx,
  now,
  today,
  onSelectGame,
}: {
  ctx: Ctx;
  now: number;
  today: string;
  onSelectGame: (g: GameCode) => void;
}) {
  const curJk = jackpotsAt(ctx)(now);
  const effFloor = isFreeMode(ctx.settings)
    ? Math.max(GAMES.bingo18.rtp, returnFloor(ctx.settings, curJk))
    : returnFloor(ctx.settings, curJk);
  const items = (['power655', 'mega645', 'lotto535'] as const).map((g) => {
    const jp = mainJackpot(g, curJk);
    const r = expectedReturn(g, curJk);
    const splitToday =
      g === 'lotto535' && curJk?.lotto535?.split_date === today;
    const hot = splitToday || r >= effFloor;
    const need =
      g === 'lotto535'
        ? LOTTO_SPLIT_THRESHOLD
        : jp != null && jp > 0
          ? breakEven(g, curJk, effFloor)
          : null;
    const progress =
      splitToday || hot
        ? 1
        : jp != null && need != null && need > 0
          ? Math.max(0.08, Math.min(1, jp / need))
          : 0;
    const tag = splitToday
      ? 'Chia giải'
      : hot
        ? 'Đáng mua'
        : g === 'lotto535'
          ? 'Mốc 12 tỷ'
          : need != null
            ? `Cần ~${fmtTy(need)}`
            : 'Đang tích lũy';
    const upcomingSlots = slotsBetween(g, today, addDays(today, 7));
    const nextSlot =
      upcomingSlots.find((s) => s.drawAt > now) ?? upcomingSlots[0] ?? null;
    const sched = nextSlot
      ? nextSlot.date === today
        ? `Nay ${fmtTime(nextSlot.drawAt)}`
        : `${WEEK[(new Date(Date.parse(nextSlot.date)).getUTCDay() + 6) % 7]} ${fmtTime(nextSlot.drawAt)}`
      : '';
    return { g, jp, hot, splitToday, tag, progress, sched };
  });

  return (
    <section className="jp-strip" aria-label="Quỹ Jackpot tích lũy">
      <div className="jp-strip__head">
        <span className="jp-strip__title">Quỹ Jackpot tích lũy</span>
        <span className="meta jp-strip__hint">
          3 trò cộng dồn · chạm để ghi vé ngoài lịch
        </span>
      </div>
      {items.map(({ g, jp, hot, splitToday, tag, progress, sched }) => (
        <button
          key={g}
          type="button"
          className={`jp-strip__item${hot ? ' is-hot' : ''}`}
          data-game={g}
          onClick={() => onSelectGame(g)}
        >
          <span className="jp-strip__top">
            <GameLogo game={g} variant="badge" size={18} />
            <span className="jp-strip__name">{GAMES[g].name}</span>
          </span>
          {sched && <span className="jp-strip__sched num">{sched}</span>}
          <span className="jp-strip__bot">
            <strong className="jp-strip__val num">
              {jp != null ? fmtTy(jp) : '—'}
            </strong>
            <span
              className={`jp-strip__tag${splitToday ? ' is-split' : hot ? ' is-good' : ''}`}
            >
              {tag}
            </span>
          </span>
          <span className="jp-strip__meter" aria-hidden="true">
            <i style={{ '--w': progress } as React.CSSProperties} />
          </span>
          <span className="visually-hidden"> — Ghi vé</span>
        </button>
      ))}
    </section>
  );
}

/** A custom-scheme link does nothing when the app is not installed: if the page is still visible ~3 s after the tap (after
 * handleAppLaunch's 2.5 s store fallback had its chance), show a hint. */
function useLaunchHint() {
  const [stuck, setStuck] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visListenerRef = useRef<(() => void) | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (visListenerRef.current && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visListenerRef.current);
      visListenerRef.current = null;
    }
  }, []);

  useEffect(() => clear, [clear]);

  const arm = useCallback(() => {
    clear();
    setStuck(false);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setStuck(typeof document === 'undefined' ? false : !document.hidden);
    }, 3000);
    const onVis = () => {
      clear();
      setStuck(false);
    };
    visListenerRef.current = onVis;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis, { once: true });
    }
  }, [clear]);

  return [stuck, arm] as const;
}

function LaunchHint({ pick }: { pick?: Pick }) {
  return (
    <p className="notice" role="status">
      <Icon name="alert" />
      <span>
        Ứng dụng chưa mở thì hãy tự mở MoMo hoặc Vietlott SMS, bấm chọn từng số
        {pick ? (
          <>
            {' '}
            <b className="num">{chunkPickForMemory(pick)}</b>
          </>
        ) : null}
        . Bộ số cũng đã chép sẵn để đối chiếu.
      </span>
    </p>
  );
}

function DesktopHandoffNotice({
  appName,
  game,
  slot,
  pick,
  fallbackUrl,
}: {
  appName: string;
  game: GameCode;
  slot: Slot;
  pick?: Pick;
  fallbackUrl: string;
}) {
  return (
    <p className="notice" role="status">
      <Icon name="clock" />
      <span>
        {appName} chỉ nhận đặt vé trên điện thoại. Mở {appName} trên điện thoại
        của bạn, chọn {GAMES[game].name}
        {slot.expectedId != null ? ` kỳ ${fmtId(game, slot.expectedId)}` : ''}{' '}
        {pick ? (
          <>
            rồi bấm chọn <b className="num">{chunkPickForMemory(pick)}</b>.{' '}
          </>
        ) : (
          'rồi nhập các bộ số đã chép. '
        )}
        <a
          className="linkish"
          href={fallbackUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Trang giới thiệu
        </a>
      </span>
    </p>
  );
}

/** Clean 1-tap purchase action row: default 1-tap "Tôi đã mua", app handoff ("Mở MoMo" / "Mở Vietlott SMS") with auto-copy, and "Đổi số". */
function QuickBuyBar({
  ctx,
  row,
  now,
  act,
  busy,
  disabled = false,
  primary,
  setActiveSlot,
  onStartHandoff,
}: {
  ctx: Ctx;
  row: Row;
  now?: number;
  act: Act;
  busy: boolean;
  disabled?: boolean;
  primary?: boolean;
  setActiveSlot?: (slotId: string) => void;
  onStartHandoff?: (h: PendingHandoff) => void;
}) {
  const { game, slot, pick, method } = row;
  const wrongDraw = now != null && isWrongDefaultDrawWindow(game, slot, now);
  const quickDisabled = disabled || wrongDraw;
  const momo = lastPaidByMomo(ctx);
  const stake = GAMES[game].stake;
  const paidFee = momo ? momoFee(stake) : 0;
  const totalCost = stake + paidFee;
  const ym = slot.date.slice(0, 7);
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`
    : '';
  const handoff = getAppHandoff(game, momo);
  const [stuck, armHint] = useLaunchHint();
  const [desktopGuide, setDesktopGuide] = useState(false);

  function submitDefault(allowOver = false) {
    if (quickDisabled || (budgetExceeded && !allowOver) || !ctx.user) return;
    const slotId = `${game}_${slot.key}`;
    if (setActiveSlot) setActiveSlot(slotId);
    const newTicket: Ticket = {
      id: `${slotId}_${ctx.user.id}`,
      game,
      draw_key: slot.key,
      draw_date: slot.date,
      draw_ti: slot.ti,
      draw_id: slot.expectedId ?? null,
      draw_at: new Date(slot.drawAt).toISOString(),
      pick,
      method,
      stake,
      fee: paidFee,
      confirmed_at: new Date().toISOString(),
      actual_won: null,
      note: null,
    };
    const userId = ctx.user?.id;
    if (!userId) return;
    let enqueued = false;
    const enqueueCurrentTicket = () => {
      if (enqueued) return true;
      const ok = enqueueOutbox({
        id: newTicket.id,
        type: 'buy',
        userId,
        payload: {
          id: newTicket.id,
          game,
          draw_key: slot.key,
          draw_date: slot.date,
          draw_ti: slot.ti,
          draw_id: slot.expectedId ?? null,
          draw_at: newTicket.draw_at,
          pick,
          method,
          stake,
          fee: paidFee,
          note: null,
        },
        createdAt: Date.now(),
      });
      if (ok) enqueued = true;
      return ok;
    };
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline && !enqueueCurrentTicket()) {
      return;
    }
    act(
      slotId,
      async () => {
        try {
          await buy(userId, { game, slot, pick, method, stake }, () => paidFee);
        } catch (err: unknown) {
          if (isNetworkError(err)) {
            if (!enqueueCurrentTicket()) {
              throw new Error(
                'Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.',
              );
            }
          }
          throw err;
        }
      },
      {
        apply: (tickets) => [newTicket, ...tickets],
        slotId,
        source: primary ? 'next' : 'row',
        action: 'buy',
        announcement: `Đã ghi nhận mua vé ${GAMES[game].name}`,
        allowOfflineOptimistic: true,
      },
    );
  }

  return (
    <div className="buy">
      <div className="buy__row">
        <button
          className={primary ? 'btn' : 'btn ghost'}
          type="button"
          disabled={busy || budgetExceeded || quickDisabled}
          onClick={() => submitDefault(false)}
        >
          Tôi đã mua
        </button>
        {quickDisabled ? (
          <button
            className="btn ghost sm app-handoff"
            type="button"
            disabled
            aria-disabled="true"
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
            onClick={(e) => {
              void copyText(pickToInputText(pick));
              const mobile = isMobileAppDevice();
              onStartHandoff?.({
                game,
                slotKey: slot.key,
                pickLabel: pickText(pick),
                appName: handoff.appName,
                at: Date.now(),
                expectedId: slot.expectedId ?? null,
                drawAt: slot.drawAt,
                pick,
                method,
                copiedOnly: !mobile,
              });
              if (!mobile) {
                e.preventDefault();
                setDesktopGuide(true);
                return;
              }
              handleAppLaunch(e, handoff.deepLink, handoff.fallbackUrl);
              armHint();
            }}
          >
            <Icon name="external" />
            <span>
              {handoff.target === 'momo' ? 'Mở MoMo' : 'Mở Vietlott SMS'}
            </span>
          </a>
        )}
        <span className="buy__sum">
          <span className="num">{fmtMoney(totalCost)}</span>
          {momo ? <span className="meta">qua MoMo</span> : null}
        </span>
      </div>
      {stuck && <LaunchHint pick={pick} />}
      {desktopGuide && (
        <DesktopHandoffNotice
          appName={handoff.appName}
          game={game}
          slot={slot}
          pick={pick}
          fallbackUrl={handoff.fallbackUrl}
        />
      )}
      {budgetMsg && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>
            {budgetMsg}{' '}
            {!quickDisabled && (
              <button
                className="linkish"
                type="button"
                disabled={busy}
                onClick={() => submitDefault(true)}
              >
                Vẫn ghi vé này
              </button>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

function SmartClearHero({
  ctx,
  all,
  now,
  reload,
  onSelectDate,
}: {
  ctx: Ctx;
  all: Row[];
  now: number;
  reload: () => Promise<void> | void;
  onSelectDate?: (date: string) => void;
}) {
  const today = vnDate(now);
  const todayRowsAll = useMemo(
    () => all.filter((r) => r.slot.date === today),
    [all, today],
  );
  const todayBoughtRows = useMemo(
    () => todayRowsAll.filter((r) => Boolean(r.ticket)),
    [todayRowsAll],
  );

  const waitingDrawRows = useMemo(() => {
    return todayBoughtRows.filter((r) => {
      const t = r.ticket;
      if (!t) return false;
      if (t.actual_won != null) return false;
      const s = ctx.settlements[t.id];
      if (s && hasResult(s.status)) return false;
      return r.slot.drawAt > now;
    });
  }, [todayBoughtRows, ctx.settlements, now]);

  const highlightWaitingRow = useMemo(() => {
    if (waitingDrawRows.length === 0) return null;
    return [...waitingDrawRows].sort(
      (a, b) => a.slot.drawAt - b.slot.drawAt,
    )[0];
  }, [waitingDrawRows]);

  const todayOutcome = useMemo(() => {
    if (todayBoughtRows.length === 0) return null;
    let totalWon = 0;
    let wonCount = 0;
    let settledCount = 0;
    let checkingCount = 0;

    for (const r of todayBoughtRows) {
      const t = r.ticket;
      if (!t) continue;
      const s = ctx.settlements[t.id];
      const got =
        t.actual_won != null
          ? t.actual_won
          : s && hasResult(s.status)
            ? s.prize_rule == null
              ? (t.actual_won ?? 0)
              : (t.actual_won ?? s.prize_after_tax ?? 0)
            : 0;

      if (got > 0) {
        totalWon += got;
        wonCount++;
        settledCount++;
      } else if (
        s?.status === 'settled' ||
        s?.status === 'provisional' ||
        t.actual_won === 0
      ) {
        settledCount++;
      } else {
        checkingCount++;
      }
    }

    return { totalWon, wonCount, settledCount, checkingCount };
  }, [todayBoughtRows, ctx.settlements]);

  const nextUpcoming = useMemo(() => {
    const planned = all.find((r) => r.slot.drawAt > now && !r.slot.released);
    if (planned) {
      return {
        game: planned.game,
        drawAt: planned.slot.drawAt,
        date: planned.slot.date,
        drawId: slotDrawId(planned),
        isPlan: true,
      };
    }
    const upcomingList = upcoming(ctx, now);
    const first = upcomingList[0];
    if (first) {
      return {
        game: first.g,
        drawAt: first.slot.drawAt,
        date: first.slot.date,
        drawId: first.id,
        isPlan: false,
      };
    }
    return null;
  }, [all, ctx, now]);

  // State A: Tickets bought today with draw pending
  if (waitingDrawRows.length > 0 && highlightWaitingRow) {
    const drawId = slotDrawId(highlightWaitingRow);
    const pick = highlightWaitingRow.ticket?.pick ?? highlightWaitingRow.pick;
    return (
      <section
        className="next is-clear is-waiting-draw latest"
        data-game={highlightWaitingRow.game}
        aria-label="Vé đã mua đang chờ quay thưởng"
      >
        <div className="next__info">
          <div className="ticket__head">
            <span className="game lg is-with-logo">
              <GameLogo
                game={highlightWaitingRow.game}
                variant="full"
                height={32}
              />
              <span className="visually-hidden">
                {GAMES[highlightWaitingRow.game].name}
              </span>
            </span>
            <span className="next__t">
              quay {fmtTime(highlightWaitingRow.slot.drawAt)} hôm nay
              {drawId != null
                ? `, kỳ ${fmtId(highlightWaitingRow.game, drawId)}`
                : ''}
            </span>
          </div>
          <Balls pick={pick} />
          <p className="next__bought-status is-ok">
            <Icon name="check" />
            <span>
              Không còn vé nào cần mua lúc này · Đã mua vé, đang chờ quay thưởng
              {waitingDrawRows.length > 1
                ? ` (${waitingDrawRows.length} vé hôm nay)`
                : ''}
            </span>{' '}
            <Link className="linkish" href="/so-ve">
              Sổ vé
            </Link>
          </p>
        </div>
        <div className="next__clock">
          <span className="next__l">Quay thưởng sau</span>
          <Clock
            target={highlightWaitingRow.slot.drawAt}
            big
            onExpire={reload}
          />
        </div>
      </section>
    );
  }

  // State B: Tickets bought today with draw finished
  if (todayBoughtRows.length > 0) {
    const hasWon = todayOutcome && todayOutcome.totalWon > 0;
    const isChecking = todayOutcome && todayOutcome.checkingCount > 0;
    return (
      <section
        className={`next is-clear is-summary${nextUpcoming ? ' has-upcoming' : ''}`}
        aria-label="Tóm tắt kết quả vé hôm nay"
      >
        <div className="next__summary">
          <span className="next__ok">
            <Icon name={hasWon ? 'star' : 'check'} />
          </span>
          <div>
            <span className="next__t">
              {hasWon
                ? `Hôm nay trúng ${fmtMoney(todayOutcome.totalWon)}`
                : isChecking
                  ? 'Đã quay xong · Đang cập nhật kết quả…'
                  : 'Kết quả hôm nay: Chưa trúng giải'}
            </span>
            <p className="meta">
              {hasWon
                ? `${todayOutcome.wonCount} vé trúng trong ${todayBoughtRows.length} vé đã mua.`
                : isChecking
                  ? 'Hệ thống đang đối soát kết quả mở thưởng.'
                  : 'Đã hoàn tất các vé trong ngày.'}{' '}
              <Link href="/so-ve">Xem chi tiết trong Sổ vé →</Link>
            </p>
          </div>
        </div>
        {nextUpcoming &&
          (onSelectDate ? (
            <button
              type="button"
              className="next__upcoming is-action"
              onClick={() => onSelectDate(nextUpcoming.date)}
            >
              <span className="next__upcoming-head">
                <span className="next__l">
                  {nextUpcoming.isPlan
                    ? 'Vé kế tiếp theo kế hoạch'
                    : 'Kỳ quay kế tiếp'}
                </span>
                <span className="meta" aria-hidden="true">
                  Xem lịch →
                </span>
              </span>
              <span className="next__upcoming-body">
                <GameLogo game={nextUpcoming.game} variant="full" height={24} />
                <span>
                  {fmtTime(nextUpcoming.drawAt)}{' '}
                  {dayLabel(nextUpcoming.date, now).toLowerCase()}
                  {nextUpcoming.drawId != null
                    ? `, kỳ #${nextUpcoming.drawId}`
                    : ''}
                </span>
              </span>
            </button>
          ) : (
            <div className="next__upcoming">
              <span className="next__l">
                {nextUpcoming.isPlan
                  ? 'Vé kế tiếp theo kế hoạch'
                  : 'Kỳ quay kế tiếp'}
              </span>
              <div className="next__upcoming-body">
                <GameLogo game={nextUpcoming.game} variant="full" height={24} />
                <span>
                  {fmtTime(nextUpcoming.drawAt)}{' '}
                  {dayLabel(nextUpcoming.date, now).toLowerCase()}
                  {nextUpcoming.drawId != null
                    ? `, kỳ #${nextUpcoming.drawId}`
                    : ''}
                </span>
              </div>
            </div>
          ))}
      </section>
    );
  }

  // State C: No tickets bought today
  return (
    <section
      className={`next is-clear is-empty-plan${nextUpcoming ? ' has-upcoming' : ''}`}
      aria-label="Kế hoạch hôm nay"
    >
      <div className="next__summary">
        <span className="next__ok">
          <Icon name="check" />
        </span>
        <div>
          <span className="next__t">Không còn vé nào cần mua lúc này</span>
          <p className="meta">
            Không có vé nào cần mua hôm nay · Kế hoạch đã hoàn tất hoặc không có
            lịch quay.
          </p>
        </div>
      </div>
      {nextUpcoming &&
        (onSelectDate ? (
          <button
            type="button"
            className="next__upcoming is-action"
            onClick={() => onSelectDate(nextUpcoming.date)}
          >
            <span className="next__upcoming-head">
              <span className="next__l">
                {nextUpcoming.isPlan
                  ? 'Kỳ vé kế tiếp của bạn'
                  : 'Kỳ quay kế tiếp'}
              </span>
              <span className="meta" aria-hidden="true">
                Xem lịch →
              </span>
            </span>
            <span className="next__upcoming-body">
              <GameLogo game={nextUpcoming.game} variant="full" height={24} />
              <span>
                {fmtTime(nextUpcoming.drawAt)}{' '}
                {dayLabel(nextUpcoming.date, now).toLowerCase()}
                {nextUpcoming.drawId != null
                  ? `, kỳ #${nextUpcoming.drawId}`
                  : ''}
              </span>
            </span>
          </button>
        ) : (
          <div className="next__upcoming">
            <span className="next__l">
              {nextUpcoming.isPlan
                ? 'Kỳ vé kế tiếp của bạn'
                : 'Kỳ quay kế tiếp'}
            </span>
            <div className="next__upcoming-body">
              <GameLogo game={nextUpcoming.game} variant="full" height={24} />
              <span>
                {fmtTime(nextUpcoming.drawAt)}{' '}
                {dayLabel(nextUpcoming.date, now).toLowerCase()}
                {nextUpcoming.drawId != null
                  ? `, kỳ #${nextUpcoming.drawId}`
                  : ''}
              </span>
            </div>
          </div>
        ))}
    </section>
  );
}

export default function Plan() {
  const { ctx, err, reload, retry } = useCtx();
  const now = useNow();
  const [dismissedExpiredBanner, setDismissedExpiredBanner] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [resumeErr, setResumeErr] = useState('');
  const today = vnDate(now);
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const [busy, setBusy] = useState('');
  const [actErr, setActErr] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [sheetTarget, setSheetTarget] = useState<TicketSheetTarget | null>(
    null,
  );
  const [selCand, setSelCand] = useState<Record<string, number>>({});
  const [, setActiveSlot] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  // Buying the hero ticket swaps the card for the next one at once: say so where the user is looking, with an undo.
  const [bought, setBought] = useState<{
    id: string;
    slotId: string;
    text: string;
  } | null>(null);
  const [hideSteps, setHideSteps] = useState(false);
  const [optimisticTickets, setOptimisticTickets] = useState<Ticket[] | null>(
    null,
  );
  const [pendingHandoff, setPendingHandoff] = useState<PendingHandoff | null>(
    null,
  );
  const [handoffReturned, setHandoffReturned] = useState(false);
  const [deletedLateTicket, setDeletedLateTicket] = useState<Ticket | null>(
    null,
  );
  const pendingFocusRef = useRef<FocusTarget | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const targetEl = e.target instanceof Element ? e.target : null;
    if (
      targetEl?.closest(
        'button, a, input, select, textarea, summary, .scroll, .chips',
      )
    ) {
      touchStartRef.current = null;
      return;
    }
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const end = e.changedTouches[0];
    const deltaX = end.clientX - start.x;
    const deltaY = end.clientY - start.y;

    if (Math.abs(deltaX) > Math.abs(deltaY) * 2.2 && Math.abs(deltaX) >= 72) {
      if (deltaX < 0) {
        setDay((prev) => {
          const current = prev ?? today;
          if (current >= tomorrow) return prev;
          const target = addDays(current, 1);
          if (target > tomorrow) return tomorrow;
          navigator.vibrate?.(8);
          return target === today ? null : target;
        });
      } else {
        setDay((prev) => {
          const current = prev ?? today;
          if (current <= yesterday) return prev;
          const target = addDays(current, -1);
          if (target < yesterday) return yesterday;
          navigator.vibrate?.(8);
          return target === today ? null : target;
        });
      }
    }
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  useEffect(() => {
    try {
      if (localStorage.getItem('vf-hide-steps') === '1') setHideSteps(true);
      const raw = sessionStorage.getItem(HANDOFF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PendingHandoff;
        if (parsed?.at && Date.now() - parsed.at < 2 * 3600_000) {
          setPendingHandoff(parsed);
          setHandoffReturned(true);
        } else {
          sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
        }
      }
    } catch {}
  }, []);

  const startHandoff = (h: PendingHandoff) => {
    setPendingHandoff(h);
    setHandoffReturned(false);
    try {
      sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(h));
    } catch {}
  };

  const clearHandoff = () => {
    setPendingHandoff(null);
    setHandoffReturned(false);
    try {
      sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
    } catch {}
  };

  useEffect(() => {
    if (!pendingHandoff) return;
    const onReturn = () => {
      if (document.hidden) return;
      if (Date.now() - pendingHandoff.at > 800) setHandoffReturned(true);
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [pendingHandoff]);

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

  useEffect(() => {
    return registerOutboxAutoFlush(supabase, reload);
  }, [reload]);

  const effectiveCtx = useMemo(() => {
    if (!ctx) return null;
    let baseTickets = optimisticTickets ?? ctx.tickets;
    const outboxTickets = ctx.user ? getOutboxTickets(ctx.user.id) : [];
    if (outboxTickets.length > 0) {
      const existingIds = new Set(baseTickets.map((t) => t.id));
      baseTickets = [
        ...outboxTickets.filter((t) => !existingIds.has(t.id)),
        ...baseTickets,
      ];
    }
    return { ...ctx, tickets: baseTickets };
  }, [ctx, optimisticTickets]);

  const p = vnParts(now);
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
    let from = today;
    if (start < today) {
      from = earliest;
      if (start > earliest) from = start;
    }
    const end = addDays(today, 13);
    const out: string[] = [];
    for (let d = from; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }, [today, start]);

  const sel = day ?? today;
  const months = useMemo(
    () => [...new Set([...strip, sel].map((d) => d.slice(0, 7)))],
    [strip, sel],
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
        <div className="notice is-error err-box" role="alert">
          <Icon name="alert" />
          <div className="err-box__body">
            <span>Không kết nối được máy chủ kết quả lúc này.</span>
            <p className="meta">Chi tiết: {err}</p>
            <div className="done">
              <button className="btn sm" type="button" onClick={retry}>
                Thử lại
              </button>
              <Link className="btn ghost sm" href="/ket-qua?view=check">
                Dò vé thủ công
              </Link>
            </div>
          </div>
        </div>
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
  if (!ctx.user) {
    if (ctx.sessionExpired && !dismissedExpiredBanner) {
      return (
        <>
          <h1>Hôm nay</h1>
          <section
            className="session-recovery"
            role="alert"
            aria-label="Phiên đăng nhập đã hết hạn"
          >
            <div className="session-recovery__head">
              <Icon name="alert" />
              <span>
                Phiên đăng nhập
                {ctx.sessionEmail ? ` (${ctx.sessionEmail})` : ''} đã hết hạn
              </span>
            </div>
            <p className="meta">
              Đăng nhập lại để giữ nguyên kế hoạch và sổ vé cá nhân của bạn mà
              không mất dữ liệu đã lưu trên tài khoản.
            </p>
            <div className="session-recovery__acts">
              <button
                className="btn sm"
                type="button"
                onClick={(e) =>
                  openAuth({
                    trigger: e.currentTarget,
                    reason:
                      'Phiên đăng nhập đã hết hạn. Đăng nhập lại để lưu và đồng bộ tiếp mà không mất dữ liệu.',
                  })
                }
              >
                Đăng nhập lại
              </button>
              <button
                className="btn ghost sm"
                type="button"
                onClick={() => {
                  setDismissedExpiredBanner(true);
                  void signOutSafely();
                }}
              >
                Dùng tạm trên máy
              </button>
            </div>
          </section>
          <Guest ctx={effectiveCtx} now={now} />
        </>
      );
    }
    return <Guest ctx={effectiveCtx} now={now} />;
  }

  const open = rows.filter(
    (r) =>
      r.slot.date === today &&
      slotState(r, now, effectiveCtx.settings.pauseUntil) === 'open',
  );
  // Track B Hero Priority (F-04 / VIS-05): prioritize primary 18:00 draw (Max 3D Pro / Power 6/55 / Lotto 5/35 / Mega 6/45 / Max 3D)
  // over high-frequency 6-min Bingo18; Bingo18 collapses into a 1-line quick-buy strip below the Hero.
  const primaryHero = open.find((r) => !r.slot.split && r.game !== 'bingo18');
  const bingoQuick = primaryHero
    ? open.find((r) => !r.slot.split && r.game === 'bingo18')
    : undefined;
  const next = primaryHero ?? open.find((r) => !r.slot.split);
  const pausedUntil = effectiveCtx.settings.pauseUntil,
    paused = isPaused(pausedUntil, today);
  const split = rows.filter((r) => r.slot.date === today && r.slot.split);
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
    (!nextEntry?.fetched_at ||
      Number.isNaN(Date.parse(nextEntry.fetched_at)) ||
      isTelemetryStale(nextEntry, 12, now));
  const nextBlocked = nextIsJackpot && (nextConflict || nextStale);

  async function act(
    id: string,
    f: () => Promise<void>,
    opt?: OptimisticUpdate,
  ) {
    setBusy(id);
    setActErr('');
    setBought(null);
    if (opt?.action === 'buy' && opt.source === 'next' && opt.announcement) {
      const tid = `${opt.slotId}_${ctx?.user?.id}`;
      setBought({ id: tid, slotId: opt.slotId, text: opt.announcement });
      setTimeout(() => setBought((b) => (b?.id === tid ? null : b)), 10_000);
    }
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
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offlineErr = new Error(
          'Failed to fetch (offline network error)',
        ) as Error & { isNetwork?: boolean };
        offlineErr.isNetwork = true;
        throw offlineErr;
      }
      await f();
      await reload();
      setOptimisticTickets(null);
    } catch (e) {
      const isNet =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        isNetworkError(e);
      if (isNet && opt?.allowOfflineOptimistic) {
        // Offline buy backed by localStorage outbox: preserve optimistic ticket
        setActErr('');
      } else {
        const friendly = isNet
          ? 'Đang ngoại tuyến — thao tác này cần kết nối mạng để thực hiện.'
          : translateApiError(e);
        setOptimisticTickets(null);
        setBought(null);
        setActErr(friendly);
        if (opt) {
          setLiveAnnouncement(`Lỗi: ${friendly}`);
          pendingFocusRef.current = {
            slotId: opt.slotId,
            source: opt.source,
            action: opt.action,
            revert: true,
          };
        }
      }
    } finally {
      setBusy('');
    }
  }

  const heroSlotId =
    sel === today && next && !paused
      ? `${next.game}_${next.slot.key}`
      : undefined;
  const bingoQuickSlotId =
    sel === today && bingoQuick && !paused
      ? `${bingoQuick.game}_${bingoQuick.slot.key}`
      : undefined;
  const handoffRow =
    pendingHandoff &&
    handoffReturned &&
    (!pendingHandoff.copiedOnly || now - pendingHandoff.at < 15 * 60_000)
      ? [...rows, ...all].find(
          (r) =>
            r.game === pendingHandoff.game &&
            r.slot.key === pendingHandoff.slotKey &&
            !r.ticket &&
            now < r.slot.closeAt,
        )
      : undefined;
  const bingoHandoffActive =
    pendingHandoff?.game === 'bingo18' &&
    handoffReturned &&
    now - pendingHandoff.at < 20 * 60_000 &&
    !effectiveCtx.tickets.some(
      (t) =>
        t.game === 'bingo18' &&
        Date.parse(t.confirmed_at) >= pendingHandoff.at - 1000,
    );
  const bingoOrigSlot: Slot | null =
    bingoHandoffActive && pendingHandoff.expectedId != null
      ? bingoSlotById(pendingHandoff.expectedId)
      : bingoHandoffActive
        ? (handoffRow?.slot ?? null)
        : null;
  const bingoNextSlot: Slot | null =
    bingoOrigSlot?.expectedId != null
      ? (() => {
          const s = bingoSlotById(bingoOrigSlot.expectedId + 1);
          return s && s.date === bingoOrigSlot.date ? s : null;
        })()
      : null;
  const bingoHandoffPick = handoffRow?.pick ?? pendingHandoff?.pick;
  const bingoHandoffMethod =
    handoffRow?.method ?? pendingHandoff?.method ?? 'Tối ưu hoàn trả';

  const confirmBingoHandoffSlot = (targetSlot: Slot) => {
    const userId = effectiveCtx.user?.id;
    if (!bingoHandoffPick || !userId) return;
    const momo = lastPaidByMomo(effectiveCtx);
    const stake = GAMES.bingo18.stake;
    const fee = momo ? momoFee(stake) : 0;
    const slotId = `bingo18_${targetSlot.key}`;
    clearHandoff();
    act(slotId, async () => {
      await buy(
        userId,
        {
          game: 'bingo18',
          slot: targetSlot,
          pick: bingoHandoffPick,
          method: bingoHandoffMethod,
          stake,
        },
        () => fee,
      );
    });
  };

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

      <div className="home-head">
        <h1>Hôm nay</h1>
        <button
          className="btn ghost sm"
          type="button"
          onClick={() => setSheetTarget({ kind: 'free' })}
        >
          <Icon name="plus" />
          Ghi vé
        </button>
      </div>

      <BudgetStatusBar
        ctx={effectiveCtx}
        rows={thisMonth}
        m={p.m}
        ym={`${p.y}-${pad(p.m)}`}
      />

      {effectiveCtx.sessionExpired && !dismissedExpiredBanner && (
        <section
          className="session-recovery"
          role="alert"
          aria-label="Phiên đăng nhập đã hết hạn"
        >
          <div className="session-recovery__head">
            <Icon name="alert" />
            <span>
              Phiên đăng nhập
              {effectiveCtx.sessionEmail
                ? ` (${effectiveCtx.sessionEmail})`
                : ''}{' '}
              đã hết hạn
            </span>
          </div>
          <p className="meta">
            Đang hiển thị dữ liệu đã lưu trên máy. Đăng nhập lại để lưu vé mới
            và đồng bộ sổ vé mà không mất dữ liệu.
          </p>
          <div className="session-recovery__acts">
            <button
              className="btn sm"
              type="button"
              onClick={(e) =>
                openAuth({
                  trigger: e.currentTarget,
                  reason:
                    'Phiên đăng nhập đã hết hạn. Đăng nhập lại để lưu và đồng bộ tiếp mà không mất dữ liệu.',
                })
              }
            >
              Đăng nhập lại
            </button>
            <button
              className="btn ghost sm"
              type="button"
              onClick={() => {
                setDismissedExpiredBanner(true);
                void signOutSafely();
              }}
            >
              Dùng tạm trên máy
            </button>
          </div>
        </section>
      )}

      {bingoHandoffActive &&
      pendingHandoff &&
      bingoOrigSlot &&
      bingoHandoffPick ? (
        <section
          className="handoff-banner"
          aria-label="Xác nhận mua vé sau khi mở ứng dụng"
        >
          <span>
            {pendingHandoff.copiedOnly
              ? 'Vừa mua vé Bingo18 xong? Chọn đúng mã kỳ in trên vé hoặc dán SMS xác nhận.'
              : `Bạn vừa mở ${pendingHandoff.appName} mua Bingo18. Chọn đúng mã kỳ in trên vé.`}
          </span>
          <span className="handoff-banner__act">
            <button
              className="btn ghost sm"
              type="button"
              disabled={!!busy}
              onClick={() => confirmBingoHandoffSlot(bingoOrigSlot)}
            >
              Kỳ {fmtId('bingo18', bingoOrigSlot.expectedId)},{' '}
              {fmtTime(bingoOrigSlot.drawAt)}
            </button>
            {bingoNextSlot && (
              <button
                className="btn ghost sm"
                type="button"
                disabled={!!busy}
                onClick={() => confirmBingoHandoffSlot(bingoNextSlot)}
              >
                Kỳ {fmtId('bingo18', bingoNextSlot.expectedId)},{' '}
                {fmtTime(bingoNextSlot.drawAt)}
              </button>
            )}
            <button
              className="linkish"
              type="button"
              onClick={() => {
                const templateRow =
                  handoffRow ??
                  rows.find((r) => r.game === 'bingo18') ??
                  all.find((r) => r.game === 'bingo18');
                clearHandoff();
                if (templateRow) {
                  setSheetTarget({
                    kind: 'slot',
                    row: {
                      ...templateRow,
                      slot: bingoOrigSlot,
                      pick: bingoHandoffPick,
                      method: bingoHandoffMethod,
                    },
                    initialPick: bingoHandoffPick,
                    late: now >= bingoOrigSlot.closeAt,
                    openSms: true,
                  });
                } else {
                  setSheetTarget({ kind: 'free', defaultGame: 'bingo18' });
                }
              }}
            >
              Mã kỳ khác
            </button>
            <button className="linkish" type="button" onClick={clearHandoff}>
              Đóng
            </button>
          </span>
        </section>
      ) : (
        handoffRow &&
        pendingHandoff && (
          <section
            className="handoff-banner"
            aria-label="Xác nhận mua vé sau khi mở ứng dụng"
          >
            <span>
              {pendingHandoff.copiedOnly
                ? `Vừa mua vé ${GAMES[handoffRow.game].name}${
                    slotDrawId(handoffRow) != null
                      ? ` kỳ ${fmtId(handoffRow.game, slotDrawId(handoffRow))}`
                      : ''
                  } (bộ số ${pendingHandoff.pickLabel}) xong? Dán SMS xác nhận hoặc ghi vé ngay.`
                : `Bạn vừa mở ${pendingHandoff.appName} để mua ${
                    GAMES[handoffRow.game].name
                  }${
                    slotDrawId(handoffRow) != null
                      ? ` kỳ ${fmtId(handoffRow.game, slotDrawId(handoffRow))}`
                      : ''
                  }, bộ số ${pendingHandoff.pickLabel}. Mua xong thì xác nhận ở đây.`}
            </span>
            <span className="handoff-banner__act">
              <button
                className="btn ghost sm"
                type="button"
                disabled={!!busy}
                onClick={() => {
                  const userId = effectiveCtx.user?.id;
                  if (!userId) return;
                  const momo = lastPaidByMomo(effectiveCtx);
                  const stake = GAMES[handoffRow.game].stake;
                  const fee = momo ? momoFee(stake) : 0;
                  const slotId = `${handoffRow.game}_${handoffRow.slot.key}`;
                  const chosenPick = pendingHandoff.pick ?? handoffRow.pick;
                  const chosenMethod =
                    pendingHandoff.method ?? handoffRow.method;
                  clearHandoff();
                  act(slotId, async () => {
                    await buy(
                      userId,
                      {
                        game: handoffRow.game,
                        slot: handoffRow.slot,
                        pick: chosenPick,
                        method: chosenMethod,
                        stake,
                      },
                      () => fee,
                    );
                  });
                }}
              >
                Xác nhận đã mua
              </button>
              <button
                className="linkish"
                type="button"
                onClick={() => {
                  const chosenPick = pendingHandoff.pick ?? handoffRow.pick;
                  clearHandoff();
                  setSheetTarget({
                    kind: 'slot',
                    row: handoffRow,
                    initialPick: chosenPick,
                    openSms: true,
                  });
                }}
              >
                Dán SMS xác nhận
              </button>
              <button className="linkish" type="button" onClick={clearHandoff}>
                Đóng
              </button>
            </span>
          </section>
        )
      )}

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
            Số liệu jackpot{' '}
            {conflictJackpots.map((g) => GAMES[g].name).join(', ')} đang lệch
            giữa các nguồn.
          </span>
        </p>
      )}
      {!stale && staleJackpots.length > 0 && (
        <p className="notice" role="status">
          <Icon name="clock" />
          <span>
            Số liệu jackpot {staleJackpots.map((g) => GAMES[g].name).join(', ')}{' '}
            đang chờ cập nhật.
          </span>
        </p>
      )}

      <nav className="date-bar" aria-label="Chọn ngày xem vé">
        <div className="date-bar__quick">
          <button
            className="iconbtn sm"
            type="button"
            onClick={() => setDay(addDays(sel, -1))}
            aria-label="Ngày trước"
          >
            <Icon name="left" />
          </button>
          <fieldset className="seg" aria-label="Ngày nhanh">
            {[
              [yesterday, 'Hôm qua'],
              [today, 'Hôm nay'],
              [tomorrow, 'Ngày mai'],
            ].map(([d, label]) => (
              <button
                key={d}
                type="button"
                aria-pressed={sel === d}
                onClick={() => setDay(d === today ? null : d)}
              >
                {label}
              </button>
            ))}
          </fieldset>
          <button
            className="iconbtn sm"
            type="button"
            onClick={() => setDay(addDays(sel, 1))}
            aria-label="Ngày sau"
          >
            <Icon name="right" />
          </button>
        </div>
        <button
          className={`btn ghost sm date-bar__cal${sel === yesterday || sel === today || sel === tomorrow ? ' is-default' : ''}`}
          type="button"
          aria-expanded={calOpen}
          onClick={() => setCalOpen((v) => !v)}
        >
          <Icon name="calendar" />
          <span>
            {sel !== yesterday && sel !== today && sel !== tomorrow
              ? dayVN.format(Date.parse(sel))
              : 'Lịch 14 ngày'}
          </span>
        </button>
      </nav>

      {calOpen && (
        <section className="section strip" aria-label="Hai tuần tới">
          <Strip>
            {strip.map((d) => {
              const rs = all.filter(
                (r) => r.slot.date === d && (r.ticket || !r.slot.released),
              );
              const shortW =
                d === today
                  ? 'Nay'
                  : WEEK[(new Date(Date.parse(d)).getUTCDay() + 6) % 7];
              const dayNum = Number(d.slice(8));
              return (
                <li key={d}>
                  <button
                    type="button"
                    className={`strip__d${d === today ? ' is-today' : ''}${d === sel ? ' is-sel' : ''}`}
                    aria-pressed={d === sel}
                    onClick={() => setDay(d === today ? null : d)}
                    aria-label={`${shortW} ${dayNum} — ${dayLabel(d, now)}: ${rs.length ? `${rs.length} vé, đã mua ${rs.filter((r) => r.ticket).length}` : 'không có vé'}${rs.some((r) => r.slot.split) ? ', ngày Lotto chia giải' : ''}`}
                  >
                    <span className="strip__w">{shortW}</span>
                    <span className="strip__n num">{dayNum}</span>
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
        </section>
      )}

      <div
        className="ticket-swipe-area"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        {bought && (
          <p className="notice is-ok">
            <Icon name="check" />
            <span>
              {bought.text}. Bấm nhầm?{' '}
              <button
                className="linkish"
                type="button"
                disabled={!!busy}
                onClick={() =>
                  act(bought.id, () => undo(bought.id), {
                    apply: (tickets) =>
                      tickets.filter((x) => x.id !== bought.id),
                    slotId: bought.slotId,
                    source: 'next',
                    action: 'undo',
                    announcement: 'Đã hoàn tác vé vừa ghi',
                  })
                }
              >
                Hoàn tác
              </button>
            </span>
          </p>
        )}
        {deletedLateTicket && (
          <p className="notice" role="status">
            <Icon name="check" />
            <span>
              Đã xóa vé {GAMES[deletedLateTicket.game].name} (
              {pickText(deletedLateTicket.pick)}). Bấm nhầm?{' '}
              <button
                className="linkish"
                type="button"
                disabled={!!busy}
                onClick={() => {
                  const t = deletedLateTicket;
                  const uid = effectiveCtx.user?.id;
                  if (!uid) return;
                  setDeletedLateTicket(null);
                  act(t.id, () => restoreDeletedTicket(uid, t), {
                    apply: (tickets) => [t, ...tickets],
                    slotId: `${t.game}_${t.draw_key}`,
                    source: 'row',
                    action: 'buy',
                    announcement: `Đã khôi phục vé ${GAMES[t.game].name}`,
                  });
                }}
              >
                Hoàn tác
              </button>
            </span>
          </p>
        )}
        {claims(effectiveCtx, now).some((c) => c.daysLeft <= 14) && (
          <Claims ctx={effectiveCtx} now={now} reload={reload} act={act} />
        )}
        {sel === today &&
          (paused ? (
            <section className="next is-clear">
              <span className="next__ok">
                <Icon name="clock" />
              </span>
              <div>
                <span className="next__t">
                  Bạn đang tạm nghỉ, chơi lại từ ngày{' '}
                  {(pausedUntil ?? '')
                    .split('-')
                    .reverse()
                    .slice(0, 2)
                    .join('/')}
                </span>
                <p className="meta">
                  <button
                    className="linkish"
                    type="button"
                    disabled={resuming}
                    onClick={async () => {
                      const uid = effectiveCtx.user?.id;
                      if (!uid) {
                        setResumeErr('Hãy đăng nhập để bật lại kế hoạch.');
                        return;
                      }
                      if (navigator.onLine === false) {
                        setResumeErr(
                          'Đang mất kết nối. Hãy thử lại khi có mạng.',
                        );
                        return;
                      }
                      setResumeErr('');
                      setResuming(true);
                      try {
                        const { error } = await supabase
                          .from('vietlott_settings')
                          .update({ pause_until: null })
                          .eq('owner', uid);
                        if (error) {
                          setResumeErr(translateApiError(error));
                          return;
                        }
                        // a poll started before the update would still say "paused": wait for it, then read again
                        await reload();
                        await reload();
                      } catch (e) {
                        setResumeErr(translateApiError(e));
                      } finally {
                        setResuming(false);
                      }
                    }}
                  >
                    {resuming ? 'Đang bật lại...' : 'Chơi lại ngay'}
                  </button>
                  {' · '}
                  <Link href="/thiet-lap#pause-h">Đổi ngày</Link>
                </p>
                {resumeErr && (
                  <p className="notice is-error" role="alert">
                    <Icon name="alert" />
                    <span>{resumeErr}</span>
                  </p>
                )}
              </div>
            </section>
          ) : next ? (
            (() => {
              const nextSlotId = `${next.game}_${next.slot.key}`;
              const nextCandIdx = selCand[nextSlotId] ?? 0;
              const nextActiveCand = next.candidates?.[nextCandIdx];
              const activeNext =
                nextCandIdx > 0 && nextActiveCand
                  ? {
                      ...next,
                      pick: nextActiveCand.pick,
                      method: nextActiveCand.note,
                    }
                  : next;
              const nextDrawId = slotDrawId(next);
              const heroMomo = lastPaidByMomo(effectiveCtx);
              const heroStake = GAMES[next.game].stake;
              const heroCost = heroStake + (heroMomo ? momoFee(heroStake) : 0);
              return (
                <section
                  className="next latest"
                  key={nextSlotId}
                  data-game={next.game}
                  aria-label="Vé cần mua tiếp theo"
                >
                  <div className="next__info">
                    <div className="ticket__head">
                      <span className="game lg is-with-logo">
                        <GameLogo game={next.game} variant="full" height={32} />
                        <span className="visually-hidden">
                          {GAMES[next.game].name}
                        </span>
                      </span>
                      <span className="next__t">
                        quay {fmtTime(next.slot.drawAt)}{' '}
                        {dayLabel(vnDate(next.slot.drawAt), now).toLowerCase()}
                        {nextDrawId != null
                          ? `, kỳ ${fmtId(next.game, nextDrawId)}`
                          : ''}
                      </span>
                    </div>
                    <Balls pick={activeNext.pick} />
                    {nextBlocked && (
                      <p className="notice is-error" role="alert">
                        <Icon name="alert" />
                        <span>
                          {nextConflict
                            ? 'Chưa nên mua vé này. Số liệu jackpot đang lệch giữa các nguồn.'
                            : 'Chưa nên mua vé này. Số liệu jackpot đang chờ cập nhật.'}{' '}
                          <button
                            className="linkish"
                            type="button"
                            onClick={() =>
                              setSheetTarget({
                                kind: 'free',
                                defaultGame: next.game,
                              })
                            }
                          >
                            Đã mua rồi thì ghi vé
                          </button>
                        </span>
                      </p>
                    )}
                    {!nextBlocked &&
                      (() => {
                        const timingMsg = slotTimingNotice(
                          next.game,
                          next.slot,
                          now,
                        );
                        return timingMsg ? (
                          <p
                            className={
                              next.game === 'bingo18'
                                ? 'bingo-soft-warn'
                                : 'notice'
                            }
                            role="status"
                          >
                            {next.game !== 'bingo18' && <Icon name="clock" />}
                            <span>{timingMsg}</span>
                          </p>
                        ) : null;
                      })()}
                    <div className="ticket-sub-bar">
                      <TicketQuickActions
                        row={activeNext}
                        baseRow={next}
                        onOpenSheet={setSheetTarget}
                        primary
                        disabled={nextBlocked}
                        busy={!!busy}
                      />
                      <TicketMore
                        ctx={effectiveCtx}
                        reload={reload}
                        row={activeNext}
                        baseRow={next}
                        selIdx={nextCandIdx}
                        onSelect={(idx) =>
                          setSelCand((prev) => ({ ...prev, [nextSlotId]: idx }))
                        }
                        onOpenSheet={setSheetTarget}
                        onStartHandoff={startHandoff}
                        primary
                        disabled={nextBlocked}
                        busy={!!busy}
                      />
                    </div>
                  </div>
                  <div className="next__clock">
                    <span className="next__l">
                      Hạn mua {fmtTime(next.slot.closeAt)}, còn
                    </span>
                    <Clock target={next.slot.closeAt} big onExpire={reload} />
                  </div>
                  <div className="vf-stub-divider">
                    <div className="vf-stub-price">
                      <span className="vf-stub-price__amt">
                        {fmtMoney(heroCost)}
                      </span>
                      <span className="meta">
                        {heroMomo
                          ? 'Đã tính phí MoMo +3% · nơi này không bán vé'
                          : 'Giá ghi sổ · nơi này không bán vé'}
                      </span>
                    </div>
                    <QuickBuyBar
                      ctx={effectiveCtx}
                      row={activeNext}
                      now={now}
                      act={act}
                      busy={!!busy}
                      disabled={nextBlocked}
                      primary
                      setActiveSlot={setActiveSlot}
                      onStartHandoff={startHandoff}
                    />
                  </div>
                </section>
              );
            })()
          ) : (
            // open split rows (SplitCard below) still need buying: don't claim "nothing to buy" above them
            open.length === 0 && (
              <SmartClearHero
                ctx={effectiveCtx}
                all={all}
                now={now}
                reload={reload}
                onSelectDate={(d) => {
                  setDay(d === today ? null : d);
                  requestAnimationFrame(() => {
                    const el = document.getElementById('day-h');
                    if (!el) return;
                    const reduced =
                      typeof window !== 'undefined' &&
                      window.matchMedia('(prefers-reduced-motion: reduce)')
                        .matches;
                    el.scrollIntoView({
                      behavior: reduced ? 'auto' : 'smooth',
                      block: 'start',
                    });
                    el.focus({ preventScroll: true });
                  });
                }}
              />
            )
          ))}

        {sel === today &&
          !paused &&
          bingoQuick &&
          (() => {
            const bSlotId = `${bingoQuick.game}_${bingoQuick.slot.key}`;
            const bMomo = lastPaidByMomo(effectiveCtx);
            const bStake = GAMES.bingo18.stake;
            const bFee = bMomo ? momoFee(bStake) : 0;
            const bTotal = bStake + bFee;
            const bBudgetExceeded =
              bTotal > remainingBudget(effectiveCtx, today.slice(0, 7));
            const bDrawId = slotDrawId(bingoQuick);
            const bTiming = slotTimingNotice('bingo18', bingoQuick.slot, now);
            return (
              <div className="bingo-quick-wrap" data-game="bingo18">
                <section
                  className="bingo-quick-strip"
                  data-game="bingo18"
                  aria-label="Mua nhanh Bingo18 trong ngày"
                >
                  <div className="bingo-quick-strip__info">
                    <span className="game is-with-logo">
                      <GameLogo game="bingo18" variant="badge" size={18} />
                      <span>Bingo18</span>
                    </span>
                    <span className="meta vf-num">
                      {fmtTime(bingoQuick.slot.drawAt)}
                      {bDrawId != null
                        ? ` · kỳ ${fmtId('bingo18', bDrawId)}`
                        : ''}{' '}
                      · hạn {fmtTime(bingoQuick.slot.closeAt)} ·{' '}
                      <b>{fmtMoney(bTotal)}</b>
                    </span>
                    <Balls pick={bingoQuick.pick} mini />
                  </div>
                  <div className="bingo-quick-strip__acts">
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={Boolean(busy) || bBudgetExceeded}
                      onClick={() => {
                        const uid = effectiveCtx.user?.id;
                        if (!uid) return;
                        setActiveSlot(bSlotId);
                        const newTicket: Ticket = {
                          id: `${bSlotId}_${uid}`,
                          game: 'bingo18',
                          draw_key: bingoQuick.slot.key,
                          draw_date: bingoQuick.slot.date,
                          draw_ti: bingoQuick.slot.ti,
                          draw_id: bingoQuick.slot.expectedId ?? null,
                          draw_at: new Date(
                            bingoQuick.slot.drawAt,
                          ).toISOString(),
                          pick: bingoQuick.pick,
                          method: bingoQuick.method,
                          stake: bStake,
                          fee: bFee,
                          confirmed_at: new Date().toISOString(),
                          actual_won: null,
                          note: null,
                        };
                        act(
                          bSlotId,
                          () =>
                            buy(
                              uid,
                              {
                                game: 'bingo18',
                                slot: bingoQuick.slot,
                                pick: bingoQuick.pick,
                                method: bingoQuick.method,
                                stake: bStake,
                              },
                              () => bFee,
                            ),
                          {
                            apply: (tickets) => [newTicket, ...tickets],
                            slotId: bSlotId,
                            source: 'row',
                            action: 'buy',
                            announcement: 'Đã ghi nhận mua vé Bingo18',
                          },
                        );
                      }}
                    >
                      Tôi đã mua
                    </button>
                    <button
                      type="button"
                      className="linkish"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        setSheetTarget({ kind: 'slot', row: bingoQuick })
                      }
                    >
                      Đổi số
                    </button>
                  </div>
                </section>
                {bTiming && (
                  <p className="bingo-soft-warn" role="status">
                    {bTiming}
                  </p>
                )}
              </div>
            );
          })()}

        {effectiveCtx.tickets.length === 0 && !hideSteps && (
          <section className="section" aria-labelledby="start-h">
            <div className="start-head">
              <h2 id="start-h">Bắt đầu trong 3 bước</h2>
              <button className="linkish" type="button" onClick={dismissSteps}>
                Ẩn
              </button>
            </div>
            <Steps />
          </section>
        )}

        {!claims(effectiveCtx, now).some((c) => c.daysLeft <= 14) && (
          <Claims ctx={effectiveCtx} now={now} reload={reload} act={act} />
        )}

        {split.length > 0 && !paused && sel === today && (
          <SplitCard
            ctx={effectiveCtx}
            rows={split}
            now={now}
            busy={!!busy}
            act={act}
            setActiveSlot={setActiveSlot}
            onOpenSheet={setSheetTarget}
            onStartHandoff={startHandoff}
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

        <Day
          ctx={effectiveCtx}
          reload={reload}
          rows={all.filter((r) => r.slot.date === sel)}
          date={sel}
          now={now}
          busy={!!busy}
          act={act}
          heroSlotId={heroSlotId}
          bingoQuickSlotId={bingoQuickSlotId}
          nextBlocked={nextBlocked}
          pausedUntil={paused ? pausedUntil : null}
          selCand={selCand}
          onSelectCand={(slotId, idx) =>
            setSelCand((prev) => ({ ...prev, [slotId]: idx }))
          }
          setActiveSlot={setActiveSlot}
          onOpenSheet={setSheetTarget}
          onStartHandoff={startHandoff}
          onDeletedTicket={setDeletedLateTicket}
        />

        {!paused && sel === today && <SplitSoon ctx={effectiveCtx} now={now} />}

        {sel === today && (
          <LiveJackpotStrip
            ctx={effectiveCtx}
            now={now}
            today={today}
            onSelectGame={(g) =>
              setSheetTarget({ kind: 'free', defaultGame: g })
            }
          />
        )}
      </div>

      <PwaPromptCard ctx={effectiveCtx} now={now} />

      <TicketSheet
        ctx={effectiveCtx}
        now={now}
        target={sheetTarget}
        onClose={() => setSheetTarget(null)}
        onSaved={reload}
        act={act}
        setActiveSlot={setActiveSlot}
      />
    </>
  );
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
      hoặc{' '}
      <a
        href={momo.deepLink}
        data-fallback={momo.fallbackUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => handleAppLaunch(e, momo.deepLink, momo.fallbackUrl)}
      >
        {momo.label}
      </a>
      .
    </span>
  );
}

export function Steps({ guest }: { guest?: boolean }) {
  return (
    <ol className="steps3">
      <li>
        <b>Chọn kế hoạch</b>
        <span>
          Chi tối đa bao nhiêu mỗi tháng, mua lúc nào trong ngày.{' '}
          {guest ? '' : <Link href="/thiet-lap">Mở Kế hoạch</Link>}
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

function Strip({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (el)
      setEdge({
        start: el.scrollLeft <= 2,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
      });
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollWidth > el.clientWidth) {
      const active = el.querySelector<HTMLElement>(
        '.is-sel, .is-today, [aria-current="true"]',
      );
      if (active) {
        const targetLeft =
          active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
        el.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: 'instant' as ScrollBehavior,
        });
      }
    }
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, [measure]);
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
        className={`strip__days${!edge.start ? ' is-fade-left' : ''}${!edge.end ? ' is-fade-right' : ''}`}
        onScroll={measure}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && ref.current)
            drag.current = {
              x: e.clientX,
              left: ref.current.scrollLeft,
              moved: false,
            };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 4) d.moved = true;
          if (ref.current) ref.current.scrollLeft = d.left - dx;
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
  const visibleGames = games.slice(0, 3);
  const overflowCount = Math.max(0, games.length - visibleGames.length);
  return (
    <span className="cal__dots">
      {visibleGames.map((g) => (
        <i
          key={g}
          data-game={g}
          className={`dot ${state(rows.filter((r) => r.game === g))}`}
        />
      ))}
      {overflowCount > 0 && <span className="cal__more">+{overflowCount}</span>}
      {rows.some((r) => r.slot.split) && (
        <span className="cal__star">
          <Icon name="star" />
        </span>
      )}
    </span>
  );
}

function Claims({
  ctx,
  now,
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
      v[c.t.id] ??
      (c.amount == null ? '' : String(afterTax(c.amount, true, c.t.draw_date)));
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
      <h2 id="claim-h" className="visually-hidden">
        Bạn có vé trúng cần lĩnh thưởng
      </h2>
      {list.map((c) => (
        <details
          key={c.t.id}
          className={`more claim__item${c.daysLeft <= 7 ? ' is-urgent' : ''}`}
          data-game={c.t.game}
        >
          <summary>
            <Icon name="star" />
            <span className="claim__sum">
              <span className="game">{GAMES[c.t.game].name}</span>
              <span>
                trúng{' '}
                <b className="num">
                  {c.amount != null ? fmtMoney(c.amount) : c.label}
                </b>
              </span>
              {c.daysLeft <= 7 ? (
                <span className="claim__left is-urgent">
                  <Icon name="alert" size={14} />
                  Gấp · còn <b className="num">{c.daysLeft}</b> ngày để lĩnh
                </span>
              ) : (
                <span className="claim__left">
                  còn <b className="num">{c.daysLeft}</b> ngày để lĩnh
                </span>
              )}
            </span>
          </summary>
          <p>
            Kỳ {fmtId(c.t.game, c.t.draw_id)} ngày{' '}
            {(c.t.draw_date ?? '').split('-').reverse().join('/')}: {c.label}
            {c.amount != null ? `, ${fmtMoney(c.amount)}` : ''}. Hạn lĩnh{' '}
            {(c.deadline ?? '').split('-').reverse().join('/')}, quá hạn thì vé
            không còn giá trị.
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
                  : fmtMoney(afterTax(c.amount, true, c.t.draw_date))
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
          <p className="meta">
            Ghi số tiền đã nhận để ứng dụng tính đúng và thôi nhắc.
          </p>
        </details>
      ))}
      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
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
    <details className="more notice split-soon" data-game="lotto535">
      <summary>
        <Icon name="star" />
        <span>
          Dự phòng <b className="num">{fmtMoney(n * 10000)}</b> chờ chia giải
          Lotto 5/35 (<b className="num">{fmtTy(L.jackpot)}</b>/12 tỷ)
        </span>
      </summary>
      <p className="meta">
        Khi Jackpot vượt 12 tỷ mà không ai trúng thì kỳ 21:00 hôm sau chia phần
        vượt 12 tỷ cho các giải nhỏ.
      </p>
    </details>
  );
}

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
  const lastJsonRef = useRef('');
  const rowKey = rows
    .map(
      (r) =>
        `${r.game}:${r.slot.key}:${r.ticket ? `${r.ticket.id}:${r.ticket.actual_won ?? ''}` : 'none'}`,
    )
    .join('|');

  // biome-ignore lint/correctness/useExhaustiveDependencies: recompute offline snapshot only when rowKey or pausedUntil changes
  const { days, json } = useMemo(() => {
    const d = [...new Set(rows.map((r) => r.slot.date))].sort().map((date) => {
      const splitList = rows.filter(
        (r) => r.slot.date === date && r.slot.split && !r.slot.released,
      );
      const splitGroups = Array.from(
        { length: Math.ceil(splitList.length / 6) },
        (_, gi) => {
          const grp = splitList.slice(gi * 6, gi * 6 + 6);
          const first = grp[0];
          const drawId = first ? slotDrawId(first) : null;
          const lines = grp.map((r, li) => {
            const st = slotState(r, now, pausedUntil);
            const chosen = r.ticket?.pick ?? r.pick;
            return {
              label: 'ABCDEF'[li] ?? String(li + 1),
              numbers: pickText(chosen),
              raw: pickToInputText(chosen),
              status:
                st === 'open' || st === 'later'
                  ? `cần mua trước ${fmtTime(r.slot.closeAt)}`
                  : WORD[st],
            };
          });
          return {
            index: gi + 1,
            time: first ? fmtTime(first.slot.drawAt) : '21:00',
            id: drawId != null ? fmtId('lotto535', drawId) : '',
            lines,
            copyBlock: lines.map((l) => `${l.label}: ${l.raw}`).join('\n'),
          };
        },
      );
      return {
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
            const drawId = slotDrawId(r);
            const chosen = r.ticket?.pick ?? r.pick;
            return {
              game: GAMES[r.game].name,
              time: fmtTime(r.slot.drawAt),
              id: drawId != null ? fmtId(r.game, drawId) : '',
              numbers: pickText(chosen),
              raw: pickToInputText(chosen),
              status:
                st === 'open' || st === 'later'
                  ? `cần mua trước ${fmtTime(r.slot.closeAt)}`
                  : WORD[st],
            };
          }),
        split: splitList.length,
        splitGroups,
      };
    });
    return { days: d, json: JSON.stringify(d) };
  }, [rowKey, pausedUntil]);

  const daysRef = useRef(days);
  daysRef.current = days;

  useEffect(() => {
    if (!('caches' in window) || json === lastJsonRef.current) return;
    lastJsonRef.current = json;
    const nowTime = Date.now();
    caches
      .open(OFFLINE_CACHE_NAME)
      .then((c) =>
        c.put(
          '/__vf-today',
          new Response(
            JSON.stringify({ savedAt: nowTime, days: daysRef.current }),
            {
              headers: { 'content-type': 'application/json' },
            },
          ),
        ),
      )
      .catch(() => {});
  }, [json]);
  return null;
}

/** One plain line: money left this month and tickets bought, linking to /so-ve. */
function BudgetStatusBar({
  ctx,
  rows,
  m,
  ym,
}: {
  ctx: Ctx;
  rows: Row[];
  m: number;
  ym: string;
}) {
  const [yy, mm] = ym.split('-').map(Number);
  const mSettings = settingsFor(ctx.history, yy, mm, ctx.settings);
  const free = isFreeMode(mSettings);
  const live = rows.filter((r) => r.ticket || !r.slot.released),
    bought = live.filter((r) => r.ticket);
  const spent = bought.reduce(
    (a, r) => (r.ticket ? a + r.ticket.stake + (r.ticket.fee ?? 0) : a),
    0,
  );
  const left = Math.max(0, mSettings.budget - spent);
  const over = !free && spent > mSettings.budget;
  const spentRatio =
    !free && mSettings.budget > 0 ? Math.min(1, spent / mSettings.budget) : 0;
  const lottoSplitTickets = mSettings.plan.lotto535?.on
    ? (mSettings.plan.lotto535.splitTickets ?? 0)
    : 0;
  const reserveAmt =
    !free && lottoSplitTickets > 0
      ? lottoSplitTickets * GAMES.lotto535.stake
      : 0;
  const reserveRatio =
    !free && mSettings.budget > 0 && reserveAmt > 0
      ? Math.min(Math.max(0, 1 - spentRatio), reserveAmt / mSettings.budget)
      : 0;
  const midMonthStart =
    ctx.settings.startDate?.startsWith(ym) &&
    ctx.settings.startDate.slice(8) > '01'
      ? ctx.settings.startDate
      : null;

  return (
    <div className="budget-pill-wrap budget-status budget-bar">
      <Link
        className={`budget-pill${over ? ' is-over' : ''}${!free && mSettings.budget > 0 ? ' has-bar' : ''}`}
        href="/so-ve"
        title={
          reserveAmt > 0
            ? `Đã để dành ${fmtMoney(reserveAmt)} cho kỳ chia giải Lotto 5/35`
            : undefined
        }
      >
        {free ? (
          <span>
            Tháng {m} đã chi <b className="num">{fmtMoney(spent)}</b>,{' '}
            <b className="num">{bought.length}</b> vé
          </span>
        ) : (
          <span>
            Tháng {m} còn <b className="num">{fmtMoney(left)}</b>, đã mua{' '}
            <b className="num">
              {bought.length}/{live.length}
            </b>{' '}
            vé
            {reserveAmt > 0 && !over ? ' · có dự phòng chia giải' : ''}
          </span>
        )}
        {!free && mSettings.budget > 0 && (
          <span className="budget-pill__bar" aria-hidden="true">
            <i
              className="budget-pill__spent"
              style={{ '--w': spentRatio } as React.CSSProperties}
            />
            {reserveRatio > 0 && (
              <i
                className="budget-pill__reserve"
                style={{ '--w': reserveRatio } as React.CSSProperties}
              />
            )}
          </span>
        )}
      </Link>
      {midMonthStart && (
        <span className="meta budget-pill__meta">
          Lịch tính từ ngày{' '}
          {(midMonthStart ?? '').split('-').reverse().join('/')}.{' '}
          <Link href="/thiet-lap">Đổi ngày</Link>
        </span>
      )}
      {over && (
        <p className="notice is-error summary__over" role="status">
          <Icon name="alert" />
          <span>
            Nên dừng mua tới tháng sau. Tháng này đã chi {fmtMoney(spent)}, vượt
            mức {fmtMoney(mSettings.budget)}.
          </span>
        </p>
      )}
    </div>
  );
}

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
    const userId = ctx.user?.id;
    if (!userId) return;
    setBad('');
    if (setActiveSlot) setActiveSlot('day-bulk');
    const newTickets: Ticket[] = pending.map((r) => {
      const stake = GAMES[r.game].stake;
      const fee = momo ? momoFee(stake) : 0;
      return {
        id: `${r.game}_${r.slot.key}_${userId}`,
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
          userId,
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
    <section className="day__bulk" aria-label="Xác nhận mua tất cả vé">
      <div className="day__bulk-row">
        <button
          className="btn ghost"
          type="button"
          disabled={busy || budgetExceeded}
          onClick={submitBulk}
        >
          Đã mua cả {pending.length} vé
        </button>
        <span className="buy__sum num">{fmtMoney(totalCost)}</span>
        <label className="check-line day__bulk-pay">
          <input
            type="checkbox"
            checked={momo}
            onChange={(e) => setMomo(e.target.checked)}
            aria-label="Tính thêm phí mua hộ qua MoMo (+3%, chỉ để ghi sổ — ứng dụng không bán vé)"
          />
          <span>
            Tính thêm phí mua hộ qua MoMo (+3%, chỉ để ghi sổ — ứng dụng không
            bán vé)
          </span>
        </label>
      </div>
      {(bad || budgetMsg) && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{bad || budgetMsg}</span>
        </p>
      )}
    </section>
  );
}

/** Single unified ticket list for the selected date: excludes heroSlotId when already displayed at top of Today. */
function Day({
  ctx,
  reload,
  rows,
  date,
  now,
  busy,
  act,
  heroSlotId,
  bingoQuickSlotId,
  nextBlocked,
  pausedUntil,
  selCand,
  onSelectCand,
  setActiveSlot,
  onOpenSheet,
  onStartHandoff,
  onDeletedTicket,
}: {
  ctx: Ctx;
  reload: () => void;
  rows: Row[];
  date: string;
  now: number;
  busy: boolean;
  act: Act;
  heroSlotId?: string;
  bingoQuickSlotId?: string;
  nextBlocked?: boolean;
  pausedUntil: string | null;
  selCand: Record<string, number>;
  onSelectCand: (slotId: string, idx: number) => void;
  setActiveSlot?: (slotId: string) => void;
  onOpenSheet: (target: TicketSheetTarget) => void;
  onStartHandoff?: (h: PendingHandoff) => void;
  onDeletedTicket?: (t: Ticket) => void;
}) {
  const splitDrawIds = new Set(
    rows
      .filter((r) => r.slot.split && (r.ticket || !r.slot.released))
      .map((r) => `${r.game}_${r.slot.date}_${r.slot.ti}`),
  );
  const isSplitMember = (r: Row) =>
    (r.slot.split ||
      splitDrawIds.has(`${r.game}_${r.slot.date}_${r.slot.ti}`)) &&
    Boolean(r.ticket || !r.slot.released);
  const skipped = rows.filter((r) => r.slot.released && !r.ticket),
    splitRows = rows.filter(isSplitMember);
  const allRegular = rows.filter(
    (r) => !(r.slot.released && !r.ticket) && !isSplitMember(r),
  );
  const list = allRegular.filter((r) => {
    const sid = `${r.game}_${r.slot.key}`;
    return sid !== heroSlotId && sid !== bingoQuickSlotId;
  });

  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const [openDayGroups, setOpenDayGroups] = useState<Record<string, boolean>>(
    {},
  );

  const pendingAll = allRegular
    .filter(
      (r) =>
        slotState(r, now, pausedUntil) === 'open' &&
        !isWrongDefaultDrawWindow(r.game, r.slot, now),
    )
    .map((r) => {
      const slotId = `${r.game}_${r.slot.key}`;
      const candIdx = selCand[slotId] ?? 0;
      const activeCand = r.candidates?.[candIdx];
      return candIdx > 0 && activeCand
        ? { ...r, pick: activeCand.pick, method: activeCand.note }
        : r;
    });
  const eligibleUndo = allRegular.filter(
    (r) => r.ticket && now < r.slot.closeAt,
  );
  const canBatchUndo =
    allRegular.length >= 2 &&
    allRegular.every((r) => r.ticket) &&
    eligibleUndo.length > 0;

  function undoAll() {
    if (setActiveSlot) setActiveSlot('day-bulk');
    const ids = eligibleUndo.flatMap((r) => (r.ticket ? [r.ticket.id] : []));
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

  // If the only ticket of Today is already shown in the hero card above, keep #day-h accessible without rendering an empty duplicate box
  if (
    heroSlotId &&
    list.length === 0 &&
    splitRows.length === 0 &&
    skipped.length === 0
  ) {
    return (
      <h2 id="day-h" tabIndex={-1} className="visually-hidden">
        {dayLabel(date, now)}
      </h2>
    );
  }

  const headingText = heroSlotId
    ? 'Các vé khác hôm nay'
    : `${dayLabel(date, now)}${
        date !== vnDate(now) &&
        date !== addDays(vnDate(now), -1) &&
        date !== addDays(vnDate(now), 1)
          ? ''
          : `, ${dayVN.format(Date.parse(date))}`
      }`;

  return (
    <section className="section day" aria-labelledby="day-h">
      <div className="day__head">
        <h2 id="day-h" tabIndex={-1}>
          {headingText}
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
      {date > vnDate(now) && rows.length > 0 && (
        <p className="meta day__future-note">
          Lịch dự kiến theo ngân sách — số gợi ý tự cập nhật sau mỗi kỳ quay.
        </p>
      )}
      {pendingAll.length >= 2 && (
        <DayBulkBar
          ctx={ctx}
          pending={pendingAll}
          date={date}
          busy={busy}
          act={act}
          setActiveSlot={setActiveSlot}
        />
      )}
      <ul className="dayrows">
        {(() => {
          const renderDayRow = (r: Row) => {
            const st = slotState(r, now, pausedUntil),
              closed = now >= r.slot.closeAt,
              t = r.ticket;
            const outboxIds = new Set(
              getOutboxTickets(ctx.user?.id).map((ot) => ot.id),
            );
            const isOutbox = t ? outboxIds.has(t.id) : false;
            const slotId = `${r.game}_${r.slot.key}`;
            const candIdx = selCand[slotId] ?? 0;
            const activeCand = r.candidates?.[candIdx];
            const activeRow =
              candIdx > 0 && activeCand
                ? { ...r, pick: activeCand.pick, method: activeCand.note }
                : r;
            const rowDisabled =
              heroSlotId === slotId ? Boolean(nextBlocked) : false;
            // Same order as monthRows (key length, then key): base, #2, #3, …, #10 → reads vé 1/N … N/N top to bottom.
            const slotTickets = t
              ? ticketsForSlot(
                  ctx.tickets,
                  r.game,
                  baseSlotKey(r.slot.key),
                ).sort(
                  (a, b) =>
                    a.draw_key.length - b.draw_key.length ||
                    (a.draw_key < b.draw_key ? -1 : 1),
                )
              : [];
            const slotCount = slotTickets.length;
            const slotIdx = t
              ? slotTickets.findIndex((x) => x.id === t.id) + 1
              : 0;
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
            const tooOld = r.slot.drawAt <= now - 30 * 86400_000;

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
                onKeyDown={
                  won && t
                    ? (e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          e.preventDefault();
                          setFwKey((prev) => ({
                            ...prev,
                            [t.id]: (prev[t.id] ?? 0) + 1,
                          }));
                        }
                      }
                    : undefined
                }
              >
                {won && t && <Fireworks replayKey={fwKey[t.id] ?? 0} />}
                <span className="game">{GAMES[r.game].name}</span>
                <span className="dayrow__t num">
                  {fmtTime(r.slot.drawAt)}
                  {slotDrawId(r) != null
                    ? `, kỳ ${fmtId(r.game, slotDrawId(r))}`
                    : ''}
                </span>
                <Balls
                  pick={
                    st === 'open' || st === 'later'
                      ? activeRow.pick
                      : (t?.pick ?? r.pick)
                  }
                  mini
                />
                <span className="dayrow__act">
                  {t && st === 'bought' ? (
                    <>
                      {isOutbox && (
                        <span className="status off outbox-badge">
                          <Icon name="clock" />
                          Chờ đồng bộ
                        </span>
                      )}
                      {won ? (
                        <>
                          <span className="tag win">
                            {res?.text ?? ''}
                            {got > 0 ? ` +${fmtMoney(got)}` : ''}
                          </span>
                          {slotCount > 1 && slotIdx > 0 && (
                            <span className="meta">{`vé ${slotIdx}/${slotCount}`}</span>
                          )}
                        </>
                      ) : (
                        <span className="status ok">
                          <Icon name="check" />
                          Đã mua
                          {slotCount > 1 && slotIdx > 0
                            ? ` · vé ${slotIdx}/${slotCount}`
                            : ''}
                          {t.method === 'Tự chọn' ? ', số tự chọn' : ''}
                        </span>
                      )}
                      {!won &&
                        res &&
                        res.stage !== 'waiting' &&
                        (res.stage === 'checking' ? (
                          <span className="live-pill" role="status">
                            <span className="live-dot" aria-hidden="true" />
                            {res.text}
                          </span>
                        ) : (
                          <span
                            className={
                              res.stage === 'lost' ? 'meta' : 'tag wait'
                            }
                          >
                            {res.text}
                          </span>
                        ))}
                      {ctx.user &&
                        (() => {
                          const favHit = findFavorite(
                            ctx.favorites,
                            r.game,
                            t.pick,
                          );
                          return (
                            <button
                              className={`btn ghost sm ticket-quick__fav${favHit ? ' is-saved' : ''}`}
                              type="button"
                              aria-label={
                                favHit
                                  ? 'Bỏ lưu bộ số yêu thích'
                                  : 'Lưu số yêu thích'
                              }
                              aria-pressed={Boolean(favHit)}
                              disabled={busy}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!ctx.user) return;
                                try {
                                  await toggleFavoritePick(
                                    ctx.user.id,
                                    ctx.favorites,
                                    r.game,
                                    t.pick,
                                  );
                                  reload();
                                } catch {
                                  // Avoid unhandled rejection; user can retry
                                }
                              }}
                            >
                              <Icon
                                name="star"
                                size={15}
                                filled={Boolean(favHit)}
                              />
                              <span>{favHit ? 'Đã lưu' : 'Lưu số'}</span>
                            </button>
                          );
                        })()}
                      {t.note && <span className="meta">{t.note}</span>}
                      {!closed && (
                        <>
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
                                      x.id !== t.id &&
                                      !(
                                        x.game === r.game &&
                                        x.draw_key === r.slot.key
                                      ),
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
                          {canEditTicketCore(t, now) && (
                            <button
                              className="btn ghost sm"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onOpenSheet({ kind: 'edit', ticket: t })
                              }
                            >
                              Sửa vé
                            </button>
                          )}
                          <button
                            className="btn ghost sm"
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onOpenSheet({ kind: 'slot', row: r })
                            }
                          >
                            Ghi thêm vé
                          </button>
                        </>
                      )}
                      {closed && canEditTicketCore(t, now) && (
                        <button
                          className="btn ghost sm"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onOpenSheet({ kind: 'edit', ticket: t })
                          }
                        >
                          Sửa vé
                        </button>
                      )}
                      {closed && canDeleteTicket(t, now) && (
                        <button
                          className="btn ghost sm btn--danger dayrow__del"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (setActiveSlot) setActiveSlot(slotId);
                            act(
                              t.id,
                              async () => {
                                await undo(t.id);
                                onDeletedTicket?.(t);
                              },
                              {
                                apply: (tickets) =>
                                  tickets.filter((x) => x.id !== t.id),
                                slotId,
                                source: 'row',
                                action: 'undo',
                                announcement: `Đã xóa vé ghi bù ${GAMES[r.game].name}`,
                              },
                            );
                          }}
                        >
                          Xóa vé
                        </button>
                      )}
                    </>
                  ) : st === 'missed' ? (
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
                          onClick={() =>
                            onOpenSheet({ kind: 'slot', row: r, late: true })
                          }
                        >
                          Ghi bù
                        </button>
                      )}
                    </>
                  ) : st === 'paused' ? (
                    <span className="status off">
                      <Icon name="clock" />
                      Tạm nghỉ
                    </span>
                  ) : st === 'open' ? (
                    <>
                      {(() => {
                        const timingMsg = slotTimingNotice(r.game, r.slot, now);
                        return timingMsg ? (
                          <p className="notice" role="status">
                            <Icon name="clock" />
                            <span>{timingMsg}</span>
                          </p>
                        ) : null;
                      })()}
                      <QuickBuyBar
                        ctx={ctx}
                        row={activeRow}
                        now={now}
                        act={act}
                        busy={busy}
                        disabled={rowDisabled}
                        setActiveSlot={setActiveSlot}
                        onStartHandoff={onStartHandoff}
                      />
                      <div className="ticket-sub-bar">
                        <TicketQuickActions
                          row={activeRow}
                          baseRow={r}
                          onOpenSheet={onOpenSheet}
                          disabled={rowDisabled}
                          busy={busy}
                        />
                        <TicketMore
                          ctx={ctx}
                          reload={reload}
                          row={activeRow}
                          baseRow={r}
                          selIdx={candIdx}
                          onSelect={(idx) => onSelectCand(slotId, idx)}
                          onOpenSheet={onOpenSheet}
                          onStartHandoff={onStartHandoff}
                          disabled={rowDisabled}
                          busy={busy}
                        />
                      </div>
                    </>
                  ) : r.game === 'bingo18' ? (
                    <span className="meta">Mở bán từ 06:00 đến 21:53</span>
                  ) : (
                    <>
                      {(() => {
                        const timingMsg = slotTimingNotice(r.game, r.slot, now);
                        return timingMsg ? (
                          <p className="notice" role="status">
                            <Icon name="clock" />
                            <span>{timingMsg}</span>
                          </p>
                        ) : null;
                      })()}
                      <Later>
                        <QuickBuyBar
                          ctx={ctx}
                          row={activeRow}
                          now={now}
                          act={act}
                          busy={busy}
                          setActiveSlot={setActiveSlot}
                          onStartHandoff={onStartHandoff}
                        />
                      </Later>
                      <div className="ticket-sub-bar">
                        <TicketQuickActions
                          row={activeRow}
                          baseRow={r}
                          onOpenSheet={onOpenSheet}
                          disabled={rowDisabled}
                          busy={busy}
                        />
                        <TicketMore
                          ctx={ctx}
                          reload={reload}
                          row={activeRow}
                          baseRow={r}
                          selIdx={candIdx}
                          onSelect={(idx) => onSelectCand(slotId, idx)}
                          onOpenSheet={onOpenSheet}
                          onStartHandoff={onStartHandoff}
                          disabled={rowDisabled}
                          busy={busy}
                        />
                      </div>
                    </>
                  )}
                </span>
              </li>
            );
          };

          const wonGroupKeys = new Set<string>();
          const closedGroups = new Map<string, Row[]>();
          for (const r of list) {
            const st = slotState(r, now, pausedUntil);
            if (st === 'bought' && r.ticket && now >= r.slot.closeAt) {
              const s = ctx.settlements[r.ticket.id];
              const res = resultOf(
                s?.status ?? (r.slot.drawAt > now ? 'open' : 'unverified'),
                s?.prize_label ?? null,
              );
              const gk = `${r.game}_${baseSlotKey(r.slot.key)}`;
              if (res.stage === 'won') {
                wonGroupKeys.add(gk);
                closedGroups.delete(gk);
              } else if (!wonGroupKeys.has(gk)) {
                const arr = closedGroups.get(gk);
                if (arr) arr.push(r);
                else closedGroups.set(gk, [r]);
              }
            }
          }

          const seenGroups = new Set<string>();
          return list.flatMap((r) => {
            const st = slotState(r, now, pausedUntil);
            if (st === 'bought' && r.ticket && now >= r.slot.closeAt) {
              const gk = `${r.game}_${baseSlotKey(r.slot.key)}`;
              const items = !wonGroupKeys.has(gk) ? closedGroups.get(gk) : null;
              if (items && items.length >= 2) {
                if (seenGroups.has(gk)) return [];
                seenGroups.add(gk);
                const first = items[0];
                const isOpen = Boolean(openDayGroups[gk]);
                if (isOpen) {
                  return [
                    <li
                      key={`dgrp-open-${gk}`}
                      className="dayrow is-done day-group is-open"
                      data-game={first.game}
                    >
                      <div className="day-group__head">
                        <span className="game">{GAMES[first.game].name}</span>
                        <span className="dayrow__t num">
                          {fmtTime(first.slot.drawAt)}
                          {slotDrawId(first) != null
                            ? `, kỳ ${fmtId(first.game, slotDrawId(first))}`
                            : ''}{' '}
                          · {items.length} vé cùng kỳ
                        </span>
                        <button
                          type="button"
                          className="linkish tk-group__toggle"
                          aria-expanded={true}
                          onClick={() =>
                            setOpenDayGroups((prev) => ({
                              ...prev,
                              [gk]: false,
                            }))
                          }
                        >
                          Thu gọn cụm {items.length} vé
                        </button>
                      </div>
                    </li>,
                    ...items.map(renderDayRow),
                  ];
                }
                const checkingCnt = items.filter((it) => {
                  const itS = it.ticket
                    ? ctx.settlements[it.ticket.id]
                    : undefined;
                  return (
                    resultOf(
                      itS?.status ??
                        (it.slot.drawAt > now ? 'open' : 'unverified'),
                      itS?.prize_label ?? null,
                    ).stage === 'checking'
                  );
                }).length;
                return [
                  <li
                    key={`dgrp-${gk}`}
                    className="dayrow is-done day-group"
                    data-game={first.game}
                  >
                    <div className="day-group__head">
                      <span className="game">{GAMES[first.game].name}</span>
                      <span className="dayrow__t num">
                        {fmtTime(first.slot.drawAt)}
                        {slotDrawId(first) != null
                          ? `, kỳ ${fmtId(first.game, slotDrawId(first))}`
                          : ''}
                      </span>
                      <span className="tag open">
                        {items.length} vé cùng kỳ
                      </span>
                    </div>
                    <div className="day-group__picks">
                      {items
                        .slice(0, 2)
                        .map((it) =>
                          it.ticket ? (
                            <Balls
                              key={it.ticket.id}
                              pick={it.ticket.pick}
                              mini
                            />
                          ) : null,
                        )}
                      {items.length > 2 && (
                        <span className="meta">
                          +{items.length - 2} dòng số khác
                        </span>
                      )}
                    </div>
                    <div className="day-group__foot">
                      <span className="status ok">
                        <Icon name="check" />
                        Đã mua {items.length} vé ·{' '}
                        {checkingCnt > 0 ? 'Đang đối soát' : 'Không trúng'}
                      </span>
                      <button
                        type="button"
                        className="linkish tk-group__toggle"
                        aria-expanded={false}
                        onClick={() =>
                          setOpenDayGroups((prev) => ({
                            ...prev,
                            [gk]: true,
                          }))
                        }
                      >
                        Xem từng vé ({items.length} dòng)
                      </button>
                    </div>
                  </li>,
                ];
              }
            }
            return [renderDayRow(r)];
          });
        })()}
        {splitRows.length > 0 &&
          (() => {
            const firstSplit = splitRows[0];
            const splitDrawId = slotDrawId(firstSplit);
            const sum = summarizeSplitSettlements(
              splitRows,
              ctx.settlements,
              now,
            );
            const splitClosed = now >= firstSplit.slot.closeAt;
            const splitWon = sum.stage === 'won';
            const splitFwId = `split_${firstSplit.slot.date}_${firstSplit.slot.ti}`;
            const splitTooOld = firstSplit.slot.drawAt <= now - 30 * 86400_000;
            return (
              <li
                data-game="lotto535"
                className={`dayrow${sum.bought > 0 ? ' is-done' : splitClosed ? ' is-closed' : ''}${splitWon ? ' is-win' : ''}`}
                onClick={
                  splitWon
                    ? () =>
                        setFwKey((prev) => ({
                          ...prev,
                          [splitFwId]: (prev[splitFwId] ?? 0) + 1,
                        }))
                    : undefined
                }
                onKeyDown={
                  splitWon
                    ? (e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          e.preventDefault();
                          setFwKey((prev) => ({
                            ...prev,
                            [splitFwId]: (prev[splitFwId] ?? 0) + 1,
                          }));
                        }
                      }
                    : undefined
                }
              >
                {splitWon && <Fireworks replayKey={fwKey[splitFwId] ?? 0} />}
                <span className="game">{GAMES.lotto535.name}</span>
                <span className="dayrow__t num">
                  {fmtTime(firstSplit.slot.drawAt)}
                  {splitDrawId != null
                    ? `, kỳ ${fmtId('lotto535', splitDrawId)}`
                    : ''}
                </span>
                <span className="dayrow__note">
                  Chia giải, {sum.total} vé
                  {sum.bought === 0 && !splitClosed ? ', chưa mua' : ''}
                </span>
                <span className="dayrow__act">
                  {sum.bought > 0 ? (
                    <>
                      {splitWon ? (
                        <span className="tag win">
                          {sum.text}
                          {sum.totalGot > 0
                            ? ` +${fmtMoney(sum.totalGot)}`
                            : ''}
                        </span>
                      ) : (
                        <span className="status ok">
                          <Icon name="check" />
                          Đã mua
                          {sum.bought < sum.total
                            ? ` ${sum.bought}/${sum.total} vé`
                            : ''}
                        </span>
                      )}
                      {!splitWon &&
                        sum.stage !== 'waiting' &&
                        (sum.stage === 'checking' ? (
                          <span className="live-pill" role="status">
                            <span className="live-dot" aria-hidden="true" />
                            {sum.text}
                          </span>
                        ) : (
                          <span
                            className={
                              sum.stage === 'lost' ? 'meta' : 'tag wait'
                            }
                          >
                            {sum.text}
                          </span>
                        ))}
                      <Link
                        className="linkish"
                        href="/so-ve"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {splitWon ? 'Xem vé trúng' : 'Xem Sổ vé'}
                      </Link>
                    </>
                  ) : splitClosed ? (
                    <>
                      <span className="status off">
                        <Icon name="clock" />
                        Bỏ lỡ
                      </span>
                      {!splitTooOld && (
                        <button
                          className="btn ghost sm"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onOpenSheet({
                              kind: 'slot',
                              row: firstSplit,
                              late: true,
                              openSms: true,
                            })
                          }
                        >
                          Ghi bù
                        </button>
                      )}
                    </>
                  ) : null}
                </span>
              </li>
            );
          })()}
        {skipped.map((r) => (
          <Skip
            key={`${r.game}_${r.slot.key}`}
            ctx={ctx}
            r={r}
            now={now}
            busy={busy}
            onOpenSheet={onOpenSheet}
          />
        ))}
      </ul>
    </section>
  );
}

function Skip({
  ctx,
  r,
  now,
  busy,
  onOpenSheet,
}: {
  ctx: Ctx;
  r: Row;
  now: number;
  busy: boolean;
  onOpenSheet: (target: TicketSheetTarget) => void;
}) {
  const g = r.game,
    j = r.jackpots,
    lottoCur = g === 'lotto535' ? (j?.lotto535?.jackpot ?? null) : null,
    cur =
      g === 'power655'
        ? j?.power655?.jackpot1
        : g === 'mega645'
          ? j?.mega645?.jackpot
          : null;
  const effFloor = isFreeMode(ctx.settings)
    ? Math.max(GAMES.bingo18.rtp, returnFloor(ctx.settings, j))
    : returnFloor(ctx.settings, j);
  const need =
    (g === 'power655' || g === 'mega645') && cur
      ? breakEven(g, j, effFloor)
      : null;
  const open = now < r.slot.closeAt;
  const tooOld = r.slot.drawAt <= now - 30 * 86400_000;

  return (
    <li data-game={g} className="dayrow is-skip">
      <span className="game">{GAMES[g].name}</span>
      <span className="dayrow__t num">
        {fmtTime(r.slot.drawAt)}
        {r.slot.expectedId != null ? `, kỳ ${fmtId(g, r.slot.expectedId)}` : ''}
      </span>
      <span className="dayrow__why">
        {g === 'lotto535' ? (
          <>
            {lottoCur != null && lottoCur > 0 ? (
              <span className="meter">
                <span className="meter__l">
                  <span>
                    Jackpot đang <b className="num">{fmtTy(lottoCur)}</b>
                  </span>
                  <span>
                    mốc chia giải <b className="num">12 tỷ</b>
                  </span>
                </span>
                <span className="meter__b" aria-hidden="true">
                  <i
                    style={
                      {
                        '--w': Math.min(1, lottoCur / LOTTO_SPLIT_THRESHOLD),
                      } as React.CSSProperties
                    }
                  />
                </span>
              </span>
            ) : null}
            <span>Chờ ngày chia giải, khi jackpot vượt 12 tỷ.</span>
          </>
        ) : (
          <>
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
            <span>Mỗi 10.000 đ chỉ nhận lại khoảng {per10k(r.rtp)}.</span>
          </>
        )}
      </span>
      <span className="dayrow__act">
        <span className="status off">Chưa đáng mua</span>
        {open ? (
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy}
            onClick={() => onOpenSheet({ kind: 'slot', row: r })}
          >
            Vẫn ghi vé
          </button>
        ) : !tooOld ? (
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy}
            onClick={() => onOpenSheet({ kind: 'slot', row: r, late: true })}
          >
            Ghi bù
          </button>
        ) : null}
      </span>
    </li>
  );
}

function Later({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div>{children}</div>
  ) : (
    <button className="linkish" type="button" onClick={() => setOpen(true)}>
      Tôi đã mua trước
    </button>
  );
}

function SplitCard({
  ctx,
  rows,
  now,
  busy,
  act,
  setActiveSlot,
  onOpenSheet,
  onStartHandoff,
}: {
  ctx: Ctx;
  rows: Row[];
  now: number;
  busy: boolean;
  act: Act;
  setActiveSlot?: (slotId: string) => void;
  onOpenSheet?: (target: TicketSheetTarget) => void;
  onStartHandoff?: (h: PendingHandoff) => void;
}) {
  const s = rows[0].slot,
    closed = now >= s.closeAt,
    todo = rows.filter((r) => !r.ticket),
    done = rows.length - todo.length;
  const [customN, setCustomN] = useState<number | null>(null);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [bad, setBad] = useState('');
  const [allowOverBudget, setAllowOverBudget] = useState(false);
  const [copiedGroup, setCopiedGroup] = useState<number | null>(null);
  // one group of six on screen at a time: start at the first group that still has a ticket to buy
  const [groupIdx, setGroupIdx] = useState(() =>
    Math.max(0, Math.floor(rows.findIndex((r) => !r.ticket) / 6)),
  );
  const [desktopGuide, setDesktopGuide] = useState(false);
  const each = momo ? momoFee(GAMES.lotto535.stake) : Number(fee) || 0;
  const handoff = getAppHandoff('lotto535', momo);
  const [stuck, armHint] = useLaunchHint();
  const groups = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) =>
    rows.slice(i * 6, i * 6 + 6),
  );
  const gi = Math.min(groupIdx, groups.length - 1);
  const g = groups[gi];
  const groupTodo = g.filter((r) => !r.ticket);
  const useBatchScope =
    customN == null &&
    groups.length > 1 &&
    groupTodo.length > 0 &&
    groupTodo.length < todo.length;
  const k =
    customN != null
      ? Math.min(Math.max(1, customN), Math.max(1, todo.length))
      : useBatchScope
        ? groupTodo.length
        : todo.length;
  const ym = s.date.slice(0, 7);
  const totalCost = k * (GAMES.lotto535.stake + each);
  const allTodoCost = todo.length * (GAMES.lotto535.stake + each);
  const remaining = remainingBudget(ctx, ym);
  const budgetExceeded = totalCost > remaining;
  const allBudgetExceeded = allTodoCost > remaining;
  const budgetMsg = budgetExceeded
    ? `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(totalCost)}.`
    : '';
  function buySplit(overrideItems?: Row[]) {
    const buyItems =
      overrideItems ?? (useBatchScope ? groupTodo : todo.slice(0, k));
    const buyCost = buyItems.length * (GAMES.lotto535.stake + each);
    if (buyCost > remaining && !allowOverBudget) {
      return setBad(
        `Vượt ngân sách tháng: còn ${fmtMoney(remaining)}, cần ${fmtMoney(buyCost)}.`,
      );
    }
    const userId = ctx.user?.id;
    if (!userId) return setBad('Vui lòng đăng nhập.');
    setBad('');
    if (setActiveSlot) setActiveSlot('split');
    const boughtKeySet = new Set(buyItems.map((r) => r.slot.key));
    const nowIso = new Date().toISOString();
    const newSplitTickets: Ticket[] = buyItems.map((r) => ({
      id: `lotto535_${r.slot.key}_${userId}`,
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
      confirmed_at: nowIso,
      actual_won: null,
      note: null,
    }));
    let enqueued = false;
    const enqueueSplit = () => {
      if (enqueued) return true;
      const ok = enqueueOutbox({
        id: `split_${s.key}_${userId}_${Date.now()}`,
        type: 'buyMany',
        userId,
        payload: newSplitTickets.map((nt) => ({
          id: nt.id,
          game: nt.game,
          draw_key: nt.draw_key,
          draw_date: nt.draw_date,
          draw_ti: nt.draw_ti,
          draw_id: nt.draw_id,
          draw_at: nt.draw_at,
          pick: nt.pick,
          method: nt.method,
          stake: nt.stake,
          fee: nt.fee,
          note: nt.note,
        })),
        createdAt: Date.now(),
      });
      if (ok) enqueued = true;
      return ok;
    };
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline && !enqueueSplit()) {
      return setBad('Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.');
    }
    if (!overrideItems && useBatchScope) {
      const nextGi = groups.findIndex((grp) =>
        grp.some((r) => !r.ticket && !boughtKeySet.has(r.slot.key)),
      );
      if (nextGi >= 0) setGroupIdx(nextGi);
    }
    act(
      'split',
      async () => {
        try {
          await buyMany(
            userId,
            buyItems.map((r) => ({
              game: r.game,
              slot: r.slot,
              pick: r.pick,
              method: r.method,
            })),
            () => each,
          );
        } catch (err: unknown) {
          if (isNetworkError(err) && !enqueueSplit()) {
            throw new Error(
              'Bộ nhớ trình duyệt đã đầy, không thể lưu vé ngoại tuyến.',
            );
          }
          throw err;
        }
      },
      {
        apply: (tickets) => [...newSplitTickets, ...tickets],
        slotId: 'split',
        source: 'split',
        action: 'buy',
        announcement: `Đã ghi nhận mua ${buyItems.length} vé Lotto 5/35`,
        allowOfflineOptimistic: true,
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
  const guard = lotto535EveningGuard(s, now, ctx.last.lotto535);
  const deferPreview = !closed && guard.phase === 'before_13h' && done === 0;
  const groupCopyText = (g: Row[]) =>
    g
      .map(
        (r, j) =>
          `${'ABCDEF'[j]}: ${pickToInputText(r.ticket ? r.ticket.pick : r.pick)}`,
      )
      .join('\n');
  const waiting = guard.phase === 'before_13h';
  const splitBody = (
    <>
      <fieldset className="chips plain" aria-label="Lần đặt">
        {groups.map((x, i) => (
          <button
            key={x[0].slot.key}
            type="button"
            aria-pressed={i === gi}
            aria-label={`Lần đặt ${i + 1}${x.every((r) => r.ticket) ? ', đã mua' : ''}`}
            onClick={() => {
              setGroupIdx(i);
              setCustomN(null);
            }}
          >
            {x.every((r) => r.ticket) && <Icon name="check" />}
            Lần {i + 1}
          </button>
        ))}
      </fieldset>
      <div className="split__group">
        <ol>
          {g.map((r, j) => (
            <li key={r.slot.key} className={r.ticket ? 'is-done' : ''}>
              <span className="split__l">{'ABCDEF'[j]}</span>
              <Balls pick={r.ticket ? r.ticket.pick : r.pick} mini />
              {r.ticket && <Icon name="check" />}
            </li>
          ))}
        </ol>
      </div>
      <div className="buy__row split__tools">
        <button
          type="button"
          className="btn ghost sm"
          onClick={async () => {
            if (await copyText(groupCopyText(g))) {
              setCopiedGroup(gi);
              setTimeout(
                () => setCopiedGroup((c) => (c === gi ? null : c)),
                1500,
              );
            }
          }}
          aria-label={
            copiedGroup === gi
              ? `Đã chép cụm lần đặt ${gi + 1}`
              : `Sao chép cụm lần đặt ${gi + 1}`
          }
        >
          <Icon name={copiedGroup === gi ? 'check' : 'copy'} />
          <span>
            {copiedGroup === gi ? 'Đã chép' : `Chép ${g.length} bộ số`}
          </span>
        </button>
        {!closed &&
          (waiting ? (
            <button
              className="btn ghost sm app-handoff"
              type="button"
              disabled
              aria-disabled="true"
              aria-label={`Mở ${handoff.appName} cho lần đặt ${gi + 1}`}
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
              onClick={(e) => {
                void copyText(groupCopyText(g));
                const mobile = isMobileAppDevice();
                onStartHandoff?.({
                  game: 'lotto535',
                  slotKey: g[0].slot.key,
                  pickLabel: `${g.length} bộ số Lần ${gi + 1}`,
                  appName: handoff.appName,
                  at: Date.now(),
                  expectedId: s.expectedId ?? null,
                  drawAt: s.drawAt,
                  pick: g[0].pick,
                  method: g[0].method,
                  copiedOnly: !mobile,
                });
                if (!mobile) {
                  e.preventDefault();
                  setDesktopGuide(true);
                  return;
                }
                handleAppLaunch(e, handoff.deepLink, handoff.fallbackUrl);
                armHint();
              }}
              aria-label={`Mở ${handoff.appName} cho lần đặt ${gi + 1}`}
            >
              <Icon name="external" />
              <span>
                {handoff.target === 'momo' ? 'Mở MoMo' : 'Mở Vietlott SMS'}
              </span>
            </a>
          ))}
      </div>
      {stuck && <LaunchHint pick={g[0]?.pick} />}
      {desktopGuide && (
        <DesktopHandoffNotice
          appName={handoff.appName}
          game="lotto535"
          slot={s}
          fallbackUrl={handoff.fallbackUrl}
        />
      )}
      {todo.length > 0 && !closed && (
        <div className="buy__row">
          <button
            className="btn ghost"
            type="button"
            disabled={busy || (budgetExceeded && !allowOverBudget) || waiting}
            onClick={() => buySplit()}
          >
            {useBatchScope
              ? `Tôi đã mua Lần ${gi + 1} · ${groupTodo.length} vé`
              : k === todo.length
                ? `Tôi đã mua cả ${k} vé`
                : `Tôi đã mua ${k} vé đầu`}
          </button>
          <span className="buy__sum">
            <span className="num">{fmtMoney(totalCost)}</span>
            {momo ? <span className="meta">qua MoMo</span> : null}
          </span>
          {useBatchScope && (
            <button
              className="linkish"
              type="button"
              disabled={
                busy || (allBudgetExceeded && !allowOverBudget) || waiting
              }
              onClick={() => buySplit(todo)}
            >
              Đã mua đủ cả {todo.length} vé
            </button>
          )}
        </div>
      )}
      {bad && bad !== budgetMsg && todo.length > 0 && !closed && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{bad}</span>
        </p>
      )}
      {budgetExceeded && todo.length > 0 && !closed && (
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
            <span>Vẫn ghi các vé này dù vượt mức chi tháng</span>
          </label>
        </div>
      )}
      <div className="split__status">
        {done > 0 && (
          <span className="status ok">
            <Icon name="check" />
            Đã mua {done}/{rows.length}
          </span>
        )}
        {closed && todo.length > 0 && (
          <span className="status off">
            <Icon name="clock" />
            Hết hạn mua, còn {todo.length} vé chưa mua
          </span>
        )}
        {done > 0 && !closed && (
          <button
            className="linkish"
            type="button"
            disabled={busy}
            onClick={undoSplit}
          >
            Hoàn tác
          </button>
        )}
        {onOpenSheet && todo.length > 0 && (
          <button
            className="linkish"
            type="button"
            disabled={busy}
            onClick={() =>
              onOpenSheet({
                kind: 'slot',
                row: todo[0],
                late: closed,
                openSms: true,
              })
            }
          >
            Dán SMS đã mua
          </button>
        )}
      </div>
      <details className="more">
        <summary>Đọc to hoặc chỉnh số vé</summary>
        <div className="split__more">
          <SpeakButton
            text={() =>
              g
                .map(
                  (r, j) =>
                    `Bộ ${'ABCDEF'[j]}: ${spoken('lotto535', r.ticket ? r.ticket.pick : r.pick)}`,
                )
                .join('. ')
            }
            label={`Đọc cụm lần đặt ${gi + 1}`}
          >
            Đọc to lần {gi + 1}
          </SpeakButton>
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
                  inputMode="numeric"
                  min={1}
                  max={todo.length}
                  value={k}
                  onChange={(e) => setCustomN(Number(e.target.value) || 1)}
                  aria-label="Số vé đã mua"
                />
                <span className="meta">trên {todo.length}</span>
              </label>
            </>
          )}
        </div>
      </details>
    </>
  );
  return (
    <section
      className="next split"
      data-game="lotto535"
      aria-label="Kỳ chia giải Lotto 5/35"
    >
      <div className="next__info">
        <div className="ticket__head">
          <span className="game lg is-with-logo">
            <GameLogo game="lotto535" variant="full" height={32} />
            <span className="visually-hidden">{GAMES.lotto535.name}</span>
          </span>
          <span className="next__t">
            Chia giải, quay {fmtTime(s.drawAt)}{' '}
            {dayLabel(vnDate(s.drawAt), now).toLowerCase()}
            {s.expectedId != null
              ? `, kỳ ${fmtId('lotto535', s.expectedId)}`
              : ''}
          </span>
        </div>
        {!closed && waiting && (
          <p className="notice" role="status">
            <Icon name="clock" />
            <span>
              Đợi sau 13:05 hãy đặt. Trước giờ đó ứng dụng Vietlott còn bán kỳ
              13:00, chưa chia giải.
            </span>
          </p>
        )}
        {!closed && guard.phase === 'awaiting_13h_result' && (
          <p className="notice" role="status">
            <Icon name="clock" />
            <span>
              Xem kết quả kỳ 13:00 trước khi đặt. Chỉ đặt khi không ai trúng Độc
              đắc và ứng dụng đang bán kỳ 21:00.
            </span>
          </p>
        )}
        <p className="meta">
          {rows.length} vé, hạn mua {fmtTime(s.closeAt)}. Mỗi lần đặt nhập 6 bộ
          số, chọn kỳ quay 21:00.
        </p>
        <p className="meta split__why">
          Theo thể lệ Vietlott, khi Độc đắc vượt 12 tỷ mà không ai trúng ở kỳ
          21:00 thì phần tiền vượt 12 tỷ được chia cộng vào Giải Nhất đến Giải
          Năm, mỗi 10.000 đ nhận lại khoảng {per10k(rows[0].rtp)}.
        </p>
        {deferPreview ? (
          <details className="more split__defer">
            <summary>Xem trước {rows.length} bộ số</summary>
            <div className="split__defer-body">{splitBody}</div>
          </details>
        ) : (
          splitBody
        )}
      </div>
    </section>
  );
}

/** Public landing for guests: Ticket Stub Hero with inline budget choices, sample suggestions, next draws, and return bars. */
function Guest({ ctx, now }: { ctx: Ctx; now: number }) {
  const draws = upcoming(ctx, now);
  const first = draws[0];
  const [budget, setBudget] = useState(500_000);
  useEffect(() => {
    try {
      const raw = localStorage.getItem('vf_plan_draft_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as { budget?: unknown };
      if (
        typeof parsed?.budget === 'number' &&
        Number.isFinite(parsed.budget) &&
        parsed.budget >= 10_000
      ) {
        setBudget(parsed.budget);
      }
    } catch {}
  }, []);
  const pickBudget = (b: number) => {
    setBudget(b);
    try {
      const raw = localStorage.getItem('vf_plan_draft_v1');
      const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(
        'vf_plan_draft_v1',
        JSON.stringify({
          ...prev,
          budget: b,
          plan: suggestPlan('return', b),
        }),
      );
    } catch {}
  };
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
  return (
    <>
      <section className="guest-hero-card" data-game={first?.g ?? 'lotto535'}>
        <div className="hero">
          <div className="hero__text">
            <h1>Chơi Vietlott có kế hoạch</h1>
            <p className="lede vf-prose">
              Đặt mức chi mỗi tháng, ứng dụng chọn số và tự dò kết quả. Bạn tự
              mua vé trên ứng dụng Vietlott, MoMo hoặc đại lý, nơi này không bán
              vé.
            </p>
            <div className="done">
              <Link className="btn" href="/thiet-lap">
                Lập kế hoạch
              </Link>
              <Link className="btn ghost" href="/ket-qua#check-h">
                Dò hoặc quét vé
              </Link>
              <button className="linkish" type="button" onClick={openAuth}>
                Tạo tài khoản
              </button>
            </div>
          </div>
          {first && (
            <div className="next latest hero__draw" data-game={first.g}>
              <div className="next__clock">
                <span className="game lg is-with-logo">
                  <GameLogo game={first.g} variant="full" height={34} />
                  <span className="visually-hidden">{GAMES[first.g].name}</span>
                </span>
                <span className="next__l">
                  Kỳ {fmtId(first.g, first.id)} quay{' '}
                  {fmtTime(first.slot.drawAt)}, còn
                </span>
                <Clock target={first.slot.drawAt} big />
                {first.jt && <span className="next__s">{first.jt}</span>}
              </div>
            </div>
          )}
        </div>
        <div className="guest-hero-card__budget">
          <span className="meta">
            Thử mức ngân sách mỗi tháng (
            <b className="num">{fmtMoney(budget)}</b> · còn{' '}
            <b className="num">{month.length} vé</b> trong tháng {p.m})
          </span>
          <fieldset
            className="chips plain guest-preview__chips"
            aria-label="Mức chi mỗi tháng"
          >
            {[300_000, 500_000, 1_000_000].map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={budget === b}
                onClick={() => pickBudget(b)}
              >
                {fmtMoney(b)}
              </button>
            ))}
          </fieldset>
        </div>
      </section>
      <GuestPreview
        sampleCtx={sampleCtx}
        budget={budget}
        monthCount={month.length}
        monthNum={p.m}
        now={now}
      />
      <section className="section" aria-labelledby="back-h">
        <div className="start-head">
          <h2 id="back-h">Nhận lại bao nhiêu</h2>
          <Link className="linkish" href="/phuong-phap">
            Xem phương pháp
          </Link>
        </div>
        <p className="meta">Cho mỗi 10.000 đ mua vé, tính lâu dài sau thuế.</p>
        <ReturnBars cur={jackpotsAt(ctx)(now)} />
      </section>
      <details className="more fold-sec guest-upcoming">
        <summary>
          <h2 id="up-h">Kỳ sắp quay</h2>
          <span className="meta">{draws.length} trò</span>
        </summary>
        <ul className="sync up">
          {draws.slice(1).map(({ g, slot, id, jt }) => (
            <li key={g} data-game={g}>
              <span className="game">{GAMES[g].name}</span>
              <span>
                Kỳ {fmtId(g, id)} quay {fmtVN(slot.drawAt)}
                {jt ? `, ${jt.replaceAll('Jackpot', 'jackpot')}` : ''}
              </span>
            </li>
          ))}
          <li data-game="bingo18">
            <span className="game">{GAMES.bingo18.name}</span>
            <span>quay mỗi 6 phút từ 06:06 đến 21:54</span>
          </li>
        </ul>
      </details>
      <p className="meta fine links">
        <Link href="/phuong-phap">Phương pháp</Link>
        <Link href="/ung-ho">Ủng hộ</Link>
        <Link href="/chinh-sach-rieng-tu">Quyền riêng tư</Link>
        <a
          href="/version"
          className="app-version"
          title={`Phiên bản ${APP_NAME} v${APP_VERSION}${APP_BUILD_SHA ? ` (${APP_BUILD_SHA})` : ''}`}
        >
          v{APP_VERSION}
          {APP_BUILD_SHA ? ` · ${APP_BUILD_SHA}` : ''}
        </a>
      </p>
    </>
  );
}

function GuestRow({ r, now }: { r: Row; now: number }) {
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState(false);
  const many = (r.candidates?.length ?? 0) > 1;
  return (
    <li data-game={r.game} className="guest-preview__row">
      <span className="game">{GAMES[r.game].name}</span>
      <span className="dayrow__t num">
        {fmtTime(r.slot.drawAt)}{' '}
        {dayLabel(vnDate(r.slot.drawAt), now).toLowerCase()}
        {r.slot.expectedId != null
          ? `, kỳ ${fmtId(r.game, r.slot.expectedId)}`
          : ''}
      </span>
      <Balls pick={r.candidates?.[idx]?.pick ?? r.pick} mini />
      {many && (
        <button
          type="button"
          className="linkish"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          Bộ số khác
        </button>
      )}
      {many && open && (
        <CandidatePanel row={r} selIdx={idx} onSelect={setIdx} />
      )}
    </li>
  );
}

function GuestPreview({
  sampleCtx,
  budget,
  monthCount,
  monthNum,
  now,
}: {
  sampleCtx: Ctx;
  budget: number;
  monthCount: number;
  monthNum: number;
  now: number;
}) {
  // todayRows looks 45 days ahead: keep this month only, and today's draws alone when there are any.
  const today = vnDate(now);
  const sample = useMemo(() => {
    const inMonth = todayRows(sampleCtx, now).filter(
      (r) => !r.slot.split && r.slot.date.startsWith(today.slice(0, 7)),
    );
    const todays = inMonth.filter((r) => r.slot.date === today);
    return (todays.length ? todays : inMonth).slice(0, 3);
  }, [sampleCtx, now, today]);
  return (
    <section className="section guest-preview" aria-labelledby="preview-h">
      <h2 id="preview-h">
        Gợi ý vé
        {sample.length === 0
          ? ''
          : sample[0].slot.date === today
            ? ' hôm nay'
            : ' sắp tới'}
      </h2>
      <p className="meta">
        Ngân sách <b className="num">{fmtMoney(budget)}</b>/tháng: còn{' '}
        <b className="num">{monthCount} vé</b> trong tháng {monthNum}.
      </p>
      {sample.length > 0 ? (
        <ul className="guest-preview__list">
          {sample.map((r) => (
            <GuestRow key={`${r.game}_${r.slot.key}`} r={r} now={now} />
          ))}
        </ul>
      ) : (
        <p className="meta">Tháng này không còn kỳ nào cần mua.</p>
      )}
    </section>
  );
}
