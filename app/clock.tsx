'use client';
import { useEffect, useRef, useState } from 'react';
import { countdown } from '@/lib/app';
import { pad } from '@/lib/schedule';

export type ClockProps = {
  target?: number;
  closeAt?: number;
  ms?: number;
  big?: boolean;
  onExpire?: () => void;
};

/** Countdown to the second. Each digit is keyed by its value, so only the digit that changed remounts and plays the tick. */
const HMS_SLOTS = ['h1', 'h2', 'c1', 'm1', 'm2', 'c2', 's1', 's2'] as const;

export function Clock({
  target,
  closeAt,
  ms,
  big = false,
  onExpire,
}: ClockProps) {
  const prevMsRef = useRef(ms);
  const [msTarget, setMsTarget] = useState(() =>
    ms != null ? Date.now() + ms : 0,
  );
  if (prevMsRef.current !== ms) {
    prevMsRef.current = ms;
    setMsTarget(ms != null ? Date.now() + ms : 0);
  }
  const targetTime = target ?? closeAt ?? msTarget;

  const [rem, setRem] = useState(() => Math.max(0, targetTime - Date.now()));
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const expiredRef = useRef(false);

  useEffect(() => {
    expiredRef.current = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      const now = Date.now();
      const current = Math.max(0, targetTime - now);
      setRem(current);
      if (current <= 0) {
        if (!expiredRef.current) {
          expiredRef.current = true;
          onExpireRef.current?.();
        }
        return;
      }
      const remMs = targetTime - Date.now();
      const phase = remMs % 1000;
      const delay = phase <= 0 ? 1000 : phase;
      timerId = setTimeout(tick, delay);
    };

    const currentRem = Math.max(0, targetTime - Date.now());
    setRem(currentRem);
    if (currentRem <= 0) {
      if (!expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current?.();
      }
      return;
    }

    const remMs = targetTime - Date.now();
    const phase = remMs % 1000;
    const initialDelay = phase <= 0 ? 1000 : phase;
    timerId = setTimeout(tick, initialDelay);

    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, [targetTime]);

  if (rem <= 0) return <span className="count is-closed">hết hạn</span>;
  const s = Math.floor(rem / 1000),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  const hms = `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
  const soon = rem < 15 * 60_000;
  return (
    <span
      className={`count${big ? ' is-big' : ''}${soon ? ' is-soon' : ''}`}
      role="timer"
      aria-label={countdown(rem)}
    >
      {d > 0 && <span className="count__d">{d} ngày</span>}
      <span className="count__hms" aria-hidden="true">
        {HMS_SLOTS.map((slotKey, pos) => {
          const c = hms[pos] ?? '';
          return (
            <span key={slotKey} className={c === ':' ? 'sep' : 'dg'}>
              {c}
            </span>
          );
        })}
      </span>
    </span>
  );
}
