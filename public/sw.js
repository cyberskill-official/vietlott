// Web push, and today's tickets when the app is opened with no connection (no other caching: results are live data).
// Lịch chơi saves the tickets to the Cache API (/__vf-today, SaveOffline in app/page.tsx); a page load that fails is
// answered with them as one plain page (app theme from localStorage, colours copied from app/globals.css). With nothing
// saved (guests, any route) it only says the page needs a connection.
// Sổ vé: navigations are network-first and keep a copy of each page's HTML in SHELL_CACHE (/_next/static/* is
// network-first with a cache fallback there too; app/so-ve/page.tsx also warms it on first visit), so an offline reload of /so-ve boots the
// real app, which reads its localStorage ticket cache. Without a shell, the tickets mirrored to /__vf-sove
// (lib/outbox.ts saveSoveCache) are shown as a plain page.
const SHELL_CACHE = 'vf-shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('vf-shell-') && k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        );
      } catch {}
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('push', (e) => {
  let d = {};
  if (e.data) {
    try {
      d = e.data.json();
    } catch {
      try {
        d = { body: e.data.text() };
      } catch {
        d = {};
      }
    }
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Vietlott Fortune', {
      body: d.body || '',
      icon: '/icons/192',
      badge: '/icon',
      vibrate: d.win ? [180, 80, 180, 80, 320] : undefined,
      actions: Array.isArray(d.actions) ? d.actions : undefined,
      data: { url: d.url || '/', snoozeUrls: d.snoozeUrls || null },
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const action = e.action;
  if (action === 'skip_today' || action === 'snooze_7d') {
    const snoozeHref = e.notification.data?.snoozeUrls?.[action];
    const fallbackUrl = new URL(
      action === 'snooze_7d' ? '/?quick_pause=7d' : '/?quick_pause=1d',
      self.location.origin,
    ).href;
    e.waitUntil(
      (async () => {
        if (snoozeHref) {
          try {
            const targetUrl = new URL(snoozeHref, self.location.origin);
            if (targetUrl.origin === self.location.origin) {
              const token = targetUrl.searchParams.get('token');
              const res =
                token && targetUrl.pathname === '/api/snooze'
                  ? await fetch('/api/snooze', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ token }),
                    })
                  : await fetch(targetUrl.href, { method: 'POST' });
              if (res.ok) {
                const out = await res.json().catch(() => ({}));
                await self.registration.showNotification(
                  'Đã tạm ngưng nhắc mua vé',
                  {
                    body: out.kept
                      ? 'Bạn đang tạm nghỉ dài hơn, lịch nghỉ hiện tại được giữ nguyên.'
                      : action === 'snooze_7d'
                        ? 'Nghỉ nhắc 1 tuần. Khi bạn ghi vé mới, lịch nhắc sẽ tự bật lại.'
                        : 'Đã bỏ qua lời nhắc hôm nay.',
                    icon: '/icons/192',
                    badge: '/icon',
                    tag: 'vf-snooze-ack',
                    silent: true,
                    data: { url: '/' },
                  },
                );
                return;
              }
            }
          } catch {}
        }
        const ws = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        const w = ws.find((x) => x.url.startsWith(self.location.origin));
        return w
          ? w.navigate(fallbackUrl).then((x) => (x || w).focus())
          : self.clients.openWindow(fallbackUrl);
      })(),
    );
    return;
  }
  const safeTarget = (() => {
    try {
      const parsed = new URL(
        e.notification.data?.url || '/',
        self.location.origin,
      );
      return parsed.origin === self.location.origin
        ? parsed.href
        : new URL('/', self.location.origin).href;
    } catch {
      return new URL('/', self.location.origin).href;
    }
  })();
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((ws) => {
        const w = ws.find((x) => x.url.startsWith(self.location.origin));
        return w
          ? w.navigate(safeTarget).then((x) => (x || w).focus())
          : self.clients.openWindow(safeTarget);
      }),
  );
});

self.addEventListener('fetch', (e) => {
  const reqUrl = new URL(e.request.url);
  if (
    e.request.method === 'POST' &&
    reqUrl.origin === self.location.origin &&
    reqUrl.pathname === '/share-target'
  ) {
    e.respondWith(
      (async () => {
        const redirectUrl = new URL(
          '/ket-qua?shared=1#check-h',
          self.location.origin,
        ).href;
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
  if (e.request.method !== 'GET' || reqUrl.origin !== self.location.origin)
    return;
  if (reqUrl.pathname.startsWith('/_next/static/')) {
    // Network-first (fresh chunks under `next dev`, whose chunk URLs don't change between edits), cache fallback offline.
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches
              .open(SHELL_CACHE)
              .then((c) => c.put(e.request, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches
            .open(SHELL_CACHE)
            .then((c) => c.match(e.request))
            .catch(() => null);
          return (
            hit ||
            (await caches.match(e.request).catch(() => null)) ||
            Response.error()
          );
        }),
    );
    return;
  }
  // Next.js RSC fetches (client navigation / router refresh): network only, but answer an offline failure with an
  // empty error response instead of an unhandled rejection; the router then falls back to a hard navigation.
  if (e.request.mode !== 'navigate') {
    if (
      reqUrl.searchParams.has('_rsc') ||
      e.request.headers.get('RSC') === '1'
    ) {
      e.respondWith(
        fetch(e.request).catch(
          () => new Response('', { status: 503, statusText: 'Offline' }),
        ),
      );
    }
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (
          res.ok &&
          reqUrl.pathname !== '/' &&
          !reqUrl.searchParams.has('_rsc') &&
          (res.headers.get('content-type') || '').includes('text/html')
        ) {
          const copy = res.clone();
          caches
            .open(SHELL_CACHE)
            .then((c) => c.put(reqUrl.pathname, copy))
            .catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const savedSove = await caches.match('/__vf-sove').catch(() => null);
        const sove = savedSove
          ? await savedSove.json().catch(() => null)
          : null;
        const hasSove = Boolean(
          sove && Array.isArray(sove.tickets) && sove.tickets.length > 0,
        );
        if (reqUrl.pathname === '/so-ve') {
          const shell = await caches
            .open(SHELL_CACHE)
            .then((c) => c.match('/so-ve'))
            .catch(() => null);
          if (shell) return shell;
          if (hasSove) {
            return new Response(offlineSovePage(sove), {
              headers: { 'content-type': 'text/html; charset=utf-8' },
            });
          }
        } else if (reqUrl.pathname !== '/') {
          const cachedPage = await caches
            .open(SHELL_CACHE)
            .then((c) => c.match(reqUrl.pathname))
            .catch(() => null);
          if (cachedPage) return cachedPage;
        }
        const saved = await caches.match('/__vf-today').catch(() => null);
        const s = saved ? await saved.json().catch(() => null) : null;
        return new Response(offlinePage(s, hasSove), {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }),
  );
});

const GAME_NAMES = {
  mega645: 'Mega 6/45',
  power655: 'Power 6/55',
  lotto535: 'Lotto 5/35',
  max3d: 'Max 3D',
  max3dplus: 'Max 3D+',
  max3dpro: 'Max 3D Pro',
  bingo18: 'Bingo18',
  keno: 'Keno',
};
const pad2 = (n) =>
  typeof n === 'number' ? String(n).padStart(2, '0') : String(n ?? '');
// Fallbacks for tickets saved without precomputed `numbers`/`raw` (lib/outbox.ts saveSoveCache without a formatter):
// ports of pickText / bingoBetText / pickToInputText in lib/app.ts.
function pickSpecials(p) {
  return Array.isArray(p.specials) && p.specials.length > 0
    ? p.specials
    : p.special != null
      ? [p.special]
      : [];
}
function bingoBetText(b) {
  if (!b || typeof b !== 'object') return '';
  if (b.type === 'one') return `1 số: ${b.num}`;
  if (b.type === 'two') return `2 số trùng: ${b.num}${b.num}`;
  if (b.type === 'three') return `3 số trùng: ${b.num}${b.num}${b.num}`;
  if (b.type === 'triple_any') return '3 số trùng bất kỳ';
  if (b.type === 'sum') return `Cộng tổng: ${b.total}`;
  return b.size === 'small'
    ? 'Nhỏ (3–9)'
    : b.size === 'draw'
      ? 'Hòa (10–11)'
      : 'Lớn (12–18)';
}
function pickText(p) {
  if (!p || typeof p !== 'object') return '';
  if (Array.isArray(p.nums)) {
    const sps = pickSpecials(p),
      n = p.nums.length;
    const prefix =
      p.bao === 5 && n === 5
        ? 'Bao 5: '
        : sps.length > 0 && (n > 5 || sps.length > 1)
          ? n === 5
            ? 'Bao ĐB: '
            : sps.length === 1
              ? `Bao ${n}: `
              : `Bao ${n}×${sps.length} ĐB: `
          : sps.length === 0 && n > 6
            ? `Bao ${n}: `
            : '';
    return `${prefix}${p.nums.map(pad2).join(' ')}${sps.length > 0 ? ` ĐB ${sps.map(pad2).join(' ')}` : ''}`;
  }
  if (p.num != null) return String(p.num);
  if (p.a != null) return `${p.a} ${p.b ?? ''}`.trim();
  return bingoBetText(p.bet);
}
function pickToInputText(p) {
  if (!p || typeof p !== 'object') return '';
  if (Array.isArray(p.nums)) {
    const sps = pickSpecials(p),
      s = p.nums.map(pad2).join(' ');
    return sps.length > 0 ? `${s} ĐB ${sps.map(pad2).join(' ')}` : s;
  }
  if (p.num != null) return String(p.num);
  if (p.a != null) return `${p.a} ${p.b ?? ''}`.trim();
  const b = p.bet;
  if (!b || typeof b !== 'object') return '';
  if (b.type === 'one') return String(b.num);
  if (b.type === 'two') return `${b.num}${b.num}`;
  if (b.type === 'three') return `${b.num}${b.num}${b.num}`;
  if (b.type === 'triple_any') return '3 số bất kỳ';
  if (b.type === 'sum') return `Tổng ${b.total}`;
  return b.size === 'small' ? 'Nhỏ' : b.size === 'draw' ? 'Hòa' : 'Lớn';
}
const THEME_SCRIPT = `<script>try{var t=localStorage.getItem('theme')||localStorage.getItem('vf_theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}}catch(e){}</script>`;
function offlineNav(activeHref) {
  const link = (href, label) =>
    `<a href="${href}"${activeHref === href ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="off-tabs" aria-label="Khu vực ngoại tuyến">${link('/', 'Hôm nay')}${link('/so-ve', 'Sổ vé')}${link('/ket-qua', 'Kết quả')}<button type="button" onclick="location.reload()">Thử lại</button></nav>`;
}
function offlineSovePage(sove) {
  const at = sove.cachedAt
    ? new Date(sove.cachedAt).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : '';
  const items = sove.tickets
    .slice(0, 50)
    .map((t) => {
      const numbers =
        typeof t?.numbers === 'string' && t.numbers
          ? t.numbers
          : pickText(t?.pick);
      const raw =
        typeof t?.raw === 'string' && t.raw
          ? t.raw
          : pickToInputText(t?.pick) || numbers;
      const id = t?.draw_id
        ? t.game === 'bingo18'
          ? `#${t.draw_id}`
          : `#${String(t.draw_id).padStart(5, '0')}`
        : '';
      const when = [t?.draw_date, id ? `kỳ ${id}` : '']
        .filter(Boolean)
        .join(', ');
      return `<li class="tk" data-game="${esc(t?.game)}"><div class="top"><b>${esc(GAME_NAMES[t?.game] || t?.game)}</b><span>${esc(when)}</span></div><div class="row"><div class="num">${esc(numbers)}</div><button type="button" class="cp" data-copy="${esc(raw)}">Chép số</button></div>${t?.note ? `<p class="note">${esc(t.note)}</p>` : ''}</li>`;
    })
    .join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sổ vé (ngoại tuyến)</title>
${THEME_SCRIPT}
<style>${OFFLINE_CSS}.offline-banner{margin:8px 0 12px;padding:10px 12px;border-radius:12px;font-weight:600;background:light-dark(#fff2dd,#34210b);border:1.5px solid light-dark(#9a4d00,#ffb347)}.note{margin-top:4px}</style></head>
<body><header class="off-top"><a class="off-brand" href="/">Vietlott Fortune</a><span class="off-pill">Ngoại tuyến</span></header><h1>Sổ vé</h1><div class="offline-banner" role="alert">Đang ngoại tuyến — hiển thị vé lưu gần nhất trên máy</div>${at ? `<p>Lưu trên máy lúc ${esc(at)}.</p>` : ''}<ul class="tks">${items}</ul><button class="retry" onclick="location.reload()">Thử lại</button>
${offlineNav('/so-ve')}${COPY_SCRIPT}</body></html>`;
}

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
function renderSplitBlock(d) {
  if (Array.isArray(d.splitGroups) && d.splitGroups.length > 0) {
    return d.splitGroups
      .map((g) => {
        const lines = (g.lines ?? [])
          .map(
            (l) =>
              `<div class="sline"><b>${esc(l.label)}</b><span class="num snum">${esc(l.numbers)}</span><em>${esc(l.status)}</em></div>`,
          )
          .join('');
        return `<li><div class="top"><b>Lotto 5/35 chia giải</b><span>${esc(g.time)}${g.id ? `, kỳ ${esc(g.id)}` : ''}, lần đặt ${esc(g.index)}</span><button type="button" class="cp" data-copy="${esc(g.copyBlock)}">Chép cụm</button></div><div class="slines">${lines}</div></li>`;
      })
      .join('');
  }
  return d.split
    ? `<li><div class="top"><b>Lotto 5/35</b><span>21:00, ngày chia giải</span></div><div>${esc(d.split)} vé: xem bộ số khi có mạng.</div></li>`
    : '';
}
function offlinePage(s, hasSove) {
  const at = s
    ? new Date(s.savedAt).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : '';
  const days = (s?.days ?? [])
    .map(
      (d) =>
        `<h2>${esc(d.label)}</h2>` +
        (d.items.length || d.split
          ? '<ul>' +
            d.items
              .map(
                (i) =>
                  `<li><div class="top"><b>${esc(i.game)}</b><span>${esc(i.time)}${i.id ? `, kỳ ${esc(i.id)}` : ''}</span><em>${esc(i.status)}</em></div><div class="row"><div class="num">${esc(i.numbers)}</div><button type="button" class="cp" data-copy="${esc(i.raw || i.numbers)}">Chép số</button></div></li>`,
              )
              .join('') +
            renderSplitBlock(d) +
            '</ul>'
          : '<p>Không có vé nào.</p>'),
    )
    .join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Không có mạng</title>
${THEME_SCRIPT}
<style>${OFFLINE_CSS}.acts{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:16px}.acts .retry{margin-top:0}.sove-link{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:999px;border:1.5px solid light-dark(#6b665d,#838b9e);background:light-dark(#f1ece3,#242937);color:inherit;font-weight:600;text-decoration:none}</style></head>
<body><header class="off-top"><a class="off-brand" href="/">Vietlott Fortune</a><span class="off-pill">Ngoại tuyến</span></header><h1>Không có mạng</h1>${
    s
      ? `<p>Vé đã lưu trên máy lúc ${esc(at)}. Có mạng lại thì mở ứng dụng để bấm “Tôi đã mua”.</p>${days}`
      : '<p>Hãy kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại.</p>'
  }<div class="acts"><button class="retry" onclick="location.reload()">Thử lại</button>${hasSove ? '<a class="sove-link" href="/so-ve">Mở Sổ vé đã lưu</a>' : ''}</div>
${offlineNav('/')}${COPY_SCRIPT}</body></html>`;
}

const OFFLINE_CSS = `:root{color-scheme:light dark}:root[data-theme="light"]{color-scheme:light}:root[data-theme="dark"]{color-scheme:dark}body{margin:0;padding:0 16px calc(84px + env(safe-area-inset-bottom,0px));font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:light-dark(oklch(97.5% 0.010 85),oklch(17.5% 0.014 268));color:light-dark(oklch(22% 0.020 268),oklch(96% 0.006 75))}
.off-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 0;margin-bottom:8px;border-bottom:1.5px solid light-dark(#6b665d,#838b9e)}.off-brand{font-weight:700;font-size:18px;text-decoration:none;color:inherit;min-height:44px;display:inline-flex;align-items:center}.off-pill{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:light-dark(#fff2dd,#34210b);color:light-dark(#763a00,#ffc166);border:1.5px solid light-dark(#9a4d00,#ffb347)}
h1{font-size:22px;margin:0 0 4px}h2{font-size:18px;margin:20px 0 8px}p{margin:4px 0}ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li{background:light-dark(oklch(100% 0 0),oklch(23.5% 0.020 268));border:1.5px solid light-dark(#6b665d,#838b9e);border-radius:12px;padding:10px 12px}.top{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.top span{color:light-dark(#4e4a44,#bcc3d4)}em{margin-left:auto;font-style:normal;font-weight:600}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:4px}
.num{font-size:22px;font-weight:700;letter-spacing:.04em}.slines{display:grid;gap:4px;margin-top:8px}.sline{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:baseline}
.snum{font-size:18px}button{font:inherit;min-height:44px;border:0;background:none;color:inherit;cursor:pointer}
.cp{font-size:14px;padding:0 12px;margin-left:auto;border-radius:999px;border:1.5px solid light-dark(#6b665d,#838b9e);background:light-dark(#f1ece3,#242937);font-weight:600;text-decoration:none}.retry{margin-top:16px;padding:10px 22px;border-radius:999px;font-weight:600;background:light-dark(oklch(45% 0.17 274),oklch(78% 0.10 274));color:light-dark(oklch(100% 0 0),oklch(19% 0.035 274))}
.off-tabs{position:fixed;inset:auto 0 0 0;z-index:20;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:6px 8px calc(6px + env(safe-area-inset-bottom,0px));background:light-dark(#ffffff,#1a1e28);border-top:1.5px solid light-dark(#6b665d,#838b9e)}
.off-tabs a,.off-tabs button{display:flex;align-items:center;justify-content:center;min-height:48px;padding:4px;border-radius:10px;font-size:12px;font-weight:600;text-align:center;text-decoration:none;color:light-dark(#3b3f4c,#cfd5e3)}.off-tabs a[aria-current="page"]{background:light-dark(#eceeff,#2b3148);color:light-dark(#3b44a8,#a8b5ff)}`;
const COPY_SCRIPT = `<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var t=b.getAttribute('data-copy')||'',old=b.textContent;function done(){b.textContent='Đã chép';setTimeout(function(){b.textContent=old},1500)}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done).catch(fb)}else{fb()}function fb(){var a=document.createElement('textarea');a.value=t;a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy');done()}catch(_){}a.remove()}});</script>`;
