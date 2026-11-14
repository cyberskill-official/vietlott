'use client';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __vfInstall?: BeforeInstallPromptEvent | null;
  }
  interface Navigator {
    standalone?: boolean;
  }
}

import type { Session } from '@supabase/supabase-js';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  APP,
  accountState,
  type Ctx,
  claims,
  loadCtx,
  supabase,
  todayRows,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';

import { Logo } from './brand-icon';
import { openAuth, useNow } from './hooks';
import { GoogleG, Icon } from './icons';
import ThemeToggle, { TextSize } from './theme';

const TABS = [
  ['/', 'Hôm nay', 'today'],
  ['/so-ve', 'Sổ vé', 'book'],
  ['/ket-qua', 'Kết quả', 'results'],
  ['/thiet-lap', 'Kế hoạch', 'sliders'],
] as const;

export default function Shell({ children }: { children: React.ReactNode }) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const now = useNow();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profileName, setProfileName] = useState<string | null | undefined>(
    undefined,
  );
  const [recovering, setRecovering] = useState(false);
  const path = usePathname();
  const dlg = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const isRestoringRef = useRef(false);
  const downOnBackdrop = useRef(false);
  const account = accountState(session),
    registered = account === 'registered';

  const soVeBadge = !!ctx && claims(ctx, now).length > 0;
  const todayBadge =
    registered &&
    !!ctx &&
    todayRows(ctx, now).some((r) => !r.ticket && now < r.slot.closeAt);

  const handleTabClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (path === href) {
      if (typeof window !== 'undefined' && window.scrollY > 60) {
        e.preventDefault();
        const prefersReducedMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)',
        ).matches;
        window.scrollTo({
          top: 0,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });
        navigator.vibrate?.(8);
      }
    }
  };

  const restoreFocus = () => {
    if (isRestoringRef.current) return;
    isRestoringRef.current = true;
    setTimeout(() => {
      isRestoringRef.current = false;
      const trigger = triggerRef.current;
      triggerRef.current = null;
      if (trigger?.isConnected) {
        focusElement(trigger);
      } else {
        const fallback =
          document.querySelector<HTMLElement>('.wordmark') ??
          document.querySelector<HTMLElement>('.container');
        focusElement(fallback);
      }
    }, 0);
  };
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    loadCtx()
      .then(setCtx)
      .catch(() => {});
    // public/sw.js: push notifications and, with no connection, today's tickets saved by Lịch chơi
    if ('serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      loadCtx()
        .then(setCtx)
        .catch(() => {});
      if (!s) setProfileName(undefined);
      if (event === 'PASSWORD_RECOVERY') {
        setRecovering(true);
        dlg.current?.showModal();
      }
    });
    const onName = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail;
      setProfileName(detail?.trim() || null);
    };
    const onCtx = (e: Event) => {
      const c = (e as CustomEvent<Ctx>).detail;
      if (c) setCtx(c);
    };
    const open = (e: Event) => {
      const custom = (e as CustomEvent)?.detail?.trigger;
      const active =
        custom instanceof HTMLElement
          ? custom
          : (document.activeElement as HTMLElement | null);
      triggerRef.current = active && active !== document.body ? active : null;
      dlg.current?.showModal();
    };
    const openRecovery = (e?: Event) => {
      const custom = (e as CustomEvent)?.detail?.trigger;
      const active =
        custom instanceof HTMLElement
          ? custom
          : (document.activeElement as HTMLElement | null);
      triggerRef.current = active && active !== document.body ? active : null;
      setRecovering(true);
      dlg.current?.showModal();
    };
    window.addEventListener('vf-name', onName);
    window.addEventListener('vf-ctx', onCtx);
    window.addEventListener('vf-auth', open);
    window.addEventListener('vf-recovery', openRecovery);
    // Android/desktop Chrome offers installing once; keep the offer for "Cài ứng dụng" in Thiết lập (app/thiet-lap/push.tsx)
    const keep = (e: Event) => {
      e.preventDefault();
      window.__vfInstall = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new Event('vf-installable'));
    };
    window.addEventListener('beforeinstallprompt', keep);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener('vf-name', onName);
      window.removeEventListener('vf-ctx', onCtx);
      window.removeEventListener('vf-auth', open);
      window.removeEventListener('vf-recovery', openRecovery);
      window.removeEventListener('beforeinstallprompt', keep);
    };
  }, []);
  useEffect(() => {
    if (!registered || !session?.user.id) return;
    let live = true;
    supabase
      .from('vietlott_profiles')
      .select('nickname')
      .maybeSingle()
      .then(({ data }) => {
        if (!live || !data) return;
        const nick = (data as { nickname?: string | null }).nickname?.trim();
        if (nick) setProfileName(nick);
      });
    return () => {
      live = false;
    };
  }, [registered, session?.user.id]);
  // Signed in and registered: the modal has done its job. Back from "Đăng nhập bằng Google" (vf-google): register without
  // asking, the player chose this app. Signed in elsewhere but not registered here: ask in the modal.
  useEffect(() => {
    if (recovering) return;
    const fromGoogle = !!session && !!sessionStorage.getItem('vf-google');
    if (session) sessionStorage.removeItem('vf-google'); // once signed in, used or not (an account already registered keeps it otherwise)
    if (registered) dlg.current?.close();
    else if (fromGoogle && session) {
      const gName =
        (typeof session.user.user_metadata?.full_name === 'string' &&
          session.user.user_metadata.full_name.trim()) ||
        (typeof session.user.user_metadata?.name === 'string' &&
          session.user.user_metadata.name.trim()) ||
        '';
      const cleanGName = gName ? gName.slice(0, 50) : null;
      supabase.auth
        .updateUser({
          data: { app: APP, ...(cleanGName ? { name: cleanGName } : {}) },
        })
        .then(async () => {
          if (cleanGName) {
            await supabase.from('vietlott_profiles').upsert(
              {
                owner: session.user.id,
                nickname: cleanGName,
                share_wins: false,
              },
              { onConflict: 'owner', ignoreDuplicates: true },
            );
          }
          await supabase.auth.refreshSession();
        });
    } else if (session) dlg.current?.showModal();
  }, [session, registered, recovering]);

  const metaName =
    typeof session?.user.user_metadata?.name === 'string'
      ? session.user.user_metadata.name.trim()
      : typeof session?.user.user_metadata?.full_name === 'string'
        ? session.user.user_metadata.full_name.trim()
        : '';
  const displayLabel =
    (profileName !== undefined ? profileName : null) ||
    metaName ||
    session?.user.email ||
    '';

  return (
    <div className="container">
      <a href="#main-content" className="skip-link">
        Chuyển đến nội dung chính
      </a>
      <header className="topbar">
        <Link className="wordmark" href="/">
          <Logo size={26} />
          <span className="wordmark__t">Vietlott Fortune</span>
        </Link>
        <div className="topbar__user">
          {session && (
            <>
              <Link
                className="topbar__email"
                href="/thiet-lap#account-h"
                title={`Tài khoản: ${displayLabel}`}
              >
                {displayLabel}
              </Link>
              <Link
                className="iconbtn sm topbar__acct"
                href="/thiet-lap#account-h"
                aria-label="Tài khoản"
                title={`Tài khoản: ${displayLabel}`}
              >
                <Icon name="user" />
              </Link>
            </>
          )}
          {session ? (
            <button
              className="linkish"
              type="button"
              onClick={() => supabase.auth.signOut({ scope: 'local' })}
            >
              Đăng xuất
            </button>
          ) : (
            session === null && (
              <button className="btn ghost sm" type="button" onClick={openAuth}>
                Đăng nhập
              </button>
            )
          )}
          <TextSize />
          <ThemeToggle />
        </div>
      </header>
      <nav className="tabs" aria-label="Khu vực">
        {TABS.map(([href, label, icon]) => {
          const hasBadge =
            href === '/so-ve' ? soVeBadge : href === '/' ? todayBadge : false;
          return (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? 'page' : undefined}
              onClick={(e) => handleTabClick(e, href)}
            >
              <span className="tabs__icon">
                <Icon name={icon} />
                {hasBadge && (
                  <span
                    role="status"
                    className="tab-badge"
                    aria-label={
                      href === '/so-ve'
                        ? 'Có giải thưởng chờ lĩnh'
                        : 'Còn vé chưa mua trong kế hoạch hôm nay'
                    }
                  />
                )}
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
      <main id="main-content" tabIndex={-1} className="panel">
        {children}
      </main>
      {(registered || path !== '/') && (
        <footer className="meta fine links app-foot">
          <Link href="/phuong-phap">Phương pháp chọn vé</Link>
          <Link href="/ung-ho">Ủng hộ tác giả</Link>
          <Link href="/chinh-sach-rieng-tu">Chính sách quyền riêng tư</Link>
        </footer>
      )}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click only dismisses on the backdrop; the keyboard has Esc (onCancel) */}
      <dialog
        ref={dlg}
        className="modal"
        aria-label={
          recovering
            ? 'Đặt lại mật khẩu'
            : account === 'unregistered'
              ? 'Dùng tài khoản này'
              : 'Đăng nhập'
        }
        onClose={() => {
          setRecovering(false);
          restoreFocus();
        }}
        onCancel={() => {
          setRecovering(false);
          restoreFocus();
        }}
        onPointerDown={(e) => {
          downOnBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          // a tap on the backdrop lands on the dialog itself, outside its box; taps inside the card never do
          const r = e.currentTarget.getBoundingClientRect();
          if (
            downOnBackdrop.current &&
            !recovering &&
            e.target === e.currentTarget &&
            (e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom)
          )
            e.currentTarget.close();
        }}
      >
        <div className="sheet-drag-handle" aria-hidden="true" />
        <button
          className="iconbtn modal__x"
          type="button"
          aria-label="Đóng"
          onClick={() => {
            setRecovering(false);
            dlg.current?.close();
          }}
        >
          <Icon name="close" />
        </button>
        {recovering ? (
          <UpdatePassword
            onDone={() => {
              setRecovering(false);
              dlg.current?.close();
            }}
          />
        ) : account === 'unregistered' && session ? (
          <Register email={session.user.email ?? ''} defaultName={metaName} />
        ) : (
          <Login />
        )}
      </dialog>
    </div>
  );
}

/** A guest's empty state on pages that need an account: says what is there and opens the modal. */
export function NeedsLogin({ text }: { text: string }) {
  return (
    <div className="section empty">
      <p className="meta">{text}</p>
      <div className="done">
        <button className="btn" type="button" onClick={openAuth}>
          Đăng nhập hoặc tạo tài khoản
        </button>
      </div>
    </div>
  );
}

/** Supabase's English auth messages, in the user's words. Anything unlisted is shown as received. */
export const AUTH_VI: Record<string, string> = {
  'Invalid login credentials': 'Email hoặc mật khẩu không đúng.',
  'Email not confirmed':
    'Email chưa được xác nhận: mở email xác nhận rồi đăng nhập lại.',
  'User already registered': 'Email này đã có tài khoản: hãy đăng nhập.',
  'Password should be at least 6 characters': 'Mật khẩu cần ít nhất 6 ký tự.',
  'For security purposes, you can only request this once every 60 seconds':
    'Vì lý do bảo mật, bạn chỉ có thể yêu cầu lại sau 60 giây.',
  'Email rate limit exceeded':
    'Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.',
  'Over email send rate limit':
    'Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.',
  'Unable to validate email address: invalid format':
    'Địa chỉ email không hợp lệ.',
  'New password should be different from the old password':
    'Mật khẩu mới phải khác mật khẩu cũ.',
  'Auth session missing!':
    'Phiên làm việc đã hết hạn. Vui lòng yêu cầu lại liên kết khôi phục.',
  'User not found': 'Không tìm thấy tài khoản với email này.',
};

/** Google sign-in: back on this page afterwards, a new account is registered (Shell) and one with the same email is the same
 *  account (Supabase links identities by confirmed email). Rejects only when the request cannot start. */
export async function signInWithGoogle() {
  sessionStorage.setItem('vf-google', '1');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: location.origin + location.pathname,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) {
    sessionStorage.removeItem('vf-google');
    throw error;
  }
}

function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(kind: 'in' | 'up') {
    if (kind === 'up' && password !== confirmPwd) {
      setMsg('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    const cleanName = name.trim().slice(0, 50) || null;
    setBusy(true);
    setMsg('');
    const { data, error } =
      kind === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { app: APP, ...(cleanName ? { name: cleanName } : {}) },
            },
          });
    if (!error && kind === 'up' && data.session && cleanName) {
      await supabase
        .from('vietlott_profiles')
        .upsert({ nickname: cleanName, share_wins: false });
      window.dispatchEvent(new CustomEvent('vf-name', { detail: cleanName }));
    }
    setBusy(false);
    if (error) setMsg(error.message);
    else if (kind === 'up' && data.user?.identities?.length === 0)
      setMsg(
        'Email này đã có tài khoản ở một ứng dụng khác của chúng tôi. Hãy chuyển sang “Đăng nhập” bằng mật khẩu của tài khoản đó, rồi bấm “Dùng tài khoản này”.',
      );
    else if (kind === 'up' && !data.session)
      setMsg(
        'Đã tạo tài khoản. Mở email và bấm liên kết xác nhận (trang mở ra sau đó có thể trông lạ, cứ bỏ qua), rồi quay lại đây đăng nhập.',
      );
  }
  async function reset() {
    if (!email.trim()) {
      setMsg('Vui lòng nhập email để đặt lại mật khẩu.');
      return;
    }
    setBusy(true);
    setMsg('');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo:
        typeof location !== 'undefined'
          ? `${location.origin}${location.pathname}`
          : undefined,
    });
    setBusy(false);
    if (error) setMsg(error.message);
    else
      setMsg(
        'Đã gửi email khôi phục mật khẩu. Vui lòng kiểm tra hộp thư của bạn.',
      );
  }
  const bad = !!msg && !msg.startsWith('Đã tạo') && !msg.startsWith('Đã gửi');
  return (
    <form
      className="auth"
      onSubmit={(e) => {
        e.preventDefault();
        run(mode);
      }}
    >
      <div className="balls" aria-hidden="true">
        <span className="ball" data-game="power655">
          6
        </span>
        <span className="ball" data-game="mega645">
          4
        </span>
        <span className="ball" data-game="lotto535">
          5
        </span>
        <span className="ball" data-game="max3d">
          3
        </span>
        <span className="ball" data-game="bingo18">
          18
        </span>
      </div>
      <h1>{mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
      <p className="meta">
        {mode === 'in'
          ? 'Đăng nhập để lưu vé và kế hoạch của bạn.'
          : 'Tạo tài khoản miễn phí để lưu kế hoạch chơi và tự dò kết quả.'}
      </p>
      <div
        className="seg auth__tabs"
        role="tablist"
        aria-label="Chế độ tài khoản"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'in'}
          onClick={() => {
            setMode('in');
            setMsg('');
          }}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'up'}
          onClick={() => {
            setMode('up');
            setMsg('');
          }}
        >
          Tạo tài khoản
        </button>
      </div>
      <button
        className="btn ghost google"
        type="button"
        disabled={busy}
        onClick={() => signInWithGoogle().catch((e) => setMsg(e.message))}
      >
        <GoogleG />
        Đăng nhập bằng Google
      </button>
      <p className="auth__or meta">
        <span>hoặc dùng email</span>
      </p>
      {mode === 'up' && (
        <label className="field">
          <span>Tên (không bắt buộc)</span>
          <input
            className="input"
            type="text"
            autoComplete="name"
            maxLength={50}
            placeholder="VD: Minh Anh"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <label className="field">
        <span>Email</span>
        <input
          className="input"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <div className="field">
        <div className="field__row">
          <label htmlFor="auth-pwd">
            {mode === 'in' ? 'Mật khẩu' : 'Mật khẩu (tối thiểu 6 ký tự)'}
          </label>
          {mode === 'in' && (
            <button
              className="linkish"
              type="button"
              disabled={busy}
              onClick={reset}
            >
              Quên mật khẩu?
            </button>
          )}
        </div>
        <div className="pwd-box">
          <input
            id="auth-pwd"
            className="input"
            type={showPwd ? 'text' : 'password'}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            className="iconbtn sm pwd-toggle"
            type="button"
            aria-label={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={showPwd}
            onClick={() => setShowPwd((v) => !v)}
          >
            <Icon name={showPwd ? 'eyeOff' : 'eye'} />
          </button>
        </div>
      </div>
      {mode === 'up' && (
        <div className="field">
          <label htmlFor="auth-pwd-confirm">Nhập lại mật khẩu</label>
          <input
            id="auth-pwd-confirm"
            className="input"
            type={showPwd ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={6}
            value={confirmPwd}
            onChange={(e) => setConfirmPwd(e.target.value)}
          />
        </div>
      )}
      {msg && (
        <p className={bad ? 'notice is-error' : 'notice is-ok'} role="status">
          <Icon name={bad ? 'alert' : 'check'} />
          <span>{AUTH_VI[msg] ?? msg}</span>
        </p>
      )}
      <div className="done">
        <button className="btn" type="submit" disabled={busy}>
          {mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </button>
      </div>
      <p className="meta">
        <a href="/chinh-sach-rieng-tu" target="_blank" rel="noopener">
          Chính sách quyền riêng tư
        </a>
      </p>
    </form>
  );
}

function UpdatePassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setMsg(error.message);
    else {
      setMsg('Đã cập nhật mật khẩu mới.');
      setTimeout(() => onDone(), 1200);
    }
  }
  const bad = !!msg && !msg.startsWith('Đã');
  return (
    <form className="auth" onSubmit={update}>
      <div className="balls" aria-hidden="true">
        <span className="ball" data-game="power655">
          6
        </span>
        <span className="ball" data-game="mega645">
          4
        </span>
        <span className="ball" data-game="lotto535">
          5
        </span>
        <span className="ball" data-game="max3d">
          3
        </span>
        <span className="ball" data-game="bingo18">
          18
        </span>
      </div>
      <h1>Đặt lại mật khẩu</h1>
      <p className="meta">
        Nhập mật khẩu mới (ít nhất 6 ký tự) cho tài khoản của bạn.
      </p>
      <div className="field">
        <label htmlFor="recovery-pwd">Mật khẩu mới</label>
        <div className="pwd-box">
          <input
            id="recovery-pwd"
            className="input"
            type={showPwd ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            className="iconbtn sm pwd-toggle"
            type="button"
            aria-label={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={showPwd}
            onClick={() => setShowPwd((v) => !v)}
          >
            <Icon name={showPwd ? 'eyeOff' : 'eye'} />
          </button>
        </div>
      </div>
      {msg && (
        <p className={bad ? 'notice is-error' : 'notice is-ok'} role="status">
          <Icon name={bad ? 'alert' : 'check'} />
          <span>{AUTH_VI[msg] ?? msg}</span>
        </p>
      )}
      <div className="done">
        <button className="btn" type="submit" disabled={busy}>
          Lưu mật khẩu
        </button>
      </div>
    </form>
  );
}

function Register({
  email,
  defaultName = '',
}: {
  email: string;
  defaultName?: string;
}) {
  const [name, setName] = useState(defaultName);
  const [msg, setMsg] = useState('');
  async function register() {
    const cleanName = name.trim().slice(0, 50) || null;
    const { error } = await supabase.auth.updateUser({
      data: { app: APP, ...(cleanName ? { name: cleanName } : {}) },
    });
    if (error) setMsg(error.message);
    else {
      if (cleanName) {
        await supabase
          .from('vietlott_profiles')
          .upsert({ nickname: cleanName, share_wins: false });
        window.dispatchEvent(new CustomEvent('vf-name', { detail: cleanName }));
      }
      await supabase.auth.refreshSession();
    }
  }
  return (
    <div className="auth">
      <h1>Dùng tài khoản này?</h1>
      <p className="meta">
        Tài khoản {email} đang dùng cho một ứng dụng khác của chúng tôi. Bấm bên
        dưới để dùng luôn tài khoản này cho Vietlott Fortune.
      </p>
      <label className="field">
        <span>Tên (không bắt buộc)</span>
        <input
          className="input"
          type="text"
          autoComplete="name"
          maxLength={50}
          placeholder="VD: Minh Anh"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="done">
        <button className="btn" type="button" onClick={register}>
          Dùng tài khoản này
        </button>
        <button
          className="btn ghost"
          type="button"
          onClick={() => supabase.auth.signOut({ scope: 'local' })}
        >
          Đăng xuất
        </button>
      </div>
      {msg && (
        <p className="notice is-error" role="status">
          <Icon name="alert" />
          <span>{msg}</span>
        </p>
      )}
    </div>
  );
}
