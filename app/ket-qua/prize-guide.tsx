'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  type DataGame,
  describeBaoMode,
  fmtMoney,
  fmtTy,
  isSystemBetGame,
} from '@/lib/app';
import {
  afterTax,
  BINGO_SUM_MULT,
  PRIZES,
  SYSTEM_SIZES_6,
  type SystemGame,
  type SystemPick,
  settleSystemBet,
  TAX_FREE_THRESHOLD,
} from '@/lib/prizes';
import { GAMES } from '@/lib/schedule';
import { Icon } from '../icons';

export type DrawPrizeItem = {
  tier: string;
  winners?: number | null;
  value?: number | null;
};

const TIER_LABELS: Record<string, string> = {
  'J.pot': 'Jackpot',
  Jpot1: 'Jackpot 1',
  Jpot2: 'Jackpot 2',
  'G.1': 'Giải Nhất',
  'G.2': 'Giải Nhì',
  'G.3': 'Giải Ba',
  'G.4': 'Giải Tư',
  'G.5': 'Giải Năm',
  'G.6': 'Giải Sáu',
  KK: 'Khuyến khích',
  DB: 'Giải Đặc biệt',
  PDB: 'Giải Phụ Đặc biệt',
};

/** Maps raw crawler/Vietlott tier code into a human-readable Vietnamese prize tier label for each game. */
export function formatPrizeTierLabel(game: DataGame, tier: string): string {
  if (game === 'power655') {
    if (tier === 'J.pot') return 'Jackpot 1 (6/6)';
    if (tier === 'Jpot2') return 'Jackpot 2 (5/6 + ĐB)';
    if (tier === 'G.1') return 'Giải Nhất (5/6)';
    if (tier === 'G.2') return 'Giải Nhì (4/6)';
    if (tier === 'G.3') return 'Giải Ba (3/6)';
  }
  if (game === 'mega645') {
    if (tier === 'J.pot') return 'Jackpot (6/6)';
    if (tier === 'G.1') return 'Giải Nhất (5/6)';
    if (tier === 'G.2') return 'Giải Nhì (4/6)';
    if (tier === 'G.3') return 'Giải Ba (3/6)';
  }
  if (game === 'lotto535') {
    if (tier === 'J.pot') return 'Độc đắc (5 số + ĐB)';
    if (tier === 'G.1') return 'Giải Nhất (5 số)';
    if (tier === 'G.2') return 'Giải Nhì (4 số + ĐB)';
    if (tier === 'G.3') return 'Giải Ba (4 số)';
    if (tier === 'G.4') return 'Giải Tư (3 số + ĐB)';
    if (tier === 'G.5') return 'Giải Năm (3 số)';
    if (tier === 'KK') return 'Khuyến khích (trúng ĐB)';
  }
  return TIER_LABELS[tier] ?? tier;
}

/** Expandable per-draw prize distribution breakdown (winners & VND value per tier). */
export function DrawPrizes({
  game,
  prizes,
}: {
  game: DataGame;
  prizes?: DrawPrizeItem[] | null;
}) {
  if (!Array.isArray(prizes) || prizes.length === 0) return null;
  const hasJackpotWinner = prizes.some(
    (p) => (p.tier === 'J.pot' || p.tier === 'Jpot2') && (p.winners ?? 0) > 0,
  );
  const g1 = prizes.find((p) => p.tier === 'G.1')?.value ?? 0;
  const isSplitBoosted =
    game === 'lotto535' && typeof g1 === 'number' && g1 > PRIZES.lotto535['5'];

  return (
    <details className="more draw-prizes">
      <summary>Bảng giải</summary>
      {(hasJackpotWinner || isSplitBoosted) && (
        <p className="meta">
          {[
            hasJackpotWinner && 'Có người trúng Jackpot',
            isSplitBoosted && 'Kỳ chia giải',
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      <section
        className="scroll vf-table-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard access for scrollable prize table
        tabIndex={0}
        aria-label={`Bảng giải thưởng ${GAMES[game].name}`}
      >
        <table className="draw-prizes__tbl">
          <thead>
            <tr>
              <th scope="col">Hạng giải</th>
              <th scope="col" className="num">
                Số vé trúng
              </th>
              <th scope="col" className="num">
                Giá trị / giải
              </th>
            </tr>
          </thead>
          <tbody>
            {prizes.map((p) => (
              <tr
                key={`${p.tier}:${p.value ?? 'none'}`}
                className={
                  (p.tier === 'J.pot' || p.tier === 'Jpot2') &&
                  (p.winners ?? 0) > 0
                    ? 'is-jp-hit'
                    : undefined
                }
              >
                <th scope="row" className="full">
                  {formatPrizeTierLabel(game, p.tier)}
                </th>
                <td className="num" data-l="Số vé trúng">
                  {p.winners != null ? p.winners.toLocaleString('vi-VN') : '—'}
                </td>
                <td className="num" data-l="Giá trị / giải">
                  {p.value != null && p.value > 0 ? fmtMoney(p.value) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </details>
  );
}

type GuideRow = {
  tier: string;
  rule: string;
  value: string;
  taxNote: string;
};

function guideRowsFor(game: DataGame): GuideRow[] {
  const taxOf = (gross: number) => gross - afterTax(gross, true, '2026-07-02');
  if (game === 'power655') {
    return [
      {
        tier: 'Jackpot 1',
        rule: 'Trùng 6/6 số chính',
        value: 'Tích lũy từ 30 tỷ đ',
        taxNote: '10% phần vượt mức miễn thuế',
      },
      {
        tier: 'Jackpot 2',
        rule: 'Trùng 5/6 số chính + số ĐB',
        value: 'Tích lũy từ 3 tỷ đ',
        taxNote: '10% phần vượt mức miễn thuế',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5/6 số chính',
        value: fmtMoney(PRIZES.power655[5]),
        taxNote: `${fmtMoney(taxOf(PRIZES.power655[5]))} (10% phần vượt 20 tr)`,
      },
      {
        tier: 'Giải Nhì',
        rule: 'Trùng 4/6 số chính',
        value: fmtMoney(PRIZES.power655[4]),
        taxNote: 'Miễn thuế (0%)',
      },
      {
        tier: 'Giải Ba',
        rule: 'Trùng 3/6 số chính',
        value: fmtMoney(PRIZES.power655[3]),
        taxNote: 'Miễn thuế (0%)',
      },
    ];
  }
  if (game === 'mega645') {
    return [
      {
        tier: 'Jackpot',
        rule: 'Trùng 6/6 số',
        value: 'Tích lũy từ 12 tỷ đ',
        taxNote: '10% phần vượt mức miễn thuế',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5/6 số',
        value: fmtMoney(PRIZES.mega645[5]),
        taxNote: 'Miễn thuế (dưới mức chịu thuế)',
      },
      {
        tier: 'Giải Nhì',
        rule: 'Trùng 4/6 số',
        value: fmtMoney(PRIZES.mega645[4]),
        taxNote: 'Miễn thuế (0%)',
      },
      {
        tier: 'Giải Ba',
        rule: 'Trùng 3/6 số',
        value: fmtMoney(PRIZES.mega645[3]),
        taxNote: 'Miễn thuế (0%)',
      },
    ];
  }
  if (game === 'lotto535') {
    return [
      {
        tier: 'Độc đắc',
        rule: 'Trùng 5 số chính + 1 số ĐB',
        value: 'Tích lũy từ 6 tỷ đ (vượt 12 tỷ mở chia giải kỳ 21:00)',
        taxNote: '10% phần vượt mức miễn thuế',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5 số chính',
        value: fmtMoney(PRIZES.lotto535['5']),
        taxNote: 'Miễn thuế (hoặc 10% phần vượt khi chia giải)',
      },
      {
        tier: 'Giải Nhì',
        rule: 'Trùng 4 số chính + số ĐB',
        value: fmtMoney(PRIZES.lotto535['4s']),
        taxNote: 'Được cộng thêm quỹ chia giải',
      },
      {
        tier: 'Giải Ba',
        rule: 'Trùng 4 số chính',
        value: fmtMoney(PRIZES.lotto535['4']),
        taxNote: 'Được cộng thêm quỹ chia giải',
      },
      {
        tier: 'Giải Tư / Năm',
        rule: 'Trùng 3 số (+ ĐB)',
        value: `${fmtMoney(PRIZES.lotto535['3s'])} / ${fmtMoney(PRIZES.lotto535['3'])}`,
        taxNote: 'Được cộng thêm quỹ chia giải',
      },
      {
        tier: 'Khuyến khích',
        rule: 'Chỉ trùng số ĐB',
        value: fmtMoney(PRIZES.lotto535.kk),
        taxNote: 'Miễn thuế (0%)',
      },
    ];
  }
  if (game === 'max3d') {
    return [
      {
        tier: 'Max 3D · ĐB / G1 / G2 / G3',
        rule: 'Trùng bộ 3 số ở 20 dãy quay (vé 10.000 đ)',
        value: `${fmtMoney(PRIZES.max3d.DB)} / ${fmtMoney(PRIZES.max3d.G1)} / ${fmtMoney(PRIZES.max3d.G2)} / ${fmtMoney(PRIZES.max3d.G3)}`,
        taxNote: 'Miễn thuế nếu ≤ mức chịu thuế/vé',
      },
      {
        tier: 'Max 3D+ · Đặc biệt',
        rule: '2 bộ 3 số trùng cả 2 giải ĐB',
        value: fmtMoney(PRIZES.max3dplus.DB),
        taxNote: `${fmtMoney(taxOf(PRIZES.max3dplus.DB))} (10% phần vượt 20 tr)`,
      },
      {
        tier: 'Max 3D+ · G1 – G6',
        rule: 'Trùng 2 bộ ở G1–G3 hoặc trùng đơn lẻ ĐB/G1–G3',
        value: `${fmtMoney(PRIZES.max3dplus.G1)} xuống ${fmtMoney(PRIZES.max3dplus.G6)}`,
        taxNote: '10% phần vượt mức miễn thuế (nếu G1 40tr)',
      },
    ];
  }
  if (game === 'max3dpro') {
    return [
      {
        tier: 'Giải Đặc biệt',
        rule: 'Trùng 2 bộ 3 số đúng thứ tự giải ĐB',
        value: fmtMoney(PRIZES.max3dpro.DB),
        taxNote: `${fmtMoney(taxOf(PRIZES.max3dpro.DB))} (10% phần vượt 20 tr)`,
      },
      {
        tier: 'Phụ Đặc biệt',
        rule: 'Trùng 2 bộ 3 số ngược thứ tự giải ĐB',
        value: fmtMoney(PRIZES.max3dpro.PDB),
        taxNote: `${fmtMoney(taxOf(PRIZES.max3dpro.PDB))} (10% phần vượt 20 tr)`,
      },
      {
        tier: 'G1 / G2 / G3 / G4',
        rule: '2 bộ trùng cùng hạng giải',
        value: `${fmtMoney(PRIZES.max3dpro.G1)} / ${fmtMoney(PRIZES.max3dpro.G2)} / ${fmtMoney(PRIZES.max3dpro.G3)} / ${fmtMoney(PRIZES.max3dpro.G4)}`,
        taxNote: `G1 nộp ${fmtMoney(taxOf(PRIZES.max3dpro.G1))} (10% phần vượt 20 tr)`,
      },
      {
        tier: 'Giải Năm / Sáu',
        rule: 'Trùng đơn lẻ 1 bộ ở ĐB hoặc G1–G3',
        value: `${fmtMoney(PRIZES.max3dpro.G5)} / ${fmtMoney(PRIZES.max3dpro.G6)}`,
        taxNote: 'Miễn thuế (0%)',
      },
    ];
  }
  return [
    {
      tier: 'Cược 1 số (1–6)',
      rule: 'Xuất hiện 1 / 2 / 3 lần (mỗi 10.000 đ)',
      value: '12.000 / 20.000 / 30.000 đ',
      taxNote: 'Miễn thuế nếu ≤ mức chịu thuế/vé',
    },
    {
      tier: '2 / 3 số trùng',
      rule: 'Về đúng 2 hoặc cả 3 số giống nhau',
      value: '75.000 đ / 1.200.000 đ',
      taxNote: 'Miễn thuế nếu ≤ mức chịu thuế/vé',
    },
    {
      tier: '3 số bất kỳ (111–666)',
      rule: 'Cả 3 viên ra cùng 1 số bất kỳ',
      value: '200.000 đ',
      taxNote: 'Miễn thuế (0%)',
    },
    {
      tier: 'Cộng tổng (3–18)',
      rule: 'Trùng tổng 3 số',
      value: `Gấp ${BINGO_SUM_MULT[10]}× đến ${BINGO_SUM_MULT[3]}× tiền cược`,
      taxNote: 'Miễn thuế nếu ≤ mức chịu thuế/vé',
    },
    {
      tier: 'Lớn / Hòa / Nhỏ',
      rule: 'Nhỏ (3–9) / Hòa (10–11) / Lớn (12–18), trừ bộ ba',
      value: '15.000 đ (Hòa 20.000 đ)',
      taxNote: 'Miễn thuế (0%)',
    },
  ];
}

export const TAX_PRESETS = [
  { label: '40 triệu', value: 40_000_000 },
  { label: '100 triệu', value: 100_000_000 },
  { label: '1 tỷ', value: 1_000_000_000 },
  { label: '2 tỷ', value: 2_000_000_000 },
  { label: '12 tỷ', value: 12_000_000_000 },
  { label: '30 tỷ', value: 30_000_000_000 },
] as const;

/** Interactive personal income tax (TNCN) calculator under Law 109/2025/QH15. */
export function PrizeTaxCalculator({
  defaultGross = 40_000_000,
  jackpot = null,
}: {
  defaultGross?: number;
  jackpot?: number | null;
}) {
  const [gross, setGross] = useState<number>(defaultGross);
  const [splitCount, setSplitCount] = useState<number>(1);
  const [inputValue, setInputValue] = useState<string>(
    defaultGross > 0 ? defaultGross.toLocaleString('vi-VN') : '',
  );

  const handleGrossChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) {
      setGross(0);
      setInputValue('');
      return;
    }
    const val = Math.min(Number(raw), 10_000_000_000_000);
    setGross(val);
    setInputValue(val.toLocaleString('vi-VN'));
  };

  const selectPreset = (val: number) => {
    setGross(val);
    setInputValue(val.toLocaleString('vi-VN'));
  };

  const perWinnerGross = Math.floor(gross / splitCount);
  const exempt = Math.min(perWinnerGross, TAX_FREE_THRESHOLD);
  const taxable = Math.max(0, perWinnerGross - TAX_FREE_THRESHOLD);
  const net = afterTax(perWinnerGross, true);
  const tax = perWinnerGross - net;

  return (
    <section
      className="prize-tax-calc"
      aria-label="Máy tính thuế TNCN trúng thưởng"
    >
      <div className="prize-tax-calc__head">
        <h3 className="prize-tax-calc__title">
          Tính thuế thu nhập cá nhân (TNCN)
        </h3>
        <span className="tag">Luật 109/2025/QH15</span>
      </div>
      <p className="meta">
        Thuế suất 10% áp dụng cho phần tiền thưởng vượt mức miễn thuế theo luật
        trên mỗi vé trúng thưởng.
      </p>

      <div className="prize-tax-calc__controls">
        <label className="field">
          <span>Tiền trúng trước thuế</span>
          <div className="prize-tax-calc__input-wrap">
            <input
              type="text"
              inputMode="numeric"
              className="input prize-tax-calc__input num"
              value={inputValue}
              onChange={handleGrossChange}
              placeholder="40.000.000"
              aria-label="Tiền trúng thưởng"
            />
            <span className="prize-tax-calc__unit">đ</span>
          </div>
          <span className="meta">
            Gõ trực tiếp số tiền đồng hoặc chọn mức giải nhanh.
          </span>
        </label>

        <div className="prize-tax-calc__presets">
          <span className="meta">Mức giải nhanh:</span>
          <fieldset className="chips" aria-label="Mức tiền trúng nhanh">
            {jackpot != null && jackpot > 0 && (
              <button
                type="button"
                aria-pressed={gross === jackpot}
                onClick={() => selectPreset(jackpot)}
              >
                Jackpot hiện tại ({fmtTy(jackpot)})
              </button>
            )}
            {TAX_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                aria-pressed={gross === p.value}
                onClick={() => selectPreset(p.value)}
              >
                {p.label}
              </button>
            ))}
          </fieldset>
        </div>

        <div className="prize-tax-calc__presets">
          <span className="meta">Số người cùng trúng giải:</span>
          <fieldset className="chips" aria-label="Số người cùng trúng">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={splitCount === n}
                onClick={() => setSplitCount(n)}
              >
                {n === 1 ? '1 người (trọn giải)' : `${n} người`}
              </button>
            ))}
          </fieldset>
        </div>
      </div>

      <div className="prize-tax-calc__card">
        <div className="prize-tax-calc__row">
          <span className="prize-tax-calc__label">Tổng giải trước thuế:</span>
          <b className="num prize-tax-calc__val">{fmtMoney(gross)}</b>
        </div>
        {splitCount > 1 && (
          <div className="prize-tax-calc__row">
            <span className="prize-tax-calc__label">
              Mỗi người trước thuế (chia {splitCount}):
            </span>
            <b className="num prize-tax-calc__val">
              {fmtMoney(perWinnerGross)}
            </b>
          </div>
        )}
        <div className="prize-tax-calc__row">
          <span className="prize-tax-calc__label">
            Phần miễn thuế (theo luật):
          </span>
          <span className="num prize-tax-calc__val text-muted">
            {exempt > 0 ? `− ${fmtMoney(exempt)}` : '0 đ'}
          </span>
        </div>
        <div className="prize-tax-calc__row">
          <span className="prize-tax-calc__label">Thu nhập tính thuế:</span>
          <span className="num prize-tax-calc__val">{fmtMoney(taxable)}</span>
        </div>
        <div className="prize-tax-calc__row prize-tax-calc__tax-row">
          <span className="prize-tax-calc__label">Khấu trừ thuế (10%):</span>
          <b
            className={`num prize-tax-calc__val ${
              tax > 0 ? 'prize-tax-calc__tax-amt' : 'prize-tax-calc__tax-free'
            }`}
          >
            {tax > 0 ? `− ${fmtMoney(tax)}` : '0 đ (Miễn thuế)'}
          </b>
        </div>
        <div className="prize-tax-calc__divider" />
        <div className="prize-tax-calc__row prize-tax-calc__net-row">
          <div>
            <span className="prize-tax-calc__net-title">
              Thực nhận sau thuế:
            </span>
            <p className="meta prize-tax-calc__net-hint">
              {tax > 0
                ? 'Đã khấu trừ 10% phần vượt mức miễn thuế'
                : 'Nhận trọn tiền thưởng, không phải nộp thuế'}
            </p>
          </div>
          <b className="num prize-tax-calc__net-val">
            {inputValue.trim() ? fmtMoney(net) : 'Nhập số tiền để tính'}
          </b>
        </div>
      </div>
    </section>
  );
}

/** Generates a synthetic SystemPick and draw result array to settle a simulated Bao ticket scenario. */
export function createSyntheticSystemScenario(
  game: SystemGame,
  params: {
    baoSize?: number;
    lottoMainCount?: number;
    lottoSpecialCount?: number;
    matchedMain: number;
    matchedBonus?: boolean;
    matchedSpecial?: boolean;
  },
): { sp: SystemPick; draw: (number | string)[] } {
  if (game === 'power655' || game === 'mega645') {
    const bao = params.baoSize ?? 7;
    const nums = Array.from({ length: bao }, (_, i) => i + 1);
    const maxMain = bao === 5 ? 5 : 6;
    const m = Math.max(0, Math.min(params.matchedMain, maxMain));
    const maxBall = game === 'power655' ? 55 : 45;

    // Draw has 6 main numbers: m from nums (1..m), and (6 - m) outside nums from maxBall downwards
    const outsideBalls: number[] = [];
    for (let x = maxBall; x > bao && outsideBalls.length < 6 - m; x--) {
      outsideBalls.push(x);
    }
    const matchedBalls = Array.from({ length: m }, (_, i) => i + 1);
    const mainDraw = [...matchedBalls, ...outsideBalls].sort((a, b) => a - b);

    if (game === 'mega645') {
      return {
        sp: { game: 'mega645', bao, nums },
        draw: mainDraw,
      };
    }

    // Power 6/55 bonus ball (draw[6])
    let bonusBall: number;
    const wantsBonus = Boolean(params.matchedBonus);
    if (bao === 5) {
      if (m === 5) {
        // All 5 picked balls are main balls. Bonus ball is outside nums and mainDraw.
        bonusBall = maxBall;
        while (mainDraw.includes(bonusBall) || nums.includes(bonusBall)) {
          bonusBall--;
        }
      } else if (wantsBonus) {
        bonusBall = nums[nums.length - 1];
      } else {
        bonusBall = maxBall;
        while (mainDraw.includes(bonusBall) || nums.includes(bonusBall)) {
          bonusBall--;
        }
      }
    } else {
      if (wantsBonus) {
        bonusBall = nums[nums.length - 1];
      } else {
        bonusBall = maxBall;
        while (mainDraw.includes(bonusBall) || nums.includes(bonusBall)) {
          bonusBall--;
        }
      }
    }

    return {
      sp: { game: 'power655', bao, nums },
      draw: [...mainDraw, bonusBall],
    };
  }

  // Lotto 5/35
  const k = params.lottoMainCount ?? 7;
  const s = params.lottoSpecialCount ?? 1;
  const nums = Array.from({ length: k }, (_, i) => i + 1);
  const specials = Array.from({ length: s }, (_, i) => i + 1);
  const m = Math.max(0, Math.min(params.matchedMain, Math.min(k, 5)));

  const matchedBalls = Array.from({ length: m }, (_, i) => i + 1);
  const outsideBalls: number[] = [];
  for (let x = 35; x > k && outsideBalls.length < 5 - m; x--) {
    outsideBalls.push(x);
  }
  const mainDraw = [...matchedBalls, ...outsideBalls].sort((a, b) => a - b);

  let drawnSpecial = 35;
  while (specials.includes(drawnSpecial)) {
    drawnSpecial--;
  }
  if (params.matchedSpecial) {
    drawnSpecial = specials[0];
  }

  return {
    sp: { game: 'lotto535', nums, specials },
    draw: [...mainDraw, drawnSpecial],
  };
}

/** Interactive Bao Ticket Stacked Prize Calculator (Vé Bao). */
export function SystemPrizeCalculator({
  initialGame,
  className,
  showHeading = true,
}: {
  initialGame?: DataGame;
  className?: string;
  showHeading?: boolean;
}) {
  const defaultSysGame: SystemGame =
    initialGame && isSystemBetGame(initialGame) ? initialGame : 'power655';

  const [activeGame, setActiveGame] = useState<SystemGame>(defaultSysGame);
  const [baoSize, setBaoSize] = useState<number>(7);
  const [lottoMainCount, setLottoMainCount] = useState<number>(7);
  const [lottoSpecialCount, setLottoSpecialCount] = useState<number>(1);
  const [matchedMain, setMatchedMain] = useState<number>(5);
  const [matchedBonus, setMatchedBonus] = useState<boolean>(false);
  const [matchedSpecial, setMatchedSpecial] = useState<boolean>(false);

  useEffect(() => {
    if (initialGame && isSystemBetGame(initialGame)) {
      setActiveGame(initialGame);
    }
  }, [initialGame]);

  // Switch game handler
  const handleGameChange = (g: SystemGame) => {
    setActiveGame(g);
    if (g === 'lotto535') {
      setLottoMainCount(7);
      setLottoSpecialCount(1);
      setMatchedMain(4);
      setMatchedSpecial(true);
    } else {
      setBaoSize(7);
      setMatchedMain(5);
      setMatchedBonus(false);
    }
  };

  // Bao size change handler
  const handleBaoSizeChange = (b: number) => {
    setBaoSize(b);
    const maxM = b === 5 ? 5 : 6;
    if (matchedMain > maxM) setMatchedMain(maxM);
  };

  // Calculate settlement via synthetic scenario
  const scenario = useMemo(() => {
    return createSyntheticSystemScenario(activeGame, {
      baoSize,
      lottoMainCount,
      lottoSpecialCount,
      matchedMain,
      matchedBonus,
      matchedSpecial,
    });
  }, [
    activeGame,
    baoSize,
    lottoMainCount,
    lottoSpecialCount,
    matchedMain,
    matchedBonus,
    matchedSpecial,
  ]);

  const settlement = useMemo(() => {
    return settleSystemBet(scenario.sp, scenario.draw);
  }, [scenario]);

  const cost = settlement.stake;
  const gross = settlement.knownGross;
  const net = afterTax(gross, true);
  const tax = gross - net;
  const profit = net - cost;
  const maxMainAvailable =
    activeGame === 'lotto535' ? 5 : baoSize === 5 ? 5 : 6;

  return (
    <section
      className={`system-prize-calc ${className ?? ''}`}
      aria-label="Máy tính thưởng ăn chồng Vé Bao"
    >
      <div className="system-prize-calc__head">
        <div>
          {showHeading && (
            <h3 className="system-prize-calc__title">
              Máy tính thưởng ăn chồng Vé Bao
            </h3>
          )}
          <p className="meta" style={{ margin: showHeading ? '2px 0 0' : 0 }}>
            Mô phỏng cơ cấu trả thưởng nhiều tầng khi chơi Vé Bao theo chuẩn
            Vietlott
          </p>
        </div>
        <span className="tag">{settlement.label}</span>
      </div>

      <div className="system-prize-calc__controls">
        {/* Game selector */}
        <div className="system-prize-calc__group">
          <span className="system-prize-calc__group-label">
            Chọn hình thức:
          </span>
          <fieldset className="chips" aria-label="Chọn loại xổ số Bao">
            <button
              type="button"
              aria-pressed={activeGame === 'power655'}
              onClick={() => handleGameChange('power655')}
            >
              Power 6/55
            </button>
            <button
              type="button"
              aria-pressed={activeGame === 'mega645'}
              onClick={() => handleGameChange('mega645')}
            >
              Mega 6/45
            </button>
            <button
              type="button"
              aria-pressed={activeGame === 'lotto535'}
              onClick={() => handleGameChange('lotto535')}
            >
              Lotto 5/35
            </button>
          </fieldset>
        </div>

        {/* Bao Size selection */}
        {activeGame !== 'lotto535' ? (
          <div className="system-prize-calc__group">
            <span className="system-prize-calc__group-label">
              Chọn loại Bao (
              {activeGame === 'power655' ? 'Power 6/55' : 'Mega 6/45'}):
            </span>
            <fieldset className="chips" aria-label="Chọn kích thước Bao">
              {SYSTEM_SIZES_6.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={baoSize === s}
                  onClick={() => handleBaoSizeChange(s)}
                >
                  Bao {s}
                </button>
              ))}
            </fieldset>
            <p className="meta bao-mode-hint">
              {describeBaoMode(activeGame, baoSize)}
            </p>
          </div>
        ) : (
          <div className="system-prize-calc__group">
            <span className="system-prize-calc__group-label">
              Cấu hình Bao Lotto 5/35:
            </span>
            <fieldset className="chips" aria-label="Loại Bao Lotto 5/35">
              {[
                { k: 6, s: 1, label: 'Bao 6' },
                { k: 7, s: 1, label: 'Bao 7' },
                { k: 8, s: 1, label: 'Bao 8' },
                { k: 9, s: 1, label: 'Bao 9' },
                { k: 10, s: 1, label: 'Bao 10' },
                { k: 5, s: 2, label: 'Bao ĐB 2' },
                { k: 5, s: 4, label: 'Bao ĐB 4' },
                { k: 5, s: 10, label: 'Bao ĐB 10' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={
                    lottoMainCount === preset.k &&
                    lottoSpecialCount === preset.s
                  }
                  onClick={() => {
                    setLottoMainCount(preset.k);
                    setLottoSpecialCount(preset.s);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </fieldset>
            <p className="meta bao-mode-hint">
              {describeBaoMode(
                'lotto535',
                lottoMainCount === 5 ? 'db' : lottoMainCount,
                lottoSpecialCount,
              )}
            </p>
          </div>
        )}

        {/* Matched numbers selector */}
        <div className="system-prize-calc__group">
          <span className="system-prize-calc__group-label">
            Số lượng số chính trùng khớp ({matchedMain} số):
          </span>
          <fieldset className="chips" aria-label="Số bóng trùng khớp">
            {Array.from({ length: maxMainAvailable + 1 }, (_, i) => i).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  className="system-prize-calc__ball-btn"
                  aria-pressed={matchedMain === m}
                  onClick={() => setMatchedMain(m)}
                >
                  {m}
                </button>
              ),
            )}
          </fieldset>
        </div>

        {/* Bonus / Special toggle */}
        {activeGame === 'power655' && (
          <div className="system-prize-calc__group">
            <label className="system-prize-calc__toggle">
              <input
                type="checkbox"
                checked={
                  matchedMain >= 5 &&
                  (matchedBonus || (baoSize === 5 && matchedMain === 5))
                }
                disabled={
                  matchedMain < 5 || (baoSize === 5 && matchedMain === 5)
                }
                onChange={(e) => setMatchedBonus(e.target.checked)}
              />
              <span>
                Trúng thêm bóng đặc biệt săn Jackpot 2
                {baoSize === 5 &&
                  matchedMain === 5 &&
                  ' (tự động có trong 50 bộ của Bao 5)'}
              </span>
            </label>
            {matchedMain < 5 && (
              <p className="meta">
                Số phụ chỉ tính thêm Jackpot 2 khi trùng từ 5 số chính trở lên.
              </p>
            )}
          </div>
        )}

        {activeGame === 'lotto535' && (
          <div className="system-prize-calc__group">
            <label className="system-prize-calc__toggle">
              <input
                type="checkbox"
                checked={matchedSpecial}
                onChange={(e) => setMatchedSpecial(e.target.checked)}
              />
              <span>Trúng số đặc biệt ĐB</span>
            </label>
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="system-prize-calc__kpis">
        <div className="system-prize-calc__kpi">
          <span className="system-prize-calc__kpi-label">Tiền mua vé</span>
          <b className="num system-prize-calc__kpi-val">{fmtMoney(cost)}</b>
          <span className="system-prize-calc__kpi-sub">
            {settlement.combinations.toLocaleString('vi-VN')} bộ số
          </span>
        </div>
        <div className="system-prize-calc__kpi">
          <span className="system-prize-calc__kpi-label">Số bộ trúng</span>
          <b className="num system-prize-calc__kpi-val">
            {settlement.wonCombinations.toLocaleString('vi-VN')} /{' '}
            {settlement.combinations.toLocaleString('vi-VN')}
          </b>
          <span className="system-prize-calc__kpi-sub">
            Trong tổng số bộ ghép
          </span>
        </div>
        <div className="system-prize-calc__kpi">
          <span className="system-prize-calc__kpi-label">Tổng thưởng gộp</span>
          <b className="num system-prize-calc__kpi-val">
            {fmtMoney(gross)}
            {settlement.hasUnresolvedJackpot && ' + JP'}
          </b>
          <span className="system-prize-calc__kpi-sub">
            {tax > 0 ? `Thuế: −${fmtMoney(tax)}` : 'Miễn thuế TNCN'}
          </span>
        </div>
        <div className="system-prize-calc__kpi">
          <span className="system-prize-calc__kpi-label">Lời hoặc lỗ</span>
          <b
            className={`num system-prize-calc__kpi-val ${
              profit > 0 ? 'positive' : profit < 0 ? 'negative' : ''
            }`}
          >
            {profit > 0 ? `+${fmtMoney(profit)}` : fmtMoney(profit)}
            {settlement.hasUnresolvedJackpot && ' + JP'}
          </b>
          <span className="system-prize-calc__kpi-sub">
            {profit > 0
              ? 'Sau khi trừ tiền vé và thuế'
              : profit < 0
                ? 'Chưa bù đủ tiền mua vé'
                : 'Hòa vốn tiền vé'}
          </span>
        </div>
      </div>

      {/* Stacking Breakdown Table */}
      {settlement.tiers.length > 0 ? (
        <section
          className="vf-table-scroll"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable prize breakdown
          tabIndex={0}
          aria-label="Bảng chi tiết giải thưởng ăn chồng"
        >
          <table className="system-prize-calc__table">
            <thead>
              <tr>
                <th scope="col">Hạng giải</th>
                <th scope="col">Số giải trúng</th>
                <th scope="col">Đơn giá / giải</th>
                <th scope="col">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {settlement.tiers.map((t) => (
                <tr
                  key={t.label}
                  className={
                    t.label.includes('Jackpot') || t.label.includes('Độc đắc')
                      ? 'is-jp'
                      : undefined
                  }
                >
                  <th scope="row" className="full">
                    {t.label}
                  </th>
                  <td data-l="Số giải trúng">
                    {t.count.toLocaleString('vi-VN')} giải
                  </td>
                  <td className="num" data-l="Đơn giá / giải">
                    {t.unitAmount != null
                      ? fmtMoney(t.unitAmount)
                      : 'Tích lũy (Jackpot)'}
                  </td>
                  <td className="num" data-l="Thành tiền">
                    {t.subtotal != null ? fmtMoney(t.subtotal) : 'Chưa chốt JP'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>
                  <b>Tổng cộng: {settlement.wonCombinations} giải trúng</b>
                </td>
                <td colSpan={2} className="num">
                  <b>
                    {fmtMoney(gross)}
                    {settlement.hasUnresolvedJackpot && ' + Jackpot'}
                  </b>
                </td>
              </tr>
              {tax > 0 && (
                <tr>
                  <td colSpan={2} style={{ color: 'var(--color-muted)' }}>
                    Khấu trừ thuế theo luật (10% phần vượt mức miễn thuế)
                  </td>
                  <td
                    colSpan={2}
                    className="num"
                    style={{
                      color: 'var(--color-error)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    −{fmtMoney(tax)}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan={2}>
                  <b>Thực nhận sau thuế:</b>
                </td>
                <td
                  colSpan={2}
                  className="num"
                  style={{
                    color: 'var(--color-success)',
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  <b>
                    {fmtMoney(net)}
                    {settlement.hasUnresolvedJackpot && ' + Jackpot'}
                  </b>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      ) : (
        <p className="meta" style={{ textAlign: 'center', padding: '12px' }}>
          Với số bóng trùng này, vé chưa đạt giải thưởng nào. Hãy tăng số bóng
          trùng ở bảng chọn trên.
        </p>
      )}

      {/* Explanatory callout */}
      <p className="system-prize-calc__note">
        <Icon name="sparkles" size={14} />{' '}
        <span>
          <b>Vì sao một vé Bao trúng nhiều giải cùng lúc:</b> Mỗi vé Bao tương
          đương nhiều bộ vé đơn gộp lại trên cùng tờ vé, nên khi trùng các số
          chính thì mọi bộ vé đơn đạt điều kiện giải Nhất, Nhì, Ba đều được cộng
          dồn tiền thưởng.
        </span>
      </p>
    </section>
  );
}

/** Collapsible official prize tiers & PIT Law 109/2025/QH15 tax guide for the active game. */
export function PrizeGuide({
  game,
  jackpot = null,
  standalone = false,
  open,
}: {
  game: DataGame;
  jackpot?: number | null;
  standalone?: boolean;
  open?: boolean;
}) {
  const rows = guideRowsFor(game);
  const body = (
    <div className="prize-guide__body">
      <p className="meta">
        {GAMES[game].name}
        {game === 'max3d' ? ' và Max 3D+' : ''}, vé 10.000 đ.
      </p>
      <section
        className="vf-table-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard access for scrollable prize table
        tabIndex={0}
        aria-label="Bảng cơ cấu giải thưởng"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Hạng giải</th>
              <th scope="col">Điều kiện trúng</th>
              <th scope="col">Tiền thưởng</th>
              <th scope="col">Thuế</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.tier}>
                <th scope="row" className="full">
                  {r.tier}
                </th>
                <td data-l="Điều kiện trúng">{r.rule}</td>
                <td className="num" data-l="Tiền thưởng">
                  {r.value}
                </td>
                <td data-l="Thuế">{r.taxNote}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Feature 11: Interactive TNCN Tax Calculator */}
      <PrizeTaxCalculator jackpot={jackpot} />

      {/* Feature 12: Interactive Bao Stacked Prize Calculator (folded on mobile by default) */}
      <details className="more fold-sec bao-calc-fold">
        <summary>
          <h3>Máy tính thưởng ăn chồng Vé Bao</h3>
          <span className="meta">Bao 5–18</span>
        </summary>
        <SystemPrizeCalculator initialGame={game} showHeading={false} />
      </details>

      <p className="meta prize-guide__tax">
        Theo Luật 109/2025/QH15, từ 01/07/2026 mỗi vé trúng được miễn thuế{' '}
        <b className="num">{fmtMoney(TAX_FREE_THRESHOLD)}</b> đầu, phần vượt nộp
        10%. Các kỳ trước đó miễn 10.000.000 đ đầu. Ví dụ giải{' '}
        <b className="num">40.000.000 đ</b> vượt 20.000.000 đ nên nộp{' '}
        <b className="num">2.000.000 đ</b>, thực nhận{' '}
        <b className="num">38.000.000 đ</b>.
      </p>
    </div>
  );
  if (standalone) {
    return (
      <section
        className="section prize-guide prize-guide--standalone"
        aria-labelledby="prize-guide-h"
      >
        <h2 id="prize-guide-h">Giải thưởng và thuế</h2>
        {body}
      </section>
    );
  }
  return (
    <details className="more fold-sec prize-guide" open={open}>
      <summary>
        <h2>Giải thưởng và thuế</h2>
      </summary>
      {body}
    </details>
  );
}
