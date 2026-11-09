import { pad } from '@/lib/schedule';
import { countdown } from '@/lib/app';

/** Countdown to the second. Each digit is keyed by its value, so only the digit that changed remounts and plays the tick. */
export function Clock({ ms, big = false }: { ms: number; big?: boolean }) {
  if (ms <= 0) return <span className="count is-closed">hết hạn</span>;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  const hms = `${pad(h)}:${pad(m)}:${pad(s % 60)}`; const soon = ms < 15 * 60_000;
  return (
    <span className={`count${big ? ' is-big' : ''}${soon ? ' is-soon' : ''}`} role="timer" aria-label={countdown(ms)}>
      {d > 0 && <span className="count__d">{d} ngày</span>}
      <span className="count__hms" aria-hidden="true">{[...hms].map((c, i) => <span key={`${i}${c}`} className={c === ':' ? 'sep' : 'dg'}>{c}</span>)}</span>
    </span>
  );
}
