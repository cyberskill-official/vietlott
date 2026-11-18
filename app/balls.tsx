'use client';
// Numbers drawn as a ticket shows them: a pick (Lịch chơi, Vé của tôi) and a draw's result (Kết quả).
import { type CSSProperties, Fragment, useState } from 'react';
import {
  type BingoBet,
  bingoBetText,
  canSelectBall,
  type DataGame,
  fillRandomMissing,
  formatGridSelection,
  GRID_CONFIGS,
  isMatrixGame,
  PICK_HINT,
  parseGridSelection,
  parsePick,
  pickToInputText,
  toggleGridBall,
} from '@/lib/app';
import { describeCrowdRisk, type GameCode, type Pick } from '@/lib/picks';
import type { SystemPick } from '@/lib/prizes';
import { pad } from '@/lib/schedule';
import { Icon } from './icons';

type Hit = (v: number | string, special?: boolean) => boolean;
const miss = (hit: Hit | undefined, v: number | string, sp = false) =>
  hit && !hit(v, sp) ? ' is-miss' : '';
const hitLabel = (hit: Hit | undefined, v: number | string, sp = false) =>
  hit ? `: ${hit(v, sp) ? 'khớp' : 'không khớp'}` : '';

/** The pick as a ticket: round balls for lotto games, a printed stub for Max 3D digits, or any of the 6 Bingo18 bet types.
 *  hit: once drawn, the numbers that did not come out are faded, so the ones that did stand out. */
export function Balls({
  pick,
  game,
  mini = false,
  hit,
}: {
  pick: Pick;
  game?: GameCode;
  mini?: boolean;
  hit?: Hit;
}) {
  if ('nums' in pick) {
    const sps =
      pick.specials && pick.specials.length > 0
        ? pick.specials
        : pick.special != null
          ? [pick.special]
          : [];
    const baoCap =
      pick.bao === 5 && pick.nums.length === 5
        ? 'Bao 5'
        : sps.length > 0 && (pick.nums.length > 5 || sps.length > 1)
          ? pick.nums.length === 5
            ? 'Bao ĐB'
            : sps.length === 1
              ? `Bao ${pick.nums.length}`
              : `Bao ${pick.nums.length}×${sps.length} ĐB`
          : sps.length === 0 && pick.nums.length > 6
            ? `Bao ${pick.nums.length}`
            : null;
    return (
      <div className={`balls${mini ? ' mini' : ''}`} data-game={game}>
        {baoCap && <span className="cap">{baoCap}</span>}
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
        {sps.map((sp, j) => (
          <Fragment key={`sp-${sp}`}>
            <span className="visually-hidden">{`Số đặc biệt ${pad(sp)}${hitLabel(hit, sp, true)}`}</span>
            <span
              className={`ball special${miss(hit, sp, true)}`}
              style={{ '--i': pick.nums.length + j } as CSSProperties}
              aria-hidden="true"
            >
              <small>ĐB</small>
              {pad(sp)}
            </span>
          </Fragment>
        ))}
      </div>
    );
  }
  if ('num' in pick)
    return (
      <div className="balls" data-game={game}>
        <span className="visually-hidden">{`Số ${pick.num}${hitLabel(hit, pick.num)}`}</span>
        <span className={`stub${miss(hit, pick.num)}`} aria-hidden="true">
          {pick.num}
        </span>
      </div>
    );
  if ('a' in pick)
    return (
      <div className="balls" data-game={game}>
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
  const b = pick.bet;
  if (b.type === 'one') {
    return (
      <div
        className={`balls${mini ? ' mini' : ''}`}
        data-game={game ?? 'bingo18'}
      >
        <span className="visually-hidden">{`Số ${b.num}${hitLabel(hit, b.num)}`}</span>
        <span className={`ball${miss(hit, b.num)}`} aria-hidden="true">
          {b.num}
        </span>
        <span className="cap">cược “1 số”</span>
      </div>
    );
  }
  if (b.type === 'two') {
    const key = `two:${b.num}`;
    return (
      <div
        className={`balls${mini ? ' mini' : ''}`}
        data-game={game ?? 'bingo18'}
      >
        <span className="visually-hidden">{`2 số trùng ${b.num}${b.num}${hitLabel(hit, key)}`}</span>
        <span className={`ball${miss(hit, key)}`} aria-hidden="true">
          {b.num}
        </span>
        <span className={`ball${miss(hit, key)}`} aria-hidden="true">
          {b.num}
        </span>
        <span className="cap">2 số trùng</span>
      </div>
    );
  }
  if (b.type === 'three') {
    const key = `three:${b.num}`;
    return (
      <div
        className={`balls${mini ? ' mini' : ''}`}
        data-game={game ?? 'bingo18'}
      >
        <span className="visually-hidden">{`3 số trùng ${b.num}${b.num}${b.num}${hitLabel(hit, key)}`}</span>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`ball${miss(hit, key)}`} aria-hidden="true">
            {b.num}
          </span>
        ))}
        <span className="cap">3 số trùng</span>
      </div>
    );
  }
  const key =
    b.type === 'triple_any'
      ? 'triple_any'
      : b.type === 'sum'
        ? `sum:${b.total}`
        : `size:${b.size}`;
  const label = bingoBetText(b);
  return (
    <div
      className={`balls${mini ? ' mini' : ''}`}
      data-game={game ?? 'bingo18'}
    >
      <span className="visually-hidden">{`${label}${hitLabel(hit, key)}`}</span>
      <span className={`stub${miss(hit, key)}`} aria-hidden="true">
        {b.type === 'triple_any'
          ? '111–666'
          : b.type === 'sum'
            ? `Tổng ${b.total}`
            : label}
      </span>
      <span className="cap">
        {b.type === 'triple_any'
          ? '3 số bất kỳ'
          : b.type === 'sum'
            ? 'cộng tổng'
            : 'cược tổng'}
      </span>
    </div>
  );
}

/** Renders a Vé Bao system ticket's balls with optional draw hit highlighting. */
export function SystemBalls({
  pick,
  game,
  mini = false,
  hit,
}: {
  pick: SystemPick;
  game?: GameCode;
  mini?: boolean;
  hit?: Hit;
}) {
  return (
    <div
      className={`balls${mini ? ' mini' : ''}`}
      data-game={game ?? pick.game}
    >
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
      {'specials' in pick &&
        pick.specials.map((sp, idx) => (
          <Fragment key={`sp-${sp}`}>
            <span className="visually-hidden">{`Số đặc biệt ${pad(sp)}${hitLabel(hit, sp, true)}`}</span>
            <span
              className={`ball special${miss(hit, sp, true)}`}
              style={{ '--i': pick.nums.length + idx } as CSSProperties}
              aria-hidden="true"
            >
              <small>ĐB</small>
              {pad(sp)}
            </span>
          </Fragment>
        ))}
    </div>
  );
}

/** Which of a ticket's numbers came out in draw r: lotto numbers among the main balls (Lotto 5/35's special number against
 *  the special ball), a Max 3D number in any prize tier, or any of the 6 Bingo18 bet types against the three dice. */
export function hitsOf(g: DataGame, r: readonly (number | string)[]): Hit {
  if (g === 'bingo18') {
    const d = r.map(Number);
    const total = d[0] + d[1] + d[2];
    const isTriple = d[0] === d[1] && d[1] === d[2];
    return (v) => {
      if (typeof v === 'number') return d.includes(v);
      if (v === 'triple_any') return isTriple;
      if (v.startsWith('two:')) {
        const n = Number(v.slice(4));
        return d.filter((x) => x === n).length >= 2;
      }
      if (v.startsWith('three:')) {
        const n = Number(v.slice(6));
        return isTriple && d[0] === n;
      }
      if (v.startsWith('sum:')) return total === Number(v.slice(4));
      if (v === 'size:small') return !isTriple && total >= 3 && total <= 9;
      if (v === 'size:draw') return total === 10 || total === 11;
      if (v === 'size:big') return !isTriple && total >= 12 && total <= 18;
      return false;
    };
  }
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
  r: readonly (number | string)[];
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
      <div className={cls} data-game={game}>
        {r.slice(0, 6).map((n, i) => b(n, i))}
        {b(r[6], 6, true)}
      </div>
    );
  if (game === 'mega645')
    return (
      <div className={cls} data-game={game}>
        {r.map((n, i) => b(n, i))}
      </div>
    );
  if (game === 'lotto535')
    return (
      <div className={cls} data-game={game}>
        {r.slice(0, 5).map((n, i) => b(n, i))}
        {b(r[5], 5, true)}
      </div>
    );
  if (game === 'bingo18')
    return (
      <div className={cls} data-game={game}>
        {r.map((n, i) => b(String(n), i))}
        <span className="cap">
          tổng {Number(r[0]) + Number(r[1]) + Number(r[2])}
        </span>
      </div>
    );
  const tier = (l: string, a: number, z: number) => {
    const tierName =
      l === 'ĐB' || l === 'Đặc biệt'
        ? 'Giải đặc biệt'
        : `Giải ${l.toLowerCase()}`;
    const slice = r.slice(a, z).map(String);
    const seen = new Map<string, number>();
    const items = slice.map((num) => {
      const occ = seen.get(num) ?? 0;
      seen.set(num, occ + 1);
      return { num, key: `${num}#${occ}` };
    });
    return (
      <div key={l} className={`tier${a ? ' sm' : ''}`}>
        <span className="cap">{l}</span>
        <div className="balls">
          {items.map(({ num: n, key }) => (
            <Fragment key={key}>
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
    <div className={`tiers${mini ? ' mini' : ''}`} data-game={game}>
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
  showInput?: boolean;
  collapsibleInput?: boolean;
  primaryLimit?: number;
  specialLimit?: number;
};

/** Subtle tactile buzz on ball chip taps, suppressed if navigator.vibrate is absent or reduced-motion is preferred. */
export function triggerBallHaptic() {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.vibrate !== 'function'
  )
    return;
  if (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  try {
    navigator.vibrate(12);
  } catch {}
}

const BINGO_TABS: { type: BingoBet['type']; label: string }[] = [
  { type: 'one', label: '1 số' },
  { type: 'two', label: '2 số trùng' },
  { type: 'three', label: '3 số trùng' },
  { type: 'triple_any', label: '3 số bất kỳ' },
  { type: 'sum', label: 'Cộng tổng' },
  { type: 'size', label: 'Lớn, Hòa, Nhỏ' },
];

const BINGO_TAB_HINTS: Record<BingoBet['type'], string> = {
  one: 'Chọn 1 mặt từ 1 đến 6 (ra 1–3 mặt trùng đều trúng).',
  two: 'Chọn 1 cặp giống nhau từ 11 đến 66. Có ít nhất 2 mặt ra đúng số đó là trúng.',
  three:
    'Chọn đúng bộ ba giống nhau từ 111 đến 666. Cả 3 mặt ra đúng số đó mới trúng.',
  triple_any:
    'Cả 3 mặt ra giống nhau bất kỳ từ 111 đến 666 là trúng, gấp 20 lần tiền vé.',
  sum: 'Cộng điểm 3 mặt từ 3 đến 18. Tổng điểm bằng đúng số bạn chọn là trúng.',
  size: 'Nhỏ từ 3 đến 9, Hòa 10 hoặc 11, Lớn từ 12 đến 18. Riêng bộ ba giống nhau ở Nhỏ và Lớn không tính trúng.',
};

/** Interactive number grid selector with touch chips, count feedback, and quick clear action. */
export function NumberGrid({
  game,
  value,
  onChange,
  placeholder,
  hintId,
  className = '',
  showInput = true,
  collapsibleInput = false,
  primaryLimit,
  specialLimit,
}: NumberGridProps) {
  const [bingoTab, setBingoTab] = useState<BingoBet['type']>('one');
  if (!isMatrixGame(game)) return null;

  const renderSyncFold = (node: React.ReactNode) =>
    collapsibleInput ? (
      <details
        className="more number-grid__sync-fold"
        open={value.includes(';') || undefined}
      >
        <summary>Nhập bằng chữ hoặc dán số</summary>
        {node}
      </details>
    ) : (
      node
    );

  if (game === 'bingo18') {
    const parsed = parsePick('bingo18', value);
    const activeBet = parsed && 'bet' in parsed ? parsed.bet : null;
    const effectiveTab = activeBet ? activeBet.type : bingoTab;
    const selectBet = (bet: BingoBet) => {
      triggerBallHaptic();
      setBingoTab(bet.type);
      const nextText = pickToInputText({ bet });
      onChange(value.trim() === nextText ? '' : nextText);
    };
    return (
      <div className={`number-grid ${className}`.trim()} data-game="bingo18">
        <div className="number-grid__bar">
          <span className="number-grid__badge" role="status" aria-live="polite">
            {activeBet ? (
              <>
                Đã chọn <b>{bingoBetText(activeBet)}</b>
              </>
            ) : (
              'Chọn kiểu cược Bingo18'
            )}
          </span>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => onChange('')}
            disabled={!value.trim()}
            aria-label="Xóa các số đã chọn"
          >
            Xóa
          </button>
        </div>

        <fieldset
          className="chips plain bingo-bets"
          aria-label="Kiểu cược Bingo18"
        >
          {BINGO_TABS.map((tab) => (
            <button
              key={tab.type}
              type="button"
              aria-pressed={effectiveTab === tab.type}
              onClick={() => {
                setBingoTab(tab.type);
                if (tab.type === 'triple_any') {
                  selectBet({ type: 'triple_any' });
                } else if (activeBet && activeBet.type !== tab.type) {
                  onChange('');
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </fieldset>

        <p className="meta bingo-bets__hint">{BINGO_TAB_HINTS[effectiveTab]}</p>

        {effectiveTab === 'one' && (
          <fieldset
            className="number-grid__balls"
            aria-label="Chọn 1 số Bingo18"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => {
              const isSel = activeBet?.type === 'one' && activeBet.num === n;
              return (
                <button
                  type="button"
                  key={n}
                  className={`ball-chip${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  aria-label={`Số ${n}`}
                  onClick={() => selectBet({ type: 'one', num: n })}
                >
                  {n}
                </button>
              );
            })}
          </fieldset>
        )}

        {effectiveTab === 'two' && (
          <fieldset
            className="number-grid__balls is-special"
            aria-label="Chọn 2 số trùng Bingo18"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => {
              const isSel = activeBet?.type === 'two' && activeBet.num === n;
              return (
                <button
                  type="button"
                  key={n}
                  className={`ball-chip${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  onClick={() => selectBet({ type: 'two', num: n })}
                >
                  {`${n}${n}`}
                </button>
              );
            })}
          </fieldset>
        )}

        {effectiveTab === 'three' && (
          <fieldset
            className="number-grid__balls is-special"
            aria-label="Chọn 3 số trùng Bingo18"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => {
              const isSel = activeBet?.type === 'three' && activeBet.num === n;
              return (
                <button
                  type="button"
                  key={n}
                  className={`ball-chip${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  onClick={() => selectBet({ type: 'three', num: n })}
                >
                  {`${n}${n}${n}`}
                </button>
              );
            })}
          </fieldset>
        )}

        {effectiveTab === 'triple_any' && (
          <fieldset className="chips plain" aria-label="3 số trùng bất kỳ">
            <button
              type="button"
              aria-pressed={activeBet?.type === 'triple_any'}
              onClick={() => selectBet({ type: 'triple_any' })}
            >
              Bộ ba bất kỳ (111–666) · gấp 20 lần
            </button>
          </fieldset>
        )}

        {effectiveTab === 'sum' && (
          <fieldset
            className="number-grid__balls is-special"
            aria-label="Chọn tổng 3 số Bingo18"
          >
            {Array.from({ length: 16 }, (_, i) => i + 3).map((tot) => {
              const isSel =
                activeBet?.type === 'sum' && activeBet.total === tot;
              return (
                <button
                  type="button"
                  key={tot}
                  className={`ball-chip${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  aria-label={`Tổng ${tot}`}
                  onClick={() => selectBet({ type: 'sum', total: tot })}
                >
                  {tot}
                </button>
              );
            })}
          </fieldset>
        )}

        {effectiveTab === 'size' && (
          <fieldset
            className="chips plain"
            aria-label="Chọn Lớn Hòa Nhỏ Bingo18"
          >
            {(
              [
                ['small', 'Nhỏ (3–9)'],
                ['draw', 'Hòa (10–11)'],
                ['big', 'Lớn (12–18)'],
              ] as const
            ).map(([sz, lbl]) => {
              const isSel = activeBet?.type === 'size' && activeBet.size === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => selectBet({ type: 'size', size: sz })}
                >
                  {lbl}
                </button>
              );
            })}
          </fieldset>
        )}

        {showInput &&
          renderSyncFold(
            <div className="number-grid__sync">
              <div className="field">
                <div className="field__row">
                  <label htmlFor="bingo-sync-input">Hoặc nhập bộ số</label>
                  <button
                    type="button"
                    className="linkish"
                    onClick={async () => {
                      if (
                        typeof navigator === 'undefined' ||
                        !navigator.clipboard?.readText
                      )
                        return;
                      try {
                        const text = await navigator.clipboard.readText();
                        if (text?.trim()) onChange(text.trim());
                      } catch {}
                    }}
                    title="Dán từ bộ nhớ tạm"
                  >
                    Dán
                  </button>
                </div>
                <input
                  id="bingo-sync-input"
                  className="input num"
                  inputMode="numeric"
                  value={value}
                  placeholder={placeholder}
                  onChange={(e) => onChange(e.target.value)}
                  aria-describedby={hintId}
                />
              </div>
              {hintId && (
                <span className="meta" id={hintId}>
                  {PICK_HINT.bingo18}
                </span>
              )}
            </div>,
          )}
      </div>
    );
  }

  const cfg = GRID_CONFIGS[game];
  const spCfg = cfg.special;
  const effPrimaryLimit = primaryLimit ?? cfg.limit;
  const effSpecialLimit = specialLimit ?? spCfg?.limit ?? 1;
  const limits =
    primaryLimit != null || specialLimit != null
      ? { primary: effPrimaryLimit, special: effSpecialLimit }
      : undefined;
  const selection = parseGridSelection(game, value, limits);
  const primaryCount = selection.nums.length;
  const specialCount = selection.specials
    ? selection.specials.length
    : selection.special != null
      ? 1
      : 0;
  const totalCount = primaryCount + specialCount;
  const hasSelection = totalCount > 0 || !!value.trim();

  const handleToggle = (num: number, isSpecial = false) => {
    triggerBallHaptic();
    const next = toggleGridBall(game, selection, num, isSpecial, limits);
    onChange(formatGridSelection(game, next));
  };

  const handleClear = () => {
    onChange('');
  };

  const isGridFull =
    primaryCount >= effPrimaryLimit &&
    (!spCfg || specialCount >= effSpecialLimit);

  const handleFillMissing = () => {
    triggerBallHaptic();
    let nextNums = selection.nums;
    if (primaryCount < effPrimaryLimit) {
      for (let attempt = 0; attempt < 16; attempt++) {
        const cand = fillRandomMissing(game, selection.nums, effPrimaryLimit);
        nextNums = cand;
        if (!describeCrowdRisk(game, cand).isPopular) break;
      }
    }
    let nextSpecial = selection.special;
    let nextSpecials = selection.specials;
    if (spCfg && specialCount < effSpecialLimit) {
      const existingSp = selection.specials
        ? [...selection.specials]
        : selection.special != null
          ? [selection.special]
          : [];
      const spPool: number[] = [];
      for (let s = spCfg.min; s <= spCfg.max; s++) {
        if (!existingSp.includes(s)) spPool.push(s);
      }
      while (existingSp.length < effSpecialLimit && spPool.length > 0) {
        const pickIdx = Math.floor(Math.random() * spPool.length);
        existingSp.push(spPool.splice(pickIdx, 1)[0]);
      }
      existingSp.sort((a, b) => a - b);
      if (effSpecialLimit > 1) {
        nextSpecials = existingSp;
        nextSpecial = existingSp[0] ?? null;
      } else {
        nextSpecial = existingSp[0] ?? null;
        if (nextSpecials)
          nextSpecials = nextSpecial != null ? [nextSpecial] : [];
      }
    }
    const nextSelection = {
      ...selection,
      nums: nextNums,
      special: nextSpecial,
      specials: nextSpecials,
    };
    onChange(formatGridSelection(game, nextSelection));
  };

  const primaryNumbers = Array.from(
    { length: cfg.max - cfg.min + 1 },
    (_, i) => cfg.min + i,
  );
  const specialNumbers = spCfg
    ? Array.from({ length: spCfg.max - spCfg.min + 1 }, (_, i) => spCfg.min + i)
    : [];

  return (
    <div className={`number-grid ${className}`.trim()} data-game={game}>
      <div className="number-grid__bar">
        <span
          className={`number-grid__badge${primaryCount >= effPrimaryLimit ? ' is-full' : ''}`}
          role="status"
          aria-live="polite"
        >
          {game === 'lotto535' ? 'Số chính ' : 'Đã chọn '}
          <b>{`${primaryCount}/${effPrimaryLimit}`}</b> số
        </span>
        <div className="number-grid__actions">
          <button
            type="button"
            className="btn ghost sm"
            onClick={handleFillMissing}
            disabled={isGridFull}
            aria-label="Chọn ngẫu nhiên phần còn thiếu"
            title="Chọn ngẫu nhiên các số còn thiếu"
          >
            <Icon name="sparkles" size={14} />
            <span>Chọn ngẫu nhiên</span>
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={handleClear}
            disabled={!hasSelection}
            aria-label="Xóa các số đã chọn"
          >
            Xóa
          </button>
        </div>
      </div>

      {hasSelection && (
        <div className="number-grid__selected">
          <span className="number-grid__selected-label">Đang chọn:</span>
          <div className="number-grid__selected-chips">
            {selection.nums.map((n) => (
              <button
                type="button"
                key={`sel-${n}`}
                className="ball-chip is-selected"
                onClick={() => handleToggle(n, false)}
                title={`Chạm để bỏ số ${pad(n)}`}
                aria-label={`Bỏ chọn số ${pad(n)}`}
              >
                {pad(n)}
              </button>
            ))}
            {spCfg &&
              (
                selection.specials ??
                (selection.special != null ? [selection.special] : [])
              ).map((sp) => (
                <button
                  type="button"
                  key={`sel-sp-${sp}`}
                  className="ball-chip special is-selected"
                  onClick={() => handleToggle(sp, true)}
                  title={`Chạm để bỏ số đặc biệt ${pad(sp)}`}
                  aria-label={`Bỏ chọn số đặc biệt ${pad(sp)}`}
                >
                  <small>ĐB</small>
                  {pad(sp)}
                </button>
              ))}
          </div>
        </div>
      )}

      <fieldset className="number-grid__balls" aria-label={`Chọn số ${game}`}>
        {primaryNumbers.map((n) => {
          const isSel = selection.nums.includes(n);
          const canSelect = canSelectBall(game, selection, n, false, limits);
          return (
            <button
              type="button"
              key={n}
              className={`ball-chip${isSel ? ' is-selected' : ''}`}
              aria-pressed={isSel}
              aria-label={`Số ${pad(n)}`}
              disabled={!isSel && !canSelect}
              onClick={() => handleToggle(n, false)}
            >
              {pad(n)}
            </button>
          );
        })}
      </fieldset>

      {spCfg && (
        <div className="number-grid__sec">
          <div className="number-grid__bar">
            <span
              className={`number-grid__badge${specialCount >= effSpecialLimit ? ' is-full' : ''}`}
              role="status"
              aria-live="polite"
            >
              Số đặc biệt <b>{`${specialCount}/${effSpecialLimit}`}</b> số
            </span>
          </div>
          <fieldset
            className="number-grid__balls is-special"
            aria-label="Chọn số đặc biệt"
          >
            {specialNumbers.map((n) => {
              const isSel = selection.specials
                ? selection.specials.includes(n)
                : selection.special === n;
              const canSelect = canSelectBall(game, selection, n, true, limits);
              return (
                <button
                  type="button"
                  key={`sp-${n}`}
                  className={`ball-chip special${isSel ? ' is-selected' : ''}`}
                  aria-pressed={isSel}
                  disabled={!isSel && !canSelect}
                  onClick={() => handleToggle(n, true)}
                >
                  <span className="visually-hidden">Số đặc biệt </span>
                  <small aria-hidden="true">ĐB</small>
                  {pad(n)}
                </button>
              );
            })}
          </fieldset>
        </div>
      )}

      {showInput &&
        renderSyncFold(
          <div className="number-grid__sync">
            <div className="field">
              <div className="field__row">
                <label htmlFor="number-grid-sync-input">
                  Hoặc nhập / dán dãy số:
                </label>
                <button
                  type="button"
                  className="linkish"
                  onClick={async () => {
                    if (
                      typeof navigator === 'undefined' ||
                      !navigator.clipboard?.readText
                    )
                      return;
                    try {
                      const text = await navigator.clipboard.readText();
                      if (text?.trim()) onChange(text.trim());
                    } catch {}
                  }}
                  title="Dán từ bộ nhớ tạm"
                >
                  Dán
                </button>
              </div>
              <input
                id="number-grid-sync-input"
                className="input num"
                inputMode="numeric"
                value={value}
                placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)}
                aria-describedby={hintId}
              />
            </div>
            {hintId && (
              <span className="meta" id={hintId}>
                {PICK_HINT[game]}
              </span>
            )}
          </div>,
        )}
    </div>
  );
}
