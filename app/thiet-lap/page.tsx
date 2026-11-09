'use client';
import { useEffect, useState } from 'react';
import { GAMES, vnDate, vnParts } from '@/lib/schedule';
import { DEFAULT_JACKPOT_CAP, eligibleSlots, expectedReturn, mainJackpot, monthPlan, returnFloor, type GamePlan } from '@/lib/planner';
import type { GameCode } from '@/lib/picks';
import { MANUAL_SOURCES, download, fmtMoney, fmtPct, fmtTy, icsText, jackpotText, jackpotsAt, saveHistory, supabase, type Settings } from '@/lib/app';
import { useCtx } from '../hooks';
import { NeedsLogin } from '../shell';
import { Icon } from '../icons';

const PLAN_ORDER: GameCode[] = ['bingo18', 'max3d', 'max3dplus', 'max3dpro', 'lotto535', 'power655', 'mega645'];
const NOTE: Partial<Record<GameCode, string>> = { bingo18: 'cược “1 số”, cửa hoàn trả cao nhất của Bingo18', max3dplus: 'cùng kỳ quay với Max 3D, mặc định tắt' };

export default function SettingsPage() {
  const { ctx, err, reload } = useCtx();
  const [d, setD] = useState<Settings | null>(null); const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  useEffect(() => { if (ctx) setD(structuredClone(ctx.settings)); }, [ctx]);
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (ctx && !ctx.user) return <NeedsLogin title="Thiết lập" text="Thiết lập ngân sách tháng, giờ mua, trò chơi, nhắc lịch và biệt danh cộng đồng của bạn. Đăng nhập để lập kế hoạch." />;
  if (!ctx || !d) return <p className="loading" role="status">Đang tải thiết lập…</p>;

  const now = Date.now(), p = vnParts(now), jk = jackpotsAt(ctx), mp = monthPlan(p.y, p.m, d, jk), cur = jk(now);
  const set = (patch: Partial<Settings>) => setD({ ...d, ...patch });
  const setPlan = (g: GameCode, patch: Partial<GamePlan>) => set({ plan: { ...d.plan, [g]: { on: false, target: null, ...d.plan[g], ...patch } } });
  const say = (m: string, isBad = false) => { setMsg(m); setBad(isBad); };

  async function save() {
    const { error } = await saveSettings(d!);
    if (error) return say(error.message, true);
    try { await saveHistory(d!, vnDate(Date.now())); } catch (e) { return say((e as Error).message, true); }
    say('Đã lưu thiết lập. Kế hoạch tháng này và màn Hôm nay dùng giá trị mới; các tháng trước giữ nguyên kế hoạch cũ.'); reload();
  }
  async function exportJson() {
    const { data: manual } = await supabase.from('vietlott_draw_sources').select('*').in('source', [...MANUAL_SOURCES]);
    download(`vietlott-fortune-sao-luu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), tickets: ctx!.tickets, manual, settings: d }, null, 1), 'application/json');
  }
  async function importJson(file: File) {
    try { say(await importBackup(JSON.parse(await file.text()))); reload(); } catch (e) { say('Không nhập được: ' + (e as Error).message, true); }
  }

  return (
    <>
      <h1>Thiết lập</h1>
      <section className="section">
        <h2>Ngân sách và giờ mua</h2>
        <div className="form">
          <label className="field"><span>Ngân sách mỗi tháng (đ)</span><input className="input num" type="number" min={0} step={10000} value={d.budget} onChange={(e) => set({ budget: Math.max(0, Number(e.target.value) || 0) })} /></label>
          <label className="field"><span>Phí thanh toán (%)</span><input className="input num" type="number" min={0} max={20} step={0.1} value={d.feePct ?? 0} onChange={(e) => set({ feePct: Math.min(20, Math.max(0, Number(e.target.value) || 0)) })} /></label>
          <label className="field"><span>Trần vé Power + Mega (% ngân sách)</span><input className="input num" type="number" min={0} max={100} step={5} value={d.jackpotCap ?? DEFAULT_JACKPOT_CAP} onChange={(e) => set({ jackpotCap: Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0))) })} /></label>
          <label className="field"><span>Giờ mua hằng ngày</span>
            <input className="input num" type="time" list="buy-presets" value={d.buyTime} onChange={(e) => e.target.value && set({ buyTime: e.target.value })} />
            <datalist id="buy-presets"><option value="08:00" /><option value="12:00" /><option value="17:30" /><option value="20:00" /></datalist>
          </label>
          <label className="field"><span>Bắt đầu tính từ ngày</span><input className="input" type="date" value={d.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} /></label>
          <label className="field"><span>Email nhận thông báo và nhắc lịch</span><input className="input" type="email" value={d.email ?? ''} onChange={(e) => set({ email: e.target.value || null })} /></label>
          <label className="field"><span>Nhắc trước (phút)</span><input className="input num" type="number" min={0} value={d.reminderMin} onChange={(e) => set({ reminderMin: Math.max(0, Number(e.target.value) || 0) })} /></label>
        </div>
        <details className="more hint" style={{ marginTop: 'var(--space-md)' }}><summary>Giờ mua, email và bộ số hoạt động thế nào</summary><ul className="plain meta">
          <li>Giờ mua quyết định kỳ nào mua được trong phiên duy nhất mỗi ngày: trước 12:28 mua được cả Lotto 13:00; từ 12:30 đến 17:43 mua được mọi kỳ 18:00 và Lotto 21:00; sau 17:45 chỉ còn Lotto 21:00 và Bingo18. Bảng kế hoạch bên dưới cập nhật theo giờ này.</li>
          <li>Phí thanh toán: MoMo thu 3% trên tiền vé (vé 10.000 đ trả 10.300 đ). Phí được tính vào chi phí và ngân sách, ghi theo từng vé lúc bấm “Đã mua”.</li>
          <li>Email nhận thông báo khi trúng thưởng hoặc thiếu kết quả, và là địa chỉ trong tệp nhắc lịch .ics.</li>
          <li>Power và Mega luôn tránh bộ số phổ biến (toàn số ≤ 31, dãy liên tiếp, cấp số cộng): xác suất trúng không đổi, nhưng nếu trúng jackpot thì ít phải chia hơn.</li>
        </ul></details>
      </section>

      <section className="section">
        <h2>Kế hoạch tháng {p.m}</h2>
        <p className="meta">Tháng {p.m}: {mp.total} vé = {fmtMoney(mp.cost)} trong ngân sách {fmtMoney(d.budget)}; kỳ vọng mất ≈ {fmtMoney(mp.loss)} theo jackpot hiện tại. Không có cơ sở để kỳ vọng có lãi.</p>
        <div className="scroll fold" style={{ marginTop: 'var(--space-md)' }}>
          <table className="plan">
            <thead><tr><th>Trò (chơi)</th><th className="num">Kỳ mua được</th><th className="num">Số vé tối đa</th><th className="num">Vé kỳ chia giải</th><th className="num">Theo ngân sách</th><th className="num">Hoàn trả kỳ vọng</th><th>Ghi chú</th></tr></thead>
            <tbody>
              {PLAN_ORDER.map((g) => {
                const ps = d.plan[g] ?? { on: false, target: null }; const E = eligibleSlots(g, p.y, p.m, d.buyTime).length; const cfg = GAMES[g] as { name: string; rtp: number; jackpot?: boolean };
                return (
                  <tr key={g} data-game={g} className={ps.on ? '' : 'dim'}>
                    <td className="full"><label className="done" style={{ gap: 'var(--space-xs)' }}><input type="checkbox" checked={ps.on} onChange={(e) => setPlan(g, { on: e.target.checked })} aria-label={`Chơi ${cfg.name}`} /><span className="game">{cfg.name}</span></label></td>
                    <td className="num" data-l="Kỳ mua được">{E}</td>
                    <td className="num" data-l="Số vé tối đa"><input className="input num w-s" type="number" min={0} max={E} value={ps.target ?? ''} placeholder="tất cả" aria-label={`Số vé tối đa ${cfg.name}`}
                      onChange={(e) => setPlan(g, { target: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} /></td>
                    {g === 'lotto535' ? <td className="num" data-l="Vé kỳ chia giải"><input className="input num w-s" type="number" min={1} max={100} value={ps.splitTickets ?? ''} placeholder="10" aria-label="Số vé trên kỳ chia giải Lotto 5/35"
                      onChange={(e) => setPlan(g, { splitTickets: e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value))) })} /></td> : <td className="num" />}
                    <td className="num" data-l="Theo ngân sách">{mp.games[g]?.n ?? 0}{mp.games[g]?.released ? ` (−${mp.games[g]!.released})` : ''}</td>
                    <td className="num" data-l="Hoàn trả kỳ vọng">{fmtPct(expectedReturn(g, cur))}{jackpotText(g, cur) ? ` (${jackpotText(g, cur)!.toLowerCase()})` : ''}</td>
                    {NOTE[g] ? <td className="meta" data-l="Ghi chú">{NOTE[g]}</td> : <td />}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details className="more hint" style={{ marginTop: 'var(--space-md)' }}><summary>Kế hoạch chọn kỳ nào để mua</summary><ul className="plain meta">
          <li>Mỗi kỳ được xếp theo hoàn trả kỳ vọng sau thuế (10% phần giải trên 20 triệu), có tính khả năng phải chia jackpot với người cùng trúng. Vé giải cố định (Bingo18, Max 3D) mua trước, vé có hoàn trả cao nhất trước.</li>
          <li>Kỳ Power, Mega, Lotto chỉ được mua khi hoàn trả kỳ vọng cao hơn vé giải cố định tốt nhất (hiện {fmtPct(returnFloor(d, cur))}), tức là khi jackpot đủ lớn. Kỳ không đạt thì không mua; ngân sách đó dành cho kỳ đạt sau đó trong tháng, không có kỳ nào đạt thì không tiêu.</li>
          <li>Trần vé Power + Mega: tối đa {d.jackpotCap ?? DEFAULT_JACKPOT_CAP}% ngân sách, để một đợt jackpot lớn không dồn cả tháng vào vé có xác suất trúng một phần triệu.</li>
          <li>Kỳ chia giải Lotto 5/35 (jackpot vượt 12 tỷ không ai trúng, kỳ 21:00 sau đó chia toàn bộ quỹ cho giải Nhất đến Năm): các kỳ chia giải gần đây trả lại ≈ {fmtPct(expectedReturn('lotto535', cur, true))} tiền vé, cao nhất trong mọi trò. Mua số vé đã đặt cho kỳ đó, lấy từ ngân sách còn trống rồi từ vé có hoàn trả thấp nhất về sau trong tháng. Vé kỳ chia giải chọn số đặc biệt ít người đánh nhất để khi trúng được chia phần lớn hơn.</li>
          <li>Để trống “số vé tối đa” = mọi kỳ mua được.</li>
          <li>{cur ? `Jackpot hiện tại: ${(['power655', 'mega645', 'lotto535'] as GameCode[]).map((g) => { const j = mainJackpot(g, cur); return j == null ? null : `${GAMES[g].name} ${fmtTy(j)}`; }).filter(Boolean).join(', ') || 'chưa có'}${cur.lotto535?.split_next ? '; kỳ Lotto 21:00 sắp tới là kỳ chia giải' : ''}.` : 'Chưa có số jackpot hiện tại: quy tắc hoàn trả chưa tác động.'}</li>
        </ul></details>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}>
          <button className="btn" type="button" onClick={save}>Lưu thiết lập</button>
        </div>
        {msg && <p className={`notice ${bad ? 'is-error' : 'is-ok'}`} role="status"><Icon name={bad ? 'alert' : 'check'} /><span>{msg}</span></p>}
      </section>

      <section className="section">
        <h2>Cộng đồng</h2>
        <Community profile={ctx.profile} onSaved={reload} />
      </section>

      <section className="section">
        <h2>Nhắc lịch</h2>
        <p className="meta">Sự kiện lặp hằng ngày lúc {d.buyTime} với nhắc trước {d.reminderMin} phút. Mở tệp để thêm vào Lịch Google, Apple hoặc Outlook.</p>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}><button className="btn ghost" type="button" onClick={() => download('vietlott-fortune-nhac-lich.ics', icsText(d, d.reminderMin), 'text/calendar')}><Icon name="download" />Tải tệp .ics</button></div>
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
        <p className="meta">Xuất vé, kết quả nhập tay và thiết lập ra .json. Vé của kỳ đã qua giờ khóa không nhập lại được (quy tắc khóa bán).</p>
        <div className="done" style={{ marginTop: 'var(--space-md)' }}>
          <button className="btn ghost" type="button" onClick={exportJson}><Icon name="download" />Xuất .json</button>
          <label className="btn ghost"><Icon name="upload" />Nhập .json<input type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} /></label>
        </div>
      </details>
    </>
  );
}

/** Nickname (shown in Hội and, if opted in, the feed) and "Chia sẻ khi trúng". No leaderboard: only wins people choose to share. */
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
  if (s.startDate !== undefined) row.start_date = s.startDate; if (s.email !== undefined) row.email = s.email; if (s.reminderMin != null) row.reminder_min = s.reminderMin; if (s.feePct != null) row.fee_pct = s.feePct; if (s.jackpotCap != null) row.jackpot_cap = s.jackpotCap; if (s.plan) row.plan = s.plan;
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
