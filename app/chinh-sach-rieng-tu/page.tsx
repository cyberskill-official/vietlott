// Chính sách quyền riêng tư: what the app keeps, why, who holds it, and how to see, take away or delete it.
// Linked from the footer and the sign-in dialog; Google's OAuth consent screen points here.
import type { Metadata } from 'next';
import { BackLink } from '../back-link';

export const metadata: Metadata = { title: 'Chính sách quyền riêng tư' };
const CONTACT = 'info@cyberskill.world';

export default function Privacy() {
  return (
    <article className="policy">
      <BackLink />
      <h1>Chính sách quyền riêng tư</h1>
      <p className="meta">Cập nhật ngày 14/11/2026</p>

      <section>
        <h2>Về ứng dụng</h2>
        <p>
          Vietlott Fortune giúp bạn lên kế hoạch mua vé Vietlott, nhắc giờ mua
          và tự dò kết quả. Ứng dụng không bán vé, không giữ tiền của bạn và
          không thuộc Vietlott. Ứng dụng dành cho người từ 18 tuổi.
        </p>
      </section>

      <section>
        <h2>Dữ liệu được lưu</h2>
        <ul className="plain">
          <li>
            Tài khoản gồm email và tên của bạn. Mật khẩu được mã hóa, không ai
            đọc được. Nếu bạn đăng nhập bằng Google, Google chỉ gửi email, tên
            và ảnh đại diện.
          </li>
          <li>
            Kế hoạch gồm ngân sách, giờ mua, các trò bạn chọn, email nhận tin và
            giờ nhắc.
          </li>
          <li>
            Vé bạn ghi gồm trò, kỳ, bộ số, tiền vé, ghi chú và tiền bạn nhận.
          </li>
          <li>
            Trình duyệt của bạn giữ phiên đăng nhập, cỡ chữ và giao diện sáng
            hay tối.
          </li>
        </ul>
      </section>

      <section>
        <h2>Mục đích sử dụng</h2>
        <p>
          Dữ liệu chỉ dùng để ứng dụng chạy cho riêng bạn, tức là gợi ý vé, dò
          kết quả, tính tiền chi và tiền nhận, gửi email báo trúng. Không quảng
          cáo, không theo dõi bạn trên trang khác, không bán hay đưa dữ liệu cho
          ai.
        </p>
      </section>

      <section>
        <h2>Nơi giữ dữ liệu</h2>
        <p>
          Chỉ bạn xem được vé, tên và kế hoạch của mình. Dữ liệu nằm ở các dịch
          vụ chúng tôi thuê để chạy ứng dụng.
        </p>
        <ul className="plain">
          <li>Supabase lưu dữ liệu và lo việc đăng nhập.</li>
          <li>Vercel chạy trang web.</li>
          <li>Resend gửi email thông báo.</li>
          <li>Google chỉ tham gia khi bạn đăng nhập bằng Google.</li>
        </ul>
      </section>

      <section>
        <h2>Quyền của bạn</h2>
        <ul className="plain">
          <li>Xem và sửa ngay trong ứng dụng, ở Sổ vé và Kế hoạch.</li>
          <li>Xuất danh sách vé ra tệp bảng tính CSV ở mục Sổ vé.</li>
          <li>
            Gỡ Google trong tài khoản Google, mục Bảo mật, phần kết nối với ứng
            dụng bên thứ ba.
          </li>
          <li>
            Xóa tài khoản và toàn bộ dữ liệu ở Kế hoạch, mục Xóa tài khoản. Dữ
            liệu bị xóa ngay.
          </li>
          <li>
            Nếu không đăng nhập được, hãy gửi email từ địa chỉ bạn đã đăng ký
            tới <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. Chúng tôi xóa trong
            30 ngày và báo lại cho bạn.
          </li>
        </ul>
        <p className="meta">Dữ liệu được giữ tới khi bạn yêu cầu xóa.</p>
      </section>

      <section>
        <h2>Liên hệ</h2>
        <p>
          Mọi câu hỏi về dữ liệu của bạn xin gửi tới{' '}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </section>
    </article>
  );
}
