'use client';
import { type DataGame, fmtMoney } from '@/lib/app';
import {
  afterTax,
  BINGO_SUM_MULT,
  PRIZES,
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
  'J.pot': 'Jackpot / Độc đắc',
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
      <summary>
        Xem bảng giải thưởng
        {hasJackpotWinner && (
          <span className="draw-prizes__jp">
            <Icon name="sparkles" size={14} />
            Có người trúng Jackpot
          </span>
        )}
        {isSplitBoosted ? ' · Kỳ chia giải' : ''}
      </summary>
      <section
        className="scroll"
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
  if (game === 'power655') {
    return [
      {
        tier: 'Jackpot 1',
        rule: 'Trùng 6/6 số chính',
        value: 'Tích lũy từ 30 tỷ đ',
        taxNote: '10% phần vượt 20 triệu',
      },
      {
        tier: 'Jackpot 2',
        rule: 'Trùng 5/6 số chính + số ĐB',
        value: 'Tích lũy từ 3 tỷ đ',
        taxNote: '10% phần vượt 20 triệu',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5/6 số chính',
        value: fmtMoney(PRIZES.power655[5]),
        taxNote: `Thực nhận ${fmtMoney(afterTax(PRIZES.power655[5], true, '2026-07-02'))}`,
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
        taxNote: '10% phần vượt 20 triệu',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5/6 số',
        value: fmtMoney(PRIZES.mega645[5]),
        taxNote: 'Miễn thuế (dưới 20 triệu)',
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
        taxNote: '10% phần vượt 20 triệu',
      },
      {
        tier: 'Giải Nhất',
        rule: 'Trùng 5 số chính',
        value: fmtMoney(PRIZES.lotto535['5']),
        taxNote: 'Miễn thuế (hoặc 10% > 20tr khi chia giải)',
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
        rule: 'Trùng bộ 3 số ở 20 dãy quay (giá 10k)',
        value: `${fmtMoney(PRIZES.max3d.DB)} / ${fmtMoney(PRIZES.max3d.G1)} / ${fmtMoney(PRIZES.max3d.G2)} / ${fmtMoney(PRIZES.max3d.G3)}`,
        taxNote: 'Miễn thuế nếu ≤ 20 triệu/vé',
      },
      {
        tier: 'Max 3D+ · Đặc biệt',
        rule: '2 bộ 3 số trùng cả 2 giải ĐB',
        value: fmtMoney(PRIZES.max3dplus.DB),
        taxNote: `Thực nhận ${fmtMoney(afterTax(PRIZES.max3dplus.DB, true, '2026-07-02'))}`,
      },
      {
        tier: 'Max 3D+ · G1 – G6',
        rule: 'Trùng 2 bộ ở G1–G3 hoặc trùng đơn lẻ ĐB/G1–G3',
        value: `${fmtMoney(PRIZES.max3dplus.G1)} xuống ${fmtMoney(PRIZES.max3dplus.G6)}`,
        taxNote: '10% phần vượt 20 triệu (nếu G1 40tr)',
      },
    ];
  }
  if (game === 'max3dpro') {
    return [
      {
        tier: 'Giải Đặc biệt',
        rule: 'Trùng 2 bộ 3 số đúng thứ tự giải ĐB',
        value: fmtMoney(PRIZES.max3dpro.DB),
        taxNote: `Thực nhận ${fmtMoney(afterTax(PRIZES.max3dpro.DB, true, '2026-07-02'))}`,
      },
      {
        tier: 'Phụ Đặc biệt',
        rule: 'Trùng 2 bộ 3 số ngược thứ tự giải ĐB',
        value: fmtMoney(PRIZES.max3dpro.PDB),
        taxNote: `Thực nhận ${fmtMoney(afterTax(PRIZES.max3dpro.PDB, true, '2026-07-02'))}`,
      },
      {
        tier: 'G1 / G2 / G3 / G4',
        rule: '2 bộ trùng cùng hạng giải',
        value: `${fmtMoney(PRIZES.max3dpro.G1)} / ${fmtMoney(PRIZES.max3dpro.G2)} / ${fmtMoney(PRIZES.max3dpro.G3)} / ${fmtMoney(PRIZES.max3dpro.G4)}`,
        taxNote: 'G1 thực nhận 29.000.000 đ',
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
      rule: 'Xuất hiện 1 / 2 / 3 lần (mỗi 10k)',
      value: '12.000 / 20.000 / 30.000 đ',
      taxNote: 'Miễn thuế nếu ≤ 20 triệu/vé',
    },
    {
      tier: '2 / 3 số trùng',
      rule: 'Về đúng 2 hoặc cả 3 số giống nhau',
      value: '75.000 đ / 1.200.000 đ',
      taxNote: 'Miễn thuế nếu ≤ 20 triệu/vé',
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
      taxNote: 'Miễn thuế nếu ≤ 20 triệu/vé',
    },
    {
      tier: 'Lớn / Hòa / Nhỏ',
      rule: 'Nhỏ (3–9) / Hòa (10–11) / Lớn (12–18), trừ bộ ba',
      value: '15.000 đ (Hòa 20.000 đ)',
      taxNote: 'Miễn thuế (0%)',
    },
  ];
}

/** Collapsible official prize tiers & PIT Law 109/2025/QH15 tax guide for the active game. */
export function PrizeGuide({ game }: { game: DataGame }) {
  const rows = guideRowsFor(game);
  return (
    <details className="more fold-sec prize-guide">
      <summary>
        <h2>
          Cơ cấu giải thưởng & Cách tính thuế ({GAMES[game].name}
          {game === 'max3d' ? ' / 3D+' : ''})
        </h2>
      </summary>
      <div className="prize-guide__body">
        <div className="fold">
          <table>
            <thead>
              <tr>
                <th scope="col">Hạng giải</th>
                <th scope="col">Điều kiện trúng</th>
                <th scope="col">Giá trị (vé 10.000 đ)</th>
                <th scope="col">Thuế TNCN dự kiến</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tier}>
                  <th scope="row" className="full">
                    {r.tier}
                  </th>
                  <td data-l="Điều kiện trúng">{r.rule}</td>
                  <td className="num" data-l="Giá trị (vé 10.000 đ)">
                    {r.value}
                  </td>
                  <td data-l="Thuế TNCN dự kiến">{r.taxNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prize-guide__tax">
          <p className="meta">
            <b>Quy tắc tính thuế TNCN (Luật 109/2025/QH15):</b> Từ ngày{' '}
            <b>01/07/2026</b>, phần giá trị giải thưởng đến{' '}
            <b className="num">{fmtMoney(TAX_FREE_THRESHOLD)}</b> trên mỗi vé
            được miễn thuế; chỉ tính <b>10% trên phần vượt quá 20.000.000 đ</b>{' '}
            (các kỳ trước 01/07/2026 áp dụng ngưỡng 10.000.000 đ). Ví dụ: trúng
            Giải Nhất Power 6/55 trị giá <b className="num">40.000.000 đ</b> sẽ
            đóng thuế <b className="num">2.000.000 đ</b> (10% × 20 triệu vượt
            ngưỡng) và thực nhận <b className="num">38.000.000 đ</b>.
          </p>
        </div>
      </div>
    </details>
  );
}
