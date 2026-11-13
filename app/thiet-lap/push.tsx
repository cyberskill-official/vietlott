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
type State = 'loading' | 'unsupported' | 'ios' | 'denied' | 'off' | 'on';

const isAppleMobile = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export function PushToggle() {
  const [st, setSt] = useState<State>('loading');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!KEY || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      // iPhone/iPad: web push only works once the app is added to the home screen and opened from there
      return setSt(isAppleMobile() && KEY ? 'ios' : 'unsupported');
    }
    if (Notification.permission === 'denied') return setSt('denied');
    navigator.serviceWorker
      .getRegistration('/')
      .then((r) => r?.pushManager.getSubscription())
      .then((s) => setSt(s ? 'on' : 'off'));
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
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function off() {
    setBusy(true);
    setErr('');
    const sub = await (
      await navigator.serviceWorker.getRegistration('/')
    )?.pushManager.getSubscription();
    if (sub) {
      await supabase
        .from('vietlott_push')
        .delete()
        .eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    setSt('off');
    setBusy(false);
  }
  if (st === 'loading') return null;
  return (
    <div className="push">
      <h3>Thông báo trên điện thoại</h3>
      {st === 'unsupported' && (
        <p className="meta">
          {isAppleMobile()
            ? 'Trên iPhone/iPad: bấm Chia sẻ → Thêm vào MH chính và mở từ biểu tượng mới để nhận thông báo đẩy (ngoài thông báo qua email).'
            : 'Trình duyệt hiện tại chưa hỗ trợ thông báo đẩy Web Push (bạn vẫn nhận đủ thông báo qua email ở trên).'}
        </p>
      )}
      {st === 'ios' && (
        <p className="meta">
          Trên iPhone/iPad, thông báo chỉ chạy khi ứng dụng đã được thêm vào màn
          hình chính. Trong Safari hoặc Chrome, bấm nút <b>Chia sẻ</b> →{' '}
          <b>Thêm vào MH chính</b>, mở ứng dụng từ biểu tượng mới, rồi vào lại
          đây để bật thông báo.
        </p>
      )}
      {st === 'denied' && (
        <p className="meta">
          Trình duyệt đang chặn thông báo của trang này. Mở cài đặt trang (biểu
          tượng ổ khóa cạnh địa chỉ) → Thông báo → Cho phép, rồi tải lại trang.
        </p>
      )}
      {st === 'off' && (
        <>
          <p className="meta">
            Nhắc giờ mua mỗi ngày (độ chính xác 15 phút) và hỏi lại nếu bạn quên
            bấm “Tôi đã mua”, báo ngay trên máy này khi trúng thưởng, khi có
            ngày Lotto chia giải, khi jackpot đáng mua và khi có tổng kết tháng.
          </p>
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={on}
          >
            <Icon name="bell" />
            Bật thông báo trên máy này
          </button>
        </>
      )}
      {st === 'on' && (
        <>
          <p className="notice is-ok">
            <Icon name="check" />
            <span>Đã bật thông báo trên máy này.</span>
          </p>
          <button
            className="linkish"
            type="button"
            disabled={busy}
            onClick={off}
          >
            Tắt thông báo trên máy này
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
      <h3>Cài ứng dụng lên điện thoại</h3>
      {st === 'prompt' ? (
        <>
          <p className="meta">
            Thêm Vietlott Fortune vào màn hình chính để mở nhanh như một ứng
            dụng.
          </p>
          <button className="btn ghost" type="button" onClick={install}>
            <Icon name="download" />
            Cài ứng dụng
          </button>
        </>
      ) : (
        <p className="meta">
          Trong Safari hoặc Chrome, bấm nút <b>Chia sẻ</b> (Chrome: ở góc trên
          bên phải thanh địa chỉ) → <b>Thêm vào MH chính</b>. Sau đó mở Vietlott
          Fortune từ biểu tượng mới; cách này cũng cần để bật thông báo trên
          iPhone/iPad.
        </p>
      )}
    </div>
  );
}
