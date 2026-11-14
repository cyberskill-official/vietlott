import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kết quả và dò vé Vietlott',
  description:
    'Tra cứu kết quả mới nhất Power 6/55, Mega 6/45, Lotto 5/35, Max 3D, Bingo18; dò vé trên bảng số, quét ảnh vé và xem cơ cấu giải thưởng.',
  openGraph: {
    title: 'Kết quả và dò vé Vietlott · Vietlott Fortune',
    description:
      'Tra cứu kết quả mới nhất, dò vé nhanh và xem bảng phân bổ giải thưởng từng kỳ quay.',
  },
};

export default function ResultsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
