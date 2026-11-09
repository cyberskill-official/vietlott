'use client';
import { useEffect, useState } from 'react';
import { GAMES, vnDate, vnParts } from '@/lib/schedule';
import { eligibleSlots, expectedReturn, mainJackpot, monthPlan, returnFloor, strategyOf, suggestPlan, type GamePlan, type MonthPlan, type Strategy } from '@/lib/planner';
import type { GameCode } from '@/lib/picks';
import { MANUAL_SOURCES, download, fmtMoney, fmtPct, fmtTy, icsText, jackpotText, jackpotsAt, saveHistory, supabase, type Settings } from '@/lib/app';
import { useCtx } from '../hooks';
import { NeedsLogin } from '../shell';
import { Icon } from '../icons';

const PLAN_ORDER: GameCode[] = ['bingo18', 'max3d', 'max3dplus', 'max3dpro', 'lotto535', 'power655', 'mega645'];
const NOTE: Partial<Record<GameCode, string>> = { bingo18: 'cược “1 số”, cửa hoàn trả cao nhất của Bingo18', max3dplus: 'cùng kỳ quay với Max 3D' };
const BUDGETS = [300_000, 500_000, 1_000_000, 2_000_000];
const TIMES: [string, string][] = [['12:00', 'Trưa'], ['17:30', 'Chiều'], ['20:00', 'Tối']];
const STRATEGIES: { st: Strategy; name: string; text: string }[] = [
  { st: 'return', name: 'Hoàn trả cao nhất', text: 'Jackpot chỉ khi đủ lớn' },
  { st: 'steady', name: 'Ổn định', text: 'Trúng nhỏ đều, không Power, Mega' },
  { st: 'jackpot', name: 'Săn jackpot', text: 'Mọi kỳ jackpot, gần như chắc lỗ' },
];
type Msg = { where: 'plan' | 'notify'; text: string; bad: boolean } | null;

export default function SettingsPage() {
  const { ctx, err, reload } = useCtx();
  const [d, setD] = useState<Settings | null>(null); const [st, setSt] = useState<Strategy | null>(null); const [base, setBase] = useState<Strategy>('return');
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => {
    if (!ctx) return; const s = structuredClone(ctx.settings); const found = strategyOf(s.plan, s.budget);
    setD(s); setSt(found); setBase(found ?? 'return');
  }, [ctx]);
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (ctx && !ctx.user) return <NeedsLogin title="Thiết lập" text="Chọn ngân sách, giờ mua và kiểu chơi; ứng dụng gợi ý kế hoạch từng tháng. Đăng nhập để lập kế hoạch." />;
  if (!ctx || !d) return <p className="loading" role="status">Đang tải thiết lập…</p>;

  const now = Date.now(), p = vnParts(now), jk = jackpotsAt(ctx), cur = jk(now);
  const planOf = (plan: Settings['plan']) => monthPlan(p.y, p.m, { budget: d.budget, buyTime: d.buyTime, plan }, jk);
  /** Tickets from today to the month's end and their average money back per 10.000 đ: what choosing a strategy now changes. */
  const ahead = (m: MonthPlan) => {
    let n = 0, r = 0;
    for (const [g, G] of Object.entries(m.games)) for (const sl of G!.slots) if (!sl.released && sl.closeAt > now) { n++; r += expectedReturn(g as GameCode, jk(sl.closeAt), sl.split); }
    return { n, per10k: n ? Math.round((r / n) * 1000) * 10 : 0 };
  };
  const mp = planOf(d.plan);
  // This month from the day the ledger starts (as Lịch chơi counts): draws before it were never the player's.
  const first = ctx.tickets.map((t) => t.draw_date).sort()[0]; const start = d.startDate ?? first ?? vnDate(now);
  const sched = Object.entries(mp.games).flatMap(([g, G]) => G!.slots.filter((x) => !x.released && x.date >= start).map((x) => ({ g: g as GameCode, x })));
  const schedCost = sched.length * 10000, schedBack = sched.length ? sched.reduce((a, { g, x }) => a + expectedReturn(g, jk(x.closeAt), x.split), 0) / sched.length : 0;
  // Budget left after the scheduled tickets: one split day's tickets kept back (if Lotto is on), the rest unused.
  const reserve = d.plan.lotto535?.on ? Math.min(Math.max(0, d.budget - schedCost), (d.plan.lotto535.splitTickets ?? 10) * 10000) : 0;
  const spare = Math.max(0, d.budget - schedCost - reserve);
  const set = (patch: Partial<Settings>) => setD({ ...d, ...patch });
  const setBudget = (budget: number) => setD({ ...d, budget, plan: st ? suggestPlan(st, budget) : d.plan });
  const choose = (s: Strategy) => { setSt(s); setBase(s); setD({ ...d, plan: suggestPlan(s, d.budget) }); };
  const setPlan = (g: GameCode, patch: Partial<GamePlan>) => { setSt(null); set({ plan: { ...d.plan, [g]: { on: false, target: null, ...d.plan[g], ...patch } } }); };
  const saved = ctx.settings;
  const dirty = d.budget !== saved.budget || d.buyTime !== saved.buyTime || JSON.stringify(d.plan) !== JSON.stringify(saved.plan);
  const reach = PLAN_ORDER.map((g) => [g, eligibleSlots(g, p.y, p.m, d.buyTime).length] as const).filter(([, n]) => n > 0);
  const say = (where: 'plan' | 'notify', text: string, bad = false) => setMsg({ where, text, bad });
  const note = (where: 'plan' | 'notify') => msg?.where === where && <p className={`notice ${msg.bad ? 'is-error' : 'is-ok'}`} role="status"><Icon name={msg.bad ? 'alert' : 'check'} /><span>{msg.text}</span></p>;

  async function apply() {
    const { error } = await saveSettings({ budget: d!.budget, buyTime: d!.buyTime, plan: d!.plan });
    if (error) return say('plan', error.message, true);
    try { await saveHistory(d!, vnDate(Date.now())); } catch (e) { return say('plan', (e as Error).message, true); }
    say('plan', `Đã áp dụng. Lịch chơi từ hôm nay theo kế hoạch mới; những ngày đã qua giữ nguyên.`); reload();
  }
  async function saveNotify() {
    const { error } = await saveSettings({ startDate: d!.startDate, email: d!.email, reminderMin: d!.reminderMin });
    if (error) say('notify', error.message, true); else { say('notify', 'Đã lưu.'); reload(); }
  }
  async function exportJson() {
    const { data: manual } = await supabase.from('vietlott_draw_sources').select('*').in('source', [...MANUAL_SOURCES]);
    download(`vietlott-fortune-sao-luu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), tickets: ctx!.tickets, manual, settings: d }, null, 1), 'application/json');
  }
  async function importJson(file: File) {
    try { say('notify', await importBackup(JSON.parse(await file.text()))); reload(); } catch (e) { say('notify', 'Không nhập được: ' + (e as Error).message, true); }
  }

  return (
    <>
      <h1>Thiết lập</h1>
      <section className="section wizard" aria-labelledby="plan-h">
        <h2 id="plan-h">Kế hoạch chơi</h2>
        <p className="meta lede">Trả lời ba câu, xem kế hoạch gợi ý, chỉnh nếu muốn rồi bấm Áp dụng. Kế hoạch dùng cho tháng này và mọi tháng sau cho tới khi bạn đổi; mỗi tháng ứng dụng tự xếp lại lịch theo các kỳ quay của tháng đó (xem ở Lịch chơi).</p>
        <ol className="steps">
          <li className="step">
            <h3><span className="step__n">1</span>Mỗi tháng chi tối đa bao nhiêu?</h3>
            <div className="chips plain" role="group" aria-label="Ngân sách mỗi tháng">
              {BUDGETS.map((b) => <button key={b} type="button" aria-pressed={d.budget === b} onClick={() => setBudget(b)}>{fmtMoney(b)}</button>)}
              <label className="buy__k"><span className="meta">Khác</span><input className="input num" type="number" min={0} step={10000} value={d.budget} onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))} aria-label="Ngân sách khác (đ)" /></label>
            </div>
            <p className="meta">Mức trần, không phải chỉ tiêu.</p>
          </li>
          <li className="step">
            <h3><span className="step__n">2</span>Bạn thường mua vé lúc nào trong ngày?</h3>
            <div className="chips plain" role="group" aria-label="Giờ mua">
              {TIMES.map(([t, l]) => <button key={t} type="button" aria-pressed={d.buyTime === t} onClick={() => set({ buyTime: t })}>{l} ({t})</button>)}
              <label className="buy__k"><span className="meta">Giờ khác</span><input className="input num" type="time" value={d.buyTime} onChange={(e) => e.target.value && set({ buyTime: e.target.value })} aria-label="Giờ mua khác" /></label>
            </div>
            <div className="reach" aria-label={`Mua được trong tháng ${p.m}`}>{reach.map(([g, n]) => <span key={g} className="game" data-game={g}>{GAMES[g].name} <b className="num">{n}</b></span>)}</div>
          </li>
          <li className="step">
            <h3><span className="step__n">3</span>Bạn muốn chơi kiểu nào?</h3>
            <div className="choices" role="radiogroup" aria-label="Kiểu chơi">
              {STRATEGIES.map((x) => {
                const m = ahead(planOf(suggestPlan(x.st, d.budget)));
                return (
                  <label key={x.st} className={`choice${base === x.st ? ' is-on' : ''}`}>
                    <input type="radio" name="strategy" checked={base === x.st} onChange={() => choose(x.st)} />
                    <span className="choice__t">{x.name}{x.st === 'return' && <span className="tag ok">Gợi ý</span>}</span>
                    <span className="meta">{x.text}</span>
                    <span className="choice__games">{PLAN_ORDER.filter((g) => suggestPlan(x.st, d.budget)[g]?.on).map((g) => <i key={g} className="dot is-bought" data-game={g} title={GAMES[g].name} />)}</span>
                    <span className="choice__n"><b className="num">{fmtMoney(m.per10k)}</b> / 10.000 đ<span className="meta">, {m.n} vé tới cuối tháng</span></span>
                  </label>
                );
              })}
            </div>
          </li>
          <li className="step">
            <h3><span className="step__n">4</span>Kế hoạch tháng {p.m}</h3>
            <ul className="budget" aria-label="Ngân sách đi đâu">
              <li><span>Vé đã lên lịch: {sched.length} vé</span><span className="num">{fmtMoney(schedCost)}</span></li>
              {reserve > 0 && <li><span>Để dành cho ngày Lotto chia giải: {d.plan.lotto535?.splitTickets ?? 10} vé mỗi lần, thường 1–2 lần mỗi tháng</span><span className="num">{fmtMoney(reserve)}</span></li>}
              <li><span>Không dùng: mỗi trò chỉ một vé mỗi kỳ, kỳ jackpot chưa đủ lớn thì bỏ qua</span><span className="num">{fmtMoney(spare)}</span></li>
              <li className="budget__sum"><span>Ngân sách</span><span className="num">{fmtMoney(d.budget)}</span></li>
            </ul>
            <p className="meta">Trả lại trung bình {fmtMoney(Math.round(schedBack * 1000) * 10)} / 10.000 đ, chưa tính phí MoMo.</p>
            <div className="done" style={{ margin: 'var(--space-xs) 0' }}>
              {st ? <span className="tag ok">Theo gợi ý “{STRATEGIES.find((x) => x.st === st)!.name}”</span>
                : <><span className="tag wait">Đã chỉnh tay</span><button className="btn ghost sm" type="button" onClick={() => choose(base)}>Về gợi ý “{STRATEGIES.find((x) => x.st === base)!.name}”</button></>}
            </div>
            <div className="scroll fold">
              <table className="plan">
                <thead><tr><th>Trò (chơi)</th><th className="num">Kỳ mua được</th><th className="num">Số vé tối đa</th><th className="num">Vé ngày chia giải</th><th className="num">Theo kế hoạch</th><th className="num">Hoàn trả kỳ vọng</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  {PLAN_ORDER.map((g) => {
                    const ps = d.plan[g] ?? { on: false, target: null }; const E = eligibleSlots(g, p.y, p.m, d.buyTime).length; const cfg = GAMES[g] as { name: string };
                    return (
                      <tr key={g} data-game={g} className={ps.on ? '' : 'dim'}>
                        <td className="full"><label className="done" style={{ gap: 'var(--space-xs)' }}><input type="checkbox" checked={ps.on} onChange={(e) => setPlan(g, { on: e.target.checked })} aria-label={`Chơi ${cfg.name}`} /><span className="game">{cfg.name}</span></label></td>
                        <td className="num" data-l="Kỳ mua được">{E}</td>
                        <td className="num" data-l="Số vé tối đa"><input className="input num w-s" type="number" min={0} max={E} value={ps.target ?? ''} placeholder="tất cả" aria-label={`Số vé tối đa ${cfg.name}`}
                          onChange={(e) => setPlan(g, { target: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} /></td>
                        {g === 'lotto535' ? <td className="num" data-l="Vé ngày chia giải"><input className="input num w-s" type="number" min={1} max={100} value={ps.splitTickets ?? ''} placeholder="10" aria-label="Số vé ngày Lotto 5/35 chia giải"
                          onChange={(e) => setPlan(g, { splitTickets: e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value))) })} /></td> : <td className="num" />}
                        <td className="num" data-l="Theo kế hoạch">{mp.games[g]?.n ?? 0}{mp.games[g]?.released ? ` (bỏ ${mp.games[g]!.released})` : ''}</td>
                        <td className="num" data-l="Hoàn trả kỳ vọng">{fmtPct(expectedReturn(g, cur))}{jackpotText(g, cur) ? ` (${jackpotText(g, cur)!.toLowerCase()})` : ''}</td>
                        {NOTE[g] ? <td className="meta" data-l="Ghi chú">{NOTE[g]}</td> : <td />}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </li>
        </ol>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}>
          <button className="btn" type="button" disabled={!dirty} onClick={apply}>Áp dụng kế hoạch</button>
          <span className="meta">{dirty ? 'Chưa áp dụng.' : 'Đang dùng kế hoạch này.'}</span>
        </div>
        {note('plan')}
        <details className="more hint" style={{ marginTop: 'var(--space-md)' }}><summary>Ứng dụng chọn kỳ nào để mua thế nào</summary><ul className="plain meta">
          <li>Mỗi kỳ được so theo hoàn trả kỳ vọng: trung bình mỗi 10.000 đ tiền vé nhận lại bao nhiêu, đã trừ thuế (10% phần giải trên 20 triệu) và khả năng phải chia jackpot. Vé giải cố định (Bingo18, Max 3D) mua trước.</li>
          <li>Power, Mega, Lotto chỉ được mua khi hoàn trả kỳ vọng cao hơn vé giải cố định tốt nhất (hiện {fmtPct(returnFloor(d, cur))}), tức là khi jackpot đủ lớn. Kỳ không đạt thì bỏ qua.</li>
          <li>Ngày Lotto 5/35 chia giải (jackpot vượt 12 tỷ không ai trúng, kỳ 21:00 hôm sau chia hết quỹ cho các giải nhỏ): các lần gần đây trả lại ≈ {fmtPct(expectedReturn('lotto535', cur, true))} tiền vé, cao nhất trong mọi trò. Vé ngày đó chọn số đặc biệt ít người đánh nhất để khi trúng được chia phần lớn hơn.</li>
          <li>Power và Mega tránh bộ số nhiều người chọn (toàn số ≤ 31, dãy liên tiếp): xác suất trúng không đổi, nhưng nếu trúng jackpot thì ít phải chia hơn.</li>
          <li>{cur ? `Jackpot hiện tại: ${(['power655', 'mega645', 'lotto535'] as GameCode[]).map((g) => { const j = mainJackpot(g, cur); return j == null ? null : `${GAMES[g].name} ${fmtTy(j)}`; }).filter(Boolean).join(', ') || 'chưa có'}${cur.lotto535?.split_date ? `; ngày ${cur.lotto535.split_date.split('-').reverse().slice(0, 2).join('/')} Lotto chia giải` : ''}.` : 'Chưa có số jackpot hiện tại.'}</li>
        </ul></details>
      </section>

      <section className="section" aria-labelledby="notify-h">
        <h2 id="notify-h">Thông báo và nhắc lịch</h2>
        <div className="form">
          <label className="field"><span>Email nhận thông báo trúng thưởng và nhắc lịch</span><input className="input" type="email" value={d.email ?? ''} onChange={(e) => set({ email: e.target.value || null })} /></label>
          <label className="field"><span>Nhắc trước giờ mua (phút)</span><input className="input num" type="number" min={0} value={d.reminderMin} onChange={(e) => set({ reminderMin: Math.max(0, Number(e.target.value) || 0) })} /></label>
          <label className="field"><span>Sổ vé tính từ ngày</span><input className="input" type="date" value={d.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} /></label>
        </div>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}>
          <button className="btn ghost" type="button" onClick={saveNotify}>Lưu</button>
          <button className="btn ghost" type="button" onClick={() => download('vietlott-fortune-nhac-lich.ics', icsText(d, d.reminderMin), 'text/calendar')}><Icon name="download" />Tải lịch nhắc .ics</button>
        </div>
        <p className="meta" style={{ marginTop: 'var(--space-xs)' }}>Tệp .ics là sự kiện lặp hằng ngày lúc {d.buyTime}, nhắc trước {d.reminderMin} phút; mở để thêm vào Lịch Google, Apple hoặc Outlook.</p>
        {note('notify')}
      </section>

      <section className="section">
        <h2>Cộng đồng</h2>
        <Community profile={ctx.profile} onSaved={reload} />
      </section>

      <details className="more fold-sec">
        <summary><h2>Đổi mật khẩu</h2></summary>
        <ChangePassword />
      </details>

      <details className="more fold-sec">
        <summary><h2>Đổi email đăng nhập</h2></summary>
        <ChangeLoginEmail />
      </details>

      <details className="more fold-sec">
        <summary><h2>Sao lưu</h2></summary>
        <p className="meta">Xuất vé và thiết lập ra .json. Vé của kỳ đã qua giờ khóa không nhập lại được (quy tắc khóa bán).</p>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}>
          <button className="btn ghost" type="button" onClick={exportJson}><Icon name="download" />Xuất .json</button>
          <label className="btn ghost"><Icon name="upload" />Nhập .json<input type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} /></label>
        </div>
      </details>
    </>
  );
}

/** Nickname (shown in the feed if opted in) and "Chia sẻ khi trúng". No leaderboard: only wins people choose to share. */
function Community({ profile, onSaved }: { profile: { nickname: string | null; share_wins: boolean }; onSaved: () => void }) {
  const [nick, setNick] = useState(profile.nickname ?? ''); const [share, setShare] = useState(profile.share_wins);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    const nickname = nick.trim() || null;
    if (share && !nickname) return setMsg({ ok: false, text: 'Cần đặt biệt danh để chia sẻ khi trúng.' });
    const { error } = await supabase.from('vietlott_profiles').upsert({ nickname, share_wins: share }, { onConflict: 'owner' });
    if (error) return setMsg({ ok: false, text: error.code === '23505' ? 'Biệt danh này đã có người dùng.' : error.code === '23514' ? 'Biệt danh dài từ 2 đến 24 ký tự.' : error.message });
    setMsg({ ok: true, text: 'Đã lưu.' }); onSaved();
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="meta">Biệt danh hiện trong hội của bạn và, nếu bật, trên Bảng tin khi bạn trúng. Không có bảng xếp hạng; số tiền và vé của bạn không hiện ở đâu khác.</p>
      <div className="form">
        <label className="field"><span>Biệt danh (2 đến 24 ký tự)</span><input className="input" minLength={2} maxLength={24} value={nick} onChange={(e) => setNick(e.target.value)} /></label>
        <label className="done"><input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} /><span>Chia sẻ khi trúng</span></label>
        <div className="done"><button className="btn ghost" type="submit">Lưu mục cộng đồng</button></div>
      </div>
      {msg && <p className={`notice ${msg.ok ? 'is-ok' : 'is-error'}`} role="status"><Icon name={msg.ok ? 'check' : 'alert'} /><span>{msg.text}</span></p>}
    </form>
  );
}

/** Old password proves identity (re-sign-in), then the new one is set. No email round-trip. */
function ChangePassword() {
  const [old, setOld] = useState(''); const [next, setNext] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true); setMsg(null);
    const { data: { user } } = await supabase.auth.getUser();
    const check = await supabase.auth.signInWithPassword({ email: user!.email!, password: old });
    if (check.error) { setBusy(false); return setMsg({ ok: false, text: 'Mật khẩu hiện tại không đúng.' }); }
    const { error } = await supabase.auth.updateUser({ password: next }); setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setOld(''); setNext(''); setMsg({ ok: true, text: 'Đã đổi mật khẩu.' });
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); change(); }}>
      <div className="form">
        <label className="field"><span>Mật khẩu hiện tại</span><input className="input" type="password" autoComplete="current-password" required value={old} onChange={(e) => setOld(e.target.value)} /></label>
        <label className="field"><span>Mật khẩu mới (từ 6 ký tự)</span><input className="input" type="password" autoComplete="new-password" required minLength={6} value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <div className="done"><button className="btn ghost" type="submit" disabled={busy || !old || next.length < 6}>Đổi mật khẩu</button></div>
      </div>
      {msg && <p className={`notice${msg.ok ? '' : ' is-error'}`} role={msg.ok ? 'status' : 'alert'}><Icon name={msg.ok ? 'check' : 'alert'} /><span>{msg.text}</span></p>}
    </form>
  );
}

/** Auth email only; the alert email above is a separate setting. Auth is shared with other apps in the Supabase project. */
function ChangeLoginEmail() {
  const [email, setEmail] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true); const { error } = await supabase.auth.updateUser({ email }); setBusy(false);
    setMsg(error ? error.message : `Đã gửi liên kết xác nhận tới ${email}. Liên kết sẽ mở trang của một ứng dụng khác (hệ thống đăng nhập dùng chung); bỏ qua trang đó, việc đổi email vẫn có hiệu lực.`);
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); change(); }}>
      <p className="meta">Chỉ đổi email dùng để đăng nhập; email nhận thông báo ở trên là thiết lập riêng. Liên kết xác nhận mở trang của một ứng dụng khác vì hệ thống đăng nhập dùng chung; việc đổi email vẫn có hiệu lực.</p>
      <div className="form">
        <label className="field"><span>Email đăng nhập mới</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <div className="done"><button className="btn ghost" type="submit" disabled={busy || !email}>Gửi liên kết xác nhận</button></div>
      </div>
      {msg && <p className="notice" role="status"><Icon name="check" /><span>{msg}</span></p>}
    </form>
  );
}

async function saveSettings(s: Partial<Settings>) {
  const { data: { user } } = await supabase.auth.getUser();
  const row: Record<string, unknown> = {};
  if (s.budget != null) row.budget = s.budget; if (s.buyTime) row.buy_time = s.buyTime; if (s.avoidPopular != null) row.avoid_popular = s.avoidPopular;
  if (s.startDate !== undefined) row.start_date = s.startDate; if (s.email !== undefined) row.email = s.email; if (s.reminderMin != null) row.reminder_min = s.reminderMin; if (s.plan) row.plan = s.plan;
  return supabase.from('vietlott_settings').update(row).eq('owner', user!.id);
}

/** Accepts this app's export (snake_case rows) and the artifact's export (camelCase, ms timestamps, Max 3D results as a 60-char string). */
async function importBackup(j: any): Promise<string> {
  const out: string[] = [];
  if (j.settings) { const { error } = await saveSettings(j.settings); out.push(error ? `thiết lập lỗi (${error.message})` : 'đã nhập thiết lập'); }
  let ok = 0, closed = 0;
  for (const t of j.tickets ?? []) {
    const iso = (v: any) => (typeof v === 'number' ? new Date(v).toISOString() : v);
    const row = t.draw_key ? { ...t, owner: undefined } : {
      id: t.id, game: t.game, draw_key: t.key, draw_date: t.drawDate, draw_ti: t.ti ?? 0, draw_id: t.drawId ?? null, draw_at: iso(t.drawAt),
      pick: t.pick, method: t.method, stake: t.stake ?? 10000, fee: t.fee ?? 0, confirmed_at: iso(t.confirmedAt), actual_won: t.actual ?? null,
    };
    const { error } = await supabase.from('vietlott_tickets').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (error) closed++; else ok++;
  }
  if (j.tickets?.length) out.push(`${ok} vé đã nhập${closed ? `, ${closed} vé đã qua giờ khóa không nhập được` : ''}`);
  let m = 0;
  for (const r of j.manual ?? []) {
    const row = r.draw_id != null ? { game: r.game, draw_id: r.draw_id, source: r.source, numbers: r.numbers, draw_date: r.draw_date }
      : { game: r.game, draw_id: r.draw, source: r.src, draw_date: r.date, numbers: typeof r.res === 'string' ? r.res.match(/\d{3}/g) : r.res };
    const { error } = await supabase.from('vietlott_draw_sources').upsert(row, { onConflict: 'game,draw_id,source', ignoreDuplicates: true });
    if (!error) m++;
  }
  if (j.manual?.length) out.push(`${m}/${j.manual.length} kết quả nhập tay`);
  return out.length ? out.join('; ') + '.' : 'Tệp không có vé, kết quả hay thiết lập.';
}
