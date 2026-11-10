// Numbers drawn as a ticket shows them: a pick (Lịch chơi, Vé của tôi) and a draw's result (Kết quả).
import { pad } from '@/lib/schedule';
import type { Pick } from '@/lib/picks';
import type { DataGame } from '@/lib/app';

type Hit = (v: number | string, special?: boolean) => boolean;
const miss = (hit: Hit | undefined, v: number | string, sp = false) => (hit && !hit(v, sp) ? ' is-miss' : '');
const hitLabel = (hit: Hit | undefined, v: number | string, sp = false) => (hit ? `: ${hit(v, sp) ? 'khớp' : 'không khớp'}` : '');

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, one ball for the Bingo18 bet.
 *  hit: once drawn, the numbers that did not come out are faded, so the ones that did stand out. */
export function Balls({ pick, mini = false, hit }: { pick: Pick; mini?: boolean; hit?: Hit }) {
  if ('nums' in pick) return (
    <div className={`balls${mini ? ' mini' : ''}`}>
      {pick.nums.map((n, i) => (
        <span key={n} className={`ball${miss(hit, n)}`} style={{ '--i': i } as React.CSSProperties} aria-label={`Số ${pad(n)}${hitLabel(hit, n)}`}>
          {pad(n)}
        </span>
      ))}
      {pick.special != null && (
        <span className={`ball special${miss(hit, pick.special, true)}`} style={{ '--i': pick.nums.length } as React.CSSProperties} aria-label={`Số đặc biệt ${pad(pick.special)}${hitLabel(hit, pick.special, true)}`}>
          <small>ĐB</small>{pad(pick.special)}
        </span>
      )}
    </div>
  );
  if ('num' in pick) return <div className="balls"><span className={`stub${miss(hit, pick.num)}`} aria-label={`Số ${pick.num}${hitLabel(hit, pick.num)}`}>{pick.num}</span></div>;
  if ('a' in pick) return <div className="balls"><span className={`stub${miss(hit, pick.a)}`} aria-label={`Số ${pick.a}${hitLabel(hit, pick.a)}`}>{pick.a}</span><span className={`stub${miss(hit, pick.b)}`} aria-label={`Số ${pick.b}${hitLabel(hit, pick.b)}`}>{pick.b}</span></div>;
  return <div className="balls"><span className={`ball${miss(hit, pick.bet.num)}`} aria-label={`Số ${pick.bet.num}${hitLabel(hit, pick.bet.num)}`}>{pick.bet.num}</span><span className="cap">cược “1 số”</span></div>;
}

/** Which of a ticket's numbers came out in draw r: lotto numbers among the main balls (Lotto 5/35's special number against
 *  the special ball), a Max 3D number in any prize tier, the Bingo18 bet among the three balls. */
export function hitsOf(g: DataGame, r: any[]): Hit {
  const main = g === 'power655' ? r.slice(0, 6) : g === 'lotto535' ? r.slice(0, 5) : r;
  return (v, sp) => (sp ? v === r[5] : main.includes(v));
}

/** A draw's numbers as the ticket shows them: balls for the lotto games and Bingo18, printed stubs for Max 3D tiers (one row
 *  per prize, small stubs when mini). mark: Max 3D numbers to light up (the player's own). */
export function ResultBalls({ game, r, mini = false, mark = [] }: { game: DataGame; r: any[]; mini?: boolean; mark?: string[] }) {
  const cls = `balls${mini ? ' mini' : ''}`;
  const b = (n: number | string, i: number, sp = false) => {
    const val = typeof n === 'number' ? pad(n) : n;
    return (
      <span key={i} className={`ball${sp ? ' special' : ''}`} style={{ '--i': i } as React.CSSProperties} aria-label={sp ? `Số đặc biệt ${val}` : `Số ${val}`}>
        {sp && <small>ĐB</small>}{val}
      </span>
    );
  };
  if (game === 'power655') return <div className={cls}>{r.slice(0, 6).map((n, i) => b(n, i))}{b(r[6], 6, true)}</div>;
  if (game === 'mega645') return <div className={cls}>{r.map((n, i) => b(n, i))}</div>;
  if (game === 'lotto535') return <div className={cls}>{r.slice(0, 5).map((n, i) => b(n, i))}{b(r[5], 5, true)}</div>;
  if (game === 'bingo18') return <div className={cls}>{r.map((n, i) => b(String(n), i))}<span className="cap">tổng {r[0] + r[1] + r[2]}</span></div>;
  const tier = (l: string, a: number, z: number) => {
    const tierName = l === 'ĐB' || l === 'Đặc biệt' ? 'Giải đặc biệt' : `Giải ${l.toLowerCase()}`;
    return (
      <div key={l} className={`tier${a ? ' sm' : ''}`}>
        <span className="cap">{l}</span>
        <div className="balls">
          {r.slice(a, z).map((n, i) => (
            <span key={i} className={`stub${mark.includes(n) ? ' is-hit' : ''}`} aria-label={`${tierName}: ${n}${mark.includes(n) ? ', khớp' : ''}`}>
              {n}
            </span>
          ))}
        </div>
      </div>
    );
  };
  return <div className={`tiers${mini ? ' mini' : ''}`}>{tier(mini ? 'ĐB' : 'Đặc biệt', 0, 2)}{tier('Nhất', 2, 6)}{tier('Nhì', 6, 12)}{tier('Ba', 12, 20)}</div>;
}
