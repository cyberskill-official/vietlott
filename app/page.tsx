'use client';
import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useCtx, useNow } from './hooks';
import { Icon } from './icons';
import { Clock } from './clock';
import { GAMES, addDays, pad, vnDate, vnParts } from '@/lib/schedule';
import { monthPlan, returnFloor } from '@/lib/planner';
import type { GameCode, Pick } from '@/lib/picks';
import { Cells, Coverage, Feed, Upcoming, budgetLine, communityCells, upcoming } from './community';
import { openAuth } from './hooks';
import { myPoolTotals, poolDraws } from '@/lib/pool';
import { MOMO_FEE_PCT, buy, buyMany, lastPaidByMomo, undoMany, setPool, fmtId, fmtMoney, fmtTime, jackpotText, jackpotsAt, ledger, planFor, todayRows, undo, type Ctx, type Ticket } from '@/lib/app';

const dayVN = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
/** "Hôm nay", "Ngày mai", else the weekday and date. */
const dayLabel = (day: string, now: number) => day === vnDate(now) ? 'Hôm nay' : day === addDays(vnDate(now), 1) ? 'Ngày mai' : dayVN.format(Date.parse(day));
/** A return ratio as money back per 10.000 đ ticket, rounded to 10 đ: easier to read than a percentage. */
const per10k = (r: number) => fmtMoney(Math.round(r * 1000) * 10);
const dateVN = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, one ball for the Bingo18 bet. */
export function Balls({ pick, mini = false }: { pick: Pick; mini?: boolean }) {
  if ('nums' in pick) return <div className={`balls${mini ? ' mini' : ''}`}>{pick.nums.map((n, i) => <span key={n} className="ball" style={{ '--i': i } as React.CSSProperties}>{pad(n)}</span>)}{pick.special != null && <span className="ball special" style={{ '--i': pick.nums.length } as React.CSSProperties}><small>ĐB</small>{pad(pick.special)}</span>}</div>;
  if ('num' in pick) return <div className="balls"><span className="stub">{pick.num}</span></div>;
  if ('a' in pick) return <div className="balls"><span className="stub">{pick.a}</span><span className="stub">{pick.b}</span></div>;
  return <div className="balls"><span className="ball">{pick.bet.num}</span><span className="cap">cược “1 số”</span></div>;
}

/** "Đã mua vé này". Max 3D family and Bingo18 sell in multiples of 10.000 đ, so it asks the price; the fee in Thiết lập is stored with the ticket.
 *  Bingo18 on MoMo sells only the current draw, so the card names the draw to buy (id = draw the ticket settles against). */
function BuyBtn({ ctx, game, id, onBuy, disabled, ghost }: { ctx: Ctx; game: GameCode; id?: number | null; onBuy: (stake: number, feePct: number) => void; disabled: boolean; ghost?: boolean }) {
  const [k, setK] = useState(1); const [momo, setMomo] = useState(() => lastPaidByMomo(ctx)); const fee = momo ? MOMO_FEE_PCT : 0;
  const multi = game === 'max3d' || game === 'max3dplus' || game === 'max3dpro' || game === 'bingo18';
  const stake = GAMES[game].stake * k, paid = Math.round(stake * (1 + fee / 100));
  return (<span className="buy">
    {multi && <label className="buy__k"><span className="meta">Mệnh giá</span>
      <select className="input num" value={k} onChange={(e) => setK(Number(e.target.value))} aria-label="Mệnh giá vé">
        {[1, 2, 3, 5, 10, 15, 20].map((x) => <option key={x} value={x}>{fmtMoney(x * 10000)}</option>)}
      </select></label>}
    <MomoToggle on={momo} set={setMomo} />
    <button className={ghost ? 'btn ghost' : 'btn'} type="button" disabled={disabled} onClick={() => onBuy(stake, fee)}>Đã mua vé này</button>
    <span className="meta">Trả {fmtMoney(paid)}{fee ? ` gồm phí ${fee}%` : ''}</span>
    {game === 'bingo18' && id != null && <span className="meta">Chỉ mua khi ứng dụng đang bán kỳ {fmtId(game, id)}: kỳ khác sẽ đối chiếu sai.</span>}
  </span>);
}

export default function Today() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [busy, setBusy] = useState(''); const [actErr, setActErr] = useState('');
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (!ctx) return <p className="loading" role="status">Đang tính bộ số…</p>;
  if (!ctx.user) return <Guest ctx={ctx} now={now} reload={reload} />;

  const rows = todayRows(ctx, now); const L = ledger(ctx, now);
  const p = vnParts(now); const mp = monthPlan(p.y, p.m, planFor(ctx)(p.y, p.m), jackpotsAt(ctx));
  const monthKey = `${p.y}-${pad(p.m)}`; const bought = ctx.tickets.filter((t) => t.draw_date.startsWith(monthKey)).length;
  // Split-draw tickets (up to splitTickets on one Lotto 21:00 draw) get one card of their own (SplitCard), not one card each.
  const open = rows.filter((r) => !r.ticket && !r.slot.released && now < r.slot.closeAt); const next = open.find((r) => !r.slot.split);
  const split = rows.filter((r) => r.slot.split);
  const doneNow = rows.filter((r) => r.ticket).length;
  const todayOpen = open.filter((r) => vnDate(r.slot.closeAt) === vnDate(now)).length; const laterOpen = open.length - todayOpen;
  const pt = myPoolTotals(ctx.pools.flatMap((x) => poolDraws(x.tickets)));
  const stale = !ctx.lastSync || now - Date.parse(ctx.lastSync) > 36 * 3600_000;
  async function act(id: string, f: () => Promise<void>) {
    setBusy(id); setActErr('');
    try { await f(); await reload(); } catch (e) { setActErr((e as Error).message); }
    setBusy('');
  }

  /** rtp: expectedReturn at the draw's sale close (after tax, jackpot sharing and the Max 3D digit signal; split draws: recent split days). */
  const retOf = (game: GameCode, rtp: number, jackpots: ReturnType<ReturnType<typeof jackpotsAt>>, split?: boolean) => {
    const jt = jackpotText(game, jackpots);
    if (split) return `Ngày chia giải: những lần gần đây, mỗi 10.000 đ tiền vé trả lại trung bình ${per10k(rtp)} sau thuế.`;
    return `${jt ? `${jt}. ` : ''}Mỗi 10.000 đ tiền vé trả lại trung bình ${per10k(rtp)}${jt ? ' sau thuế' : ''}: về lâu dài vẫn lỗ.`;
  };
  const isNextRow = (game: string, key: string) => next?.game === game && next.slot.key === key;
  const rest = rows.filter((r) => !isNextRow(r.game, r.slot.key) && !r.slot.split);
  const tomorrow = addDays(vnDate(now), 1);
  const soon = rest.filter((r) => vnDate(r.slot.drawAt) <= tomorrow), later = rest.filter((r) => vnDate(r.slot.drawAt) > tomorrow);
  const card = ({ game, slot, pick, method, rtp, ticket, jackpots }: typeof rest[number], i: number, list: typeof rest) => {
    const day = vnDate(slot.drawAt); const newDay = i === 0 || vnDate(list[i - 1].slot.drawAt) !== day;
    const closed = now >= slot.closeAt; const cfg = GAMES[game];
    const nth = Number(slot.key.split('#')[1] ?? 1);
    const cls = `ticket${ticket ? ' is-done' : closed ? ' is-closed' : ''}`;
    const when = <span className="ticket__meta">Kỳ {fmtId(game, slot.expectedId)}{slot.estimated ? ' (ước tính)' : ''}, quay {fmtTime(slot.drawAt)}</span>;
    if (slot.released && !ticket) return (<Fragment key={`${game}_${slot.key}`}>
      {newDay && <li className="tickets__day"><h3>{dayLabel(day, now)}</h3></li>}
      <li className="ticket is-off is-skip" data-game={game}>
        <div className="ticket__head"><span className="game">{cfg.name}</span>{when}<span className="tag">Không mua</span></div>
        <p className="meta">{jackpotText(game, jackpots) ?? 'Jackpot'} chưa đủ lớn: mỗi 10.000 đ chỉ trả lại trung bình {per10k(rtp)}, kém vé Bingo18, Max 3D ({per10k(returnFloor(planFor(ctx)(p.y, p.m), jackpots))}). Tiền để dành cho kỳ đáng mua hơn.</p>
      </li>
    </Fragment>);
    return (<Fragment key={`${game}_${slot.key}`}>
      {newDay && <li className="tickets__day"><h3>{dayLabel(day, now)}</h3></li>}
      <li className={cls} data-game={game}>
        <div className="ticket__main">
          <div className="ticket__head">
            <span className="game">{cfg.name}</span>
            {slot.split && <span className="tag wait">Kỳ chia giải, vé {nth}</span>}
            {when}
          </div>
          <Balls pick={pick} />
          <details className="more"><summary>Vì sao bộ số này</summary><p className="meta">{method}. {retOf(game, rtp, jackpots, slot.split)}</p></details>
        </div>
        <div className="ticket__side">
          {!ticket && <>
            <span className="ticket__meta">{closed ? `Đã khóa ${fmtTime(slot.closeAt)}` : `Khóa bán ${fmtTime(slot.closeAt)}`}</span>
            {!closed && <Clock ms={slot.closeAt - now} />}
          </>}
          <div className="act">
            {ticket ? (
              <div className="done">
                <span className="status ok"><Icon name="check" />Đã mua {fmtTime(Date.parse(ticket.confirmed_at))}</span>
                {!closed && <button className="btn ghost sm" type="button" disabled={!!busy} onClick={() => act(ticket.id, () => undo(ticket.id))}>Hoàn tác</button>}
                <PoolPick ctx={ctx} ticket={ticket} closed={closed} busy={!!busy} act={act} />
              </div>
            ) : closed ? <span className="status off"><Icon name="clock" />Hết hạn, không chơi kỳ này</span>
              : <BuyBtn ctx={ctx} game={game} id={slot.expectedId} ghost disabled={!!busy} onBuy={(st, f) => act(game, () => buy(ctx.user!.id, game, slot, pick, method, st, f))} />}
          </div>
        </div>
      </li>
    </Fragment>);
  };
  const net = L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : '';

  return (
    <>
      <div className="page-head"><h1>Hôm nay</h1><span className="date">{dateVN.format(now)}</span></div>
      {stale && <p className="notice is-error" role="alert"><Icon name="alert" /><span>Kết quả chưa được cập nhật hơn 36 giờ: vé đã quay sẽ được tính khi có kết quả.</span></p>}

      {next ? (
        <section className="next" key={`${next.game}_${next.slot.key}`} data-game={next.game} aria-label="Vé cần mua tiếp theo">
          <div className="next__info">
            <div className="ticket__head">
              <span className="game lg">{GAMES[next.game].name}</span>
              {next.slot.split && <span className="tag wait">Kỳ chia giải, vé {Number(next.slot.key.split('#')[1] ?? 1)}</span>}
            </div>
            <span className="next__t">Kỳ {fmtId(next.game, next.slot.expectedId)}{next.slot.estimated ? ' (ước tính)' : ''}, quay {fmtTime(next.slot.drawAt)} {dayLabel(vnDate(next.slot.drawAt), now).toLowerCase()}</span>
            <Balls pick={next.pick} />
            <div className="act done"><BuyBtn ctx={ctx} game={next.game} id={next.slot.expectedId} disabled={!!busy} onBuy={(st, f) => act(next.game, () => buy(ctx.user!.id, next.game, next.slot, next.pick, next.method, st, f))} /><span className="meta">Mua trong ứng dụng Vietlott, rồi bấm để ghi sổ.</span></div>
          </div>
          <div className="next__clock">
            <span className="next__l">Khóa bán lúc {fmtTime(next.slot.closeAt)}, còn</span>
            <Clock ms={next.slot.closeAt - now} big />
            <span className="next__s">{todayOpen ? `Hôm nay còn ${todayOpen} vé` : 'Hôm nay hết vé cần mua'}{laterOpen ? `, ${laterOpen} vé các ngày tới` : ''}{doneNow ? `, ${doneNow} đã mua` : ''}</span>
          </div>
          <details className="more next__why"><summary>Vì sao bộ số này</summary><p className="meta">{next.method}. {retOf(next.game, next.rtp, next.jackpots, next.slot.split)}</p></details>
        </section>
      ) : rows.length > 0 && (
        <section className="next is-clear">
          <span className="next__ok"><Icon name="check" /></span>
          <div><span className="next__t">{doneNow ? `Đã mua ${doneNow} vé, không còn kỳ nào đang mở` : 'Không còn kỳ nào đang mở'}</span>
            <p className="next__s">Kỳ kế tiếp hiện ra sau giờ quay của kỳ này.</p></div>
        </section>
      )}
      {split.length > 0 && <SplitCard ctx={ctx} rows={split} now={now} busy={!!busy} act={act} why={retOf('lotto535', split[0].rtp, split[0].jackpots, true)} />}
      {actErr && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{actErr}</span></p>}

      <div className="mine" aria-label="Tháng này của tôi">
        <div className="mine__plan">
          <span className="mine__v num">{bought}<small>/{mp.total} vé</small></span>
          <span className="mine__l">đã mua tháng {p.m}</span>
          <span className="bar" aria-hidden="true"><i style={{ '--p': mp.total ? Math.min(1, bought / mp.total) : 0 } as React.CSSProperties} /></span>
        </div>
        <div><span className="mine__v num">{fmtMoney(L.cost)}</span><span className="mine__l">đã chi</span></div>
        <div><span className={`mine__v num ${net}`}>{fmtMoney(L.net)}</span><span className="mine__l">lãi/lỗ lũy kế</span></div>
      </div>

      {rest.length > 0 && <h2>{next ? 'Các kỳ khác' : 'Lịch kỳ'}</h2>}
      <ul className="tickets">
        {rows.length === 0 && (
          <li className="ticket is-off"><div className="ticket__main"><h3>Không có kỳ nào trong kế hoạch</h3><p className="meta">Bật trò chơi hoặc tăng ngân sách ở <Link href="/thiet-lap">Thiết lập</Link>.</p></div></li>
        )}
        {(soon.length ? soon : later).map(card)}
      </ul>
      {soon.length > 0 && later.length > 0 && (
        <details className="more fold-sec">
          <summary><h2>Các ngày sau</h2><span className="meta">{later.length} vé</span></summary>
          <ul className="tickets">{later.map(card)}</ul>
        </details>
      )}

      <details className="more fold-sec">
        <summary><h2>Cả nhà</h2><span className="meta">{communityCells(ctx.community)[0].v} mua hôm nay</span></summary>
        <div className="band"><div className="band__group"><Cells items={communityCells(ctx.community)} /></div><p className="meta band__foot">{budgetLine(ctx.community)}</p></div>
        <div className="duo"><Feed ctx={ctx} reload={reload} /><Coverage c={ctx.community} /></div>
      </details>

      <details className="more fold-sec">
        <summary><h2>Sổ tháng {p.m}</h2><span className="meta">{L.n.open} vé chờ quay</span></summary>
        <div className="tally">
          <Tally v={`${bought} / ${mp.total} vé`} l={`kế hoạch tháng ${p.m}: ${fmtMoney(mp.cost)}, kỳ vọng mất ≈ ${fmtMoney(mp.loss)} chưa kể jackpot`} />
          <Tally v={fmtMoney(L.cost)} l="đã chi cho vé xác nhận mua" />
          <Tally v={fmtMoney(L.actual)} l="thực nhận" />
          <Tally v={fmtMoney(L.net)} l="lãi/lỗ lũy kế" cls={net} />
          {ctx.pools.length > 0 && <Tally v={fmtMoney(pt.share)} l={`nhận từ hội (vé góp của tôi trúng ${fmtMoney(pt.won)})`} />}
          <Tally v={`${L.n.open} chờ quay, ${L.n.unverified + L.n.conflict} chưa có kết quả, ${L.n.skipped} không chơi`} l="tình trạng" cls="is-text" />
        </div>
      </details>


      <p className="meta fine">Mỗi kỳ có một bộ số cố định, không bốc lại. Hoàn trả kỳ vọng của vé từ 13% đến 57%: không có cơ sở để kỳ vọng có lãi.</p>
    </>
  );
}

/** How this purchase was paid: MoMo adds 3%, other ways are free. Starts on the choice of the latest purchase. */
function MomoToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return <label className="buy__k"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span className="meta">Trả qua MoMo (+{MOMO_FEE_PCT}%)</span></label>;
}

type Row = ReturnType<typeof todayRows>[number];
/** Every ticket of a Lotto 5/35 split draw on one card: the lines grouped by 6 as the Vietlott app takes them (A–F per order),
 *  one button for all of them (or the first n, if fewer were bought), one Hoàn tác for all before sale close. */
function SplitCard({ ctx, rows, now, busy, act, why }: { ctx: Ctx; rows: Row[]; now: number; busy: boolean; act: (id: string, f: () => Promise<void>) => void; why: string }) {
  const s = rows[0].slot, closed = now >= s.closeAt, todo = rows.filter((r) => !r.ticket), done = rows.length - todo.length;
  const [n, setN] = useState(todo.length); const k = Math.min(Math.max(1, n), todo.length);
  const [momo, setMomo] = useState(() => lastPaidByMomo(ctx)); const fee = momo ? MOMO_FEE_PCT : 0, unit = Math.round(GAMES.lotto535.stake * (1 + fee / 100));
  const groups = Array.from({ length: Math.ceil(rows.length / 6) }, (_, i) => rows.slice(i * 6, i * 6 + 6));
  return (
    <section className="next split" data-game="lotto535" aria-label="Kỳ chia giải Lotto 5/35">
      <div className="next__info">
        <div className="ticket__head"><span className="game lg">{GAMES.lotto535.name}</span><span className="tag wait">Kỳ chia giải</span></div>
        <span className="next__t">Kỳ {fmtId('lotto535', s.expectedId)}{s.estimated ? ' (ước tính)' : ''}, quay {fmtTime(s.drawAt)} {dayLabel(vnDate(s.drawAt), now).toLowerCase()}: {rows.length} vé</span>
        <p className="meta">Mỗi lần đặt trong ứng dụng Vietlott nhận tối đa 6 dãy (A–F): nhập theo từng nhóm dưới đây. {why}</p>
        <div className="split__groups">
          {groups.map((g, i) => (
            <div key={i} className="split__group"><span className="cap">Lần đặt {i + 1}</span>
              <ol>{g.map((r, j) => <li key={r.slot.key} className={r.ticket ? 'is-done' : ''}><span className="split__l">{'ABCDEF'[j]}</span><Balls pick={r.pick} mini />{r.ticket && <Icon name="check" />}</li>)}</ol>
            </div>
          ))}
        </div>
        <div className="act done">
          {todo.length > 0 && !closed && <>
            <MomoToggle on={momo} set={setMomo} />
            <label className="buy__k"><span className="meta">Đã mua</span><input className="input num w-s" type="number" min={1} max={todo.length} value={k} onChange={(e) => setN(Number(e.target.value) || 1)} aria-label="Số vé đã mua" /><span className="meta">/ {todo.length} vé</span></label>
            <button className="btn" type="button" disabled={busy} onClick={() => act('split', () => buyMany(ctx.user!.id, todo.slice(0, k).map((r) => ({ game: r.game, slot: r.slot, pick: r.pick, method: r.method })), fee))}>{k === todo.length ? `Đã mua cả ${k} vé` : `Đã mua ${k} vé đầu`}</button>
            <span className="meta">Trả {fmtMoney(k * unit)}{fee ? ` gồm phí ${fee}%` : ''}</span>
          </>}
          {done > 0 && <span className="status ok"><Icon name="check" />Đã mua {done}/{rows.length} vé</span>}
          {done > 0 && !closed && <button className="btn ghost sm" type="button" disabled={busy} onClick={() => act('split', () => undoMany(rows.flatMap((r) => (r.ticket ? [r.ticket.id] : []))))}>Hoàn tác</button>}
          {closed && todo.length > 0 && <span className="status off"><Icon name="clock" />Hết hạn: {todo.length} vé không mua</span>}
        </div>
      </div>
      {!closed && <div className="next__clock"><span className="next__l">Khóa bán lúc {fmtTime(s.closeAt)}, còn</span><Clock ms={s.closeAt - now} big /></div>}
    </section>
  );
}

/** "Góp vào hội …" on a bought ticket: one pool → one button, several → a select. Only before sale close (Postgres enforces it too). */
function PoolPick({ ctx, ticket, closed, busy, act }: { ctx: Ctx; ticket: Ticket; closed: boolean; busy: boolean; act: (id: string, f: () => Promise<void>) => void }) {
  if (!ctx.pools.length) return null;
  const pool = ctx.pools.find((x) => x.id === ticket.pool_id);
  if (pool) return <>{<span className="status ok"><Icon name="users" />Góp vào hội {pool.name}</span>}{!closed && <button className="btn ghost sm" type="button" disabled={busy} onClick={() => act(ticket.id, () => setPool(ticket.id, null))}>Bỏ góp</button>}</>;
  if (closed) return null;
  if (ctx.pools.length === 1) { const only = ctx.pools[0]; return <button className="btn ghost sm" type="button" disabled={busy} onClick={() => act(ticket.id, () => setPool(ticket.id, only.id))}>Góp vào hội {only.name}</button>; }
  return (
    <select className="input sm" aria-label="Góp vào hội" value="" disabled={busy} onChange={(e) => { const id = e.target.value; if (id) act(ticket.id, () => setPool(ticket.id, id)); }}>
      <option value="">Góp vào hội…</option>{ctx.pools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
  );
}

/** Public dashboard for guests: what the app is, the household's aggregates, feed, coverage, next draws. */
function Guest({ ctx, now, reload }: { ctx: Ctx; now: number; reload: () => void }) {
  const first = upcoming(ctx, now)[0];
  return (
    <>
      <div className="hero">
        <div className="hero__text">
          <h1>Mua vé Vietlott theo ngân sách, biết trước hoàn trả thật</h1>
          <p className="lede">Đặt một ngân sách mỗi tháng, ứng dụng chia thành từng vé với bộ số cố định và nhắc giờ mua. Hoàn trả kỳ vọng của vé chỉ từ 13% đến 57%: không có cơ sở để kỳ vọng có lãi.</p>
          <div className="done"><button className="btn" type="button" onClick={openAuth}>Bắt đầu lập kế hoạch</button></div>
        </div>
        {first && <div className="next hero__draw" data-game={first.g}>
          <div className="next__clock">
            <span className="game lg">{GAMES[first.g].name}</span>
            <span className="next__l">Kỳ {fmtId(first.g, first.id)} quay {fmtTime(first.slot.drawAt)}, còn</span>
            <Clock ms={first.slot.drawAt - now} big />
            {first.jt && <span className="next__s">{first.jt}</span>}
          </div>
        </div>}
      </div>
      <Upcoming ctx={ctx} now={now} from={1} />
      <h2>Cả nhà</h2>
      <div className="band"><div className="band__group"><Cells items={communityCells(ctx.community)} /></div><p className="meta band__foot">{budgetLine(ctx.community)}</p></div>
      <div className="duo"><Feed ctx={ctx} reload={reload} /><Coverage c={ctx.community} /></div>
    </>
  );
}

function Tally({ v, l, cls = '' }: { v: string; l: string; cls?: string }) {
  return <div className="tally__item"><span className={`tally__v num ${cls}`}>{v}</span><span className="tally__l">{l}</span></div>;
}
