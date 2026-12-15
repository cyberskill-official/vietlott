// The calendar a player subscribes to from Thiết lập ("Lịch tự cập nhật"): /lich/<token>.ics, built fresh on each read
// from vietlott_calendar(token) (supabase/schema.sql). A wrong or turned-off token is a 404.
import { type CalendarRow, icsFeed, supabase } from '@/lib/app';

export const dynamic = 'force-dynamic';
export async function GET(
  _: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const token = (await params).token.replace(/\.ics$/, '');
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      token,
    )
  )
    return new Response('Không tìm thấy', { status: 404 });
  const { data, error } = await supabase.rpc('vietlott_calendar', {
    p_token: token,
  });
  if (error) return new Response('Lỗi tạm thời', { status: 503 });
  if (!data) return new Response('Không tìm thấy', { status: 404 });
  return new Response(icsFeed(data as CalendarRow, Date.now()), {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'private, max-age=900',
    },
  });
}
