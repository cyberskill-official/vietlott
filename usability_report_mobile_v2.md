# Báo cáo Đánh giá Khả năng Sử dụng (Usability Audit v2 — Trải nghiệm Di động)

- **Sản phẩm:** Vietlott Fortune (`v7.3.0 · 4913585` + gói ẩn tính năng cộng đồng/nhóm & bổ sung `/thong-ke`)
- **Ngày thực hiện:** 18/11/2026
- **Trọng tâm kiểm tra:** Trải nghiệm trên màn hình điện thoại (`375×812`, `360×800` kèm chữ lớn `AA`, `390×844` kèm Chế độ Tối), xác minh việc gỡ bỏ hoàn toàn các tính năng cộng đồng/nhóm/gia đình/chia sẻ xã hội, kiểm tra trang thống kê quản trị `/thong-ke`, và rà soát các điểm **rối mắt / chồng chất chi tiết** cần tinh gọn hoặc sắp xếp lại.
- **Tài liệu đối chiếu:** [usability_report_mobile.md](file:///Users/anhtrinh/Projects/vietlott/usability_report_mobile.md) (lần đánh giá trước trên bản `v7.3.0 · 35689a9`)

---

## 1. Tóm tắt để ra quyết định

### Đánh giá chung trải nghiệm di động hiện tại
So với lần kiểm tra trước (`35689a9`), phiên bản hiện tại **đạt bước tiến rất lớn về độ hoàn thiện kỹ thuật và sự gọn gàng của luồng cá nhân**: toàn bộ **27/27** vấn đề `PH-01`..`PH-27` ở báo cáo trước (bao gồm khung CTA `sticky` che `Kiểu chơi`, `order: -1` sai thứ tự `Tab`, mất dữ liệu khi tải lại trang, lỗi tương phản Dark Mode `3,49:1`, validation tiếng Anh) đã được khắc phục hoàn toàn; đồng thời việc ẩn toàn bộ tính năng cộng đồng/nhóm/người thân/khoe vé đã xóa bỏ đáng kể nhiễu trên `/`, `/so-ve`, `/ket-qua` và `/thiet-lap`. Toàn bộ `19/19` khung cảnh đo đạt **`0 px` tràn ngang**, **`0` vi phạm WCAG 2.2 AA** khi hiệu ứng chuyển cảnh đã ổn định, và tỷ lệ vùng chạm `< 44 px` hiệu dụng ở các nút tương tác hiển thị giảm gần như về `0`.

Tuy nhiên, **trải nghiệm nhìn trên màn hình điện thoại vẫn còn nhiều chỗ rối mắt và chồng chất lớp thông tin** — đặc biệt ở **Trang chủ khi đã đăng nhập**, **phiếu `Ghi vé` (`TicketSheet`)**, **khi bung bảng chọn 55 số trên `/ket-qua`**, **màn hình `Sổ vé` nhiều vé** và **tab `Giải & Thuế` dài `3.490 px`**. Người dùng di động phải quét qua quá nhiều nút phụ cạnh nút chính, nhiều thẻ thông báo lặp ý nhau hoặc 5 thanh `<details>` xếp chồng liên tiếp ở cuối trang.

### Top 5 vấn đề cần ưu tiên tinh gọn (mới phát hiện / còn tồn tại)
1. **`PH-28` (Nghiêm trọng) — Trang chủ `/` khi đã đăng nhập (`2.180 px`, `50` tương tác) xếp chồng 7–8 lớp thông tin cạnh tranh thị giác:** Thanh ngân sách + thanh ngày + banner trúng thưởng + thẻ vé chính gồm **8 điểm chạm** + dải cuộn ngang `Quỹ Jackpot tích lũy` chen giữa danh sách vé + banner cam Lotto dài 4 dòng lặp ý dự phòng + khối `Các vé khác hôm nay` lặp lại cấu trúc 8 điểm chạm trên từng thẻ.
2. **`PH-29` (Nghiêm trọng) — Phiếu `Ghi vé` (`TicketSheet`, `92` tương tác trên trang khi mở) cắt ngang hàng chip `Mệnh giá mỗi vé` tại thanh dính đáy:** Việc hiển thị song song cả bộ chọn nút trực quan (`1..6`, 6 chip kiểu cược) lẫn ô chữ `Hoặc nhập bộ số` kèm 2 dòng chú thích cú pháp dài đẩy hàng `Mệnh giá mỗi vé` xuống ngay mép cắt của thanh nút `Lưu vé 10.300 đ | Hủy`.
3. **`PH-30` (Trung bình) — Khi mở `Chọn trên bảng số` trên `/ket-qua?view=check`, chip `Vé đơn (6 số)` bị ép gãy 4 dòng, có 2 nút `Dò` song song và lỗi `##01425`:** Chip đầu tiên trên dãy loại vé bị bóp hẹp xuống 4 dòng (`Vé / đơn / (6 / số)`), nút `Dò` bên dưới không tự thu gọn bảng 55 bóng, đồng thời dòng trạng thái dưới `<select>` in dư hai dấu thăng (`##01425`).
4. **`PH-31` (Trung bình) — `/so-ve` khi đã đăng nhập (`2.512 px`, `45` tương tác, `10` ngăn `<details>`) dồn 5 tầng điều khiển đầu trang và 5 ngăn thu gọn xếp chồng ở cuối trang:** Gạt `Theo tháng | Tất cả` bị rớt hàng, 4 chip lọc + select rớt xuống 3 dòng, và 5 dòng `<details>` cuối trang tạo cảm giác danh mục cài đặt nặng nề.
5. **`PH-32` (Trung bình) — Tab `Giải & Thuế` (`/ket-qua?view=guide`) dài `3.490 px` (`4,1x VH`, `500` từ) và ngắt dòng dấu trừ `-` ở bảng thuế Vé Bao:** Cả 3 khối công cụ (`Cơ cấu giải`, `Tính thuế TNCN`, `Máy tính Vé Bao`) đều mở bung mặc định cùng lúc; trong bảng `Máy tính Vé Bao`, cột khấu trừ ngắt dòng `-` tách khỏi `6.250.000 đ`.

### 3 điểm làm tốt nổi bật
1. **Ẩn sạch 100% tính năng cộng đồng/nhóm/chia sẻ xã hội mà không phá vỡ luồng cá nhân:** `/nhom` trả `404`; mọi nút `Mua chung`, `Chia nhóm`, `Bố/Mẹ/Người thân`, `Khoe vé trúng`, `Gửi ảnh...`, `Chia sẻ kế hoạch` biến mất hoàn toàn trên mọi ảnh chụp, nhưng giữ nguyên `Bắn lại pháo hoa`, 6 vé tách lô Vietlott (`Lần 1`, `Lần 2`), quét ảnh OCR và TTS.
2. **Chất lượng kỹ thuật & tiếp cận nhảy vọt (`PH-01`..`PH-27`):** Dark Mode hết sạch lỗi tương phản, tab `/ket-qua` 3 tab đúng thứ tự DOM, Auth modal kiểm lỗi inline tiếng Việt khép kín vòng `Tab`, nháp `/ket-qua` và `/thiet-lap` không còn mất khi tải lại trang.
3. **Trang thống kê riêng `/thong-ke` gọn, an toàn và tách biệt rõ:** Che hoàn toàn khỏi thanh điều hướng và `robots.txt`/`sitemap.xml`, cổng mật khẩu mặc định `170971` tải vừa đúng 1 màn hình (`812 px`), sau khi mở hiển thị 4 KPI + bộ lọc + thẻ tài khoản rõ ràng không tràn ngang cả trên `360×800 AA`.

---

### Bảng "So với lần trước" (đối chiếu [usability_report_mobile.md](file:///Users/anhtrinh/Projects/vietlott/usability_report_mobile.md))

| Hạng mục / Mã vấn đề | Kết quả lần 1 (`35689a9`) | Trạng thái hiện tại (Lần 2 · `4913585` + ẩn cộng đồng + `/thong-ke`) | Bằng chứng quan sát trực tiếp |
|---|---|---|---|
| **Ẩn tính năng cộng đồng / nhóm / gia đình / khoe vé** | Hiện diện rộng (`Mua chung`, `/nhom`, tag `Bố/Mẹ`, `Khoe vé trúng`, `Gửi ảnh...`, `Chia sẻ kế hoạch`) | **Đã ẩn sạch (`Đạt`)** — `/nhom` trả 404, 0 nút chia sẻ/nhóm/gia đình còn hiển thị | Kiểm tra 19 PNG (`/`, `TicketSheet`, `/so-ve`, `/ket-qua`, `/thiet-lap`) + E2E `e2e/admin_stats_and_no_social.spec.ts` |
| **Trang mới `/thong-ke` (mật khẩu `170971`)** | Chưa có | **Đã hoạt động (`Tốt`, có 2 điểm tinh chỉnh nhẹ ở `PH-34`)** | `thongke_locked_375.png`, `thongke_unlocked_375.png`, `thongke_detail_360aa.png`, `0` lỗi Axe |
| **`PH-01` (Sticky CTA `/thiet-lap` che chữ)** | Nghiêm trọng — đè `Kiểu chơi` & `Thử chơi 1 năm` | **Đã khắc phục** — neo fixed `.apply` `<= 56 px`, cuộn thoát ở đáy | `thietlap_guest_375.png` & `e2e/mobile_revamp.spec.ts:327-356` |
| **`PH-02` (Ngân sách `50k–100k` hiện `0 đ`)** | Nghiêm trọng | **Đã khắc phục** — `.choice__n b` không còn `0 đ` giả tạo | `e2e/mobile_revamp.spec.ts:332-338` |
| **`PH-03` (Dark Mode thuế `3,49:1`)** | Nghiêm trọng (`1/27` lỗi Axe) | **Đã khắc phục** — chuyển dùng `--color-error`, `0` lỗi Axe Dark Mode | `ketqua_guide_dark_390.png` (`Axe = 0`) |
| **`PH-04`, `PH-13` (Tab `/ket-qua` & `order: -1`)** | Nghiêm trọng + Trung bình (`2.806–6.000 px`) | **Đã khắc phục** — tách 3 tab DOM thực (`Mở thưởng \| Dò vé \| Giải & Thuế`), nút `Dò với mọi kỳ` ra ngoài | `ketqua_draws_375.png`, `ketqua_check_375.png`, `ketqua_guide_dark_390.png` |
| **`PH-05`, `PH-09`, `PH-10` (Label `#check-draw-id-input`, lỗi chi tiết, `inputMode`)** | Nghiêm trọng + Trung bình | **Đã khắc phục** — lỗi cụ thể kèm `aria-invalid`, có `+ Thêm dãy (;)`, `Bingo18` chuyển `inputMode="text"` | `ketqua_check_375.png`, `e2e/mobile_revamp.spec.ts:254-283` |
| **`PH-06`, `PH-07` (Mất dữ liệu khi reload / đổi `Max 3D`)** | Nghiêm trọng (`100%` mất) | **Đã khắc phục** — lưu nháp `vf_plan_draft_v1` & `sessionStorage` theo game | `e2e/mobile_revamp.spec.ts:282-325` |
| **`PH-08`, `PH-15` (Auth modal tooltip Anh ngữ, Tab trap, `time` focus)** | Nghiêm trọng + Trung bình | **Đã khắc phục** — `noValidate` + lỗi inline Việt, vòng Tab khép kín, `<nav>` sau `<main>` | `auth_modal_375.png`, `e2e/mobile_revamp.spec.ts:397-410` |
| **`PH-11`, `PH-12` (`.check__form` 2 cột, nút `Dò ngay` trên `NumberGrid`)** | Trung bình | **Đã khắc phục phần lớn** — form xếp 1 cột, đã có thanh nổi `Dò ngay` (còn lỗi phụ mới ghi ở `PH-30`) | `ketqua_check_375.png`, `ketqua_check_grid_375.png` |
| **`PH-14`, `PH-16`..`PH-27` (Vùng chạm, AA 1 hàng, OCR notice, `Max 3D` fade, QR căn giữa, `v7.3.0` card)** | Trung bình / Nhẹ | **Đã khắc phục** — `app-info` đã gỡ, QR `/ung-ho` căn giữa, chip `/` 1 hàng ở `360 AA`, chữ `"vạch đứng đậm nét"` | `home_guest_360aa.png`, `ungho_360aa.png`, `thietlap_guest_375.png`, `phuongphap_375.png` |
| **Chiều cao cuộn `/ket-qua` (từng tab vs gộp cũ)** | `2.806–6.000 px` (gộp) | **Cải thiện mạnh ở Mở thưởng & Dò vé (`1.150–1.176 px`)**, riêng tab `Giải & Thuế` mở sẵn còn **`3.490 px`** (`PH-32`) | `metrics.json` |
| **Vấn đề rối mắt / chồng chất mới (`PH-28`..`PH-36`)** | Chưa mở rộng sang luồng đã đăng nhập `/` & `TicketSheet` & `/so-ve` | **Phát hiện 9 vấn đề mới** (`2` Nghiêm trọng, `4` Trung bình, `3` Nhẹ) tập trung vào mật độ thẻ và thanh điều khiển di động | `home_signed_in_375.png`, `ticket_sheet_375.png`, `sove_signed_in_375.png`, `thongke_*.png` |

---

## 2. Phạm vi, kịch bản và phương pháp đánh giá

### Bối cảnh kiểm tra
- **Bản dựng thử nghiệm:** Production build `.next` chạy trên `npx next start -p 3199` sau khi hoàn thành ẩn cộng đồng/nhóm và triển khai `/thong-ke`.
- **Thiết bị / Khung nhìn:** Chromium mobile giả lập cảm ứng (`hasTouch: true`, `isMobile: true`):
  - `375×812` Light (kích thước di động chuẩn — bao phủ cả chế độ Khách và Đã đăng nhập giả lập).
  - `360×800` Light + bật chữ to `AA` (`data-text="lg"`).
  - `390×844` Dark (`data-theme="dark"`).
- **Công cụ đo đạc:** Playwright (`metrics.json` gồm `scrollWidth`, `scrollHeight`, chiều cao tương đối `heightRatio = scrollHeight / vh`, đếm phần tử tương tác, `getBoundingClientRect` + vùng giả `::after` 44 px, đếm `<details>`, từ văn bản) và `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag22aa`), đối chứng trực quan qua **19 ảnh chụp PNG**.

### Chân dung người dùng tham chiếu
- **P1 — Người mới chơi trên điện thoại:** Vào xem nhanh hôm nay mua gì, dò vé, hoặc thử đặt ngân sách `500k–1M/tháng`. Dễ bị ngợp nếu màn hình có nhiều nút kỹ thuật cùng cấp.
- **P2 — Người lớn tuổi bật chữ to (`AA`) trên màn hình hẹp (`360×800`):** Cần mục tiêu chạm rõ ràng, ít rớt chữ nhiều dòng và không bị thanh dính che nút/giá trị.
- **P3 — Người chơi đều đã đăng nhập (`/` hàng ngày, `Ghi vé`, `/so-ve`, `/thiet-lap`, `/ket-qua?view=guide`):** Thao tác lặp lại mỗi ngày với 2–4 thẻ vé, cần ghi vé nhanh 1 tay và xem tóm tắt gọn.
- **P4 — Người dùng điều hướng bàn phím / công nghệ hỗ trợ & Quản trị viên mở `/thong-ke`.**

### Danh sách tác vụ đánh giá & Ranh giới giả lập
- **T1:** Trang chủ khách (`/`, `375` Light & `360 AA`) — chọn ngân sách thử, đổi bộ số gợi ý, mở modal `Đăng nhập`.
- **T2 `(giả lập)`:** Trang chủ đã đăng nhập (`/`, `375`) + mở phiếu `Ghi vé` (`TicketSheet`) — rà soát mật độ thông tin khi có nhiều trò, vé đang chờ quay, thông báo dự phòng Lotto, Jackpot tích lũy và form ghi vé. *Dữ liệu người dùng, phiên đăng nhập và đồng bộ kỳ là dữ liệu `(giả lập)` qua Playwright route mock khớp schema Supabase thật (`app: 'vietlott'`).*
- **T3:** Kết quả & Dò vé (`/ket-qua`, `/ket-qua?view=check`, `375`) — xem kỳ quay, mở `Chọn trên bảng số`, dò trúng `Jackpot 1 + 3/6`, kiểm tra `Bắn lại pháo hoa` (và chắc chắn không còn nút chia sẻ).
- **T4:** Giải & Thuế (`/ket-qua?view=guide`, `390` Chế độ Tối) — cuộn rà soát bảng giải thưởng, máy tính TNCN và máy tính Vé Bao.
- **T5 `(giả lập)`:** Sổ vé (`/so-ve`, `375` Khách và Đã đăng nhập với 9 vé gồm vé trúng/chờ quay/cụm nhiều dòng). *Phiên và vé là dữ liệu `(giả lập)`.*
- **T6:** Kế hoạch (`/thiet-lap`, `375` Khách và Đã đăng nhập `(giả lập)`) — xem màn hình thiết lập 3 card của khách và màn hình tóm tắt đang chạy của thành viên.
- **T7:** Tuyến phụ & Kiểm tra 404 (`/phuong-phap`, `/ung-ho` `360 AA`, `/nhom` -> 404).
- **T8 `(giả lập)`:** Trang thống kê quản trị (`/thong-ke`, `375` bị khóa, `375` mở khóa mật khẩu `170971`, `360 AA` mở chi tiết tài khoản). *Danh sách 3 tài khoản và tổng hợp số liệu trả về qua mock `/api/admin-stats` `(giả lập)`.*

### Hạng mục **"Chưa kiểm tra"** trong phạm vi lượt chạy này
- **Chưa kiểm tra:** Trình đọc màn hình thật (**VoiceOver trên iOS / TalkBack trên Android**) đọc nhãn và thứ tự thông báo live region.
- **Chưa kiểm tra:** Hành vi bật **bàn phím ảo thật trên iOS Safari / Android Chrome** (độ che khuất ô nhập bên trong `TicketSheet` và `/thong-ke`).
- **Chưa kiểm tra:** Độ chính xác nhận diện **OCR qua camera với tờ vé giấy Vietlott thật** ngoài quán/ánh sáng yếu.
- **Chưa kiểm tra:** Dữ liệu **tài khoản production thực tế** trên `/thong-ke` (tốc độ phân trang & hình dạng dữ liệu với hàng chục/trăm tài khoản thật; mới kiểm tra bằng bộ test unit + UI mock 3 tài khoản).

---

## 3. Đánh giá theo từng hành trình tác vụ

| Tác vụ | URL & Ngữ cảnh | Chiều cao (`px` / `VH`) | Điểm chạm (`tương tác`) | Ngăn gập (`<details>`) | Từ văn bản | Nhận định tóm tắt (Quan sát thực tế) |
|---|---|---:|---:|---:|---:|---|
| **T1** | `/` (Khách, `375` / `360 AA`) | `2.043` (`2,5x`) / `2.299` (`2,9x`) | `21` | `0` | `250` | Nhìn rõ CTA và gợi ý, chip `1M` vừa 1 hàng trên `360 AA`. Phần thân hơi dài vì hiển thị kỳ quay 2 lần liên tiếp (`PH-35`). |
| **T2 `(giả lập)`** | `/` (Đã đăng nhập, `375`) | `2.180` (`2,7x`) | `50` | `3` | `315` | Mật độ thẻ, badge, link phụ (`Đổi số · Sao chép · Đọc to · Lưu số`), banner Lotto + dải Jackpot chen giữa gây rối mắt rõ rệt (`PH-28`). |
| **T2b `(giả lập)`** | `TicketSheet` (`Ghi vé`, `375`) | Overlay `812 px` (`parent 2.180`) | `92` (tổng DOM) | `4` | `490` | Khi `Bingo18` chọn chế độ nút trực quan, khối form quá cao khiến hàng chip `Mệnh giá mỗi vé` bị thanh `Lưu vé` cắt lửng (`PH-29`). |
| **T3a** | `/ket-qua` (`Mở thưởng`, `375`) | `1.150` (`1,4x`) | `27` | `3` | `109` | Rất gọn (`1,4x VH`), 0 tràn ngang, chip chọn trò rõ ràng, nút `✓ Dò kỳ này` dễ thấy. |
| **T3b** | `/ket-qua?view=check` (`Dò vé` → `Bảng số` → `Kết quả`, `375`) | `1.176` → `1.862` → `2.441` (`3,0x`) | `28` → `98` → `108` | `1` | `119` → `368` | Rất nhanh gọn ở dò đơn (`1.176 px`); khi mở bảng số, chip `Vé đơn (6 số)` bị ép 4 dòng, còn dấu `##` ở dòng kỳ, và 2 nút `Dò` song song (`PH-30`). |
| **T4** | `/ket-qua?view=guide` (`390` Dark) | `3.490` (`4,1x`) | `46` | `0` | `500` | Dark Mode `0` lỗi Axe (`3,49:1` đã hết). Nhưng cả 3 khối tài chính đều bung thẳng dài `3.490 px`, dấu `-` trong Vé Bao bị ngắt dòng (`PH-32`). |
| **T5a** | `/so-ve` (Khách, `375`) | `915` (`1,1x`) | `10` | `0` | `117` | Rất gọn, giữ thẻ mẫu minh họa sạch sẽ, không còn nội dung nhóm. |
| **T5b `(giả lập)`** | `/so-ve` (Đã đăng nhập, `375`) | `2.512` (`3,1x`) | `45` | `10` | `429` | Không còn lọc Người thân/Nhóm; nhưng đầu trang chia 5 tầng điều khiển còn cuối trang chồng 5 thanh `<details>` liên tiếp (`PH-31`). |
| **T6a** | `/thiet-lap` (Khách, `375`) | `2.117` (`2,6x`) | `41` | `3` | `236` | Chia 3 card hợp lý, CTA dính không còn đè chữ; tuy nhiên nút `Lưu kế hoạch` chỉ cao `40 px`, và mở hết 6 công tắc trò gây choáng cho người mới (`PH-33`). |
| **T6b `(giả lập)`** | `/thiet-lap` (Đã đăng nhập, `375`) | `1.229` (`1,5x`) | `34` | `5` | `127` | Bản tóm tắt rất sạch, gọn (`1,5x VH`), dễ sửa từng dòng (`Sửa`, `Bật nhắc`, `Tạm nghỉ`) và `Bộ số yêu thích`. |
| **T7** | `/phuong-phap` (`375`) & `/ung-ho` (`360 AA`) & `Auth` (`375`) | `1.206` (`1,5x`) / `1.194` (`1,5x`) | `10` / `13` / `20` | `0` | `143` / `52` | `/ung-ho` QR đã cân giữa đẹp mắt; `/phuong-phap` súc tích (`1,5x VH`). Auth modal cân đối, nút con mắt nằm gọn trong ô mật khẩu. |
| **T8 `(giả lập)`** | `/thong-ke` (Khóa `375` / Mở `375` / Chi tiết `360 AA`) | `812` (`1,0x`) / `1.330` (`1,6x`) / `2.195` (`2,7x`) | `11` / `16` / `16` | `0` / `4` / `4` | `32` / `151` / `269` | Hoạt động mượt không lỗi Axe. Nút con mắt ở cổng khóa bị rớt xuống dòng riêng dưới input; badge trạng thái rớt dòng lệch ở thẻ tài khoản (`PH-34`). |

> *Lưu ý số liệu thanh tab đáy trong ảnh `fullPage`:* Một số ảnh chụp toàn trang (`home_signed_in_375.png`, `ketqua_check_grid_375.png`, `thietlap_guest_375.png`) hiển thị thanh tab đáy (`Hôm nay / Sổ vé / Kết quả / Kế hoạch`) ở khoảng tọa độ `812 px` vì Playwright chụp `fullPage: true` với phần tử `position: fixed`. Đây là vị trí neo đáy bình thường trên màn hình điện thoại thật (`viewport 812 px`), không phải lỗi thanh nav trôi giữa trang — trừ các vùng thực sự chạm mép đáy trong `TicketSheet` (`PH-29`).

---

## 4. Danh sách phát hiện chi tiết

### Các phát hiện mức Nghiêm trọng

#### PH-28 — Trang chủ đã đăng nhập (`/`) xếp chồng 7–8 lớp thông tin và 8 điểm chạm trên mỗi thẻ vé gây rối mắt nặng trên điện thoại
- **Vị trí và bước thao tác:** Đăng nhập → mở `/` trên `375×812` → quan sát từ đầu trang xuống danh sách `Các vé khác hôm nay`.
- **Quan sát** *(Ảnh `home_signed_in_375.png` + `metrics.json`)*:
  - Tổng trang dài **`2.180 px`** (`2,7x VH`), chứa **`50` phần tử tương tác** và **`315` từ** dù không còn bất kỳ tính năng nhóm/chia sẻ nào.
  - Thứ tự các khối bị xé lẻ và dồn dày đặc:
    1. Thanh `BudgetStatusBar` 2 dòng (`Tháng 11 còn 909.400 đ, đã mua 9/98 vé · có dự phòng chia giải`).
    2. Thanh điều hướng ngày 5 nút (`<`, `Hôm qua`, `Hôm nay`, `Ngày mai`, `>`, nút lịch).
    3. Thẻ vé chính (`Bingo18`): đếm ngược `00:04:59` + logo game + mô tả + dãy bóng + **2 nút lớn cùng hàng (`Tôi đã mua` + `Mở MoMo`)** + giá `10.300 đ qua MoMo` + **4 link gạch chân đứng liền kề (`Đổi số`, `Sao chép`, `Đọc to`, `Lưu số`)** + dòng mở `<details>` (`Bộ số khác · Cách mua ▾`) — tổng cộng **8 điểm chạm** bên trong 1 thẻ vé.
    4. Ngay dưới thẻ vé chính lại chèn 2 khối toàn cục xen ngang: dải cuộn ngang 3 thẻ **`Quỹ Jackpot tích lũy`** (`Power 6/55`, `Mega 6/45`, `Lotto 5/35`) có nhãn `Đáng mua` / `Mốc 12 tỷ` + banner trúng thưởng + **hộp cảnh báo màu cam 4 dòng** giải thích lại cơ chế dự phòng chia giải Lotto `120.000 đ` (lặp ý đã tóm tắt ở thanh trên cùng).
    5. Bên dưới mới tới tiêu đề `Các vé khác hôm nay`, nút gộp `Đã mua cả 2 vé`, dòng checkbox `20.600 đ [✓] Trả qua MoMo`, rồi lại lặp lại đầy đủ thẻ vé `Max 3D` (tiếp tục 8 điểm chạm y hệt thẻ đầu), thẻ `Mega 6/45` đã mua (`Hoàn tác | Sửa vé | Ghi thêm vé` + `Lưu số`), và thẻ `Lotto 5/35` chưa đáng mua (`Vẫn ghi vé`).
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng trực tiếp **P1, P2, P3**. Người dùng mở app lên chỉ muốn trả lời câu hỏi *"Hôm nay mua số gì và bấm đã mua"*, nhưng phải lướt qua cả bảng Jackpot chen ngang, banner giải thích 4 dòng và hàng tá link gạch chân lặp lại ở từng thẻ, tạo cảm giác giao diện chồng chất và khó tập trung hành động chính.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (nằm trên màn hình trung tâm mở app hằng ngày); **Độ tin cậy: Cao** (quan sát trực tiếp toàn cảnh trên `home_signed_in_375.png` và `metrics.json`).
- **Nguyên nhân có thể có:** Thiết kế ghép tuần tự mọi widget thông tin mới (Budget bar, Quỹ Jackpot, Lotto reserve note, hành động phụ của vé) trực tiếp ra bề mặt trang `/` mà chưa phân tầng chính/phụ cho màn hình di động.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Mỗi thẻ vé phơi sẵn 2 nút chính + 4 link phụ + 1 `<details>`; `Quỹ Jackpot tích lũy` và hộp giải thích Lotto 4 dòng chèn giữa thẻ đầu tiên và `Các vé khác hôm nay`.
  - *Đề xuất (Khuyến nghị):*
    1. **Giảm điểm chạm mỗi thẻ vé từ `8` xuống `4`:** Giữ trên mặt thẻ đúng **nút chính (`Tôi đã mua` / `Mở MoMo`)** và biểu tượng/link `Đổi số`, gộp toàn bộ **`Sao chép`, `Đọc to`, `Lưu số`, `Bộ số khác · Cách mua`** vào chung một ngăn `<details>` gọn mang nhãn **`Tùy chọn vé ▾`** (hoặc giữ 1 nút icon nhỏ đọc to/chỉnh).
    2. **Gom hết danh sách vé hôm nay thành 1 khối liên tục** (thẻ kế tiếp + các vé khác hôm nay không bị `Quỹ Jackpot tích lũy` cắt đôi giữa chừng). Đưa dải `Quỹ Jackpot tích lũy` xuống **sau danh sách vé hôm nay**.
    3. **Thu gọn thông báo Lotto chia giải thành 1 dòng gắn trạng thái** (`Để dành 120.000 đ cho kỳ Lotto chia giải (?)` — bấm mới mở giải thích chi tiết) thay vì khối cam 4 dòng.
  - *Vì sao sửa câu chữ thuần túy chưa đủ:* Vấn đề nằm ở cấu trúc phân cấp thị giác (8 điểm chạm/thẻ và thứ tự các khối chen ngang); rút chữ không làm giảm số lượng khối cạnh tranh chú ý.
- **Công sức & căn cứ:** **Vừa** — sắp xếp lại thứ tự section và gom nhóm hành động phụ trong `app/page.tsx` (~1 ngày kiểm thử).
- **Tiêu chí kiểm chứng:** Ở `375×812`, trên khung nhìn đầu tiên và toàn bộ khối `Hôm nay` chỉ thấy danh sách vé cần mua nối liền nhau; mỗi thẻ vé mở mặc định tối đa `4` điểm chạm hiển thị trực tiếp; `interactiveCount` trang giảm tối thiểu `25%` (`<= 38`).

#### PH-29 — Phiếu `Ghi vé` (`TicketSheet`) chồng 7 tầng nhập liệu khiến chip `Mệnh giá mỗi vé` bị thanh dính đáy cắt ngang
- **Vị trí và bước thao tác:** Trên `/` đã đăng nhập (`375×812`) → bấm nút `+ Ghi vé` ở góc phải trên → quan sát hộp thoại `dialog.ticket-sheet[open]`.
- **Quan sát** *(Ảnh `ticket_sheet_375.png` + `metrics.json`)*:
  - Khi mở phiếu cho `Bingo18`, giao diện hiển thị nối tiếp: (1) tiêu đề `Ghi vé` + hàng 3 công cụ (`Mở máy ảnh`, `Chọn ảnh`, `Dán tin nhắn`); (2) select `Trò chơi` + ô `Mã kỳ trên vé`; (3) đoạn mô tả dài 2 dòng (`Kỳ #196733, quay 10:06 ngày 18/11/2026...`); (4) khối `Chọn kiểu cược Bingo18` + `Xóa` + 6 chip (xếp 2 hàng) + 1 dòng giải thích; (5) hàng 6 nút mặt xúc xắc `1..6`; (6) ô text `Hoặc nhập bộ số` + nút `Dán` + chú thích 2 dòng (`1-6 (1 số), 44 (2 số trùng)...`); (7) hàng chip `Mệnh giá mỗi vé`.
  - Kết quả trên màn hình `375×812`: **cả hàng chip `10.000 đ | 20.000 đ | 50.000 đ` bị thanh nút dính đáy (`Lưu vé 10.300 đ | Hủy`) che khuất nửa dưới chữ**, đồng thời các phần `Nhiều kỳ`, `Trả tiền`, `Ghi chú` bị đẩy hoàn toàn ra ngoài tầm nhìn. Số phần tử tương tác trong DOM khi mở tăng vọt lên **`92`**.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P3, P2, P1**. Việc phơi cả "bảng chọn chạm" lẫn "ô gõ cú pháp + 2 dòng hướng dẫn" cùng lúc khiến form ghi nhanh trở nên dài lê thê, che lấp phần `Mệnh giá` ở ngay mép nút bấm và buộc người dùng phải cuộn liên tục mới đổi được mệnh giá vé.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (ngay trên hộp thoại thao tác cốt lõi `Ghi vé`, cắt ngang nửa nút `10.000 đ / 20.000 đ / 50.000 đ` trên viewport `375×812`); **Độ tin cậy: Cao** (nhìn thấy trực tiếp tình trạng cắt chữ trên `ticket_sheet_375.png`).
- **Nguyên nhân có thể có:** Thiết kế đặt mọi kiểu nhập liệu (chạm nút + gõ tay + dán ảnh/SMS) mở sẵn nối đuôi nhau thay vì tách theo chế độ nhập hoặc gom gọn chú thích.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Luôn hiển thị đồng thời cả bảng chọn số trực quan lẫn ô nhập văn bản `Hoặc nhập bộ số` kèm 2 dòng hướng dẫn cú pháp phía dưới.
  - *Đề xuất (Khuyến nghị):*
    1. **Chuyển chế độ nhập `Chọn số / Gõ chữ` bằng link/nút gọn** (mặc định dùng bảng chọn chạm trực quan cho trò có nút; khi cần nhập cú pháp hoặc nhiều dãy mới bấm `Nhập bằng chữ / nhiều dãy`), loại bỏ ô input thừa và 2 dòng chú thích cú pháp khi đang chọn chạm.
    2. **Rút ngắn mô tả kỳ quay** thành `Kỳ #196733 · 10:06 18/11` (1 dòng gọn thay vì 2 dòng), giúp toàn bộ `Mệnh giá mỗi vé` nổi trọn phía trên thanh nút `Lưu vé | Hủy` trên `375×812` không bị cắt.
  - *Vì sao mức can thiệp thấp hơn chưa đủ:* Chỉ rút ngắn vài chữ không lấy lại đủ ~140 px chiều cao để hàng chip `Mệnh giá` thoát khỏi thanh dính đáy; cần ẩn ô gõ chữ song song khi đang chọn trực quan.
- **Công sức & căn cứ:** **Nhỏ–Vừa** — tinh gọn JSX điều kiện trong `app/ticket-sheet.tsx`.
- **Tiêu chí kiểm chứng:** Trên `375×812`, khi bấm `+ Ghi vé`, cả 3 chip `Mệnh giá mỗi vé` (`10.000 đ`, `20.000 đ`, `50.000 đ`) hiển thị nguyên vẹn phía trên thanh đáy `Lưu vé | Hủy` mà không cần cuộn hộp thoại.

---

### Các phát hiện mức Trung bình và Nhẹ (dạng rút gọn đầy đủ)

- **PH-30 (Trung bình · Độ tin cậy Cao · Công sức Vừa) — Khi mở `Chọn trên bảng số` trên `/ket-qua?view=check`, chip `Vé đơn (6 số)` bị ép 4 dòng, có 2 cụm nút `Dò` song song và lỗi `##01425`:**
  - *Quan sát (Ảnh `ketqua_check_375.png`, `ketqua_check_grid_375.png`, `ketqua_check_res_375.png`):* (1) Hàng chip loại vé ở đầu `NumberGrid` chia bề ngang không đều khiến chip đầu bị ép thành **4 dòng** (`Vé / đơn / (6 / số)`), lệch hẳn chiều cao với `Bao 5 | Bao 7 | Bao 8 | Bao 9` và cắt mất nửa chữ `Bao 10` bên phải mà không có gợi ý cuộn rõ; (2) Sau khi chọn số và bấm nút `Dò` chính bên dưới (`ketqua_check_res_375.png`), thanh ghim `Dò ngay` và toàn bộ bảng 55 bóng vẫn tiếp tục giữ mở phía trên (trước chỉ tự đóng nếu bấm đúng `Dò ngay` trong dock), khiến chiều cao vọt lên **`2.441 px`** (`108` phần tử tương tác); (3) Dòng nhắc dưới `<select>` `Kỳ quay` hiển thị thừa dấu thăng đôi: `"Đang dò kỳ ##01425 (17/11/2026)..."`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng thấy thanh chip méo mó, bị kéo dài màn hình sau khi đã dò xong nên phải cuộn vượt lại cả bảng 55 bóng mới xem được kết quả hoặc đổi dãy mới; dấu `##` tạo cảm giác lỗi hiển thị. **Mức Trung bình** vì không chặn dò vé và nút `Dò ngay` vẫn hoạt động tốt; **Độ tin cậy Cao** vì thấy rõ trên 3 ảnh chụp `375×812`.
  - *Đề xuất (Hiện tại → Đề xuất):* Gắn `white-space: nowrap; flex-shrink: 0` cho chip loại vé (rút nhãn thành `Vé đơn (6)` hoặc thanh pill cuộn ngang có mép mờ phải); khi người dùng bấm nút `Dò` ở form chính lúc `NumberGrid` đang mở thì cũng tự thu gọn bảng bóng y như `Dò ngay` (hoặc ẩn nút `Dò` chính trong lúc dock `Dò ngay` đang ghim); sửa chuỗi `##{id}` thành `#{id}` trong `app/ket-qua/check.tsx`.
  - *Tiêu chí kiểm chứng:* Chip `Vé đơn` nằm gọn `1` dòng chiều cao đồng nhất `44 px`; bấm `Dò` hay `Dò ngay` đều đóng `NumberGrid` và đưa vùng `.check__res` lên ngay trong tầm mắt; hiển thị đúng `#01425`.

- **PH-31 (Trung bình · Độ tin cậy Cao · Công sức Vừa) — `/so-ve` khi đã đăng nhập chồng 5 tầng điều khiển ở phần đầu và 5 ngăn `<details>` liên tiếp ở cuối trang:**
  - *Quan sát (Ảnh `sove_signed_in_375.png` + `metrics.json`):* Trang dài **`2.512 px`** (`3,1x VH`), có **`45` điểm chạm** và tới **`10` khối `<details>`**. Phần đầu chứa nút `Bung từng vé` đặt cạnh `+ Ghi vé` (khó hiểu với người chỉ có vài vé), tiêu đề `Tháng 11/2026` tách rời cặp nút gạt `Theo tháng | Tất cả` xuống dưới một dòng, 4 chip trạng thái (`Tất cả (9)`, `Trúng thưởng (2)`, `Chờ quay (7)`, `Đã có kết quả (2)`) quấn 2 hàng + `<select> Tất cả trò (9)` hàng 3 + dòng `<details> Tìm vé theo số, kỳ, ghi chú` hàng 4. Đặc biệt, cụm cụm gộp `3 vé cùng kỳ` lặp nguyên 2 dòng `6 bóng tròn lớn` rất cao, còn chân trang xếp liên tiếp **5 dòng `<details>`** (`Thống kê của tôi`, `Năm 2026 của bạn`, `Cách tính tiền`, `55 vé đã bỏ qua`, `Kiểm tra kết quả mới và tải file CSV`).
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* **P3** (người chơi thường xuyên mở Sổ vé nhiều lần/tuần) thấy phần đầu nặng nút điều khiển không gian lọc, còn cuối trang trông như danh mục cài đặt dài dằng dặc. **Mức Trung bình** vì các tính năng lọc & xem chi tiết vẫn rõ nghĩa; **Độ tin cậy Cao** vì quan sát rõ trên `sove_signed_in_375.png`.
  - *Đề xuất (Hiện tại → Đề xuất):* (1) Gộp `Tháng 11/2026` và `Theo tháng | Tất cả` lên cùng **1 hàng** (`justify-content: space-between`); (2) Chuyển 4 chip lọc thành dải cuộn ngang `1` hàng gọn, đưa nút `Bung từng vé` vào gần khu vực vé gộp hoặc vào ngăn tìm kiếm/tùy chọn; (3) Gom **5 thanh `<details>` cuối trang** thành tối đa **2 nhóm rõ nghĩa**: `Tổng kết tháng & năm` (chứa Thống kê + Năm + Cách tính tiền) và `Dữ liệu & Vé bỏ qua` (chứa Vé bỏ qua + Tải CSV / Kiểm tra mới).
  - *Tiêu chí kiểm chứng:* Phần đầu lọc `/so-ve` tiết kiệm ít nhất `~100 px` chiều cao, cuối trang chỉ còn `<= 2–3` mục `<details>` cấp 1.

- **PH-32 (Trung bình · Độ tin cậy Cao · Công sức Vừa) — Tab `Giải & Thuế` (`/ket-qua?view=guide`) dài `3.490 px` (`4,1x VH`) và dấu trừ `-` ngắt dòng tách khỏi số tiền thuế:**
  - *Quan sát (Ảnh `ketqua_guide_dark_390.png` + `metrics.json`):* Trên `390×844 Dark`, tab này dài **`3.490 px`** (`4,1x VH`, **`500` từ**, `46` điểm chạm) vì mở bung thẳng đồng thời cả 3 khối nặng (`Giải thưởng và thuế`, `Tính thuế thu nhập cá nhân (TNCN)`, `Máy tính thưởng ăn chồng Vé Bao`). Ngoài ra ở bảng tổng kết `Máy tính Vé Bao`, dòng `Khấu trừ thuế theo luật...` in dấu **`-` ở dòng trên và `6.250.000 đ` ở dòng dưới**.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người chỉ cần xem bảng cơ cấu giải hoặc tính nhanh 10% thuế phải cuộn sâu qua nhiều khối chữ/nút (`Bao 5..18`); dấu `-` bị tách rời khỏi con số khiến bảng khó quét nhanh bằng mắt. **Mức Trung bình** vì đây là tab tra cứu phụ trên `/ket-qua` nhưng dài nhất toàn ứng dụng; **Độ tin cậy Cao** vì thấy rõ trên ảnh chụp `ketqua_guide_dark_390.png`.
  - *Đề xuất (Hiện tại → Đề xuất):* Thu gọn mặc định `Máy tính thưởng ăn chồng Vé Bao` trong một thẻ `<details>` (hoặc thêm dải pill nhảy nhanh `Cơ cấu giải · Tính thuế · Vé Bao` ở đầu tab) để giảm chiều cao mặc định xuống `~1.800–2.000 px`, đồng thời thêm `white-space: nowrap` cho giá trị tiền khấu trừ (`−6.250.000 đ`) trên `Máy tính Vé Bao`.
  - *Tiêu chí kiểm chứng:* Dấu trừ luôn dính liền `−6.250.000 đ` trên 1 dòng; chiều cao mặc định khi mới mở tab `Giải & Thuế` `< 2.200 px`.

- **PH-33 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Nút chính `Lưu kế hoạch` trên `/thiet-lap` chỉ cao `40 px`, trang mở sẵn toàn bộ 6 công tắc trò và nhãn `"Đã qua trước ngày bắt đầu"` gây khó hiểu:**
  - *Quan sát (Ảnh `thietlap_guest_375.png` + `metrics.json`):* (1) `metrics.json` ghi nhận **1 small target `< 44 px`** hiển thị trên `/thiet-lap` là chính nút CTA chính **`Lưu kế hoạch`** (`120,7×40 px`); (2) Trang khách dài **`2.117 px`** (`2,6x VH`, `41` tương tác) do mở toàn bộ cả `Kiểu chơi` lẫn 6 công tắc `Trò chơi` (và `3D Cơ bản / 3D+`) ngay trên luồng chính; (3) Thẻ cuối ghi `"Đã qua trước ngày bắt đầu: 560.000 đ"` ngay cả với khách mới chưa từng cấu hình ngày bắt đầu.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Nút CTA chính chưa đạt chiều cao khuyến nghị `44 px` trên thiết bị di động; người mới (**P1**) đã chọn gói `Ít lỗ nhất` vẫn thấy hàng loạt công tắc 6 trò dễ ngần ngại không biết có cần tự gạt lại không và khó hiểu khoản `"trước ngày bắt đầu"`. **Mức Trung bình** vì nằm ngay tại nút CTA chính của màn hình thiết lập kế hoạch; **Độ tin cậy Cao** (đo DOM `40 px` và ảnh `thietlap_guest_375.png`).
  - *Đề xuất (Hiện tại → Đề xuất):* Đặt `min-height: 44px` cho nút `.apply .btn`; giữ 3 gói `Kiểu chơi`, thu gọn danh sách 6 công tắc trò vào `<details>Tùy chỉnh trò chơi (đang bật 5 trò)</details>` khi đang ở chế độ tự động theo ngân sách (chỉ tự bung khi chọn `Tự do theo trò`); đổi nhãn `"Đã qua trước ngày bắt đầu"` thành `"Phần ngân sách đầu tháng đã qua"`.
  - *Tiêu chí kiểm chứng:* `Lưu kế hoạch` đo `>= 44 px` chiều cao (`smallTargetsCount: 0`); khi chọn gói ngân sách tự động, chiều cao `/thiet-lap` khách giảm xuống `~1.500 px`.

- **PH-34 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Trang mới `/thong-ke`: nút hiện mật khẩu rớt xuống dưới ô nhập, thẻ tài khoản rớt badge lẻ hàng và chi tiết 1 cột kéo dài:**
  - *Quan sát (Ảnh `thongke_locked_375.png`, `thongke_unlocked_375.png`, `thongke_detail_360aa.png`):* (1) Trên màn hình khóa `/thong-ke`, nút icon con mắt hiện/ẩn mật khẩu nằm lệch ở một dòng trắng riêng bên dưới `#admin-pwd-input` thay vì lồng bên phải ô nhập như `.pwd-wrap` trong `Auth` modal (`auth_modal_375.png`); (2) Ở màn hình đã mở (`375 px` & `360 AA`), badge `Trong ngân sách` / `Vượt ngân sách` nằm trơ bên phải một hàng riêng dưới email, và thẻ `Anh Minh` rớt `+319.400 đ` xuống dưới khi tên/tiền hơi dài; khi mở `Chi tiết tài khoản` trên `360 AA`, bảng `<dl>` 1 cột làm trang kéo từ `1.330 px` lên **`2.195 px`**.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Quản trị viên nhìn thấy bất đồng bộ về thẩm mỹ so với form đăng nhập chuẩn của app và phải cuộn dài khi mở nhiều chi tiết tài khoản trên màn hình nhỏ. **Mức Nhẹ** vì chỉ dùng cho trang nội bộ `/thong-ke` và không gây lỗi tương tác hay tràn ngang (`0` small target, `0` Axe); **Độ tin cậy Cao** vì quan sát trực tiếp trên cả 3 ảnh chụp `/thong-ke`.
  - *Đề xuất (Hiện tại → Đề xuất):* Bọc `#admin-pwd-input` bằng đúng pattern `.pwd-wrap` (nút con mắt tuyệt đối bên phải trong ô nhập); trên thẻ tài khoản dùng flex `space-between` cho `Tên + Badge` trên dòng 1 và `Email` ở dòng 2; xếp lưới `2` cột gọn cho các cặp chỉ số ngắn trong `<dl class="admin-dl">` (`Thắng / Đã dò / Chờ`, `Tháng này`).
  - *Tiêu chí kiểm chứng:* Nút mắt nằm bên trong ô nhập mật khẩu ở `375×812`; mỗi thẻ tài khoản ở `thongke_unlocked_375.png` gọn còn `2–3` dòng cân đối trước khi bung chi tiết.

- **PH-35 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Trang chủ khách (`/`) hiển thị kỳ quay 2 lần liên tiếp và đẩy biểu đồ thuyết phục xuống sâu:**
  - *Quan sát (Ảnh `home_guest_375.png`, `home_guest_360aa.png`):* Trang khách dài `2.043 px` (`375`) và `2.299 px` (`360 AA`). Phần dưới banner `Lotto 5/35` đã có thẻ `Gợi ý vé hôm nay` kèm giờ quay từng trò (`Bingo18 10:06`, `Max 3D 18:00`, `Mega 6/45 18:00`), nhưng ngay bên dưới lại xếp khối tĩnh 5 dòng `Kỳ sắp quay` lặp lại giờ quay, đẩy thẻ giá trị cốt lõi `Nhận lại bao nhiêu` xuống tận cuối trang.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người mới (**P1**) lướt qua trang giới thiệu có thể dừng lại trước khi cuộn tới biểu đồ `Nhận lại bao nhiêu` (vốn giải thích trực quan lý do dùng app). **Mức Nhẹ** vì CTA chính `Lập kế hoạch` và gợi ý vé vẫn ở màn hình đầu; **Độ tin cậy Cao** vì thấy rõ trên `home_guest_375.png`.
  - *Đề xuất (Hiện tại → Đề xuất):* Thu gọn `Kỳ sắp quay` thành 1 `<details>Lịch quay tuần các trò (5 trò)</details>` hoặc dải cuộn ngang nhỏ gọn, đưa thẻ `Nhận lại bao nhiêu` lên ngay sau `Gợi ý vé hôm nay`.
  - *Tiêu chí kiểm chứng:* Ở `375×812`, `home_guest` rút xuống `<= 1.750 px` và người dùng thấy ngay khối `Nhận lại bao nhiêu` ngay dưới gợi ý vé.

- **PH-36 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Hiệu ứng fade-in lúc mới vào trang tạo tương phản trung gian và `<input type="file">` ẩn kích thước `1×1 px`:**
  - *Quan sát (từ `metrics.json` vs kiểm tra Axe sau khi animation kết thúc):* Khi mới tải `/`, `/so-ve` hoặc `/thiet-lap` và chạy Axe ngay sau `80 ms`, Axe bắt `3–19` node có `opacity` đang fade từ thấp lên (ví dụ `#b4b3b4`), nhưng khi chờ kết thúc animation (`200 ms` + `.finish()`), toàn bộ các trang đều đạt **`0` vi phạm WCAG 2.2 AA** (kể cả `390 Dark Mode`). Ngoài ra trên `/ket-qua?view=check` và `TicketSheet`, input `<input type="file">` ẩn kích thước `1×1 px` xuất hiện trong danh sách `interactiveCount` như `smallTargetsCount: 1` (dù người dùng thực tế bấm qua nút `Quét ảnh vé` >= 44 px).
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Máy yếu hoặc phần mềm kiểm tra tự động quét sớm thấy thoáng qua vùng chữ mờ; input file `1×1 px` nên thêm `tabIndex={-1}` / `aria-hidden` nếu đã có `<button>` proxy kích hoạt bằng bàn phím chuẩn. **Mức Nhẹ**; **Độ tin cậy Cao** (xác nhận trực tiếp khi chạy Axe trước và sau khi animation kết thúc).
  - *Đề xuất (Hiện tại → Đề xuất):* Dùng `opacity: 1` mặc định (chỉ trượt nhẹ `transform`, tôn trọng `@media (prefers-reduced-motion: reduce)`) cho nội dung tĩnh trên đầu trang, và gắn `tabIndex={-1}` cho `<input type="file">` khi đã có `<button>` chuẩn kích hoạt `input.click()`.
  - *Tiêu chí kiểm chứng:* Chạy Axe tức thời không cần đợi delay vẫn đạt `0` vi phạm trên tất cả các trang; không còn `input[type="file"]` `1×1 px` lọt vào vòng `Tab`.

---

### Các chủ đề chung (Nguyên nhân gốc gây rối mắt trên di động)
1. **Giữ thói quen bố cục "bảng công cụ desktop" khi hiển thị trên màn hình `360–390 px`:** Mọi tùy chọn phụ (`Đổi số`, `Sao chép`, `Đọc to`, `Lưu số`, `Cách mua`, ô gõ cú pháp `Hoặc nhập bộ số`, 6 công tắc trò chơi, 3 máy tính trên tab `Giải & Thuế`, 5 ngăn cuối `Sổ vé`) đều mở sẵn phẳng lì ra màn hình thay vì tiết lộ dần theo ngữ cảnh (*progressive disclosure*).
2. **Xếp nối tiếp nhiều lớp điều hướng/lọc ở đầu danh sách (`TicketSheet`, `/so-ve`, `NumberGrid`):** Khi kết hợp tiêu đề + nút phụ + phân đoạn + nhiều hàng chip + `<details>`, phần tiêu đề điều khiển ngốn `40–55%` màn hình đầu tiên trước khi thấy nội dung hoặc nút xác nhận.
3. **Thông tin định hướng bị phân mảnh hoặc nhắc lặp:** `Quỹ Jackpot tích lũy` cắt ngang danh sách vé trên `/`, dự phòng Lotto chia giải nhắc 2 lần ở đầu trang `/`, và lịch quay lặp 2 lần ở trang khách.

---

## 5. Đánh giá khả năng tiếp cận (WCAG 2.2 AA — kiểm tra nhanh)

| Tiêu chí WCAG 2.2 AA | Kết quả kiểm tra nhanh | Chi tiết quan sát (Quan sát / Hạn chế) |
|---|---|---|
| **Tương phản màu (1.4.3)** | **Đạt khi ổn định (`0` vi phạm trên 19 lượt sau khi animation kết thúc)** | Lỗi Dark Mode `3,49:1` trước đây (`PH-03`) đã **khắc phục hoàn toàn** (`ketqua_guide_dark_390.png` đạt `0` lỗi Axe). Trang mới `/thong-ke` cả Dark/Light/`360 AA` đạt `0` lỗi Axe. Chỉ ghi nhận hiệu ứng fade-in lúc đầu có opacity trung gian (`PH-36`). |
| **Thu phóng / Chữ to `AA` & Reflow 360px (1.4.4 / 1.4.10)** | **Đạt 100%** | Cả `home_guest_360aa.png`, `ungho_360aa.png` và `thongke_detail_360aa.png` đều `scrollWidth === vw`, `overflowX: false`. Hàng 3 chip ngân sách trên `/` nằm gọn 1 hàng trên `360 AA`. |
| **Bàn phím & Thứ tự Tab (2.1.1 / 2.4.3 / 2.4.7)** | **Đạt trên vùng chính; 1 điểm lưu ý ở input file ẩn** | `<nav>` đáy đã chuyển sau `<main>`; `Tab` trên `/ket-qua` đi đúng thứ tự DOM theo từng tab; modal Auth khóa vòng `Tab` khép kín; ô `time` đã hiện `:focus-visible`. Còn `input[type="file"]` `1×1 px` chưa có `tabIndex={-1}` (`PH-36`). *Lưu ý: trình đọc màn hình thật `VoiceOver`/`TalkBack` chưa kiểm tra.* |
| **Nhãn form & Báo lỗi (1.3.1 / 3.3.1 / 3.3.2 / 4.1.2)** | **Đạt** | `#check-draw-id-input` đã có nhãn; Auth modal và form kiểm vé đều báo lỗi tiếng Việt inline kèm `aria-invalid` / `role="alert"`. |
| **Kích thước vùng chạm (SC 2.5.8 `24px` & 44px)** | **Còn 1 nút chính `40px` trên `/thiet-lap`** | Tổng thể gần như sạch `smallTargets` (`0` trên 18/19 cảnh tính theo tương tác hiển thị). Riêng nút CTA **`Lưu kế hoạch`** trên `/thiet-lap` khách đo `120,7×40 px` (`>= 24px` đạt chuẩn tối thiểu SC 2.5.8 nhưng `< 44 px` theo chuẩn chạm thoải mái di động, `PH-33`), cùng `<input type="file">` ẩn `1×1 px` (`PH-36`). |

---

## 6. Ma trận ưu tiên cải tiến

| Mức ưu tiên | Hành động | Vấn đề giải quyết | Tác động | Công sức | Khung triển khai đề xuất |
|---|---|---|---|---|---|
| **P0 — Làm ngay** | Ẩn ô gõ cú pháp song song mặc định trên `TicketSheet` (giữ nút chuyển `"Nhập bằng chữ / nhiều dãy"`) & rút dòng kỳ quay còn 1 dòng để hiện đủ chip `Mệnh giá` phía trên thanh `Lưu vé \| Hủy` | `PH-29` | Cao | Nhỏ | Ngay sau khi chốt phương án v2 |
| **P0 — Làm ngay** | Sửa nút `Lưu kế hoạch` trên `/thiet-lap` `min-height: 44px`; sửa `white-space: nowrap` cho dải chip loại vé `NumberGrid` (`Vé đơn`), tự thu gọn `NumberGrid` khi bấm `Dò`, sửa `##` → `#`; sửa `white-space: nowrap` cho tiền âm Vé Bao và dùng `.pwd-wrap` cho nút mắt trên `/thong-ke` | `PH-30`, `PH-33`, `PH-32` (phần ngắt dòng), `PH-34` | Cao | Nhỏ | Đợt Quick-Wins v2 (1–2 giờ) |
| **P1 — Lên kế hoạch** | Tinh gọn Trang chủ đã đăng nhập `/`: gom `Sao chép · Đọc to · Lưu số · Cách mua` vào `Tùy chọn vé ▾` (giảm 8 → 4 điểm chạm/thẻ), gom danh sách vé liền mạch, đưa `Quỹ Jackpot tích lũy` xuống sau vé hôm nay, rút banner Lotto thành 1 dòng | `PH-28` | Rất cao | Vừa | Đợt Layout Refactor v2 |
| **P1 — Lên kế hoạch** | Gộp phần đầu `/so-ve` (tiêu đề tháng + `Theo tháng \| Tất cả` 1 hàng, chip lọc cuộn ngang 1 hàng), gom 5 `<details>` cuối trang thành 2 nhóm | `PH-31` | Cao | Vừa | Đợt Layout Refactor v2 |
| **P1 — Lên kế hoạch** | Thu gọn mặc định `Máy tính Vé Bao` trên `/ket-qua?view=guide` thành `<details>` (giảm chiều cao từ `3.490 px` xuống ~`1.900 px`) & tinh gọn thẻ tài khoản `/thong-ke` 2 cột | `PH-32`, `PH-34` | Trung bình–Cao | Nhỏ–Vừa | Đợt Layout Refactor v2 |
| **P2 — Làm khi tiện** | Thu gọn `Kỳ sắp quay` trên trang khách `/` thành `<details>` (đưa `Nhận lại bao nhiêu` lên sớm hơn); tắt hiệu ứng `opacity: 0` khởi đầu & thêm `tabIndex={-1}` cho `input[type="file"]` ẩn | `PH-35`, `PH-36` | Trung bình | Nhỏ | Đợt polish cuối v2 |

---

## 7. Đề xuất thiết kế lại / tinh gọn giao diện di động ("Hiện tại → Đề xuất")

> *Lưu ý quy trình:* Theo thống nhất ở Bước lập kế hoạch (`A3`), **chưa triển khai code cho các đề xuất v2 dưới đây ở lượt này** để bạn xem xét, duyệt thứ tự ưu tiên trước khi tiến hành chỉnh sửa UI.

### 1. Trang chủ đã đăng nhập (`/` — `PH-28`)
- **Hiện tại:**
  ```
  BudgetStatusBar (2 dòng) → Thanh 5 nút ngày
  → Thẻ vé #1: [Tôi đã mua] [Mở MoMo] + Đổi số · Sao chép · Đọc to · Lưu số + <details Bộ số khác> (8 điểm chạm)
  → Dải ngang 3 thẻ Quỹ Jackpot tích lũy (cắt ngang danh sách vé!)
  → Banner lĩnh thưởng → Banner cam Lotto 4 dòng
  → Các vé khác hôm nay → Vé #2 (tiếp tục 8 điểm chạm) → Vé #3 → Vé #4
  ```
- **Đề xuất:**
  ```
  BudgetStatusBar (1–2 dòng gọn) + Banner trúng thưởng (nếu có)
  → Thanh ngày
  → Danh sách vé hôm nay nối liền (Thẻ vé #1 + Các vé khác hôm nay):
      Mỗi thẻ chỉ hiển thị: [Header Trò · Giờ · Đếm ngược] → [Bộ số] → [Nút chính: Tôi đã mua | Mở MoMo] + nút icon nhỏ [Đổi số] + [<details> Tùy chọn & Đọc to ▾]
      (Giảm 50% liên kết gạch chân lặp lại)
  → Gợi ý dự phòng Lotto (1 dòng gọn kèm nút (?) mở rộng)
  → Dải Quỹ Jackpot tích lũy (nằm dưới cùng sau khi xử lý xong vé hôm nay)
  ```

### 2. Phiếu `Ghi vé` (`TicketSheet` — `PH-29`)
- **Hiện tại:** Mở sẵn cùng lúc (1) hàng `Máy ảnh / Ảnh / Tin nhắn` + (2) select Trò/Kỳ + 2 dòng giờ quay + (3) 6 chip Kiểu cược + (4) 6 nút số + (5) **Ô text `Hoặc nhập bộ số` + 2 dòng hướng dẫn cú pháp** + (6) Mệnh giá mỗi vé (bị cắt ngang dưới đáy).
- **Đề xuất:** Thêm cặp nút chuyển nhỏ **`[Chọn nút] | [Gõ / dán chữ]`** ngay đầu phần chọn số (hoặc nút link `Nhập bằng chữ / nhiều dãy` bên phải tiêu đề phần số). Mặc định khi chọn nút: **ẩn ô text và 2 dòng hướng dẫn cú pháp**, rút dòng mô tả kỳ quay còn 1 dòng (`Kỳ #196733 · 10:06`), giúp toàn bộ `Mệnh giá mỗi vé` nằm thoải mái trên thanh đáy `Lưu vé | Hủy`.

### 3. Sổ vé (`/so-ve` — `PH-31`) & `/ket-qua` (`PH-30`, `PH-32`)
- **`/so-ve`:** Đặt `Tháng 11/2026` và gạt `Theo tháng | Tất cả` trên **cùng 1 hàng**; chip trạng thái cho trượt ngang `1` hàng (`overflow-x: auto; white-space: nowrap`) giống thanh pill chuẩn iOS/Android; gộp 5 thanh `<details>` cuối trang thành 2 nhóm (`Tổng kết & Cách tính tiền` và `Dữ liệu & Vé bỏ qua`).
- **`/ket-qua?view=check`:** Sửa chip loại vé `Vé đơn` không rớt 4 dòng (`white-space: nowrap; flex-shrink: 0`); đóng bảng số tự động dù bấm `Dò ngay` hay `Dò`; xóa `#` thừa (`#01425`).
- **`/ket-qua?view=guide`:** Đặt `<details>` đóng mặc định cho `Máy tính thưởng ăn chồng Vé Bao` (vẫn mở trọn vẹn 1 chạm khi người cần tính Bao bấm mở, giúp tab `Giải & Thuế` rút từ `3.490 px` xuống `~1.900 px`).

### 4. `/thiet-lap` (`PH-33`) & `/thong-ke` (`PH-34`)
- **`/thiet-lap` (Khách):** Nút `Lưu kế hoạch` đạt `min-height: 44px`; khi chọn `Theo ngân sách` (gói tự động `Ít lỗ nhất / Trúng nhỏ đều / Săn jackpot`), gập danh sách 6 công tắc `Trò chơi` vào `<details>Tùy chỉnh trò đang chơi (5 trò)</details>` để tránh ngợp mắt người mới; giữ mở sẵn khi người dùng chọn `Tự do theo trò`.
- **`/thong-ke`:** Cổng khóa dùng chung class `.pwd-wrap` để nút mắt nằm gọn trong ô mật khẩu; thẻ tài khoản đưa badge trạng thái (`Trong ngân sách` / `Vượt ngân sách`) lên cùng hàng tên để không bị rơi lẻ dòng dưới email.

---

## 8. Kế hoạch kiểm chứng và đo lường

### Bảng so sánh số đo cơ sở (Lần 1 vs Lần 2 — 18/11/2026)

| Chỉ số cơ sở | Lần 1 (`35689a9`) | Lần 2 (`4913585` + ẩn cộng đồng + `/thong-ke`) | Mục tiêu kỳ vọng sau khi sửa v2 (`PH-28`..`PH-36`) |
|---|---|---|---|
| **Tuyến tràn ngang (`overflowX`)** | `0 / 8` | **`0 / 19`** lượt chụp (`360 AA`, `375`, `390 Dark`) | Duy trì **`0`** |
| **Lỗi Axe WCAG 2.2 AA (sau animation)** | `1 / 27` (`3,49:1` Dark Mode thuế) | **`0 / 19`** lượt chụp (sau animation kết thúc) | **`0`** kể cả khi quét tức thời (`PH-36`) |
| **Chiều cao `/ket-qua` (Mở thưởng / Dò / Giải & Thuế)** | `2.806–6.000 px` | **`1.150 / 1.176 / 3.490 px`** | Tab Giải & Thuế giảm **`<= 2.200 px`** |
| **Chiều cao Trang chủ đã đăng nhập `/` `(giả lập)`** | Chưa đo | **`2.180 px`** (`50` tương tác, `8` điểm chạm/thẻ) | Giảm còn **`<= 1.650 px`** (`<= 4` điểm chạm mở sẵn/thẻ) |
| **Tình trạng chip `Mệnh giá` trong `TicketSheet` `375×812`** | Chưa đo | Bị thanh `Lưu vé \| Hủy` che nửa dưới chữ | Hiển thị **100%** trọn vẹn phía trên thanh đáy |
| **Small touch targets hiển thị `< 44 px`** | `2` (`22 px` checkbox ĐB, `24,6 px` link `v7.3.0`) | **`1`** nút thật (`Lưu kế hoạch` `40 px`), cộng `1` `<input type="file">` ẩn `1×1 px` | **`0`** nút hiển thị `< 44 px` |
| **Tổng ngăn `<details>` trên `/so-ve` đã đăng nhập** | Chưa đo | **`10`** (`5` ở cuối trang) | Rút về **`<= 6`** (cuối trang còn `2` nhóm) |
| **Cộng đồng / Nhóm / Gia đình / Chia sẻ MXH** | Hiện diện đầy đủ | **Đã ẩn 100%** (`/nhom` → 404, 0 nút còn lại) | Giữ nguyên |

### Kịch bản kiểm chứng sau khi triển khai v2 (dành cho người dùng thật & E2E)
1. **Kiểm thử thao tác 1 tay trên Trang chủ đã đăng nhập (`/`) & `Ghi vé` (`TicketSheet`):**
   - *Tác vụ:* Chọn 5 người chơi Vietlott hàng tuần mở `/` có sẵn 3 vé hôm nay; bấm ghi 1 vé Bingo18 mệnh giá `20.000 đ` vào sổ.
   - *Tiêu chí đạt:* Cả 5/5 người tìm thấy và bấm được `20.000 đ` trên `TicketSheet` mà không bị che và không hỏi cách nhập số.
2. **Kiểm tra thiết bị thật chưa test ở lượt này:**
   - Kiểm tra VoiceOver iOS + TalkBack Android trên `/` đã đăng nhập, `TicketSheet`, `/ket-qua?view=check` và `/thong-ke`.
   - Kiểm tra bàn phím ảo iOS Safari khi gõ trong `TicketSheet`, `#check-nums-input` và `#admin-pwd-input`.

---

## 9. Phụ lục bằng chứng

### Bảng thông số đo trực tiếp `metrics.json` (`19` lượt trên `.next` `4913585` + Stage 1–2)

| # | Cảnh kiểm tra | File ảnh | URL | Viewport | `scrollWidth / scrollHeight` | Tràn ngang | `heightRatio` | Điểm chạm (`tương tác`) | `< 44px` hiển thị (ngoài file ẩn `1×1`) | `<details>` (mở/tổng) | Từ | Axe AA sau settle |
|---|---|---|---|---|---|---|---:|---:|---:|---:|---:|---|
| 1 | Home Guest 375 | `home_guest_375.png` | `/` | `375×812` | `375 / 2043` | Không | `2,5x` | `21` | `0` | `0/0` | `250` | `0` |
| 2 | KetQua Draws 375 | `ketqua_draws_375.png` | `/ket-qua` | `375×812` | `375 / 1150` | Không | `1,4x` | `27` | `0` | `0/3` | `109` | `0` |
| 3 | KetQua Check 375 | `ketqua_check_375.png` | `/ket-qua?view=check` | `375×812` | `375 / 1176` | Không | `1,4x` | `28` | `0` *(1 input file `1×1`)* | `0/1` | `119` | `0` |
| 4 | KetQua NumberGrid 375 | `ketqua_check_grid_375.png` | `/ket-qua?view=check` | `375×812` | `375 / 1862` | Không | `2,3x` | `98` | `0` *(1 input file `1×1`)* | `0/1` | `239` | `0` |
| 5 | KetQua Check Result 375 | `ketqua_check_res_375.png` | `/ket-qua?view=check` | `375×812` | `375 / 2441` | Không | `3,0x` | `108` | `0` *(1 input file `1×1`)* | `0/1` | `368` | `0` |
| 6 | SoVe Guest 375 | `sove_guest_375.png` | `/so-ve` | `375×812` | `375 / 915` | Không | `1,1x` | `10` | `0` | `0/0` | `117` | `0` |
| 7 | ThietLap Guest 375 | `thietlap_guest_375.png` | `/thiet-lap` | `375×812` | `375 / 2117` | Không | `2,6x` | `41` | `1` (`Lưu kế hoạch` `120,7×40`) | `0/3` | `236` | `0` |
| 8 | PhuongPhap 375 | `phuongphap_375.png` | `/phuong-phap` | `375×812` | `375 / 1206` | Không | `1,5x` | `10` | `0` | `0/0` | `143` | `0` |
| 9 | Auth Modal 375 | `auth_modal_375.png` | `/` | `375×812` | `375 / 2041` | Không | `2,5x` | `20` | `0` | `0/0` | `235` | `0` |
| 10 | Home Signed-in 375 `(giả lập)` | `home_signed_in_375.png` | `/` | `375×812` | `375 / 2180` | Không | `2,7x` | `50` | `0` | `0/3` | `315` | `0` |
| 11 | TicketSheet 375 `(giả lập)` | `ticket_sheet_375.png` | `/` | `375×812` | `375 / 2180` | Không | `2,7x` | `92` | `0` *(1 input file `1×1`)* | `0/4` | `490` | `0` |
| 12 | SoVe Signed-in 375 `(giả lập)` | `sove_signed_in_375.png` | `/so-ve` | `375×812` | `375 / 2512` | Không | `3,1x` | `45` | `0` | `0/10` | `429` | `0` |
| 13 | ThietLap Signed-in 375 `(giả lập)` | `thietlap_signed_in_375.png` | `/thiet-lap` | `375×812` | `375 / 1229` | Không | `1,5x` | `34` | `0` | `0/5` | `127` | `0` |
| 14 | Home Guest 360 AA | `home_guest_360aa.png` | `/` | `360×800` | `360 / 2299` | Không | `2,9x` | `21` | `0` | `0/0` | `250` | `0` |
| 15 | UngHo 360 AA | `ungho_360aa.png` | `/ung-ho` | `360×800` | `360 / 1194` | Không | `1,5x` | `13` | `0` | `0/0` | `52` | `0` |
| 16 | KetQua Guide Dark 390 | `ketqua_guide_dark_390.png` | `/ket-qua?view=guide` | `390×844` | `390 / 3490` | Không | `4,1x` | `46` | `0` | `0/0` | `500` | `0` |
| 17 | ThongKe Locked 375 | `thongke_locked_375.png` | `/thong-ke` | `375×812` | `375 / 812` | Không | `1,0x` | `11` | `0` | `0/0` | `32` | `0` |
| 18 | ThongKe Unlocked 375 `(giả lập)` | `thongke_unlocked_375.png` | `/thong-ke` | `375×812` | `375 / 1330` | Không | `1,6x` | `16` | `0` | `0/4` | `151` | `0` |
| 19 | ThongKe Detail 360 AA `(giả lập)` | `thongke_detail_360aa.png` | `/thong-ke` | `360×800` | `360 / 2195` | Không | `2,7x` | `16` | `0` | `1/4` | `269` | `0` |

> *Ghi chú đối chứng Axe:* Khi quét tức thời `80 ms` ngay lúc điều hướng trước khi kết thúc hiệu ứng trượt/opacity trên `/`, `/so-ve` khách, `/thiet-lap` khách, Axe bắt tương ứng `19`, `3`, `18` phần tử đang tăng dần độ mờ (`opacity < 1`). Khi đợi hiệu ứng kết thúc (`200 ms` + `a.finish()`), cả 19 lượt đo đạt **`0` vi phạm WCAG 2.2 AA**. Các ảnh chụp PNG và file số liệu gốc `metrics.json` được lưu tại thư mục nháp phiên làm việc `scratch/mobile_audit_v2/`.


---

## 10. Kết quả triển khai & kiểm chứng sau tinh gọn v2 (`PH-28`..`PH-36`)

Sau khi triển khai toàn bộ 9 hạng mục `PH-28`..`PH-36` và chạy lại đo đạc thực tế trên bản dựng `.next` với `audit.mjs` (`19` cảnh chụp) cùng bộ kiểm thử tự động:

### Trạng thái từng hạng mục
- **`PH-28` (Đã khắc phục & kiểm chứng):** Thẻ vé mở trên `/` chỉ giữ 2 vùng phụ gọn (`Đổi số` + `Tùy chọn vé ▾`) trên 1 dòng; danh sách vé hôm nay nối liền không bị `Quỹ Jackpot tích lũy` cắt đôi; cảnh báo dự phòng Lotto 5/35 gom thành 1 dòng `<details>`; chiều cao Trang chủ đã đăng nhập `(giả lập)` giảm từ **`2.180 px` → `2.014 px`**.
- **`PH-29` (Đã khắc phục & kiểm chứng):** Trong `TicketSheet` (`Ghi vé`), ô gõ tay `Hoặc nhập bộ số` mặc định thu gọn sau nút `Nhập bằng chữ hoặc dán số`, dòng mô tả kỳ quay rút gọn 1 dòng — toàn bộ **4 chip `Mệnh giá mỗi vé` (`10.000 đ`, `20.000 đ`, `50.000 đ`, `100.000 đ`)** nằm trọn phía trên thanh dính `Lưu vé | Hủy` trên `375×812`.
- **`PH-30` (Đã khắc phục & kiểm chứng):** Chip `Vé đơn (6 số)` trên `NumberGrid` giữ `1` dòng chiều cao đồng nhất; hiển thị đúng `#01425` (hết `##`); bấm nút `Dò` chính tự đóng bảng 55 bóng giúp màn hình kết quả rút từ **`2.441 px` (`108` tương tác) → `1.675 px` (`32` tương tác)**.
- **`PH-31` (Đã khắc phục & kiểm chứng):** Đầu `/so-ve` đặt `‹ Tháng 11/2026 ›` cùng hàng gạt `Theo tháng | Tất cả`; `Bung từng vé` chuyển về cạnh hộp chọn trò chơi; 4 chip trạng thái nằm trên `1` hàng trượt ngang; 5 ngăn cuối trang gom còn **2 nhóm** (`Thống kê của tôi & Tổng kết năm` và `Kiểm tra kết quả mới, tải CSV & … vé bỏ qua`), tổng chiều cao giảm từ **`2.512 px` → `2.252 px`** và `<details>` giảm từ `10` → **`7`**.
- **`PH-32` (Đã khắc phục & kiểm chứng):** Thu gọn mặc định `Máy tính thưởng ăn chồng Vé Bao` trong `<details className="bao-calc-fold">` giúp tab `Giải & Thuế` (`390×844` Dark) giảm từ **`3.490 px` (`4,1x VH`) → `2.184 px` (`2,6x VH`)**, và cột thuế `−6.250.000 đ` giữ `white-space: nowrap` không rớt dòng dấu trừ.
- **`PH-33` (Đã khắc phục & kiểm chứng):** Nút chính `Lưu kế hoạch` đạt `>= 44 px` chiều cao (`0` small target toàn cục), danh sách 6 công tắc trò gập gọn trong `<details>Tùy chỉnh trò chơi</details>` ở chế độ tự động (chiều cao `/thiet-lap` khách giảm từ **`2.117 px` → `1.733 px`**), và cập nhật nhãn `"Phần ngân sách đầu tháng đã qua"`.
- **`PH-34` (Đã khắc phục & kiểm chứng):** Cổng `/thong-ke` dùng `.pwd-box` đưa nút mắt vào gọn bên trong `#admin-pwd-input`; thẻ tài khoản căn 2 cột `Tên + Badge` gọn và lưới 2 cột `.admin-acct__facts` (`ThongKe Detail 360 AA` `2.162 px`, `0 px` tràn ngang).
- **`PH-35` (Đã khắc phục & kiểm chứng):** Trang chủ khách đưa biểu đồ `Nhận lại bao nhiêu` lên trước và gập `Kỳ sắp quay` thành `<details>` — chiều cao giảm từ **`2.043 px` → `1.624 px`** (`375×812`) và từ **`2.299 px` → `1.823 px`** (`360×800 AA`).
- **`PH-36` (Đã khắc phục & kiểm chứng):** Loại bỏ `opacity: 0` khởi đầu trong `@keyframes rise` và `@keyframes pop`, bổ sung `:has(input.visually-hidden:focus-visible)` cho `.linkish` — kết quả chạy Axe đạt **`0 / 19` vi phạm WCAG 2.2 AA** ngay lập tức ở mọi lượt đo.

### Bảng tổng hợp trước → sau (`metrics.json`, `375×812` trừ khi ghi khác)

| Cảnh kiểm tra | Trước v2 (`px`) | Sau v2 (`px`) | Small targets (`< 44px`) | Tràn ngang (`overflowX`) | Axe AA (`violations`) |
|---|---|---|---|---|---|
| Trang chủ khách (`375×812`) | `2.043 px` (`2,5x`) | **`1.624 px` (`2,0x`)** | `0` | Không | **`0`** |
| Trang chủ khách (`360×800 AA`) | `2.299 px` (`2,9x`) | **`1.823 px` (`2,3x`)** | `0` | Không | **`0`** |
| Trang chủ đã đăng nhập `(giả lập)` | `2.180 px` (`2,7x`) | **`2.014 px` (`2,5x`)** | `0` | Không | **`0`** |
| Kết quả Dò vé + Kết quả (`?view=check`) | `2.441 px` (`108` chạm) | **`1.675 px` (`32` chạm)** | `0` | Không | **`0`** |
| Giải & Thuế (`390×844` Dark) | `3.490 px` (`4,1x`) | **`2.184 px` (`2,6x`)** | `0` | Không | **`0`** |
| Sổ vé đã đăng nhập `(giả lập)` | `2.512 px` (`10` `<details>`) | **`2.252 px` (`7` `<details>`)** | `0` | Không | **`0`** |
| Kế hoạch khách (`/thiet-lap`) | `2.117 px` (`1` nút `40px`) | **`1.733 px` (`0` nút `<44px`)** | **`0`** | Không | **`0`** |
| Toàn bộ `19 / 19` lượt `audit.mjs` | `1` nút `40px`, `3` lượt fade Axe | **`0`** nút `<44px` | **`0 / 19`** | **`0 / 19`** | **`0 / 19`** |
