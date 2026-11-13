import type { MetadataRoute } from 'next';

/** Home-screen install (Android/Chrome: this file; iOS: apple-icon + appleWebApp in layout.tsx). Service worker (public/sw.js) handles push notifications, offline today's tickets, and Web Share Target. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Vietlott Fortune',
    short_name: 'Vietlott',
    description: 'Kế hoạch mua vé Vietlott theo ngân sách',
    lang: 'vi',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8f6f2',
    theme_color: '#f8f6f2',
    // long-press the home-screen icon (Android) or right-click it (desktop): straight to the places used every day
    shortcuts: [
      {
        name: 'Vé hôm nay',
        short_name: 'Hôm nay',
        url: '/',
        icons: [{ src: '/icons/192', sizes: '192x192' }],
      },
      {
        name: 'Sổ vé của tôi',
        short_name: 'Sổ vé',
        url: '/so-ve',
        icons: [{ src: '/icons/192', sizes: '192x192' }],
      },
      {
        name: 'Dò vé',
        url: '/ket-qua#check-h',
        icons: [{ src: '/icons/192', sizes: '192x192' }],
      },
      {
        name: 'Kết quả và vé của tôi',
        short_name: 'Kết quả',
        url: '/ket-qua',
        icons: [{ src: '/icons/192', sizes: '192x192' }],
      },
    ],
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'media',
            accept: ['image/*'],
          },
        ],
      },
    },
    icons: [
      {
        src: '/icons/192',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/512',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/512',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
