// Ủng hộ tác giả: the author's MoMo fund (QR, also scannable by any banking app through VietQR). Voluntary; nothing about
// it is recorded by the app. Linked from Thiết lập and the guest home page.
import type { Metadata } from 'next';
import { BackLink } from '../back-link';
import { Icon } from '../icons';
import { MomoActions } from './momo';

export const metadata: Metadata = {
  title: 'Ủng hộ tác giả · Vietlott Fortune',
};

export default function Support() {
  return (
    <div className="support">
      <BackLink />
      <h1>Ủng hộ tác giả</h1>
      <p className="lede">
        Vietlott Fortune miễn phí và không có quảng cáo. Nếu ứng dụng giúp ích
        cho bạn, một ly cà phê sẽ giúp tác giả duy trì và làm tiếp.
      </p>
      <p className="meta">
        Đây không phải tiền mua vé số. Ủng hộ là tự nguyện, không ảnh hưởng gì
        đến việc dùng ứng dụng.
      </p>

      <div className="support__ways">
        <section className="section" aria-labelledby="momo-h">
          <h2 id="momo-h">Quỹ MoMo</h2>
          <p className="meta">
            Mở MoMo hoặc ứng dụng ngân hàng bất kỳ, chọn <b>Quét mã</b> rồi quét
            mã dưới đây.
          </p>
          <img
            className="support__qr"
            src="/momo-qr.jpg"
            width={532}
            height={712}
            alt="Mã QR Quỹ MoMo của tác giả: TRINH THAI ANH, MoMo, PSG2624116600000022"
          />
          <MomoActions />
          <a
            className="btn ghost"
            href="/momo-qr.jpg"
            download="ung-ho-vietlott-fortune-momo.jpg"
          >
            <Icon name="download" />
            Lưu ảnh mã
          </a>
        </section>
      </div>
      <p className="meta fine">Cảm ơn bạn!</p>
    </div>
  );
}
