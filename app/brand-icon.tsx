// The logo: five lottery balls in the five game colours (Power, Mega, Lotto 5/35 and Max 3D around, Bingo18 in the middle)
// on the indigo tile. One drawing for the header, the favicon, the apple-touch and manifest icons (PNG via next/og at build
// time, no image tooling) and public/logo.svg (keep that file in step).
const TILE = '#4a49b8';
const BALLS = [
  [32, 17.4, '#e5484d'],
  [46.6, 32, '#f5902a'],
  [32, 46.6, '#30a46c'],
  [17.4, 32, '#3e83e8'],
] as const;

/** The mark on a 64-unit grid. radius: tile corner as a share of the size (0 = full-bleed square, for iOS and maskable
 *  icons; the balls stay inside the maskable safe circle). Each ball has a soft highlight so it reads as a ball. */
export function Logo({
  size = 64,
  radius = 14 / 64,
}: {
  size?: number;
  radius?: number;
}) {
  const ball = (
    cx: number,
    cy: number,
    r: number,
    fill: string,
    ring = false,
  ) => [
    <circle
      key={`b${cx}-${cy}`}
      cx={cx}
      cy={cy}
      r={r}
      fill={fill}
      {...(ring ? { stroke: '#fff', strokeWidth: 2.2 } : {})}
    />,
    <circle
      key={`h${cx}-${cy}`}
      cx={cx - r * 0.36}
      cy={cy - r * 0.36}
      r={r * 0.27}
      fill="#fff"
      opacity={0.5}
    />,
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx={64 * radius} fill={TILE} />
      {BALLS.flatMap(([x, y, c]) => ball(x, y, 10.4, c))}
      {ball(32, 32, 7.4, '#c94ca6', true)}
    </svg>
  );
}

/** For next/og: the mark at `size` px. */
export function brandIcon(size: number, radius = 0) {
  return (
    <div style={{ width: size, height: size, display: 'flex' }}>
      <Logo size={size} radius={radius} />
    </div>
  );
}
