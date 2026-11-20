'use client';
// Sổ vé của tôi: every ticket bought, its result and what it paid; compact budget summary, 1-row filter bar, and shared TicketSheet.
import Link from 'next/link';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  baseSlotKey,
  type Ctx,
  canDeleteTicket,
  canEditTicketCore,
  claims,
  type DataGame,
  exportTicketsCsv,
  filterTickets,
  findFavorite,
  fmtId,
  fmtMoney,
  fmtVN,
  hasResult,
  type LedgerRow,
  ledger,
  paidPrize,
  pickText,
  restoreDeletedTicket,
  resultOf,
  supabase,
  type Ticket,
  type TicketStatusFilter,
  toggleFavoritePick,
  uiGameOptionLabel,
  undo,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import { parseGroupNote } from '@/lib/group';
import { computeClaimWarning, getOutbox, getOutboxTickets } from '@/lib/outbox';
import type { GameCode } from '@/lib/picks';
import { afterTax } from '@/lib/prizes';
import { dataGameOf, GAMES, vnDate } from '@/lib/schedule';
import { Balls, hitsOf, ResultBalls } from '../balls';
import { Fireworks } from '../fireworks-ui';
import { triggerSyncLatest } from '../hooks';
import { Icon } from '../icons';
import { TicketSheet, type TicketSheetTarget } from '../ticket-sheet';
import { MonthReport } from './month';
import { MyStats } from './stats';
import { YearCard } from './year';

const PAGE_SIZE = 30;
const TICKET_GAMES: GameCode[] = [
  'power655',
  'mega645',
  'lotto535',
  'max3d',
  'max3dpro',
  'bingo18',
];

// biome-ignore format: preserve app.test.ts STATUS_FILTERS contract
export const STATUS_FILTERS: {
  id: TicketStatusFilter;
  label: string;
  ariaLabel: string;
}[] = [
  { id: 'all', label: 'Tất cả', ariaLabel: 'Tất cả trạng thái' },
  { id: 'won', label: 'Trúng thưởng', ariaLabel: 'Vé trúng thưởng' },
  { id: 'open', label: 'Chờ quay', ariaLabel: 'Vé chờ quay hoặc chờ kết quả' },
  { id: 'settled', label: 'Đã có kết quả', ariaLabel: 'Vé đã có kết quả' },
];

type TicketItem = Extract<LedgerRow, { kind: 'ticket' }>;
type DisplayEntry =
  | { kind: 'single'; item: TicketItem }
  | { kind: 'group'; key: string; items: TicketItem[] };

function groupTicketRows(
  rows: TicketItem[],
  groupEnabled: boolean,
): DisplayEntry[] {
  if (!groupEnabled) {
    return rows.map((item) => ({ kind: 'single', item }));
  }
  const buckets = new Map<string, TicketItem[]>();
  for (const r of rows) {
    const k = `${r.t.game}|${baseSlotKey(r.t.draw_key)}`;
    const arr = buckets.get(k) ?? [];
    arr.push(r);
    buckets.set(k, arr);
  }
  const emitted = new Set<string>();
  const out: DisplayEntry[] = [];
  for (const r of rows) {
    const k = `${r.t.game}|${baseSlotKey(r.t.draw_key)}`;
    const grp = buckets.get(k);
    if (!grp || grp.length < 2) {
      out.push({ kind: 'single', item: r });
      continue;
    }
    if (emitted.has(k)) continue;
    emitted.add(k);
    out.push({ kind: 'group', key: k, items: grp });
  }
  return out;
}

export const MyTickets = memo(function MyTickets({
  ctx,
  reload,
  now,
  led,
}: {
  ctx: Ctx;
  reload: () => void;
  now: number;
  led?: ReturnType<typeof ledger>;
}) {
  const outboxTks = useMemo(() => {
    void ctx;
    return getOutboxTickets();
  }, [ctx]);
  const outboxIds = useMemo(() => {
    void ctx;
    return new Set([
      ...getOutbox().map((item) => item.id),
      ...outboxTks.map((t) => t.id),
    ]);
  }, [ctx, outboxTks]);

  const effectiveCtx = useMemo(() => {
    if (outboxTks.length === 0) return ctx;
    const existingIds = new Set(ctx.tickets.map((t) => t.id));
    const merged = [...ctx.tickets];
    for (const ot of outboxTks) {
      if (!existingIds.has(ot.id)) {
        merged.unshift(ot);
      }
    }
    return { ...ctx, tickets: merged };
  }, [ctx, outboxTks]);

  const L = useMemo(
    () => led ?? ledger(effectiveCtx, now),
    [led, effectiveCtx, now],
  );
  const [gameFilter, setGameFilter] = useState<'all' | GameCode>('all');
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [searchQuery, setSearchQuery] = useState('');
  type DrawnEntry = {
    numbers: (number | string)[];
    prizes?: { tier: string; winners?: number; value?: number }[] | null;
    status?: string;
  };
  const [drawn, setDrawn] = useState<Record<string, DrawnEntry | null>>({});
  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const [sheetTarget, setSheetTarget] = useState<TicketSheetTarget | null>(
    null,
  );
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [deletedTicket, setDeletedTicket] = useState<Ticket | null>(null);
  const [restoringDel, setRestoringDel] = useState(false);
  const [groupByDraw, setGroupByDraw] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>(
    {},
  );
  const urgentClaims = useMemo(
    () => claims(effectiveCtx, now).filter((c) => c.daysLeft <= 7),
    [effectiveCtx, now],
  );

  const today = vnDate(now);
  const todayWaitingTickets = useMemo(() => {
    return L.rows.filter(
      (r): r is Extract<LedgerRow, { kind: 'ticket' }> =>
        r.kind === 'ticket' &&
        (r.t.draw_date === today ||
          ('slot' in r &&
            (r as { slot?: { date?: string } }).slot?.date === today)) &&
        !hasResult(r.status),
    );
  }, [L.rows, today]);

  const tickets = L.rows.flatMap((r) => (r.kind === 'ticket' ? [r] : []));
  const skipped = L.rows.flatMap((r) => (r.kind === 'skipped' ? [r] : []));
  const filtered = filterTickets(L.rows, gameFilter, statusFilter, searchQuery);
  const statusCounts = useMemo(
    () =>
      Object.fromEntries(
        STATUS_FILTERS.map((s) => [
          s.id,
          filterTickets(L.rows, gameFilter, s.id, searchQuery).length,
        ]),
      ) as Record<TicketStatusFilter, number>,
    [L.rows, gameFilter, searchQuery],
  );
  // Today's waiting tickets are pinned on top in the default unfiltered view, so the list below skips them.
  const showPinned =
    todayWaitingTickets.length > 0 &&
    statusFilter === 'all' &&
    gameFilter === 'all' &&
    !searchQuery.trim();
  const pinnedIds = new Set(
    showPinned ? todayWaitingTickets.map((r) => r.t.id) : [],
  );
  const listed = filtered.filter((r) => !pinnedIds.has(r.t.id));
  const shown = listed.slice(0, limit);

  // Draws needed for currently visible tickets and today's waiting tickets that have not been queried yet
  const needed = [...shown, ...todayWaitingTickets]
    .filter((r) => r.status !== 'open' && r.t.draw_id != null)
    .map((r) => ({ g: dataGameOf(r.t.game), id: r.t.draw_id as number }))
    .filter(({ g, id }) => drawn[`${g}_${id}`] === undefined);

  // Deduplicate needed draws so requests never have duplicate identifiers
  const uniqueNeeded: { g: DataGame; id: number }[] = [];
  const seenNeeded = new Set<string>();
  for (const item of needed) {
    const k = `${item.g}_${item.id}`;
    if (!seenNeeded.has(k)) {
      seenNeeded.add(k);
      uniqueNeeded.push(item);
    }
  }

  const neededKey = uniqueNeeded
    .map((w) => `${w.g}_${w.id}`)
    .sort()
    .join(';');

  useEffect(() => {
    if (!neededKey) return;
    let live = true;
    const items = neededKey.split(';').map((k) => {
      const [g, idStr] = k.split('_');
      return { g: g as DataGame, id: Number(idStr) };
    });

    const byGame = new Map<DataGame, number[]>();
    for (const { g, id } of items) {
      const list = byGame.get(g) ?? [];
      if (!list.includes(id)) list.push(id);
      byGame.set(g, list);
    }

    type DrawNumRow = {
      game: DataGame;
      draw_id: number;
      numbers: (number | string)[];
      prizes?: { tier: string; winners?: number; value?: number }[] | null;
      status?: string;
    };
    const queries: Promise<{ data: DrawNumRow[] | null }>[] = [];
    for (const [g, ids] of byGame) {
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        const chunk = ids.slice(i, i + PAGE_SIZE);
        queries.push(
          Promise.resolve(
            supabase
              .from('vietlott_draws')
              .select('game,draw_id,numbers,prizes,status')
              .eq('game', g)
              .in('draw_id', chunk)
              .neq('status', 'conflict'),
          ) as Promise<{ data: DrawNumRow[] | null }>,
        );
      }
    }

    Promise.all(queries).then((results) => {
      if (!live) return;
      const fetched: Record<string, DrawnEntry | null> = {};
      for (const item of items) {
        fetched[`${item.g}_${item.id}`] = null;
      }
      for (const res of results) {
        for (const row of res.data ?? []) {
          fetched[`${row.game}_${row.draw_id}`] = {
            numbers: row.numbers,
            prizes: row.prizes,
            status: row.status,
          };
        }
      }
      setDrawn((prev) => ({ ...prev, ...fetched }));
    });

    return () => {
      live = false;
    };
  }, [neededKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncExportHash = () => {
      if (window.location.hash !== '#sove-export') return;
      const el = document.getElementById(
        'sove-export',
      ) as HTMLDetailsElement | null;
      if (!el) return;
      el.open = true;
      requestAnimationFrame(() =>
        el.scrollIntoView({
          block: 'center',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)')
            .matches
            ? 'auto'
            : 'smooth',
        }),
      );
    };
    syncExportHash();
    window.addEventListener('hashchange', syncExportHash);
    return () => window.removeEventListener('hashchange', syncExportHash);
  }, []);

  const nextBatch = Math.min(PAGE_SIZE, listed.length - shown.length);

  const renderTicket = (
    r: Extract<LedgerRow, { kind: 'ticket' }>,
    keyPrefix = '',
    hideStatus = false,
  ) => {
    const g = dataGameOf(r.t.game),
      drawEntry = drawn[`${g}_${r.t.draw_id}`],
      out = drawEntry?.numbers ?? null;
    const livePrize =
      r.status === 'unverified' && drawEntry && Array.isArray(out)
        ? paidPrize(r.t.game, r.t.pick, drawEntry, r.t.stake)
        : null;
    const effStatus = livePrize
      ? drawEntry?.status === 'single' || drawEntry?.status === 'mirror'
        ? 'provisional'
        : 'settled'
      : r.status;
    const effLabel = livePrize ? livePrize.label : r.label;
    const effGot = livePrize
      ? (r.t.actual_won ??
        (livePrize.amount == null
          ? 0
          : afterTax(livePrize.amount, true, r.t.draw_date)))
      : r.got;
    const effUnknown = livePrize
      ? livePrize.amount == null
      : ctx.settlements[r.t.id]?.prize_rule == null;
    const b = badge(effStatus, effLabel),
      won = b.stage === 'won';
    const canEdit = canEditTicketCore(r.t, now);
    const canDel = canDeleteTicket(r.t, now);
    const { cleanNote } = parseGroupNote(r.t.note);
    const totalCost = r.t.stake + (r.t.fee ?? 0);
    const isOutboxPending = outboxIds.has(r.t.id);
    const claimWarn = computeClaimWarning(r.t, ctx.settlements[r.t.id], now);
    const needsAmount = effUnknown && r.t.actual_won == null;
    const favHit = ctx.user
      ? findFavorite(ctx.favorites, r.t.game, r.t.pick)
      : undefined;
    return (
      <li
        key={`${keyPrefix}${r.t.id}`}
        className={`tk${won ? ' is-win' : ''}${b.stage === 'checking' ? ' is-checking-shimmer' : ''}`}
        data-game={r.t.game}
      >
        {won && <Fireworks replayKey={fwKey[r.t.id] ?? 0} />}
        <div className="tk__head">
          <span className="game">{GAMES[r.t.game].name}</span>
          <span className="meta num">
            {fmtVN(r.at).slice(0, 5)} {fmtVN(r.at).slice(11, 16)}, kỳ{' '}
            {fmtId(r.t.game, r.t.draw_id)}
          </span>
          {isOutboxPending ? (
            <span className="meta is-pending outbox-badge">Chờ đồng bộ</span>
          ) : won ? (
            <span className="tag win">Trúng</span>
          ) : b.stage === 'waiting' ? (
            !hideStatus && <span className="tag open">Chờ quay</span>
          ) : b.stage === 'checking' ? (
            <span className="live-pill tk__status" role="status">
              <span className="live-dot" aria-hidden="true" />
              {sentence(b.text)}
            </span>
          ) : (
            <span className="meta tk__status">{sentence(b.text)}</span>
          )}
          {ctx.user && (
            <button
              type="button"
              className={`iconbtn sm tk__fav${favHit ? ' is-saved' : ''}`}
              aria-label={
                favHit ? 'Bỏ lưu bộ số yêu thích' : 'Lưu vào bộ số yêu thích'
              }
              aria-pressed={Boolean(favHit)}
              disabled={busyId === `fav_${r.t.id}`}
              onClick={async (e) => {
                e.stopPropagation();
                if (!ctx.user) return;
                setBusyId(`fav_${r.t.id}`);
                setActionErr('');
                try {
                  await toggleFavoritePick(
                    ctx.user.id,
                    ctx.favorites,
                    r.t.game,
                    r.t.pick,
                  );
                  reload();
                } catch (ex) {
                  setActionErr((ex as Error).message);
                } finally {
                  setBusyId('');
                }
              }}
            >
              <Icon name="star" size={16} filled={Boolean(favHit)} />
            </button>
          )}
        </div>
        <div className="tk__body">
          <span className="tk__pick">
            <Balls
              pick={r.t.pick}
              mini
              hit={out ? hitsOf(g, out) : undefined}
            />
          </span>
          <span className="tk__money">
            <span className="meta">Chi</span>{' '}
            <span className="num">{fmtMoney(totalCost)}</span>
            {hasResult(effStatus) &&
              (needsAmount ? (
                <Received
                  id={r.t.id}
                  got={effGot}
                  actual={r.t.actual_won}
                  unknown={effUnknown}
                  onSaved={reload}
                />
              ) : (
                <>
                  <span className="meta">nhận</span>{' '}
                  <span
                    className={`num nowrap${effGot > 0 ? ' pos tk__won' : ''}`}
                  >
                    {effGot > 0 ? `+${fmtMoney(effGot)}` : fmtMoney(effGot)}
                  </span>
                </>
              ))}
          </span>
        </div>
        {won && out && g !== 'max3d' && g !== 'max3dpro' && (
          <div className="tk__res">
            <span className="meta">Kỳ này ra</span>
            <ResultBalls game={g} r={out} mini />
          </div>
        )}
        {(won || claimWarn || cleanNote) && (
          <p className="meta tk__note">
            {won && effLabel ? (
              <span>{effLabel.replace(/^Trúng /, '')}</span>
            ) : null}
            {claimWarn && (
              <span
                className={claimWarn.badgeCls.replace(/^tag /, '')}
                role="status"
              >
                {claimWarn.badgeText}
              </span>
            )}
            {cleanNote &&
              (cleanNote.length > 90 ? (
                <>
                  <span
                    className={`tk__note-text${expandedNotes[r.t.id] ? '' : ' is-clamped'}`}
                  >
                    {cleanNote}
                  </span>
                  <button
                    type="button"
                    className="linkish tk__note-toggle"
                    aria-expanded={Boolean(expandedNotes[r.t.id])}
                    onClick={() =>
                      setExpandedNotes((prev) => ({
                        ...prev,
                        [r.t.id]: !prev[r.t.id],
                      }))
                    }
                  >
                    {expandedNotes[r.t.id] ? 'Thu gọn' : 'Xem thêm'}
                  </button>
                </>
              ) : (
                <span>{cleanNote}</span>
              ))}
          </p>
        )}
        {canEdit && (
          <div className="tk__edit-act">
            <button
              className="linkish"
              type="button"
              disabled={busyId === r.t.id}
              onClick={() => setSheetTarget({ kind: 'edit', ticket: r.t })}
            >
              Sửa vé
            </button>
          </div>
        )}
        <details className="more tk__more">
          <summary
            aria-label={`Tùy chọn vé ${GAMES[r.t.game].name}${r.t.draw_id != null ? ` kỳ ${fmtId(r.t.game, r.t.draw_id)}` : ''}`}
          >
            Tùy chọn vé
          </summary>
          {out && !(won && g !== 'max3d' && g !== 'max3dpro') && (
            <div className="tk__res tk__drawn-fold">
              <span className="meta">Kỳ này ra</span>
              <ResultBalls
                game={g}
                r={out}
                mini
                mark={
                  g === 'max3d' || g === 'max3dpro'
                    ? 'num' in r.t.pick
                      ? [r.t.pick.num]
                      : 'a' in r.t.pick
                        ? [r.t.pick.a, r.t.pick.b]
                        : []
                    : undefined
                }
              />
            </div>
          )}
          {r.t.method === 'Tự chọn' && <p className="meta">Số tự chọn.</p>}
          {hasResult(effStatus) &&
            !needsAmount &&
            (effGot > 0 || r.t.actual_won != null) && (
              <p className="meta tk__recv">
                Tiền nhận{' '}
                <Received
                  id={r.t.id}
                  got={effGot}
                  actual={r.t.actual_won}
                  unknown={effUnknown}
                  onSaved={reload}
                />
              </p>
            )}
          <div className="tk__edit-act">
            {hasResult(effStatus) && (
              <button
                type="button"
                className="linkish tk__rebuy"
                onClick={() =>
                  setSheetTarget({
                    kind: 'free',
                    defaultGame: r.t.game,
                    initialPick: r.t.pick,
                  })
                }
              >
                <Icon name="refresh" />
                Ghi cho kỳ tới
              </button>
            )}
            {canDel && (
              <button
                className="linkish is-danger"
                type="button"
                disabled={busyId === r.t.id}
                onClick={async () => {
                  const snapshot = r.t;
                  setBusyId(snapshot.id);
                  setActionErr('');
                  try {
                    await undo(snapshot.id);
                    setDeletedTicket(snapshot);
                    reload();
                  } catch (e) {
                    setActionErr((e as Error).message);
                  } finally {
                    setBusyId('');
                  }
                }}
              >
                {now < Date.parse(r.t.draw_at) ? 'Hoàn tác' : 'Xóa vé'}
              </button>
            )}
            {won && (
              <>
                {/* biome-ignore format: preserve celebration_replay.test.ts contract */}
                <button className="linkish tk__replay" type="button" onClick={() => setFwKey((prev) => ({ ...prev, [r.t.id]: (prev[r.t.id] ?? 0) + 1 }))}><Icon name="sparkles" />Bắn lại pháo hoa</button>
              </>
            )}
          </div>
        </details>
      </li>
    );
  };

  const multiLineClusters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of shown) {
      const k = `${r.t.game}|${baseSlotKey(r.t.draw_key)}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return [...counts.values()].some((c) => c >= 2);
  }, [shown]);

  const pinnedEntries = useMemo<DisplayEntry[]>(
    () => groupTicketRows(todayWaitingTickets, groupByDraw),
    [todayWaitingTickets, groupByDraw],
  );

  const displayEntries = useMemo<DisplayEntry[]>(
    () => groupTicketRows(shown, groupByDraw && searchQuery.trim() === ''),
    [shown, groupByDraw, searchQuery],
  );

  const renderGroupEntry = (
    gKey: string,
    items: TicketItem[],
    opts?: { keyPrefix?: string; hideStatus?: boolean },
  ) => {
    const first = items[0];
    const isOpen = Boolean(openGroups[gKey]);
    const totalSpent = items.reduce(
      (sum, x) => sum + x.t.stake + (x.t.fee ?? 0),
      0,
    );
    let totalGot = 0;
    let wonCount = 0;
    let checkingCount = 0;
    let waitingCount = 0;
    let settledAny = false;
    for (const x of items) {
      const g = dataGameOf(x.t.game);
      const drawEntry = drawn[`${g}_${x.t.draw_id}`];
      const out = drawEntry?.numbers ?? null;
      const livePrize =
        x.status === 'unverified' && drawEntry && Array.isArray(out)
          ? paidPrize(x.t.game, x.t.pick, drawEntry, x.t.stake)
          : null;
      const effSt = livePrize
        ? drawEntry?.status === 'single' || drawEntry?.status === 'mirror'
          ? 'provisional'
          : 'settled'
        : x.status;
      const effLb = livePrize ? livePrize.label : x.label;
      const effG = livePrize
        ? (x.t.actual_won ??
          (livePrize.amount == null
            ? 0
            : afterTax(livePrize.amount, true, x.t.draw_date)))
        : x.got;
      const stg = badge(effSt, effLb).stage;
      if (hasResult(effSt)) {
        settledAny = true;
        totalGot += effG;
      }
      if (stg === 'won') wonCount++;
      else if (stg === 'checking') checkingCount++;
      else if (stg === 'waiting') waitingCount++;
    }

    if (isOpen) {
      return [
        <li
          key={`grp-open-${gKey}`}
          className="tk tk-group is-open"
          data-game={first.t.game}
        >
          <div className="tk__head">
            <span className="game">{GAMES[first.t.game].name}</span>
            <span className="meta num">
              {fmtVN(first.at).slice(0, 5)} {fmtVN(first.at).slice(11, 16)}, kỳ{' '}
              {fmtId(first.t.game, first.t.draw_id)} · {items.length} vé cùng kỳ
            </span>
            <button
              type="button"
              className="linkish tk-group__toggle"
              aria-expanded={true}
              onClick={() =>
                setOpenGroups((prev) => ({ ...prev, [gKey]: false }))
              }
            >
              Thu gọn cụm {items.length} vé
            </button>
          </div>
        </li>,
        ...items.map((it) =>
          renderTicket(it, opts?.keyPrefix ?? '', opts?.hideStatus ?? false),
        ),
      ];
    }

    return [
      <li
        key={`grp-${gKey}`}
        className={`tk tk-group${wonCount > 0 ? ' is-win' : ''}${checkingCount > 0 ? ' is-checking-shimmer' : ''}`}
        data-game={first.t.game}
      >
        <div className="tk__head">
          <span className="game">{GAMES[first.t.game].name}</span>
          <span className="meta num">
            {fmtVN(first.at).slice(0, 5)} {fmtVN(first.at).slice(11, 16)}, kỳ{' '}
            {fmtId(first.t.game, first.t.draw_id)}
          </span>
          <span className="tag open">{items.length} vé cùng kỳ</span>
          {wonCount > 0 ? (
            <span className="tag win">
              Trúng {wonCount}/{items.length} vé
            </span>
          ) : checkingCount > 0 ? (
            <span className="live-pill tk__status" role="status">
              <span className="live-dot" aria-hidden="true" />
              Đang dò {checkingCount} vé…
            </span>
          ) : waitingCount > 0 ? (
            !opts?.hideStatus && <span className="tag open">Chờ quay</span>
          ) : (
            <span className="meta tk__status">Không trúng</span>
          )}
        </div>
        <div className="tk__body">
          <span className="tk__pick tk-group__picks">
            {items.slice(0, 2).map((it) => {
              const gg = dataGameOf(it.t.game);
              const gOut = drawn[`${gg}_${it.t.draw_id}`]?.numbers ?? null;
              return (
                <Balls
                  key={it.t.id}
                  pick={it.t.pick}
                  game={it.t.game}
                  mini
                  hit={gOut ? hitsOf(gg, gOut) : undefined}
                />
              );
            })}
            {items.length > 2 && (
              <span className="meta">+{items.length - 2} dòng số khác</span>
            )}
          </span>
          <span className="tk__money">
            <span className="meta">Tổng chi</span>{' '}
            <span className="num">{fmtMoney(totalSpent)}</span>
            {settledAny && (
              <>
                {' '}
                <span className="meta">nhận</span>{' '}
                <span
                  className={`num nowrap${totalGot > 0 ? ' pos tk__won' : ''}`}
                >
                  {totalGot > 0 ? `+${fmtMoney(totalGot)}` : fmtMoney(totalGot)}
                </span>
              </>
            )}
          </span>
        </div>
        <div className="tk-group__foot">
          <button
            type="button"
            className="linkish"
            aria-expanded={false}
            onClick={(e) => {
              e.stopPropagation();
              setOpenGroups((prev) => ({ ...prev, [gKey]: true }));
            }}
          >
            Xem từng vé ({items.length} dòng)
          </button>
        </div>
      </li>,
    ];
  };

  return (
    <section className="section" aria-labelledby="mine-h">
      <div className="mine-head">
        <h2 id="mine-h">Vé đã mua</h2>
        <div className="mine-head__act">
          <button
            className="btn ghost sm"
            type="button"
            onClick={() =>
              setSheetTarget({
                kind: 'free',
                defaultGame: gameFilter === 'all' ? 'bingo18' : gameFilter,
              })
            }
          >
            <Icon name="plus" />
            Ghi vé
          </button>
        </div>
      </div>

      {actionErr && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{actionErr}</span>
        </p>
      )}
      {deletedTicket && ctx.user && (
        <p className="notice is-ok" role="status" aria-live="polite">
          <Icon name="check" />
          <span>
            Đã xóa vé {GAMES[deletedTicket.game].name} (
            {pickText(deletedTicket.pick)}). Bấm nhầm?{' '}
            <button
              className="linkish"
              type="button"
              disabled={restoringDel}
              onClick={async () => {
                if (!ctx.user) return;
                setRestoringDel(true);
                setActionErr('');
                try {
                  await restoreDeletedTicket(ctx.user.id, deletedTicket);
                  setDeletedTicket(null);
                  reload();
                } catch (e) {
                  setActionErr((e as Error).message);
                } finally {
                  setRestoringDel(false);
                }
              }}
            >
              {restoringDel ? 'Đang khôi phục…' : 'Hoàn tác'}
            </button>{' '}
            ·{' '}
            <button
              className="linkish"
              type="button"
              onClick={() => setDeletedTicket(null)}
            >
              Đóng
            </button>
          </span>
        </p>
      )}

      {urgentClaims.length > 0 && (
        <section
          className="mine__urgent-claims notice is-error"
          aria-labelledby="mine-urgent-claims-h"
        >
          <Icon name="alert" />
          <div className="mine__urgent-claims__body">
            <h3 id="mine-urgent-claims-h">
              Có {urgentClaims.length} vé trúng sắp hết hạn lĩnh thưởng
            </h3>
            <ul className="mine__urgent-claims__list">
              {urgentClaims.map((c) => (
                <li key={c.t.id}>
                  <span className="game" data-game={c.t.game}>
                    {GAMES[c.t.game].name}
                  </span>
                  <span>{c.amount != null ? fmtMoney(c.amount) : c.label}</span>
                  <span className="claim__left is-urgent">
                    <Icon name="clock" size={14} />
                    Gấp · còn <b className="num">{c.daysLeft}</b> ngày để lĩnh
                  </span>
                </li>
              ))}
            </ul>
            <div className="mine__urgent-claims__acts">
              <Link className="btn ghost sm" href="/">
                Hướng dẫn lĩnh thưởng
              </Link>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setStatusFilter('won');
                  setLimit(PAGE_SIZE);
                }}
              >
                Lọc vé trúng
              </button>
            </div>
          </div>
        </section>
      )}

      {showPinned && (
        <section
          className="pinned-today mine__pinned"
          aria-labelledby="pinned-today-h"
        >
          <div className="pinned-today__head start-head">
            <h3 id="pinned-today-h">Chờ quay hôm nay</h3>
            <span className="meta">{todayWaitingTickets.length} vé</span>
          </div>
          <ul className="tks">
            {pinnedEntries.flatMap((entry) =>
              entry.kind === 'group'
                ? renderGroupEntry(`pinned-${entry.key}`, entry.items, {
                    keyPrefix: 'pinned-',
                    hideStatus: true,
                  })
                : [renderTicket(entry.item, 'pinned-', true)],
            )}
          </ul>
        </section>
      )}

      <MonthReport
        ctx={ctx}
        rows={L.rows}
        now={now}
        total={{
          tickets: tickets.length,
          cost: L.cost,
          actual: L.actual,
          net: L.net,
        }}
      />
      {tickets.length >= 5 && (
        <p className="meta mine__stats-jump">
          <button
            type="button"
            className="linkish"
            onClick={() => {
              const el = document.getElementById(
                'my-stats',
              ) as HTMLDetailsElement | null;
              if (!el) return;
              el.open = true;
              el.scrollIntoView({
                block: 'start',
                behavior:
                  typeof window !== 'undefined' &&
                  window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'auto'
                    : 'smooth',
              });
            }}
          >
            Xem thống kê của tôi ↓
          </button>
        </p>
      )}

      <div className="mine-filters">
        <fieldset className="chips" aria-label="Trạng thái">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-status={s.id}
              aria-label={`${s.label} (${statusCounts[s.id]}) — ${s.ariaLabel}`}
              aria-pressed={statusFilter === s.id}
              onClick={() => {
                setStatusFilter(s.id);
                setLimit(PAGE_SIZE);
              }}
            >
              {s.label} ({statusCounts[s.id]})
            </button>
          ))}
        </fieldset>
        <div className="mine-filters__row">
          <select
            className="input sm mine__game-select"
            aria-label="Lọc theo trò chơi"
            value={gameFilter}
            onChange={(e) => {
              setGameFilter(e.target.value as 'all' | GameCode);
              setLimit(PAGE_SIZE);
            }}
          >
            <option value="all">Tất cả trò ({tickets.length})</option>
            {TICKET_GAMES.map((g) => (
              <option key={g} value={g}>
                {uiGameOptionLabel(g)}
              </option>
            ))}
          </select>
          {multiLineClusters && !searchQuery.trim() && (
            <button
              className="btn ghost sm"
              type="button"
              aria-pressed={groupByDraw}
              onClick={() => setGroupByDraw((v) => !v)}
            >
              {groupByDraw ? 'Bung từng vé' : 'Gộp cùng kỳ'}
            </button>
          )}
        </div>
      </div>

      <details className="more mine__filter">
        <summary>
          {searchQuery.trim()
            ? `Đang lọc, còn ${filtered.length} vé`
            : 'Tìm vé theo số, kỳ, ghi chú'}
        </summary>
        <div className="mine__search-bar">
          <div className="mine__search">
            <input
              type="search"
              className="input sm mine__search-input"
              placeholder="Tìm số, kỳ"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setLimit(PAGE_SIZE);
              }}
              aria-label="Tìm kiếm trong Sổ vé"
            />
            {searchQuery && (
              <button
                type="button"
                className="iconbtn sm mine__search-clear clear-search"
                aria-label="Xóa tìm kiếm"
                onClick={() => {
                  setSearchQuery('');
                  setLimit(PAGE_SIZE);
                }}
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        </div>
      </details>

      <ul className="tks">
        {tickets.length === 0 && (
          <li className="meta sove-empty">
            <p role="status">Chưa có vé nào. Bấm “Ghi vé” để thêm vé đã mua.</p>
          </li>
        )}
        {tickets.length > 0 && filtered.length === 0 && (
          <li className="meta">Không có vé nào phù hợp với bộ lọc.</li>
        )}
        {tickets.length > 0 &&
          filtered.length > 0 &&
          listed.length === 0 &&
          showPinned && (
            <li className="meta">
              <p role="status">
                Tất cả vé hiện có đang nằm ở mục Chờ quay hôm nay phía trên. Sau
                giờ mở thưởng, kết quả sẽ lưu tại đây.
              </p>
            </li>
          )}
        {displayEntries.flatMap((entry) =>
          entry.kind === 'group'
            ? renderGroupEntry(entry.key, entry.items)
            : [renderTicket(entry.item)],
        )}
      </ul>
      {shown.length < listed.length && (
        <button
          className="btn ghost more-btn"
          type="button"
          aria-label={`Xem thêm ${nextBatch} vé`}
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
        >
          Xem thêm {nextBatch} vé
        </button>
      )}
      <div className="mine__more">
        <MyStats ctx={ctx} rows={L.rows} now={now}>
          <YearCard ctx={ctx} rows={L.rows} now={now} embedded />
          <div className="mine__calc-note">
            <h3>Cách tính tiền</h3>
            <p className="meta">
              Tiền chi là giá vé cộng phí nếu có. Tiền nhận là tiền thưởng sau
              thuế theo kết quả Vietlott công bố. Nếu số thực nhận khác, mở chi
              tiết vé rồi bấm “Sửa tiền nhận”.
            </p>
          </div>
        </MyStats>
        <details className="more" id="sove-export">
          <summary>
            Kiểm tra kết quả mới, tải CSV
            {skipped.length > 0 ? ` & ${skipped.length} vé bỏ qua` : ''}
          </summary>
          <div className="tk__edit-act">
            <button
              className="linkish sync-btn"
              type="button"
              disabled={syncing}
              onClick={async () => {
                setSyncing(true);
                setActionErr('');
                try {
                  await triggerSyncLatest(true);
                  reload();
                } finally {
                  setSyncing(false);
                }
              }}
            >
              <Icon name="clock" />
              {syncing ? 'Đang kiểm tra…' : 'Kiểm tra kết quả mới'}
            </button>
            <button
              className="linkish"
              type="button"
              disabled={filtered.length === 0}
              onClick={() => exportTicketsCsv(filtered)}
            >
              <Icon name="download" />
              Tải danh sách vé CSV
            </button>
          </div>
          {skipped.length > 0 && (
            <p className="meta">
              Đã bỏ qua ({skipped.length} vé):{' '}
              {skipped
                .map((r) => `${GAMES[r.game].name} ${fmtVN(r.at).slice(0, 5)}`)
                .join(', ')}
              .
            </p>
          )}
          {tickets.length === 0 && (
            <p className="meta">
              Tiền chi là giá vé cộng phí nếu có. Tiền nhận là tiền thưởng sau
              thuế theo kết quả Vietlott công bố.
            </p>
          )}
        </details>
      </div>

      <TicketSheet
        ctx={ctx}
        now={now}
        target={sheetTarget}
        onClose={() => setSheetTarget(null)}
        onSaved={reload}
      />
    </section>
  );
});

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const TONE = {
  won: 'win',
  lost: '',
  conflict: 'wait',
  waiting: 'open',
  checking: 'open',
} as const;
function badge(status: Parameters<typeof resultOf>[0], label: string | null) {
  const r = resultOf(status, label);
  return { text: r.text, cls: TONE[r.stage], stage: r.stage };
}

function Received({
  id,
  got,
  actual,
  unknown,
  onSaved,
}: {
  id: string;
  got: number;
  actual: number | null;
  unknown: boolean;
  onSaved: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(actual == null ? '' : String(actual));
  const [err, setErr] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wasEditingRef = useRef(false);

  useEffect(() => {
    if (edit) {
      focusElement(inputRef.current);
    } else if (wasEditingRef.current) {
      focusElement(triggerRef.current);
    }
    wasEditingRef.current = edit;
  }, [edit]);

  async function save() {
    const next =
      v.trim() === '' ? null : Math.round(Number(v.replace(/[.\s]/g, '')));
    if (next != null && (Number.isNaN(next) || next < 0))
      return setErr('Số tiền không hợp lệ.');
    const { error } = await supabase
      .from('vietlott_tickets')
      .update({ actual_won: next })
      .eq('id', id);
    if (error) setErr(error.message);
    else {
      setErr('');
      setEdit(false);
      onSaved();
    }
  }
  if (edit)
    return (
      <span className="received">
        <input
          ref={inputRef}
          className="input num w-s"
          inputMode="numeric"
          aria-label="Số tiền thực nhận (đ)"
          value={v}
          placeholder={unknown ? 'số tiền' : String(got)}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        <button className="btn ghost sm" type="button" onClick={save}>
          Lưu
        </button>
        <button
          className="linkish"
          type="button"
          onClick={() => {
            setEdit(false);
            setErr('');
          }}
        >
          Hủy
        </button>
        {err && <span className="error">{err}</span>}
      </span>
    );
  if (unknown && actual == null)
    return (
      <button
        ref={triggerRef}
        className="btn ghost sm"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setEdit(true);
        }}
      >
        Nhập số tiền nhận
      </button>
    );
  return (
    <span className="received">
      <span className={`num nowrap${got > 0 ? ' pos tk__won' : ''}`}>
        {got > 0 ? `+${fmtMoney(got)}` : fmtMoney(got)}
      </span>
      {(got > 0 || actual != null) && (
        <button
          ref={triggerRef}
          className="linkish"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEdit(true);
          }}
        >
          Sửa tiền nhận
        </button>
      )}
    </span>
  );
}
