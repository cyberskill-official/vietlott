import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/nhom',
          '/thong-ke',
          '/so-ve',
          '/lich/',
          '/api/',
          '/share-target',
        ],
      },
    ],
    sitemap: 'https://vietlott.cyberskill.world/sitemap.xml',
  };
}
