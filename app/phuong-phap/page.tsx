'use client';
import { useEffect, useState } from 'react';
import {
  climbs,
  fmtMoney,
  fmtTy,
  fmtVN,
  jackpotsAt,
  supabase,
} from '@/lib/app';
import type { CrowdAuditReport, Result } from '@/lib/methods';
import {
  breakEven,
  expectedReturn,
  gameJackpotEntry,
  type Market,
  returnFloor,
} from '@/lib/planner';
import { GAMES } from '@/lib/schedule';
import { TYPICAL_1Y_MEDIAN, TYPICAL_1Y_SPLIT_MEDIAN } from '@/lib/simulate';
import { BackLink } from '../back-link';
import { FreshnessBadge } from '../freshness';
import { useCtx } from '../hooks';
import { Icon } from '../icons';
import { per10k, ReturnBars } from '../returns';

const MEDIANS: [string, number][] = [
  ['Lotto ngày chia giải', TYPICAL_1Y_SPLIT_MEDIAN],
  ...(Object.keys(TYPICAL_1Y_MEDIAN) as (keyof typeof TYPICAL_1Y_MEDIAN)[]).map(
    (g): [string, number] => [GAMES[g].name, TYPICAL_1Y_MEDIAN[g]],
  ),
];

const ORDER = [
  'power655',
  'mega645',
  'lotto535',
  'max3d',
  'max3dpro',
  'bingo18',
] as const;
const pct = (v: number) => `${(v * 100).toFixed(2).replace('.', ',')}%`;
const dec = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

/** A jackpot draw by draw over the last 3 years, against the size worth buying now (dashed), and how often it got there. */
function JackpotChart({
  series,
  need,
}: {
  series: { day: string; j: number }[];
  need: number;
}) {
  if (series.length < 2) return null;
  const peak = Math.max(...series.map((p) => p.j)),
    top = Math.max(need, peak) * 1.1,
    y = (v: number) => 40 - (v / top) * 38,
    c = climbs(series, need);
  const pts = series
    .map((p, i) => `${(i / (series.length - 1)) * 100},${y(p.j)}`)
    .join(' ');
  const d = (day: string) => day.split('-').reverse().slice(0, 2).join('/'),
    first = series[0].day;
  return (
    <figure className="jchart">
      <svg
        viewBox="0 0 100 42"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Jackpot từ ${d(first)} đến nay; vượt mức đáng mua ${c.n} lần`}
      >
        <line
          className="jchart__need"
          x1="0"
          x2="100"
          y1={y(need)}
          y2={y(need)}
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          className="jchart__line"
          points={pts}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="jchart__axis meta" aria-hidden="true">
        <span>Đỉnh {fmtTy(peak)}</span>
        {need > 0 ? <span>Mốc mua {fmtTy(need)}</span> : null}
      </div>
      <figcaption className="meta">
        Từ {d(first)}/{first.slice(0, 4)}:{' '}
        {c.n && c.last
          ? `vượt mức đáng mua ${c.n} lần, gần nhất ${d(c.last)}`
          : 'chưa lần nào vượt mức đáng mua'}
        . Nét đứt là mức cần hiện nay.
      </figcaption>
    </figure>
  );
}
type BacktestData = {
  from: string;
  to: string;
  months: number;
  budget: number;
  buyTime: string;
  splitDays: number;
  salts?: number;
  results: Record<
    'return' | 'steady' | 'jackpot',
    {
      tickets: number;
      spent: number;
      got: number;
      median?: number;
      p5?: number;
      p95?: number;
      mean?: number;
      salts?: number;
      expected: number;
      best: {
        amount: number;
        label: string;
        game: keyof typeof GAMES;
        date: string;
      } | null;
    }
  >;
};
const NAMES = {
  return: 'Ít lỗ nhất',
  steady: 'Trúng nhỏ đều',
  jackpot: 'Săn jackpot',
} as const;
const trieu = (v: number) => `${(v / 1e6).toFixed(1).replace('.', ',')} triệu`;
/** Each strategy replayed on the real draws: spent, median money back (bar, % of spent), [P5, P95] range across salts,
 *  and theoretical expectation (tick), contrasting historical realized distributions with theoretical expectations. */
function Backtest({ bt }: { bt: BacktestData }) {
  const m = (ym: string) => `${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;
  const saltsN = bt.salts ?? bt.results.return?.salts ?? 0;
  return (
    <div>
      <h3>Tái hiện {bt.months} tháng qua theo từng kiểu chơi</h3>
      <p className="meta">
        Chạy thử lại đúng trình tự thời gian (chỉ dùng dữ liệu đã có tại mỗi
        ngày mua, không nhìn trước kết quả tương lai) từ {m(bt.from)} đến{' '}
        {m(bt.to)}: ngân sách {fmtMoney(bt.budget)} mỗi tháng, mua lúc{' '}
        {bt.buyTime}, đối chiếu với kết quả mở thưởng thực tế (có {bt.splitDays}{' '}
        ngày Lotto chia giải
        {saltsN > 1 ? `, thử trên ${saltsN} dãy ngẫu nhiên độc lập` : ''}
        ). Chưa tính phí MoMo. Khoảng P5–P95 là dải mà 90% trường hợp nằm giữa
        mức thấp (P5) và mức cao (P95).
      </p>
      <ul className="bt">
        {(['return', 'steady', 'jackpot'] as const).map((k) => {
          const r = bt.results[k],
            mainGot = r.median ?? r.got,
            p5 = r.p5,
            p95 = r.p95,
            hasBand = p5 != null && p95 != null,
            pctVal = mainGot / r.spent,
            exp = r.expected / r.spent,
            p5Pct = hasBand ? Math.min(100, (p5 / r.spent) * 100) : 0,
            p95Pct = hasBand ? Math.min(100, (p95 / r.spent) * 100) : 0;
          return (
            <li key={k}>
              <div className="bt__head">
                <b>{NAMES[k]}</b>
                <span className="meta">
                  Tái hiện lịch sử: {r.tickets} vé, chi {trieu(r.spent)}
                </span>
              </div>
              <div
                className="bt__bar"
                role="img"
                aria-label={
                  hasBand
                    ? `Trung vị tái hiện ${trieu(mainGot)} (${Math.round(pctVal * 100)}% tiền vé, khoảng 90% rơi vào ${Math.round(p5Pct)}%–${Math.round(p95Pct)}%); kỳ vọng lý thuyết ${Math.round(exp * 100)}%`
                    : `Thực nhận lịch sử ${trieu(mainGot)} (${Math.round(pctVal * 100)}% tiền vé); kỳ vọng lý thuyết ${Math.round(exp * 100)}%`
                }
              >
                <i style={{ width: `${Math.min(100, pctVal * 100)}%` }} />
                {hasBand && (
                  <span
                    className="bt__band"
                    style={{
                      left: `${p5Pct}%`,
                      width: `${Math.max(0, p95Pct - p5Pct)}%`,
                    }}
                  />
                )}
                <span
                  className="bt__exp"
                  style={{ left: `${Math.min(100, exp * 100)}%` }}
                />
              </div>
              <p className="meta">
                {r.median != null ? 'Trung vị tái hiện' : 'Thực nhận lịch sử'}{' '}
                <b className="num">{trieu(mainGot)}</b> (
                {Math.round(pctVal * 100)}% tiền vé
                {hasBand ? `, dải P5–P95: ${trieu(p5)} đến ${trieu(p95)}` : ''}
                ), lỗ {r.median != null ? 'trung vị' : 'thực tế'}{' '}
                {trieu(r.spent - mainGot)}. Kỳ vọng lý thuyết{' '}
                {Math.round(exp * 100)}% ({trieu(r.expected)}).
                {r.best
                  ? ` Giải lớn nhất mẫu gốc: ${r.best.label}, ${GAMES[r.best.game].name}, ${fmtMoney(r.best.amount)}.`
                  : ''}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="meta">
        Chú thích: Thanh đậm là trung vị thực nhận lịch sử (dải mờ là khoảng
        phân vị 5%–95% khi thay đổi dãy số ngẫu nhiên của người chơi), vạch đứng
        đậm nét là kỳ vọng toán học lý thuyết. Cả hai đều cho thấy mọi kiểu chơi
        đều lỗ trong dài hạn.
      </p>
    </div>
  );
}
type Methods = Record<string, Result> & {
  computedAt: string;
  market?: Market;
  special?: { special: number; ratio: number } | null;
  crowd?: CrowdAuditReport;
};

export default function MethodsPage() {
  const { ctx, err: cerr, retry } = useCtx();
  const [m, setM] = useState<Methods | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshNonce explicitly triggers re-fetch on retry
  useEffect(() => {
    let live = true;
    setErr('');
    Promise.resolve(
      supabase
        .from('vietlott_sync_runs')
        .select('methods:summary->methods')
        .not('summary->methods', 'is', null)
        .order('id', { ascending: false })
        .limit(1),
    ).then(
      ({ data, error }) => {
        if (!live) return;
        if (error) setErr(error.message);
        else
          setM(
            ((data?.[0] as { methods?: Methods | null } | undefined)?.methods as
              | Methods
              | null
              | undefined) ?? null,
          );
      },
      (e: unknown) => {
        if (!live) return;
        setErr(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      live = false;
    };
  }, [refreshNonce]);
  // "Nếu 2 năm qua chơi theo từng kiểu": the newest weekly backtest (scripts/backtest.ts)
  const [bt, setBt] = useState<BacktestData | null>(null);
  useEffect(() => {
    supabase
      .from('vietlott_sync_runs')
      .select('backtest:summary->backtest')
      .not('summary->backtest', 'is', null)
      .order('id', { ascending: false })
      .limit(1)
      .then(({ data }) =>
        setBt(
          ((data?.[0] as { backtest?: BacktestData | null } | undefined)
            ?.backtest as BacktestData) ?? null,
        ),
      );
  }, []);
  // the last 3 years of Power and Mega jackpots, one value per draw, for the charts under the meters
  const [jp, setJp] = useState<Record<
    'power655' | 'mega645',
    { day: string; j: number }[]
  > | null>(null);
  useEffect(() => {
    const since = new Date(Date.now() - 3 * 365 * 86400_000)
      .toISOString()
      .slice(0, 10);
    supabase
      .from('vietlott_draws')
      .select('game,draw_date,jackpot')
      .in('game', ['power655', 'mega645'])
      .not('jackpot', 'is', null)
      .gte('draw_date', since)
      .order('draw_date')
      .then(({ data }) => {
        const of = (g: string) =>
          (data ?? [])
            .filter((r) => r.game === g)
            .map((r) => ({ day: r.draw_date as string, j: Number(r.jackpot) }));
        setJp({ power655: of('power655'), mega645: of('mega645') });
      });
  }, []);
  if (err || cerr)
    return (
      <>
        <BackLink />
        <h1>Phương pháp chọn vé</h1>
        <div className="notice is-error err-box" role="alert">
          <Icon name="alert" />
          <div className="err-box__body">
            <span>Không kết nối được máy chủ kết quả lúc này.</span>
            <p className="meta">Chi tiết: {err || cerr}</p>
            <div className="done">
              <button
                className="btn sm"
                type="button"
                onClick={() => {
                  retry();
                  setRefreshNonce((n) => n + 1);
                }}
              >
                Thử lại
              </button>
            </div>
          </div>
        </div>
      </>
    );
  if (m === undefined || !ctx)
    return (
      <>
        <BackLink />
        <h1>Phương pháp chọn vé</h1>
        <p className="loading" role="status">
          Đang tải…
        </p>
      </>
    );

  const cur = jackpotsAt(ctx)(Date.now());
  const floor = returnFloor(ctx.settings, cur);
  const split = expectedReturn('lotto535', cur, true);
  const special = ctx.signal.lotto535;
  const tested = m
    ? (['power655', 'mega645', 'lotto535'] as const).reduce(
        (a, g) => a + (m[g]?.tested ?? 0),
        0,
      )
    : 0;

  return (
    <>
      <BackLink />
      <h1>Phương pháp chọn vé</h1>
      <p className="lede vf-prose">
        Xổ số là may rủi, không cách chọn số nào giúp trúng nhiều hơn. Ứng dụng
        không đoán số. Nó chỉ chọn trò và ngày mua để bạn mất ít tiền nhất.
      </p>

      <section className="section" aria-labelledby="back-h">
        <h2 id="back-h">Tiền nhận lại</h2>
        <p className="meta">Bỏ 10.000 đ, nhận lại khoảng</p>
        <ReturnBars cur={cur} />
      </section>

      <section className="section" aria-labelledby="do-h">
        <h2 id="do-h">Ứng dụng làm gì</h2>
        <ul className="method-do">
          <li>Mua Max 3D, Bingo18 trước vì ít lỗ nhất.</li>
          <li>Chỉ mua Power, Mega khi jackpot đủ lớn.</li>
          <li>Mua nhiều hơn vào ngày Lotto 5/35 chia giải.</li>
          <li>Tránh bộ số nhiều người hay chọn, để trúng thì ít phải chia.</li>
        </ul>
        <p className="meta vf-prose">
          Số nóng, số lạnh, soi cầu hay máy tính dự đoán đều không giúp trúng
          nhiều hơn chọn bừa.
        </p>
      </section>

      <details className="more fold-sec">
        <summary>
          <h2>Số liệu chi tiết</h2>
        </summary>
        <div className="method-detail">
          <p className="meta vf-prose">
            Số tiền ở biểu đồ trên là kỳ vọng toán học lý thuyết, tính từ xác
            suất và cơ cấu giải thưởng, đã trừ thuế. Trung vị nhận lại sau 1 năm
            chơi đều:{' '}
            {MEDIANS.map(([n, v]) => `${n} ${Math.round(v * 100)}%`).join(', ')}
            .
          </p>
          <ul className="cards">
            <li>
              <h3>Mua Max 3D, Bingo18 trước</h3>
              <span className="cards__big num">{per10k(floor)}</span>
              <p className="meta">
                kỳ vọng nhận lại trên mỗi 10.000 đ. Gần gấp đôi Power, Mega,
                Lotto khi jackpot còn nhỏ, nên ứng dụng mua các trò này trước.
              </p>
            </li>
            <li>
              <h3>Power, Mega: chỉ mua khi jackpot lớn</h3>
              <div className="cards__vis">
                {(['mega645', 'power655'] as const).map((g) => {
                  const nowJ =
                    g === 'mega645'
                      ? cur?.mega645?.jackpot
                      : cur?.power655?.jackpot1;
                  const be = breakEven(g, cur, floor);
                  const telem = gameJackpotEntry(g, cur);
                  return be == null ? null : (
                    <div key={g} className="meter" data-game={g}>
                      <span className="meter__l">
                        <span className="game">{GAMES[g].name}</span>
                        <span className="num">
                          đang {nowJ ? fmtTy(nowJ) : '?'}, cần {fmtTy(be)}
                        </span>
                        <FreshnessBadge telemetry={telem} />
                      </span>
                      <span
                        className="meter__b"
                        role="img"
                        aria-label={`Jackpot ${nowJ ? fmtTy(nowJ) : 'chưa rõ'}, cần ${fmtTy(be)}`}
                      >
                        <i
                          style={
                            {
                              '--w': Math.min(1, (nowJ ?? 0) / be),
                            } as React.CSSProperties
                          }
                        />
                      </span>
                      <JackpotChart series={jp?.[g] ?? []} need={be} />
                    </div>
                  );
                })}
              </div>
              <p className="meta">
                Jackpot càng lớn, vé càng đáng tiền. Khi thanh chạy tới cuối, vé
                đáng mua hơn Max 3D và ứng dụng mới mua.
              </p>
            </li>
            <li>
              <h3>Ngày Lotto chia giải: mua nhiều</h3>
              <span className="cards__big num">{per10k(split)}</span>
              {cur?.lotto535?.jackpot != null && (
                <p
                  className="meta"
                  style={{
                    display: 'inline-flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '4px 6px',
                    margin: 'var(--space-2xs) 0',
                  }}
                >
                  Jackpot Lotto 5/35: {fmtTy(cur.lotto535.jackpot)}{' '}
                  <FreshnessBadge telemetry={cur.lotto535} />
                </p>
              )}
              <p className="meta">
                kỳ vọng nhận lại trên mỗi 10.000 đ. Khi jackpot Lotto 5/35 lên
                quá 12 tỷ mà chưa ai trúng, tối hôm sau (kỳ 21:00) toàn bộ tiền
                jackpot được chia cho người trúng các giải nhỏ. Hôm đó ứng dụng
                dùng dàn phủ tổ hợp để giảm trùng lặp giữa các vé mua cùng kỳ
                {special
                  ? ` và ưu tiên nhóm số đặc biệt ít người chọn (đứng đầu là ${String(special.special).padStart(2, '0')}) để trúng được chia nhiều hơn`
                  : ''}
                .
              </p>
            </li>
            <li>
              <h3>Né dãy số đám đông ở giải chia thưởng</h3>
              <span className="cards__big num">
                {m?.crowd && m.crowd.oosN >= 20 && m.crowd.oosReductionPct > 0
                  ? `−${dec(m.crowd.oosReductionPct, 0)}%`
                  : '01–31'}
              </span>
              <p className="meta">
                Trên Power 6/55, Mega 6/45 và Lotto 5/35, ứng dụng né bộ số đám
                đông hay chọn (ngày sinh 01–31, đường kẻ trên phiếu tô, dãy liên
                tiếp, dãy cách đều, cụm hẹp) và dùng mã sinh số riêng cho từng
                tài khoản để nếu trúng giải chia thưởng thì ít phải chia với
                người khác.
              </p>
            </li>
          </ul>
          <p className="meta vf-prose">
            Còn với các trò giải thưởng cố định (Max 3D, Max 3D+, Max 3D Pro,
            Bingo18), tiền thưởng không phải chia cho người cùng trúng và mọi bộ
            số đều có xác suất ngang nhau nên ứng dụng chọn hoàn toàn ngẫu
            nhiên.
          </p>

          {bt && <Backtest bt={bt} />}
          <div>
            <h3>Những cách không có tác dụng</h3>
            <ul className="nope">
              {[
                'Số nóng (hay ra)',
                'Số lạnh (ít ra)',
                'Số lâu chưa ra',
                'Lặp lại kỳ trước',
                'Cặp số hay đi cùng',
                'Máy tính dự đoán',
              ].map((x) => (
                <li key={x}>
                  <Icon name="close" />
                  {x}
                </li>
              ))}
            </ul>
            <p className="meta vf-prose">
              Nhiều người chọn số theo các cách trên. Ứng dụng đã thử từng cách
              trên{' '}
              {tested
                ? `${tested.toLocaleString('vi-VN')} kỳ`
                : 'tất cả các kỳ'}{' '}
              đã quay: không cách nào trúng nhiều hơn chọn bừa.
            </p>
          </div>
          {m && (
            <div>
              <h3>Kết quả thử từng cách chọn số</h3>
              <p className="meta vf-prose">
                Cập nhật lần gần nhất {fmtVN(Date.parse(m.computedAt))}. Bảng
                chỉ để kiểm chứng thống kê lịch sử. Mỗi kỳ quay độc lập và ngẫu
                nhiên nên ứng dụng luôn chọn số ngẫu nhiên.
              </p>
              <p className="method-guide meta vf-prose">
                Cách đọc bảng: độ lệch z từ -2,0 đến +2,0 là chênh lệch bình
                thường do may rủi. Cột nửa đầu, nửa sau chia đôi lịch sử: nửa
                đầu dương mà nửa sau âm hoặc sát 0 thì chỉ là trùng hợp.
              </p>
              <ul className="methods">
                {ORDER.map((g) => {
                  const e = m[g];
                  if (!e) return null;
                  const fv = (v: number) =>
                    e.kind === 'lotto' ? dec(v, 3) : pct(v);
                  const fh = (v: number) => (v > 0 ? '+' : '') + fv(v);
                  return (
                    <li key={g} data-game={g}>
                      <details className="more method">
                        <summary>
                          <span className="game lg">{GAMES[g].name}</span>
                          <span className="meta">
                            {g === 'bingo18'
                              ? 'Không cách nào tốt hơn'
                              : 'Chọn ngẫu nhiên'}
                          </span>
                        </summary>
                        <p
                          className="meta"
                          style={{ margin: 'var(--space-xs) 0' }}
                        >
                          {g === 'max3d' && 'Dùng chung cho Max 3D+. '}
                          Đã thử trên {e.tested.toLocaleString('vi-VN')} kỳ.
                          Chọn bừa thì: {e.baselineText}.{' '}
                          {g === 'bingo18'
                            ? 'Không cách nào tốt hơn chọn bừa; chỉ loại cược quyết định lỗ nhiều hay ít.'
                            : 'Mỗi kỳ quay độc lập nên ứng dụng chọn ngẫu nhiên.'}
                          {e.pooled &&
                            ` Gộp lịch sử Max 3D và Max 3D Pro: đuôi ${e.unitsHot} từng ra ${pct(e.pooled.mean)} trong ${e.pooled.n.toLocaleString('vi-VN')} số đã quay (độ lệch z ${dec(e.pooled.z)}).`}
                        </p>
                        <p
                          className="meta"
                          style={{
                            fontWeight: 600,
                            margin: 'var(--space-xs) 0 var(--space-2xs)',
                          }}
                        >
                          Kết quả thử {e.table.length} cách chọn số:
                        </p>
                        <section
                          className="scroll fold"
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard access for scrollable method table
                          tabIndex={0}
                          aria-label={`Bảng kết quả thử nghiệm ${GAMES[g].name}`}
                          style={{ marginBottom: 'var(--space-sm)' }}
                        >
                          <table>
                            <thead>
                              <tr>
                                <th scope="col">Cách chọn</th>
                                <th scope="col" className="num">
                                  Số lần thử
                                </th>
                                <th scope="col" className="num">
                                  Kết quả
                                </th>
                                <th scope="col" className="num">
                                  Chọn bừa
                                </th>
                                <th scope="col" className="num">
                                  Độ lệch (z)
                                </th>
                                <th scope="col" className="num">
                                  Nửa đầu, nửa sau
                                </th>
                                {e.kind === 'bingo' && (
                                  <th scope="col" className="num">
                                    Nhận lại thực tế, lý thuyết
                                  </th>
                                )}
                                <th scope="col">Kết luận</th>
                              </tr>
                            </thead>
                            <tbody>
                              {e.table.map((r) => (
                                <tr key={r.key}>
                                  <th scope="row" className="full">
                                    <strong>{r.name}</strong>
                                    {r.pooledZ != null && (
                                      <>
                                        <br />
                                        <span className="meta">
                                          gộp Max 3D và Max 3D Pro: z{' '}
                                          {dec(r.pooledZ)}
                                        </span>
                                      </>
                                    )}
                                  </th>
                                  <td className="num" data-l="Số lần thử">
                                    {r.n.toLocaleString('vi-VN')}
                                  </td>
                                  <td className="num" data-l="Kết quả">
                                    {fv(r.mean)}
                                  </td>
                                  <td className="num" data-l="Chọn bừa">
                                    {fv(r.baseline)}
                                  </td>
                                  <td className="num" data-l="Độ lệch (z)">
                                    {dec(r.z)}
                                  </td>
                                  <td className="num" data-l="Nửa đầu, nửa sau">
                                    {fh(r.halves[0])}, {fh(r.halves[1])}
                                  </td>
                                  {e.kind === 'bingo' && (
                                    <td
                                      className="num"
                                      data-l="Nhận lại thực tế, lý thuyết"
                                    >
                                      {pct(r.rtp ?? 0)}, {pct(r.rtpExp ?? 0)}
                                    </td>
                                  )}
                                  <td data-l="Kết luận">
                                    {r.key.includes('random')
                                      ? 'để so sánh'
                                      : r.pass
                                        ? `lệch quá khứ${r.weak ? ', còn yếu' : ''}`
                                        : r.z >= 2
                                          ? 'biến thiên mẫu'
                                          : 'như chọn bừa'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </section>
                      </details>
                    </li>
                  );
                })}
                {m.crowd && m.crowd.nDraws > 0 && (
                  <li>
                    <details className="more method">
                      <summary>
                        <span className="game lg">Né đám đông</span>
                        <span className="meta">
                          {m.crowd.calibrated
                            ? `Hiệu chỉnh trên ${m.crowd.nDraws.toLocaleString('vi-VN')} kỳ`
                            : 'Trọng số mặc định'}
                        </span>
                      </summary>
                      <p
                        className="meta"
                        style={{ margin: 'var(--space-xs) 0' }}
                      >
                        Ước lượng thói quen chọn số của người chơi Việt Nam từ
                        tỷ lệ người trúng giải 4 bóng / 3 bóng trên cùng kỳ
                        (triệt tiêu hoàn toàn biến động doanh số và bóng đặc
                        biệt) qua {m.crowd.nDraws.toLocaleString('vi-VN')} kỳ
                        Power 6/55, Mega 6/45 và Lotto 5/35.
                        {m.crowd.oosN >= 20 &&
                          ` Kiểm tra trên ${m.crowd.oosN.toLocaleString('vi-VN')} kỳ độc lập về sau: hệ số tương quan r = ${dec(m.crowd.oosCorr, 3)} (độ lệch z = ${dec(m.crowd.oosZ)}), nhóm ít đụng đám đông nhất giảm khoảng ${dec(m.crowd.oosReductionPct, 1)}% mật độ trùng người trúng so với nhóm đông nhất.`}{' '}
                        Mức sai sót (q) là xác suất nhầm do ngẫu nhiên khi xét
                        nhiều mẫu cùng lúc (q càng sát 0 thì xu hướng càng chắc
                        chắn).
                      </p>
                      <section
                        className="scroll fold"
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard access for scrollable crowd calibration table
                        tabIndex={0}
                        aria-label="Bảng kiểm định đặc trưng đám đông"
                      >
                        <table>
                          <thead>
                            <tr>
                              <th scope="col">Đặc trưng đám đông</th>
                              <th scope="col" className="num">
                                Độ lệch (z)
                              </th>
                              <th scope="col" className="num">
                                Mức sai sót (q)
                              </th>
                              <th scope="col" className="num">
                                Trọng số hiệu chỉnh
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.crowd.features.map((f) => (
                              <tr key={f.key}>
                                <th scope="row" className="full">
                                  <strong>{f.name}</strong>
                                </th>
                                <td className="num" data-l="Độ lệch (z)">
                                  {f.z > 0 ? `+${dec(f.z)}` : dec(f.z)}
                                </td>
                                <td className="num" data-l="Mức sai sót (q)">
                                  {dec(f.q, 3)}
                                </td>
                                <td
                                  className="num"
                                  data-l="Trọng số hiệu chỉnh"
                                >
                                  ×{dec(f.calibratedWeight)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </section>
                    </details>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      </details>
    </>
  );
}
