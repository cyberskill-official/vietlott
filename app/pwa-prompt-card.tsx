'use client';

import { useEffect, useState } from 'react';
import { type Ctx, supabase, todayRows } from '@/lib/app';
import { vnDate } from '@/lib/schedule';
import { Icon } from './icons';

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

function vapidBytes(b64: string) {
  const s = atob(
    (b64 + '='.repeat((4 - (b64.length % 4)) % 4))
      .replace(/-/g, '+')
      .replace(/_/g, '/'),
  );
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function syncWebPushSubscription(userId?: string | null) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const reg = await navigator.serviceWorker.register('/sw.js');
  if (
    VAPID_KEY &&
    userId &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    reg.pushManager?.subscribe
  ) {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidBytes(VAPID_KEY),
      });
    }
    const j = sub.toJSON();
    if (j.keys?.p256dh && j.keys?.auth) {
      await supabase.from('vietlott_push').upsert(
        {
          endpoint: sub.endpoint,
          p256dh: j.keys.p256dh,
          auth: j.keys.auth,
        },
        { onConflict: 'endpoint' },
      );
    }
  }
  return reg;
}

export function PwaPromptCard({ ctx, now }: { ctx: Ctx | null; now: number }) {
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [pushStatus, setPushStatus] = useState<
    'default' | 'granted' | 'denied'
  >('default');
  const [hint, setHint] = useState('');
  const userId = ctx?.user?.id ?? null;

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

  // Auto-repair: ensure devices that already granted Notification permission also have a live vietlott_push row
  useEffect(() => {
    if (!mounted || pushStatus !== 'granted' || !userId || !VAPID_KEY) return;
    syncWebPushSubscription(userId).catch(() => {});
  }, [mounted, pushStatus, userId]);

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
    const win = window as unknown as {
      __vfInstall?: {
        prompt: () => void;
        userChoice: Promise<{ outcome: string }>;
      } | null;
    };
    const e = win.__vfInstall;
    if (e) {
      win.__vfInstall = null;
      e.prompt();
      try {
        const { outcome } = await e.userChoice;
        if (outcome === 'accepted') setIsStandalone(true);
      } catch {}
    } else {
      setHint(
        'Trên iPhone, iPad: bấm Chia sẻ rồi chọn Thêm vào Màn hình chính. Trên Android: bấm menu ba chấm rồi chọn Cài đặt ứng dụng.',
      );
    }
  };

  const handlePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setHint('');
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setPushStatus('granted');
        const reg = await syncWebPushSubscription(userId);
        window.dispatchEvent(new Event('vf-push-changed'));
        await reg?.showNotification?.('Vietlott Fortune', {
          body: 'Đã bật thông báo trên thiết bị này.',
          icon: '/icons/192',
        });
      } else if (perm === 'denied') {
        setPushStatus('denied');
        setHint(
          'Trình duyệt đang chặn thông báo. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ để cho phép.',
        );
      }
    } catch {
      setHint(
        'Chưa đăng ký được thông báo đẩy trên trình duyệt này. Bạn có thể mở mục Kế hoạch để kiểm tra.',
      );
    }
  };

  return (
    <section
      className="section pwa-prompt-card pwa-prompt"
      aria-labelledby="pwa-prompt-title"
    >
      <h3 id="pwa-prompt-title">Cài ứng dụng</h3>
      <p className="meta">
        Cài vào màn hình chính và bật thông báo để không lỡ giờ quay.
      </p>
      <div className="pwa-prompt-card__actions pwa-prompt__actions">
        <button type="button" className="btn ghost sm" onClick={handleInstall}>
          <Icon name="download" />
          <span>Cài ứng dụng</span>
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
      {hint && (
        <p className="meta" role="status">
          {hint}
        </p>
      )}
    </section>
  );
}
