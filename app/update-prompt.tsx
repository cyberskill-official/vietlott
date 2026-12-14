'use client';

import { useEffect, useRef, useState } from 'react';
import { APP_BUILD_SHA, APP_VERSION, isNewBuild } from '@/lib/version';
import { Icon } from './icons';

const POLL_MS = 5 * 60_000;
const MIN_GAP_MS = 60_000;

// A page left open across a deploy keeps running the old bundle (and may break on chunks the new deploy removed).
// Ask /version now and then, and offer a reload once the server has a different build.
export function UpdatePrompt() {
  const [next, setNext] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (stop || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - last.current < MIN_GAP_MS) return;
      last.current = now;
      try {
        const res = await fetch(`/version?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const body: unknown = await res.json();
        if (
          !stop &&
          isNewBuild({ version: APP_VERSION, commit: APP_BUILD_SHA }, body)
        ) {
          setNext((body as { version: string }).version);
        }
      } catch (e) {
        // quiet on purpose (a flaky network must not nag), but leave a trace for debugging
        console.debug('update check failed', e);
      }
    };
    const id = setInterval(check, POLL_MS);
    const onShow = () => void check();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    window.addEventListener('online', onShow);
    void check();
    return () => {
      stop = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
      window.removeEventListener('online', onShow);
    };
  }, []);

  if (!next || hidden) return null;

  const update = async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch (e) {
      console.debug('service worker update failed', e);
    }
    window.location.reload();
  };

  return (
    <div className="notice is-ok update-prompt" role="status">
      <Icon name="refresh" />
      <span>
        Đã có phiên bản mới{next !== APP_VERSION ? ` (v${next})` : ''}. Tải lại
        để dùng bản mới nhất.{' '}
        <button className="btn sm" type="button" onClick={update}>
          Cập nhật
        </button>{' '}
        <button
          className="linkish"
          type="button"
          onClick={() => setHidden(true)}
        >
          Để sau
        </button>
      </span>
    </div>
  );
}
