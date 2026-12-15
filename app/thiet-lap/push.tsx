'use client';
// "Thông báo trên điện thoại": web push on this device: the daily buying reminder (crawler/remind.py) and the same alerts as
// the email (wins, Lotto split days, jackpots worth buying, the month's report). The subscription is a row in vietlott_push; the crawler sends to it.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/app';
import { Icon } from '../icons';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
const bytes = (b64: string) => {
  const s = atob(
    (b64 + '='.repeat((4 - (b64.length % 4)) % 4))
      .replace(/-/g, '+')
      .replace(/_/g, '/'),
  );
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
export type PushDeviceState =
  | 'loading'
  | 'unsupported'
  | 'ios'
  | 'denied'
  | 'off'
  | 'on';

const isAppleMobile = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

function detectPushState(cb: (state: PushDeviceState) => void) {
  if (
    typeof window === 'undefined' ||
    !KEY ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    cb(isAppleMobile() && KEY ? 'ios' : 'unsupported');
    return;
  }
  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'denied'
  ) {
    cb('denied');
    return;
  }
  navigator.serviceWorker
    .getRegistration('/')
    .then((r) => r?.pushManager.getSubscription())
    .then((s) => cb(s ? 'on' : 'off'))
    .catch(() => cb('off'));
}

export function usePushDeviceState(): PushDeviceState {
  const [st, setSt] = useState<PushDeviceState>('loading');
  useEffect(() => {
    detectPushState(setSt);
    const onChanged = () => detectPushState(setSt);
    window.addEventListener('vf-push-changed', onChanged);
    return () => window.removeEventListener('vf-push-changed', onChanged);
  }, []);
  return st;
}

export function PushToggle() {
  const [st, setSt] = useState<PushDeviceState>('loading');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    detectPushState(setSt);
    const onChanged = () => detectPushState(setSt);
    window.addEventListener('vf-push-changed', onChanged);
    return () => window.removeEventListener('vf-push-changed', onChanged);
  }, []);
  async function on() {
    setBusy(true);
    setErr('');
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      if ((await Notification.requestPermission()) !== 'granted') {
        setSt('denied');
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes(KEY),
      });
      const j = sub.toJSON();
      if (!j.keys?.p256dh || !j.keys?.auth) {
        throw new Error('Trình duyệt không cung cấp đủ khóa đẩy.');
      }
      const { error } = await supabase.from('vietlott_push').upsert(
        {
          endpoint: sub.endpoint,
          p256dh: j.keys.p256dh,
          auth: j.keys.auth,
        },
        { onConflict: 'endpoint' },
      );
      if (error) throw error;
      await reg.showNotification('Vietlott Fortune', {
        body: 'Đã bật thông báo trên thiết bị này.',
        icon: '/icons/192',
      });
      setSt('on');
      window.dispatchEvent(new Event('vf-push-changed'));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function off() {
    setBusy(true);
    setErr('');
    try {
      const sub = await (
        await navigator.serviceWorker.getRegistration('/')
      )?.pushManager.getSubscription();
      if (sub) {
        const { error } = await supabase
          .from('vietlott_push')
          .delete()
          .eq('endpoint', sub.endpoint);
        if (error) throw error;
        await sub.unsubscribe();
      }
      setSt('off');
      window.dispatchEvent(new Event('vf-push-changed'));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (st === 'loading') return null;
  return (
    <div className="push">
      <h3>Thông báo</h3>
      {st === 'unsupported' && (
        <p className="meta">
          {isAppleMobile()
            ? 'Trên iPhone, iPad: bấm Chia sẻ, chọn Thêm vào Màn hình chính rồi mở ứng dụng từ biểu tượng mới để bật thông báo.'
            : 'Trình duyệt này chưa hỗ trợ thông báo. Bạn vẫn nhận tin qua email.'}
        </p>
      )}
      {st === 'ios' && (
        <p className="meta">
          Bấm nút Chia sẻ của Safari hoặc Chrome, chọn Thêm vào Màn hình chính,
          mở ứng dụng từ biểu tượng mới rồi vào lại đây. iPhone, iPad chỉ cho
          thông báo khi ứng dụng nằm ở màn hình chính.
        </p>
      )}
      {st === 'denied' && (
        <p className="meta">
          Bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn Thông báo, Cho phép rồi
          tải lại trang. Trình duyệt đang chặn thông báo của trang này.
        </p>
      )}
      {st === 'off' && (
        <>
          <p className="meta">
            Bật để máy này nhắc giờ mua và báo khi trúng thưởng.
          </p>
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={on}
          >
            <Icon name="bell" />
            Bật thông báo
          </button>
        </>
      )}
      {st === 'on' && (
        <>
          <p className="meta ok">
            <Icon name="check" />
            Đã bật thông báo trên máy này.
          </p>
          <button
            className="linkish"
            type="button"
            disabled={busy}
            onClick={off}
          >
            Tắt thông báo
          </button>
        </>
      )}
      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
    </div>
  );
}

/** "Cài ứng dụng": add Vietlott Fortune to the home screen. Android/desktop Chrome: the browser's own offer, kept by Shell
 *  (beforeinstallprompt); iPhone/iPad: the Share → Thêm vào MH chính steps (Safari or Chrome). Hidden once installed, or when
 *  the browser offers neither. */
export function InstallApp() {
  const [st, setSt] = useState<'hidden' | 'prompt' | 'ios'>('hidden');
  useEffect(() => {
    const installed =
      matchMedia('(display-mode: standalone)').matches ||
      Boolean(navigator.standalone);
    if (installed) return;
    if (isAppleMobile()) return setSt('ios');
    const ready = () => window.__vfInstall && setSt('prompt');
    ready();
    window.addEventListener('vf-installable', ready);
    return () => window.removeEventListener('vf-installable', ready);
  }, []);
  async function install() {
    const e = window.__vfInstall;
    if (!e) return;
    e.prompt();
    const { outcome } = await e.userChoice;
    window.__vfInstall = null;
    if (outcome === 'accepted') setSt('hidden');
  }
  if (st === 'hidden') return null;
  return (
    <div className="push">
      <h3>Cài ứng dụng</h3>
      {st === 'prompt' ? (
        <button className="btn ghost" type="button" onClick={install}>
          <Icon name="download" />
          Cài ứng dụng
        </button>
      ) : (
        <p className="meta">
          Bấm nút Chia sẻ của Safari hoặc Chrome, chọn Thêm vào Màn hình chính
          rồi mở ứng dụng từ biểu tượng mới.
        </p>
      )}
    </div>
  );
}
