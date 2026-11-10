'use client';
// "Vé của tôi" on Kết quả (was the Sổ vé tab): every ticket bought, its result and what it paid; planned draws not bought.
import { useEffect, useState } from 'react';
import { GAMES, dataGameOf } from '@/lib/schedule';
import { Balls, ResultBalls, hitsOf } from '../balls';
import { MonthReport } from './month';
import { MyStats } from './stats';
import { YearCard } from './year';
import type { Pick, GameCode } from '@/lib/picks';
import { fmtId, hasResult, resultOf, fmtMoney, fmtVN, ledger, supabase, filterTickets, type Ctx, type DataGame, type TicketStatusFilter } from '@/lib/app';

const PAGE_SIZE = 20;
const TICKET_GAMES: GameCode[] = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dplus', 'max3dpro', 'bingo18'];
const STATUS_FILTERS: { id: TicketStatusFilter; label: string; ariaLabel: string }[] = [
  { id: 'all', label: 'Tất cả', ariaLabel: 'Tất cả trạng thái (All)' },
  { id: 'won', label: 'Trúng thưởng', ariaLabel: 'Trúng thưởng (Won)' },
  { id: 'open', label: 'Chờ quay', ariaLabel: 'Chờ quay (Open)' },
  { id: 'settled', label: 'Đã có kết quả', ariaLabel: 'Đã có kết quả (Settled)' },
];

export function MyTickets({ ctx, reload, now }: { ctx: Ctx; reload: () => void; now: number }) {
  const L = ledger(ctx, now);
  const [gameFilter, setGameFilter] = useState<'all' | GameCode>('all');
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [drawn, setDrawn] = useState<Record<string, any[]>>({});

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

  const neededKey = uniqueNeeded.map((w) => `${w.g}_${w.id}`).sort().join(';');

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
    const queries: Promise<{ data: { game: DataGame; draw_id: number; numbers: any[] }[] | null }>[] = [];
    for (const [g, ids] of byGame) {
      for (let i = 0; i < ids.length; i += PAGE_SIZE) {
        const chunk = ids.slice(i, i + PAGE_SIZE);
        queries.push(
          supabase
            .from('vietlott_draws')
            .select('game,draw_id,numbers')
            .eq('game', g)
            .in('draw_id', chunk)
            .neq('status', 'conflict') as any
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

  const nextBatch = Math.min(PAGE_SIZE, filtered.length - shown.length);

  return (
    <section className="section" aria-labelledby="mine-h">
      <h2 id="mine-h">Vé của tôi</h2>
      <div className="tally">
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.cost)}</span><span className="tally__l">đã chi</span></div>
        <div className="tally__item"><span className="tally__v num">{fmtMoney(L.actual)}</span><span className="tally__l">đã nhận</span></div>
        <div className="tally__item"><span className={`tally__v num ${L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''}`}>{fmtMoney(L.net)}</span><span className="tally__l">{L.net < 0 ? 'đang lỗ' : L.net > 0 ? 'đang lãi' : 'hòa vốn'}</span></div>
      </div>
      <MonthReport ctx={ctx} rows={L.rows} now={now} />
      <MyStats ctx={ctx} rows={L.rows} now={now} />
      <YearCard ctx={ctx} rows={L.rows} now={now} />
      <details className="more hint"><summary>Tiền chi và tiền nhận được tính thế nào?</summary><p className="meta">Tiền chi là giá vé, cộng phí nếu bạn trả qua MoMo. Tiền nhận là tiền thưởng sau thuế, ứng dụng tự tính theo số tiền Vietlott đã trả cho vé trúng ở kỳ đó (kể cả jackpot và ngày Lotto chia giải). Nếu số bạn thực nhận khác, bấm “Sửa” cạnh số tiền để ghi lại.</p></details>
      <div className="chips" role="group" aria-label="Trò chơi" style={{ marginTop: 'var(--space-sm)' }}>
        <button
          type="button"
          aria-label="Tất cả trò chơi (All)"
          aria-pressed={gameFilter === 'all'}
          onClick={() => { setGameFilter('all'); setLimit(PAGE_SIZE); }}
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
            onClick={() => { setGameFilter(g); setLimit(PAGE_SIZE); }}
          >
            {GAMES[g].name}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Trạng thái" style={{ marginTop: 'var(--space-xs)' }}>
        {STATUS_FILTERS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-status={s.id}
            aria-label={s.ariaLabel}
            aria-pressed={statusFilter === s.id}
            onClick={() => { setStatusFilter(s.id); setLimit(PAGE_SIZE); }}
          >
            {s.label}
          </button>
        ))}
      </div>
      <ul className="tks">
        {tickets.length === 0 && <li className="meta">Chưa có vé nào. Vé hiện ở đây sau khi bấm “Tôi đã mua” ở Lịch chơi.</li>}
        {tickets.length > 0 && filtered.length === 0 && <li className="meta">Không có vé nào phù hợp với bộ lọc.</li>}
        {shown.map((r) => {
          const b = badge(r.status, r.label), g = dataGameOf(r.t.game), out = drawn[`${g}_${r.t.draw_id}`];
          return (
            <li key={r.t.id} className="tk" data-game={r.t.game}>
              <div className="tk__head"><span className="game">{GAMES[r.t.game].name}</span><span className="meta num">{fmtVN(r.at).slice(0, 16)}, kỳ {fmtId(r.t.game, r.t.draw_id)}</span><span className={`tag ${b.cls}`}>{b.text}</span></div>
              <div className="tk__body">
                <span className="tk__pick"><Balls pick={r.t.pick} mini hit={out && hitsOf(g, out)} />{r.t.method === 'Tự chọn' ? <span className="meta">(tự chọn)</span> : null}</span>
                <span className="tk__money"><span className="meta">Chi</span> <span className="num">{fmtMoney(r.t.stake + (r.t.fee ?? 0))}</span>
                  {hasResult(r.status) && <><span className="meta"> · Nhận</span> <Received id={r.t.id} got={r.got} actual={r.t.actual_won} unknown={ctx.settlements[r.t.id]?.prize_rule == null} onSaved={reload} /></>}</span>
              </div>
              {out && <Drawn g={g} r={out} pick={r.t.pick} />}
              {r.t.note && <p className="meta tk__note">{r.t.note}</p>}
            </li>
          );
        })}
      </ul>
      {shown.length < filtered.length && (
        <button
          className="btn ghost more-btn"
          type="button"
          aria-label={`Xem thêm ${nextBatch} vé (Load more)`}
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
        >
          Xem thêm {nextBatch} vé
        </button>
      )}
      {skipped.length > 0 && <details className="more"><summary>{skipped.length} vé trong kế hoạch bạn không mua (không tốn tiền)</summary>
        <p className="meta">{skipped.map((r) => `${GAMES[r.game].name} ${fmtVN(r.at).slice(0, 5)}`).join(', ')}.</p></details>}
    </section>
  );
}

/** The draw under a ticket: the lotto and Bingo18 balls in one line; Max 3D's 20 prize numbers folded (open when the
 *  ticket's number is among them, lit up in its prize row). */
function Drawn({ g, r, pick }: { g: DataGame; r: any[]; pick: Pick }) {
  if (g !== 'max3d' && g !== 'max3dpro') return <div className="tk__res"><span className="meta">Kỳ này ra</span><ResultBalls game={g} r={r} mini /></div>;
  const mine = 'num' in pick ? [pick.num] : 'a' in pick ? [pick.a, pick.b] : [];
  return <details className="more tk__res" open={mine.some((x) => r.includes(x))}><summary>Xem các số giải kỳ này</summary><ResultBalls game={g} r={r} mini mark={mine} /></details>;
}

/** The result as one coloured badge (resultOf in lib/app.ts): green once won, amber while sources disagree. */
const TONE = { won: 'ok', lost: '', conflict: 'wait', waiting: 'open', checking: 'open' } as const;
function badge(status: Parameters<typeof resultOf>[0], label: string | null): { text: string; cls: string } {
  const r = resultOf(status, label); return { text: r.text, cls: TONE[r.stage] };
}

/** Money received for a settled ticket: shown as text; "Sửa" only on a winning ticket (or one already corrected) opens an
 *  input for the amount actually received. unknown: no amount could be computed (a jackpot whose payout is not published). */
function Received({ id, got, actual, unknown, onSaved }: { id: string; got: number; actual: number | null; unknown: boolean; onSaved: () => void }) {
  const [edit, setEdit] = useState(false); const [v, setV] = useState(actual == null ? '' : String(actual)); const [err, setErr] = useState('');
  async function save() {
    const next = v.trim() === '' ? null : Math.round(Number(v.replace(/[.\s]/g, '')));
    if (next != null && (Number.isNaN(next) || next < 0)) return setErr('Số tiền không hợp lệ.');
    const { error } = await supabase.from('vietlott_tickets').update({ actual_won: next }).eq('id', id);
    if (error) setErr(error.message); else { setErr(''); setEdit(false); onSaved(); }
  }
  if (edit) return (
    <span className="received">
      <input className="input num w-s" inputMode="numeric" autoFocus aria-label="Số tiền thực nhận (đ)" value={v} placeholder={unknown ? 'số tiền' : String(got)} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      <button className="btn ghost sm" type="button" onClick={save}>Lưu</button>
      <button className="linkish" type="button" onClick={() => { setEdit(false); setErr(''); }}>Hủy</button>
      {err && <span className="error">{err}</span>}
    </span>
  );
  if (unknown && actual == null) return <button className="btn ghost sm" type="button" onClick={() => setEdit(true)}>Nhập số tiền nhận</button>;
  return <span className="received"><span className="num nowrap">{fmtMoney(got)}</span>{(got > 0 || actual != null) && <button className="linkish" type="button" onClick={() => setEdit(true)}>Sửa</button>}</span>;
}
