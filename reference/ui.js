// ===================== TRẠNG THÁI ỨNG DỤNG =====================
const DEFAULT_SETTINGS = { salt: 'VF-2026', buyTime: '17:30', avoidPopular: true, startDate: null, reminderMin: 15, budget: 1000000, email: 'anh.trinh@phoenix-dx.com',
  plan: { bingo18:{ on:true, target:null }, max3d:{ on:true, target:null }, max3dpro:{ on:true, target:null }, power655:{ on:true, target:null }, mega645:{ on:true, target:null }, lotto535:{ on:true, target:null }, max3dplus:{ on:false, target:null } } };
const PRIORITY = ['bingo18','max3d','max3dpro','power655','mega645','lotto535','max3dplus'];
const PLAN_ORDER = ['bingo18','max3d','max3dplus','max3dpro','lotto535','power655','mega645'];
const state = { settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), tickets: [], manual: [], imports: [], updates: [], updatesMeta: null, engine: null, db: null, user: null, downloads: null, picks: {}, canWrite: true, storeText: '' };
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad5 = n => String(n).padStart(5,'0');
const STATUS_WORD = { official: 'chính thức', verified: 'khớp 2 nguồn', single: 'mới 1 nguồn', conflict: 'nguồn mâu thuẫn', missing: 'chưa có kết quả' };
function statusTag(st){ const cls = st === 'official' || st === 'verified' ? 'ok' : st === 'single' ? 'wait' : 'open'; return `<span class="tag ${cls}">${esc(STATUS_WORD[st] || st)}</span>`; }
function resText(game, res){ if (game === 'power655') return res.slice(0,6).map(pad).join(' ') + ' và ' + pad(res[6]); if (game === 'mega645') return res.map(pad).join(' '); if (game === 'lotto535') return res.slice(0,5).map(pad).join(' ') + ' và ĐB ' + pad(res[5]); if (game === 'bingo18') return res.join(' ') + ' (tổng ' + (res[0]+res[1]+res[2]) + ')'; const r = split3d(res); return 'ĐB ' + r.DB.join(' ') + '; Nhất ' + r.G1.join(' ') + '; Nhì ' + r.G2.join(' ') + '; Ba ' + r.G3.join(' '); }
function drawKeyOf(game, d){ return game === 'bingo18' ? String(d.expectedId) : (d.key || d.date); }

// ----- lưu trữ: db (artifact) hoặc localStorage -----
const LS_KEY = 'vietlott_fortune_v2';
function lsLoad(){ try { const j = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); state.tickets = j.tickets || []; state.manual = j.manual || []; state.imports = j.imports || []; if (j.settings) mergeSettings(j.settings); } catch(e){} }
function mergeSettings(s){ const plan = Object.assign({}, state.settings.plan); if (s.plan) for (const g in s.plan) plan[g] = Object.assign({}, plan[g] || {}, s.plan[g]); Object.assign(state.settings, s); state.settings.plan = plan; if (!state.settings.buyTime && s.bingoTime) state.settings.buyTime = s.bingoTime; }
function lsSave(){ try { localStorage.setItem(LS_KEY, JSON.stringify({ tickets: state.tickets, manual: state.manual, imports: state.imports, settings: state.settings })); } catch(e){} }
async function dbSet(path, doc){ if (state.db && state.canWrite){ try { await state.db.doc(path).set(doc); return true; } catch(e){ console.warn('db set', e); if (e && e.code === 'invalid_argument') state.canWrite = false; } } lsSave(); return false; }
async function dbDelete(path){ if (state.db && state.canWrite){ try { await state.db.doc(path).delete(); return true; } catch(e){ console.warn('db delete', e); } } lsSave(); return false; }

function rebuildDraws(){
  for (const g in draws) draws[g].clear(); invalidateDraws();
  loadSnapshot();
  for (const m of state.manual) if (m.draw != null) addVote(m.game, m.draw, m.date, m.res, m.src, m.note);
  for (const b of state.imports) for (const r of b.rows) addVote(b.game, r[0], r[1], r[2], b.src);
  for (const u of state.updates) for (const r of u.rows) addVote(u.game, r[0], r[1], r[2], (r[4] && r[4].length) ? r[4] : u.src, r[5]);
  const fam = evalMax3dFamily(); state.engine = { power655: evalLotto('power655'), mega645: evalLotto('mega645'), lotto535: evalLotto('lotto535'), ...fam, max3dplus: Object.assign({}, fam.max3d, { game:'max3dplus' }), bingo18: evalBingo() };
}

// ===================== GỢI Ý XÁC ĐỊNH (một lựa chọn cho mỗi kỳ) =====================
// seed = SHA-256(salt|trò|kỳ|nonce); cùng thuật toán trong fortune_daily.py nên email và trang luôn cùng một bộ số.
function sha256u32(str){ // SHA-256 thuần JS (4 byte đầu, big-endian) để mọi môi trường cho cùng một seed
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const bytes = typeof TextEncoder !== 'undefined' ? Array.from(new TextEncoder().encode(str)) : Array.from(unescape(encodeURIComponent(str))).map(c => c.charCodeAt(0)); const bitLen = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0); for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i*8)) & 0xff);
  let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]; const W = new Array(64); const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64){ for (let i = 0; i < 16; i++) W[i] = (bytes[off+4*i] << 24) | (bytes[off+4*i+1] << 16) | (bytes[off+4*i+2] << 8) | bytes[off+4*i+3]; for (let i = 16; i < 64; i++){ const s0 = rotr(W[i-15],7) ^ rotr(W[i-15],18) ^ (W[i-15] >>> 3); const s1 = rotr(W[i-2],17) ^ rotr(W[i-2],19) ^ (W[i-2] >>> 10); W[i] = (W[i-16] + s0 + W[i-7] + s1) | 0; }
    let [a,b,c,d,e,f,g,h] = H; for (let i = 0; i < 64; i++){ const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25); const ch = (e & f) ^ (~e & g); const t1 = (h + S1 + ch + K[i] + W[i]) | 0; const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22); const maj = (a & b) ^ (a & c) ^ (b & c); const t2 = (S0 + maj) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
    H = [(H[0]+a)|0,(H[1]+b)|0,(H[2]+c)|0,(H[3]+d)|0,(H[4]+e)|0,(H[5]+f)|0,(H[6]+g)|0,(H[7]+h)|0]; }
  return H[0] >>> 0; }
async function seedOf(game, key, nonce){ return sha256u32(`${state.settings.salt}|${game}|${key}|${nonce}`); }
async function derivePick(game, d){
  const key = drawKeyOf(game, d); const cfg = GAMES[game]; const e = state.engine;
  if (game === 'power655' || game === 'mega645'){
    for (let nonce = 0; nonce < 100; nonce++){ const nums = sampleK(cfg.N, 6, mulberry32(await seedOf(game, key, nonce))); if (!state.settings.avoidPopular || !isPopular(nums)) return { pick:{ nums }, method: 'Ngẫu nhiên có mã kiểm tra' + (state.settings.avoidPopular ? ', tránh bộ số phổ biến' : ''), why: 'Không chiến lược nào vượt ngẫu nhiên một cách đáng tin cậy, nên bộ số được sinh từ mã băm của tên trò và kỳ quay: cố định cho kỳ này, không thể bốc lại.', rtp: cfg.rtp }; }
  }
  if (game === 'max3d' || game === 'max3dpro' || game === 'max3dplus'){
    const r = e[game]; const act = r.active; const rnd = mulberry32(await seedOf(game, key, 0)); const mk = () => { let s = ''; for (let i = 0; i < 2; i++) s += Math.floor(rnd()*10); return s + (act ? String(r.unitsHot) : String(Math.floor(rnd()*10))); };
    const a = mk(); let b = mk(); if (game !== 'max3d') while (b === a) b = mk();
    const lift = act ? act.mean / 0.1 : 1;
    return { pick: game === 'max3d' ? { num:a } : { a, b }, method: act ? `Đuôi ${r.unitsHot} theo tín hiệu chữ số hàng đơn vị${act.weak ? ' (tín hiệu yếu)' : ''}` : 'Ngẫu nhiên có mã kiểm tra', why: act ? `Chữ số hàng đơn vị ${r.unitsHot} ra nhiều hơn 10% một cách bền (z riêng ${act.z.toFixed(2)}, gộp Max 3D và 3D Pro ${act.pooledZ.toFixed(2)}). Hai chữ số đầu sinh từ mã băm của kỳ.` : 'Không tín hiệu nào đạt ngưỡng; số sinh từ mã băm của kỳ.', rtp: cfg.rtp * lift };
  }
  if (game === 'lotto535'){ const rnd = mulberry32(await seedOf(game, key, 0)); const nums = sampleK(35, 5, rnd); const special = 1 + Math.floor(rnd() * 12); return { pick:{ nums, special }, method:'Ngẫu nhiên có mã kiểm tra', why:'Không chiến lược nào vượt ngẫu nhiên ở 893 kỳ ngoài mẫu; 5 số và số đặc biệt sinh từ mã băm của kỳ.', rtp: cfg.rtp }; }
  const num = 1 + Math.floor(mulberry32(await seedOf('bingo18', key, 0))() * 6);
  return { pick:{ bet:{ type:'one', num } }, method: 'Cược “1 số” (hoàn trả 56,9%, cao nhất)', why: 'Không cược nào thắng được nhà cái. Con số không đổi kỳ vọng nên sinh từ mã băm của kỳ.', rtp: 0.5694 };
}
function pickText(game, pick){ return describePick(game, pick); }

// ===================== KẾ HOẠCH MUA THEO NGÂN SÁCH =====================
function buyMinutes(){ const [h, m] = (state.settings.buyTime || '17:30').split(':').map(Number); return h*60 + m; }
function minutesOfDay(ms){ const p = vnParts(ms); return p.h*60 + p.mi; }
function bingoSlotFor(dateStr){
  // kỳ Bingo18 mua ở phiên mua hằng ngày: kỳ đầu tiên quay sau giờ mua + 3 phút
  const c = GAMES.bingo18; let k = Math.ceil((buyMinutes() + 3 - c.firstHour*60) / c.stepMin) + 1; if (k < 1) k = 1; if (k > c.perDay) k = c.perDay;
  const drawAt = bingoTime(dateStr, k); const expectedId = bingoFirstId(dateStr) + k - 1;
  return { game:'bingo18', date: dateStr, k, drawAt, closeAt: drawAt - c.cutoffMin*60000, expectedId, key: String(expectedId), estimated: bingoFirstKnown(dateStr) == null };
}
function lastDayOfMonth(y, m){ return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function eligibleSlots(game, y, m){
  // mọi kỳ trong tháng có thể mua tại phiên mua hằng ngày (giờ mua trước giờ khóa bán ít nhất 2 phút)
  const first = `${y}-${pad(m)}-01`, last = `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m))}`; const buy = buyMinutes();
  if (game === 'bingo18'){ const out = []; for (let d = first; d <= last; d = addDays(d, 1)) out.push(bingoSlotFor(d)); return out; }
  return slotsBetween(game, first, last).filter(s => minutesOfDay(s.closeAt) >= buy + 2);
}
function pickEven(list, n){ if (n >= list.length) return list.slice(); const out = []; for (let i = 0; i < n; i++) out.push(list[Math.floor((i + 0.5) * list.length / n)]); return out; }
const planCache = {};
function monthPlan(y, m){
  const ck = `${y}-${m}-${JSON.stringify(state.settings.plan)}-${state.settings.budget}-${state.settings.buyTime}`; if (planCache[ck]) return planCache[ck];
  const T = Math.max(0, Math.floor((state.settings.budget || 0) / 10000)); let remaining = T; const plan = { games: {}, total: 0, cost: 0, loss: 0, y, m };
  for (const g of PRIORITY){ const ps = state.settings.plan[g]; if (!ps || !ps.on) continue; const E = eligibleSlots(g, y, m); const target = ps.target != null ? Number(ps.target) : E.length; const n = Math.max(0, Math.min(target, E.length, remaining)); remaining -= n;
    const chosen = pickEven(E, n); for (const s of chosen) s.planned = true; plan.games[g] = { slots: chosen, eligible: E.length, n }; plan.total += n; plan.cost += n * GAMES[g].stake; plan.loss += n * GAMES[g].stake * (1 - GAMES[g].rtp); }
  for (const k in planCache) delete planCache[k]; planCache[ck] = plan; return plan;
}
function plannedSlots(game, fromDate, toDate){
  // các kỳ đã lên kế hoạch cho game trong khoảng ngày (có thể qua nhiều tháng)
  const out = []; let [y, m] = fromDate.split('-').map(Number); const [ey, em] = toDate.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)){ const p = monthPlan(y, m); for (const s of ((p.games[game] || {}).slots || [])) if (s.date >= fromDate && s.date <= toDate) out.push(s); m++; if (m > 12){ m = 1; y++; } }
  return out;
}
function nextPlanned(game, nowMs){ const from = vnDate(nowMs); const to = addDays(from, 45); for (const s of plannedSlots(game, from, to)){ if (s.closeAt > nowMs){ if (game !== 'bingo18') s.expectedId = expectedIdForSlot(game, s.date, s.ti); return s; } } return null; }
function nextSlot(game, nowMs){ return nextPlanned(game, nowMs); }
function pastSlots(game, fromDate, toMs){ return plannedSlots(game, fromDate, vnDate(toMs)).filter(s => s.closeAt <= toMs).map(s => { if (game !== 'bingo18' && s.expectedId == null) s.expectedId = expectedIdForSlot(game, s.date, s.ti); return s; }); }
function ticketFor(game, key){ return state.tickets.find(t => t.game === game && t.key === key) || null; }
function startDate(){ if (state.settings.startDate) return state.settings.startDate; const first = state.tickets.slice().sort((a,b)=>a.confirmedAt-b.confirmedAt)[0]; return first ? vnDate(first.confirmedAt) : vnDate(Date.now()); }

// ===================== VÉ, QUYẾT TOÁN, SỔ =====================
async function confirmBuy(game, slot){
  const sug = state.picks[game]; if (!sug) return; const now = Date.now(); if (now >= slot.closeAt) return;
  const t = { id: `${game}_${drawKeyOf(game, slot).replace(/[^0-9A-Za-z-]/g,'_')}`, game, key: drawKeyOf(game, slot), drawDate: slot.date, ti: slot.ti || 0, drawId: slot.expectedId, drawAt: slot.drawAt, pick: sug.pick, method: sug.method, stake: GAMES[game].stake, confirmedAt: now, bought: true, actual: null };
  state.tickets = state.tickets.filter(x => x.id !== t.id); state.tickets.push(t);
  if (!state.settings.startDate){ state.settings.startDate = vnDate(now); await dbSet('settings/main', state.settings); }
  await dbSet('tickets/' + t.id, t); renderAll();
}
async function undoBuy(t){ if (Date.now() >= t.drawAt - GAMES[t.game].cutoffMin*60000) return; state.tickets = state.tickets.filter(x => x.id !== t.id); await dbDelete('tickets/' + t.id); renderAll(); }
function settleTicket(t){ return settlePick({ game: t.game, pick: t.pick, drawDate: t.drawDate, ti: t.ti || 0, drawId: t.drawId, drawAt: t.drawAt, stake: t.stake }); }
function ledger(){
  const now = Date.now(); const rows = []; let cost = 0, ruleWin = 0, actual = 0, nOpen = 0, nUnv = 0, nSettled = 0, nProv = 0, nSkipped = 0, nConflict = 0;
  for (const t of state.tickets){ const s = settleTicket(t); cost += t.stake; let got = 0;
    if (s.status === 'settled' || s.status === 'provisional'){ const amt = s.prize.amount; got = amt == null ? (t.actual || 0) : (t.actual != null ? t.actual : afterTax(amt)); actual += got; if (amt != null) ruleWin += amt; if (s.status === 'settled') nSettled++; else nProv++; }
    else if (s.status === 'open') nOpen++; else if (s.status === 'conflict') nConflict++; else nUnv++;
    rows.push({ kind:'ticket', t, s, got, at: t.drawAt }); }
  const from = startDate();
  for (const g of GAME_ORDER) for (const slot of pastSlots(g, from, now)) if (!ticketFor(g, drawKeyOf(g, slot))){ nSkipped++; rows.push({ kind:'skipped', game: g, slot, at: slot.drawAt }); }
  rows.sort((a,b)=>b.at-a.at);
  const series = rows.filter(r => r.kind === 'ticket').sort((a,b)=>a.at-b.at); let cum = 0; const pts = series.map(r => { cum += r.got - r.t.stake; return { t: r.at, v: cum }; });
  return { rows, cost, ruleWin, actual, net: actual - cost, nOpen, nUnv, nSettled, nProv, nSkipped, nConflict, series: pts };
}

// ===================== RENDER =====================
let liveSlots = {};
async function renderAll(){ await renderToday(); renderSync(); renderTickets(); renderResults(); renderStrategy(); renderSettings(); renderRules(); }
function countdownText(ms){ if (ms <= 0) return 'hết hạn'; const s = Math.floor(ms/1000); const d = Math.floor(s/86400), h = Math.floor(s%86400/3600), m = Math.floor(s%3600/60), sec = s%60; if (d) return `${d} ngày ${h} giờ`; if (h) return `${h} giờ ${pad(m)} phút`; return `${m}:${pad(sec)}`; }
async function renderToday(){
  const now = Date.now(); const L = ledger(); let html = ''; liveSlots = {};
  const rowsOrder = GAME_ORDER.map(g => ({ g, slot: nextSlot(g, now) })).filter(x => x.slot).sort((a,b) => a.slot.closeAt - b.slot.closeAt);
  for (const { g, slot } of rowsOrder){ const cfg = GAMES[g]; liveSlots[g] = slot; const key = drawKeyOf(g, slot);
    if (!state.picks[g] || state.picks[g].key !== key){ const sug = await derivePick(g, slot); sug.key = key; state.picks[g] = sug; }
    const sug = state.picks[g]; const t = ticketFor(g, key); const closed = now >= slot.closeAt;
    const balls = sug.pick.nums ? sug.pick.nums.map(n => `<span class="ball">${pad(n)}</span>`).join('') + (sug.pick.special != null ? `<span class="ball special">ĐB ${pad(sug.pick.special)}</span>` : '') : sug.pick.num ? `<span class="ball wide">${sug.pick.num}</span>` : sug.pick.a ? `<span class="ball wide">${sug.pick.a}</span><span class="ball wide">${sug.pick.b}</span>` : `<span class="ball wide">1 số: ${sug.pick.bet.num}</span>`;
    let action;
    if (t) action = `<div class="done"><span class="tag ok">Đã mua ${fmtVN(t.confirmedAt).slice(11)}</span>${closed ? '' : `<button class="btn ghost" data-act="undo" data-id="${t.id}" type="button">Hoàn tác</button>`}</div>`;
    else if (closed) action = `<span class="tag open">Hết hạn, không chơi kỳ này</span>`;
    else action = `<button class="btn" data-act="buy" data-game="${g}" type="button">Đã mua vé này</button>`;
    html += `<li class="row" data-game="${g}"><div class="row__game"><h3>${esc(cfg.name)}</h3><p class="meta">Kỳ ${slot.expectedId != null ? '#' + (g==='bingo18' ? slot.expectedId : pad5(slot.expectedId)) : '?'}${slot.estimated ? ' (ước tính)' : ''}, quay ${fmtVN(slot.drawAt)}</p></div>
      <div class="row__pick"><div class="balls">${balls}</div><p class="meta">${esc(sug.method)}. Hoàn trả kỳ vọng ${(sug.rtp*100).toFixed(1)}%${cfg.jackpot ? ' chưa kể jackpot' : ''}.</p></div>
      <div class="row__time"><p class="meta">Khóa bán ${fmtVN(slot.closeAt).slice(11)}</p><p class="count ${closed ? 'is-closed' : ''}" data-countdown="${slot.closeAt}">${countdownText(slot.closeAt - now)}</p></div>
      <div class="row__action">${action}</div></li>`; }
  $('#todayList').innerHTML = html || '<li class="row"><p class="meta">Không có kỳ nào trong kế hoạch. Bật trò chơi hoặc tăng ngân sách ở tab Thiết lập.</p></li>';
  const box = (v, l, cls='') => `<div class="tally__item"><span class="tally__v num ${cls}">${v}</span><span class="tally__l">${l}</span></div>`;
  const p = vnParts(now); const mp = monthPlan(p.y, p.m); const monthKey = `${p.y}-${pad(p.m)}`; const boughtThisMonth = state.tickets.filter(t => t.drawDate && t.drawDate.startsWith(monthKey)).length;
  $('#tally').innerHTML = box(`${boughtThisMonth} / ${mp.total} vé`, `kế hoạch tháng ${p.m}: ${fmtMoney(mp.cost)}, kỳ vọng mất ≈ ${fmtMoney(mp.loss)} chưa kể jackpot`) + box(fmtMoney(L.cost), 'đã chi cho vé xác nhận mua') + box(fmtMoney(L.actual), 'thực nhận') + box(fmtMoney(L.net), 'lãi/lỗ lũy kế', L.net < 0 ? 'neg' : L.net > 0 ? 'pos' : '') + box(`${L.nOpen} chờ quay, ${L.nUnv + L.nConflict} chưa xác minh, ${L.nSkipped} không chơi`, 'tình trạng');
  $('#todayNote').innerHTML = state.canWrite ? '' : '<p class="meta">Bạn đang xem ở quyền chỉ đọc: nút “Đã mua” không lưu được.</p>';
  renderRecent(L);
}
function renderRecent(L){
  const rows = L.rows.slice(0, 8); if (!rows.length){ $('#recent').innerHTML = '<p class="meta">Chưa có vé nào. Khi bạn bấm “Đã mua vé này”, vé xuất hiện ở đây và được quyết toán khi kết quả về.</p>'; return; }
  $('#recent').innerHTML = `<table><thead><tr><th>Trò</th><th>Kỳ</th><th>Vé</th><th>Kết quả</th><th class="num">Thực nhận</th></tr></thead><tbody>${rows.map(r => r.kind === 'skipped' ? `<tr class="dim"><td>${esc(GAMES[r.game].short)}</td><td>${r.game==='bingo18'?'#'+r.slot.expectedId:fmtDate(r.slot.date)}</td><td colspan="2">Không chơi (không xác nhận mua trước giờ khóa)</td><td class="num">0 đ</td></tr>` : `<tr><td>${esc(GAMES[r.t.game].short)}</td><td>${r.t.game==='bingo18'?'#'+r.t.drawId:fmtDate(r.t.drawDate)}</td><td>${esc(pickText(r.t.game, r.t.pick))}</td><td>${r.s.draw ? esc(r.s.prize ? r.s.prize.label : '') + ' ' + statusTag(r.s.draw.status) : (r.s.status === 'open' ? 'chờ quay' : statusTag('missing'))}</td><td class="num">${(r.s.status==='settled'||r.s.status==='provisional') ? fmtMoney(r.got) : ''}</td></tr>`).join('')}</tbody></table>`;
}
function renderSync(){
  const now = Date.now(); let items = '';
  for (const g of GAME_ORDER){ if (GAMES[g].dataGame) continue; const last = lastKnown(g); const miss = dueMissing(g, now); const conflicts = allDraws(g).filter(d => d.status === 'conflict').length; let text, cls = 'ok';
    if (!last){ text = 'không có dữ liệu'; cls = 'open'; } else if (miss.length){ const n = g === 'bingo18' ? miss[0].count : miss.length; text = `${n} kỳ đã quay chưa có kết quả`; cls = 'wait'; } else text = `đủ đến kỳ #${g==='bingo18' ? last.id : pad5(last.id)}`;
    if (conflicts){ text += `, ${conflicts} kỳ nguồn mâu thuẫn`; cls = 'open'; }
    items += `<li><span>${esc(GAMES[g].short)}</span><span class="tag ${cls}">${esc(text)}</span></li>`; }
  $('#syncList').innerHTML = items;
  $('#syncMeta').textContent = state.updatesMeta ? `Lần cập nhật gần nhất qua Claude: ${fmtVN(state.updatesMeta.lastRunAt)}.` : 'Chưa có lần cập nhật nào qua Claude kể từ snapshot.';
}
function renderTickets(){
  const L = ledger(); const f = $('#ticketFilter').value; const rows = L.rows.filter(r => f === 'all' || (f === 'open' && r.kind === 'ticket' && r.s.status === 'open') || (f === 'unverified' && r.kind === 'ticket' && ['unverified','conflict','provisional'].includes(r.s.status)) || (f === 'settled' && r.kind === 'ticket' && r.s.status === 'settled') || (f === 'skipped' && r.kind === 'skipped'));
  if (!rows.length){ $('#ticketTable').innerHTML = '<p class="meta">Không có dòng nào cho bộ lọc này.</p>'; return; }
  const word = { open:'chờ quay', unverified:'chưa có kết quả', conflict:'nguồn mâu thuẫn', provisional:'tạm tính (1 nguồn)', settled:'đã tính' };
  $('#ticketTable').innerHTML = `<table><thead><tr><th>Trò</th><th>Kỳ và giờ quay</th><th>Vé</th><th>Phương pháp</th><th>Kết quả</th><th class="num">Trúng theo luật</th><th class="num">Thực nhận</th><th>Trạng thái</th></tr></thead><tbody>` + rows.map(r => { if (r.kind === 'skipped') return `<tr class="dim"><td>${esc(GAMES[r.game].short)}</td><td>${r.game==='bingo18'?'#'+r.slot.expectedId:(r.slot.expectedId!=null?'#'+pad5(r.slot.expectedId):fmtDate(r.slot.date))}<br><span class="meta">${fmtVN(r.slot.drawAt)}</span></td><td colspan="5">Không chơi: không xác nhận mua trước ${fmtVN(r.slot.closeAt).slice(11)}</td><td><span class="tag">không chơi</span></td></tr>`;
    const t = r.t, s = r.s; const prizeTxt = s.prize ? (s.prize.amount == null ? s.prize.label + ' (nhập số tiền)' : (s.prize.amount ? `${s.prize.label}, ${fmtMoney(s.prize.amount)}` : 'không trúng')) : '';
    const actualDefault = s.prize && s.prize.amount != null ? afterTax(s.prize.amount) : null; const actualVal = t.actual != null ? t.actual : actualDefault;
    return `<tr><td>${esc(GAMES[t.game].short)}</td><td>#${t.game==='bingo18'?t.drawId:pad5(t.drawId||0)}<br><span class="meta">${fmtVN(t.drawAt)}</span></td><td>${esc(pickText(t.game, t.pick))}<br><span class="meta">mua ${fmtVN(t.confirmedAt, true)}</span></td><td class="meta">${esc(t.method)}</td><td>${s.draw ? esc(resText(t.game, s.draw.res)) + ' ' + statusTag(s.draw.status) : ''}</td><td class="num">${prizeTxt}</td><td class="num">${(s.status==='settled'||s.status==='provisional') ? `<label class="visually-hidden" for="act_${t.id}">Thực nhận</label><input class="input" id="act_${t.id}" type="number" data-act="actual" data-id="${t.id}" value="${actualVal==null?'':actualVal}">` : ''}</td><td><span class="tag ${s.status==='settled'?'ok':s.status==='open'?'':'wait'}">${word[s.status]}</span></td></tr>`; }).join('') + '</tbody></table>';
}
function renderResults(){
  const g = $('#resGame').value || 'power655'; const n = Number($('#resCount').value || 30); const list = allDraws(g); const now = Date.now(); const miss = dueMissing(g, now);
  const cnt = { official:0, verified:0, single:0, conflict:0 }; for (const d of list) cnt[d.status] = (cnt[d.status]||0)+1;
  $('#resStatus').innerHTML = `<p class="meta">${list.length.toLocaleString('vi-VN')} kỳ trong kho: ${cnt.official} chính thức, ${cnt.verified} khớp 2 nguồn, ${cnt.single} mới 1 nguồn, ${cnt.conflict} mâu thuẫn.${miss.length ? ` Còn ${(g==='bingo18'?miss[0].count:miss.length)} kỳ đã quay chưa có kết quả.` : ''}</p>`;
  const rows = list.slice(-n).reverse();
  const missRows = g === 'bingo18' ? '' : miss.slice().reverse().map(m => `<tr class="dim"><td>#${pad5(m.expectedId)} dự kiến</td><td>${fmtDate(m.date)}</td><td>chưa có kết quả</td><td>${statusTag('missing')}</td><td></td></tr>`).join('');
  $('#resTable').innerHTML = `<table><thead><tr><th>Kỳ</th><th>Ngày</th><th>Kết quả</th><th>Trạng thái</th><th>Nguồn</th></tr></thead><tbody>${missRows}${rows.map(d => `<tr><td>#${g==='bingo18'?d.id:pad5(d.id)}</td><td>${fmtDate(d.date)}</td><td>${esc(resText(g, d.res))}</td><td>${statusTag(d.status)}${d.note ? `<br><span class="meta">${esc(d.note)}</span>` : ''}</td><td class="meta">${esc(d.srcs.join(', '))}</td></tr>`).join('')}</tbody></table>`;
}
function renderStrategy(){
  let html = '';
  for (const g of GAME_ORDER){ if (GAMES[g].dataGame) continue; const e = state.engine[g]; const cfg = GAMES[g];
    html += `<h2>${esc(cfg.name)}${g === 'max3d' ? ' (dùng chung cho Max 3D+)' : ''}</h2><p class="meta">${e.tested.toLocaleString('vi-VN')} kỳ ngoài mẫu. Mốc: ${esc(e.baselineText)}. ${e.active ? `Đang dùng: ${esc(e.active.name)}${e.active.weak ? ' (yếu, đạt ngưỡng nhờ gộp Max 3D và 3D Pro)' : ''}.` : (g === 'bingo18' ? 'Không tín hiệu nào đạt ngưỡng; chỉ loại cược quyết định mức lỗ.' : 'Không tín hiệu nào đạt ngưỡng; dùng ngẫu nhiên.')}${e.pooled ? ` Gộp hai sản phẩm: chữ số hàng đơn vị nóng ra ${(e.pooled.mean*100).toFixed(2)}% (z ${e.pooled.z.toFixed(2)}, ${e.pooled.n.toLocaleString('vi-VN')} số).` : ''}</p>`;
    html += `<div class="scroll"><table><thead><tr><th>Chiến lược</th><th class="num">n</th><th class="num">Kết quả</th><th class="num">Mốc</th><th class="num">z</th><th>Nửa đầu, nửa sau</th>${g==='bingo18'?'<th class="num">Hoàn trả thực, lý thuyết</th>':''}<th>Kết luận</th></tr></thead><tbody>` + e.table.map(r => { const fv = v => (e.kind==='lotto' ? v.toFixed(3) : (v*100).toFixed(2)+'%'); const fh = v => (v>0?'+':'') + (e.kind==='lotto' ? v.toFixed(3) : (v*100).toFixed(2)+'%');
      let verdict; if (r.key.includes('random')) verdict = 'mốc so sánh'; else if (r.pass) verdict = '<span class="tag ok">đạt ngưỡng</span>' + (r.weak ? ' <span class="tag wait">yếu</span>' : ''); else if (r.z >= 2) verdict = '<span class="tag wait">chưa đủ bằng chứng</span>'; else verdict = 'không khác ngẫu nhiên';
      return `<tr><td>${esc(r.name)}${r.pooledZ != null ? `<br><span class="meta">gộp 2 sản phẩm: z ${r.pooledZ.toFixed(2)}</span>` : ''}</td><td class="num">${r.n.toLocaleString('vi-VN')}</td><td class="num">${fv(r.mean)}</td><td class="num">${fv(r.baseline)}</td><td class="num">${r.z.toFixed(2)}</td><td>${fh(r.halves[0])}, ${fh(r.halves[1])}</td>${g==='bingo18'?`<td class="num">${(r.rtp*100).toFixed(1)}%, ${(r.rtpExp*100).toFixed(1)}%</td>`:''}<td>${verdict}</td></tr>`; }).join('') + '</tbody></table></div>'; }
  html += `<h2>Quy tắc đổi phương pháp</h2><p>Mỗi kỳ có kết quả xác minh, bảng trên được tính lại walk-forward (kỳ t chỉ dùng kỳ trước t). Một chiến lược được dùng khi z ≥ 3,3 so với mốc ngẫu nhiên, đủ số kỳ (Power và Mega từ 300 kỳ; chữ số Max 3D từ 3.000 số quay; Bingo18 từ 2.000 kỳ) và lệch dương ở cả hai nửa. Ngưỡng cố định trước để bù cho việc thử khoảng mười chiến lược và theo dõi liên tục. Đang dùng mà nửa sau chuyển âm hoặc z tụt dưới ngưỡng thì tự quay về ngẫu nhiên. Một chuỗi thua ngắn không đổi được phương pháp, và ngay cả tín hiệu đạt ngưỡng cũng chỉ giảm mức lỗ kỳ vọng.</p>`;
  $('#strategyBody').innerHTML = html;
}
function renderSettings(){
  const s = state.settings; $('#setSalt').value = s.salt; $('#setBuy').value = s.buyTime; $('#setPopular').value = s.avoidPopular ? '1' : '0'; $('#setStart').value = s.startDate || ''; $('#setBudget').value = s.budget; $('#setEmail').value = s.email || '';
  const p = vnParts(Date.now()); const mp = monthPlan(p.y, p.m);
  $('#planTable').innerHTML = `<table><thead><tr><th>Trò</th><th>Chơi</th><th class="num">Kỳ mua được tháng này</th><th class="num">Số vé mỗi tháng</th><th class="num">Hoàn trả kỳ vọng</th><th>Ghi chú</th></tr></thead><tbody>` + PLAN_ORDER.map(g => { const ps = s.plan[g] || { on:false, target:null }; const E = eligibleSlots(g, p.y, p.m).length; const n = mp.games[g] ? mp.games[g].n : 0; const cfg = GAMES[g];
    return `<tr><td>${esc(cfg.name)}</td><td><input type="checkbox" data-plan-on="${g}" ${ps.on ? 'checked' : ''} aria-label="Chơi ${esc(cfg.name)}"></td><td class="num">${E}</td><td class="num"><input class="input" type="number" min="0" max="${E}" data-plan-target="${g}" value="${ps.target != null ? ps.target : ''}" placeholder="${n}" style="width:90px"></td><td class="num">${(cfg.rtp*100).toFixed(1)}%${cfg.jackpot ? ' + jackpot' : ''}</td><td class="meta">${esc(cfg.rtpNote || (g === 'max3dplus' ? 'cùng kỳ quay với Max 3D, mặc định tắt' : g === 'bingo18' ? 'cược “1 số”, hoàn trả cao nhất' : ''))}</td></tr>`; }).join('') + `</tbody></table><p class="meta" style="margin-top:8px">Tháng ${p.m}: ${mp.total} vé = ${fmtMoney(mp.cost)} trong ngân sách ${fmtMoney(s.budget)}; kỳ vọng mất ≈ ${fmtMoney(mp.loss)} (chưa kể phần jackpot, vốn cực hiếm). Để trống số vé = chơi mọi kỳ mua được, theo thứ tự ưu tiên hoàn trả; khi hết ngân sách, trò xếp sau được chia đều các kỳ còn lại.</p>`;
  $('#claudeCmd').value = `Cập nhật Vietlott Fortune (artifact ${location.href.split('#')[0]}): chạy fortune_daily.py với mốc kỳ hiện có, đối chiếu ≥ 2 nguồn, ghi các tài liệu JSON vào collection "updates" của artifact bằng write_db, cập nhật meta/sync, rồi gửi email kế hoạch mua hôm nay và kết quả vé đã mua tới ${s.email || 'email đã cấu hình'}. Không điền kỳ chưa xác minh.`;
  const S = SNAP.sources; $('#srcTable').innerHTML = `<table><thead><tr><th>Nguồn</th><th>Mô tả</th><th>Liên kết</th></tr></thead><tbody>${Object.keys(S).map(k => `<tr><td>${esc(k)}</td><td>${esc(S[k].label)}</td><td>${S[k].url ? `<a href="${esc(S[k].url)}" target="_blank" rel="noopener">${esc(S[k].url.replace('https://',''))}</a>` : ''}</td></tr>`).join('')}<tr><td>official:vietlott.vn</td><td>Trang kết quả chính thức</td><td><a href="https://vietlott.vn/vi/trung-thuong/ket-qua-trung-thuong/winning-number-655" target="_blank" rel="noopener">vietlott.vn, kết quả trúng thưởng</a></td></tr><tr><td>official:vietlott-sms</td><td>Bingo18 chỉ công bố trên ứng dụng Vietlott SMS</td><td><a href="https://www.vietlott-sms.vn/bingo18/" target="_blank" rel="noopener">vietlott-sms.vn/bingo18</a></td></tr></tbody></table>`;
  let gh = '';
  for (const g of GAME_ORDER){ if (GAMES[g].dataGame) continue; const list = allDraws(g); if (!list.length) continue; const gaps = []; for (let i = 1; i < list.length; i++) if (list[i].id !== list[i-1].id + 1) gaps.push([list[i-1].id+1, list[i].id-1]); const total = gaps.reduce((s,[a,b]) => s + (b-a+1), 0);
    gh += `<li><b>${esc(GAMES[g].name)}</b>: kho từ kỳ #${g==='bingo18'?list[0].id:pad5(list[0].id)} (${fmtDate(list[0].date)}). ${gaps.length ? `Thiếu ${total.toLocaleString('vi-VN')} kỳ trong ${gaps.length} đoạn.` : 'Không thiếu kỳ nào trong dãy.'}${g==='bingo18' ? ' Giai đoạn 10/09/2022 đến 02/12/2024 chưa có nguồn công khai.' : ''}</li>`; }
  $('#gapList').innerHTML = gh;
}
function renderRules(){
  $('#rulesBody').innerHTML = `<div class="scroll"><table><thead><tr><th>Trò</th><th>Lịch quay (giờ Việt Nam)</th><th>Khóa bán</th><th>Vé 10.000 đ</th><th>Giải dùng để tính trúng</th></tr></thead><tbody>
  <tr><td>Power 6/55</td><td>Thứ 3, 5, 7 lúc 18:00</td><td>17:45</td><td>6 số khác nhau trong 01 đến 55</td><td>6/6 Jackpot 1 từ 30 tỷ; 5/6 và số đặc biệt Jackpot 2 từ 3 tỷ; 5/6: 40.000.000; 4/6: 500.000; 3/6: 50.000</td></tr>
  <tr><td>Mega 6/45</td><td>Thứ 4, 6, Chủ nhật lúc 18:00</td><td>17:45</td><td>6 số khác nhau trong 01 đến 45</td><td>6/6 Jackpot từ 12 tỷ; 5/6: 10.000.000; 4/6: 300.000; 3/6: 30.000</td></tr>
  <tr><td>Lotto 5/35</td><td>Hằng ngày 13:00 và 21:00</td><td>12:30 và 20:30</td><td>5 số trong 01 đến 35 và 1 số đặc biệt trong 01 đến 12</td><td>5 số và đặc biệt: Độc đắc từ 6 tỷ (vượt 12 tỷ không ai trúng thì kỳ 21:00 hôm sau chia cho các giải dưới); 5 số: 10.000.000; 4 số và đặc biệt: 5.000.000; 4 số: 500.000; 3 số và đặc biệt: 100.000; 3 số: 30.000; chỉ trúng số đặc biệt (kèm 0 đến 2 số): 10.000. Kỳ chia giải trả cao hơn bảng này, nhập tay số thực nhận.</td></tr>
  <tr><td>Max 3D</td><td>Thứ 2, 4, 6 lúc 18:00</td><td>17:45</td><td>1 bộ 3 chữ số, cách chơi cơ bản</td><td>trùng 1 trong 2 số Đặc biệt: 1.000.000; 1 trong 4 giải Nhất: 350.000; 1 trong 6 giải Nhì: 210.000; 1 trong 8 giải Ba: 100.000</td></tr>
  <tr><td>Max 3D+</td><td>Dò trên kết quả Max 3D (thứ 2, 4, 6 lúc 18:00)</td><td>17:45</td><td>2 bộ 3 chữ số</td><td>cả hai trùng 2 số Đặc biệt (không cần thứ tự): 1 tỷ; cả hai trong 4 giải Nhất: 40 triệu; trong 6 giải Nhì: 10 triệu; trong 8 giải Ba: 5 triệu; cả hai trong 20 số bất kỳ: 1 triệu; một số trùng Đặc biệt: 150.000; một số trùng Nhất/Nhì/Ba: 40.000 (tính cho từng số)</td></tr>
  <tr><td>Max 3D Pro</td><td>Thứ 3, 5, 7 lúc 18:00</td><td>17:45</td><td>2 bộ 3 chữ số A và B</td><td>đúng thứ tự 2 số Đặc biệt: 2 tỷ; ngược thứ tự: 400 triệu; cả hai trong 4 giải Nhất: 30 triệu; trong 6 giải Nhì: 10 triệu; trong 8 giải Ba: 4 triệu; cả hai trong 20 số: 1 triệu; một số trùng Đặc biệt: 100.000; một số trùng 18 số còn lại: 40.000</td></tr>
  <tr><td>Bingo18</td><td>Mỗi 6 phút, 159 kỳ một ngày từ 06:00</td><td>ngay trước kỳ quay (chưa có quy định chính thức theo giây)</td><td>cược “1 số” 10.000 đ, tối đa 1.000.000 đ mỗi kỳ</td><td>số chọn xuất hiện 1, 2 hoặc 3 lần: 12.000, 20.000, 30.000 đồng; các cược khác hoàn trả 50% đến 56%</td></tr></tbody></table></div>
  <h2>Nguồn và giả định</h2><ul><li>Giờ khóa bán 17:45 của các trò 18:00 theo quy định kênh Vietlott SMS (15 phút trước giờ quay); ứng dụng ngân hàng/ví nhúng cùng kênh nên được giả định giống nhau. Phiên mua mặc định 17:30 để còn dư 15 phút.</li><li>Lotto 5/35 ngừng bán 30 phút trước giờ quay; kỳ lẻ quay 13:00, kỳ chẵn quay 21:00 (quan sát từ dữ liệu, không phải quy định).</li><li>Mọi trò đều được thiết kế trả thưởng khoảng 55% doanh thu; với các trò jackpot, phần lớn 55% đó nằm trong jackpot nên người chơi ít vé gần như chỉ nhận được phần giải cố định (13% đến 17%).</li><li>Kỳ dự kiến đếm theo lịch tuần; nghỉ lễ làm số kỳ lệch nhưng vé được đối chiếu theo ngày và giờ quay nên vẫn tính đúng. Số kỳ Bingo18 ước tính từ mốc #194944 lúc 06:00 ngày 07/11/2026 với 159 kỳ một ngày.</li><li>Thuế 10% trên phần giải vượt 10 triệu đồng; số thực nhận do bạn xác nhận. Jackpot và kỳ chia giải Lotto không tính được từ bảng giải; nếu trúng, nhập tay.</li><li>“Khớp 2 nguồn” là khớp giữa hai bản cào độc lập của vietlott.vn, chưa phải xác nhận chính thức.</li></ul>`;
}

// ===================== NHẮC LỊCH (.ics) =====================
function icsText(){
  const rem = state.settings.reminderMin || 15; const email = state.settings.email || ''; const [bh, bm] = (state.settings.buyTime || '17:30').split(':').map(Number);
  const start = `${pad(bh)}${pad(bm)}00`; const stamp = new Date().toISOString().replace(/[-:]/g,'').slice(0,15) + 'Z';
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vietlott Fortune//VI','CALSCALE:GREGORIAN','X-WR-CALNAME:Vietlott Fortune','X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'BEGIN:VEVENT','UID:vietlott-fortune-daily@vietlott-fortune',`DTSTAMP:${stamp}`,`DTSTART;TZID=Asia/Ho_Chi_Minh:20261108T${start}`,'DURATION:PT15M','RRULE:FREQ=DAILY','SUMMARY:Mua vé Vietlott (xem Vietlott Fortune)','DESCRIPTION:Mở Vietlott Fortune, mua đúng các vé trong kế hoạch hôm nay và bấm Đã mua. Các trò 18:00 khóa bán 17:45; Lotto 5/35 21:00 khóa bán 20:30.',
    'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Mua vé Vietlott',`TRIGGER:-PT${rem}M`,'END:VALARM'];
  if (email) lines.push('BEGIN:VALARM','ACTION:EMAIL','SUMMARY:Mua vé Vietlott','DESCRIPTION:Mở Vietlott Fortune và mua các vé trong kế hoạch hôm nay.',`ATTENDEE:mailto:${email}`,`TRIGGER:-PT${rem}M`,'END:VALARM');
  lines.push('END:VEVENT','END:VCALENDAR'); return lines.join('\r\n');
}
async function saveFile(filename, data, msgEl){ if (state.downloads){ try { await state.downloads.save({ filename, data }); msgEl.textContent = 'Đã lưu tệp.'; return; } catch(e){ if (e && e.code === 'declined'){ msgEl.textContent = 'Bạn đã hủy.'; return; } } } const ta = document.createElement('textarea'); ta.className = 'input'; ta.value = data; ta.readOnly = true; msgEl.textContent = 'Không lưu được tệp trong giao diện này; sao chép nội dung: '; msgEl.appendChild(ta); }

// ===================== NHẬP LIỆU =====================
function parseResult(g, text){ const nums = text.trim().split(/[\s,;-]+/).filter(Boolean);
  if (g === 'power655'){ const v = nums.map(Number); return v.length === 7 && new Set(v.slice(0,6)).size === 6 && v.every(x => x>=1 && x<=55) && !v.slice(0,6).includes(v[6]) ? v.slice(0,6).sort((a,b)=>a-b).concat([v[6]]) : null; }
  if (g === 'mega645'){ const v = nums.map(Number); return v.length === 6 && new Set(v).size === 6 && v.every(x => x>=1 && x<=45) ? v.sort((a,b)=>a-b) : null; }
  if (g === 'bingo18'){ const v = nums.map(Number); return v.length === 3 && v.every(x => x>=1 && x<=6) ? v : null; }
  if (g === 'lotto535'){ const v = nums.map(Number); return v.length === 6 && new Set(v.slice(0,5)).size === 5 && v.slice(0,5).every(x => x>=1 && x<=35) && v[5] >= 1 && v[5] <= 12 ? v.slice(0,5).sort((a,b)=>a-b).concat([v[5]]) : null; }
  if (g === 'max3dplus') g = 'max3d';
  const s = nums.join(''); return nums.length === 20 && nums.every(x => /^\d{3}$/.test(x)) ? s : null; }
function importText(text, name){
  const batches = []; let n = 0; const lines = text.split(/\r?\n/).filter(l => l.trim()); const byGame = {}; const push = (g, row) => { (byGame[g] = byGame[g] || []).push(row); n++; };
  if (name.endsWith('.json') && !name.endsWith('.jsonl')){ try { const j = JSON.parse(text); if (j.tickets) for (const t of j.tickets) if (!state.tickets.find(x => x.id === t.id)) state.tickets.push(t); if (j.manual) for (const m of j.manual) if (!state.manual.find(x => x.id === m.id)) state.manual.push(m); lsSave(); return { batches, msg: 'Đã nhập sao lưu vé và kết quả thủ công.' }; } catch(e){ return { batches, msg: 'Tệp .json không đọc được.' }; } }
  for (const l of lines){ let r; try { r = JSON.parse(l); } catch(e){ continue; } if (!r || !r.id || !r.date || !r.result) continue; const id = Number(r.id);
    if (Array.isArray(r.result) && r.result.length === 7) push('power655', [id, r.date, r.result]); else if (Array.isArray(r.result) && r.result.length === 6) push(/535/.test(name) ? 'lotto535' : 'mega645', [id, r.date, r.result]); else if (Array.isArray(r.result) && r.result.length === 3) push('bingo18', [id, r.date, r.result]);
    else if (r.result && r.result['Giải Đặc biệt']){ const s = ['Giải Đặc biệt','Giải Nhất','Giải Nhì','Giải ba'].map(k => (r.result[k]||[]).join('')).join(''); if (s.length === 60) push(/pro/i.test(name) ? 'max3dpro' : 'max3d', [id, r.date, s]); } }
  for (const g in byGame){ const rows = byGame[g]; for (let i = 0; i < rows.length; i += 400) batches.push({ id: `${g}_${Date.now()}_${i}`, game: g, src: 'import:' + name.replace(/[^a-z0-9._-]/gi,'_'), rows: rows.slice(i, i+400), importedAt: Date.now() }); }
  return { batches, msg: n ? `Đã nhập ${n.toLocaleString('vi-VN')} kỳ từ ${name}.` : 'Không nhận ra định dạng. Hỗ trợ .jsonl của các kho GitHub hoặc .json sao lưu của trang.' };
}

// ===================== SỰ KIỆN =====================
function bindEvents(){
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; for (const x of $('#tabs').children) x.setAttribute('aria-selected', x === b ? 'true' : 'false'); for (const p of document.querySelectorAll('section.panel')) p.hidden = p.id !== 'tab-' + b.dataset.tab; });
  $('#todayList').addEventListener('click', async e => { const b = e.target.closest('button[data-act]'); if (!b) return; if (b.dataset.act === 'buy'){ b.disabled = true; await confirmBuy(b.dataset.game, liveSlots[b.dataset.game]); } else if (b.dataset.act === 'undo'){ const t = state.tickets.find(x => x.id === b.dataset.id); if (t) await undoBuy(t); } });
  $('#ticketFilter').addEventListener('change', renderTickets);
  $('#ticketTable').addEventListener('change', async e => { const el = e.target.closest('input[data-act="actual"]'); if (!el) return; const t = state.tickets.find(x => x.id === el.dataset.id); if (!t) return; t.actual = el.value === '' ? null : Number(el.value); await dbSet('tickets/' + t.id, t); await renderToday(); });
  $('#resGame').addEventListener('change', renderResults); $('#resCount').addEventListener('change', renderResults);
  $('#mGame').addEventListener('change', () => { $('#mHint').textContent = { power655:'6 số rồi số đặc biệt, cách nhau bằng dấu cách: 06 20 34 41 49 52 36', mega645:'6 số: 01 10 37 38 39 45', lotto535:'5 số rồi số đặc biệt (1 đến 12): 06 10 23 25 33 05', max3dplus:'Max 3D+ dùng kết quả Max 3D: nhập ở mục Max 3D', max3d:'20 bộ ba số theo thứ tự Đặc biệt (2), Nhất (4), Nhì (6), Ba (8)', max3dpro:'20 bộ ba số theo thứ tự Đặc biệt (2), Nhất (4), Nhì (6), Ba (8)', bingo18:'3 số từ 1 đến 6: 2 4 6' }[$('#mGame').value]; });
  $('#mSave').addEventListener('click', async () => { const g = $('#mGame').value, id = Number($('#mId').value), date = $('#mDate').value, src = $('#mSrc').value; const parsed = parseResult(g, $('#mRes').value); const err = $('#mErr'); if (!id || !date || !parsed){ err.textContent = 'Cần số kỳ, ngày và kết quả đúng định dạng; chưa lưu.'; return; } err.textContent = '';
    const m = { id: `${g}_${id}_${src.replace(/[^a-z0-9]/gi,'_')}`, game: g === 'max3dplus' ? 'max3d' : g, draw: id, date, res: parsed, src, enteredAt: Date.now() }; state.manual = state.manual.filter(x => x.id !== m.id); state.manual.push(m); await dbSet('manual/' + m.id, m); rebuildDraws(); await renderAll(); $('#mHint').textContent = `Đã lưu kết quả kỳ #${id} với nguồn ${src}.`; });
  $('#saveSettings').addEventListener('click', async () => { const s = state.settings; s.salt = $('#setSalt').value.trim() || DEFAULT_SETTINGS.salt; s.buyTime = /^\d{2}:\d{2}$/.test($('#setBuy').value) ? $('#setBuy').value : s.buyTime; s.avoidPopular = $('#setPopular').value === '1'; s.startDate = $('#setStart').value || s.startDate; s.budget = Math.max(0, Number($('#setBudget').value) || 0); s.email = $('#setEmail').value.trim();
    for (const el of document.querySelectorAll('[data-plan-on]')) { const g = el.dataset.planOn; s.plan[g] = s.plan[g] || { on:false, target:null }; s.plan[g].on = el.checked; }
    for (const el of document.querySelectorAll('[data-plan-target]')) { const g = el.dataset.planTarget; s.plan[g] = s.plan[g] || { on:false, target:null }; s.plan[g].target = el.value === '' ? null : Math.max(0, Number(el.value)); }
    state.picks = {}; await dbSet('settings/main', s); await renderAll(); $('#setMsg').textContent = 'Đã lưu thiết lập.'; });
  $('#icsBtn').addEventListener('click', () => saveFile('vietlott-fortune-nhac-lich.ics', icsText(), $('#icsMsg')));
  $('#copyCmd').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#claudeCmd').value); $('#copyCmd').textContent = 'Đã sao chép'; } catch(e){ $('#claudeCmd').select(); } });
  $('#importFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; const r = importText(await f.text(), f.name); $('#importMsg').textContent = r.msg; for (const b of r.batches){ state.imports.push(b); await dbSet('imports/' + b.id, b); } if (r.batches.length){ rebuildDraws(); await renderAll(); } e.target.value = ''; });
  $('#exportBtn').addEventListener('click', () => saveFile('vietlott-fortune-sao-luu.json', JSON.stringify({ exportedAt: new Date().toISOString(), tickets: state.tickets, manual: state.manual, settings: state.settings }, null, 1), $('#exportMsg')));
}
function tick(){ const now = Date.now(); let expired = false; for (const el of document.querySelectorAll('[data-countdown]')){ const left = Number(el.dataset.countdown) - now; el.textContent = countdownText(left); if (left <= 0 && !el.classList.contains('is-closed')){ el.classList.add('is-closed'); expired = true; } } $('#clock').textContent = fmtVN(now, true); if (expired) renderAll(); }

// ===================== KHỞI ĐỘNG =====================
async function connectStore(){
  const setStatus = (t) => { $('#storeStatus').textContent = t; };
  lsLoad();
  let db = null, user = null, downloads = null;
  try { [db, user, downloads] = await Promise.all([claude.use('db'), claude.use('user'), claude.use('downloads')]); } catch(e){ db = null; }
  state.downloads = downloads;
  if (!db){ setStatus('Lưu trên trình duyệt này (ngoài bộ nhớ artifact).'); await renderAll(); return; }
  state.db = db; state.user = user; try { const w = user && await user.can('data.write'); if (w === false) state.canWrite = false; } catch(e){}
  let loaded = 0; const timer = setTimeout(() => { if (loaded < 4) setStatus('Bộ nhớ artifact chưa phản hồi; đang hiển thị bản tạm.'); }, 10000);
  const done = () => { loaded++; if (loaded >= 4){ clearTimeout(timer); setStatus('Đã kết nối bộ nhớ artifact.'); } };
  db.collection('tickets').onSnapshot(snap => { state.tickets = snap.docs.map(d => d.data()); if (!snap.metadata.fromCache) done(); renderAll(); }, err => setStatus('Bộ nhớ artifact lỗi (' + err.code + '); đang dùng bản tạm.'));
  db.collection('manual').onSnapshot(snap => { state.manual = snap.docs.map(d => d.data()); if (!snap.metadata.fromCache) done(); rebuildDraws(); renderAll(); }, err => console.warn(err));
  db.collection('imports').onSnapshot(snap => { state.imports = snap.docs.map(d => d.data()); rebuildDraws(); renderAll(); }, err => console.warn(err));
  db.collection('updates').onSnapshot(snap => { state.updates = snap.docs.map(d => d.data()); if (!snap.metadata.fromCache) done(); rebuildDraws(); renderAll(); }, err => console.warn(err));
  db.doc('settings/main').onSnapshot(snap => { if (snap.exists) mergeSettings(snap.data()); state.picks = {}; if (!snap.metadata.fromCache) done(); renderAll(); }, err => console.warn(err));
  db.doc('meta/sync').onSnapshot(snap => { state.updatesMeta = snap.exists ? snap.data() : null; renderSync(); }, err => console.warn(err));
}
async function init(){
  $('#builtAt').textContent = fmtVN(Date.parse(SNAP.built));
  for (const sel of ['#resGame','#mGame']) $(sel).innerHTML = GAME_ORDER.filter(g => !GAMES[g].dataGame).map(g => `<option value="${g}">${GAMES[g].name}</option>`).join('');
  $('#mDate').value = vnDate(Date.now()); $('#mGame').dispatchEvent(new Event('change'));
  rebuildDraws(); bindEvents(); await renderAll(); setInterval(tick, 1000); tick(); connectStore();
}
init();
