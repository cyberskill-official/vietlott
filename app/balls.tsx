// Numbers drawn as a ticket shows them: a pick (Lịch chơi, Vé của tôi) and a draw's result (Kết quả).
import { type CSSProperties, Fragment } from 'react';
import {
  canSelectBall,
  type DataGame,
  formatGridSelection,
  GRID_CONFIGS,
  isMatrixGame,
  PICK_HINT,
  parseGridSelection,
  toggleGridBall,
} from '@/lib/app';
import type { GameCode, Pick } from '@/lib/picks';
import { pad } from '@/lib/schedule';

type Hit = (v: number | string, special?: boolean) => boolean;
const miss = (hit: Hit | undefined, v: number | string, sp = false) =>
  hit && !hit(v, sp) ? ' is-miss' : '';
const hitLabel = (hit: Hit | undefined, v: number | string, sp = false) =>
  hit ? `: ${hit(v, sp) ? 'khớp' : 'không khớp'}` : '';

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, one ball for the Bingo18 bet.
 *  hit: once drawn, the numbers that did not come out are faded, so the ones that did stand out. */
export function Balls({
  pick,
  mini = false,
  hit,
}: {
  pick: Pick;
  mini?: boolean;
  hit?: Hit;
}) {
  if ('nums' in pick)
    return (
      <div className={`balls${mini ? ' mini' : ''}`}>
        {pick.nums.map((n, i) => (
          <Fragment key={n}>
            <span className="visually-hidden">{`Số ${pad(n)}${hitLabel(hit, n)}`}</span>
            <span
              className={`ball${miss(hit, n)}`}
              style={{ '--i': i } as CSSProperties}
              aria-hidden="true"
            >
              {pad(n)}
            </span>
          </Fragment>
        ))}
        {pick.special != null && (
          <Fragment key="special">
            <span className="visually-hidden">{`Số đặc biệt ${pad(pick.special)}${hitLabel(hit, pick.special, true)}`}</span>
            <span
              className={`ball special${miss(hit, pick.special, true)}`}
              style={{ '--i': pick.nums.length } as CSSProperties}
              aria-hidden="true"
            >
              <small>ĐB</small>
              {pad(pick.special)}
            </span>
          </Fragment>
        )}
      </div>
    );
  if ('num' in pick)
    return (
      <div className="balls">
        <span className="visually-hidden">{`Số ${pick.num}${hitLabel(hit, pick.num)}`}</span>
        <span className={`stub${miss(hit, pick.num)}`} aria-hidden="true">
          {pick.num}
        </span>
      </div>
    );
  if ('a' in pick)
    return (
      <div className="balls">
        <span className="visually-hidden">{`Số ${pick.a}${hitLabel(hit, pick.a)}`}</span>
        <span className={`stub${miss(hit, pick.a)}`} aria-hidden="true">
          {pick.a}
        </span>
        <span className="visually-hidden">{`Số ${pick.b}${hitLabel(hit, pick.b)}`}</span>
        <span className={`stub${miss(hit, pick.b)}`} aria-hidden="true">
          {pick.b}
        </span>
      </div>
    );
  return (
    <div className="balls">
      <span className="visually-hidden">{`Số ${pick.bet.num}${hitLabel(hit, pick.bet.num)}`}</span>
      <span className={`ball${miss(hit, pick.bet.num)}`} aria-hidden="true">
        {pick.bet.num}
      </span>
      <span className="cap">cược “1 số”</span>
    </div>
  );
}

/** Which of a ticket's numbers came out in draw r: lotto numbers among the main balls (Lotto 5/35's special number against
 *  the special ball), a Max 3D number in any prize tier, the Bingo18 bet among the three balls. */
export function hitsOf(g: DataGame, r: any[]): Hit {
  const main =
    g === 'power655' ? r.slice(0, 6) : g === 'lotto535' ? r.slice(0, 5) : r;
  return (v, sp) => (sp ? v === r[5] : main.includes(v));
}

/** A draw's numbers as the ticket shows them: balls for the lotto games and Bingo18, printed stubs for Max 3D tiers (one row
 *  per prize, small stubs when mini). mark: Max 3D numbers to light up (the player's own). */
export function ResultBalls({
  game,
  r,
  mini = false,
  mark = [],
}: {
  game: DataGame;
  r: any[];
  mini?: boolean;
  mark?: string[];
}) {
  const cls = `balls${mini ? ' mini' : ''}`;
  const b = (n: number | string, i: number, sp = false) => {
    const val = typeof n === 'number' ? pad(n) : n;
    return (
      <Fragment key={i}>
        <span className="visually-hidden">
          {sp ? `Số đặc biệt ${val}` : `Số ${val}`}
        </span>
        <span
          className={`ball${sp ? ' special' : ''}`}
          style={{ '--i': i } as CSSProperties}
          aria-hidden="true"
        >
          {sp && <small>ĐB</small>}
          {val}
        </span>
      </Fragment>
    );
  };
  if (game === 'power655')
    return (
      <div className={cls}>
        {r.slice(0, 6).map((n, i) => b(n, i))}
        {b(r[6], 6, true)}
      </div>
    );
  if (game === 'mega645')
    return <div className={cls}>{r.map((n, i) => b(n, i))}</div>;
  if (game === 'lotto535')
    return (
      <div className={cls}>
        {r.slice(0, 5).map((n, i) => b(n, i))}
        {b(r[5], 5, true)}
      </div>
    );
  if (game === 'bingo18')
    return (
      <div className={cls}>
        {r.map((n, i) => b(String(n), i))}
        <span className="cap">tổng {r[0] + r[1] + r[2]}</span>
      </div>
    );
  const tier = (l: string, a: number, z: number) => {
    const tierName =
      l === 'ĐB' || l === 'Đặc biệt'
        ? 'Giải đặc biệt'
        : `Giải ${l.toLowerCase()}`;
    return (
      <div key={l} className={`tier${a ? ' sm' : ''}`}>
        <span className="cap">{l}</span>
        <div className="balls">
          {r.slice(a, z).map((n, i) => (
            <Fragment key={i}>
              <span className="visually-hidden">{`${tierName}: ${n}${mark.includes(n) ? ', khớp' : ''}`}</span>
              <span
                className={`stub${mark.includes(n) ? ' is-hit' : ''}`}
                aria-hidden="true"
              >
                {n}
              </span>
            </Fragment>
          ))}
        </div>
      </div>
    );
  };
  return (
    <div className={`tiers${mini ? ' mini' : ''}`}>
      {tier(mini ? 'ĐB' : 'Đặc biệt', 0, 2)}
      {tier('Nhất', 2, 6)}
      {tier('Nhì', 6, 12)}
      {tier('Ba', 12, 20)}
    </div>
  );
}

export type NumberGridProps = {
  game: GameCode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hintId?: string;
  className?: string;
};

/** Interactive number grid selector with touch chips, count feedback, and quick clear action. */
export function NumberGrid({
  game,
  value,
  onChange,
  placeholder,
  hintId,
  className = '',
}: NumberGridProps) {
  if (!isMatrixGame(game)) return null;

  const cfg = GRID_CONFIGS[game];
  const selection = parseGridSelection(game, value);
  const primaryCount = selection.nums.length;
  const specialCount = selection.special != null ? 1 : 0;
  const totalCount = primaryCount + specialCount;
  const hasSelection = totalCount > 0 || !!value.trim();

  const handleToggle = (num: number, isSpecial = false) => {
    const next = toggleGridBall(game, selection, num, isSpecial);
    onChange(formatGridSelection(game, next));
  };

  const handleClear = () => {
    onChange('');
  };

  const primaryNumbers = Array.from(
    { length: cfg.max - cfg.min + 1 },
    (_, i) => cfg.min + i,
  );
  const specialNumbers = cfg.special
    ? Array.from(
        { length: cfg.special.max - cfg.special.min + 1 },
        (_, i) => cfg.special!.min + i,
      )
    : [];

  return (
    <div className={`number-grid ${className}`.trim()} data-game={game}>
      <div className="number-grid__bar">
        <span
          className={`number-grid__badge${primaryCount >= cfg.limit ? ' is-full' : ''}`}
          role="status"
          aria-live="polite"
        >
          {game === 'lotto535' ? 'Số chính: ' : 'Đã chọn: '}
          <b>{`${primaryCount}/${cfg.limit}`}</b> số
        </span>
        <button
          type="button"
          className="btn ghost sm"
          onClick={handleClear}
          disabled={!hasSelection}
          aria-label="Xóa các số đã chọn"
        >
          Xóa chọn
        </button>
      </div>

      <div
        className="number-grid__balls"
        role="group"
        aria-label={`Chọn số ${game}`}
      >
        {primaryNumbers.map((n) => {
          const isSel = selection.nums.includes(n);
          const canSelect = canSelectBall(game, selection, n, false);
          const label = game === 'bingo18' ? String(n) : pad(n);
          return (
            <button
              type="button"
              key={n}
              className={`ball-chip${isSel ? ' is-selected' : ''}`}
              aria-pressed={isSel}
              aria-label={game === 'bingo18' ? `Số ${n}` : `Số ${pad(n)}`}
              disabled={!isSel && !canSelect}
              onClick={() => handleToggle(n, false)}
            >
              {label}
            </button>
          );
        })}
      </div>

      {cfg.special && (
        <div className="number-grid__sec">
          <div className="number-grid__bar">
            <span
              className={`number-grid__badge${specialCount >= cfg.special.limit ? ' is-full' : ''}`}
              role="status"
              aria-live="polite"
            >
              Số đặc biệt (ĐB): <b>{`${specialCount}/${cfg.special.limit}`}</b>{' '}
              số
            </span>
          </div>
          <div
            className="number-grid__balls is-special"
            role="group"
            aria-label="Chọn số đặc biệt"
          >
            {specialNumbers.map((n) => {
              const isSel = selection.special === n;
              const canSelect = canSelectBall(game, selection, n, true);
              return (
                <button
                  type="button"
                  key={`sp-${n}`}
                  className={`ball-chip special${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  aria-label={`Số đặc biệt ${pad(n)}`}
                  disabled={!isSel && !canSelect}
                  onClick={() => handleToggle(n, true)}
                >
                  <small>ĐB</small>
                  {pad(n)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="number-grid__sync">
        <label className="field">
          <span>Hoặc nhập / dán dãy số:</span>
          <input
            className="input num"
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={hintId}
          />
        </label>
        {hintId && (
          <span className="meta" id={hintId}>
            {PICK_HINT[game]}
          </span>
        )}
      </div>
    </div>
  );
}
