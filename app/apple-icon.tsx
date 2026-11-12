import { ImageResponse } from 'next/og';
import { brandIcon } from './brand-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';
export default function AppleIcon() {
  return new ImageResponse(brandIcon(180), size);
} // iOS rounds the corners itself
