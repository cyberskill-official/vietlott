'use client';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { MyTickets } from '../ket-qua/mine';
import { NeedsLogin } from '../shell';

export default function TicketsLedgerPage() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();

  if (err) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  }

  if (!ctx) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        <p className="loading" role="status">
          Đang tải sổ vé…
        </p>
      </>
    );
  }

  if (!ctx.user) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        <NeedsLogin text="Lưu các vé đã mua, dán nhanh tin nhắn SMS Vietlott, tự động dò thưởng và theo dõi vốn — lời/lỗ từng tháng." />
      </>
    );
  }

  return (
    <>
      <h1>Sổ vé của tôi</h1>
      <MyTickets ctx={ctx} reload={reload} now={now} />
    </>
  );
}
