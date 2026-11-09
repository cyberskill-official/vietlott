'use client';
import { useEffect, useState } from 'react';
import { GAMES } from '@/lib/schedule';
import { fmtVN, supabase } from '@/lib/app';
import type { Result } from '@/lib/methods';
import type { Market } from '@/lib/planner';
import { Icon } from '../icons';

const ORDER = ['power655', 'mega645', 'lotto535', 'max3d', 'max3dpro', 'bingo18'] as const;
const pct = (v: number) => (v * 100).toFixed(2).replace('.', ',') + '%';
const dec = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

export default function Methods() {
  const [m, setM] = useState<(Record<string, Result> & { computedAt: string; market?: Market; special?: { special: number; ratio: number } | null }) | null | undefined>(undefined); const [err, setErr] = useState('');
  useEffect(() => {
    supabase.from('vietlott_sync_runs').select('methods:summary->methods').not('summary->methods', 'is', null).order('id', { ascending: false }).limit(1)
      .then(({ data, error }) => (error ? setErr(error.message) : setM((data?.[0] as any)?.methods ?? null)));
  }, []);
  if (err) return <p className="notice is-error" role="alert"><Icon name="alert" /><span>Không tải được dữ liệu: {err}</span></p>;
  if (m === undefined) return <p className="loading" role="status">Đang tải bảng kiểm định…</p>;
  if (m === null) return <><h1>Phương pháp</h1><p className="meta lede">Chưa có lần tính nào. Bảng được tính lại sau mỗi lần đồng bộ.</p></>;

  return (
    <>
      <h1>Phương pháp</h1>
      <p className="meta lede">Mỗi trò đang chọn số theo cách nào, và vì sao. Tính lại lúc {fmtVN(Date.parse(m.computedAt))}.</p>
      <details className="more hint"><summary>Đọc kết luận thế nào</summary><p className="meta">Bảng tính trên các kỳ đã có kết quả. Không có cơ sở để kỳ vọng có lãi: ngay cả tín hiệu đạt ngưỡng cũng chỉ giảm mức lỗ kỳ vọng.</p></details>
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
      <details className="more fold-sec"><summary><h2>Chọn kỳ nào để mua</h2></summary>
      <ul className="plain meta">
        <li>Mỗi kỳ được xếp theo hoàn trả kỳ vọng sau thuế. Vé giải cố định (Bingo18, Max 3D) mua trước; Power, Mega, Lotto chỉ mua khi hoàn trả kỳ vọng cao hơn vé giải cố định tốt nhất, tức là khi jackpot đủ lớn.</li>
        <li>Jackpot càng lớn càng nhiều người mua, nên khả năng phải chia jackpot với người cùng trúng được tính từ số vé bán ra ước tính theo số người trúng các giải nhỏ, tính lại sau mỗi lần cập nhật kết quả.</li>
        {m.market && <li>Kỳ chia giải Lotto 5/35 (kỳ 21:00 ngày sau khi jackpot vượt 12 tỷ): {m.market.splitN ?? 0} kỳ chia giải gần nhất trả lại trung bình {pct(m.market.splitReturn)} tiền vé sau thuế, cao nhất trong mọi trò.</li>}
        {m.special && <li>Vé kỳ chia giải chọn số đặc biệt {String(m.special.special).padStart(2, '0')}: số này chỉ được đánh bằng {pct(m.special.ratio)} mức trung bình, nên khi trúng các giải phải chia (Nhì, Tư) được phần lớn hơn. Xác suất trúng không đổi.</li>}
      </ul></details>
      <details className="more fold-sec"><summary><h2>Quy tắc đổi phương pháp</h2></summary>
      <p>
        Sau mỗi lần đồng bộ, bảng trên được tính lại walk-forward (kỳ t chỉ dùng kỳ trước t). Một chiến lược được dùng khi z ≥ 3,3 so với mốc ngẫu nhiên, đủ số kỳ
        (Power, Mega, Lotto từ 300 kỳ; chữ số Max 3D từ 3.000 số quay; Bingo18 từ 2.000 kỳ) và lệch dương ở cả hai nửa. Ngưỡng cố định trước để bù cho việc thử khoảng
        mười chiến lược và theo dõi liên tục. Đang dùng mà nửa sau chuyển âm hoặc z tụt dưới ngưỡng thì tự quay về ngẫu nhiên. Một chuỗi thua ngắn không đổi được phương pháp.
      </p></details>
    </>
  );
}
