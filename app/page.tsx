'use client';
import { useState } from 'react';
import { useCtx, useNow } from './hooks';
import { GAMES, pad, vnParts } from '@/lib/schedule';
import { expectedReturn, mainJackpot, monthPlan } from '@/lib/planner';
import type { Pick } from '@/lib/picks';
import { buy, countdown, fmtId, fmtMoney, fmtPct, fmtTime, fmtTy, fmtVN, jackpotText, jackpotsAt, ledger, planFor, syncState, todayRows, undo } from '@/lib/app';

function Balls({ pick }: { pick: Pick }) {
  if ('nums' in pick) return <div className="balls">{pick.nums.map((n) => <span key={n} className="ball">{pad(n)}</span>)}{pick.special != null && <span className="ball special">ĐB {pad(pick.special)}</span>}</div>;
  if ('num' in pick) return <div className="balls"><span className="ball wide">{pick.num}</span></div>;
  if ('a' in pick) return <div className="balls"><span className="ball wide">{pick.a}</span><span className="ball wide">{pick.b}</span></div>;
  return <div className="balls"><span className="ball wide">1 số: {pick.bet.num}</span></div>;
}

export default function Today() {
  const { ctx, err, reload } = useCtx(); const now = useNow();
  const [busy, setBusy] = useState(''); const [actErr, setActErr] = useState('');
  if (err) return <p className="error">Không tải được dữ liệu: {err}</p>;
  if (!ctx) return <p className="meta">Đang tính bộ số…</p>;

  const rows = todayRows(ctx, now); const L = ledger(ctx, now);
  const p = vnParts(now); const mp = monthPlan(p.y, p.m, planFor(ctx)(p.y, p.m), jackpotsAt(ctx));
  const monthKey = `${p.y}-${pad(p.m)}`; const bought = ctx.tickets.filter((t) => t.draw_date.startsWith(monthKey)).length;
  async function act(id: string, f: () => Promise<void>) {
    setBusy(id); setActErr('');
    try { await f(); await reload(); } catch (e) { setActErr((e as Error).message); }
    setBusy('');
  }

  return (
    <>
      <h1>Hôm nay</h1>
      <p className="meta">Mỗi kỳ có một bộ số cố định, không bốc lại. Không có cơ sở để kỳ vọng có lãi: hoàn trả kỳ vọng của vé từ 13% đến 57%.</p>
      <div className="glass" style={{ marginTop: 'var(--space-md)' }}>
        <ul className="ticketlist">
          {rows.length === 0 && <li className="row"><p className="meta">Không có kỳ nào trong kế hoạch. Bật trò chơi hoặc tăng ngân sách ở Thiết lập.</p></li>}
          {rows.map(({ game, slot, pick, method, ticket, jackpots }) => {
            const closed = now >= slot.closeAt; const cfg = GAMES[game] as { name: string; rtp: number; jackpot?: boolean };
            const jt = jackpotText(game, jackpots); const min = planFor(ctx)(p.y, p.m).plan[game]?.minJackpot; const nth = Number(slot.key.split('#')[1] ?? 1);
            const ret = jt ? `${jt} → hoàn trả kỳ vọng ${fmtPct(expectedReturn(game, jackpots))}, vẫn không có cơ sở để kỳ vọng có lãi.`
              : `Hoàn trả kỳ vọng ${fmtPct(cfg.rtp)}${cfg.jackpot ? ' chưa kể jackpot' : ''}.`;
            return (
              <li className="row" key={`${game}_${slot.key}`}>
                <div><h3>{cfg.name}{slot.split && <span className="tag wait" style={{ marginLeft: 8 }}>Kỳ chia giải, vé {nth}</span>}</h3><p className="meta">Kỳ {fmtId(game, slot.expectedId)}{slot.estimated ? ' (ước tính)' : ''}, quay {fmtVN(slot.drawAt)}</p></div>
                <div><Balls pick={pick} /><p className="meta">{method}. {ret}</p></div>
                <div><p className="meta">Khóa bán {fmtTime(slot.closeAt)}</p><p className={`count${closed ? ' is-closed' : ''}`}>{countdown(slot.closeAt - now)}</p></div>
                <div>
                  {ticket ? (
                    <div className="done">
                      <span className="tag ok">Đã mua {fmtTime(Date.parse(ticket.confirmed_at))}</span>
                      {!closed && <button className="btn ghost" type="button" disabled={!!busy} onClick={() => act(ticket.id, () => undo(ticket.id))}>Hoàn tác</button>}
                    </div>
                  ) : slot.released ? <span className="tag">Không mua: jackpot {fmtTy(mainJackpot(game, jackpots) ?? 0)} dưới ngưỡng {fmtTy(min ?? 0)} đã đặt, ngân sách dồn cho trò sau trong tháng</span>
                  : closed ? <span className="tag open">Hết hạn, không chơi kỳ này</span>
                    : <button className="btn" type="button" disabled={!!busy} onClick={() => act(game, () => buy(game, slot, pick, method))}>Đã mua vé này</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {actErr && <p className="error" role="alert">{actErr}</p>}

      <div className="tally">
        <Tally v={`${bought} / ${mp.total} vé`} l={`kế hoạch tháng ${p.m}: ${fmtMoney(mp.cost)}, kỳ vọng mất ≈ ${fmtMoney(mp.loss)} chưa kể jackpot`} />
        <Tally v={fmtMoney(L.cost)} l="đã chi cho vé xác nhận mua" />
        <Tally v={fmtMoney(L.actual)} l="thực nhận" />
        <Tally v={fmtMoney(L.net)} l="lãi/lỗ lũy kế" cls={L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : ''} />
        <Tally v={`${L.n.open} chờ quay, ${L.n.unverified + L.n.conflict} chưa xác minh, ${L.n.skipped} không chơi`} l="tình trạng" />
      </div>

      <h2>Đồng bộ kết quả</h2>
      <ul className="sync">
        {syncState(ctx, now).map(({ game, last, missing, conflicts }) => (
          <li key={game}>
            {GAMES[game].name}: {last ? `đủ đến kỳ ${fmtId(game, last.draw_id)}` : 'chưa có dữ liệu'}
            {missing > 0 && `, ${missing} kỳ đã quay chưa có kết quả`}{conflicts > 0 && `, ${conflicts} kỳ nguồn mâu thuẫn`}
          </li>
        ))}
      </ul>
      <p className="meta" style={{ marginTop: 'var(--space-xs)' }}>Lần đồng bộ gần nhất: {ctx.lastSync ? fmtVN(Date.parse(ctx.lastSync)) : 'chưa có'}.</p>
      {(!ctx.lastSync || now - Date.parse(ctx.lastSync) > 36 * 3600_000) && (
        <p className="error" role="alert">Crawler đã không chạy hơn 36 giờ: kết quả và quyết toán vé đang dừng. Xem GitHub Actions của repo vietlott.</p>
      )}
    </>
  );
}

function Tally({ v, l, cls = '' }: { v: string; l: string; cls?: string }) {
  return <div className="tally__item"><span className={`tally__v num ${cls}`}>{v}</span><span className="tally__l">{l}</span></div>;
}
