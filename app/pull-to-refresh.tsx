'use client';

import { useEffect, useRef, useState } from 'react';
import { triggerSyncLatest } from './hooks';
import { Icon } from './icons';

const PULL_START_PX = 16;
const PULL_THRESHOLD_PX = 56;
const PULL_MAX_PX = 92;

type Phase = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done';

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], .modal-sheet, dialog[open]',
    ),
  );
}

/**
 * Mobile / PWA vertical pull-to-refresh at the top of the document.
 * Uses passive touch listeners so native scrolling and horizontal date-swipe gestures are never blocked.
 */
export default function PullToRefresh() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [pullPx, setPullPx] = useState(0);
  const phaseRef = useRef<Phase>('idle');
  const pullRef = useRef(0);
  const startRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const vibratedRef = useRef(false);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;
    let mounted = true;

    const onTouchStart = (e: TouchEvent) => {
      if (
        phaseRef.current === 'refreshing' ||
        e.touches.length !== 1 ||
        window.scrollY > 2 ||
        document.querySelector('dialog[open]') ||
        isInteractiveInput(e.target)
      ) {
        startRef.current.active = false;
        return;
      }
      const t = e.touches[0];
      startRef.current = { x: t.clientX, y: t.clientY, active: true };
      vibratedRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!startRef.current.active || e.touches.length !== 1) return;
      if (window.scrollY > 2) {
        startRef.current.active = false;
        if (pullRef.current > 0) {
          pullRef.current = 0;
          setPullPx(0);
          setPhase('idle');
        }
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - startRef.current.x;
      const dy = t.clientY - startRef.current.y;

      // Disengage if user is swiping horizontally (e.g. date bar swipe) or scrolling down the page
      if (dy <= 0 || Math.abs(dx) > dy * 0.65) {
        if (Math.abs(dx) > 18 || dy < -8) startRef.current.active = false;
        if (pullRef.current > 0) {
          pullRef.current = 0;
          setPullPx(0);
          setPhase('idle');
        }
        return;
      }

      if (dy < PULL_START_PX) return;
      const damped = Math.min(
        PULL_MAX_PX,
        Math.round((dy - PULL_START_PX) * 0.52),
      );
      pullRef.current = damped;
      setPullPx(damped);
      if (damped >= PULL_THRESHOLD_PX) {
        if (!vibratedRef.current) {
          vibratedRef.current = true;
          navigator.vibrate?.(10);
        }
        if (phaseRef.current !== 'ready') setPhase('ready');
      } else if (phaseRef.current !== 'pulling') {
        setPhase('pulling');
      }
    };

    const finishGesture = () => {
      if (!startRef.current.active && pullRef.current === 0) return;
      startRef.current.active = false;
      const reached = pullRef.current >= PULL_THRESHOLD_PX;
      if (!reached) {
        pullRef.current = 0;
        setPullPx(0);
        setPhase('idle');
        return;
      }

      pullRef.current = 44;
      setPullPx(44);
      setPhase('refreshing');
      const startedAt = Date.now();
      void (async () => {
        await triggerSyncLatest(true);
        window.dispatchEvent(new Event('vf-pull-refresh'));
        const elapsed = Date.now() - startedAt;
        if (elapsed < 450) {
          await new Promise((r) => setTimeout(r, 450 - elapsed));
        }
        if (!mounted) return;
        setPhase('done');
        resetTimer = setTimeout(() => {
          if (!mounted) return;
          pullRef.current = 0;
          setPullPx(0);
          setPhase('idle');
        }, 850);
      })();
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', finishGesture, { passive: true });
    window.addEventListener('touchcancel', finishGesture, { passive: true });

    return () => {
      mounted = false;
      if (resetTimer) clearTimeout(resetTimer);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finishGesture);
      window.removeEventListener('touchcancel', finishGesture);
    };
  }, []);

  if (phase === 'idle' && pullPx <= 0) return null;

  const label =
    phase === 'refreshing'
      ? 'Đang cập nhật kết quả…'
      : phase === 'done'
        ? 'Đã cập nhật mới nhất'
        : phase === 'ready'
          ? 'Thả tay để làm mới'
          : 'Kéo xuống để làm mới';

  const deg =
    phase === 'refreshing' || phase === 'done'
      ? 0
      : Math.min(220, Math.round((pullPx / PULL_THRESHOLD_PX) * 180));

  return (
    <output
      className={`ptr-pill is-${phase}`}
      aria-live="polite"
      style={{
        transform: `translate3d(-50%, ${Math.max(8, Math.min(64, pullPx))}px, 0)`,
      }}
    >
      <span
        className={`ptr-pill__icon${phase === 'refreshing' ? ' is-spin' : ''}`}
        style={deg ? { transform: `rotate(${deg}deg)` } : undefined}
        aria-hidden="true"
      >
        <Icon name={phase === 'done' ? 'check' : 'refresh'} size={15} />
      </span>
      <span>{label}</span>
    </output>
  );
}
