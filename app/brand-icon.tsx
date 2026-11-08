// One drawing for every app icon (favicon, apple-touch, manifest). Rendered to PNG by next/og at build time — no image tooling needed.
import { PATHS } from './icons';

/** Indigo tile (accent colour, light theme) with the ticket glyph at 58%: inside the maskable safe zone. radius 0 = full-bleed square. */
export function brandIcon(size: number, radius = 0) {
  const s = Math.round(size * 0.58);
  return (
    <div style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#4a49b8', borderRadius: size * radius }}>
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS.ticket} /></svg>
    </div>
  );
}
