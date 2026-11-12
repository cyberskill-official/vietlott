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
    supabase
      .from('vietlott_settings')
      .select('calendar_token')
      .maybeSingle()
      .then(({ data }) => setToken(data?.calendar_token ?? null));
  }, []);
  async function save(t: string | null) {
    setBusy(true);
    setMsg('');
    const { error } = await supabase
      .from('vietlott_settings')
      .upsert({ owner, calendar_token: t }, { onConflict: 'owner' });
    if (error) setMsg(error.message);
    else setToken(t);
    setBusy(false);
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
            Đưa lịch mua vé vào Google Lịch hoặc lịch iPhone: mỗi ngày có vé là
            một lịch hẹn đúng giờ mua, ghi số vé từng trò, nhắc trước như ở
            trên. Đổi kế hoạch hay tạm nghỉ thì lịch tự đổi theo.
          </p>
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={() => save(crypto.randomUUID())}
          >
            <Icon name="today" />
            Tạo lịch tự cập nhật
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
              Thêm vào lịch iPhone, Mac
            </a>
            <button
              className="btn ghost"
              type="button"
              onClick={async () =>
                setMsg(
                  (await copyText(`https://${path}`))
                    ? 'Đã chép link. Trong ứng dụng lịch, chọn thêm lịch “từ URL” rồi dán vào.'
                    : `https://${path}`,
                )
              }
            >
              <Icon name="copy" />
              Chép link
            </button>
          </div>
          <p className="meta">
            Lịch cập nhật vài giờ một lần, nên số vé trong lịch có thể chậm hơn
            ứng dụng. Ai có link này xem được lịch mua vé của bạn (không thấy
            email hay vé đã mua).{' '}
            <button
              className="linkish"
              type="button"
              disabled={busy}
              onClick={() => save(crypto.randomUUID())}
            >
              Đổi link
            </button>
            {' · '}
            <button
              className="linkish"
              type="button"
              disabled={busy}
              onClick={() => save(null)}
            >
              Tắt
            </button>
          </p>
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
