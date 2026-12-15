'use client';
// "Lịch tự cập nhật": the player's own calendar link (/lich/<token>.ics, app/lich/[token]/route.ts) that Google, Apple or
// Outlook calendars subscribe to once and re-read every few hours, so plan, buying time and breaks stay in step. The
// token lives on the settings row (calendar_token); "Đổi link" cuts off the old one, "Tắt" removes it.
import { useEffect, useState } from 'react';
import { copyText, supabase } from '@/lib/app';
import { Icon } from '../icons';

export function CalendarLink({ owner }: { owner: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    supabase
      .from('vietlott_settings')
      .select('calendar_token')
      .eq('owner', owner)
      .maybeSingle()
      .then(
        ({ data }) => {
          if (live) setToken(data?.calendar_token ?? null);
        },
        () => {
          if (live) setToken(null);
        },
      );
    return () => {
      live = false;
    };
  }, [owner]);
  async function save(t: string | null) {
    setBusy(true);
    setMsg('');
    try {
      const { error } = await supabase
        .from('vietlott_settings')
        .upsert({ owner, calendar_token: t }, { onConflict: 'owner' });
      if (error) setMsg(error.message);
      else setToken(t);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Không cập nhật được lịch.');
    } finally {
      setBusy(false);
    }
  }
  if (token === undefined) return null;
  const host = typeof location === 'undefined' ? '' : location.host,
    path = `${host}/lich/${token}.ics`;
  return (
    <div className="push">
      <h3>Lịch tự cập nhật</h3>
      {!token ? (
        <>
          <p className="meta">
            Tạo lịch để Google Lịch hoặc lịch iPhone nhắc giờ mua vé mỗi ngày.
          </p>
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={() => save(crypto.randomUUID())}
          >
            <Icon name="today" />
            Tạo lịch
          </button>
        </>
      ) : (
        <>
          <div className="done">
            <a
              className="btn ghost"
              href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${path}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="today" />
              Thêm vào Google Lịch
            </a>
            <a className="btn ghost" href={`webcal://${path}`}>
              <Icon name="today" />
              Thêm vào lịch iPhone
            </a>
            <button
              className="linkish"
              type="button"
              onClick={async () =>
                setMsg(
                  (await copyText(`https://${path}`))
                    ? 'Đã chép link. Trong ứng dụng lịch, chọn thêm lịch “từ URL” rồi dán vào.'
                    : `https://${path}`,
                )
              }
            >
              Chép link
            </button>
          </div>
          <div className="done">
            <span className="meta">
              Ai có link này xem được lịch mua vé của bạn.
            </span>
            <button
              className="linkish"
              type="button"
              disabled={busy}
              onClick={() => save(crypto.randomUUID())}
            >
              Đổi link
            </button>
            <button
              className="linkish"
              type="button"
              disabled={busy}
              onClick={() => save(null)}
            >
              Tắt lịch
            </button>
          </div>
        </>
      )}
      {msg && (
        <p className="meta" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
