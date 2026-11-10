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
  if (!telemetry || !telemetry.fetched_at) {
    return (
      <span className={`tag ${className}`} title="Chưa có dữ liệu nguồn và thời gian thu thập">
        chưa có nguồn
      </span>
    );
  }

  const fetchedAtMs = Date.parse(telemetry.fetched_at);
  const ageMs = Math.max(0, now - fetchedAtMs);
  const ageHours = ageMs / 3600_000;
  const relAge = formatRelativeAge(ageMs);
  const srcNames = formatSourceNames(telemetry.sources);

  let absoluteTime = '';
  try {
    absoluteTime = new Date(telemetry.fetched_at).toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    absoluteTime = telemetry.fetched_at;
  }

  const hoverTitle = `${relAge} (Cập nhật: ${absoluteTime}${srcNames ? ` · Nguồn: ${srcNames}` : ''}${telemetry.status ? ` · Trạng thái: ${telemetry.status}` : ''})`;

  if (telemetry.status === 'conflict') {
    return (
      <span className={`tag open ${className}`} title={hoverTitle}>
        ⚠️ Bất đồng: {relAge}
      </span>
    );
  }

  // Older than 12 hours: amber warning badge
  if (ageHours > 12) {
    return (
      <span className={`tag wait ${className}`} title={hoverTitle}>
        ⚠️ {relAge}{srcNames ? ` · ${srcNames}` : ''}
      </span>
    );
  }

  // Fresh (<= 12 hours): green badge
  return (
    <span className={`tag ok ${className}`} title={hoverTitle}>
      {relAge}{srcNames ? ` · ${srcNames}` : ''}
    </span>
  );
}
