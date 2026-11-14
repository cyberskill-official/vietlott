// Web push, and today's tickets when the app is opened with no connection (no other caching: results are live data).
// Lịch chơi saves the tickets to the Cache API (/__vf-today, SaveOffline in app/page.tsx); a page load that fails is
// answered with them as one plain page (app theme from localStorage, colours copied from app/globals.css). With nothing
// saved (guests, any route) it only says the page needs a connection.
// Sổ vé: navigations are network-first and keep a copy of each page's HTML in SHELL_CACHE (/_next/static/* is
// cache-first there too; app/so-ve/page.tsx also warms it on first visit), so an offline reload of /so-ve boots the
// real app, which reads its localStorage ticket cache. Without a shell, the tickets mirrored to /__vf-sove
// (lib/outbox.ts saveSoveCache) are shown as a plain page.
const SHELL_CACHE = 'vf-shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('vf-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
  } catch {}
  await self.clients.claim();
})()));

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'Vietlott Fortune', {
    body: d.body || '', icon: '/icons/192', badge: '/icon',
    vibrate: d.win ? [180, 80, 180, 80, 320] : undefined,
    data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.startsWith(self.location.origin));
    return w ? w.navigate(url).then((x) => (x || w).focus()) : self.clients.openWindow(url);
  }));
});

self.addEventListener('fetch', (e) => {
  const reqUrl = new URL(e.request.url);
  if (e.request.method === 'POST' && reqUrl.pathname === '/share-target') {
    e.respondWith(
      (async () => {
        const redirectUrl = new URL('/ket-qua?shared=1#check-h', self.location.origin).href;
        try {
          const form = await e.request.formData();
          const parts = ['title', 'text', 'url']
            .map((k) => form.get(k))
            .filter((v) => typeof v === 'string' && v.trim())
            .map((v) => v.trim());
          const text = parts.join('\n');
          const media = form.get('media');
          const hasFile = Boolean(
            media &&
              typeof media === 'object' &&
              typeof media.arrayBuffer === 'function' &&
              media.size > 0,
          );
          const cache = await caches.open('vf-share-target');
          if (hasFile) {
            const buf = await media.arrayBuffer();
            await cache.put(
              '/__vf-shared-file',
              new Response(buf, {
                headers: {
                  'content-type': media.type || 'image/jpeg',
                  'x-file-name': encodeURIComponent(
                    media.name || 'shared-ticket.jpg',
                  ),
                },
              }),
            );
          } else {
            await cache.delete('/__vf-shared-file');
          }
          await cache.put(
            '/__vf-shared-meta',
            new Response(JSON.stringify({ text, hasFile, at: Date.now() }), {
              headers: { 'content-type': 'application/json; charset=utf-8' },
            }),
          );
        } catch {
          // Always redirect cleanly to Quick Check even if form parsing fails
        }
        return Response.redirect(redirectUrl, 303);
      })(),
    );
    return;
  }
  if (e.request.method !== 'GET' || reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.startsWith('/_next/static/')) {
    e.respondWith((async () => {
      const hit = await caches.match(e.request).catch(() => null);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    })());
    return;
  }
  // Next.js RSC fetches (client navigation / router refresh): network only, but answer an offline failure with an
  // empty error response instead of an unhandled rejection; the router then falls back to a hard navigation.
  if (e.request.mode !== 'navigate') {
    if (reqUrl.searchParams.has('_rsc') || e.request.headers.get('RSC') === '1') {
      e.respondWith(fetch(e.request).catch(() => new Response('', { status: 503, statusText: 'Offline' })));
    }
    return;
  }
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && !reqUrl.searchParams.has('_rsc') && (res.headers.get('content-type') || '').includes('text/html')) {
      const copy = res.clone();
      caches.open(SHELL_CACHE).then((c) => c.put(reqUrl.pathname, copy)).catch(() => {});
    }
    return res;
  }).catch(async () => {
    if (reqUrl.pathname === '/so-ve') {
      const shell = await caches.open(SHELL_CACHE).then((c) => c.match('/so-ve')).catch(() => null);
      if (shell) return shell;
      const savedSove = await caches.match('/__vf-sove').catch(() => null);
      const sove = savedSove ? await savedSove.json().catch(() => null) : null;
      if (sove && Array.isArray(sove.tickets) && sove.tickets.length > 0) {
        return new Response(offlineSovePage(sove), { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
    }
    const saved = await caches.match('/__vf-today'), s = saved ? await saved.json() : null;
    return new Response(offlinePage(s), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }));
});

const GAME_NAMES = { mega645: 'Mega 6/45', power655: 'Power 6/55', lotto535: 'Lotto 5/35', max3d: 'Max 3D', max3dplus: 'Max 3D+', max3dpro: 'Max 3D Pro', bingo18: 'Bingo18', keno: 'Keno' };
const pad2 = (n) => (typeof n === 'number' ? String(n).padStart(2, '0') : String(n ?? ''));
function offlineSovePage(sove) {
  const at = sove.cachedAt ? new Date(sove.cachedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
  const items = sove.tickets.slice(0, 50).map((t) => {
    const nums = Array.isArray(t?.pick?.nums) ? t.pick.nums : [];
    const special = t?.pick?.special != null ? ` | ${pad2(t.pick.special)}` : '';
    const spaced = nums.map(pad2).join(' ') + special;
    const raw = nums.join(' ');
    const when = [t?.draw_date, t?.draw_id ? 'kỳ #' + String(t.draw_id).padStart(5, '0') : ''].filter(Boolean).join(', ');
    return `<li class="tk" data-game="${esc(t?.game)}"><div class="top"><b>${esc(GAME_NAMES[t?.game] || t?.game)}</b><span>${esc(when)}</span></div><div class="row"><div class="num">${esc(spaced)}</div><span class="raw" aria-hidden="true">${esc(raw)}</span><button type="button" class="cp" data-copy="${esc(raw)}">Chép số</button></div>${t?.note ? `<p class="note">${esc(t.note)}</p>` : ''}</li>`;
  }).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sổ vé (ngoại tuyến)</title>
<script>try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.style.colorScheme=t}catch(e){}</script>
<style>${OFFLINE_CSS}.offline-banner{margin:8px 0 12px;padding:10px 12px;border-radius:12px;font-weight:600;background:light-dark(oklch(94% 0.06 85),oklch(30% 0.05 85))}.raw{font-size:13px;opacity:.6}.note{margin-top:4px}</style></head>
<body><h1>Sổ vé</h1><div class="offline-banner" role="alert">Đang ngoại tuyến — hiển thị vé lưu gần nhất trên máy</div>${at ? `<p>Lưu trên máy lúc ${esc(at)}.</p>` : ''}<ul class="tks">${items}</ul><button class="retry" onclick="location.reload()">Thử lại</button>
${COPY_SCRIPT}</body></html>`;
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderSplitBlock(d) {
  if (Array.isArray(d.splitGroups) && d.splitGroups.length > 0) {
    return d.splitGroups.map((g) => {
      const lines = (g.lines ?? []).map((l) =>
        `<div class="sline"><b>${esc(l.label)}</b><span class="num snum">${esc(l.numbers)}</span><em>${esc(l.status)}</em></div>`
      ).join('');
      return `<li><div class="top"><b>Lotto 5/35 chia giải</b><span>${esc(g.time)}${g.id ? ', kỳ ' + esc(g.id) : ''}, lần đặt ${esc(g.index)}</span><button type="button" class="cp" data-copy="${esc(g.copyBlock)}">Chép cụm</button></div><div class="slines">${lines}</div></li>`;
    }).join('');
  }
  return d.split ? `<li><div class="top"><b>Lotto 5/35</b><span>21:00, ngày chia giải</span></div><div>${d.split} vé: xem bộ số khi có mạng.</div></li>` : '';
}
function offlinePage(s) {
  const at = s ? new Date(s.savedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
  const days = (s?.days ?? []).map((d) => `<h2>${esc(d.label)}</h2>` + (d.items.length || d.split ? '<ul>' + d.items.map((i) =>
    `<li><div class="top"><b>${esc(i.game)}</b><span>${esc(i.time)}${i.id ? ', kỳ ' + esc(i.id) : ''}</span><em>${esc(i.status)}</em></div><div class="row"><div class="num">${esc(i.numbers)}</div><button type="button" class="cp" data-copy="${esc(i.raw || i.numbers)}">Chép số</button></div></li>`).join('')
    + renderSplitBlock(d) + '</ul>' : '<p>Không có vé nào.</p>')).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Không có mạng</title>
<script>try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.style.colorScheme=t}catch(e){}</script>
<style>${OFFLINE_CSS}</style></head>
<body><h1>Không có mạng</h1>${s ? `<p>Vé đã lưu trên máy lúc ${esc(at)}. Có mạng lại thì mở ứng dụng để bấm “Tôi đã mua”.</p>${days}`
    : '<p>Hãy kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại.</p>'}<button class="retry" onclick="location.reload()">Thử lại</button>
${COPY_SCRIPT}</body></html>`;
}

const OFFLINE_CSS = `:root{color-scheme:light dark}body{margin:0;padding:16px;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:light-dark(oklch(97.5% 0.010 85),oklch(17.5% 0.014 268));color:light-dark(oklch(22% 0.020 268),oklch(96% 0.006 75))}
h1{font-size:22px;margin:0 0 4px}h2{font-size:18px;margin:20px 0 8px}p{margin:4px 0;opacity:.8}ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li{background:light-dark(oklch(100% 0 0),oklch(22% 0.016 268));border-radius:12px;padding:10px 12px}.top{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.top span{opacity:.75}em{margin-left:auto;font-style:normal;font-weight:600}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:4px}
.num{font-size:22px;font-weight:700;letter-spacing:.04em}.slines{display:grid;gap:4px;margin-top:8px}.sline{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:baseline}
.snum{font-size:18px}button{font:inherit;min-height:44px;border:0;background:none;color:inherit;cursor:pointer}
.cp{font-size:14px;padding:0 4px;margin-left:auto;text-decoration:underline;text-underline-offset:.16em}.retry{margin-top:16px;padding:10px 22px;border-radius:999px;font-weight:600;background:light-dark(oklch(45% 0.17 274),oklch(78% 0.10 274));color:light-dark(oklch(100% 0 0),oklch(19% 0.035 274))}`;
const COPY_SCRIPT = `<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var t=b.getAttribute('data-copy')||'',old=b.textContent;function done(){b.textContent='Đã chép';setTimeout(function(){b.textContent=old},1500)}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done).catch(fb)}else{fb()}function fb(){var a=document.createElement('textarea');a.value=t;a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy');done()}catch(_){}a.remove()}});</script>`;
