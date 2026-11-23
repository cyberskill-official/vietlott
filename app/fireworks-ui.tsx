'use client';

const BURSTS = [
  { x: '88%', y: '18%', delay: '0ms', scale: 0.72 },
  { x: '94%', y: '44%', delay: '160ms', scale: 0.56 },
  { x: '78%', y: '14%', delay: '320ms', scale: 0.52 },
] as const;

const RAYS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Celebratory fireworks burst rendered inside a winning ticket card; replays when `replayKey` increments. */
export function Fireworks({ replayKey = 0 }: { replayKey?: number }) {
  return (
    <span
      key={replayKey}
      className="fw"
      aria-hidden="true"
      style={{ pointerEvents: 'none', zIndex: 0 }}
    >
      {BURSTS.map((b) => (
        <span
          key={b.delay}
          className="fw__burst"
          style={
            {
              left: b.x,
              top: b.y,
              '--d': b.delay,
              '--s': b.scale,
            } as React.CSSProperties
          }
        >
          {RAYS.map((deg) => (
            <i
              key={deg}
              className={`fw__ray c${(deg / 30) % 4}`}
              style={{ '--r': `${deg}deg` } as React.CSSProperties}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
