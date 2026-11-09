'use client';
import { useEffect, useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { fmtMoney, fmtPct, fmtTy, fmtVN, jackpotsAt, supabase } from '@/lib/app';
import type { Result } from '@/lib/methods';
import { expectedReturn, returnFloor, type Jackpots, type Market } from '@/lib/planner';
import type { GameCode } from '@/lib/picks';
import { useCtx } from '../hooks';
import { ReturnBars, per10k } from '../returns';
import { Icon } from '../icons';

const ORDER = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'] as const;
const pct = (v: number) => (v * 100).toFixed(2).replace('.', ',') + '%';
const dec = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

/** Money back per 10.000 đ ticket, rounded to 10 đ. */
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
  const split = expectedReturn('lotto535', cur, true);
  const sig = ctx.signal.max3dpro ?? ctx.signal.max3d; const special = ctx.signal.lotto535;
  const need = (g: 'power655' | 'mega645', now: number | null | undefined) => {
    const be = breakEven(g, cur, floor);
    return be == null ? `${GAMES[g].name}: không mức jackpot nào đủ` : `${GAMES[g].name} cần jackpot khoảng ${fmtTy(be)} (đang ${now ? fmtTy(now) : 'chưa rõ'})`;
  };
  const tested = m ? (['power655', 'mega645', 'lotto535'] as const).reduce((a, g) => a + (m[g]?.tested ?? 0), 0) : 0;

  return (
    <>
      <h1>Phương pháp</h1>
      <p className="lede">Xổ số là may rủi: không có cách chọn số nào giúp trúng thường hơn. Ứng dụng không đoán số. Nó làm 4 việc dưới đây để bạn mất ít tiền nhất.</p>

      <section className="section" aria-labelledby="back-h">
        <h2 id="back-h">Mỗi 10.000 đ tiền vé nhận lại bao nhiêu</h2>
        <p className="meta">Nếu chơi rất lâu, trung bình bỏ 10.000 đ thì nhận lại bấy nhiêu tiền thưởng (đã trừ thuế). Dưới 10.000 đ nghĩa là lỗ.</p>
        <ReturnBars cur={cur} />
      </section>

      <section className="section" aria-labelledby="do-h">
        <h2 id="do-h">Ứng dụng làm gì</h2>
        <ul className="cards">
          <li><h3>Mua Max 3D, Bingo18 trước</h3><span className="cards__big num">{per10k(floor)}</span><p className="meta">nhận lại trên mỗi 10.000 đ. Gần gấp đôi Power, Mega, Lotto khi jackpot còn nhỏ, nên ứng dụng mua các trò này trước.</p></li>
          <li><h3>Power, Mega: chỉ mua khi jackpot lớn</h3>
            <div className="cards__vis">{(['mega645', 'power655'] as const).map((g) => {
              const nowJ = g === 'mega645' ? cur?.mega645?.jackpot : cur?.power655?.jackpot1; const be = breakEven(g, cur, floor);
              return be == null ? null : (
                <div key={g} className="meter" data-game={g}>
                  <span className="meter__l"><span className="game">{GAMES[g].name}</span><span className="num">đang {nowJ ? fmtTy(nowJ) : '?'}, cần {fmtTy(be)}</span></span>
                  <span className="meter__b" role="img" aria-label={`Jackpot ${nowJ ? fmtTy(nowJ) : 'chưa rõ'}, cần ${fmtTy(be)}`}><i style={{ '--w': Math.min(1, (nowJ ?? 0) / be) } as React.CSSProperties} /></span>
                </div>
              );
            })}</div>
            <p className="meta">Jackpot càng lớn, vé càng đáng tiền. Khi thanh chạy tới cuối, vé đáng mua hơn Max 3D và ứng dụng mới mua.</p></li>
          <li><h3>Ngày Lotto chia giải: mua nhiều</h3><span className="cards__big num">{per10k(split)}</span><p className="meta">nhận lại trên mỗi 10.000 đ. Khi jackpot Lotto 5/35 lên quá 12 tỷ mà chưa ai trúng, tối hôm sau (kỳ 21:00) toàn bộ tiền jackpot được chia cho người trúng các giải nhỏ. Hôm đó vé đáng giá nhất{special ? `; ứng dụng chọn số đặc biệt ${String(special.special).padStart(2, '0')} vì ít người chọn, trúng thì được chia nhiều hơn` : ''}.</p></li>
          <li><h3>{sig?.mean ? `Max 3D: chọn số có đuôi ${sig.unit}` : 'Max 3D: chọn ngẫu nhiên'}</h3><span className="cards__big num">{sig?.mean ? `${Math.round(sig.mean * 100)} / 100` : '10 / 100'}</span><p className="meta">{sig?.mean ? `số trúng gần đây có chữ số cuối là ${sig.unit}, nhiều hơn mức bình thường (10 / 100). Ứng dụng chọn số có đuôi ${sig.unit}; nếu điều này hết đúng thì cũng không thiệt gì, vì giải Max 3D cố định.` : 'gần đây không chữ số cuối nào ra nhiều bất thường, nên chọn ngẫu nhiên.'}</p></li>
        </ul>
        <p className="meta">Ngoài ra, với Power và Mega ứng dụng tránh các bộ số nhiều người hay chọn (như ngày sinh, dãy số liên tiếp), để nếu trúng jackpot thì ít phải chia với người khác.</p>
      </section>

      <section className="section" aria-labelledby="no-h">
        <h2 id="no-h">Những cách không có tác dụng</h2>
        <ul className="nope">{['Số nóng (hay ra)', 'Số lạnh (ít ra)', 'Số lâu chưa ra', 'Lặp lại kỳ trước', 'Cặp số hay đi cùng', 'Máy tính dự đoán'].map((x) => <li key={x}><Icon name="close" />{x}</li>)}</ul>
        <p className="meta">Nhiều người chọn số theo các cách trên. Ứng dụng đã thử từng cách trên {tested ? `${tested.toLocaleString('vi-VN')} kỳ` : 'tất cả các kỳ'} đã quay: không cách nào trúng nhiều hơn chọn bừa.</p>
      </section>

      {m && <details className="more fold-sec"><summary><h2>Số liệu chi tiết (cho người muốn tự kiểm tra)</h2></summary>
      <p className="meta">Cập nhật sau mỗi lần có kết quả mới (lần gần nhất {fmtVN(Date.parse(m.computedAt))}). Một cách chọn số chỉ được dùng khi nó trúng nhiều hơn chọn bừa một cách rất rõ (độ lệch z từ 3,3 trở lên), đã thử đủ nhiều kỳ, và đúng ở cả nửa đầu lẫn nửa sau lịch sử. Nếu không còn đúng, ứng dụng tự quay về chọn ngẫu nhiên.</p>
      <ul className="methods">
      {ORDER.map((g) => {
        const e = m[g]; if (!e) return null; const fv = (v: number) => (e.kind === 'lotto' ? dec(v, 3) : pct(v)); const fh = (v: number) => (v > 0 ? '+' : '') + fv(v);
        return (
          <li key={g} data-game={g}><details className="more method">
            <summary><span className="game lg">{GAMES[g].name}</span>
              {e.active ? <span className="tag ok">{e.active.name}</span> : <span className="tag">{g === 'bingo18' ? 'Không cách nào tốt hơn' : 'Chọn ngẫu nhiên'}</span>}</summary>
            <p className="meta" style={{ margin: 'var(--space-xs) 0' }}>{g === 'max3d' && 'Dùng chung cho Max 3D+. '}
              Đã thử trên {e.tested.toLocaleString('vi-VN')} kỳ. Chọn bừa thì: {e.baselineText}.{' '}
              {e.active ? `Đang dùng: chọn số có đuôi ${e.unitsHot ?? ''}${e.active.weak ? ' (bằng chứng còn yếu: phải gộp cả Max 3D và Max 3D Pro mới đủ)' : ''}.`
                : g === 'bingo18' ? 'Không cách nào tốt hơn chọn bừa; chỉ loại cược quyết định lỗ nhiều hay ít.' : 'Không cách nào tốt hơn chọn bừa, nên ứng dụng chọn ngẫu nhiên.'}
              {e.pooled && ` Gộp Max 3D và Max 3D Pro: đuôi ${e.unitsHot} ra ${pct(e.pooled.mean)} trong ${e.pooled.n.toLocaleString('vi-VN')} số đã quay (độ lệch z ${dec(e.pooled.z)}).`}
            </p>
            <details className="more" style={{ marginBottom: 'var(--space-sm)' }}><summary>Kết quả thử {e.table.length} cách chọn số</summary><div className="scroll fold">
              <table>
                <thead><tr><th>Cách chọn</th><th className="num">Số lần thử</th><th className="num">Kết quả</th><th className="num">Chọn bừa</th><th className="num">Độ lệch (z)</th><th className="num">Nửa đầu, nửa sau</th>{e.kind === 'bingo' && <th className="num">Nhận lại thực tế, lý thuyết</th>}<th>Kết luận</th></tr></thead>
                <tbody>
                  {e.table.map((r) => (
                    <tr key={r.key}>
                      <td className="full"><strong>{r.name}</strong>{r.pooledZ != null && <><br /><span className="meta">gộp Max 3D và Max 3D Pro: z {dec(r.pooledZ)}</span></>}</td>
                      <td className="num" data-l="Số lần thử">{r.n.toLocaleString('vi-VN')}</td><td className="num" data-l="Kết quả">{fv(r.mean)}</td><td className="num" data-l="Chọn bừa">{fv(r.baseline)}</td><td className="num" data-l="Độ lệch (z)">{dec(r.z)}</td>
                      <td className="num" data-l="Nửa đầu, nửa sau">{fh(r.halves[0])}, {fh(r.halves[1])}</td>
                      {e.kind === 'bingo' && <td className="num" data-l="Nhận lại thực tế, lý thuyết">{pct(r.rtp ?? 0)}, {pct(r.rtpExp ?? 0)}</td>}
                      <td data-l="Kết luận">{r.key.includes('random') ? 'để so sánh' : r.pass ? <span><span className="tag ok">có tác dụng</span>{r.weak && <> <span className="tag wait">còn yếu</span></>}</span> : r.z >= 2 ? <span className="tag wait">chưa chắc</span> : 'như chọn bừa'}</td>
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
