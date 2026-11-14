// Ủng hộ tác giả: the author's personal MoMo / VietQR card (scannable by MoMo or any banking app through VietQR). Voluntary; nothing about
// it is recorded by the app. Linked from Thiết lập and the guest home page.
import type { Metadata } from 'next';
import { BackLink } from '../back-link';
import { Icon } from '../icons';
import { MomoActions } from './momo';

export const metadata: Metadata = {
  title: 'Ủng hộ tác giả',
};

export default function Support() {
  return (
    <div className="support">
      <BackLink />
      <h1>Ủng hộ tác giả</h1>
      <p className="lede">
        Ứng dụng miễn phí và không quảng cáo, ủng hộ là tự nguyện.
      </p>

      <div className="support__ways">
        <section className="section" aria-labelledby="momo-h">
          <h2 id="momo-h">Mã chuyển tiền</h2>
          <p className="meta">
            Mở MoMo hoặc ứng dụng ngân hàng rồi quét mã này.
          </p>
          {/* biome-ignore lint/performance/noImgElement: static downloadable QR image */}
          <img
            className="support__qr"
            src="/momo-qr.jpg"
            width={936}
            height={1024}
            alt="Mã QR chuyển tiền cho tác giả TRINH THAI ANH, số tài khoản PSP2612713400000310"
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
      <p className="meta fine">Cảm ơn bạn.</p>
    </div>
  );
}
