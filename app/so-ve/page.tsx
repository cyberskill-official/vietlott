'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/app';
import {
  loadOfflineCache,
  mirrorSoveCache,
  registerOutboxAutoFlush,
  saveSoveCache,
} from '@/lib/outbox';
import { Balls, hitsOf } from '../balls';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { MyTickets } from '../ket-qua/mine';
import { NeedsLogin } from '../shell';

const SAMPLE_WIN_PICK = { nums: [5, 14, 23, 31, 36, 42] };
const SAMPLE_WIN_DRAW = [5, 14, 23, 28, 39, 44];
const SAMPLE_SPLIT_PICK = { nums: [4, 13, 19, 28, 34], special: 8 };
// Must match SHELL_CACHE in public/sw.js.
const SHELL_CACHE = 'vf-shell-v1';

export default function TicketsLedgerPage() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const updateOnlineStatus = () => {
      setIsOffline(
        typeof navigator !== 'undefined' && navigator.onLine === false,
      );
    };
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  useEffect(() => {
    return registerOutboxAutoFlush(supabase, reload);
  }, [reload]);

  useEffect(() => {
    if (
      !ctx ||
      ctx.isOffline ||
      typeof navigator === 'undefined' ||
      !navigator.onLine
    ) {
      return;
    }
    if (ctx.tickets?.length) {
      saveSoveCache(ctx.tickets, ctx.settlements);
      return;
    }
    // Empty server list: keep a non-empty saved cache (never overwrite it with []), but make sure the
    // service worker's Cache Storage copy (/__vf-sove) mirrors it for offline reloads.
    const saved = loadOfflineCache();
    if (saved?.tickets.length) {
      void mirrorSoveCache(JSON.stringify(saved));
    }
  }, [ctx]);

  // Warm the SW shell cache so an offline reload of /so-ve boots this page even on the very first
  // visit (the document and chunks loaded before /sw.js was registered, so it never saw them).
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !navigator.onLine ||
      !('caches' in window)
    ) {
      return;
    }
    let cancelled = false;
    const warm = async () => {
      try {
        const cache = await caches.open(SHELL_CACHE);
        const res = await fetch('/so-ve', {
          credentials: 'same-origin',
          headers: { Accept: 'text/html' },
        });
        if (
          !cancelled &&
          res.ok &&
          res.headers.get('content-type')?.includes('text/html')
        ) {
          await cache.put('/so-ve', res);
        }
        const urls = new Set<string>();
        for (const el of document.querySelectorAll<
          HTMLScriptElement | HTMLLinkElement
        >(
          'script[src*="/_next/static/"], link[rel="stylesheet"][href*="/_next/static/"]',
        )) {
          const raw = el instanceof HTMLScriptElement ? el.src : el.href;
          if (!raw) continue;
          const u = new URL(raw, window.location.href);
          if (u.origin === window.location.origin) urls.add(u.href);
        }
        for (const url of urls) {
          if (cancelled) return;
          if (await cache.match(url)) continue;
          await cache.add(url).catch(() => {});
        }
      } catch {
        // Best effort: shell warming must never break the page.
      }
    };
    void warm();
    return () => {
      cancelled = true;
    };
  }, []);

  const showOfflineBanner = Boolean(isOffline || ctx?.isOffline);

  if (err && !ctx) {
    return (
      <>
        <h1>Sổ vé</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  }

  if (!ctx) {
    return (
      <>
        <h1>Sổ vé</h1>
        <p className="loading" role="status">
          Đang tải sổ vé…
        </p>
      </>
    );
  }

  if (!ctx.user) {
    return (
      <>
        <h1>Sổ vé</h1>
        {showOfflineBanner && (
          <div className="offline-banner notice is-warning" role="alert">
            <Icon name="alert" />
            <span>Đang mất mạng, chỉ xem được 50 vé gần nhất.</span>
          </div>
        )}
        <NeedsLogin text="Đăng nhập để lưu vé và tự dò kết quả." />
        <section
          className="section ledger-preview"
          aria-labelledby="ledger-preview-h"
        >
          <h2 id="ledger-preview-h">Ví dụ sổ vé</h2>
          <ul className="month__facts">
            <li>
              <span className="meta">Đã mua</span>
              <b className="num">2 vé</b>
            </li>
            <li>
              <span className="meta">Đã chi</span>
              <b className="num">20.000 đ</b>
            </li>
            <li>
              <span className="meta">Đã nhận</span>
              <b className="num">30.000 đ</b>
            </li>
          </ul>
          <ul className="tks">
            <li className="tk" data-game="mega645">
              <div className="tk__head">
                <span className="game">Mega 6/45</span>
                <span className="meta num">18:00, kỳ #01585</span>
                <span className="tag win">Trúng</span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls
                    pick={SAMPLE_WIN_PICK}
                    mini
                    hit={hitsOf('mega645', SAMPLE_WIN_DRAW)}
                  />
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">10.000 đ</span>
                  <span className="meta">nhận</span>{' '}
                  <span className="num pos">+30.000 đ</span>
                </span>
              </div>
            </li>
            <li className="tk" data-game="lotto535">
              <div className="tk__head">
                <span className="game">Lotto 5/35</span>
                <span className="meta num">21:00, kỳ #01004</span>
                <span className="tag open">Chờ quay</span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls pick={SAMPLE_SPLIT_PICK} mini />
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">10.000 đ</span>
                </span>
              </div>
            </li>
          </ul>
        </section>
      </>
    );
  }

  return (
    <>
      <h1>Sổ vé</h1>
      {showOfflineBanner && (
        <div className="offline-banner notice is-warning" role="alert">
          <Icon name="alert" />
          <span>Đang mất mạng, chỉ xem được 50 vé gần nhất.</span>
        </div>
      )}
      <MyTickets ctx={ctx} reload={reload} now={now} />
    </>
  );
}
