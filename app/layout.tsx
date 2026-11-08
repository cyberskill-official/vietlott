import type { Metadata } from 'next';
import { Wix_Madefor_Display, Wix_Madefor_Text } from 'next/font/google';
import Shell from './shell';
import './globals.css';

const display = Wix_Madefor_Display({ subsets: ['latin', 'vietnamese'], variable: '--font-wix-display' });
const text = Wix_Madefor_Text({ subsets: ['latin', 'vietnamese'], variable: '--font-wix-text' });

export const metadata: Metadata = { title: 'Vietlott Fortune', description: 'Kế hoạch mua vé Vietlott theo ngân sách' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${display.variable} ${text.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
