import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Thiết lập kế hoạch & Ngân sách',
  description:
    'Đặt hạn mức chi tiêu hàng tháng, chọn trò chơi ưu tiên, quản lý bộ số ruột và sao lưu dữ liệu vé.',
  openGraph: {
    title: 'Thiết lập kế hoạch & Ngân sách · Vietlott Fortune',
    description:
      'Cá nhân hóa ngân sách chơi Vietlott có kiểm soát và nhắc giờ mua thông minh.',
  },
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
