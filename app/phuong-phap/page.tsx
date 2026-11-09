'use client';
import { useEffect, useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { fmtMoney, fmtPct, fmtTy, fmtVN, jackpotsAt, supabase } from '@/lib/app';
import type { Result } from '@/lib/methods';
import { expectedReturn, returnFloor, type Jackpots, type Market } from '@/lib/planner';
import type { GameCode } from '@/lib/picks';
import { useCtx } from '../hooks';
import { Icon } from '../icons';

const ORDER = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'] as const;
const pct = (v: number) => (v * 100).toFixed(2).replace('.', ',') + '%';
const dec = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

/** Money back per 10.000 đ ticket, rounded to 10 đ. */
const per10k = (r: number) => fmtMoney(Math.round(r * 1000) * 10);
const BARS: GameCode[] = ['max3dpro', 'max3dplus', 'max3d', 'bingo18', 'lotto535', 'mega645', 'power655'];
/** Smallest main jackpot (đ) at which a ticket of g returns at least `floor`, everything else as now; null if never (≤ 1.000 tỷ). */
function breakEven(g: 'power655' | 'mega645', cur: Jackpots | null, floor: number): number | null {
  const at = (J: number): Jackpots => ({ ...cur, ...(g === 'power655' ? { power655: { jackpot1: J, jackpot2: cur?.power655?.jackpot2 ?? null } } : { mega645: { jackpot: J } }) });
  let lo = 0, hi = 1e12; if (expectedReturn(g, at(hi)) < floor) return null;
  for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (expectedReturn(g, at(mid)) >= floor) hi = mid; else lo = mid; }
  return Math.ceil(hi / 1e9) * 1e9;
}
type Methods = Record<string, Result> & { computedAt: string; market?: Market; special?: { special: number; ratio: number } | null };

export default function MethodsPage() {
  const { ctx, err: cerr } = useCtx();
  const [m, setM] = useState<Methods | null | undefined>(undefined); const [err, setErr] = useState('');
  useEffect(() => {
    supabase.from('vietlott_sync_runs').select('methods:summary->methods').not('summary->methods', 'is', null).order('id', { ascending: false }).limit(1)
      .then(({ data, error }) => (error ? setErr(error.message) : setM((data?.[0] as any)?.methods ?? null)));
  }, []);
  if (err || cerr) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err || cerr}</span></p>;
  if (m === undefined || !ctx) return <p className="loading" role="status">Đang tải…</p>;

  const cur = jackpotsAt(ctx)(Date.now()); const floor = returnFloor(ctx.settings, cur);
  const bars = BARS.map((g) => ({ g, r: expectedReturn(g, cur) })).sort((a, b) => b.r - a.r);
  const split = expectedReturn('lotto535', cur, true); const top = Math.max(split, ...bars.map((b) => b.r), 1);
  const sig = ctx.signal.max3dpro ?? ctx.signal.max3d; const special = ctx.signal.lotto535;
  const need = (g: 'power655' | 'mega645', now: number | null | undefined) => {
    const be = breakEven(g, cur, floor);
    return be == null ? `${GAMES[g].name}: không mức jackpot nào đủ` : `${GAMES[g].name} cần jackpot khoảng ${fmtTy(be)} (đang ${now ? fmtTy(now) : 'chưa rõ'})`;
  };
  const tested = m ? (['power655', 'mega645', 'lotto535'] as const).reduce((a, g) => a + (m[g]?.tested ?? 0), 0) : 0;

  return (
    <>
      <h1>Phương pháp</h1>
      <p className="lede">Xổ số là ngẫu nhiên: không có cách chọn số nào giúp trúng thường hơn. Ứng dụng không đoán số. Nó làm bốn việc để mỗi đồng bạn chi trả lại nhiều nhất có thể.</p>

      <section className="section" aria-labelledby="back-h">
        <h2 id="back-h">Mỗi 10.000 đ tiền vé trả lại bao nhiêu</h2>
        <p className="meta">Trung bình lâu dài, sau thuế. Dưới 10.000 đ là lỗ.</p>
        <ul className="bars">
          <li data-game="lotto535" className="bars__hi"><span className="bars__l">Lotto 5/35 ngày chia giải</span><span className="bars__b" style={{ '--w': split / top } as React.CSSProperties} /><span className="bars__v num">{per10k(split)}</span></li>
          {bars.map(({ g, r }) => (
            <li key={g} data-game={g}><span className="bars__l">{GAMES[g].name}</span><span className="bars__b" style={{ '--w': r / top } as React.CSSProperties} /><span className="bars__v num">{per10k(r)}</span></li>
          ))}
        </ul>
      </section>

      <section className="section" aria-labelledby="do-h">
        <h2 id="do-h">Ứng dụng làm gì</h2>
        <ol className="cards">
          <li><span className="cards__big num">{per10k(floor)}</span><h3>Mua Max 3D, Bingo18 trước</h3><p className="meta">Giải cố định, trả lại gần gấp đôi Power, Mega, Lotto ngày thường.</p></li>
          <li><h3>Chỉ mua Power, Mega khi jackpot đủ lớn</h3>
            {(['mega645', 'power655'] as const).map((g) => {
              const nowJ = g === 'mega645' ? cur?.mega645?.jackpot : cur?.power655?.jackpot1; const be = breakEven(g, cur, floor);
              return be == null ? null : (
                <div key={g} className="meter" data-game={g}>
                  <span className="meter__l"><span className="game">{GAMES[g].name}</span><span className="num">{nowJ ? fmtTy(nowJ) : '?'} / {fmtTy(be)}</span></span>
                  <span className="meter__b" role="img" aria-label={`Jackpot ${nowJ ? fmtTy(nowJ) : 'chưa rõ'}, cần ${fmtTy(be)}`}><i style={{ '--w': Math.min(1, (nowJ ?? 0) / be) } as React.CSSProperties} /></span>
                </div>
              );
            })}
            <p className="meta">Thanh đầy là lúc vé đáng mua hơn Max 3D.</p></li>
          <li><span className="cards__big num">{per10k(split)}</span><h3>Ngày Lotto chia giải: mua nhiều</h3><p className="meta">Jackpot vượt 12 tỷ không ai trúng thì 21:00 hôm sau chia hết cho giải nhỏ.{special ? ` Số đặc biệt ${String(special.special).padStart(2, '0')}: ít người đánh nhất.` : ''}</p></li>
          <li><span className="cards__big num">{sig?.mean ? fmtPct(sig.mean) : '10%'}</span><h3>{sig?.mean ? `Max 3D chọn đuôi ${sig.unit}` : 'Max 3D chọn ngẫu nhiên'}</h3><p className="meta">{sig?.mean ? `Đuôi ${sig.unit} ra nhiều hơn mức 10% của ngẫu nhiên. Nếu hết lệch cũng không thiệt: giải cố định.` : 'Không chữ số cuối nào ra nhiều bất thường.'}</p></li>
        </ol>
        <p className="meta">Power, Mega còn tránh bộ số nhiều người chọn: trúng thì ít phải chia.</p>
      </section>

      <section className="section" aria-labelledby="no-h">
        <h2 id="no-h">Những cách không có tác dụng</h2>
        <ul className="nope">{['Số nóng', 'Số lạnh', 'Số lâu chưa ra', 'Lặp kỳ trước', 'Cặp số hay đi cùng', 'Học máy'].map((x) => <li key={x}><Icon name="close" />{x}</li>)}</ul>
        <p className="meta">Đã thử trên {tested ? `${tested.toLocaleString('vi-VN')} kỳ` : 'toàn bộ lịch sử'}: không cách nào trúng nhiều hơn chọn ngẫu nhiên.</p>
      </section>

      {m && <details className="more fold-sec"><summary><h2>Số liệu kiểm định chi tiết</h2></summary>
      <p className="meta">Tính lại sau mỗi lần cập nhật kết quả, lần gần nhất {fmtVN(Date.parse(m.computedAt))}. Một cách chọn số chỉ được dùng khi khác ngẫu nhiên rất rõ (z ≥ 3,3), đủ số kỳ và đúng ở cả nửa đầu lẫn nửa sau lịch sử; nếu không còn đúng thì tự quay về ngẫu nhiên.</p>
      <ul className="methods">
      {ORDER.map((g) => {
        const e = m[g]; if (!e) return null; const fv = (v: number) => (e.kind === 'lotto' ? dec(v, 3) : pct(v)); const fh = (v: number) => (v > 0 ? '+' : '') + fv(v);
        return (
          <li key={g} data-game={g}><details className="more method">
            <summary><span className="game lg">{GAMES[g].name}</span>
              {e.active ? <span className="tag ok">{e.active.name}</span> : <span className="tag">{g === 'bingo18' ? 'Không có tín hiệu' : 'Ngẫu nhiên'}</span>}</summary>
            <p className="meta" style={{ margin: 'var(--space-xs) 0' }}>{g === 'max3d' && 'Dùng chung cho Max 3D+. '}
              {e.tested.toLocaleString('vi-VN')} kỳ ngoài mẫu. Mốc: {e.baselineText}.{' '}
              {e.active ? `Đang dùng: ${e.active.name}${e.unitsHot != null ? ` (đuôi ${e.unitsHot})` : ''}${e.active.weak ? ', yếu: đạt ngưỡng nhờ gộp Max 3D và 3D Pro' : ''}.`
                : g === 'bingo18' ? 'Không tín hiệu nào đạt ngưỡng; chỉ loại cược quyết định mức lỗ.' : 'Không tín hiệu nào đạt ngưỡng; dùng ngẫu nhiên.'}
              {e.pooled && ` Gộp hai sản phẩm: chữ số hàng đơn vị nóng ra ${pct(e.pooled.mean)} (z ${dec(e.pooled.z)}, ${e.pooled.n.toLocaleString('vi-VN')} số).`}
            </p>
            <details className="more" style={{ marginBottom: 'var(--space-sm)' }}><summary>Bảng kiểm định {e.table.length} chiến lược</summary><div className="scroll fold">
              <table>
                <thead><tr><th>Chiến lược</th><th className="num">n</th><th className="num">Kết quả</th><th className="num">Mốc</th><th className="num">z</th><th className="num">Nửa đầu, nửa sau</th>{e.kind === 'bingo' && <th className="num">Hoàn trả thực, lý thuyết</th>}<th>Kết luận</th></tr></thead>
                <tbody>
                  {e.table.map((r) => (
                    <tr key={r.key}>
                      <td className="full"><strong>{r.name}</strong>{r.pooledZ != null && <><br /><span className="meta">gộp 2 sản phẩm: z {dec(r.pooledZ)}</span></>}</td>
                      <td className="num" data-l="n">{r.n.toLocaleString('vi-VN')}</td><td className="num" data-l="Kết quả">{fv(r.mean)}</td><td className="num" data-l="Mốc">{fv(r.baseline)}</td><td className="num" data-l="z">{dec(r.z)}</td>
                      <td className="num" data-l="Nửa đầu, nửa sau">{fh(r.halves[0])}, {fh(r.halves[1])}</td>
                      {e.kind === 'bingo' && <td className="num" data-l="Hoàn trả thực, lý thuyết">{pct(r.rtp ?? 0)}, {pct(r.rtpExp ?? 0)}</td>}
                      <td data-l="Kết luận">{r.key.includes('random') ? 'mốc so sánh' : r.pass ? <span><span className="tag ok">đạt ngưỡng</span>{r.weak && <> <span className="tag wait">yếu</span></>}</span> : r.z >= 2 ? <span className="tag wait">chưa đủ bằng chứng</span> : 'không khác ngẫu nhiên'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></details>
          </details></li>
        );
      })}
      </ul>
      </details>}
    </>
  );
}
