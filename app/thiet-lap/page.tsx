'use client';
import { useEffect, useState } from 'react';
import { GAMES, vnDate, vnParts } from '@/lib/schedule';
import { eligibleSlots, expectedReturn, mainJackpot, monthPlan, type GamePlan } from '@/lib/planner';
import type { GameCode } from '@/lib/picks';
import { MANUAL_SOURCES, download, fmtMoney, fmtPct, icsText, jackpotText, jackpotsAt, saveHistory, supabase, type Settings } from '@/lib/app';
import { useCtx } from '../hooks';

const PLAN_ORDER: GameCode[] = ['bingo18', 'max3d', 'max3dplus', 'max3dpro', 'lotto535', 'power655', 'mega645'];
const NOTE: Partial<Record<GameCode, string>> = { bingo18: 'cược “1 số”, hoàn trả cao nhất', max3dplus: 'cùng kỳ quay với Max 3D, mặc định tắt' };

export default function SettingsPage() {
  const { ctx, err, reload } = useCtx();
  const [d, setD] = useState<Settings | null>(null); const [msg, setMsg] = useState(''); const [bad, setBad] = useState(false);
  useEffect(() => { if (ctx) setD(structuredClone(ctx.settings)); }, [ctx]);
  if (err) return <p className="error">Không tải được dữ liệu: {err}</p>;
  if (!ctx || !d) return <p className="meta">Đang tải thiết lập…</p>;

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
      <div className="form" style={{ marginTop: 'var(--space-md)' }}>
        <label className="field"><span>Ngân sách mỗi tháng (đ)</span><input className="input num" type="number" min={0} step={10000} value={d.budget} onChange={(e) => set({ budget: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label className="field"><span>Giờ mua hằng ngày</span>
          <input className="input num" type="time" list="buy-presets" value={d.buyTime} onChange={(e) => e.target.value && set({ buyTime: e.target.value })} />
          <datalist id="buy-presets"><option value="08:00" /><option value="12:00" /><option value="17:30" /><option value="20:00" /></datalist>
        </label>
        <label className="field"><span>Bắt đầu tính từ ngày</span><input className="input" type="date" value={d.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} /></label>
        <label className="field"><span>Email nhận thông báo (trúng thưởng, thiếu kết quả) và nhắc lịch .ics</span><input className="input" type="email" value={d.email ?? ''} onChange={(e) => set({ email: e.target.value || null })} /></label>
        <label className="field"><span>Nhắc trước (phút)</span><input className="input num" type="number" min={0} value={d.reminderMin} onChange={(e) => set({ reminderMin: Math.max(0, Number(e.target.value) || 0) })} /></label>
      </div>
      <p className="meta" style={{ marginTop: 'var(--space-xs)' }}>
        Giờ mua quyết định kỳ nào mua được trong phiên duy nhất mỗi ngày: trước 12:28 mua được cả Lotto 13:00; từ 12:30 đến 17:43 mua được mọi kỳ 18:00 và Lotto 21:00; sau 17:45 chỉ còn Lotto 21:00 và Bingo18. Bảng kế hoạch bên dưới cập nhật theo giờ này.
        Power và Mega luôn tránh bộ số phổ biến (toàn số ≤ 31, dãy liên tiếp, cấp số cộng): xác suất trúng không đổi, nhưng nếu trúng jackpot thì ít phải chia hơn. Mã sinh bộ số: {d.salt}.
      </p>

      <h2>Kế hoạch tháng {p.m}</h2>
      <div className="scroll" style={{ marginTop: 'var(--space-sm)' }}>
        <table>
          <thead><tr><th>Trò</th><th>Chơi</th><th className="num">Kỳ mua được</th><th className="num">Số vé tối đa</th><th className="num">Jackpot tối thiểu (tỷ)</th><th className="num">Vé kỳ chia giải</th><th className="num">Theo ngân sách</th><th className="num">Hoàn trả kỳ vọng</th><th>Ghi chú</th></tr></thead>
          <tbody>
            {PLAN_ORDER.map((g) => {
              const ps = d.plan[g] ?? { on: false, target: null }; const E = eligibleSlots(g, p.y, p.m, d.buyTime).length; const cfg = GAMES[g] as { name: string; rtp: number; jackpot?: boolean };
              return (
                <tr key={g}>
                  <td>{cfg.name}</td>
                  <td><input type="checkbox" checked={ps.on} onChange={(e) => setPlan(g, { on: e.target.checked })} aria-label={`Chơi ${cfg.name}`} /></td>
                  <td className="num">{E}</td>
                  <td className="num"><input className="input num" style={{ width: 90 }} type="number" min={0} max={E} value={ps.target ?? ''} placeholder="tất cả" aria-label={`Số vé tối đa ${cfg.name}`}
                    onChange={(e) => setPlan(g, { target: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} /></td>
                  <td className="num">{cfg.jackpot ? <input className="input num" style={{ width: 80 }} type="number" min={0} step={0.5} value={ps.minJackpot == null ? '' : ps.minJackpot / 1e9} placeholder="luôn chơi" aria-label={`Jackpot tối thiểu ${cfg.name}`}
                    onChange={(e) => setPlan(g, { minJackpot: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) * 1e9 })} /> : ''}</td>
                  <td className="num">{g === 'lotto535' ? <input className="input num" style={{ width: 70 }} type="number" min={1} max={100} value={ps.splitTickets ?? ''} placeholder="10" aria-label="Số vé trên kỳ chia giải Lotto 5/35"
                    onChange={(e) => setPlan(g, { splitTickets: e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value))) })} /> : ''}</td>
                  <td className="num">{mp.games[g]?.n ?? 0}{mp.games[g]?.released ? ` (−${mp.games[g]!.released})` : ''}</td>
                  <td className="num">{jackpotText(g, cur) ? `${fmtPct(expectedReturn(g, cur))} (${jackpotText(g, cur)!.toLowerCase()})` : `${fmtPct(cfg.rtp)}${cfg.jackpot ? ' + jackpot' : ''}`}</td>
                  <td className="meta">{NOTE[g] ?? ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="meta" style={{ marginTop: 'var(--space-xs)' }}>
        Tháng {p.m}: {mp.total} vé = {fmtMoney(mp.cost)} trong ngân sách {fmtMoney(d.budget)}; kỳ vọng mất ≈ {fmtMoney(mp.loss)} chưa kể jackpot. Không có cơ sở để kỳ vọng có lãi.
        Để trống “số vé tối đa” = mọi kỳ mua được, theo thứ tự ưu tiên hoàn trả; hết ngân sách thì trò xếp sau được chia đều các kỳ còn lại.
        Jackpot tối thiểu: khi jackpot hiện tại thấp hơn ngưỡng, các kỳ còn lại trong tháng của trò đó không mua và ngân sách đó dồn cho trò xếp sau (kỳ đã qua giữ nguyên).
        Kỳ chia giải Lotto 5/35 (jackpot vượt 12 tỷ không ai trúng, kỳ 21:00 hôm sau chia toàn bộ quỹ cho giải Nhất đến Năm): mua số vé đã đặt cho kỳ đó, lấy từ ngân sách còn trống rồi từ các kỳ Lotto cuối tháng.
        {cur ? ` Jackpot hiện tại: ${(['power655', 'mega645', 'lotto535'] as GameCode[]).map((g) => { const j = mainJackpot(g, cur); return j == null ? null : `${GAMES[g].name} ${fmtMoney(j)}`; }).filter(Boolean).join(', ') || 'chưa có'}${cur.lotto535?.split_next ? '; kỳ Lotto 21:00 sắp tới là kỳ chia giải' : ''}.` : ' Chưa có dữ liệu jackpot từ crawler: hai quy tắc này chưa tác động.'}
      </p>
      <div className="done" style={{ marginTop: 'var(--space-md)' }}>
        <button className="btn" type="button" onClick={save}>Lưu thiết lập</button>
        {msg && <p className={bad ? 'error' : 'meta'} role="status">{msg}</p>}
      </div>

      <h2>Nhắc lịch</h2>
      <p className="meta" style={{ margin: 'var(--space-xs) 0 var(--space-sm)' }}>Sự kiện lặp hằng ngày lúc {d.buyTime} với nhắc trước {d.reminderMin} phút. Mở tệp để thêm vào Lịch Google, Apple hoặc Outlook.</p>
      <button className="btn ghost" type="button" onClick={() => download('vietlott-fortune-nhac-lich.ics', icsText(d, d.reminderMin), 'text/calendar')}>Tải tệp .ics</button>

      <h2>Đổi email đăng nhập</h2>
      <ChangeLoginEmail />

      <h2>Sao lưu</h2>
      <p className="meta" style={{ margin: 'var(--space-xs) 0 var(--space-sm)' }}>Xuất vé, kết quả nhập tay và thiết lập ra .json. Nhập nhận cả tệp sao lưu của artifact cũ. Vé của kỳ đã qua giờ khóa không nhập lại được (quy tắc khóa bán).</p>
      <div className="done">
        <button className="btn ghost" type="button" onClick={exportJson}>Xuất .json</button>
        <label className="btn ghost" style={{ display: 'inline-flex', alignItems: 'center' }}>Nhập .json<input type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} /></label>
      </div>
    </>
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
    <form className="form" style={{ marginTop: 'var(--space-sm)' }} onSubmit={(e) => { e.preventDefault(); change(); }}>
      <label className="field"><span>Email đăng nhập mới</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <div className="done">
        <button className="btn ghost" type="submit" disabled={busy || !email}>Gửi liên kết xác nhận</button>
        {msg && <p className="meta" role="status">{msg}</p>}
      </div>
      <p className="meta">Chỉ đổi email dùng để đăng nhập; email nhận thông báo ở trên là thiết lập riêng. Liên kết xác nhận mở trang của một ứng dụng khác vì hệ thống đăng nhập dùng chung; việc đổi email vẫn có hiệu lực.</p>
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
      pick: t.pick, method: t.method, stake: t.stake ?? 10000, confirmed_at: iso(t.confirmedAt), actual_won: t.actual ?? null,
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
