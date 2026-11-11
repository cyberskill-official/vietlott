'use client';
// "Vé của tôi" on Kết quả (was the Sổ vé tab): every ticket bought, its result and what it paid; planned draws not bought.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  buy,
  type Ctx,
  type DataGame,
  filterTickets,
  fmtId,
  fmtMoney,
  fmtTime,
  fmtVN,
  hasResult,
  isMatrixGame,
  type LedgerRow,
  lastPaidByMomo,
  ledger,
  momoFee,
  PICK_HINT,
  parsePick,
  parsePicks,
  parseSmsDrawId,
  parseSmsGame,
  pickFor,
  pickText,
  pickToInputText,
  remainingBudget,
  resultOf,
  supabase,
  type TicketStatusFilter,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import type { GameCode, Pick } from '@/lib/picks';
import { afterTax, settle } from '@/lib/prizes';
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
import { Balls, hitsOf, NumberGrid, ResultBalls } from '../balls';
import { Fireworks, shareWinCard } from '../fireworks';
import { Icon } from '../icons';
import { MonthReport } from './month';
import { MyStats } from './stats';
import { YearCard } from './year';

const PAGE_SIZE = 20;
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
  const [drawn, setDrawn] = useState<Record<string, any[]>>({});
  const [fwKey, setFwKey] = useState<Record<string, number>>({});
  const [shareMsg, setShareMsg] = useState<Record<string, string>>({});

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
    if (!uniqueNeeded.length) return;
    let live = true;

    // Group draws by game
    const byGame = new Map<DataGame, number[]>();
    for (const { g, id } of uniqueNeeded) {
      const list = byGame.get(g) ?? [];
      if (!list.includes(id)) list.push(id);
      byGame.set(g, list);
    }

    // Never request more than 20 draw IDs per network call
    const queries: Promise<{
      data: { game: DataGame; draw_id: number; numbers: any[] }[] | null;
    }>[] = [];
    for (const [g, ids] of byGame) {
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        const chunk = ids.slice(i, i + PAGE_SIZE);
        queries.push(
          supabase
            .from('vietlott_draws')
            .select('game,draw_id,numbers')
            .eq('game', g)
            .in('draw_id', chunk)
            .neq('status', 'conflict') as any,
        );
      }
    }

    Promise.all(queries).then((results) => {
      if (!live) return;
      const fetched: Record<string, any[]> = {};
      for (const item of uniqueNeeded) {
        fetched[`${item.g}_${item.id}`] = null as any;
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
      <h2 id="mine-h">Vé của tôi</h2>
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
      <LateTicketAdder ctx={ctx} now={now} onSaved={reload} />
      <div
        className="chips"
        role="group"
        aria-label="Trò chơi"
        style={{ marginTop: 'var(--space-sm)' }}
      >
        <button
          type="button"
          aria-label="Tất cả trò chơi"
          aria-pressed={gameFilter === 'all'}
          onClick={() => {
            setGameFilter('all');
            setLimit(PAGE_SIZE);
          }}
        >
          Tất cả
        </button>
        {TICKET_GAMES.map((g) => (
          <button
            key={g}
            type="button"
            data-game={g}
            aria-label={GAMES[g].name}
            aria-pressed={gameFilter === g}
            onClick={() => {
              setGameFilter(g);
              setLimit(PAGE_SIZE);
            }}
          >
            {GAMES[g].name}
          </button>
        ))}
      </div>
      <div
        className="chips"
        role="group"
        aria-label="Trạng thái"
        style={{ marginTop: 'var(--space-xs)' }}
      >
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
      </div>
      <ul className="tks">
        {tickets.length === 0 && (
          <li className="meta">
            Chưa có vé nào. Vé hiện ở đây sau khi bấm “Tôi đã mua” ở Lịch chơi
            hoặc “Ghi bù vé quên bấm” ở trên.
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
                <span className={`tag ${b.cls}`}>
                  {won && <span aria-hidden="true">🎉 </span>}
                  {b.text}
                </span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls pick={r.t.pick} mini hit={out && hitsOf(g, out)} />
                  {r.t.method === 'Tự chọn' ? (
                    <span className="meta">(tự chọn)</span>
                  ) : null}
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">
                    {fmtMoney(r.t.stake + (r.t.fee ?? 0))}
                  </span>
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
              {out && <Drawn g={g} r={out} pick={r.t.pick} />}
              {r.t.note && <p className="meta tk__note">{r.t.note}</p>}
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
    </section>
  );
});

/** Retroactive recorder for tickets bought in real life (especially Bingo18 bought in a hurry) where the player forgot to tap "Tôi đã mua". */
function LateTicketAdder({
  ctx,
  now,
  onSaved,
}: {
  ctx: Ctx;
  now: number;
  onSaved: () => void;
}) {
  const today = vnDate(now);
  const minDate = addDays(today, -29);
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState<GameCode>('bingo18');
  const [drawDate, setDrawDate] = useState(today);
  const [ti, setTi] = useState(1); // Lotto 5/35: 21:00 default
  const [bingoId, setBingoId] = useState(() => {
    const next = bingoSlotAt(now)?.expectedId ?? ctx.last.bingo18?.draw_id;
    return next ? String(Math.max(1, next - 1)) : '';
  });
  const [numText, setNumText] = useState('');
  const [k, setK] = useState(1);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx));
  const [fee, setFee] = useState('0');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);

  const multi =
    game === 'max3d' ||
    game === 'max3dplus' ||
    game === 'max3dpro' ||
    game === 'bingo18';
  const stake = GAMES[game].stake * (multi ? k : 1);
  const paidFee = momo ? momoFee(stake) : Number(fee) || 0;

  const resolvedSlot = useMemo(() => {
    if (game === 'bingo18') {
      const id = Number(bingoId.replace(/\D/g, ''));
      if (!Number.isInteger(id) || id <= 0) return null;
      return bingoSlotById(id);
    }
    if (!drawDate) return null;
    const wd = weekday(drawDate);
    if (!GAMES[game].days.includes(wd)) return null;
    const slotTi = game === 'lotto535' ? ti : 0;
    const s = slotOf(game, drawDate, slotTi);
    const last = ctx.last[dataGameOf(game)];
    s.expectedId = expectedIdForSlot(
      game,
      drawDate,
      slotTi,
      last ? { id: last.draw_id, date: last.draw_date } : null,
    );
    return s;
  }, [game, bingoId, drawDate, ti, ctx.last]);

  const suggestedPick = useMemo(
    () =>
      resolvedSlot
        ? pickFor(game, resolvedSlot, ctx.settings, ctx.signal).pick
        : null,
    [game, resolvedSlot, ctx.settings, ctx.signal],
  );

  function handleInput(raw: string) {
    setMsg(null);
    if (raw.length > 12) {
      const smsG = parseSmsGame(raw);
      const targetG = smsG ?? game;
      if (smsG && smsG !== game) setGame(smsG);
      const smsId = parseSmsDrawId(raw);
      if (targetG === 'bingo18' && smsId) setBingoId(String(smsId));
      const smsPicks = parsePicks(targetG, raw);
      if (smsPicks && smsPicks.length > 0) {
        setNumText(pickToInputText(smsPicks[0]));
        return;
      }
    }
    setNumText(raw);
  }

  async function save() {
    if (!ctx.user || busy) return;
    setMsg(null);
    if (!resolvedSlot) {
      if (game === 'bingo18') {
        return setMsg({
          bad: true,
          text: 'Nhập mã kỳ Bingo18 in trên vé hoặc trong tin nhắn SMS.',
        });
      }
      const allowed = GAMES[game].days.map((d) => DAY_NAMES[d]).join(', ');
      return setMsg({
        bad: true,
        text: `${GAMES[game].name} chỉ mở thưởng vào ${allowed}. Vui lòng chọn đúng ngày quay trên vé.`,
      });
    }
    const nowMs = Date.now();
    if (
      resolvedSlot.drawAt <= nowMs - 30 * 86400_000 ||
      resolvedSlot.drawAt >= nowMs + 45 * 86400_000
    ) {
      return setMsg({
        bad: true,
        text: 'Chỉ ghi bù được vé trong vòng 30 ngày gần đây.',
      });
    }
    const already = ctx.tickets.some(
      (t) => t.game === game && t.draw_key === resolvedSlot.key,
    );
    if (already) {
      return setMsg({
        bad: true,
        text: 'Kỳ quay này đã có vé trong danh sách của bạn.',
      });
    }
    const ym = resolvedSlot.date.slice(0, 7);
    const rem = remainingBudget(ctx, ym);
    if (stake + paidFee > rem) {
      return setMsg({
        bad: true,
        text: `Vượt ngân sách tháng: còn ${fmtMoney(rem)}, cần ${fmtMoney(stake + paidFee)}.`,
      });
    }

    let pick: Pick;
    let method = 'Tự chọn';
    if (numText.trim()) {
      const parsed = parsePick(game, numText);
      if (!parsed) {
        return setMsg({
          bad: true,
          text: `Số chưa đúng: cần ${PICK_HINT[game]}.`,
        });
      }
      pick = parsed;
    } else if (suggestedPick) {
      pick = suggestedPick;
      method =
        game === 'bingo18'
          ? 'Cược “1 số”: cách cược Bingo18 ít lỗ nhất'
          : 'Chọn ngẫu nhiên';
    } else {
      return setMsg({ bad: true, text: 'Vui lòng nhập bộ số trên vé.' });
    }

    setBusy(true);
    try {
      await buy(
        ctx.user.id,
        { game, slot: resolvedSlot, pick, method, stake, note },
        () => paidFee,
      );
      setNumText('');
      setNote('');
      setMsg({
        bad: false,
        text: `Đã ghi bù vé ${GAMES[game].name}${resolvedSlot.expectedId ? ` kỳ ${fmtId(game, resolvedSlot.expectedId)}` : ''}.`,
      });
      onSaved();
    } catch (e) {
      setMsg({ bad: true, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="more late-box"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>+ Ghi bù vé quên bấm (Bingo18, vé mua gấp…)</summary>
      <div className="late-box__body" data-game={game}>
        <div className="late-box__row">
          <label className="field">
            <span>Trò chơi</span>
            <select
              className="input"
              value={game}
              onChange={(e) => {
                setGame(e.target.value as GameCode);
                setNumText('');
                setMsg(null);
              }}
            >
              {TICKET_GAMES.map((g) => (
                <option key={g} value={g}>
                  {GAMES[g].name}
                </option>
              ))}
            </select>
          </label>
          {game === 'bingo18' ? (
            <label className="field">
              <span>Mã kỳ trên vé / SMS</span>
              <input
                className="input num"
                inputMode="numeric"
                value={bingoId}
                placeholder="VD: 195376"
                onChange={(e) => {
                  setBingoId(e.target.value.replace(/\D/g, ''));
                  setMsg(null);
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
                max={today}
                value={drawDate}
                onChange={(e) => {
                  setDrawDate(e.target.value);
                  setMsg(null);
                }}
              />
            </label>
          )}
          {game === 'lotto535' && (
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
        {resolvedSlot && (
          <p className="meta late-box__slot">
            Kỳ {fmtId(game, resolvedSlot.expectedId)}, quay{' '}
            {fmtTime(resolvedSlot.drawAt)} ngày{' '}
            {resolvedSlot.date.split('-').reverse().join('/')}
            {suggestedPick ? (
              <>
                {' · '}số gợi ý của lịch: <b>{pickText(suggestedPick)}</b> (để
                trống ô số nếu bạn mua đúng số này)
              </>
            ) : null}
          </p>
        )}
        {isMatrixGame(game) ? (
          <NumberGrid
            game={game}
            value={numText}
            onChange={handleInput}
            placeholder={suggestedPick ? pickText(suggestedPick) : ''}
            hintId="late_pick_hint"
          />
        ) : (
          <label className="field">
            <span>
              Bộ số trên vé (hoặc dán nguyên tin nhắn SMS Vietlott vào đây)
            </span>
            <input
              className="input num"
              value={numText}
              placeholder={
                suggestedPick
                  ? 'bet' in suggestedPick
                    ? String(suggestedPick.bet.num)
                    : pickText(suggestedPick)
                  : PICK_HINT[game]
              }
              onChange={(e) => handleInput(e.target.value)}
            />
          </label>
        )}
        <div className="late-box__pay">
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
        <div className="done">
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={save}
          >
            {busy
              ? 'Đang lưu…'
              : `Lưu vé đã mua (${fmtMoney(stake + paidFee)})`}
          </button>
        </div>
        {msg && (
          <p
            className={`notice ${msg.bad ? 'is-error' : 'is-ok'}`}
            role={msg.bad ? 'alert' : 'status'}
          >
            <Icon name={msg.bad ? 'alert' : 'check'} />
            <span>{msg.text}</span>
          </p>
        )}
      </div>
    </details>
  );
}

/** The draw under a ticket: the lotto and Bingo18 balls in one line; Max 3D's 20 prize numbers folded (open when the
 *  ticket's number is among them, lit up in its prize row). */
function Drawn({ g, r, pick }: { g: DataGame; r: any[]; pick: Pick }) {
  if (g !== 'max3d' && g !== 'max3dpro')
    return (
      <div className="tk__res">
        <span className="meta">Kỳ này ra</span>
        <ResultBalls game={g} r={r} mini />
      </div>
    );
  const mine = 'num' in pick ? [pick.num] : 'a' in pick ? [pick.a, pick.b] : [];
  return (
    <details className="more tk__res" open={mine.some((x) => r.includes(x))}>
      <summary>Xem các số giải kỳ này</summary>
      <ResultBalls game={g} r={r} mini mark={mine} />
    </details>
  );
}

/** The result as one coloured badge (resultOf in lib/app.ts): green once won, amber while sources disagree. */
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

/** Money received for a settled ticket: shown as text; "Sửa" only on a winning ticket (or one already corrected) opens an
 *  input for the amount actually received. unknown: no amount could be computed (a jackpot whose payout is not published). */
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
  const wasEditingRef = useRef(false);

  useEffect(() => {
    if (wasEditingRef.current && !edit) {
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
          className="input num w-s"
          inputMode="numeric"
          autoFocus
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
