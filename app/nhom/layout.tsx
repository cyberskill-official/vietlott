import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Vé mua chung',
  description: 'Bộ số, kết quả và tiền chia của một vé Vietlott mua chung.',
  robots: { index: false, follow: false },
};

export default function GroupShareLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
