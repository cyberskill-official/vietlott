import { ImageResponse } from 'next/og';
import { brandIcon } from '../../brand-icon';

export const dynamic = 'force-static';
export function GET() {
  return new ImageResponse(brandIcon(512), { width: 512, height: 512 });
}
