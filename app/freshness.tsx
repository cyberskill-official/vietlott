'use client';

import React from 'react';
import type { JackpotTelemetry } from '@/lib/planner';
import { formatRelativeAge, formatSourceNames, isJackpotStale } from '@/lib/freshness';

export { formatRelativeAge, formatSourceNames, isJackpotStale };

export function FreshnessBadge({
  telemetry,
  now = Date.now(),
  className = '',
}: {
  telemetry?: JackpotTelemetry | null;
  now?: number;
  className?: string;
}) {
  if (!telemetry || !telemetry.fetched_at) return null;

  const fetchedAtMs = Date.parse(telemetry.fetched_at);
  if (Number.isNaN(fetchedAtMs)) return null;
  const ageMs = Math.max(0, now - fetchedAtMs);
  const ageHours = ageMs / 3600_000;
  const relAge = formatRelativeAge(ageMs);

  let absoluteTime = '';
  try {
    absoluteTime = new Date(telemetry.fetched_at).toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    absoluteTime = telemetry.fetched_at;
  }

  return (
    <span className={`tag ${ageHours > 24 ? 'wait' : 'ok'} ${className}`.trim()} title={`Cập nhật lúc ${absoluteTime}`}>
      cập nhật {relAge}
    </span>
  );
}
