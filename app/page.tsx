'use client';
import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useCtx, useNow } from './hooks';
import { Icon } from './icons';
import { Clock } from './clock';
import { GAMES, addDays, pad, vnDate, vnParts } from '@/lib/schedule';
import { expectedReturn, mainJackpot, monthPlan } from '@/lib/planner';
import type { GameCode, Pick } from '@/lib/picks';
import { Cells, Coverage, Feed, Upcoming, budgetLine, communityCells, upcoming } from './community';
import { openAuth } from './hooks';
import { myPoolTotals, poolDraws } from '@/lib/pool';
import { buy, setPool, fmtId, fmtMoney, fmtPct, fmtTime, fmtTy, fmtVN, jackpotText, jackpotsAt, ledger, planFor, syncState, todayRows, undo, type Ctx, type Ticket } from '@/lib/app';

const dayVN = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
/** "Hôm nay", "Ngày mai", else the weekday and date. */
const dayLabel = (day: string, now: number) => day === vnDate(now) ? 'Hôm nay' : day === addDays(vnDate(now), 1) ? 'Ngày mai' : dayVN.format(Date.parse(day));
const dateVN = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, one ball for the Bingo18 bet. */
export function Balls({ pick }: { pick: Pick }) {
  if ('nums' in pick) return <div className="balls">{pick.nums.map((n, i) => <span key={n} className="ball" style={{ '--i': i } as React.CSSProperties}>{pad(n)}</span>)}{pick.special != null && <span className="ball special" style={{ '--i': pick.nums.length } as React.CSSProperties}><small>ĐB</small>{pad(pick.special)}</span>}</div>;
  if ('num' in pick) return <div className="balls"><span className="stub">{pick.num}</span></div>;
  if ('a' in pick) return <div className="balls"><span className="stub">{pick.a}</span><span className="stub">{pick.b}</span></div>;
  return <div className="balls"><span className="ball">{pick.bet.num}</span><span className="cap">cược “1 số”</span></div>;
}

/** "Đã mua vé này". Max 3D family and Bingo18 sell in multiples of 10.000 đ, so it asks the price; the fee in Thiết lập is stored with the ticket.
 *  Bingo18 on MoMo sells only the current draw, so the card names the draw to buy (id = draw the ticket settles against). */
function BuyBtn({ ctx, game, id, onBuy, disabled, ghost }: { ctx: Ctx; game: GameCode; id?: number | null; onBuy: (stake: number, feePct: number) => void; disabled: boolean; ghost?: boolean }) {
  const [k, setK] = useState(1); const fee = ctx.settings.feePct ?? 0;
  const multi = game === 'max3d' || game === 'max3dplus' || game === 'max3dpro' || game === 'bingo18';
  const stake = GAMES[game].stake * k, paid = Math.round(stake * (1 + fee / 100));
  return (<span className="buy">
    {multi && <label className="buy__k"><span className="meta">Mệnh giá</span>
      <select className="input num" value={k} onChange={(e) => setK(Number(e.target.value))} aria-label="Mệnh giá vé">
        {[1, 2, 3, 5, 10, 15, 20].map((x) => <option key={x} value={x}>{fmtMoney(x * 10000)}</option>)}
      </select></label>}
    <button className={ghost ? 'btn ghost' : 'btn'} type="button" disabled={disabled} onClick={() => onBuy(stake, fee)}>Đã mua vé này</button>
    {(multi || fee > 0) && <span className="meta">{fee > 0 ? `Trả ${fmtMoney(paid)} gồm phí ${fee}%` : `Trả ${fmtMoney(paid)}`}</span>}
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
  const open = rows.filter((r) => !r.ticket && !r.slot.released && now < r.slot.closeAt); const next = open[0];
  const doneNow = rows.filter((r) => r.ticket).length;
  const todayOpen = open.filter((r) => vnDate(r.slot.closeAt) === vnDate(now)).length; const laterOpen = open.length - todayOpen;
  const pt = myPoolTotals(ctx.pools.flatMap((x) => poolDraws(x.tickets)));
  const stale = !ctx.lastSync || now - Date.parse(ctx.lastSync) > 36 * 3600_000;
  async function act(id: string, f: () => Promise<void>) {
    setBusy(id); setActErr('');
    try { await f(); await reload(); } catch (e) { setActErr((e as Error).message); }
    setBusy('');
  }

  const retOf = (game: GameCode, rtp: number, jackpots: ReturnType<ReturnType<typeof jackpotsAt>>) => {
    const cfg = GAMES[game] as { rtp: number; jackpot?: boolean }; const jt = jackpotText(game, jackpots);
    return jt ? `${jt} → hoàn trả kỳ vọng ${fmtPct(expectedReturn(game, jackpots))}, vẫn không có cơ sở để kỳ vọng có lãi.`
      : `Hoàn trả kỳ vọng ${fmtPct(rtp)}${rtp !== cfg.rtp ? ' với tín hiệu' : ''}${cfg.jackpot ? ' chưa kể jackpot' : ''}.`;
  };
  const isNextRow = (game: string, key: string) => next?.game === game && next.slot.key === key;
  const rest = rows.filter((r) => !isNextRow(r.game, r.slot.key));
  const tomorrow = addDays(vnDate(now), 1);
  const soon = rest.filter((r) => vnDate(r.slot.drawAt) <= tomorrow), later = rest.filter((r) => vnDate(r.slot.drawAt) > tomorrow);
  const card = ({ game, slot, pick, method, rtp, ticket, jackpots }: typeof rest[number], i: number, list: typeof rest) => {
    const day = vnDate(slot.drawAt); const newDay = i === 0 || vnDate(list[i - 1].slot.drawAt) !== day;
    const closed = now >= slot.closeAt; const cfg = GAMES[game];
    const min = planFor(ctx)(p.y, p.m).plan[game]?.minJackpot; const nth = Number(slot.key.split('#')[1] ?? 1);
    const cls = `ticket${ticket ? ' is-done' : slot.released ? ' is-off' : closed ? ' is-closed' : ''}`;
    return (<Fragment key={`${game}_${slot.key}`}>
      {newDay && <li className="tickets__day"><h3>{dayLabel(day, now)}</h3></li>}
      <li className={cls} data-game={game}>
        <div className="ticket__main">
          <div className="ticket__head">
            <span className="game">{cfg.name}</span>
            {slot.split && <span className="tag wait">Kỳ chia giải, vé {nth}</span>}
            <span className="ticket__meta">Kỳ {fmtId(game, slot.expectedId)}{slot.estimated ? ' (ước tính)' : ''}, quay {fmtTime(slot.drawAt)}</span>
          </div>
          <Balls pick={pick} />
          <details className="more"><summary>Vì sao bộ số này</summary><p className="meta">{method}. {retOf(game, rtp, jackpots)}</p></details>
        </div>
        <div className="ticket__side">
          {!ticket && !slot.released && <>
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
            ) : slot.released ? <p className="meta">Không mua: jackpot {fmtTy(mainJackpot(game, jackpots) ?? 0)} dưới ngưỡng {fmtTy(min ?? 0)} đã đặt, ngân sách dồn cho trò sau trong tháng.</p>
            : closed ? <span className="status off"><Icon name="clock" />Hết hạn, không chơi kỳ này</span>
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
      {stale && <p className="notice is-error" role="alert"><Icon name="alert" /><span>Crawler đã không chạy hơn 36 giờ: kết quả và quyết toán vé đang dừng. Xem GitHub Actions của repo vietlott.</span></p>}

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
          <details className="more next__why"><summary>Vì sao bộ số này</summary><p className="meta">{next.method}. {retOf(next.game, next.rtp, next.jackpots)}</p></details>
        </section>
      ) : rows.length > 0 && (
        <section className="next is-clear">
          <span className="next__ok"><Icon name="check" /></span>
          <div><span className="next__t">{doneNow ? `Đã mua ${doneNow} vé, không còn kỳ nào đang mở` : 'Không còn kỳ nào đang mở'}</span>
            <p className="next__s">Kỳ kế tiếp hiện ra sau giờ quay của kỳ này.</p></div>
        </section>
      )}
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
          <Tally v={`${L.n.open} chờ quay, ${L.n.unverified + L.n.conflict} chưa xác minh, ${L.n.skipped} không chơi`} l="tình trạng" cls="is-text" />
        </div>
      </details>

      <details className="more fold-sec">
        <summary><h2>Đồng bộ kết quả</h2><span className="meta">{ctx.lastSync ? `lần cuối ${fmtVN(Date.parse(ctx.lastSync))}` : 'chưa có'}</span></summary>
        <ul className="sync">
          {syncState(ctx, now).map(({ game, last, missing, conflicts }) => (
            <li key={game} data-game={game}>
              <span className="game">{GAMES[game].name}</span>
              <span>{last ? `đủ đến kỳ ${fmtId(game, last.draw_id)}` : 'chưa có dữ liệu'}{missing > 0 && `, ${missing} kỳ đã quay chưa có kết quả`}{conflicts > 0 && `, ${conflicts} kỳ nguồn mâu thuẫn`}</span>
            </li>
          ))}
        </ul>
      </details>

      <p className="meta fine">Mỗi kỳ có một bộ số cố định, không bốc lại. Hoàn trả kỳ vọng của vé từ 13% đến 57%: không có cơ sở để kỳ vọng có lãi.</p>
    </>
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
