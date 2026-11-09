'use client';
// "Cả nhà": community aggregates, the feed with 🎉, the coverage map, upcoming draws. Data only from vietlott_community / vietlott_feed.
import { useState } from 'react';
import { GAMES, addDays, expectedIdForSlot, slotsBetween, vnDate } from '@/lib/schedule';
import type { GameCode } from '@/lib/picks';
import { cheer, fmtId, fmtMoney, fmtPct, fmtTy, fmtVN, jackpotText, jackpotsAt, resText, type Community, type Covered, type Ctx, type DataGame } from '@/lib/app';
import { openAuth } from './hooks';
import { Icon } from './icons';
import { Clock } from './clock';

const RTP = 'kỳ vọng 13% đến 57%';
export const linesOf = (c: Community) => Object.values(c.lines_today).reduce((a, x) => a + (x?.lines ?? 0), 0);

/** The three Cả nhà cells. Below 3 players the return ratio would reveal one person's money, so the text says so instead. */
export function communityCells(c: Community) {
  const ret = c.players < 3 ? { v: c.players ? `Mới có ${c.players} người chơi` : 'Chưa có ai chơi', l: `tỷ lệ nhận lại hiện khi có từ 3 người; ${RTP}` }
    : !c.spent_settled ? { v: 'Chưa có vé quyết toán', l: `nhận lại so với số đã chi; ${RTP}` }
    : { v: `Nhận lại ${fmtPct((c.returned_total ?? 0) / c.spent_settled)}`, l: `số đã chi cho vé đã quyết toán (${RTP})` };
  return [
    { v: `${c.active_today} người`, l: `mua hôm nay, ${c.tickets_today} vé` },
    { v: `${linesOf(c)} dòng số`, l: 'cả nhà phủ cho các kỳ còn mở hôm nay' },
    ret,
  ];
}
export const budgetLine = (c: Community) => `${c.members} tài khoản` + (c.on_budget ? `; giữ ngân sách tháng này: ${c.on_budget.n}/${c.on_budget.of} người` : '') + '.';

export function Cells({ items }: { items: { v: string; l: string; cls?: string }[] }) {
  return <>{items.map((x, i) => <div className="band__item" key={i}><span className={`band__v num ${x.cls ?? ''}`}>{x.v}</span><span className="band__l">{x.l}</span></div>)}</>;
}

/** Shared wins (opt-in) and recent jackpot-game results. One 🎉 per signed-in person; guests get the sign-in modal. */
export function Feed({ ctx, reload }: { ctx: Ctx; reload: () => void }) {
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  async function toggle(key: string, on: boolean) {
    if (!ctx.user) return openAuth();
    setBusy(key); setErr('');
    try { await cheer(key, on); await reload(); } catch (e) { setErr((e as Error).message); }
    setBusy('');
  }
  return (
    <section className="section" aria-labelledby="feed-h">
      <h2 id="feed-h">Bảng tin</h2>
      <p className="meta">Giải trúng của người bật “Chia sẻ khi trúng”, và kết quả các kỳ gần đây.</p>
      {ctx.feed.length === 0 ? <p className="meta">Chưa có tin nào.</p> : (
        <ul className="feed">
          {ctx.feed.map((f) => (
            <li key={f.key} data-game={f.game}>
              <div className="feed__body">
                <span className="game">{GAMES[f.game].name}</span>
                {f.kind === 'win' ? <span><strong>{f.nickname}</strong> trúng {f.prize_label ?? 'giải'} kỳ {fmtId(f.game, f.draw_id)}: <span className="num">{fmtMoney(f.amount)}</span></span>
                  : <span>Kỳ {fmtId(f.game, f.draw_id)} quay {fmtVN(Date.parse(f.at)).slice(0, 5)}: <span className="num">{resText(f.game as DataGame, f.numbers ?? [])}</span>{f.amount ? <>, jackpot <span className="num">{fmtTy(f.amount)}</span></> : ''}</span>}
              </div>
              <button className="btn ghost sm cheer" type="button" aria-pressed={f.mine} disabled={busy === f.key} aria-label={`Chúc mừng, ${f.cheers} lượt`} onClick={() => toggle(f.key, !f.mine)}>
                <span aria-hidden="true">🎉</span><span className="num">{f.cheers}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="notice is-error" role="alert"><Icon name="alert" /><span>{err}</span></p>}
    </section>
  );
}

const D3 = Array.from({ length: 10 }, (_, k) => `${k}00–${k}99`);
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Which numbers the household covers for draws still open today: lotto numbers as cells, Max 3D by hundreds, Bingo18 by bet. */
export function Coverage({ c }: { c: Community }) {
  const games = (Object.keys(c.lines_today) as GameCode[]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return (
    <section className="section" aria-labelledby="cov-h">
      <h2 id="cov-h">Bản đồ phủ số</h2>
      {games.length === 0 ? <p className="meta">Hôm nay chưa ai mua vé cho kỳ còn mở, bản đồ còn trống.</p> : games.map((g) => {
        const x = c.lines_today[g]!; const name = GAMES[g].name;
        return <div className="cover" data-game={g} key={g}>{grid(g, name, x.covered, x.lines)}</div>;
      })}
    </section>
  );
}
const ORDER: GameCode[] = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dplus', 'max3dpro', 'bingo18'];

function grid(g: GameCode, name: string, cov: Covered, lines: number) {
  if (g === 'power655' || g === 'mega645') {
    const n = g === 'power655' ? 55 : 45; const set = new Set(cov as number[]);
    return <><h3>Tối nay cả nhà phủ {set.size}/{n} số {name}</h3><Cells2 cols={g === 'power655' ? 11 : 9} cells={range(n).map((k) => ({ t: String(k).padStart(2, '0'), on: set.has(k) }))} /><p className="meta">{lines} dòng số khác nhau.</p></>;
  }
  if (g === 'lotto535') {
    const { nums, special } = cov as { nums: number[]; special: number[] }; const a = new Set(nums), b = new Set(special);
    return <><h3>Tối nay cả nhà phủ {a.size}/35 số và {b.size}/12 số ĐB {name}</h3><Cells2 cols={7} cells={range(35).map((k) => ({ t: String(k).padStart(2, '0'), on: a.has(k) }))} />
      <Cells2 cols={6} label="Số đặc biệt" cells={range(12).map((k) => ({ t: String(k).padStart(2, '0'), on: b.has(k) }))} /><p className="meta">{lines} dòng số khác nhau.</p></>;
  }
  const counts = cov as number[];
  if (g === 'bingo18') return <><h3>Tối nay cả nhà cược {counts.filter(Boolean).length}/6 số {name}</h3><Cells2 cols={6} cells={counts.map((k, i) => ({ t: String(i + 1), sub: `${k} vé`, on: k > 0 }))} /></>;
  return <><h3>Tối nay cả nhà phủ {counts.filter(Boolean).length}/10 nhóm trăm {name}</h3><Cells2 cols={5} cells={counts.map((k, i) => ({ t: D3[i], sub: `${k} số`, on: k > 0 }))} /></>;
}

function Cells2({ cols, cells, label }: { cols: number; cells: { t: string; sub?: string; on: boolean }[]; label?: string }) {
  return (
    <ul className="cover__grid" style={{ '--cols': cols } as React.CSSProperties} aria-label={label}>
      {cells.map((x) => <li key={x.t} className={x.on ? 'on' : ''}><span className="num">{x.t}</span>{x.sub && <small className="num">{x.sub}</small>}<span className="visually-hidden">{x.on ? 'đã phủ' : 'chưa phủ'}</span></li>)}
    </ul>
  );
}

/** Next draw of each game with the current jackpot (guest dashboard; signed-in users see it on their ticket cards). */
/** Next draw of each jackpot game, soonest first. */
export function upcoming(ctx: Ctx, now: number) {
  const jk = jackpotsAt(ctx)(now); const today = vnDate(now);
  return (['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro'] as const).map((g) => {
    const slot = slotsBetween(g, today, addDays(today, 7)).find((s) => s.drawAt > now)!;
    const l = ctx.last[g]; const id = expectedIdForSlot(g, slot.date, slot.ti, l ? { id: l.draw_id, date: l.draw_date } : null);
    return { g, slot, id, jt: jackpotText(g, jk) };
  }).sort((a, b) => a.slot.drawAt - b.slot.drawAt);
}

export function Upcoming({ ctx, now, from = 0 }: { ctx: Ctx; now: number; from?: number }) {
  const rows = upcoming(ctx, now).slice(from);
  return (
    <section aria-labelledby="up-h">
      <h2 id="up-h">Kỳ sắp quay</h2>
      <ul className="sync up">
        {rows.map(({ g, slot, id, jt }) => (
          <li key={g} data-game={g}><span className="game">{GAMES[g].name}</span><span>Kỳ {fmtId(g, id)} quay {fmtVN(slot.drawAt)}{jt ? `, ${jt.charAt(0).toLowerCase()}${jt.slice(1)}` : ''}</span><Clock ms={slot.drawAt - now} /></li>
        ))}
        <li data-game="bingo18"><span className="game">{GAMES.bingo18.name}</span><span>quay mỗi 6 phút từ 06:06 đến 21:54</span></li>
      </ul>
    </section>
  );
}
