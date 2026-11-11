// Chính sách quyền riêng tư: what the app keeps, why, who holds it, and how to see, take away or delete it.
// Linked from the guest home page and the sign-in dialog; Google's OAuth consent screen points here.
import type { Metadata } from 'next';
import Link from 'next/link';
import { BackLink } from '../back-link';

export const metadata: Metadata = {
  title: 'Chính sách quyền riêng tư · Vietlott Fortune',
};
const CONTACT = 'info@cyberskill.world';

export default function Privacy() {
  return (
    <article className="policy">
      <BackLink />
      <h1>Chính sách quyền riêng tư</h1>
      <p className="meta">Cập nhật ngày 10/11/2026</p>

      <section className="section">
        <h2>Ứng dụng này là gì</h2>
        <p>
          Vietlott Fortune (vietlott.cyberskill.world) giúp bạn lập kế hoạch mua
          vé Vietlott theo ngân sách, nhắc giờ mua và tự dò kết quả. Ứng dụng
          không bán vé, không giữ tiền của bạn và không thuộc Công ty Xổ số Điện
          toán Việt Nam (Vietlott). Ứng dụng dành cho người từ 18 tuổi.
        </p>
      </section>

      <section className="section">
        <h2>Chúng tôi lưu những gì</h2>
        <ul className="plain">
          <li>
            <b>Tài khoản:</b> email của bạn. Nếu bạn đăng nhập bằng email, mật
            khẩu được mã hóa, không ai đọc được. Nếu bạn đăng nhập bằng Google,
            Google chỉ gửi sang email, tên và ảnh đại diện; chúng tôi không bao
            giờ thấy mật khẩu Google của bạn.
          </li>
          <li>
            <b>Kế hoạch chơi:</b> ngân sách, giờ mua, các trò bạn chọn, email
            nhận tin, số phút nhắc trước và ngày bắt đầu tính tiền.
          </li>
          <li>
            <b>Vé bạn ghi lại:</b> trò, kỳ quay, bộ số, tiền vé và phí, ghi chú,
            số tiền bạn thực nhận.
          </li>
          <li>
            <b>Nếu bạn bật “Chia sẻ khi trúng”:</b> biệt danh, giải trúng và số
            tiền hiện ở mục “Cả nhà trúng thưởng” cho mọi người xem; cả lượt 🎉
            bạn bấm.
          </li>
          <li>
            <b>Trên trình duyệt của bạn:</b> phiên đăng nhập và lựa chọn giao
            diện sáng hoặc tối.
          </li>
        </ul>
        <p className="meta">
          Kết quả xổ số lấy từ nguồn công khai, không phải thông tin của bạn.
        </p>
      </section>

      <section className="section">
        <h2>Dùng để làm gì</h2>
        <p>
          Chỉ để ứng dụng chạy: gợi ý vé nên mua, dò kết quả, tính tiền chi và
          tiền nhận, gửi email báo trúng thưởng và ngày Lotto chia giải tới
          email bạn đặt trong Thiết lập. Ứng dụng không có quảng cáo, không theo
          dõi bạn trên trang khác, và không bán hay đưa dữ liệu của bạn cho ai
          để quảng cáo.
        </p>
      </section>

      <section className="section">
        <h2>Ai giữ dữ liệu</h2>
        <p>
          Mỗi người chỉ xem được vé và kế hoạch của chính mình. Dữ liệu được lưu
          và xử lý bởi các dịch vụ chúng tôi thuê, chỉ để chạy ứng dụng:
        </p>
        <ul className="plain">
          <li>
            <b>Supabase:</b> cơ sở dữ liệu và đăng nhập.
          </li>
          <li>
            <b>Vercel:</b> chạy trang web.
          </li>
          <li>
            <b>Resend:</b> gửi email thông báo.
          </li>
          <li>
            <b>Google:</b> chỉ khi bạn chọn đăng nhập bằng Google.
          </li>
        </ul>
      </section>

      <section className="section">
        <h2>Bạn có quyền gì</h2>
        <ul className="plain">
          <li>
            <b>Xem và sửa:</b> ngay trong ứng dụng, ở Thiết lập và Kết quả.
          </li>
          <li>
            <b>Tải về:</b> Thiết lập → Sao lưu dữ liệu → Tải bản sao lưu.
          </li>
          <li>
            <b>Thôi chia sẻ:</b> bỏ chọn “Chia sẻ khi trúng” trong Thiết lập.
          </li>
          <li>
            <b>Gỡ Google:</b> trong tài khoản Google, mục Bảo mật → Kết nối với
            ứng dụng và dịch vụ bên thứ ba → Vietlott Fortune → xóa kết nối.
          </li>
          <li>
            <b>Xóa tài khoản và toàn bộ dữ liệu:</b> Thiết lập → Xóa tài khoản,
            xóa ngay lập tức. Không đăng nhập được nữa? Gửi email từ địa chỉ bạn
            dùng để đăng nhập tới <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
            chúng tôi xóa trong vòng 30 ngày và trả lời khi đã xóa xong.
          </li>
        </ul>
        <p className="meta">Dữ liệu được giữ tới khi bạn yêu cầu xóa.</p>
      </section>

      <section className="section">
        <h2>Liên hệ</h2>
        <p>
          Mọi câu hỏi về dữ liệu của bạn:{' '}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
        <p className="meta">
          <Link href="/">Về Lịch chơi</Link>
        </p>
      </section>
    </article>
  );
}
