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
  hasOpenTodayTicket,
  loadCtx,
  signOutSafely,
  supabase,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import { addDays, vnDate } from '@/lib/schedule';
import { APP_BUILD_SHA, APP_NAME, APP_VERSION } from '@/lib/version';

import { Logo } from './brand-icon';
import { isPostDrawWatchWindow, openAuth, useNow } from './hooks';
import { GoogleG, Icon } from './icons';
import PullToRefresh from './pull-to-refresh';
import ThemeToggle, { TextSize } from './theme';
import { UpdatePrompt } from './update-prompt';

const TABS = [
  ['/', 'Hôm nay', 'today'],
  ['/so-ve', 'Sổ vé', 'book'],
  ['/ket-qua', 'Kết quả', 'results'],
  ['/thiet-lap', 'Kế hoạch', 'sliders'],
] as const;

const KEPT_PAUSE_MSG =
  'Bạn đang tạm nghỉ dài hơn, lịch nghỉ hiện tại được giữ nguyên.';
// Sign-out privacy: wipe this user's cached tickets right away, even if the
// device goes offline before /so-ve gets a chance to clean up.
function clearCachedTickets() {
  try {
    localStorage.removeItem('vf_sove_cache_v1');
    localStorage.removeItem('vf_mine_cache_v1');
    localStorage.removeItem('vf_recent_checks_v1');
    localStorage.removeItem('vf_fee_pref_v1');
    localStorage.removeItem('vf_plan_draft_v1');
    sessionStorage.removeItem('vf_pending_check_save');
    sessionStorage.removeItem('vf_last_game');
    sessionStorage.removeItem('vf_check_draft_v1');
  } catch {}
  if (typeof window === 'undefined' || !('caches' in window)) return;
  caches
    .keys()
    .then((names) =>
      Promise.all(
        names.map((n) =>
          caches
            .open(n)
            .then((c) =>
              Promise.all([
                c.delete('/__vf-sove'),
                c.delete('/__vf-today'),
                n === 'vf-shell-v1' ? c.delete('/so-ve') : false,
              ]),
            ),
        ),
      ),
    )
    .catch(() => {});
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const now = useNow();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profileName, setProfileName] = useState<string | null | undefined>(
    undefined,
  );
  const [recovering, setRecovering] = useState(false);
  const [authReason, setAuthReason] = useState('');
  const [snoozeMsg, setSnoozeMsg] = useState('');
  const [snoozeBad, setSnoozeBad] = useState(false);
  const [pendingPauseDays, setPendingPauseDays] = useState<1 | 7 | null>(null);
  const [pauseBusy, setPauseBusy] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const path = usePathname();
  const dlg = useRef<HTMLDialogElement>(null);
  const acctMenuRef = useRef<HTMLDetailsElement>(null);
  const acctSummaryRef = useRef<HTMLElement>(null);
  const acctPopRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const footRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const isRestoringRef = useRef(false);
  const downOnBackdrop = useRef(false);
  const account = accountState(session),
    registered = account === 'registered';

  const soVeBadge = !!ctx && claims(ctx, now).length > 0;
  const todayBadge = registered && !!ctx && hasOpenTodayTicket(ctx, now);
  const liveWatch = !!ctx && isPostDrawWatchWindow(ctx, now);

  useEffect(() => {
    void path;
    acctMenuRef.current?.removeAttribute('open');
    setAcctOpen(false);
  }, [path]);

  useEffect(() => {
    const isMobile =
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 48rem)').matches;
    const targets = [
      typeof document !== 'undefined'
        ? document.getElementById('main-content')
        : null,
      tabsRef.current,
      footRef.current,
    ];
    if (acctOpen && isMobile) {
      for (const node of targets) node?.setAttribute('inert', '');
    } else {
      for (const node of targets) node?.removeAttribute('inert');
    }
    return () => {
      for (const node of targets) node?.removeAttribute('inert');
    };
  }, [acctOpen]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const el = acctMenuRef.current;
      if (!el?.hasAttribute('open')) return;
      if (e.target instanceof Node) {
        const insidePop = acctPopRef.current?.contains(e.target);
        const insideSummary = acctSummaryRef.current?.contains(e.target);
        if (!insidePop && !insideSummary) {
          el.removeAttribute('open');
          setAcctOpen(false);
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && acctMenuRef.current?.hasAttribute('open')) {
        acctMenuRef.current.removeAttribute('open');
        setAcctOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const snoozedParam = params.get('snoozed');
    if (
      snoozedParam === '1d' ||
      snoozedParam === '7d' ||
      snoozedParam === 'kept'
    ) {
      params.delete('snoozed');
      const qs = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`,
      );
      setSnoozeMsg(
        snoozedParam === 'kept'
          ? KEPT_PAUSE_MSG
          : snoozedParam === '7d'
            ? 'Đã tạm ngưng nhắc mua vé 1 tuần. Khi bạn ghi vé mới, lịch nhắc sẽ tự bật lại.'
            : 'Đã bỏ qua lời nhắc hôm nay.',
      );
      window.dispatchEvent(new Event('vf-pull-refresh'));
      return;
    }
    const qp = params.get('quick_pause');
    if (qp !== '1d' && qp !== '7d') return;
    const days: 1 | 7 = qp === '7d' ? 7 : 1;
    params.delete('quick_pause');
    const qs = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`,
    );
    setPendingPauseDays(days);
  }, []);

  async function confirmQuickPause(days: 1 | 7) {
    if (!session?.user?.id || pauseBusy) return;
    setPauseBusy(true);
    const pauseUntil = addDays(vnDate(Date.now()), days);
    try {
      const { data, error } = await supabase
        .from('vietlott_settings')
        .update({ pause_until: pauseUntil })
        .eq('owner', session.user.id)
        // never cut short a longer break the user already set (an old "skip today" email link must not end a 30-day pause)
        .or(`pause_until.is.null,pause_until.lte.${pauseUntil}`)
        .select('owner');
      if (error) throw error;
      let kept = false;
      if (!data?.length) {
        const { data: row, error: readErr } = await supabase
          .from('vietlott_settings')
          .select('pause_until')
          .eq('owner', session.user.id)
          .maybeSingle();
        if (readErr) throw readErr;
        if (!row) {
          setPendingPauseDays(null);
          setSnoozeBad(true);
          setSnoozeMsg(
            'Chưa tạm nghỉ được: hãy lưu kế hoạch ở Thiết lập trước.',
          );
          return;
        }
        kept = true;
      }
      setPendingPauseDays(null);
      setSnoozeBad(false);
      setSnoozeMsg(
        kept
          ? KEPT_PAUSE_MSG
          : days === 7
            ? 'Đã tạm ngưng nhắc mua vé 1 tuần. Khi bạn ghi vé mới, lịch nhắc sẽ tự bật lại.'
            : 'Đã bỏ qua lời nhắc hôm nay.',
      );
      loadCtx()
        .then(setCtx)
        .catch(() => {});
      window.dispatchEvent(new Event('vf-pull-refresh'));
    } catch {
      setSnoozeBad(true);
      setSnoozeMsg(
        'Chưa tạm nghỉ được do lỗi kết nối. Hãy thử lại, hoặc chọn ngày nghỉ ở Thiết lập.',
      );
    } finally {
      setPauseBusy(false);
    }
  }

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
      if (!s) setProfileName(undefined);
      if (event === 'SIGNED_OUT') clearCachedTickets();
      if (event === 'PASSWORD_RECOVERY') {
        setRecovering(true);
        if (dlg.current && !dlg.current.open) dlg.current.showModal();
      }
      if (
        event === 'SIGNED_IN' ||
        event === 'SIGNED_OUT' ||
        event === 'USER_UPDATED'
      ) {
        setTimeout(() => {
          loadCtx()
            .then(setCtx)
            .catch(() => {});
        }, 0);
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
      const detail = (
        e as CustomEvent<
          { trigger?: HTMLElement | null; reason?: string } | undefined
        >
      )?.detail;
      const custom = detail?.trigger;
      const active =
        custom instanceof HTMLElement
          ? custom
          : (document.activeElement as HTMLElement | null);
      triggerRef.current = active && active !== document.body ? active : null;
      setAuthReason(detail?.reason ?? '');
      if (dlg.current && !dlg.current.open) dlg.current.showModal();
    };
    const openRecovery = (e?: Event) => {
      const custom = (e as CustomEvent)?.detail?.trigger;
      const active =
        custom instanceof HTMLElement
          ? custom
          : (document.activeElement as HTMLElement | null);
      triggerRef.current = active && active !== document.body ? active : null;
      setRecovering(true);
      if (dlg.current && !dlg.current.open) dlg.current.showModal();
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
        })
        .catch(() => {});
    } else if (session) {
      if (dlg.current && !dlg.current.open) dlg.current.showModal();
    }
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
      <PullToRefresh />
      <a href="#main-content" className="skip-link">
        Chuyển đến nội dung chính
      </a>
      <header className="topbar">
        <Link className="wordmark" href="/">
          <Logo size={26} />
          <span className="wordmark__t">
            Vietlott<span className="wordmark__ext"> Fortune</span>
          </span>
          {liveWatch && (
            <span
              className="live-dot"
              title="Đang trong khung giờ mở thưởng trực tiếp"
              aria-hidden="true"
            />
          )}
        </Link>
        <div className="topbar__user">
          {session ? (
            <details
              className="acct-menu"
              ref={acctMenuRef}
              onToggle={(e) => setAcctOpen(e.currentTarget.open)}
            >
              <summary
                ref={acctSummaryRef}
                className="iconbtn sm acct-menu__btn"
                aria-label={
                  displayLabel ? `Tài khoản ${displayLabel}` : 'Tài khoản'
                }
                title={displayLabel}
              >
                <Icon name="user" />
                <span className="acct-menu__name">{displayLabel}</span>
              </summary>
              {acctOpen && (
                <div className="acct-menu__backdrop" aria-hidden="true" />
              )}
              <div className="acct-menu__pop" ref={acctPopRef}>
                <div className="acct-menu__label meta" title={displayLabel}>
                  {displayLabel}
                </div>
                <Link
                  className="acct-menu__item topbar__acct"
                  href="/thiet-lap#account-h"
                  onClick={() => {
                    acctMenuRef.current?.removeAttribute('open');
                    setAcctOpen(false);
                  }}
                >
                  <Icon name="user" size={16} />
                  <span>Tài khoản</span>
                </Link>
                <Link
                  className="acct-menu__item"
                  href="/thiet-lap#favs-h"
                  onClick={() => {
                    acctMenuRef.current?.removeAttribute('open');
                    setAcctOpen(false);
                  }}
                >
                  <Icon name="star" size={16} />
                  <span>Bộ số yêu thích</span>
                </Link>
                <button
                  className="acct-menu__item acct-menu__signout"
                  type="button"
                  onClick={() => {
                    acctMenuRef.current?.removeAttribute('open');
                    setAcctOpen(false);
                    void signOutSafely();
                  }}
                >
                  <Icon name="close" size={16} />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </details>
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
      <UpdatePrompt />
      {pendingPauseDays && registered && (
        <p className="notice" role="status">
          <Icon name="clock" />
          <span>
            {pendingPauseDays === 7
              ? 'Xác nhận tạm ngưng nhắc mua vé 1 tuần?'
              : 'Xác nhận bỏ qua lời nhắc mua vé hôm nay?'}{' '}
            <button
              className="btn sm"
              type="button"
              disabled={pauseBusy}
              onClick={() => void confirmQuickPause(pendingPauseDays)}
            >
              Xác nhận
            </button>{' '}
            <button
              className="linkish"
              type="button"
              disabled={pauseBusy}
              onClick={() => setPendingPauseDays(null)}
            >
              Hủy
            </button>
          </span>
        </p>
      )}
      {snoozeMsg && (
        <p
          className={`notice ${snoozeBad ? 'is-error' : 'is-ok'}`}
          role="status"
        >
          <Icon name={snoozeBad ? 'alert' : 'check'} />
          <span>
            {snoozeMsg}{' '}
            <button
              className="linkish"
              type="button"
              onClick={() => setSnoozeMsg('')}
            >
              Đóng
            </button>
          </span>
        </p>
      )}
      <main id="main-content" tabIndex={-1} className="panel">
        {children}
      </main>
      <nav className="tabs" ref={tabsRef} aria-label="Khu vực">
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
      {(registered || path !== '/') && (
        <footer ref={footRef} className="meta fine links app-foot">
          <Link href="/phuong-phap">Phương pháp</Link>
          <Link href="/ung-ho">Ủng hộ</Link>
          <Link href="/chinh-sach-rieng-tu">Quyền riêng tư</Link>
          <a
            href="/version"
            className="app-version app-version-badge"
            title={`Phiên bản ${APP_NAME} v${APP_VERSION} · Mã triển khai: ${APP_BUILD_SHA ?? 'local'}`}
          >
            v{APP_VERSION}
            {APP_BUILD_SHA ? ` · ${APP_BUILD_SHA}` : ''}
          </a>
        </footer>
      )}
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
          setAuthReason('');
          restoreFocus();
        }}
        onCancel={() => {
          setRecovering(false);
          setAuthReason('');
          restoreFocus();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') return;
          const dialogEl = dlg.current;
          if (!dialogEl) return;
          const focusables = [
            ...dialogEl.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ].filter(
            (el) =>
              el.tabIndex >= 0 &&
              el.getAttribute('aria-hidden') !== 'true' &&
              (el.offsetParent !== null || el === document.activeElement),
          );
          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (!active || active === first || !dialogEl.contains(active)) {
              e.preventDefault();
              focusElement(last);
            }
          } else if (!active || active === last || !dialogEl.contains(active)) {
            e.preventDefault();
            focusElement(first);
          }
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
            setAuthReason('');
            dlg.current?.close();
          }}
        >
          <Icon name="close" />
        </button>
        {recovering ? (
          <UpdatePassword
            onDone={() => {
              setRecovering(false);
              setAuthReason('');
              dlg.current?.close();
            }}
          />
        ) : account === 'unregistered' && session ? (
          <Register email={session.user.email ?? ''} defaultName={metaName} />
        ) : (
          <Login reason={authReason} />
        )}
      </dialog>
    </div>
  );
}

/** A guest's empty state on pages that need an account: says what is there and opens the modal. */
export function NeedsLogin({
  text,
  secondaryHref,
  secondaryLabel,
}: {
  text: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <div className="section empty">
      <p className="meta">{text}</p>
      <div className="done">
        <button className="btn" type="button" onClick={openAuth}>
          Đăng nhập
        </button>
        {secondaryHref && secondaryLabel && (
          <Link className="btn ghost" href={secondaryHref}>
            {secondaryLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

/** Supabase's English auth messages, in the user's words. */
export const AUTH_VI: Record<string, string> = {
  'Invalid login credentials': 'Email hoặc mật khẩu chưa đúng.',
  'Email not confirmed': 'Hãy bấm liên kết trong email xác nhận trước.',
  'User already registered': 'Email này đã có tài khoản. Hãy đăng nhập.',
  'Password should be at least 6 characters': 'Mật khẩu cần ít nhất 6 ký tự.',
  'For security purposes, you can only request this once every 60 seconds':
    'Hãy đợi 60 giây rồi thử lại.',
  'Email rate limit exceeded': 'Gửi email quá nhiều lần. Hãy thử lại sau.',
  'Over email send rate limit': 'Gửi email quá nhiều lần. Hãy thử lại sau.',
  'Unable to validate email address: invalid format': 'Email chưa đúng.',
  'New password should be different from the old password':
    'Mật khẩu mới phải khác mật khẩu cũ.',
  'Auth session missing!':
    'Liên kết đã hết hạn. Hãy bấm Quên mật khẩu để nhận liên kết mới.',
  'User not found': 'Chưa có tài khoản với email này.',
  'Failed to fetch': 'Không có mạng. Hãy thử lại.',
};
/** What the dialog shows for an auth error: the listed wording, else one plain line (never the raw English). */
const authMsg = (m: string) => AUTH_VI[m] ?? 'Chưa làm được. Hãy thử lại sau.';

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

function Login({ reason = '' }: { reason?: string }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [msg, setMsg] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [pwdErr, setPwdErr] = useState('');
  const [confirmErr, setConfirmErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(kind: 'in' | 'up') {
    const trimmedEmail = email.trim();
    let nextEmailErr = '';
    let nextPwdErr = '';
    let nextConfirmErr = '';
    if (!trimmedEmail) {
      nextEmailErr = 'Hãy nhập địa chỉ email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextEmailErr = 'Email chưa đúng định dạng (vd: ten@gmail.com).';
    }
    if (!password) {
      nextPwdErr = 'Hãy nhập mật khẩu.';
    } else if (password.length < 6) {
      nextPwdErr = 'Mật khẩu cần ít nhất 6 ký tự.';
    }
    if (kind === 'up') {
      if (!confirmPwd) {
        nextConfirmErr = 'Hãy nhập lại mật khẩu để xác nhận.';
      } else if (password !== confirmPwd) {
        nextConfirmErr = 'Mật khẩu nhập lại chưa khớp.';
      }
    }
    setEmailErr(nextEmailErr);
    setPwdErr(nextPwdErr);
    setConfirmErr(nextConfirmErr);
    if (nextEmailErr || nextPwdErr || nextConfirmErr) {
      setMsg('');
      const firstId = nextEmailErr
        ? 'auth-email'
        : nextPwdErr
          ? 'auth-pwd'
          : 'auth-pwd-confirm';
      focusElement(document.getElementById(firstId));
      return;
    }
    const cleanName = name.trim().slice(0, 50) || null;
    setBusy(true);
    setMsg('');
    const { data, error } =
      kind === 'in'
        ? await supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          })
        : await supabase.auth.signUp({
            email: trimmedEmail,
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
    if (error) setMsg(authMsg(error.message));
    else if (kind === 'up' && data.user?.identities?.length === 0)
      setMsg(
        'Nếu email chưa có tài khoản, chúng tôi đã gửi liên kết xác nhận. Nếu đã đăng ký, hãy chuyển sang Đăng nhập.',
      );
    else if (kind === 'up' && !data.session)
      setMsg(
        'Đã tạo tài khoản. Mở email, bấm liên kết xác nhận rồi quay lại đăng nhập.',
      );
  }
  async function reset() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      const m = 'Hãy nhập email trước, rồi bấm Quên mật khẩu.';
      setEmailErr(m);
      setMsg('');
      focusElement(document.getElementById('auth-email'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailErr('Email chưa đúng định dạng (vd: ten@gmail.com).');
      setMsg('');
      focusElement(document.getElementById('auth-email'));
      return;
    }
    setEmailErr('');
    setBusy(true);
    setMsg('');
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo:
        typeof location !== 'undefined'
          ? `${location.origin}${location.pathname}`
          : undefined,
    });
    setBusy(false);
    if (error) setMsg(authMsg(error.message));
    else setMsg('Đã gửi email đặt lại mật khẩu. Hãy mở hộp thư của bạn.');
  }
  const bad = !!msg && !msg.startsWith('Đã tạo') && !msg.startsWith('Đã gửi');
  return (
    <form
      className="auth"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        run(mode);
      }}
    >
      <h1>{mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
      {reason && <p className="meta auth__reason">{reason}</p>}
      <div
        className="seg auth__tabs"
        role="tablist"
        aria-label="Đăng nhập hay tạo tài khoản"
        onKeyDown={(e) => {
          let next: 'in' | 'up' | null = null;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            next = mode === 'in' ? 'up' : 'in';
          else if (e.key === 'Home') next = 'in';
          else if (e.key === 'End') next = 'up';
          if (!next) return;
          e.preventDefault();
          setMode(next);
          setMsg('');
          setEmailErr('');
          setPwdErr('');
          setConfirmErr('');
          document.getElementById(`auth-tab-${next}`)?.focus();
        }}
      >
        <button
          type="button"
          role="tab"
          id="auth-tab-in"
          aria-controls="auth-panel"
          aria-selected={mode === 'in'}
          tabIndex={mode === 'in' ? 0 : -1}
          onClick={() => {
            setMode('in');
            setMsg('');
            setEmailErr('');
            setPwdErr('');
            setConfirmErr('');
          }}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          role="tab"
          id="auth-tab-up"
          aria-controls="auth-panel"
          aria-selected={mode === 'up'}
          tabIndex={mode === 'up' ? 0 : -1}
          onClick={() => {
            setMode('up');
            setMsg('');
            setEmailErr('');
            setPwdErr('');
            setConfirmErr('');
          }}
        >
          Tạo tài khoản
        </button>
      </div>
      <div
        id="auth-panel"
        role="tabpanel"
        aria-labelledby={mode === 'in' ? 'auth-tab-in' : 'auth-tab-up'}
        style={{ display: 'grid', gap: 'var(--space-sm)' }}
      >
        <button
          className="btn ghost google"
          type="button"
          disabled={busy}
          onClick={() =>
            signInWithGoogle().catch((e) => setMsg(authMsg(e.message)))
          }
        >
          <GoogleG />
          Đăng nhập bằng Google
        </button>
        <p className="auth__or meta">
          <span>hoặc dùng email</span>
        </p>
        {mode === 'up' && (
          <label className="field">
            <span>Tên</span>
            <input
              className="input"
              type="text"
              autoComplete="name"
              maxLength={50}
              placeholder="Có thể bỏ trống"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <div className="field">
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            className="input"
            type="email"
            autoComplete="email"
            required
            aria-invalid={emailErr ? true : undefined}
            aria-describedby={emailErr ? 'auth-email-err' : undefined}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailErr) setEmailErr('');
            }}
          />
          {emailErr && (
            <p id="auth-email-err" className="field__err" role="alert">
              {emailErr}
            </p>
          )}
        </div>
        <div className="field">
          <div className="field__row">
            <label htmlFor="auth-pwd">Mật khẩu</label>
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
              placeholder={mode === 'up' ? 'Ít nhất 6 ký tự' : undefined}
              required
              minLength={6}
              aria-invalid={pwdErr ? true : undefined}
              aria-describedby={pwdErr ? 'auth-pwd-err' : undefined}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (pwdErr) setPwdErr('');
              }}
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
          {pwdErr && (
            <p id="auth-pwd-err" className="field__err" role="alert">
              {pwdErr}
            </p>
          )}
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
              aria-invalid={confirmErr ? true : undefined}
              aria-describedby={confirmErr ? 'auth-pwd-confirm-err' : undefined}
              value={confirmPwd}
              onChange={(e) => {
                setConfirmPwd(e.target.value);
                if (confirmErr) setConfirmErr('');
              }}
            />
            {confirmErr && (
              <p id="auth-pwd-confirm-err" className="field__err" role="alert">
                {confirmErr}
              </p>
            )}
          </div>
        )}
        {msg && (
          <p
            className={bad ? 'notice is-error' : 'notice is-ok'}
            role={bad ? 'alert' : 'status'}
          >
            <Icon name={bad ? 'alert' : 'check'} />
            <span>{msg}</span>
          </p>
        )}
        <p className="meta">
          <a href="/chinh-sach-rieng-tu" target="_blank" rel="noopener">
            Chính sách quyền riêng tư
          </a>
        </p>
        <div className="done">
          <button className="btn" type="submit" disabled={busy}>
            {mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </div>
      </div>
    </form>
  );
}

function UpdatePassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [msg, setMsg] = useState('');
  const [pwdErr, setPwdErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(e: React.FormEvent) {
    e.preventDefault();
    if (!password) {
      setPwdErr('Hãy nhập mật khẩu mới.');
      focusElement(document.getElementById('recovery-pwd'));
      return;
    }
    if (password.length < 6) {
      setPwdErr('Mật khẩu cần ít nhất 6 ký tự.');
      focusElement(document.getElementById('recovery-pwd'));
      return;
    }
    setPwdErr('');
    setBusy(true);
    setMsg('');
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setMsg(authMsg(error.message));
    else {
      setMsg('Đã lưu mật khẩu mới.');
      setTimeout(() => onDone(), 1200);
    }
  }
  const bad = !!msg && !msg.startsWith('Đã');
  return (
    <form className="auth" noValidate onSubmit={update}>
      <h1>Đặt lại mật khẩu</h1>
      <div className="field">
        <label htmlFor="recovery-pwd">Mật khẩu mới</label>
        <div className="pwd-box">
          <input
            id="recovery-pwd"
            className="input"
            type={showPwd ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Ít nhất 6 ký tự"
            required
            minLength={6}
            aria-invalid={pwdErr ? true : undefined}
            aria-describedby={pwdErr ? 'recovery-pwd-err' : undefined}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (pwdErr) setPwdErr('');
            }}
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
        {pwdErr && (
          <p id="recovery-pwd-err" className="field__err" role="alert">
            {pwdErr}
          </p>
        )}
      </div>
      {msg && (
        <p
          className={bad ? 'notice is-error' : 'notice is-ok'}
          role={bad ? 'alert' : 'status'}
        >
          <Icon name={bad ? 'alert' : 'check'} />
          <span>{msg}</span>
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
    if (error) setMsg(authMsg(error.message));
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
      <h1>Dùng tài khoản này</h1>
      <p className="meta">
        Bạn đã có tài khoản {email}. Bấm nút dưới để dùng cho ứng dụng này.
      </p>
      <label className="field">
        <span>Tên</span>
        <input
          className="input"
          type="text"
          autoComplete="name"
          maxLength={50}
          placeholder="Có thể bỏ trống"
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
          onClick={() => void signOutSafely()}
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
