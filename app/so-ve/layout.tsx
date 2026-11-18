import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sổ vé',
  description:
    'Theo dõi ngân sách vé Vietlott theo tháng, tự động dò thưởng và lưu trữ lịch sử chơi cá nhân.',
  openGraph: {
    title: 'Sổ vé · Vietlott Fortune',
    description:
      'Quản lý ngân sách, đối soát kết quả và lưu trữ sổ vé cá nhân.',
  },
};

export default function LedgerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
