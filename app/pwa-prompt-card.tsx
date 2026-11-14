'use client';

import { useEffect, useState } from 'react';
import type { Ctx } from '@/lib/app';
import { todayRows } from '@/lib/app';
import { vnDate } from '@/lib/schedule';
import { Icon } from './icons';

export function PwaPromptCard({ ctx, now }: { ctx: Ctx | null; now: number }) {
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [pushStatus, setPushStatus] = useState<
    'default' | 'granted' | 'denied'
  >('default');

  useEffect(() => {
    setMounted(true);

    // 1. Check dismissal in localStorage
    try {
      const isDismissed =
        localStorage.getItem('vf_pwa_push_dismissed') === '1' ||
        localStorage.getItem('vf_pwa_dismissed_v1') === '1';
      if (isDismissed) setDismissed(true);
    } catch {}

    // 2. Check standalone mode
    try {
      const standalone =
        (typeof window !== 'undefined' &&
          window.matchMedia('(display-mode: standalone)').matches) ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);
      setIsStandalone(Boolean(standalone));
    } catch {}

    // 3. Check push notification permission
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        setPushStatus('granted');
      } else if (Notification.permission === 'denied') {
        setPushStatus('denied');
      }
    }
  }, []);

  if (!mounted || dismissed || isStandalone || !ctx) return null;

  // Condition to show: only when user has a pending ticket waiting for a draw
  const today = vnDate(now);
  const rows = todayRows(ctx, now);
  const hasPending =
    rows.some((r) => r.ticket) ||
    ctx.tickets.some(
      (t) =>
        t.actual_won === null &&
        (!ctx.settlements[t.id] ||
          ctx.settlements[t.id].status !== 'settled') &&
        t.draw_date >= today,
    );

  if (!hasPending) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem('vf_pwa_push_dismissed', '1');
      localStorage.setItem('vf_pwa_dismissed_v1', '1');
    } catch {}
    setDismissed(true);
  };

  const handleInstall = async () => {
    const e = (
      window as unknown as {
        __vfInstall?: {
          prompt: () => void;
          userChoice: Promise<{ outcome: string }>;
        };
      }
    ).__vfInstall;
    if (e) {
      e.prompt();
      try {
        const { outcome } = await e.userChoice;
        if (outcome === 'accepted') setIsStandalone(true);
      } catch {}
    } else {
      alert(
        'Để cài đặt ứng dụng:\n- Trên iPhone/Safari: Bấm nút Chia sẻ (biểu tượng hộp có mũi tên) → Thêm vào MH chính.\n- Trên Android/Chrome: Bấm menu 3 chấm (⋮) → Cài đặt ứng dụng.',
      );
    }
  };

  const handlePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setPushStatus('granted');
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.register('/sw.js');
          await reg.showNotification?.('Vietlott Fortune', {
            body: 'Đã bật thông báo trên thiết bị này.',
            icon: '/icons/192',
          });
        }
      } else if (perm === 'denied') {
        setPushStatus('denied');
      }
    } catch {}
  };

  return (
    <section
      className="pwa-prompt-card pwa-prompt"
      aria-labelledby="pwa-prompt-title"
    >
      <h3 id="pwa-prompt-title">Cài đặt ứng dụng & Nhận thông báo</h3>
      <p>
        Thêm Vietlott Fortune vào màn hình chính và bật thông báo để không bỏ lỡ
        giờ quay và nhận kết quả trúng thưởng nhanh nhất.
      </p>
      <div className="pwa-prompt-card__actions pwa-prompt__actions">
        <button
          type="button"
          className="btn ghost sm pwa-prompt__main"
          onClick={handleInstall}
        >
          <Icon name="download" />
          <span>Cài đặt ứng dụng</span>
        </button>
        <button
          type="button"
          className="btn ghost sm"
          onClick={handlePush}
          disabled={pushStatus === 'granted'}
        >
          <Icon name={pushStatus === 'granted' ? 'check' : 'bell'} />
          <span>
            {pushStatus === 'granted' ? 'Đã bật thông báo' : 'Bật thông báo'}
          </span>
        </button>
        <button
          type="button"
          className="btn linkish sm"
          onClick={handleDismiss}
        >
          Để sau
        </button>
      </div>
    </section>
  );
}
