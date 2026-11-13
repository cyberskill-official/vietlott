import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sổ vé của tôi',
  description:
    'Theo dõi ngân sách vé Vietlott theo tháng, tự động dò thưởng, chia tiền nhóm mua chung và lưu trữ lịch sử chơi.',
  openGraph: {
    title: 'Sổ vé của tôi · Vietlott Fortune',
    description:
      'Quản lý ngân sách, đối soát kết quả và chia sẻ phiếu mua chung nhóm bạn.',
  },
};

export default function LedgerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
