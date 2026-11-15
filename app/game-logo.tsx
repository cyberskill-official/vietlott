import { GAME_BADGE_URI, GAME_FULL_URI } from '@/lib/game_logos';
import type { GameCode } from '@/lib/picks';
import { GAMES } from '@/lib/schedule';

export { GAME_BADGE_URI, GAME_FULL_URI };

/** Official Vietlott mode emblem (without "HOT"). Decorative (`alt=""`) by default when adjacent to game name text;
 *  pass `labelled` when rendered standalone so screen readers announce the official game name. */
export function GameLogo({
  game,
  variant = 'badge',
  labelled = false,
  height: customHeight,
  size,
  className = '',
}: {
  game: GameCode;
  variant?: 'badge' | 'full';
  labelled?: boolean;
  height?: number;
  size?: number;
  className?: string;
}) {
  const isFull = variant === 'full';
  const src = isFull ? GAME_FULL_URI[game] : GAME_BADGE_URI[game];
  const height = customHeight ?? size ?? (isFull ? 30 : 20);
  const width = isFull ? Math.round((height * 76) / 30) : height;
  return (
    // biome-ignore lint/performance/noImgElement: inline SVG data URI requires zero network or image-optimizer overhead
    <img
      src={src}
      width={width}
      height={height}
      alt={labelled ? GAMES[game].name : ''}
      aria-hidden={labelled ? undefined : true}
      decoding="async"
      className={`game-logo game-logo--${variant} ${className}`.trim()}
    />
  );
}
