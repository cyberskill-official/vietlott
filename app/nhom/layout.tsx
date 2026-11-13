import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Phiếu mua chung · Vietlott Fortune',
  description:
    'Xem chi tiết bộ số, kết quả dò tự động, thuế TNCN và tiền chia đều của phiếu mua chung Vietlott.',
  robots: { index: false, follow: false },
};

export default function GroupShareLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
