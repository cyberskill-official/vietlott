'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Ctx, loadCtx, supabase, translateApiError } from '../lib/app.ts';
import { clearSoveCache } from '../lib/outbox.ts';
import { vnParts } from '../lib/schedule.ts';

let realtimeChannelSeq = 0;

export const EVENT_COOLDOWN_MS = 2_000;
export const FAST_POLL_MS = 15_000;
export const IDLE_POLL_MS = 60_000;

let lastSyncEndpointMs = 0;

/** Triggers on-demand multi-source verification on the server (20s server cooldown) and resolves whether HTTP succeeded. */
export async function triggerSyncLatest(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - lastSyncEndpointMs < 22_000) return false;
  lastSyncEndpointMs = now;
  try {
    const res = await fetch('/api/sync-latest', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

/** True right after scheduled draws (13:00, 18:00, 21:00 ICT) or when the user holds an unsettled ticket drawn within 45 min. */
export function isPostDrawWatchWindow(ctx: Ctx | null, now: number): boolean {
  if (Array.isArray(ctx?.tickets)) {
    for (const t of ctx.tickets) {
      const drawAt = Date.parse(t.draw_at);
      const st = ctx.settlements[t.id]?.status;
      if (
        drawAt <= now &&
        now - drawAt <= 45 * 60_000 &&
        st !== 'settled' &&
        st !== 'conflict'
      ) {
        return true;
      }
    }
  }
  const p = vnParts(now);
  const hm = p.h * 60 + p.mi;
  return (
    (hm >= 13 * 60 && hm <= 13 * 60 + 22) ||
    (hm >= 18 * 60 && hm <= 18 * 60 + 22) ||
    (hm >= 21 * 60 && hm <= 21 * 60 + 22)
  );
}

/** Loads the context and loads it again whenever someone signs in or out (the auth modal closes on its own). */
export function useCtx(fetchCtx: () => Promise<Ctx> = loadCtx) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [err, setErr] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const inflightRef = useRef<Promise<void> | null>(null);
  const mountedRef = useRef(true);
  const lastTriggerRef = useRef(0);
  const ctxRef = useRef<Ctx | null>(null);
  const scheduleIntervalRef = useRef<((reset?: boolean) => void) | null>(null);

  const reload = useCallback(() => {
    if (inflightRef.current) return inflightRef.current;
    const p = fetchCtx()
      .then(
        (c) => {
          ctxRef.current = c;
          scheduleIntervalRef.current?.(false);
          if (mountedRef.current) {
            setCtx(c);
            setErr('');
          }
        },
        (e) => {
          if (mountedRef.current) {
            setErr(translateApiError(e));
          }
        },
      )
      .finally(() => {
        inflightRef.current = null;
      });
    inflightRef.current = p;
    return p;
  }, [fetchCtx]);

  const retry = useCallback(() => {
    if (mountedRef.current) setErr('');
    return reload();
  }, [reload]);

  useEffect(() => {
    mountedRef.current = true;
    lastTriggerRef.current = Date.now();
    const isLiveBrowser =
      fetchCtx === loadCtx &&
      typeof window !== 'undefined' &&
      'location' in window;
    reload();

    // No supabase calls inside the callback itself (supabase-js holds a lock there): defer the reload.
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === 'SIGNED_OUT') {
        void clearSoveCache();
      }
      if (e === 'SIGNED_IN' || e === 'SIGNED_OUT' || e === 'USER_UPDATED') {
        setTimeout(() => {
          if (!mountedRef.current) return;
          lastTriggerRef.current = Date.now();
          scheduleInterval();
          void reload();
        }, 0);
      }
    });

    let id: ReturnType<typeof setInterval> | null = null;
    let activePollMs: number | null = null;
    const scheduleInterval = (reset = true) => {
      const pollMs =
        isLiveBrowser && isPostDrawWatchWindow(ctxRef.current, Date.now())
          ? FAST_POLL_MS
          : IDLE_POLL_MS;
      if (!reset && id !== null && activePollMs === pollMs) return;
      if (id) clearInterval(id);
      activePollMs = pollMs;
      id = setInterval(() => {
        if (
          typeof document !== 'undefined' &&
          document.visibilityState !== 'visible'
        )
          return;
        const now = Date.now();
        lastTriggerRef.current = now;
        if (isLiveBrowser && isPostDrawWatchWindow(ctxRef.current, now)) {
          if (mountedRef.current) setIsSyncing(true);
          void triggerSyncLatest().finally(() => {
            if (mountedRef.current) {
              void reload().finally(() => {
                if (mountedRef.current) {
                  setIsSyncing(false);
                  scheduleInterval(false);
                }
              });
            }
          });
        } else {
          void reload().finally(() => {
            if (mountedRef.current) scheduleInterval(false);
          });
        }
      }, pollMs);
    };
    scheduleIntervalRef.current = scheduleInterval;

    const onPullRefresh = () => {
      if (mountedRef.current) setIsSyncing(true);
      scheduleInterval();
      void reload().finally(() => {
        if (mountedRef.current) {
          setIsSyncing(false);
          scheduleInterval(false);
        }
      });
    };

    const onEvent = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      )
        return;
      const now = Date.now();
      if (now - lastTriggerRef.current < EVENT_COOLDOWN_MS) return;
      lastTriggerRef.current = now;
      scheduleInterval();
      void reload();
    };

    const channelName = `vf-live-results-${++realtimeChannelSeq}`;
    const realtimeChannel = isLiveBrowser
      ? supabase
          .channel(channelName)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'vietlott_draws' },
            () => onEvent(),
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'vietlott_settlements' },
            () => onEvent(),
          )
          .subscribe()
      : null;

    scheduleInterval();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onEvent);
      window.addEventListener('vf-pull-refresh', onPullRefresh);
    }
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onEvent);

    return () => {
      mountedRef.current = false;
      scheduleIntervalRef.current = null;
      data.subscription.unsubscribe();
      if (realtimeChannel) {
        void supabase.removeChannel(realtimeChannel);
      }
      if (id) clearInterval(id);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onEvent);
        window.removeEventListener('vf-pull-refresh', onPullRefresh);
      }
      if (typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onEvent);
    };
  }, [reload, fetchCtx]);

  const isWatchingDraw = isPostDrawWatchWindow(ctx, Date.now());
  return { ctx, err, reload, retry, isSyncing, isWatchingDraw };
}

/** Opens the sign-in modal (app/shell.tsx) from anywhere, optionally passing trigger element or context reason. */
export const openAuth = (triggerOrOpts?: unknown) => {
  if (triggerOrOpts instanceof HTMLElement) {
    window.dispatchEvent(
      new CustomEvent('vf-auth', { detail: { trigger: triggerOrOpts } }),
    );
    return;
  }
  if (
    triggerOrOpts &&
    typeof triggerOrOpts === 'object' &&
    ('trigger' in triggerOrOpts || 'reason' in triggerOrOpts)
  ) {
    window.dispatchEvent(
      new CustomEvent('vf-auth', {
        detail: triggerOrOpts as {
          trigger?: HTMLElement | null;
          reason?: string;
        },
      }),
    );
    return;
  }
  window.dispatchEvent(new Event('vf-auth'));
};

export function useNow(interval = 60_000) {
  const [now, setNow] = useState(
    () => Math.floor(Date.now() / interval) * interval,
  );

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const current = Date.now();
    const rem = current % interval;
    const delay = rem === 0 ? interval : interval - rem;
    const timeoutId = setTimeout(() => {
      setNow(Date.now());
      id = setInterval(() => setNow(Date.now()), interval);
    }, delay);
    return () => {
      clearTimeout(timeoutId);
      if (id) clearInterval(id);
    };
  }, [interval]);
  return now;
}
