import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://vietlott.cyberskill.world';
  return [
    { url: base, changeFrequency: 'hourly', priority: 1 },
    { url: `${base}/ket-qua`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/phuong-phap`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/thiet-lap`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/ung-ho`, changeFrequency: 'monthly', priority: 0.5 },
    {
      url: `${base}/chinh-sach-rieng-tu`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}
