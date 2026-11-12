import { ImageResponse } from 'next/og';
import { brandIcon } from '../../brand-icon';

export const dynamic = 'force-static';
export function GET() {
  return new ImageResponse(brandIcon(192), { width: 192, height: 192 });
}
