'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Ctx, loadCtx, supabase } from '../lib/app.ts';

export const EVENT_COOLDOWN_MS = 2_000;

/** Loads the context and loads it again whenever someone signs in or out (the auth modal closes on its own). */
export function useCtx(fetchCtx: () => Promise<Ctx> = loadCtx) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [err, setErr] = useState('');
  const inflightRef = useRef<Promise<void> | null>(null);
  const mountedRef = useRef(true);
  const lastTriggerRef = useRef(0);

  const reload = useCallback(() => {
    if (inflightRef.current) return inflightRef.current;
    const p = fetchCtx()
      .then(
        (c) => {
          if (mountedRef.current) {
            setCtx(c);
            setErr('');
          }
        },
        (e) => {
          if (mountedRef.current) {
            setErr(String(e.message ?? e));
          }
        },
      )
      .finally(() => {
        inflightRef.current = null;
      });
    inflightRef.current = p;
    return p;
  }, [fetchCtx]);

  useEffect(() => {
    mountedRef.current = true;
    lastTriggerRef.current = Date.now();
    reload();

    // No supabase calls inside the callback itself (supabase-js holds a lock there): defer the reload.
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === 'SIGNED_IN' || e === 'SIGNED_OUT' || e === 'USER_UPDATED') {
        setTimeout(() => {
          lastTriggerRef.current = Date.now();
          scheduleInterval();
          reload();
        }, 0);
      }
    });

    let id: ReturnType<typeof setInterval> | null = null;
    const scheduleInterval = () => {
      if (id) clearInterval(id);
      id = setInterval(() => {
        if (
          typeof document !== 'undefined' &&
          document.visibilityState !== 'visible'
        )
          return;
        lastTriggerRef.current = Date.now();
        reload();
      }, 60_000);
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
      reload();
    };

    scheduleInterval();
    if (typeof window !== 'undefined')
      window.addEventListener('focus', onEvent);
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onEvent);

    return () => {
      mountedRef.current = false;
      data.subscription.unsubscribe();
      if (id) clearInterval(id);
      if (typeof window !== 'undefined')
        window.removeEventListener('focus', onEvent);
      if (typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onEvent);
    };
  }, [reload]);

  return { ctx, err, reload };
}

/** Opens the sign-in modal (app/shell.tsx) from anywhere. */
export const openAuth = (trigger?: unknown) =>
  window.dispatchEvent(
    trigger instanceof HTMLElement
      ? new CustomEvent('vf-auth', { detail: { trigger } })
      : new Event('vf-auth'),
  );

export function useNow(interval = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setInterval>;
    const rem = Date.now() % interval;
    const delay = rem === 0 ? interval : interval - rem;
    const timeoutId = setTimeout(() => {
      setNow(Date.now());
      id = setInterval(() => setNow(Date.now()), interval);
    }, delay);
    return () => {
      clearTimeout(timeoutId);
      clearInterval(id);
    };
  }, [interval]);
  return now;
}
