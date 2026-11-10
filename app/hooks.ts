'use client';
import { useEffect, useState } from 'react';
import { loadCtx, supabase, type Ctx } from '@/lib/app';

/** Loads the context and loads it again whenever someone signs in or out (the auth modal closes on its own). */
export function useCtx() {
  const [ctx, setCtx] = useState<Ctx | null>(null); const [err, setErr] = useState('');
  const reload = () => loadCtx().then((c) => { setCtx(c); setErr(''); }, (e) => setErr(String(e.message ?? e)));
  useEffect(() => {
    reload();
    // No supabase calls inside the callback itself (supabase-js holds a lock there): defer the reload.
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT' || e === 'USER_UPDATED') setTimeout(reload, 0); });
    const onVis = () => { if (document.visibilityState === 'visible') reload(); };
    const id = setInterval(onVis, 60_000);
    window.addEventListener('focus', onVis); document.addEventListener('visibilitychange', onVis);
    return () => { data.subscription.unsubscribe(); clearInterval(id); window.removeEventListener('focus', onVis); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return { ctx, err, reload };
}

/** Opens the sign-in modal (app/shell.tsx) from anywhere. */
export const openAuth = () => window.dispatchEvent(new Event('vf-auth'));

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return now;
}
