import type { Metadata, Viewport } from 'next';
import { Wix_Madefor_Display, Wix_Madefor_Text } from 'next/font/google';
import Script from 'next/script';
import { GAME_BADGE_CSS } from '@/lib/game_logos';
import Shell from './shell';
import './globals.css';

const display = Wix_Madefor_Display({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-wix-display',
});
const text = Wix_Madefor_Text({
  subsets: ['latin', 'vietnamese'],
  variable: '--font-wix-text',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://vietlott.cyberskill.world'),
  title: {
    default: 'Vietlott Fortune, chơi Vietlott có kế hoạch',
    template: '%s · Vietlott Fortune',
  },
  description:
    'Đặt ngân sách tháng, xem nên mua vé nào, tự dò kết quả và theo dõi tiền chi, tiền nhận.',
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    siteName: 'Vietlott Fortune',
    title: 'Vietlott Fortune, chơi Vietlott có kế hoạch',
    description:
      'Đặt ngân sách tháng, xem nên mua vé nào, tự dò kết quả và theo dõi tiền chi, tiền nhận.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vietlott Fortune, chơi Vietlott có kế hoạch',
    description:
      'Đặt ngân sách tháng, xem nên mua vé nào, tự dò kết quả và theo dõi tiền chi, tiền nhận.',
  },
  appleWebApp: {
    capable: true,
    title: 'Vietlott Fortune',
    statusBarStyle: 'default',
  },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f6f2' },
    { media: '(prefers-color-scheme: dark)', color: '#121318' },
  ],
};

/** Runs before paint so a saved theme or text size never flashes the other one. Keep in sync with theme.tsx. */
const bootTheme = `try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);var c=t==='dark'?'#121318':'#f8f6f2';document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c);m.removeAttribute('media')})}if(localStorage.getItem('text')==='lg')document.documentElement.setAttribute('data-text','lg')}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="vi"
      className={`${display.variable} ${text.variable}`}
      suppressHydrationWarning
    >
      <body>
        <style id="game-badges">{GAME_BADGE_CSS}</style>
        <Script id="theme" strategy="beforeInteractive">
          {bootTheme}
        </Script>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
