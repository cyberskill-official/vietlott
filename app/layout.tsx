import type { Metadata, Viewport } from 'next';
import { Wix_Madefor_Display, Wix_Madefor_Text } from 'next/font/google';
import Script from 'next/script';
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
  title: 'Vietlott Fortune',
  description: 'Kế hoạch mua vé Vietlott theo ngân sách',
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
const bootTheme = `try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t);if(localStorage.getItem('text')==='lg')document.documentElement.setAttribute('data-text','lg')}catch(e){}`;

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
        <Script id="theme" strategy="beforeInteractive">
          {bootTheme}
        </Script>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
