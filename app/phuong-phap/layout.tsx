import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Phương pháp chọn vé & Kiểm chứng xác suất',
  description:
    'Phân tích kỳ vọng hoàn trả sau thuế, ngưỡng Jackpot đáng mua, kỳ Lotto 5/35 chia giải và kiểm chứng né dãy số đám đông.',
  openGraph: {
    title: 'Phương pháp chọn vé & Kiểm chứng · Vietlott Fortune',
    description:
      'Vì sao không cách soi cầu nào tăng xác suất trúng, và làm sao tối ưu giá trị kỳ vọng sau thuế.',
  },
};

export default function MethodLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
