'use client';

const BURSTS = [
  { x: '18%', y: '38%', delay: '0ms', scale: 1 },
  { x: '78%', y: '32%', delay: '180ms', scale: 1.15 },
  { x: '52%', y: '24%', delay: '360ms', scale: 0.9 },
] as const;

const RAYS = Array.from({ length: 12 }, (_, i) => i * 30);

/** Celebratory fireworks burst rendered inside a winning ticket card; replays when `replayKey` increments. */
export function Fireworks({ replayKey = 0 }: { replayKey?: number }) {
  return (
    <span key={replayKey} className="fw" aria-hidden="true">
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
