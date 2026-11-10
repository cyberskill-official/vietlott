import type { JackpotTelemetry } from './planner.ts';

export function formatRelativeAge(ageMs: number): string {
  if (ageMs < 60_000) return 'vừa xong';
  if (ageMs < 3600_000) return `${Math.floor(ageMs / 60_000)} phút trước`;
  if (ageMs < 24 * 3600_000) return `${Math.floor(ageMs / 3600_000)} giờ trước`;
  return `${Math.floor(ageMs / (24 * 3600_000))} ngày trước`;
}

export function formatSourceNames(sources?: string[] | null): string {
  if (!sources || sources.length === 0) return '';
  return sources.map((s) => s.replace(/^html:/, '')).join(', ');
}

export function isJackpotStale(telemetry?: JackpotTelemetry | null, thresholdHours = 12, now = Date.now()): boolean {
  if (!telemetry?.fetched_at) return false;
  const t = Date.parse(telemetry.fetched_at);
  if (isNaN(t)) return false;
  return (now - t) / 3600_000 > thresholdHours;
}
