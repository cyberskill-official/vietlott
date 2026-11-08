'use client';
import { useEffect, useState } from 'react';
import { loadCtx, type Ctx } from '@/lib/app';

export function useCtx() {
  const [ctx, setCtx] = useState<Ctx | null>(null); const [err, setErr] = useState('');
  const reload = () => loadCtx().then(setCtx, (e) => setErr(String(e.message ?? e)));
  useEffect(() => { reload(); }, []);
  return { ctx, err, reload };
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return now;
}
