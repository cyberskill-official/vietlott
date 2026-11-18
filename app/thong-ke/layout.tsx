import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Thống kê tài khoản',
  description: 'Tổng hợp số liệu vận hành tất cả tài khoản.',
  robots: { index: false, follow: false },
};

export default function AdminStatsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
