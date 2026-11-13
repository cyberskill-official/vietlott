'use client';
// Sổ vé của tôi: every ticket bought, its result and what it paid; compact budget summary, 1-row filter bar, and shared TicketSheet.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Ctx,
  canDeleteTicket,
  canEditTicketCore,
  copyText,
  type DataGame,
  exportTicketsCsv,
  filterTickets,
  fmtId,
  fmtMoney,
  fmtVN,
  hasResult,
  type LedgerRow,
  ledger,
  resultOf,
  supabase,
  type TicketStatusFilter,
  undo,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import {
  buildGroupShareUrl,
  clampGroupMembers,
  formatGroupNote,
  parseGroupNote,
  splitGroupMoney,
} from '@/lib/group';
import type { GameCode, Pick } from '@/lib/picks';
import { afterTax, settle } from '@/lib/prizes';
import { dataGameOf, GAMES } from '@/lib/schedule';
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
  'max3dplus',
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
  const L = useMemo(() => led ?? ledger(ctx, now), [led, ctx, now]);
  const [gameFilter, setGameFilter] = useState<'all' | GameCode>('all');
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [drawn, setDrawn] = useState<
    Record<string, (number | string)[] | null>
  >({});
  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const [shareMsg, setShareMsg] = useState<Record<string, string>>({});
  const [sheetTarget, setSheetTarget] = useState<TicketSheetTarget | null>(
    null,
  );
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [groupEditId, setGroupEditId] = useState<string | null>(null);
  const [groupEditMembers, setGroupEditMembers] = useState(4);
  const [groupEditName, setGroupEditName] = useState('');
  const [copiedLinkId, setCopiedLinkId] = useState('');

  const tickets = L.rows.flatMap((r) => (r.kind === 'ticket' ? [r] : []));
  const skipped = L.rows.flatMap((r) => (r.kind === 'skipped' ? [r] : []));
  const filtered = filterTickets(L.rows, gameFilter, statusFilter);
  const shown = filtered.slice(0, limit);

  // Draws needed for currently visible tickets that have not been queried yet
  const needed = shown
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
    };
    const queries: Promise<{ data: DrawNumRow[] | null }>[] = [];
    for (const [g, ids] of byGame) {
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        const chunk = ids.slice(i, i + PAGE_SIZE);
        queries.push(
          Promise.resolve(
            supabase
              .from('vietlott_draws')
              .select('game,draw_id,numbers')
              .eq('game', g)
              .in('draw_id', chunk)
              .neq('status', 'conflict'),
          ) as Promise<{ data: DrawNumRow[] | null }>,
        );
      }
    }

    Promise.all(queries).then((results) => {
      if (!live) return;
      const fetched: Record<string, (number | string)[] | null> = {};
      for (const item of items) {
        fetched[`${item.g}_${item.id}`] = null;
      }
      for (const res of results) {
        for (const row of res.data ?? []) {
          fetched[`${row.game}_${row.draw_id}`] = row.numbers;
        }
      }
      setDrawn((prev) => ({ ...prev, ...fetched }));
    });

    return () => {
      live = false;
    };
  }, [neededKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function shareWin(
    r: Extract<LedgerRow, { kind: 'ticket' }>,
    label: string | null,
    got: number,
  ) {
    setShareMsg((m) => ({ ...m, [r.t.id]: '' }));
    const { shareWinCard } = await import('../share-cards');
    const msg = await shareWinCard({
      id: r.t.id,
      game: r.t.game,
      drawId: r.t.draw_id,
      at: r.at,
      pick: r.t.pick,
      label,
      got,
    });
    if (msg) setShareMsg((m) => ({ ...m, [r.t.id]: msg }));
  }

  const nextBatch = Math.min(PAGE_SIZE, filtered.length - shown.length);

  return (
    <section className="section" aria-labelledby="mine-h">
      <div className="mine-head">
        <h2 id="mine-h">Tổng kết & Danh sách vé</h2>
        <div className="mine-head__act">
          <button
            className="btn ghost sm sync-btn"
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
            className="btn ghost sm"
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportTicketsCsv(filtered)}
          >
            <Icon name="download" />
            Xuất CSV
          </button>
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
            Ghi vé / Dán SMS
          </button>
        </div>
      </div>

      {actionErr && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{actionErr}</span>
        </p>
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

      <div className="mine-filters">
        <fieldset className="chips" aria-label="Trạng thái">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              data-status={s.id}
              aria-label={s.ariaLabel}
              aria-pressed={statusFilter === s.id}
              onClick={() => {
                setStatusFilter(s.id);
                setLimit(PAGE_SIZE);
              }}
            >
              {s.label}
            </button>
          ))}
        </fieldset>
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
              {GAMES[g].name}
            </option>
          ))}
        </select>
      </div>

      <ul className="tks">
        {tickets.length === 0 && (
          <li className="meta">
            Chưa có vé nào. Vé hiện ở đây sau khi bấm “Tôi đã mua” ở Hôm nay
            hoặc “Ghi vé / Dán SMS” ở góc trên.
          </li>
        )}
        {tickets.length > 0 && filtered.length === 0 && (
          <li className="meta">Không có vé nào phù hợp với bộ lọc.</li>
        )}
        {shown.map((r) => {
          const g = dataGameOf(r.t.game),
            out = drawn[`${g}_${r.t.draw_id}`];
          const livePrize =
            r.status === 'unverified' && Array.isArray(out)
              ? settle(r.t.game, r.t.pick, out, r.t.stake)
              : null;
          const effStatus = livePrize ? 'settled' : r.status;
          const effLabel = livePrize ? livePrize.label : r.label;
          const effGot = livePrize
            ? (r.t.actual_won ??
              (livePrize.amount == null ? 0 : afterTax(livePrize.amount, true)))
            : r.got;
          const effUnknown = livePrize
            ? livePrize.amount == null
            : ctx.settlements[r.t.id]?.prize_rule == null;
          const b = badge(effStatus, effLabel),
            won = b.stage === 'won';
          const canEdit = canEditTicketCore(r.t, now);
          const canDel = canDeleteTicket(r.t, now);
          const { group, cleanNote } = parseGroupNote(r.t.note);
          const totalCost = r.t.stake + (r.t.fee ?? 0);
          const groupSplit = group
            ? splitGroupMoney(totalCost, effGot, group.members)
            : null;
          return (
            <li
              key={r.t.id}
              className={`tk${won ? ' is-win' : ''}`}
              data-game={r.t.game}
            >
              {won && <Fireworks replayKey={fwKey[r.t.id] ?? 0} />}
              <div className="tk__head">
                <span className="game">{GAMES[r.t.game].name}</span>
                <span className="meta num">
                  {fmtVN(r.at).slice(0, 16)}, kỳ {fmtId(r.t.game, r.t.draw_id)}
                </span>
                {group && (
                  <span className="tag group-tag">
                    <Icon name="users" />
                    Nhóm {group.members} người
                    {group.name ? ` · ${group.name}` : ''}
                  </span>
                )}
                <span className={`tag ${b.cls}`}>
                  {won && <span aria-hidden="true">🎉 </span>}
                  {b.text}
                </span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls
                    pick={r.t.pick}
                    mini
                    hit={out ? hitsOf(g, out) : undefined}
                  />
                  {r.t.method === 'Tự chọn' ? (
                    <span className="meta">(tự chọn)</span>
                  ) : null}
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">{fmtMoney(totalCost)}</span>
                  {hasResult(effStatus) && (
                    <>
                      <span className="meta">, nhận</span>{' '}
                      <Received
                        id={r.t.id}
                        got={effGot}
                        actual={r.t.actual_won}
                        unknown={effUnknown}
                        onSaved={reload}
                      />
                    </>
                  )}
                  {groupSplit && group && (
                    <span className="meta tk__group-split">
                      · Mỗi người góp{' '}
                      <b className="num">{fmtMoney(groupSplit.costEach)}</b>
                      {hasResult(effStatus) && effGot > 0
                        ? `, nhận ${fmtMoney(groupSplit.gotEach)}/người`
                        : ''}
                    </span>
                  )}
                  {group && (
                    <>
                      <button
                        className="linkish tk__group-share"
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          setShareMsg((m) => ({ ...m, [r.t.id]: '' }));
                          const { shareGroupTicketCard } = await import(
                            '../share-cards'
                          );
                          const msg = await shareGroupTicketCard({
                            id: r.t.id,
                            game: r.t.game,
                            drawId: r.t.draw_id,
                            at: r.at,
                            picks: [r.t.pick],
                            totalCost,
                            statusText: b.text,
                            got: effGot,
                            won,
                            group,
                            cleanNote,
                          });
                          if (msg)
                            setShareMsg((m) => ({ ...m, [r.t.id]: msg }));
                        }}
                      >
                        <Icon name="users" />
                        Chia sẻ phiếu nhóm
                      </button>
                      <button
                        className="linkish tk__group-link"
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (typeof window === 'undefined') return;
                          const url = buildGroupShareUrl(
                            window.location.origin,
                            {
                              game: r.t.game,
                              drawDate: r.t.draw_date,
                              drawTime: fmtVN(r.at).slice(0, 5),
                              drawId: r.t.draw_id,
                              picks: [r.t.pick],
                              stake: r.t.stake,
                              fee: r.t.fee ?? 0,
                              members: group.members,
                              name: group.name,
                            },
                          );
                          const ok = await copyText(url);
                          if (ok) {
                            setCopiedLinkId(r.t.id);
                            setShareMsg((m) => ({
                              ...m,
                              [r.t.id]:
                                'Đã chép link dò chung chỉ-đọc để gửi vào nhóm chat.',
                            }));
                            setTimeout(() => setCopiedLinkId(''), 2000);
                          }
                        }}
                      >
                        <Icon
                          name={copiedLinkId === r.t.id ? 'check' : 'copy'}
                        />
                        {copiedLinkId === r.t.id
                          ? 'Đã chép link nhóm'
                          : 'Link dò chung'}
                      </button>
                    </>
                  )}
                  {won && (
                    <>
                      <button
                        className="linkish tk__share"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          shareWin(r, effLabel, effGot);
                        }}
                      >
                        <Icon name="upload" />
                        Khoe vé trúng
                      </button>
                      {/* biome-ignore format: preserve celebration_replay.test.ts contract */}
                      <button className="linkish tk__replay" type="button" onClick={() => setFwKey((prev) => ({ ...prev, [r.t.id]: (prev[r.t.id] ?? 0) + 1 }))}><Icon name="sparkles" />Bắn lại pháo hoa</button>
                    </>
                  )}
                </span>
              </div>
              {out && <Drawn g={g} r={out} pick={r.t.pick} won={won} />}
              {cleanNote && <p className="meta tk__note">{cleanNote}</p>}
              {groupEditId === r.t.id && (
                <div
                  className="group-pool__fields"
                  style={{ marginTop: '6px' }}
                >
                  <label className="buy__k">
                    <span className="meta">Số người</span>
                    <input
                      className="input num w-s"
                      type="number"
                      min={2}
                      max={20}
                      value={groupEditMembers}
                      onChange={(e) =>
                        setGroupEditMembers(
                          clampGroupMembers(Number(e.target.value) || 2),
                        )
                      }
                      aria-label="Số người chia nhóm"
                    />
                  </label>
                  <input
                    className="input sm"
                    type="text"
                    maxLength={30}
                    placeholder="Tên nhóm (tùy chọn)"
                    value={groupEditName}
                    onChange={(e) => setGroupEditName(e.target.value)}
                    aria-label="Tên nhóm chia tiền"
                  />
                  <button
                    className="btn ghost sm"
                    type="button"
                    disabled={busyId === r.t.id}
                    onClick={async () => {
                      setBusyId(r.t.id);
                      setActionErr('');
                      try {
                        const nextNote = formatGroupNote(
                          {
                            members: clampGroupMembers(groupEditMembers),
                            name: groupEditName,
                          },
                          cleanNote,
                        );
                        const { error } = await supabase
                          .from('vietlott_tickets')
                          .update({ note: nextNote })
                          .eq('id', r.t.id);
                        if (error) throw new Error(error.message);
                        setGroupEditId(null);
                        reload();
                      } catch (ex) {
                        setActionErr((ex as Error).message);
                      } finally {
                        setBusyId('');
                      }
                    }}
                  >
                    Lưu nhóm
                  </button>
                  {group && (
                    <button
                      className="linkish"
                      type="button"
                      disabled={busyId === r.t.id}
                      onClick={async () => {
                        setBusyId(r.t.id);
                        setActionErr('');
                        try {
                          const { error } = await supabase
                            .from('vietlott_tickets')
                            .update({ note: cleanNote || null })
                            .eq('id', r.t.id);
                          if (error) throw new Error(error.message);
                          setGroupEditId(null);
                          reload();
                        } catch (ex) {
                          setActionErr((ex as Error).message);
                        } finally {
                          setBusyId('');
                        }
                      }}
                    >
                      Bỏ chia nhóm
                    </button>
                  )}
                  <button
                    className="linkish"
                    type="button"
                    onClick={() => setGroupEditId(null)}
                  >
                    Đóng
                  </button>
                </div>
              )}
              <div className="tk__edit-act">
                <button
                  className="linkish"
                  type="button"
                  disabled={busyId === r.t.id}
                  onClick={() => {
                    if (groupEditId === r.t.id) {
                      setGroupEditId(null);
                    } else {
                      setGroupEditId(r.t.id);
                      setGroupEditMembers(group?.members ?? 4);
                      setGroupEditName(group?.name ?? '');
                    }
                  }}
                >
                  {group ? 'Sửa nhóm' : 'Chia nhóm'}
                </button>
                {canEdit && (
                  <button
                    className="linkish"
                    type="button"
                    disabled={busyId === r.t.id}
                    onClick={() =>
                      setSheetTarget({ kind: 'edit', ticket: r.t })
                    }
                  >
                    Sửa vé
                  </button>
                )}
                {canDel && (
                  <button
                    className="linkish"
                    type="button"
                    disabled={busyId === r.t.id}
                    onClick={async () => {
                      setBusyId(r.t.id);
                      setActionErr('');
                      try {
                        await undo(r.t.id);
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
              </div>
              {shareMsg[r.t.id] && (
                <p className="meta tk__note" role="status">
                  {shareMsg[r.t.id]}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length < filtered.length && (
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
        <MyStats ctx={ctx} rows={L.rows} now={now} />
        <YearCard ctx={ctx} rows={L.rows} now={now} />
        <details className="more hint">
          <summary>Tiền chi và tiền nhận được tính thế nào?</summary>
          <p className="meta">
            Tiền chi là giá vé, cộng phí nếu bạn trả qua MoMo. Tiền nhận là tiền
            thưởng sau thuế, ứng dụng tự tính theo số tiền Vietlott đã trả cho
            vé trúng ở kỳ đó (kể cả jackpot và ngày Lotto chia giải). Nếu số bạn
            thực nhận khác, bấm “Sửa” cạnh số tiền để ghi lại.
          </p>
        </details>
        {skipped.length > 0 && (
          <details className="more">
            <summary>
              {skipped.length} vé trong kế hoạch bạn không mua (không tốn tiền)
            </summary>
            <p className="meta">
              {skipped
                .map((r) => `${GAMES[r.game].name} ${fmtVN(r.at).slice(0, 5)}`)
                .join(', ')}
              .
            </p>
          </details>
        )}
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

/** Winning tickets highlight drawn balls directly; non-winning settled tickets collapse raw draw numbers into a subtle 1-line disclosure. */
function Drawn({
  g,
  r,
  pick,
  won,
}: {
  g: DataGame;
  r: (number | string)[];
  pick: Pick;
  won: boolean;
}) {
  const mine = 'num' in pick ? [pick.num] : 'a' in pick ? [pick.a, pick.b] : [];
  if (won && g !== 'max3d' && g !== 'max3dpro') {
    return (
      <div className="tk__res">
        <span className="meta">Kỳ này ra</span>
        <ResultBalls game={g} r={r} mini />
      </div>
    );
  }
  return (
    <details className="more tk__res tk__drawn-fold" open={won}>
      <summary>Xem bộ số kỳ quay</summary>
      <ResultBalls
        game={g}
        r={r}
        mini
        mark={g === 'max3d' || g === 'max3dpro' ? mine : undefined}
      />
    </details>
  );
}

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
          Sửa
        </button>
      )}
    </span>
  );
}
