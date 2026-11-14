'use client';
// Money back per 10.000 đ ticket, per game, as bars: the same chart on Phương pháp and the guest home page.
import { fmtMoney } from '@/lib/app';
import type { GameCode } from '@/lib/picks';
import { expectedReturn, type Jackpots } from '@/lib/planner';
import { GAMES } from '@/lib/schedule';

/** Theoretical expected return ratio per 10.000 đ ticket based on payout odds, rounded to 10 đ: easier to read than a percentage. */
export const per10k = (r: number) => fmtMoney(Math.round(r * 1000) * 10);
const BARS: GameCode[] = [
  'max3dpro',
  'max3dplus',
  'max3d',
  'bingo18',
  'lotto535',
  'mega645',
  'power655',
];

/** Average money back after tax at the jackpots in `cur`, best first; the Lotto split day on top. */
export function ReturnBars({ cur }: { cur: Jackpots | null }) {
  const bars = BARS.map((g) => ({ g, r: expectedReturn(g, cur) })).sort(
    (a, b) => b.r - a.r,
  );
  const split = expectedReturn('lotto535', cur, true);
  const top = Math.max(split, ...bars.map((b) => b.r), 1);
  return (
    <ul className="bars" aria-label="Bỏ 10.000 đ, nhận lại khoảng">
      <li data-game="lotto535" className="bars__hi">
        <span className="bars__l">Lotto ngày chia giải</span>
        <span
          className="bars__b"
          style={{ '--w': split / top } as React.CSSProperties}
        />
        <span className="bars__v num">{per10k(split)}</span>
      </li>
      {bars.map(({ g, r }) => (
        <li key={g} data-game={g}>
          <span className="bars__l">{GAMES[g].name}</span>
          <span
            className="bars__b"
            style={{ '--w': r / top } as React.CSSProperties}
          />
          <span className="bars__v num">{per10k(r)}</span>
        </li>
      ))}
    </ul>
  );
}
