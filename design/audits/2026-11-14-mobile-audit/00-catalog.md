# Danh mục Trang, Tính năng và Luồng người dùng (Trước khi Audit)

- **Ngày lập danh mục**: 2026-11-14 (ICT, UTC+7)
- **Môi trường mục tiêu**: `https://vietlott.cyberskill.world` (đối chiếu bổ sung các luồng ghi dữ liệu/offline outbox trên môi trường local/mock cô lập để bảo toàn dữ liệu thật của tài khoản `zintaen@gmail.com`)
- **Ma trận Viewport ưu tiên**:
  - Điện thoại nhỏ: `360×800` (kiểm tra cả chế độ chữ lớn `data-text="lg"`)
  - Điện thoại chuẩn: `390×844` và kiểm tra ngưỡng màn hình đầu `390×664` (theo quy tắc Bản 10 trong `design/notes.md`)
  - Điện thoại lớn: `430×932`
  - Máy tính để bàn: `1280×900` (phát hiện hồi quy và khác biệt responsive)
- **Ma trận trạng thái hiển thị**:
  - Khách (`guest`) vs Đã đăng nhập (`registered`: `zintaen@gmail.com`)
  - Giao diện Sáng (`light`) vs Tối (`dark`)
  - Cỡ chữ thường vs Cỡ chữ to (`AA` / `html[data-text="lg"]`)

---

## 1. Danh mục Trang và Tuyến đường (Routes)

| # | Route | Tên màn hình | Quyền truy cập | Chức năng thực tế trong ứng dụng |
|---|---|---|---|---|
| 1 | `/` | **Hôm nay** (Tab 1) | Khách & Đã đăng nhập | **Khách**: Hero giới thiệu + máy tính/kỳ sắp quay (`hero__draw`), hoàn trả thực tế, hướng dẫn bắt đầu, CTA mở modal đăng nhập. **Đã đăng nhập**: Cảnh báo vé trúng cần lĩnh thưởng (`claims`), thanh ngân sách tháng (`BudgetStatusBar`), thanh chọn ngày nhanh + dải lịch 14 ngày (`Strip`) + lịch tháng gấp, danh sách vé theo kỳ (đếm ngược kỳ kế tiếp, chép số, đọc to, mở app Vietlott/MoMo handoff, ghi vé/dán SMS qua `TicketSheet`, thẻ ngày chia giải Lotto 5/35 `SplitCard`, thẻ nhắc cài PWA). |
| 2 | `/so-ve` | **Sổ vé** (Tab 2) | Khách (xem mẫu) & Đã đăng nhập | **Khách**: Khối `NeedsLogin` + bảng xem trước `Ví dụ sổ vé` minh họa vé trúng và vé chia giải. **Đã đăng nhập**: Tổng chi / đã nhận / chênh lệch, vé chờ quay hôm nay ghim đầu trang, thanh lọc 1 hàng (`Tất cả`, `Trúng thưởng`, `Chờ quay`, `Đã có kết quả` + chip trò chơi + thẻ gia đình + ô tìm kiếm), làm nổi số trúng, mở `TicketSheet` sửa/ghi vé, quản lý `Nhóm N người` (tính chia tiền, xuất ảnh PNG `1080×1350`, tạo `Link dò chung`), xuất CSV, `Thống kê tháng`, `Thống kê của tôi`, thẻ tổng kết `Năm … của bạn`, đồng bộ `outbox` khi mất mạng. |
| 3 | `/ket-qua` | **Kết quả** (Tab 3) | Công khai | Công cụ **Dò vé** (`Check`: nhập tay, chọn bảng số `NumberGrid`, Vé Bao `Bao 5` / `Bao 7–15` / `Bao 18` / `Bao ĐB`, dán SMS 9969/MoMo, quét ảnh vé OCR trên thiết bị kèm xoay 90°/180°/270° & cắt ảnh `OcrCropDialog` & hướng dẫn camera `LiveCameraGuide`, chọn số kỳ liên tiếp, tra cứu theo mã kỳ/ngày, `Dò với mọi kỳ` so với 20 bộ ngẫu nhiên), **Tổng hợp kỳ mới nhất**, **Cả nhà trúng thưởng** (bảng tin thắng giải + nút chúc mừng `🎉`), lịch sử kỳ quay phân trang (`Xem thêm`) kèm `Xem bảng giải thưởng` (`DrawPrizes`), mục gấp `Cơ cấu giải & thuế TNCN` (`PrizeGuide`), nút đồng bộ kết quả mới nhất (`/api/sync-latest`). |
| 4 | `/thiet-lap` | **Kế hoạch** (Tab 4) | Khách (`NeedsLogin` / `?ke-hoach=`) & Đã đăng nhập | **Khách**: `NeedsLogin` hoặc xem bản xem trước kế hoạch qua tham số `?ke-hoach=`. **Đã đăng nhập**: Trình thiết lập ngân sách tháng, khung giờ mua, chiến lược (`Ít lỗ nhất`, `Trúng nhỏ đều`, `Săn jackpot`, chế độ tự do), bật/tắt từng trò & vé ngày chia giải, lọc tránh số phổ biến, quản lý bộ số yêu thích, mô phỏng 400 lần `Nếu chơi như vậy 1 năm thì sao?`, `Tạm nghỉ chơi`, thông báo đẩy trên điện thoại (`PushToggle` / `InstallApp`), email nhận tin, `Lịch tự cập nhật` (`/lich/[token].ics`), chia sẻ link kế hoạch, biệt danh & `Chia sẻ khi trúng`, đổi mật khẩu / đổi email / liên kết Google, sao lưu & khôi phục JSON, xóa tài khoản. |
| 5 | `/phuong-phap` | **Phương pháp** | Công khai | Giải thích xác suất & mức nhận lại trung bình trên mỗi `10.000 đ` (`ReturnBars` + trung vị giữ lại sau 1 năm), bảng so sánh chiến lược 2 cấp, biểu đồ SVG lịch sử jackpot 3 năm của Power 6/55 & Mega 6/45 so với ngưỡng đáng mua, kiểm chứng nhân quả 22–24 tháng (`backtest`), danh sách phương pháp chọn số đã kiểm định/bác bỏ và mục gấp `Số liệu chi tiết`. |
| 6 | `/nhom?v=...` | **Vé mua chung** | Công khai (`noindex`) | Giải mã payload Base64URL không trạng thái (`lib/group.ts`), đối chiếu trực tiếp bảng `vietlott_draws`, tự tính giải thưởng và thuế TNCN 10% phần vượt 20 triệu đồng, chia đều tiền góp/nhận theo số người, sao chép link, tải/chia sẻ ảnh thẻ nhóm, xử lý trạng thái thiếu/hỏng mã `v`. |
| 7 | `/ung-ho` | **Ủng hộ tác giả** | Công khai | Hiển thị mã VietQR / MoMo của tác giả, sao chép thông tin/mở ứng dụng thanh toán (`MomoActions`), tải ảnh mã QR về máy. |
| 8 | `/chinh-sach-rieng-tu` | **Chính sách quyền riêng tư** | Công khai | Nội dung quyền riêng tư, dữ liệu lưu trữ, dịch vụ bên thứ ba, quyền xóa dữ liệu và địa chỉ liên hệ. |
| 9 | `/404` (route bất kỳ) | **Không tìm thấy trang** | Công khai | Trang `not-found.tsx` giữ nguyên khung `Shell` (thanh điều hướng, theme) với nút quay về `Hôm nay` hoặc `Kết quả`. |
| 10 | `/version`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`, `/share-target`, `/lich/[token]` | **Hạ tầng & PWA** | Hệ thống | Mã commit triển khai (`VERCEL_GIT_COMMIT_SHA`), cấu hình cài đặt PWA + Web Share Target nhận ảnh/SMS chia sẻ sang `Dò vé`, feed lịch `.ics`, trang offline `/__vf-today` từ `public/sw.js`. |

---

## 2. Khung giao diện dùng chung (Global Shell)

1. **Skip Navigation**: Liên kết `Chuyển đến nội dung chính` (`#main-content`).
2. **Topbar (`header.topbar`)**: Logo + tên `Vietlott Fortune` (ẩn chữ ở màn hình rất hẹp theo thiết kế), liên kết tài khoản/biệt danh (khi đăng nhập), nút `Đăng nhập` / `Đăng xuất`, nút cỡ chữ `AA` (`TextSize`), nút đổi giao diện Sáng/Tối (`ThemeToggle`).
3. **Điều hướng chính (`nav.tabs`)**:
   - Mobile (`≤ 48rem` / `768px`): Thanh cố định dưới đáy màn hình gồm 4 tab (`Hôm nay`, `Sổ vé`, `Kết quả`, `Kế hoạch`), huy hiệu chấm cảnh báo trên `Hôm nay` / `Sổ vé`, vùng đệm `safe-area-inset-bottom`, chạm lại tab đang mở khi đã cuộn để cuộn lên đầu trang.
   - Desktop (`> 48rem`): Thanh tab ngang phía trên nội dung.
4. **Modal Xác thực (`dialog.modal` trong `app/shell.tsx`)**: Đăng nhập bằng Email/Mật khẩu, Đăng nhập bằng Google OAuth, Tạo tài khoản mới, Quên mật khẩu, trạng thái tài khoản dùng chung chưa đăng ký Vietlott (`Dùng tài khoản này?`), quản lý bẫy tiêu điểm (focus trap), phím `Escape` và trả lại focus khi đóng.
5. **Chân trang (`footer`)**: Liên kết phụ tới `Phương pháp`, `Ủng hộ tác giả`, `Chính sách quyền riêng tư`.

---

## 3. Các Luồng người dùng quan trọng ưu tiên Audit (Critical Flows)

| Mã luồng | Tên luồng quan trọng | Lý do ưu tiên (Mobile-first) | Phương thức kiểm chứng an toàn |
|---|---|---|---|
| **F1** | **Khách khám phá lần đầu → Mở & thao tác Modal Đăng nhập → Đăng nhập thành công** | Điểm chạm đầu tiên quyết định tỷ lệ chuyển đổi và độ tin cậy trên điện thoại; kiểm tra fold `390×664`, bàn phím/input, thông báo lỗi xác thực và quản lý focus. | Trực tiếp trên `vietlott.cyberskill.world` với `zintaen@gmail.com`. |
| **F2** | **Xem lịch chơi & vé cần mua hôm nay (`Hôm nay` đã đăng nhập)** | Tác vụ cốt lõi hàng ngày: đọc bộ số gợi ý, kiểm tra hạn mua/đếm ngược, chuyển đổi ngày trên dải 14 ngày / lịch tháng, sao chép số / đọc số / mở hướng dẫn mua. | Trực tiếp trên live (chỉ đọc & thao tác UI không ghi DB). |
| **F3** | **Mở `TicketSheet` (Ghi vé / Chọn số / Dán SMS / Quét ảnh OCR / Nhóm bạn)** | Biểu mẫu phức tạp nhất trên mobile (nhiều chế độ nhập, lưới bóng số, cắt/xoay ảnh OCR, cảnh báo lệch kỳ/ngân sách, cuộn bên trong modal + bàn phím). | Mở, chuyển tab/chế độ, nhập thử & quét ảnh mẫu trên live **không bấm Lưu**; kiểm thử hành vi bấm Lưu/Hoàn tác/Outbox trên local mock cô lập. |
| **F4** | **Tra cứu Sổ vé cá nhân, lọc vé, xem thống kê & tạo Phiếu mua chung (`/so-ve` → `/nhom?v=...`)** | Kiểm tra khả năng tìm lại vé đã mua, độ rõ ràng của trạng thái trúng/trượt/chờ quay, cuộn ngang thanh chip lọc và luồng chia sẻ link nhóm không lộ thông tin cá nhân. | Trực tiếp trên live + mở link `/nhom?v=...` hợp lệ và mã lỗi. |
| **F5** | **Dò vé nhanh, Vé Bao, OCR ảnh vé & tra cứu lịch sử kỳ quay (`/ket-qua`)** | Luồng tiện ích công khai có mật độ tương tác cao nhất; kiểm tra nhập liệu sai, tra cứu mã kỳ/ngày, bảng giải thưởng và `Dò với mọi kỳ`. | Trực tiếp trên live (100% client-side + truy vấn đọc `vietlott_draws`). |
| **F6** | **Thiết lập Kế hoạch, xem trước `?ke-hoach=`, mô phỏng 1 năm & tài khoản (`/thiet-lap`)** | Kiểm tra khả năng hiểu ngân sách/chiến lược của người dùng phổ thông, thanh sticky `Áp dụng kế hoạch`, mô phỏng 400 năm, cài đặt thông báo/lịch. | Thao tác thử trên live không bấm lưu DB; kiểm chứng lưu kế hoạch & lỗi mạng trên local mock cô lập. |
| **F7** | **Đọc hiểu Phương pháp & các trang thông tin (`/phuong-phap`, `/ung-ho`, `/chinh-sach-rieng-tu`, `404`)** | Kiểm tra bảng dữ liệu rộng trên màn hẹp `360px`, biểu đồ SVG, thuật ngữ tiếng Việt theo quy tắc Bản 10, khả năng đọc khi bật chữ to `AA`. | Trực tiếp trên live ở cả Sáng/Tối và `AA`. |
| **F8** | **Khả năng phục hồi khi lỗi mạng / Offline & Accessibility / Hiệu năng** | Đảm bảo ứng dụng PWA hoạt động tin cậy trên kết nối di động chập chờn và đạt chuẩn tiếp cận (bàn phím, trình đọc màn hình, độ tương phản, CWV). | Lighthouse Mobile/Desktop, Chrome Performance Trace, Console Issues, kiểm thử bàn phím trên live + giả lập lỗi mạng/offline trên local mock cô lập. |
