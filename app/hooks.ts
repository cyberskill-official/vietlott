'use client';
import { useEffect, useState } from 'react';
import { type Ctx, loadCtx, supabase } from '../lib/app.ts';

/** Loads the context and loads it again whenever someone signs in or out (the auth modal closes on its own). */
export function useCtx() {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [err, setErr] = useState('');
  const reload = () =>
    loadCtx().then(
      (c) => {
        setCtx(c);
        setErr('');
      },
      (e) => setErr(String(e.message ?? e)),
    );
  useEffect(() => {
    reload();
    // No supabase calls inside the callback itself (supabase-js holds a lock there): defer the reload.
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === 'SIGNED_IN' || e === 'SIGNED_OUT' || e === 'USER_UPDATED')
        setTimeout(reload, 0);
    });
    const onVis = () => {
      if (document.visibilityState === 'visible') reload();
    };
    const id = setInterval(onVis, 60_000);
    window.addEventListener('focus', onVis);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      data.subscription.unsubscribe();
      clearInterval(id);
      window.removeEventListener('focus', onVis);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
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
