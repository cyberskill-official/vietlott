
// ===================== CẤU HÌNH LUẬT CHƠI =====================
const GAMES = {
  power655: { name:'Power 6/55', short:'Power', N:55, k:6, days:[2,4,6], times:[[18,0]], cutoffMin:15, stake:10000,
    prizes:{5:40000000,4:500000,3:50000}, rtp:0.1345, rtpNote:'giải cố định; jackpot cộng dồn thêm kỳ vọng tùy giá trị', jackpot:true },
  mega645:  { name:'Mega 6/45', short:'Mega', N:45, k:6, days:[3,5,0], times:[[18,0]], cutoffMin:15, stake:10000,
    prizes:{5:10000000,4:300000,3:30000}, rtp:0.137, rtpNote:'giải cố định; jackpot cộng dồn thêm kỳ vọng tùy giá trị', jackpot:true },
  lotto535: { name:'Lotto 5/35', short:'Lotto 5/35', N:35, k:5, special:12, days:[0,1,2,3,4,5,6], times:[[13,0],[21,0]], cutoffMin:30, stake:10000,
    prizes:{ '5':10000000, '4s':5000000, '4':500000, '3s':100000, '3':30000, 'kk':10000 }, rtp:0.1735, rtpNote:'giải cố định 17,4%; Độc đắc từ 6 tỷ, kỳ chia giải trả cao hơn nhiều', jackpot:true },
  max3d:    { name:'Max 3D', short:'Max 3D', days:[1,3,5], times:[[18,0]], cutoffMin:15, stake:10000, prizes:{DB:1000000,G1:350000,G2:210000,G3:100000}, rtp:0.546 },
  max3dplus:{ name:'Max 3D+', short:'3D+', days:[1,3,5], times:[[18,0]], cutoffMin:15, stake:10000, dataGame:'max3d',
    prizes:{DB:1000000000,G1:40000000,G2:10000000,G3:5000000,G4:1000000,G5:150000,G6:40000}, rtp:0.548 },
  max3dpro: { name:'Max 3D Pro', short:'3D Pro', days:[2,4,6], times:[[18,0]], cutoffMin:15, stake:10000,
    prizes:{DB:2000000000,PDB:400000000,G1:30000000,G2:10000000,G3:4000000,G4:1000000,G5:100000,G6:40000}, rtp:0.551 },
  bingo18:  { name:'Bingo18', short:'Bingo18', perDay:159, firstHour:6, stepMin:6, cutoffMin:1, stake:10000, refDate:'2026-11-07', refFirstId:194944, rtp:0.5694,
    bets:{ one:{label:'1 số', rtp:0.5694, pay:[0,1.2,2.0,3.0]}, big:{label:'Lớn (12–18)', rtp:0.5625, pay:1.5}, small:{label:'Nhỏ (3–9)', rtp:0.5625, pay:1.5}, tie:{label:'Hòa (10–11)', rtp:0.5, pay:2.0},
           pair:{label:'2 số trùng (cụ thể)', rtp:0.5556, pay:7.5}, tripleAny:{label:'3 số trùng bất kỳ', rtp:0.5556, pay:20}, triple:{label:'3 số trùng cụ thể', rtp:0.5556, pay:120},
           sum:{label:'Cộng tổng', pay:{3:120,18:120,4:40,17:40,5:20,16:20,6:12,15:12,7:8,14:8,8:5.5,13:5.5,9:4.7,12:4.7,10:4.4,11:4.4}} } }
};
const GAME_ORDER = ['bingo18','max3d','max3dplus','max3dpro','lotto535','power655','mega645'];
const dataGameOf = g => GAMES[g].dataGame || g;
const SUM_P = {3:1,4:3,5:6,6:10,7:15,8:21,9:25,10:27,11:27,12:25,13:21,14:15,15:10,16:6,17:3,18:1};
const Z_THRESHOLD = 3.3, MIN_N_LOTTO = 300, MIN_N_DIGIT = 3000, MIN_N_BINGO = 2000;

// ===================== THỜI GIAN VIỆT NAM (UTC+7) =====================
const VN_OFF = 7*60*60*1000;
const pad = n => String(n).padStart(2,'0');
function vnParts(ms){ const d = new Date(ms + VN_OFF); return { y:d.getUTCFullYear(), m:d.getUTCMonth()+1, d:d.getUTCDate(), wd:d.getUTCDay(), h:d.getUTCHours(), mi:d.getUTCMinutes(), s:d.getUTCSeconds() }; }
function vnDate(ms){ const p = vnParts(ms); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; }
function msFromVN(dateStr, h=0, mi=0){ const [y,m,d] = dateStr.split('-').map(Number); return Date.UTC(y, m-1, d, h, mi) - VN_OFF; }
function addDays(dateStr, n){ const [y,m,d] = dateStr.split('-').map(Number); const t = new Date(Date.UTC(y, m-1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth()+1)}-${pad(t.getUTCDate())}`; }
function weekday(dateStr){ const [y,m,d] = dateStr.split('-').map(Number); return new Date(Date.UTC(y, m-1, d)).getUTCDay(); }
function daysBetween(a, b){ return Math.round((msFromVN(b) - msFromVN(a)) / 86400000); }
function fmtVN(ms, withSec){ const p = vnParts(ms); return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.mi)}${withSec?':'+pad(p.s):''}`; }
function fmtDate(dateStr){ const [y,m,d] = dateStr.split('-'); return `${d}/${m}/${y}`; }
function fmtMoney(v){ if (v == null) return '—'; const s = Math.round(Math.abs(v)).toLocaleString('vi-VN'); return (v < 0 ? '−' : '') + s + ' đ'; }

// ===================== KHO KẾT QUẢ ĐA NGUỒN =====================
// draws[game] = Map(id -> {id, date, votes:[{res, date, srcs:[...]}], note})
const draws = {};
function keyOf(game, res){ return Array.isArray(res) ? res.join(',') : String(res); }
function addVote(game, id, date, res, src, note){
  invalidateDraws(game); if (!draws[game]) draws[game] = new Map();
  id = Number(id);
  let rec = draws[game].get(id);
  if (!rec){ rec = { id, votes:[], note:null }; draws[game].set(id, rec); }
  const k = keyOf(game, res) + '|' + date;
  let v = rec.votes.find(x => x.k === k);
  if (!v){ v = { k, res, date, srcs:[] }; rec.votes.push(v); }
  for (const s of (Array.isArray(src)?src:[src])) if (!v.srcs.includes(s)) v.srcs.push(s);
  if (note) rec.note = note;
}
function consensus(rec){
  // trả về {res, date, status, srcs}; status: official | verified | single | conflict
  if (!rec || !rec.votes.length) return null;
  const official = rec.votes.filter(v => v.srcs.some(s => s.startsWith('official:')));
  if (official.length === 1 && rec.votes.length === 1) return { ...official[0], status:'official' };
  if (official.length === 1){ return { ...official[0], status: rec.votes.length > 1 ? 'conflict' : 'official' }; }
  if (official.length > 1) return { ...official[0], status:'conflict' };
  if (rec.votes.length > 1){ const best = rec.votes.slice().sort((a,b)=>b.srcs.length-a.srcs.length)[0]; return { ...best, status:'conflict' }; }
  const v = rec.votes[0];
  return { ...v, status: v.srcs.length >= 2 ? 'verified' : 'single' };
}
const drawCache = {}, dateIndex = {};
function invalidateDraws(game){ if (game){ delete drawCache[game]; delete dateIndex[game]; } else { for (const k in drawCache) delete drawCache[k]; for (const k in dateIndex) delete dateIndex[k]; } }
function getDraw(game, id){ game = dataGameOf(game); const rec = draws[game] && draws[game].get(Number(id)); return rec ? Object.assign({ id: rec.id, note: rec.note }, consensus(rec)) : null; }
function allDraws(game){ game = dataGameOf(game); if (drawCache[game]) return drawCache[game]; const out = []; if (!draws[game]) return out; for (const rec of draws[game].values()) out.push(Object.assign({ id: rec.id, note: rec.note }, consensus(rec))); out.sort((a,b)=>a.id-b.id); drawCache[game] = out; return out; }
function usable(d){ return d && (d.status === 'official' || d.status === 'verified' || d.status === 'single'); }
function drawByDate(game, date){ game = dataGameOf(game); if (!dateIndex[game]){ const m = new Map(); for (const d of allDraws(game)){ if (!m.has(d.date)) m.set(d.date, []); m.get(d.date).push(d); } dateIndex[game] = m; } return dateIndex[game].get(date) || []; }

function loadSnapshot(){
  for (const g of ['power655','mega645','lotto535','max3d','max3dpro']){
    for (const row of SNAP.games[g]){ const [id, date, res, status, srcs, note] = row; addVote(g, id, date, res, srcs, note); }
  }
  for (const [date, runs] of SNAP.games.bingo18){
    for (const [first, digits, rleStatus] of runs){
      const n = digits.length / 3; const st = rleDecode(rleStatus);
      for (let i = 0; i < n; i++){
        const res = [Number(digits[3*i]), Number(digits[3*i+1]), Number(digits[3*i+2])];
        const srcs = st[i] === 'v' ? ['gh:vietvudanh','gh:Cyndaquil322/Hai4320'] : ['gh:vietvudanh'];
        addVote('bingo18', first + i, date, res, srcs);
      }
    }
  }
}
function rleDecode(s){ let out = ''; for (const m of s.matchAll(/(\d+)(\D)/g)) out += m[2].repeat(Number(m[1])); return out; }

// ===================== LỊCH QUAY & KỲ DỰ KIẾN =====================
// Một "slot" = một kỳ quay theo lịch: {game, date, ti (chỉ số giờ quay trong ngày), drawAt, closeAt}
function slotOf(game, dateStr, ti){ const cfg = GAMES[game]; const [h, mi] = cfg.times[ti]; const drawAt = msFromVN(dateStr, h, mi); return { game, date: dateStr, ti, drawAt, closeAt: drawAt - cfg.cutoffMin*60000, key: slotKey(game, dateStr, ti) }; }
function slotKey(game, dateStr, ti){ return GAMES[game].times.length > 1 ? `${dateStr}T${pad(GAMES[game].times[ti][0])}` : dateStr; }
function drawTimeMs(game, dateStr, ti=0){ const [h, mi] = GAMES[game].times[ti]; return msFromVN(dateStr, h, mi); }
function isDrawDay(game, dateStr){ return GAMES[game].days.includes(weekday(dateStr)); }
function slotsBetween(game, fromDate, toDate){ // mọi slot theo lịch từ fromDate đến toDate (bao gồm)
  const out = []; let d = fromDate; for (let i = 0; i < 800 && d <= toDate; i++){ if (isDrawDay(game, d)) for (let ti = 0; ti < GAMES[game].times.length; ti++) out.push(slotOf(game, d, ti)); d = addDays(d, 1); } return out;
}
function lastKnown(game){ const list = allDraws(game).filter(usable); return list.length ? list[list.length-1] : null; }
function slotIndexOfDraw(game, d){ // Lotto 5/35: kỳ lẻ quay 13:00, kỳ chẵn quay 21:00 (quan sát từ dữ liệu)
  if (GAMES[game].times.length === 1) return 0; return d.id % 2 === 1 ? 0 : 1; }
function drawForSlot(game, dateStr, ti){ return drawByDate(game, dateStr).find(d => slotIndexOfDraw(game, d) === ti) || null; }
function expectedIdForSlot(game, dateStr, ti){
  const last = lastKnown(game); if (!last) return null;
  const found = drawForSlot(game, dateStr, ti); if (found) return found.id;
  const lastTi = slotIndexOfDraw(game, last); const lastAt = drawTimeMs(game, last.date, lastTi); const target = drawTimeMs(game, dateStr, ti); if (target <= lastAt) return null;
  let n = 0; for (const s of slotsBetween(game, last.date, dateStr)) if (s.drawAt > lastAt && s.drawAt <= target) n++;
  return last.id + n;
}
function expectedIdForDate(game, dateStr){ return expectedIdForSlot(game, dateStr, 0); }
function nextDraw(game, nowMs, ti){
  // slot sắp tới còn mua được (closeAt > now); ti: chỉ lấy giờ quay đó (vd Lotto 21:00)
  if (game === 'bingo18') return nextBingo(nowMs);
  const today = vnDate(nowMs); let d = today;
  for (let i = 0; i < 400; i++){ if (isDrawDay(game, d)) for (let t = 0; t < GAMES[game].times.length; t++){ if (ti != null && t !== ti) continue; const s = slotOf(game, d, t); if (s.closeAt > nowMs){ s.expectedId = expectedIdForSlot(game, d, t); return s; } } d = addDays(d, 1); }
  return null;
}
function bingoFirstId(dateStr){ const c = GAMES.bingo18; if (dateStr >= c.refDate) return c.refFirstId + c.perDay * daysBetween(c.refDate, dateStr); const list = drawByDate('bingo18', dateStr); return list.length ? list.reduce((m,d)=>Math.min(m,d.id), Infinity) : null; }
function bingoFirstKnown(dateStr){ const list = drawByDate('bingo18', dateStr); return list.length ? list.reduce((m,d)=>Math.min(m,d.id), Infinity) : null; }
function bingoIndexAt(nowMs){ const p = vnParts(nowMs); const minutes = (p.h - GAMES.bingo18.firstHour)*60 + p.mi; return Math.floor(minutes / GAMES.bingo18.stepMin) + 1; }
function bingoTime(dateStr, k){ const c = GAMES.bingo18; const total = (k-1)*c.stepMin; return msFromVN(dateStr, c.firstHour + Math.floor(total/60), total % 60); }
function nextBingo(nowMs){
  const c = GAMES.bingo18; let date = vnDate(nowMs); let k = bingoIndexAt(nowMs + c.cutoffMin*60000) + 1; // kỳ kế tiếp sau giờ khóa
  if (k < 1) k = 1;
  if (k > c.perDay){ date = addDays(date, 1); k = 1; }
  const drawAt = bingoTime(date, k);
  const first = bingoFirstId(date); const expectedId = first + k - 1;
  return { game:'bingo18', date, k, drawAt, closeAt: drawAt - c.cutoffMin*60000, expectedId, estimated: bingoFirstKnown(date) == null };
}
function bingoIdToTime(id){ // ước lượng thời điểm quay từ kỳ số (dựa trên mốc tham chiếu)
  const c = GAMES.bingo18; const offset = id - c.refFirstId; const days = Math.floor(offset / c.perDay); const k = offset - days*c.perDay + 1;
  return bingoTime(addDays(c.refDate, days), k);
}
function dueMissing(game, nowMs){
  // các kỳ theo lịch đã quay nhưng chưa có kết quả khả dụng
  const last = lastKnown(game); if (!last) return [];
  if (game === 'bingo18'){
    const lastTime = bingoIdToTime(last.id); let count = 0;
    for (let t = lastTime + GAMES.bingo18.stepMin*60000; t <= nowMs && count < 2000; t += GAMES.bingo18.stepMin*60000){ const p = vnParts(t); if (p.h >= 6 && (p.h < 21 || (p.h === 21 && p.mi <= 48))) count++; }
    return count ? [{ fromId: last.id + 1, count, since: lastTime }] : [];
  }
  const out = []; const lastAt = drawTimeMs(game, last.date, slotIndexOfDraw(game, last)); let id = last.id;
  for (const s of slotsBetween(game, last.date, vnDate(nowMs))){ if (s.drawAt <= lastAt || s.drawAt > nowMs) continue; id++; if (!drawForSlot(game, s.date, s.ti)) out.push({ date: s.date, ti: s.ti, drawAt: s.drawAt, expectedId: id }); }
  return out;
}

// ===================== TÍNH GIẢI THƯỞNG =====================
function prizeLotto(game, pick, res){
  const main = res.slice(0,6); const m = pick.filter(x => main.includes(x)).length;
  if (game === 'power655'){
    if (m === 6) return { label:'Jackpot 1', amount:null, tier:'J1' };
    if (m === 5 && pick.includes(res[6])) return { label:'Jackpot 2', amount:null, tier:'J2' };
  } else if (m === 6) return { label:'Jackpot', amount:null, tier:'JP' };
  const amt = GAMES[game].prizes[m]; return amt ? { label:`Trúng ${m}/6`, amount:amt, tier:String(m) } : { label:'Không trúng', amount:0, tier:'0' };
}
function prizeLotto535(pick, res){
  const main = res.slice(0,5); const m = pick.nums.filter(x => main.includes(x)).length; const sp = pick.special === res[5]; const P = GAMES.lotto535.prizes;
  if (m === 5 && sp) return { label:'Độc đắc', amount:null, tier:'JP' };
  if (m === 5) return { label:'Giải Nhất', amount:P['5'], tier:'5' };
  if (m === 4 && sp) return { label:'Giải Nhì', amount:P['4s'], tier:'4s' };
  if (m === 4) return { label:'Giải Ba', amount:P['4'], tier:'4' };
  if (m === 3 && sp) return { label:'Giải Tư', amount:P['3s'], tier:'3s' };
  if (m === 3) return { label:'Giải Năm', amount:P['3'], tier:'3' };
  if (sp) return { label:'Khuyến khích', amount:P.kk, tier:'kk' };
  return { label:'Không trúng', amount:0, tier:'0' };
}
function prizeMax3dPlus(a, b, s){
  const r = split3d(s), P = GAMES.max3dplus.prizes; const cnt = (arr,x)=>arr.filter(y=>y===x).length;
  const both = (grp) => grp.includes(a) && grp.includes(b) && (a !== b || cnt(grp,a) >= 2);
  if (both(r.DB)) return { label:'Giải Đặc biệt', amount:P.DB, tier:'DB' };
  if (both(r.G1)) return { label:'Giải Nhất', amount:P.G1, tier:'G1' };
  if (both(r.G2)) return { label:'Giải Nhì', amount:P.G2, tier:'G2' };
  if (both(r.G3)) return { label:'Giải Ba', amount:P.G3, tier:'G3' };
  const all = [...r.DB, ...r.G1, ...r.G2, ...r.G3]; if (both(all)) return { label:'Giải Tư', amount:P.G4, tier:'G4' };
  let amt = 0, parts = []; const rest = [...r.G1, ...r.G2, ...r.G3];
  for (const x of [a, b]){ if (r.DB.includes(x)){ amt += P.G5; parts.push('Năm'); } else if (rest.includes(x)){ amt += P.G6; parts.push('Sáu'); } }
  return amt ? { label:'Giải ' + parts.join(' + '), amount:amt, tier:'G56' } : { label:'Không trúng', amount:0, tier:'0' };
}
function split3d(s){ return { DB:[s.slice(0,3), s.slice(3,6)], G1:[6,9,12,15].map(i=>s.slice(i,i+3)), G2:[18,21,24,27,30,33].map(i=>s.slice(i,i+3)), G3:[36,39,42,45,48,51,54,57].map(i=>s.slice(i,i+3)) }; }
function prizeMax3d(num, s){ const r = split3d(s); for (const g of ['DB','G1','G2','G3']) if (r[g].includes(num)) return { label:{DB:'Giải Đặc biệt',G1:'Giải Nhất',G2:'Giải Nhì',G3:'Giải Ba'}[g], amount:GAMES.max3d.prizes[g], tier:g }; return { label:'Không trúng', amount:0, tier:'0' }; }
function prizeMax3dPro(a, b, s){
  const r = split3d(s), P = GAMES.max3dpro.prizes; const cnt = (arr,x)=>arr.filter(y=>y===x).length;
  if (a === r.DB[0] && b === r.DB[1]) return { label:'Giải Đặc biệt', amount:P.DB, tier:'DB' };
  if (a === r.DB[1] && b === r.DB[0]) return { label:'Giải Phụ Đặc biệt', amount:P.PDB, tier:'PDB' };
  for (const [g,lab] of [['G1','Giải Nhất'],['G2','Giải Nhì'],['G3','Giải Ba']]) if (r[g].includes(a) && r[g].includes(b) && (a !== b || cnt(r[g],a) >= 2)) return { label:lab, amount:P[g], tier:g };
  const all = [...r.DB, ...r.G1, ...r.G2, ...r.G3];
  if (all.includes(a) && all.includes(b) && (a !== b || cnt(all,a) >= 2)) return { label:'Giải Tư', amount:P.G4, tier:'G4' };
  if (r.DB.includes(a) || r.DB.includes(b)) return { label:'Giải Năm', amount:P.G5, tier:'G5' };
  const rest = [...r.G1, ...r.G2, ...r.G3]; if (rest.includes(a) || rest.includes(b)) return { label:'Giải Sáu', amount:P.G6, tier:'G6' };
  return { label:'Không trúng', amount:0, tier:'0' };
}
function prizeBingo(bet, res, stake){
  const sum = res[0]+res[1]+res[2]; const B = GAMES.bingo18.bets; let mult = 0;
  if (bet.type === 'one'){ const c = res.filter(x=>x===bet.num).length; mult = B.one.pay[c]; }
  else if (bet.type === 'big') mult = sum >= 12 ? 1.5 : 0; else if (bet.type === 'small') mult = sum <= 9 ? 1.5 : 0; else if (bet.type === 'tie') mult = (sum===10||sum===11) ? 2 : 0;
  else if (bet.type === 'sum') mult = sum === bet.s ? B.sum.pay[bet.s] : 0;
  else if (bet.type === 'pair') mult = res.filter(x=>x===bet.num).length >= 2 ? 7.5 : 0;
  else if (bet.type === 'tripleAny') mult = (res[0]===res[1] && res[1]===res[2]) ? 20 : 0;
  else if (bet.type === 'triple') mult = (res[0]===bet.num && res[1]===bet.num && res[2]===bet.num) ? 120 : 0;
  return { label: mult ? `Trúng ×${mult}` : 'Không trúng', amount: Math.round(mult * stake), tier: mult ? 'W' : '0' };
}
function afterTax(amount){ if (amount == null) return null; return amount > 10000000 ? Math.round(amount - 0.1*(amount - 10000000)) : amount; }

// ===================== PRNG & CHỌN NGẪU NHIÊN =====================
function mulberry32(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function secureRand(){ if (typeof crypto !== 'undefined' && crypto.getRandomValues){ const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } return Math.random(); }
function sampleK(N, k, rnd){ const pool = Array.from({length:N}, (_,i)=>i+1); for (let i = 0; i < k; i++){ const j = i + Math.floor(rnd()*(N-i)); [pool[i], pool[j]] = [pool[j], pool[i]]; } return pool.slice(0,k).sort((a,b)=>a-b); }
function isPopular(nums){ if (nums.every(x => x <= 31)) return true; let run = 1; for (let i = 1; i < nums.length; i++){ run = nums[i] === nums[i-1]+1 ? run+1 : 1; if (run >= 4) return true; } const step = nums[1]-nums[0]; if (nums.every((x,i)=> i===0 || x-nums[i-1]===step)) return true; return false; }

// ===================== BỘ MÁY CHIẾN LƯỢC (walk-forward) =====================
function zStats(sum, n, mu, varPer){ const se = Math.sqrt(varPer / n); const mean = sum / n; return { mean, z: (mean - mu) / se }; }
function evalLotto(game){
  const cfg = GAMES[game], N = cfg.N, K = cfg.k; const rows = allDraws(game).filter(usable); const T = rows.length; const start = 100;
  const mains = rows.map(d => d.res.slice(0,K)); const specials = cfg.special ? rows.map(d => d.res[K]) : null;
  const mu = K*K/N, varPer = K*(K/N)*(1-K/N)*(N-K)/(N-1);
  const names = { random:'Ngẫu nhiên (mốc, mô phỏng)', hot_all:'Số nóng toàn lịch sử', hot_30:'Số nóng 30 kỳ', hot_100:'Số nóng 100 kỳ', cold_all:'Số lạnh toàn lịch sử', overdue:'Số lâu chưa ra', repeat:'Lặp lại kỳ trước', pairs:'Cặp số hay đi cùng kỳ trước', ml:'Mô hình logistic (SGD trực tuyến)' };
  const S = Object.keys(names); const out = {}; for (const s of S) out[s] = { sum:0, n:0, half:[0,0], hn:[0,0], last200:0, l200n:0 };
  const cntAll = new Float64Array(N+1), cnt30 = new Float64Array(N+1), cnt100 = new Float64Array(N+1), cnt10 = new Float64Array(N+1), lastSeen = new Int32Array(N+1).fill(-1);
  const pair = Array.from({length:N+1}, () => new Float64Array(N+1));
  const w = new Float64Array(7); const rnd = mulberry32(20261107);
  const feats = (t) => { const F = []; for (let x = 1; x <= N; x++) F.push([cntAll[x]/Math.max(1,t), cnt10[x]/10, cnt30[x]/30, cnt100[x]/100, (t - lastSeen[x])/10, mains[t-1] && mains[t-1].includes(x) ? 1 : 0]); return F; };
  const top6 = (score) => { const idx = []; for (let x = 1; x <= N; x++) idx.push(x); idx.sort((a,b)=> score[b]-score[a] || a-b); return idx.slice(0,K); };
  const spCnt = cfg.special ? new Float64Array(cfg.special+1) : null; let spHits = 0, spN = 0, spHalf = [0,0], spHn = [0,0];
  for (let t = 0; t < T; t++){
    const actual = new Set(mains[t]);
    if (t >= start){
      const picks = {};
      picks.random = sampleK(N, K, rnd);
      picks.hot_all = top6(cntAll); picks.hot_30 = top6(cnt30); picks.hot_100 = top6(cnt100);
      const neg = cntAll.map(v => -v); picks.cold_all = top6(neg);
      const gap = new Float64Array(N+1); for (let x = 1; x <= N; x++) gap[x] = t - lastSeen[x]; picks.overdue = top6(gap);
      picks.repeat = mains[t-1].slice();
      const ps = new Float64Array(N+1); for (const a of mains[t-1]) for (let x = 1; x <= N; x++) ps[x] += pair[a][x]; picks.pairs = top6(ps);
      const F = feats(t); const prob = new Float64Array(N+1); for (let x = 1; x <= N; x++){ let z = w[6]; for (let j = 0; j < 6; j++) z += w[j]*F[x-1][j]; prob[x] = 1/(1+Math.exp(-z)); } picks.ml = top6(prob);
      const half = t < start + (T-start)/2 ? 0 : 1;
      for (const s of S){ const m = picks[s].filter(x => actual.has(x)).length; const o = out[s]; o.sum += m; o.n++; o.half[half] += m; o.hn[half]++; if (t >= T-200){ o.last200 += m; o.l200n++; } }
      if (specials){ let hot = 1; for (let v = 2; v <= cfg.special; v++) if (spCnt[v] > spCnt[hot]) hot = v; const h = specials[t] === hot ? 1 : 0; spHits += h; spN++; spHalf[half] += h; spHn[half]++; }
    }
    // cập nhật mô hình logistic với kỳ t (sau khi dự đoán)
    if (t >= 30){ const F = feats(t); const lr = 0.02; for (let x = 1; x <= N; x++){ let z = w[6]; for (let j = 0; j < 6; j++) z += w[j]*F[x-1][j]; const p = 1/(1+Math.exp(-z)); const err = (actual.has(x)?1:0) - p; for (let j = 0; j < 6; j++) w[j] += lr*err*F[x-1][j]; w[6] += lr*err; } }
    // cập nhật thống kê
    for (const x of mains[t]){ cntAll[x]++; cnt10[x]++; cnt30[x]++; cnt100[x]++; lastSeen[x] = t; for (const y of mains[t]) if (y !== x) pair[x][y]++; }
    if (t >= 10) for (const x of mains[t-10]) cnt10[x]--; if (t >= 30) for (const x of mains[t-30]) cnt30[x]--; if (t >= 100) for (const x of mains[t-100]) cnt100[x]--;
    if (specials) spCnt[specials[t]]++;
  }
  const table = S.map(s => { const o = out[s]; const st = zStats(o.sum, o.n, mu, varPer); const h0 = o.hn[0] ? o.half[0]/o.hn[0]-mu : 0, h1 = o.hn[1] ? o.half[1]/o.hn[1]-mu : 0;
    return { key:s, name:names[s], n:o.n, mean:st.mean, baseline:mu, z:st.z, halves:[h0,h1], last200: o.l200n ? o.last200/o.l200n : null, pass: s !== 'random' && st.z >= Z_THRESHOLD && o.n >= MIN_N_LOTTO && h0 > 0 && h1 > 0 }; });
  if (specials && spN){ const mu2 = 1/cfg.special; const st2 = zStats(spHits, spN, mu2, mu2*(1-mu2)); table.push({ key:'special_hot', name:'Số đặc biệt nóng nhất (1–12)', n:spN, mean:st2.mean, baseline:mu2, z:st2.z, halves:[spHn[0]?spHalf[0]/spHn[0]-mu2:0, spHn[1]?spHalf[1]/spHn[1]-mu2:0], pass: st2.z >= Z_THRESHOLD && spN >= MIN_N_LOTTO && spHalf[0]/Math.max(1,spHn[0]) > mu2 && spHalf[1]/Math.max(1,spHn[1]) > mu2, isSpecial:true }); }
  const active = table.find(r => r.pass && !r.isSpecial) || null;
  return { game, kind:'lotto', T, tested: T-start, table, active, specialActive: table.find(r => r.pass && r.isSpecial) || null, baselineText:`${mu.toFixed(3)} số trúng/kỳ`, metric:`số trúng trung bình mỗi kỳ (${K} số)` };
}
function evalMax3dFamily(){
  const res = {}; const units = {};
  for (const game of ['max3d','max3dpro']){
    const rows = allDraws(game).filter(usable); const T = rows.length; const start = 100; const all20 = rows.map(d => { const r = split3d(d.res); return [...r.DB, ...r.G1, ...r.G2, ...r.G3]; });
    const digit = [new Float64Array(10), new Float64Array(10), new Float64Array(10)]; const numCnt = new Float64Array(1000); const lastSeen = new Int32Array(1000).fill(-1);
    const names = { random:'Ngẫu nhiên (mốc, 1 số)', hot_num:'Bộ số nóng nhất', cold_num:'Bộ số lạnh nhất', overdue_num:'Bộ số lâu chưa ra', repeat_db:'Lặp lại số Đặc biệt kỳ trước', units_hot:'Chữ số hàng đơn vị nóng nhất', units_cold:'Chữ số hàng đơn vị lạnh nhất', tens_hot:'Chữ số hàng chục nóng nhất', hund_hot:'Chữ số hàng trăm nóng nhất' };
    const S = Object.keys(names); const out = {}; for (const s of S) out[s] = { sum:0, n:0, half:[0,0], hn:[0,0] };
    const rnd = mulberry32(20261107); const pHit = 1 - Math.pow(0.999, 20);
    const argmax = (a, sign=1) => { let b = 0; for (let i = 1; i < a.length; i++) if (sign*a[i] > sign*a[b]) b = i; return b; };
    for (let t = 0; t < T; t++){
      const nums = all20[t];
      if (t >= start){
        const half = t < start + (T-start)/2 ? 0 : 1;
        const numPicks = { random: String(Math.floor(rnd()*1000)).padStart(3,'0'), hot_num: String(argmax(numCnt)).padStart(3,'0'), cold_num: String(argmax(numCnt,-1)).padStart(3,'0'), overdue_num: String(argmax(lastSeen,-1)).padStart(3,'0'), repeat_db: all20[t-1][0] };
        for (const s in numPicks){ const hit = nums.includes(numPicks[s]) ? 1 : 0; const o = out[s]; o.sum += hit; o.n++; o.half[half] += hit; o.hn[half]++; }
        const dPicks = { units_hot:[2, argmax(digit[2])], units_cold:[2, argmax(digit[2],-1)], tens_hot:[1, argmax(digit[1])], hund_hot:[0, argmax(digit[0])] };
        for (const s in dPicks){ const [pos, dg] = dPicks[s]; let h = 0; for (const x of nums) if (Number(x[pos]) === dg) h++; const o = out[s]; o.sum += h; o.n += 20; o.half[half] += h; o.hn[half] += 20; }
      }
      for (const x of nums){ const v = Number(x); numCnt[v]++; lastSeen[v] = t; for (let p = 0; p < 3; p++) digit[p][Number(x[p])]++; }
    }
    const table = S.map(s => { const o = out[s]; const isDigit = s.endsWith('_hot') || s.endsWith('_cold'); const mu = isDigit ? 0.1 : pHit; const varPer = mu*(1-mu); const st = zStats(o.sum, o.n, mu, varPer);
      const h0 = o.hn[0] ? o.half[0]/o.hn[0]-mu : 0, h1 = o.hn[1] ? o.half[1]/o.hn[1]-mu : 0;
      return { key:s, name:names[s], n:o.n, mean:st.mean, baseline:mu, z:st.z, halves:[h0,h1], isDigit, pass: s !== 'random' && st.z >= Z_THRESHOLD && o.n >= (isDigit ? MIN_N_DIGIT : MIN_N_LOTTO) && h0 > 0 && h1 > 0 }; });
    units[game] = out.units_hot; res[game] = { game, kind:'max3d', T, tested:T-start, table, unitsHot: argmax(digit[2]), digitCounts: digit.map(a=>Array.from(a)), baselineText:`${(pHit*100).toFixed(2)}% trúng bất kỳ 1 trong 20 số / 10% cho mỗi chữ số`, metric:'tỷ lệ trúng (số) hoặc tỷ lệ chữ số xuất hiện (chữ số)' };
  }
  // gộp hai sản phẩm cùng họ (đăng ký trước): tín hiệu chữ số hàng đơn vị
  const pooled = { sum: units.max3d.sum + units.max3dpro.sum, n: units.max3d.n + units.max3dpro.n }; const ps = zStats(pooled.sum, pooled.n, 0.1, 0.09);
  for (const game of ['max3d','max3dpro']){
    const r = res[game]; const row = r.table.find(x => x.key === 'units_hot'); const own = row.z;
    row.pooledZ = ps.z; row.pass = row.pass || (ps.z >= Z_THRESHOLD && own >= 2.0 && row.n >= MIN_N_DIGIT && row.halves[0] > 0 && row.halves[1] > 0);
    row.weak = row.pass && own < Z_THRESHOLD;
    r.active = r.table.find(x => x.pass && x.isDigit) || null; r.pooled = { z: ps.z, mean: ps.mean, n: pooled.n };
  }
  return res;
}
function evalBingo(){
  const rows = allDraws('bingo18').filter(usable); const T = rows.length; const start = 500;
  const names = { ln_random:'Lớn/Nhỏ ngẫu nhiên (mốc)', ln_follow:'Lớn/Nhỏ theo kỳ trước', ln_reverse:'Lớn/Nhỏ ngược kỳ trước', sum_hot:'Tổng nóng nhất 200 kỳ', sum_cold:'Tổng lạnh nhất 200 kỳ', one_hot:'1 số: số nóng nhất 200 kỳ' };
  const S = Object.keys(names); const out = {}; for (const s of S) out[s] = { sum:0, n:0, half:[0,0], hn:[0,0], ret:0 };
  const rnd = mulberry32(7); const sums = rows.map(d => d.res[0]+d.res[1]+d.res[2]); const win200 = new Float64Array(19); const num200 = new Float64Array(7);
  for (let t = 0; t < T; t++){
    const s = sums[t], big = s >= 12, small = s <= 9; const consecutive = t > 0 && rows[t].id === rows[t-1].id + 1;
    if (t >= start && consecutive){
      const half = t < start + (T-start)/2 ? 0 : 1; const prevBig = sums[t-1] >= 12, prevSmall = sums[t-1] <= 9;
      const picks = { ln_random: rnd() < 0.5 ? 'big' : 'small', ln_follow: prevBig ? 'big' : (prevSmall ? 'small' : 'big'), ln_reverse: prevBig ? 'small' : (prevSmall ? 'big' : 'small') };
      for (const k in picks){ const hit = (picks[k] === 'big' && big) || (picks[k] === 'small' && small) ? 1 : 0; const o = out[k]; o.sum += hit; o.n++; o.half[half] += hit; o.hn[half]++; o.ret += hit*1.5; }
      let hs = 3, cs = 3; for (let v = 3; v <= 18; v++){ if (win200[v] > win200[hs]) hs = v; if (win200[v] < win200[cs]) cs = v; }
      for (const [k, sv] of [['sum_hot', hs], ['sum_cold', cs]]){ const hit = s === sv ? 1 : 0; const o = out[k]; o.sum += hit; o.n++; o.half[half] += hit; o.hn[half]++; o.ret += hit*GAMES.bingo18.bets.sum.pay[sv]; o.pExp = (o.pExp||0) + SUM_P[sv]/216; o.rtpExp = (o.rtpExp||0) + SUM_P[sv]/216*GAMES.bingo18.bets.sum.pay[sv]; }
      let hn = 1; for (let v = 2; v <= 6; v++) if (num200[v] > num200[hn]) hn = v; const c = rows[t].res.filter(x=>x===hn).length; const o = out.one_hot; o.sum += c ? 1 : 0; o.n++; o.half[half] += c?1:0; o.hn[half]++; o.ret += GAMES.bingo18.bets.one.pay[c];
    }
    win200[s]++; for (const x of rows[t].res) num200[x]++;
    if (t >= 200){ win200[sums[t-200]]--; for (const x of rows[t-200].res) num200[x]--; }
  }
  const table = S.map(s => { const o = out[s]; let mu, extra = ''; if (s.startsWith('ln')) mu = 81/216; else if (s.startsWith('sum')) mu = o.n ? o.pExp/o.n : 0; else mu = 91/216;
    const varPer = mu*(1-mu); const st = zStats(o.sum, o.n, mu, varPer); const h0 = o.hn[0] ? o.half[0]/o.hn[0]-mu : 0, h1 = o.hn[1] ? o.half[1]/o.hn[1]-mu : 0;
    const rtpExp = s.startsWith('ln') ? 0.5625 : (s.startsWith('sum') ? (o.n ? o.rtpExp/o.n : 0) : 0.5694);
    return { key:s, name:names[s], n:o.n, mean:st.mean, baseline:mu, z:st.z, halves:[h0,h1], rtp: o.n ? o.ret/o.n : 0, rtpExp, pass: s !== 'ln_random' && st.z >= Z_THRESHOLD && o.n >= MIN_N_BINGO && h0 > 0 && h1 > 0 }; });
  return { game:'bingo18', kind:'bingo', T, tested: out.ln_follow.n, table, active: table.find(r => r.pass) || null, baselineText:'xác suất lý thuyết của cược (Lớn/Nhỏ 37,5%; tổng theo bảng)', metric:'tỷ lệ trúng của cược so với xác suất lý thuyết; hoàn trả thực tế' };
}

function describePick(game, pick){
  if (pick.nums) return pick.nums.map(n=>pad(n)).join(' ') + (pick.special != null ? ' và ĐB ' + pad(pick.special) : '');
  if (pick.num) return pick.num; if (pick.a) return `${pick.a} và ${pick.b}`;
  const b = pick.bet; if (b.type === 'one') return `1 số: ${b.num}`; if (b.type === 'big') return 'Lớn'; if (b.type === 'small') return 'Nhỏ'; if (b.type === 'tie') return 'Hòa'; if (b.type === 'sum') return `Tổng ${b.s}`; if (b.type === 'followPrev') return 'Lớn/Nhỏ theo kỳ trước'; if (b.type === 'reversePrev') return 'Lớn/Nhỏ ngược kỳ trước'; return JSON.stringify(b);
}
function settlePick(p){
  // trả về {status, prize, draw}; status: open | unverified | provisional | settled | conflict
  const now = Date.now(); let d;
  if (p.game === 'bingo18') d = getDraw('bingo18', p.drawId);
  else if (p.game === 'lotto535') d = drawForSlot('lotto535', p.drawDate, p.ti || 0);
  else { const list = drawByDate(p.game, p.drawDate); d = list[0] || null; }
  if (!d) return { status: now < p.drawAt ? 'open' : 'unverified', prize:null, draw:null };
  if (d.status === 'conflict') return { status:'conflict', prize:null, draw:d };
  let prize;
  if (p.game === 'power655' || p.game === 'mega645') prize = prizeLotto(p.game, p.pick.nums, d.res);
  else if (p.game === 'lotto535') prize = prizeLotto535(p.pick, d.res);
  else if (p.game === 'max3d') prize = prizeMax3d(p.pick.num, d.res); else if (p.game === 'max3dplus') prize = prizeMax3dPlus(p.pick.a, p.pick.b, d.res); else if (p.game === 'max3dpro') prize = prizeMax3dPro(p.pick.a, p.pick.b, d.res);
  else { let bet = p.pick.bet; if (bet.type === 'followPrev' || bet.type === 'reversePrev'){ const prev = getDraw('bingo18', p.drawId-1); if (!prev) return { status:'unverified', prize:null, draw:d }; const ps = prev.res[0]+prev.res[1]+prev.res[2]; const pb = ps >= 12; bet = { type: (bet.type === 'followPrev') === pb ? 'big' : 'small' }; } prize = prizeBingo(bet, d.res, p.stake); }
  return { status: d.status === 'single' ? 'provisional' : 'settled', prize, draw:d };
}
if (typeof module !== 'undefined') module.exports = { GAMES, GAME_ORDER, invalidateDraws, loadSnapshot, allDraws, evalLotto, evalMax3dFamily, evalBingo, nextDraw, dueMissing, settlePick, prizeMax3dPro, prizeMax3dPlus, prizeLotto535, prizeBingo, draws, addVote, getDraw, bingoIdToTime, expectedIdForDate, expectedIdForSlot, slotsBetween, slotOf, drawForSlot, lastKnown };
