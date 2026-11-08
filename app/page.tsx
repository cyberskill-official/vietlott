'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useCtx, useNow } from './hooks';
import { Icon } from './icons';
import { GAMES, pad, vnDate, vnParts } from '@/lib/schedule';
import { expectedReturn, mainJackpot, monthPlan } from '@/lib/planner';
import type { Pick } from '@/lib/picks';
import { Cells, Coverage, Feed, Upcoming, budgetLine, communityCells } from './community';
import { openAuth } from './hooks';
import { myPoolTotals, poolDraws } from '@/lib/pool';
import { buy, setPool, countdown, fmtId, fmtMoney, fmtPct, fmtTime, fmtTy, fmtVN, jackpotText, jackpotsAt, ledger, planFor, syncState, todayRows, undo, type Ctx, type Ticket } from '@/lib/app';

const dateVN = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, one ball for the Bingo18 bet. */
export function Balls({ pick }: { pick: Pick }) {
  if ('nums' in pick) return <div className="balls">{pick.nums.map((n) => <span key={n} className="ball">{pad(n)}</span>)}{pick.special != null && <span className="ball special"><small>ĐB</small>{pad(pick.special)}</span>}</div>;
  if ('num' in pick) return <div className="balls"><span className="stub">{pick.num}</span></div>;
  if ('a' in pick) return <div className="balls"><span className="stub">{pick.a}</span><span className="stub">{pick.b}</span></div>;
  return <div className="balls"><span className="ball">{pick.bet.num}</span><span className="cap">cược “1 số”</span></div>;
}

export default function Today() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [busy, setBusy] = useState(''); const [actErr, setActErr] = useState('');
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (!ctx) return <p className="meta">Đang tính bộ số…</p>;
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

  return (
    <>
      <div className="page-head"><h1>Hôm nay</h1><span className="date">{dateVN.format(now)}</span></div>
      <p className="meta lede">Mỗi kỳ có một bộ số cố định, không bốc lại. Không có cơ sở để kỳ vọng có lãi: hoàn trả kỳ vọng của vé từ 13% đến 57%.</p>
      {stale && <p className="notice is-error" role="alert"><Icon name="alert" /><span>Crawler đã không chạy hơn 36 giờ: kết quả và quyết toán vé đang dừng. Xem GitHub Actions của repo vietlott.</span></p>}

      {next ? (
        <div className="next" data-game={next.game}>
          <span className="next__count">{countdown(next.slot.closeAt - now)}</span>
          <span className="next__t">Tiếp theo: {GAMES[next.game].name}, khóa bán {fmtTime(next.slot.closeAt)}</span>
          <span className="next__s">{todayOpen ? `Hôm nay còn ${todayOpen} vé cần mua` : 'Hôm nay không còn vé cần mua'}{laterOpen ? `, ${laterOpen} vé các ngày tới` : ''}{doneNow ? `, ${doneNow} đã mua` : ''}. Mua trong ứng dụng Vietlott rồi bấm “Đã mua vé này”.</span>
        </div>
      ) : rows.length > 0 && (
        <div className="next">
          <span className="next__count"><Icon name="check" /></span>
          <span className="next__t">{doneNow ? `Đã mua ${doneNow} vé, không còn kỳ nào đang mở` : 'Không còn kỳ nào đang mở'}</span>
          <span className="next__s">Kỳ kế tiếp hiện ra sau giờ quay của kỳ này.</span>
        </div>
      )}

      <div className="band" aria-label="Tổng quan">
        <div className="band__group"><h2>Của tôi</h2><Cells items={[
          { v: `${bought}/${mp.total} vé`, l: `đã mua tháng ${p.m}` }, { v: fmtMoney(L.cost), l: 'đã chi' },
          { v: fmtMoney(L.net), l: 'lãi/lỗ lũy kế', cls: L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : '' }]} /></div>
        <div className="band__group"><h2>Cả nhà</h2><Cells items={communityCells(ctx.community)} /></div>
        <p className="meta band__foot">{budgetLine(ctx.community)}</p>
      </div>

      <ul className="tickets">
        {rows.length === 0 && (
          <li className="ticket is-off"><div className="ticket__main"><h3>Không có kỳ nào trong kế hoạch</h3><p className="meta">Bật trò chơi hoặc tăng ngân sách ở <Link href="/thiet-lap">Thiết lập</Link>.</p></div></li>
        )}
        {rows.map(({ game, slot, pick, method, rtp, ticket, jackpots }) => {
          const closed = now >= slot.closeAt; const cfg = GAMES[game] as { name: string; rtp: number; jackpot?: boolean };
          const jt = jackpotText(game, jackpots); const min = planFor(ctx)(p.y, p.m).plan[game]?.minJackpot; const nth = Number(slot.key.split('#')[1] ?? 1);
          const ret = jt ? `${jt} → hoàn trả kỳ vọng ${fmtPct(expectedReturn(game, jackpots))}, vẫn không có cơ sở để kỳ vọng có lãi.`
            : `Hoàn trả kỳ vọng ${fmtPct(rtp)}${rtp !== cfg.rtp ? ' với tín hiệu' : ''}${cfg.jackpot ? ' chưa kể jackpot' : ''}.`;
          const isNext = next?.game === game && next.slot.key === slot.key; const soon = !closed && slot.closeAt - now < 15 * 60_000;
          const cls = `ticket${ticket ? ' is-done' : isNext ? ' is-next' : slot.released ? ' is-off' : closed ? ' is-closed' : ''}`;
          return (
            <li className={cls} key={`${game}_${slot.key}`} data-game={game}>
              <div className="ticket__main">
                <div className="ticket__head">
                  <span className="game lg">{cfg.name}</span>
                  {slot.split && <span className="tag wait">Kỳ chia giải, vé {nth}</span>}
                  <span className="ticket__meta">Kỳ {fmtId(game, slot.expectedId)}{slot.estimated ? ' (ước tính)' : ''}, quay {fmtVN(slot.drawAt)}</span>
                </div>
                <Balls pick={pick} />
                <p className="meta">{method}. {ret}</p>
              </div>
              <div className="ticket__side">
                <span className="ticket__meta">Khóa bán {fmtTime(slot.closeAt)}</span>
                <span className={`count${closed ? ' is-closed' : soon ? ' is-soon' : ''}`}>{countdown(slot.closeAt - now)}</span>
                <div className="act">
                  {ticket ? (
                    <div className="done">
                      <span className="status ok"><Icon name="check" />Đã mua {fmtTime(Date.parse(ticket.confirmed_at))}</span>
                      {!closed && <button className="btn ghost sm" type="button" disabled={!!busy} onClick={() => act(ticket.id, () => undo(ticket.id))}>Hoàn tác</button>}
                      <PoolPick ctx={ctx} ticket={ticket} closed={closed} busy={!!busy} act={act} />
                    </div>
                  ) : slot.released ? <p className="meta">Không mua: jackpot {fmtTy(mainJackpot(game, jackpots) ?? 0)} dưới ngưỡng {fmtTy(min ?? 0)} đã đặt, ngân sách dồn cho trò sau trong tháng.</p>
                  : closed ? <span className="status off"><Icon name="clock" />Hết hạn, không chơi kỳ này</span>
                    : <button className={isNext ? 'btn' : 'btn ghost'} type="button" disabled={!!busy} onClick={() => act(game, () => buy(ctx.user!.id, game, slot, pick, method))}>Đã mua vé này</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {actErr && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{actErr}</span></p>}

      <div className="duo"><Feed ctx={ctx} reload={reload} /><Coverage c={ctx.community} /></div>

      <div className="tally">
        <Tally v={`${bought} / ${mp.total} vé`} l={`kế hoạch tháng ${p.m}: ${fmtMoney(mp.cost)}, kỳ vọng mất ≈ ${fmtMoney(mp.loss)} chưa kể jackpot`} />
        <Tally v={fmtMoney(L.cost)} l="đã chi cho vé xác nhận mua" />
        <Tally v={fmtMoney(L.actual)} l="thực nhận" />
        <Tally v={fmtMoney(L.net)} l="lãi/lỗ lũy kế" cls={L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''} />
        {ctx.pools.length > 0 && <Tally v={fmtMoney(pt.share)} l={`nhận từ hội (vé góp của tôi trúng ${fmtMoney(pt.won)})`} />}
        <Tally v={`${L.n.open} chờ quay, ${L.n.unverified + L.n.conflict} chưa xác minh, ${L.n.skipped} không chơi`} l="tình trạng" cls="is-text" />
      </div>

      <h2>Đồng bộ kết quả</h2>
      <ul className="sync">
        {syncState(ctx, now).map(({ game, last, missing, conflicts }) => (
          <li key={game} data-game={game}>
            <span className="game">{GAMES[game].name}</span>
            <span>{last ? `đủ đến kỳ ${fmtId(game, last.draw_id)}` : 'chưa có dữ liệu'}{missing > 0 && `, ${missing} kỳ đã quay chưa có kết quả`}{conflicts > 0 && `, ${conflicts} kỳ nguồn mâu thuẫn`}</span>
          </li>
        ))}
      </ul>
      <p className="meta" style={{ marginTop: 'var(--space-sm)' }}>Lần đồng bộ gần nhất: {ctx.lastSync ? fmtVN(Date.parse(ctx.lastSync)) : 'chưa có'}.</p>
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
  return (
    <>
      <div className="hero">
        <h1>Mua vé Vietlott theo ngân sách, biết trước hoàn trả thật</h1>
        <p className="lede">Đặt một ngân sách mỗi tháng, ứng dụng chia thành từng vé với bộ số cố định và nhắc giờ mua. Hoàn trả kỳ vọng của vé chỉ từ 13% đến 57%: không có cơ sở để kỳ vọng có lãi.</p>
        <div className="done"><button className="btn" type="button" onClick={openAuth}>Bắt đầu lập kế hoạch</button></div>
      </div>
      <div className="band" aria-label="Cả nhà">
        <div className="band__group"><h2>Cả nhà</h2><Cells items={communityCells(ctx.community)} /></div>
        <p className="meta band__foot">{budgetLine(ctx.community)}</p>
      </div>
      <div className="duo"><Feed ctx={ctx} reload={reload} /><Coverage c={ctx.community} /></div>
      <Upcoming ctx={ctx} now={now} />
    </>
  );
}

function Tally({ v, l, cls = '' }: { v: string; l: string; cls?: string }) {
  return <div className="tally__item"><span className={`tally__v num ${cls}`}>{v}</span><span className="tally__l">{l}</span></div>;
}
