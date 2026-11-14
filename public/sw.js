// Web push, and today's tickets when the app is opened with no connection (no other caching: results are live data).
// Lịch chơi saves the tickets to the Cache API (/__vf-today, SaveOffline in app/page.tsx); a page load that fails is
// answered with them as one plain page (app theme from localStorage, colours copied from app/globals.css). With nothing
// saved (guests, any route) it only says the page needs a connection.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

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
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(async () => {
    const saved = await caches.match('/__vf-today'), s = saved ? await saved.json() : null;
    return new Response(offlinePage(s), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }));
});

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderSplitBlock(d) {
  if (Array.isArray(d.splitGroups) && d.splitGroups.length > 0) {
    return d.splitGroups.map((g) => {
      const lines = (g.lines ?? []).map((l) =>
        `<div class="sline"><b>${esc(l.label)}</b><span class="num snum">${esc(l.numbers)}</span><em>${esc(l.status)}</em></div>`
      ).join('');
      return `<li><div class="top"><b>Lotto 5/35 · Chia giải</b><span>${esc(g.time)}${g.id ? ' · kỳ ' + esc(g.id) : ''} · Lần đặt ${esc(g.index)}</span><button type="button" class="cp" data-copy="${esc(g.copyBlock)}">Chép cụm</button></div><div class="slines">${lines}</div></li>`;
    }).join('');
  }
  return d.split ? `<li><div class="top"><b>Lotto 5/35</b><span>21:00 · ngày chia giải</span></div><div>${d.split} vé: xem bộ số khi có mạng.</div></li>` : '';
}
function offlinePage(s) {
  const at = s ? new Date(s.savedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
  const days = (s?.days ?? []).map((d) => `<h2>${esc(d.label)}</h2>` + (d.items.length || d.split ? '<ul>' + d.items.map((i) =>
    `<li><div class="top"><b>${esc(i.game)}</b><span>${esc(i.time)}${i.id ? ' · kỳ ' + esc(i.id) : ''}</span><em>${esc(i.status)}</em></div><div class="row"><div class="num">${esc(i.numbers)}</div><button type="button" class="cp" data-copy="${esc(i.raw || i.numbers)}">Chép số</button></div></li>`).join('')
    + renderSplitBlock(d) + '</ul>' : '<p>Không có vé nào.</p>')).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vietlott Fortune (không có mạng)</title>
<script>try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.style.colorScheme=t}catch(e){}</script>
<style>:root{color-scheme:light dark}body{margin:0;padding:16px;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:light-dark(oklch(97.5% 0.010 85),oklch(17.5% 0.014 268));color:light-dark(oklch(22% 0.020 268),oklch(96% 0.006 75))}
h1{font-size:22px;margin:0 0 4px}h2{font-size:18px;margin:20px 0 8px}p{margin:4px 0;opacity:.8}ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li{border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:light-dark(oklch(100% 0 0),oklch(22% 0.016 268));border-radius:12px;padding:10px 12px}.top{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.top span{opacity:.75}em{margin-left:auto;font-style:normal;font-weight:600}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:4px}
.num{font-size:22px;font-weight:700;letter-spacing:.04em}.slines{display:grid;gap:4px;margin-top:8px}.sline{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:baseline}
.snum{font-size:18px}button{font:inherit;padding:8px 14px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);background:transparent;color:inherit;cursor:pointer}
.cp{font-size:14px;padding:4px 10px;margin-left:auto}.retry{margin-top:16px;min-height:44px;padding:10px 22px;border:0;font-weight:600;background:light-dark(oklch(45% 0.17 274),oklch(78% 0.10 274));color:light-dark(oklch(100% 0 0),oklch(19% 0.035 274))}</style></head>
<body><h1>Bạn đang không có mạng</h1>${s ? `<p>Vé đã lưu trên máy lúc ${esc(at)}. Có mạng lại thì mở ứng dụng để bấm “Tôi đã mua”.</p>${days}`
    : '<p>Trang này cần có mạng mới mở được. Hãy kiểm tra Wi-Fi hoặc 4G rồi bấm “Thử lại”.</p>'}<button class="retry" onclick="location.reload()">Thử lại</button>
<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var t=b.getAttribute('data-copy')||'',old=b.textContent;function done(){b.textContent='Đã chép ✓';setTimeout(function(){b.textContent=old},1500)}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done).catch(fb)}else{fb()}function fb(){var a=document.createElement('textarea');a.value=t;a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy');done()}catch(_){}a.remove()}});</script></body></html>`;
}
