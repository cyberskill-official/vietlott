# Báo cáo Đánh giá Mức độ Dễ dùng Di động — Vietlott Fortune (`v7.3.0`)

> **Lưu ý phương pháp:** Đây là **đánh giá mô phỏng** (kết hợp *cognitive walkthrough* — đi qua tác vụ từng bước theo nhận thức người dùng — và rà soát nguyên tắc dễ dùng cùng kiểm tra nhanh khả năng tiếp cận WCAG 2.2 mức AA). Kết quả là các giả thuyết có căn cứ để ưu tiên sửa đổi và kiểm chứng với người dùng thật, **không phải** số liệu nghiên cứu hành vi người dùng thật. Báo cáo tách bạch ba loại nội dung: **Quan sát** (trực tiếp thấy khi chạy ứng dụng, ảnh chụp, mã nguồn), **Suy luận** (giả thuyết tác động/nguyên nhân) và **Giả lập** (lời minh họa của persona).

---

## 1. Tóm tắt để ra quyết định

**Vietlott Fortune** (`v7.3.0 · 35689a9`, commit `2e0e12a`) là ứng dụng web di động giúp người chơi Vietlott lập kế hoạch ngân sách tháng, chọn bộ số tránh trùng đám đông và tự dò kết quả (không bán vé, không giữ tiền). Đánh giá mô phỏng được thực hiện ngày `18/11/2026` trên bản chạy cục bộ (`http://localhost:3000`) ở trạng thái **khách chưa đăng nhập** trên 3 màn hình di động (`375×812`, `360×800` kèm chế độ chữ to `AA`, `390×844` kèm Chế độ Tối); toàn bộ hành trình sau khi đăng nhập được ghi nhận là **chưa kiểm tra** theo Nguyên tắc 9 (không vượt xác thực, không ghi/xóa dữ liệu thật, không thanh toán).

### Nhận định nhanh từng hành trình cốt lõi
- **Trang chủ `/` & xem thử ngân sách (T1):** Thông điệp đầu trang nêu rõ ứng dụng dùng để làm gì và **không bán vé**, nên người mới nhiều khả năng hiểu nhanh giá trị cốt lõi và đổi gợi ý số theo 3 mức ngân sách thuận lợi. Tuy nhiên khi bật chữ to `AA` trên màn hình hẹp `360×800`, chip `1.000.000 đ` bị rớt xuống hàng dưới, đẩy nút `Bộ số khác` sát thanh đáy.
- **Lập kế hoạch `/thiet-lap` (T6 — điểm nghẽn lớn nhất):** Về chức năng, khách có thể chỉnh đủ cấu hình, nhưng thanh nút ghim nổi (`position: sticky`) che khuất lựa chọn `Kiểu chơi` và 2 dòng kết quả cuối của `Thử chơi 1 năm`; nhập mức hợp lệ `50.000–100.000 đ` lại trả về `0 vé` và `nhận lại khoảng 0 đ` không giải thích (dễ khiến người dùng hiểu nhầm công cụ lỗi); tải lại trang làm mất sạch toàn bộ tùy chỉnh.
- **Kết quả & Dò vé `/ket-qua` (T2, T3, T4, T5):** Công cụ dò vé có nhiều tính năng hữu ích (dò nhiều dãy `;`, dán SMS, dò qua mọi kỳ lịch sử, tính thuế TNCN, mô phỏng Vé Bao, bảng `.fold` dễ đọc), nhưng trang dài `2.806–6.000 px`, có tới 3 nút dò vé trùng vai trò ở đầu trang, bật `Dò vé nhanh` dùng CSS `order: -1` làm sai thứ tự phím `Tab`, đổi sang `Max 3D` hoặc tải lại trang làm mất sạch số đang gõ, mở bảng chọn số đẩy nút `Dò` khuất ~`1.000 px`, và chữ đỏ tiền thuế trong Chế độ Tối không đạt chuẩn tương phản (`3,49:1`).
- **Tuyến phụ & Khung toàn cục (T7, T8):** `/chinh-sach-rieng-tu`, `/nhom`, `/ung-ho` và trang `404` rõ ràng, không tràn ngang; riêng hộp thoại nổi (Modal) đăng nhập hiện bong bóng báo lỗi trình duyệt bằng tiếng Anh che nút `Quên mật khẩu?`, và `/so-ve` ở trạng thái khách chưa chỉ đường sang `Dò vé` không cần tài khoản.
- **Hành trình sau khi đăng nhập (`/`, `/so-ve` thật, lưu `/thiet-lap`, `TicketSheet`, `Xóa tài khoản`, `Mở MoMo`) (T9):** **Chưa kiểm tra** do chưa được cấp tài khoản thử và tuân thủ Nguyên tắc 9.

### 5 việc nên làm trước tiên *(khớp 1:1 với nhóm Làm ngay & Lên kế hoạch ở Mục 7)*
1. **Làm ngay — Sửa lỗi tương phản Dark Mode, gắn nhãn `Mã kỳ`, lỗi chi tiết `#check-nums-input` và lỗi modal đăng nhập tiếng Anh** (`PH-03`, `PH-05`, `PH-08`, `PH-09`): Đổi `var(--color-danger, ...)` → `var(--color-error)` (`app/globals.css:41` dùng `oklch(74% 0.15 27)` ở Chế độ Tối, quy đổi sRGB `~#fb8276` cho tương phản tính toán `~7,09:1` trên `#171a22` — cần đo lại bằng Axe sau khi sửa), gắn `<label htmlFor="check-draw-id-input">`, báo lỗi cụ thể kèm ARIA cho `#check-nums-input`, và thêm `noValidate` + lỗi inline tiếng Việt cho modal Auth — *Tác động: Cao | Công sức: Nhỏ*.
2. **Làm ngay — Sửa bàn phím & bố cục form `/ket-qua`, sửa vùng chạm `< 24 px` / chồng lấn `44 px`, lưu nháp `/thiet-lap` và căn chỉnh nhãn/chip `AA`** (`PH-06`, `PH-10`, `PH-11`, `PH-14`, `PH-16`, `PH-17`, `PH-18`): Đổi `inputMode="text"` (hoặc thêm chip `;`), xếp `.check__form` 1 cột trên mobile, sửa vùng chạm `<label>` ĐB `44 px` & `gap: 8px`, lưu nháp `/thiet-lap` vào `localStorage`, chỉnh công tắc cùng hàng nhãn, bỏ `"và ngày bắt đầu"` khi khách chưa có trường này, và giữ chip/tab 1 hàng ở `360×800 AA` — *Tác động: Cao | Công sức: Nhỏ*.
3. **Lên kế hoạch — Tái cấu trúc `/thiet-lap` thành 3 thẻ theo bước + thanh neo đáy cố định không che chữ, kèm giải thích ngân sách `50k–100k`** (`PH-01`, `PH-02`): Chấm dứt tình trạng thanh nổi đè che `Kiểu chơi` / `Thử chơi 1 năm` và giải thích rõ kết quả `0 vé` ở mức ngân sách nhỏ — *Tác động: Cao | Công sức: Vừa*.
4. **Lên kế hoạch — Tách `/ket-qua` thành 3 tab DOM thực sự (`Mở thưởng | Dò vé | Giải & Thuế`) và ghim nút `Dò` khi mở bảng chọn số** (`PH-04`, `PH-12`, `PH-13`): Xóa lỗi `order: -1` lệch thứ tự `Tab`, bỏ nút `✓ Dò vé` trùng lặp và rút gọn chiều dài cuộn trang — *Tác động: Cao | Công sức: Vừa*.
5. **Lên kế hoạch — Lưu nháp dò vé theo trò (`draftByGame` + `sessionStorage` + `?view=check`) và chuẩn hóa thứ tự `Tab` DOM / vòng `Tab` modal Auth / focus `input[type="time"]`** (`PH-07`, `PH-15`): Ngăn mất số khi đổi sang `Max 3D` hoặc tải lại trang, đưa thanh đáy xuống sau `<main>` trong DOM và giữ vòng `Tab` trong hộp thoại — *Tác động: Cao | Công sức: Vừa*.

> *Lưu ý:* 9 phát hiện có tác động thấp, công sức nhỏ (`PH-19`–`PH-27`) được tổng hợp đầy đủ trong nhóm **Làm khi tiện** ở Mục 7.

### Điều chưa chắc chắn lớn nhất & cách kiểm chứng
1. Người chơi ngân sách nhỏ (`50.000–200.000 đ/tháng`) khi vào `/thiet-lap` có hiểu công thức phân bổ theo số ngày còn lại trong tháng và mục `Còn dư, không phải tiêu` không?
2. Người dùng lớn tuổi hoặc người mới trên `/ket-qua` có tự nhận ra quy trình dò vé qua ảnh/camera (`Quét ảnh vé` với vé giấy thật) và các mục tính toán không?
- **Cách kiểm chứng:** Thử nghiệm nói thành tiếng suy nghĩ khi thao tác (*think-aloud*) trên điện thoại thật với 5–6 người chơi Vietlott (bao gồm người mới và người >50 tuổi bật chữ to) thực hiện các tình huống ở Mục 8, kết hợp một lượt đánh giá bổ sung sau khi được cấp tài khoản thử.

### Quyết định cần chủ sản phẩm đưa ra
| Vấn đề cần quyết định | Các lựa chọn | Khuyến nghị |
|---|---|---|
| **1. Tái cấu trúc `/ket-qua` trên di động (`PH-04`, `PH-13`)** | (A) Giữ cuộn dọc 1 trang, sửa thứ tự DOM khi chuyển chế độ; **(B) Chuyển thành 3 tab DOM riêng (`Mở thưởng \| Dò vé \| Giải & Thuế`) và bỏ nút `✓ Dò vé` ở `<h1>`** | **Chọn (B)** — Sửa triệt để thứ tự `Tab`, bỏ trùng lặp nút và cắt giảm chiều dài trang từ `2.806–6.000 px` còn `~900–1.500 px` (kèm dòng tóm tắt kỳ đang chọn ở Tab 2 cho người quen). |
| **2. Cho khách lưu nháp kế hoạch cục bộ (`PH-06`)** | (A) Bắt buộc đăng nhập mới giữ thiết lập; **(B) Tự lưu nháp vào `localStorage` trên thiết bị và đồng bộ khi đăng nhập** | **Chọn (B)** — Tránh mất toàn bộ cấu hình khi người dùng lỡ tải lại trang hoặc đăng nhập giữa chừng. |
| **3. Xử lý ngân sách nhỏ `50k–100k` & nhãn `ngày bắt đầu` (`PH-02`, `PH-17`)** | (A) Giữ ngưỡng chia ngày hiện tại và ẩn thầm; **(B) Giải thích nguyên nhân `0 vé` ngay tại chỗ + giữ đúng ước tính nhận lại/10k + bỏ chữ `"và ngày bắt đầu"` nếu khách không có trường này** | **Chọn (B)** — Giúp người dùng hiểu đúng thay vì nghĩ ứng dụng tính sai. |
| **4. Chấp thuận lượt kiểm tra xác thực (T9)** | Cấp tài khoản thử chuyên biệt trên môi trường test cho lượt kiểm tra sau đăng nhập | **Cấp tài khoản thử** để phủ nốt `/so-ve` thật, `TicketSheet`, `/thiet-lap` đã lưu và `Xóa tài khoản`. |

---

## 2. Phạm vi, cách đánh giá và giới hạn

- **Tóm tắt sản phẩm:** Vietlott Fortune (`v7.3.0 · 35689a9`, Wave UX v7) là PWA (*Progressive Web App* — ứng dụng web cài được lên màn hình chính) bằng tiếng Việt hỗ trợ 6 trò chơi Vietlott (`Power 6/55`, `Mega 6/45`, `Lotto 5/35`, `Max 3D / 3D+`, `Max 3D Pro`, `Bingo18`), không bán vé và không giữ tiền.
- **Điều kiện đánh giá:** Ngày `18/11/2026`; bản chạy thật `http://localhost:3000` (commit `2e0e12a`, server `next start` kết nối dữ liệu mở thưởng công khai); trình duyệt Chromium (`Playwright 1.65.0`, `isMobile: true`, `hasTouch: true`, `deviceScaleFactor: 2`, `locale: 'vi-VN'`) và `@axe-core/playwright@4.14.0` trên 3 cấu hình màn hình di động: **`375×812`** (chuẩn), **`360×800` + `AA` chữ to** (`18px`), và **`390×844` + Chế độ Tối**; trạng thái **khách (chưa đăng nhập)** theo Nguyên tắc 9.

### Bảng độ phủ toàn sản phẩm

| Tuyến / Thành phần | Trạng thái | Nguồn quan sát | Ghi chú / Lý do nếu chưa kiểm tra |
|---|---|---|---|
| `/` — Trang chủ (Khách) | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 26 PNG + đo DOM | Đủ 375, 360+AA, 390+Dark, thử `300k/500k/1M` & `Bộ số khác` |
| `/` — Trang chủ (Đã đăng nhập) | **Chưa kiểm tra** | Mã nguồn (`app/page.tsx`) | Nguyên tắc 9: không có tài khoản thử, không ghi vé thật |
| `/so-ve` — Sổ vé (Khách) | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 6 PNG + Axe + DOM | Kiểm tra nút `Đăng nhập` và khối tĩnh `Ví dụ sổ vé` |
| `/so-ve` — Sổ vé (Đã đăng nhập) | **Chưa kiểm tra** | Mã nguồn (`app/ket-qua/mine.tsx`) | Nguyên tắc 9: không vượt xác thực, không sửa/xóa dữ liệu sổ vé |
| `/ket-qua` — Mở thưởng, Dò vé, Bảng số, SMS, Dò mọi kỳ, Giải & Thuế, TNCN, Vé Bao | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 32 PNG + `metrics.json` + Axe | Kiểm tra đủ 6 trò, TTS `/api/tts` (`200`), lỗi nhập liệu, Dark Mode |
| `/ket-qua` — `Quét ảnh vé`, `OcrCropDialog`, `LiveCameraGuide`, `Lưu vào Sổ vé` | **Kiểm tra bán phần** | Thao tác chạy thật với ảnh PNG tổng hợp + 4 PNG + DOM | Chưa có camera/vé giấy thật; `Lưu vào Sổ vé` dừng ở modal đăng nhập; không gọi lặp `POST /api/sync-latest` |
| `/thiet-lap` — Kế hoạch (Khách: wizard, `Tự do theo trò`, `Thử chơi 1 năm`) | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 23 PNG + Axe + DOM | Kiểm tra đủ mức ngân sách `0..60M`, chuyển chế độ, mô phỏng 1 năm |
| `/thiet-lap` — Kế hoạch đã lưu, `?ke-hoach=`, lịch `.ics`, Web Push, `#account-fold`, `Xóa tài khoản` | **Chưa kiểm tra** | Mã nguồn (`app/thiet-lap/page.tsx`) | Nguyên tắc 9: không vượt xác thực, không đổi cấu hình/xóa tài khoản thật (`vietlott_delete_me`) |
| `/nhom` — Lỗi thiếu/sai `?v=` & hợp lệ tĩnh `?v=` (`mega645`, `power655`) | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 7 PNG + Axe | Dùng `?v=` chỉ đọc không ghi DB |
| `/phuong-phap` — Phương pháp chọn vé | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 10 PNG + Axe + DOM | Mở đầy đủ `Số liệu chi tiết`, `JackpotChart`, `Backtest`, bảng `.fold` |
| `/ung-ho` — Ủng hộ tác giả | **Kiểm tra bán phần** | Thao tác chạy thật + 5 PNG + Axe + DOM | Đã kiểm tra QR, nút `Chép`; dừng trước bấm `Mở MoMo` (Nguyên tắc 9) |
| `/chinh-sach-rieng-tu` & Trang `404` | **Đã kiểm tra đầy đủ** | Thao tác chạy thật + 6 PNG + Axe | Kiểm tra Light, Dark, `360+AA`, liên kết quay về |
| Modal `<dialog>` Đăng nhập / Tạo TK / Quên MK | **Kiểm tra bán phần** | Thao tác chạy thật + 9 PNG + Axe + DOM | Đã kiểm tra mở/đóng, `Tab`, lỗi nhập liệu; dừng trước gửi email/Google OAuth thật |
| `TicketSheet` (Ghi/sửa vé sau đăng nhập) | **Chưa kiểm tra** | Mã nguồn (`app/ticket-sheet.tsx`) | Nguyên tắc 9: yêu cầu đăng nhập và ghi vào `vietlott_tickets` |
| Trình đọc màn hình thật (`VoiceOver` / `TalkBack`), iOS Safari thật, mạng 3G yếu, Desktop `>= 56rem` | **Chưa kiểm tra** | — | Ngoài phạm vi giả lập Chromium di động của lượt này |

- **Đề xuất chia lượt đánh giá tiếp theo:**
  - *Lượt 2 (Sau đăng nhập trên môi trường thử):* Cấp 1 tài khoản thử được phép tạo/sửa/xóa dữ liệu thử để đánh giá trọn vẹn `/`, `/so-ve`, `TicketSheet`, `/thiet-lap` đã lưu và `Xóa tài khoản`.
  - *Lượt 3 (Thiết bị & công nghệ hỗ trợ thật):* Kiểm tra `VoiceOver` (iOS Safari) và `TalkBack` (Android Chrome), bàn phím ảo iOS/Android thật trên `#check-nums-input`, quét OCR vé giấy thật qua camera, và chất lượng âm thanh `/api/tts`.

### Các giả định có thể làm thay đổi kết luận nếu sai
1. Nếu phần lớn người dùng thực tế đã đăng nhập sẵn và chỉ mở `/` để ghi vé mỗi ngày, các lỗi ở luồng sau đăng nhập (chưa kiểm tra) có thể ảnh hưởng nhiều hơn lỗi luồng khách.
2. Nếu người dùng vào `/ket-qua` chủ yếu chỉ liếc xem 6 số kỳ mới nhất rồi đóng tab, mức độ phiền của trang dài `6.000 px` và `NumberGrid` sẽ giảm xuống; ngược lại nếu họ tự dò vé bằng tay hoặc bảng số trên điện thoại, các phát hiện ở `/ket-qua` tác động trực tiếp.
3. Hiệu năng OCR và `LiveCameraGuide` ngoài thực tế (ánh sáng yếu, vé nhàu, góc nghiêng) có thể kém hoặc khác với ảnh PNG tổng hợp trong môi trường giả lập.

---

## 3. Persona

| Tên gọi | Nhóm đại diện | Căn cứ | Mục tiêu | Bối cảnh & thiết bị | Hiểu biết & kinh nghiệm | Hạn chế | Tần suất |
|---|---|---|---|---|---|---|---|
| **P1 — Anh Minh (34)** | Người mới vào ứng dụng lần đầu | Thông điệp Hero `/` & `Gợi ý vé` không yêu cầu đăng nhập | Hiểu nhanh ứng dụng làm gì, có bán vé không, thử ngân sách `500k/1M` và dò thử 1 tờ Power 6/55 đang cầm | Điện thoại `375×812` Light, thao tác một tay khi đứng ở đại lý hoặc giờ nghỉ | Quen ví điện tử/ngân hàng, biết luật Vietlott cơ bản, chưa biết cấu trúc trang | Ngại tạo tài khoản ngay nếu chưa thấy lợi ích; dễ bối rối nếu có nhiều nút tên gần giống nhau | Lần đầu / thỉnh thoảng |
| **P2 — Cô Lan (56)** | Người chơi lớn tuổi, cần chữ to hoặc nghe đọc | Nút `AA` chữ to ở header (`"for older eyes"`) & `SpeakButton` đọc số tiếng Việt | Đọc rõ gợi ý vé hôm nay, xem/nghe kết quả Mega 6/45, Max 3D, thử chọn số bằng bảng số & Bao 7, đọc chính sách / sao chép STK ủng hộ | Điện thoại màn hình hẹp `360×800`, bật **`AA` chữ to (`18px`)** | Quen mua vé giấy truyền thống ở đại lý, ít quen cú pháp ký tự đặc biệt | Thị lực kém với chữ nhỏ/tương phản thấp, dễ bấm nhầm nút sát nhau hoặc cuộn dài bị lạc | 2–3 lần / tuần |
| **P3 — Bạn Huy (28)** | Người chơi có kế hoạch đều đặn, dùng công cụ nâng cao | Tính năng `Tự do theo trò`, `Thử chơi 1 năm`, dán SMS `;`, `Dò với mọi kỳ`, máy tính thuế/Bao, `/nhom` | Tùy chỉnh ngân sách và trò chơi trên `/thiet-lap`, chạy mô phỏng 1 năm; dán nhiều dãy SMS, dò nhiều kỳ, tính thuế 20 tỷ/2 và mô phỏng Bao 8; kiểm tra `/nhom` | Điện thoại `390×844`, hay dùng buổi tối (**Dark Mode**) | Rành công nghệ, hiểu xác suất, thuế TNCN và luật Vé Bao | Thiếu kiên nhẫn nếu bị mất cấu hình khi reload, cuộn quá sâu hoặc nội dung bị che | Hàng tuần / hàng ngày |
| **P4 — Chị Thảo (31)** | Người hay nhập vội, kiểm lỗi & điều hướng tuần tự bằng bàn phím | Liên kết bỏ qua đầu trang để nhảy thẳng vào nội dung (*skip-link*), viền báo vị trí đang chọn khi dùng bàn phím (*focus ring*), các form nhập số & hộp thoại đăng nhập | Điều hướng bằng phím `Tab` ở Chế độ Tối; kiểm tra xử lý lỗi form đăng nhập, nhập sai số vé, đổi trò chơi giữa chừng, phục hồi từ link hỏng `/nhom` hoặc `404` | `390×844` Dark Mode (bàn phím ngoài/tuần tự) & `375×812` (gõ cảm ứng hay bị ngắt quãng) | Thành thạo web/app, chú ý quyền riêng tư, không nhớ hết giới hạn số từng trò | Dễ gõ thiếu/trùng/vượt số, bấm nhầm trò chơi; khó chịu khi mất dữ liệu hoặc thông báo lỗi tiếng Anh/mất focus | 1–2 lần / tuần |

**Các nhóm người dùng thực tế chưa được đại diện:**
- Người dùng đã đăng nhập thực tế (chỉnh sửa kế hoạch đã lưu, ghi/sửa vé trên `TicketSheet`, quản lý `/so-ve`, xóa tài khoản).
- Người dùng khiếm thị hoàn toàn phụ thuộc trình đọc màn hình thật (`VoiceOver` iOS / `TalkBack` Android).
- Người dùng trên thiết bị iOS Safari thật (chính sách tự phóng to/bàn phím ảo thật), mạng di động 3G yếu, hoặc màn hình máy tính rộng `>= 56rem` (bố cục 2 cột).

---

## 4. Kết quả theo Persona và Tác vụ *(dự đoán từ đánh giá mô phỏng)*

| Tác vụ (tình huống thực tế) | Persona | Kết quả dự kiến | Độ chắc chắn | Bước vướng chính | Mã phát hiện |
|---|---|---|---|---|---|
| **T1:** Mở app lần đầu, hiểu công dụng, thử ngân sách & đổi bộ số (`/`) | **P1** (`375×812`) | **Dễ hoàn thành** | Cao | — | — |
| **T1:** Mở app ở chữ to `AA` trên màn hẹp, đọc gợi ý vé (`/`) | **P2** (`360×800 AA`) | **Hoàn thành sau khi dò tìm** | Trung bình | Chip `1.000.000 đ` rớt hàng đẩy nút `Bộ số khác` sát thanh đáy | PH-18 |
| **T2:** Xem kết quả kỳ mới nhất, đổi trò, tìm kỳ cũ, nghe đọc to (`/ket-qua`) | **P1** (`375×812`), **P2** (`360×800 AA`) | **Hoàn thành sau khi dò tìm** | Cao | 3 nút dò vé trùng ở màn đầu; `Kiểm tra kết quả mới` ẩn trong `Tìm kỳ khác`; kết quả tìm kỳ rơi xuống ngoài màn hình đầu phải cuộn mới thấy (*dưới fold*) ở `AA`; `Max 3D` trễ `200ms+` | PH-13, PH-22, PH-25 |
| **T3:** Dò nhanh 1 vé (`Dò kỳ này`), hoặc chọn Bao 7 bằng bảng số, hoặc dán SMS / dò mọi kỳ / quét ảnh OCR (`/ket-qua`) | **P1** (`375×812`), **P2** (`360×800 AA`), **P3** (`390×844`) | **Hoàn thành sau khi dò tìm** *(OCR ảnh thật: chưa chắc)* | Cao *(OCR & bàn phím ảo thật: Trung bình)* | Form 2 cột lệch hàng & cắt chữ `#01425, 17/11/...`; `inputMode="numeric"` cản trở gõ `;` / chữ; mở `NumberGrid` đẩy nút `Dò` xuống ~`1.000 px`; `Dò với mọi kỳ` ẩn sâu; OCR sót dòng/kỳ & che cảnh báo | PH-10, PH-11, PH-12, PH-13, PH-19 |
| **T4:** Xử lý lỗi khi nhập thiếu/trùng/vượt/chữ, đổi nhầm sang `Max 3D` giữa chừng, tải lại trang (`/ket-qua`) | **P4** (`375×812`), **P1** | **Cần trợ giúp** *(dễ bỏ cuộc khi mất dữ liệu)* | Cao | Mọi lỗi chỉ ra 1 câu chung không chỉ số sai; `inputMode="numeric"` thiếu `;`; đổi sang `Max 3D` xóa trắng dãy số; `reload` mất hết số & chế độ | PH-07, PH-09, PH-10 |
| **T5:** Tra bảng giải, tính thuế 20 tỷ chia 2, mô phỏng Bao 8 (`/ket-qua` Sáng & Tối) | **P3** (`390×844` Sáng & Tối) | **Hoàn thành sau khi dò tìm** | Cao | Chữ đỏ tiền thuế/lỗ ở Dark Mode chỉ đạt `3,49:1`; nút `0..6` chồng lấn vùng chạm 6 px; checkbox ĐB `22 px` & không báo lý do ở mốc 4 số; bảng Vé Bao ép 4 cột | PH-03, PH-14, PH-23 |
| **T6:** Đặt ngân sách tháng, thử mức `50k/100k`, chỉnh trò/`Tự do theo trò`, mô phỏng 1 năm (`/thiet-lap`) | **P1** (`375×812`), **P3** (`390×844`, `360×800 AA`) | **Hoàn thành sau khi dò tìm** *(P1 ngân sách nhỏ: **Chưa chắc**)* | Cao *(P1: Trung bình)* | Thanh CTA nổi che `Kiểu chơi` và 2 dòng cuối `Thử chơi 1 năm`; `50k–100k` trả `0 vé / 0 đ` không giải thích; `reload` mất hết thiết lập; công tắc tách rời nhãn; thiếu ô `ngày bắt đầu`; chip/tab rớt hàng `AA`; `time` mất focus ring; link `v7.3.0` `24,6 px`; card trùng footer; thanh 1 năm thiếu chú giải | PH-01, PH-02, PH-06, PH-14, PH-15, PH-16, PH-17, PH-18, PH-24, PH-26 |
| **T7:** Đọc phương pháp (`/phuong-phap`), xem mẫu Sổ vé (`/so-ve`), mở link mua chung (`/nhom`) | **P1**, **P2**, **P3** | **Hoàn thành sau khi dò tìm** *(riêng `/nhom`: Dễ hoàn thành)* | Trung bình | `/so-ve` khách không chỉ lối sang `Dò vé`; Dark `Backtest` ghi `"vạch đen"` dù vạch màu trắng; thuật ngữ `P5–P95` giải thích muộn & `JackpotChart` thiếu mốc | PH-20, PH-21, PH-24 |
| **T8 (P2):** Xem `/ung-ho`, sao chép STK, đọc `/chinh-sach-rieng-tu` | **P2** (`360×800 AA`) | **Dễ hoàn thành** *(chỉ vướng nhẹ thẩm mỹ: khung QR MoMo lệch trái)* | Cao | Khung QR MoMo trên `/ung-ho` dính sát mép trái thẻ `Mã chuyển tiền` | PH-27 |
| **T8 (P4):** Điều hướng bàn phím `Tab`, kiểm lỗi modal Đăng nhập, phục hồi trang `404` | **P4** (`390×844` Dark) | **Hoàn thành sau khi dò tìm** | Cao | Modal Auth hiện lỗi HTML5 tiếng Anh che `Quên mật khẩu?`; `Dò vé nhanh` dùng `order: -1` nhảy sai `Tab`; thanh đáy đi trước `<main>`; modal `Tab` chạm `body`; `Mã kỳ` thiếu `<label>` | PH-04, PH-05, PH-08, PH-15 |
| **T9:** Lưu vé vào Sổ vé, ghi/sửa/xóa vé đã mua, lưu kế hoạch DB, bật nhắc lịch/push, xóa tài khoản | Toàn bộ nhóm đã đăng nhập | **Chưa kiểm tra** | — | Dừng trước bước đăng nhập/ghi/xóa dữ liệu thật theo Nguyên tắc 9 | — |

### Tóm tắt các lượt không đạt mức "Dễ hoàn thành"
- **P2 — T1 (`/`, `360×800 + AA`):** Kỳ vọng đọc rõ gợi ý vé hôm nay ngay màn hình đầu. Khi bật `AA`, dải 3 mức ngân sách bị gãy 2 dòng (`1.000.000 đ` rớt xuống dưới), đẩy tên trò `Bingo18` và nút `Bộ số khác` sát mép thanh tab đáy, khiến người dùng nhiều khả năng phải cuộn thêm mới nhìn thoáng trọn thẻ. *(Giả lập)*: *"Chữ to dễ đọc hẳn, nhưng cô phải kéo thêm mới thấy trọn dãy số gợi ý."*
- **P1 & P2 — T2 (`/ket-qua`):** Kỳ vọng xem kết quả và tìm kỳ cũ nhanh. Ở màn hình đầu xuất hiện cùng lúc `✓ Dò vé`, `Dò vé nhanh` và `✓ Dò kỳ này`, nhiều khả năng khiến người mới phân vân; tìm kỳ cũ ở `360×800 AA` đẩy thẻ kết quả xuống dưới mép màn hình nên người dùng dễ tưởng chưa trả kết quả. *(Giả lập)*: *"Ủa nút Dò vé trên góc với Dò vé nhanh ngay dưới có khác gì nhau không?"*
- **P1, P2 & P3 — T3 (`/ket-qua`):** Kỳ vọng chọn xong số là bấm dò ngay. Khi mở `Chọn trên bảng số`, 12 chip Bao và 55 bóng đẩy `Kỳ quay` và nút `Dò` xuống ~`1.000 px` ngoài khung nhìn, khiến P1/P2 nhiều khả năng phải cuộn tìm nút `Dò`; ngoài ra `inputMode="numeric"` nhiều khả năng cản trở gõ `;` trên bàn phím di động, còn quét ảnh thử nghiệm đọc sót 1/2 dãy + mã kỳ và tự cuộn làm che cảnh báo kiểm tra số. *(Giả lập)*: *"Cô chọn đủ 7 số rồi mà nhìn quanh chẳng thấy nút Dò đâu."*
- **P4 & P1 — T4 (`/ket-qua`):** Kỳ vọng hệ thống chỉ ra chỗ gõ nhầm để sửa nhanh và giữ số khi thử trò khác. Thực tế 4 lỗi nhập liệu khác nhau hiện cùng 1 câu mẫu chung, chuyển nhầm sang `Max 3D` xóa trắng dãy số ngay lập tức, tải lại trang mất hết dữ liệu nên người dùng nhiều khả năng bỏ cuộc nếu phải gõ lại từ đầu. *(Giả lập)*: *"Chết rồi, lỡ bấm nhầm qua Max 3D quay lại mất sạch dãy số vừa gõ!"*
- **P3 — T5 (`/ket-qua`, `390×844` Dark):** Kỳ vọng đọc rõ tiền thuế bị trừ và mô phỏng Bao 8 nhanh. Trong Chế độ Tối, chữ đỏ `− 998.000.000 đ` có độ tương phản thấp (`3,49:1`), hàng nút `0..6` sát nhau chồng lấn vùng chạm, và tick ĐB khi chọn 4 số không giải thích vì sao bảng thưởng đứng yên. *(Giả lập)*: *"Chữ đỏ trừ thuế trên nền tối hơi chìm, còn bấm tick ĐB ở mốc 4 số chẳng thấy đổi hay báo gì."*
- **P1 & P3 — T6 (`/thiet-lap`):** Kỳ vọng thử ngân sách, xem ước tính 1 năm rồi mới quyết định đăng nhập. Khung CTA nổi che mất dòng `Kiểu chơi` đang đọc và che luôn 2 dòng xác suất thắng cuối của `Thử chơi 1 năm`; gõ `100.000 đ` ra `0 vé` không giải thích nên người ngân sách nhỏ dễ nghĩ app tính sai; tải lại trang mất sạch lựa chọn. *(Giả lập)*: *"Sao gõ 100 ngàn mà ra 0 vé, lại còn bị cái hộp xanh che mất kết quả chơi thử."*
- **P1, P2 & P3 — T7 (`/so-ve` khách & `/phuong-phap`):** Kỳ vọng khách vào `/so-ve` (P1, P2) biết cách dùng thử và đọc hiểu biểu đồ `/phuong-phap` (P1, P2, P3). `/so-ve` chỉ có nút `Đăng nhập` và ví dụ tĩnh nên khách chưa muốn lập tài khoản nhiều khả năng không biết sang `/ket-qua` để dò miễn phí; trên `/phuong-phap`, thuật ngữ `P5–P95` giải thích muộn khiến P1/P2 dễ khó hiểu, còn trong Chế độ Tối vạch kỳ vọng màu trắng lại ghi `"vạch đen"` dễ làm P3 bối rối. *(Giả lập)*: *"Không muốn tạo tài khoản vội thì vào đâu dò thử vé đây?"*
- **P4 — T8 (Bàn phím & Modal Auth, `390×844`):** Kỳ vọng điều hướng tuần tự bằng phím `Tab` và nhận lỗi tiếng Việt rõ ràng. Bấm gửi trống form Auth bật bong bóng tiếng Anh `"Please fill out this field."` che `Quên mật khẩu?`, còn ở `/ket-qua` bấm `Tab` sau `Dò vé nhanh` lại nhảy xuống danh sách kỳ quay bên dưới. *(Giả lập)*: *"App tiếng Việt mà báo lỗi tiếng Anh che luôn chữ Quên mật khẩu."*
- **T9 (Các hành trình sau khi đăng nhập):** **Chưa kiểm tra** do tuân thủ Nguyên tắc 9 (cần tài khoản thử ở lượt đánh giá tiếp theo).

---

## 5. Phát hiện

> *Giải thích thuật ngữ dùng lần đầu:* **Độ tương phản** (*contrast*) là tỉ lệ chênh lệch độ sáng giữa chữ và nền (chuẩn WCAG 2.2 AA yêu cầu tối thiểu `4,5:1` cho chữ thường). **Vùng chạm** (*hit-target*) là diện tích thực tế phản hồi cú chạm ngón tay (chuẩn cảm ứng khuyến nghị `>= 44×44 px`, tối thiểu WCAG 2.2 AA là `>= 24×24 px`). **Kiến trúc thông tin** (*Information Architecture — IA*) là cách sắp xếp, đặt tên và phân chia các màn hình/mục chức năng để người dùng tìm thấy đúng chỗ. **Hướng dẫn người mới** (*Onboarding*) là phần giải thích/chỉ dẫn bước đầu cho người dùng chưa có dữ liệu. **Khả năng tiếp cận** (*Accessibility — A11y*) là mức độ sản phẩm dùng được với bàn phím, trình đọc màn hình và người suy giảm thị lực/vận động.

### Bảng tổng hợp phát hiện (27 phát hiện — đã tách/gộp chuẩn theo từng nguyên nhân gốc)

| Mã | Vấn đề (hậu quả với người dùng) | Vị trí | Nhóm bị ảnh hưởng | Loại | Mức độ | Độ tin cậy | Hướng sửa (ngắn) | Công sức |
|---|---|---|---|---|---|---|---|---|
| **PH-01** | Thanh CTA ghim nổi che mất lựa chọn `Kiểu chơi`, dòng `Còn dư` và 2 dòng kết quả cuối của `Thử chơi 1 năm` | `/thiet-lap` (`360+AA`, `375`, `390`) | P1, P2, P3 | Usability / Bố cục | **Nghiêm trọng** | **Cao** | Đổi thành thanh đáy cố định gọn ngay trên tabbar + thêm `padding-bottom` cho `<main>` | Vừa |
| **PH-02** | Người ngân sách `50.000–100.000 đ` thấy `0 vé` và `nhận lại khoảng 0 đ` không giải thích nên dễ tưởng app hỏng; nhãn `Còn dư` dễ gây hiểu sai | `/thiet-lap` (`Ngân sách tháng`, `Kiểu chơi`, `Dự kiến`) | P1, P3 | Nội dung / Usability | **Nghiêm trọng** | **Cao** | Hiển thị giải thích theo phần ngày còn lại trong tháng, giữ ước tính hoàn trả mỗi `10k`, ghi rõ tiêu đề `đến hết tháng` | Vừa |
| **PH-03** | Người dùng Chế độ Tối khó đọc rõ tiền thuế khấu trừ (`3,49:1`) và tiền lỗ do chữ đỏ không đạt chuẩn tương phản WCAG AA | `/ket-qua` → `Giải thưởng và thuế` (`globals.css:1766, 1903`) | P3, mọi người dùng Chế độ Tối | Khả năng tiếp cận / Lỗi kỹ thuật | **Nghiêm trọng** | **Cao** | Đổi `var(--color-danger, ...)` sang `var(--color-error)` | Nhỏ |
| **PH-04** | Người dùng bàn phím/trình đọc màn hình khi bật `Dò vé nhanh` bị phím `Tab` nhảy xuống danh sách kỳ quay thay vì vào form dò vé | `/ket-qua` (`.kq-sections.is-check-first`, `globals.css:2404`) | P4 (bàn phím), người dùng trình đọc màn hình | Khả năng tiếp cận (WCAG 2.4.3) | **Nghiêm trọng** | **Cao** | Tách 3 tab DOM thực sự (hoặc đảo thứ tự DOM thật), bỏ `order: -1` | Vừa |
| **PH-05** | Người dùng trình đọc màn hình nhiều khả năng không biết ô nhập `Mã kỳ` trong `Dò nâng cao` dùng để nhập gì vì thiếu `<label>` liên kết | `/ket-qua` → `Dò nâng cao` (`#check-draw-id-input`) | P4 (bàn phím), người dùng trình đọc màn hình | Khả năng tiếp cận (WCAG 1.3.1) | **Nghiêm trọng** | **Cao** | Thay `<span>Mã kỳ</span>` bằng `<label htmlFor="check-draw-id-input">Mã kỳ</label>` | Nhỏ |
| **PH-06** | Người dùng mất sạch toàn bộ tùy chỉnh kế hoạch khi lỡ tải lại trang hoặc chuyển tab trình duyệt | `/thiet-lap` (`localStorage: {}`) | P1, P3 | Usability | **Nghiêm trọng** | **Cao** | Tự động lưu nháp cấu hình `/thiet-lap` vào `localStorage` cho khách | Nhỏ |
| **PH-07** | Người dùng mất sạch dãy số đang nhập khi lỡ bấm nhầm sang `Max 3D, 3D+` hoặc tải lại trang | `/ket-qua` → `Dò vé` (`switchCheckGame`) | P4, P1 | Usability | **Nghiêm trọng** | **Cao** | Lưu nháp theo từng trò (`draftByGame`) + lưu form vào `sessionStorage` + `?view=check` | Vừa |
| **PH-08** | Người dùng gặp lỗi ở modal đăng nhập thấy bong bóng tiếng Anh che khuất chính nút `Quên mật khẩu?` | Modal `<dialog>` (`Đăng nhập`, `Tạo tài khoản`) | P1, P2, P4 | Usability / Nội dung | **Nghiêm trọng** | **Cao** | Thêm `noValidate` lên `<form>` và hiển thị lỗi inline tiếng Việt gắn `aria-describedby` | Nhỏ |
| **PH-09** | Người gõ sai số vé nhận cùng 1 câu báo lỗi chung nên khó biết thiếu, trùng hay vượt số; nút `Dò` khóa im lặng khi trống | `/ket-qua` → `#check-nums-input` | P4, P1, P2 | Usability / Tiếp cận | **Trung bình** | **Cao** | Báo lỗi cụ thể (thiếu/trùng/vượt/chữ), gắn `aria-invalid` + `aria-describedby` | Nhỏ |
| **PH-10** | Người dùng điện thoại nhiều khả năng không gõ được dấu `;` (nhiều dãy), `Bao N` hay chữ Bingo18 vì ô nhập bật bàn phím chỉ gồm số (`inputMode="numeric"`) | `/ket-qua` → `#check-nums-input` | P3, P4 | Usability | **Trung bình** | **Trung bình** | Đổi sang `inputMode="text"` hoặc thêm nút chip `+ Dãy mới (;)` | Nhỏ |
| **PH-11** | Người dùng trên màn hẹp không đọc trọn ngày kỳ quay (bị cắt `#01425, 17/11/...`), thấy form lệch hàng và nút `Max 3D` gãy 2 dòng | `/ket-qua` → `.check__form` | P1, P2, P3, P4 | Usability / Bố cục | **Trung bình** | **Cao** | Xếp 1 cột trên mobile (`<= 30rem`), đặt `Tìm mã kỳ cũ` gọn cạnh nhãn | Nhỏ |
| **PH-12** | Người dùng mở `Chọn trên bảng số` bị đẩy `Kỳ quay` và nút `Dò` ra ngoài tầm mắt ~`1.000 px`, dễ loay hoay tìm chỗ bấm dò | `/ket-qua` → `NumberGrid` | P2, P1 | Usability / Bố cục | **Trung bình** | **Cao** | Gom chip Bao thành `<select>`/cuộn ngang và ghim thanh `Dò` ở đáy khi mở bảng số | Vừa |
| **PH-13** | Người mới dễ phân vân giữa 3 nút dò vé trùng vai trò ở đầu trang `/ket-qua`; người quen dễ bỏ sót `Dò với mọi kỳ` ẩn sâu trong trang dài `2.806–6.000 px` | `/ket-qua` (toàn trang) | P1, P3 | Kiến trúc thông tin (IA) | **Trung bình** | **Trung bình** | Tách thành 3 tab rõ ràng (`Mở thưởng \| Dò vé \| Giải & Thuế`), bỏ `✓ Dò vé` thừa | Vừa |
| **PH-14** | Người dùng dễ bấm trượt hoặc chạm nhầm nút kế bên ở hộp kiểm ĐB (`22 px`), cụm nút `0..6` Vé Bao, chip thuế (chồng lấn `4–6 px`) và link `v7.3.0` (`24,6 px`) | `/ket-qua` (Vé Bao, Thuế), `/thiet-lap` | P2, P3, người ngón tay to | Khả năng tiếp cận (WCAG 2.5.8) | **Trung bình** | **Cao** | Tăng `<label>` ĐB lên `44 px`, tăng `gap: 8px` cụm nút `0..6` & chip thuế, bổ sung `::after` `44 px` | Nhỏ |
| **PH-15** | Người dùng bàn phím phải bấm thừa 4 lần `Tab` qua thanh đáy trước nội dung chính, có nguy cơ rớt ra ngoài hộp thoại Auth và không thấy viền focus ở `Giờ mua khác` | Shell toàn cục, Modal `<dialog>`, `/thiet-lap` | P4 (bàn phím) | Khả năng tiếp cận (WCAG 2.4.7) | **Trung bình** | **Cao** | Chuyển `<nav>` đáy sau `<main>` trong DOM, khóa vòng `Tab` modal, thêm `:focus-within` cho `time` | Vừa |
| **PH-16** | Người dùng trên `/thiet-lap` dễ khựng lại vì công tắc `"Chỉ mua khi jackpot lớn hoặc chia giải"` tách rời lên một dòng phía trên nhãn | `/thiet-lap` (`Tự do theo trò`) | P3 | Usability / Bố cục | **Trung bình** | **Cao** | Đưa `<input role="switch">` cùng hàng ngang với nhãn giống danh sách 6 trò | Nhỏ |
| **PH-17** | Người dùng mở mục `"Cách trả tiền (không mất phí) và ngày bắt đầu"` bị hụt kỳ vọng vì bên trong không có trường chọn ngày bắt đầu | `/thiet-lap` (`<summary>`) | P1, P3 | Nội dung | **Trung bình** | **Cao** | Bỏ cụm `"và ngày bắt đầu"` (hoặc hiển thị bộ chọn ngày nếu dùng được cho khách) | Nhỏ |
| **PH-18** | Người bật chữ to `AA` trên màn hẹp `360×800` thấy nút ngân sách & thanh phân đoạn rớt 2 dòng chật, đẩy nút `Bộ số khác` sát thanh đáy | `/`, `/thiet-lap` (`360×800 AA`) | P2 (màn hẹp + `AA`) | Bố cục | **Trung bình** | **Cao** | Rút gọn nhãn `"Theo ngân sách"`, giảm đệm chip khi `AA` | Nhỏ |
| **PH-19** | Người quét ảnh vé dễ tin nhầm kết quả khi OCR bỏ sót dãy B / mã kỳ `#01200` trên ảnh mẫu và tự cuộn làm khuất dòng nhắc kiểm tra số | `/ket-qua` → OCR & `OcrCropDialog` | P3, người quét ảnh | Usability / Chức năng | **Trung bình** | **Trung bình** | Đặt thông báo OCR ngay trong thẻ kết quả `.check__res`; khóa khung ảnh `OcrCropDialog` để nút luôn hiện | Nhỏ |
| **PH-20** | Người dùng Chế độ Tối có thể bối rối khi chú thích `Backtest` nhắc tìm `"vạch đen"` trong khi trên màn hình là vạch màu **trắng** | `/phuong-phap` → `Số liệu chi tiết` | P3 (Chế độ Tối) | Nội dung | **Trung bình** | **Cao** | Đổi thành `"vạch đứng đậm nét là kỳ vọng toán học lý thuyết"` | Nhỏ |
| **PH-21** | Khách chưa muốn đăng nhập vào `/so-ve` chỉ thấy ví dụ tĩnh, dễ tưởng phải tạo tài khoản mới dò được vé | `/so-ve` (khách) | P1, P2 | Usability / Onboarding | **Nhẹ** | **Trung bình** | Thêm chú thích mẫu minh họa + nút phụ `"Dò vé không cần đăng nhập"` tới `/ket-qua?view=check` | Nhỏ |
| **PH-22** | Người dùng khó thấy nút `Kiểm tra kết quả mới` vì bị giấu trong `Tìm kỳ khác`, và bị rơi kết quả tìm kỳ cũ xuống dưới màn hình `360×800 AA` | `/ket-qua` (`Các kỳ quay`) | P2 | Usability | **Nhẹ** | **Cao** | Đưa nút làm mới ra cạnh `Cập nhật ...`; tự cuộn nhẹ tới kết quả tìm kiếm | Nhỏ |
| **PH-23** | Người dùng khó đọc bảng Vé Bao bị ép 4 cột, tưởng nút ĐB ở mốc 4 số bị hỏng vì không báo lý do đứng yên, và thấy bảng thuế lệch dòng | `/ket-qua` → `Giải thưởng và thuế` | P3 | Bố cục / Phản hồi | **Nhẹ** | **Cao** | Dùng `.fold` cho bảng Vé Bao; chú thích ĐB khi `< 5` số; dùng lưới 2 cột đều cho thuế | Nhỏ |
| **PH-24** | Người mới khó hiểu ý nghĩa trực quan của biểu đồ `JackpotChart`, thanh `Thử chơi 1 năm` và các thuật ngữ `P5–P95` giải thích muộn | `/phuong-phap`, `/thiet-lap` | P1, P3 | Nội dung | **Nhẹ** | **Trung bình** | Giải nghĩa ngắn `P5–P95` đầu khối, thêm mốc min/max nhỏ trên biểu đồ & chú giải vùng xanh | Nhỏ |
| **PH-25** | Người dùng chuyển sang `Max 3D, 3D+` thấy các ô số bị trống thoáng qua (`200ms+`) trước khi hiện đủ số | `/ket-qua` (`.latest .stub`) | P1, P2 | Phản hồi hiển thị | **Nhẹ** | **Trung bình** | Bỏ trạng thái `opacity: 0` delay ban đầu trên `.latest .stub` | Nhỏ |
| **PH-26** | Người dùng trên `/thiet-lap` phải cuộn qua thêm một thẻ `Thông tin ứng dụng` lặp lại đúng nội dung ở chân trang | `/thiet-lap` | P3 | Bố cục / Nội dung thừa | **Nhẹ** | **Cao** | Gỡ thẻ `Thông tin ứng dụng` dư thừa ở cuối `/thiet-lap` | Nhỏ |
| **PH-27** | Người dùng vào `/ung-ho` thấy khung mã QR MoMo bị dính lệch về mép trái thay vì cân đối giữa thẻ `Mã chuyển tiền` | `/ung-ho` | P2 | Bố cục / Thẩm mỹ | **Nhẹ** | **Cao** | Thêm `margin-inline: auto` căn giữa khung QR trong thẻ | Nhỏ |

---

### Chi tiết các phát hiện mức Nghiêm trọng

#### PH-01 — Khung CTA ghim nổi (`position: sticky`) trên `/thiet-lap` che khuất `Kiểu chơi`, `Dự kiến tháng` và kết quả `Thử chơi 1 năm`
- **Vị trí và bước thao tác:** Mở `/thiet-lap` trên màn hình `360×800 + AA`, `375×812` hoặc `390×844` → quan sát ngay màn hình đầu và cuộn xuống mục `Dự kiến tháng 11` → mở `Thử chơi 1 năm` và cuộn hết phần mô phỏng.
- **Quan sát** *(Thao tác chạy thật + ảnh PNG `t6_plan_360_aa_top.png`, `t6_plan_390_light_top.png`, `t6_plan_375_mid1.png`, `t6_plan_390_sim_1year.png`, `375x812_thiet-lap_fold.png` + DOM)*:
  - Khối `<div style="position: sticky">` bo tròn viền xanh (`26 vé / 260.000 đ` + `Đăng nhập hoặc tạo tài khoản`, đo được `311×60 px` ở `375×812`) nổi lơ lửng ngay trên thanh tab đáy.
  - Ở `360×800 + AA`, chữ trên nút xuống 2 dòng (`Đăng nhập hoặc tạo tài / khoản`), làm hộp cao hơn và đè thẳng lên dòng `Ít lỗ nhất Gợi ý`. Ở `375×812` và `390×844`, hộp đè lên dòng `Trúng nhỏ đều`.
  - Khi cuộn xuống `Dự kiến tháng 11`, hộp che dòng `Còn dư, không phải tiêu`. Khi mở `Thử chơi 1 năm`, `main.innerText` có 4 dòng gạch đầu dòng nhưng 2 dòng cuối (`"Có lời sau 1 năm: khoảng 2 trên 100 lần."` và `"Trúng ít nhất một giải từ 1 triệu trở lên trong năm: khoảng 35 trên 100 lần."`) bị khung sticky che khuất hoàn toàn. Khi cuộn tiếp xuống cuối trang, hộp hết vùng sticky của card nên trôi lửng lên giữa màn hình.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P1, P2, P3**. Người dùng màn hình nhỏ hoặc chữ to nhiều khả năng bỏ sót lựa chọn `Kiểu chơi` giữa và bỏ lỡ 2 con số xác suất quan trọng nhất của phần mô phỏng 1 năm.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (nằm trên màn hình cốt lõi `/thiet-lap`, che nội dung quyết định ở mọi kích thước thử nghiệm); **Độ tin cậy: Cao** (tái hiện 100% trên mọi viewport thử nghiệm).
- **Nguyên nhân có thể có:** Phần tử dùng `position: sticky` bên trong card dài thay vì neo đáy toàn chiều ngang với khoảng đệm an toàn (`padding-bottom`).
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Hộp bo tròn `position: sticky` nổi giữa vùng chữ đang cuộn, nút dài 7 chữ dễ rớt dòng.
  - *Đề xuất (Khuyến nghị):* Đổi sang **thanh neo đáy cố định (`position: fixed`)** đặt sát mép trên thanh tab đáy (`bottom: var(--tabbar)`), full-width, nền đục có viền trên rõ, nút 1 dòng gọn (`"Lưu kế hoạch"` hoặc `"Đăng nhập để lưu"`), kết hợp chia `/thiet-lap` thành 3 card gọn có `padding-bottom` đủ lớn để nội dung cuối luôn cuộn thoát lên trên thanh CTA *(xem thiết kế & phân tích đánh đổi tại Mục 7)*.
  - *Vì sao mức can thiệp thấp hơn chưa đủ:* Chỉ rút ngắn chữ trên nút (mức 1) không giải quyết được việc hộp `sticky` nổi đè lên nội dung đang đọc ở giữa trang và che 2 dòng kết quả `Thử chơi 1 năm`; bắt buộc phải sửa bố cục neo đáy + khoảng đệm cuộn (mức 2).
  - *Phương án khác & đánh đổi:* Bỏ sticky hoàn toàn, đặt CTA tĩnh ở cuối `Dự kiến tháng 11` (không bao giờ che chữ trên `360×800 AA`, nhưng người dùng chỉnh mục trên đầu sẽ không thấy tổng số vé cập nhật trực tiếp).
- **Công sức & căn cứ:** **Vừa** — chỉnh CSS/layout của `/thiet-lap` và kiểm tra cuộn trên 3 viewport.
- **Tiêu chí kiểm chứng:** Ở `360×800 AA`, `375×812`, `390×844`, mọi dòng của `Kiểu chơi`, `Dự kiến tháng` và đủ 4 dòng kết quả `Thử chơi 1 năm` đều hiển thị trọn vẹn không bị thanh CTA đè lên.

#### PH-02 — Ngân sách hợp lệ `50.000–100.000 đ` trên `/thiet-lap` trả về `0 vé` và `nhận lại khoảng 0 đ` không giải thích
- **Vị trí và bước thao tác:** `/thiet-lap` → ô `Ngân sách khác (đ)` → nhập `50000` hoặc `100000` rồi rời ô (`blur`).
- **Quan sát** *(Thao tác chạy thật trên `390×844` + ảnh `t6_plan_390_filters_expanded_2.png`)*:
  - Nhập `0` hiện cảnh báo `"Chưa đủ mua 1 vé: mỗi vé giá 10.000 đ."`.
  - Nhập `50000` hoặc `100000` không hiện cảnh báo nào, nhưng cả 3 lựa chọn `Kiểu chơi` đều hiện `"Bỏ 10.000 đ, nhận lại khoảng 0 đ"`, và `Dự kiến tháng 11` hiện `"0 vé đến cuối tháng: 0 đ"`, `"Còn dư, không phải tiêu: 0 đ"`, `"Tối đa mỗi tháng: 50.000 đ"` / `"100.000 đ"`.
  - Nhập `200000` trả về `"3 vé đến cuối tháng: 30.000 đ"`, `"Còn dư, không phải tiêu: 0 đ"`, riêng `Săn jackpot` vẫn ghi `"nhận lại khoảng 0 đ"`. Với `1.000.000 đ` khi tắt 3 trò jackpot (`t6_plan_390_filters_expanded_2.png`), mục dự kiến ghi `"24 vé đến cuối tháng: 240.000 đ"`, `"Còn dư, không phải tiêu: 450.000 đ"`, `"Tối đa mỗi tháng: 1.000.000 đ"` (`240k + 450k = 690k`, thiếu lời giải thích phần `310k` đã tính cho nửa đầu tháng).
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P1, P3** có ngân sách nhỏ (`50k–200k/tháng`). Người dùng nhiều khả năng hiểu nhầm công cụ bị hỏng hoặc không cho phép chơi dưới `200.000 đ/tháng`.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (tạo kết quả `0 vé` vô nghĩa ngay tại công cụ tính kế hoạch); **Độ tin cậy: Cao** (tái hiện trực tiếp trên sản phẩm chạy thật).
- **Nguyên nhân có thể có:** Bộ chia ngân sách chia theo tỉ lệ ngày còn lại trong tháng (`18/11–30/11`) hoặc áp ngưỡng phân bổ tối thiểu ẩn mà không hiển thị giải thích trên giao diện.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Hiện `0 vé` và `"nhận lại khoảng 0 đ"` dù vẫn còn trò bật và ngân sách gấp 5–10 lần giá `10.000 đ/vé`.
  - *Đề xuất:* (1) Khi số vé dự kiến còn lại trong tháng bằng `0` dù ngân sách `>= 10.000 đ`, hiển thị dòng giải thích rõ ngay dưới số vé (ví dụ: `"Phần ngân sách còn lại từ 18/11 chưa đủ phân bổ theo mức giới hạn hiện tại — thử tăng ngân sách hoặc chuyển sang Tự do theo trò"`), đồng thời vẫn tính đúng số tiền nhận lại trên mỗi `10.000 đ` theo các trò đang bật thay vì hiện `0 đ`. (2) Ghi rõ tiêu đề `"Dự kiến từ hôm nay đến hết tháng 11"` và giải thích ngắn khoản ngân sách đã trôi qua từ đầu tháng để khớp tổng `Tối đa mỗi tháng`.
  - *Vì sao sửa câu chữ thuần túy chưa đủ:* Ngoài việc bổ sung câu giải thích, phải sửa logic hiển thị ước tính `nhận lại khoảng ... đ` ở `Kiểu chơi` để không trả `0 đ` giả tạo.
- **Công sức & căn cứ:** **Vừa** — cập nhật logic tính ước tính hiển thị khi số vé tháng hiện tại bằng 0 + bổ sung copy giải thích.
- **Tiêu chí kiểm chứng:** Nhập `50000` và `100000` không bao giờ ra `"Bỏ 10.000 đ, nhận lại khoảng 0 đ"` khi có trò đang bật; người dùng đọc thấy lý do cụ thể nếu số vé còn lại bằng 0.

#### PH-03 — Chữ đỏ tiền thuế khấu trừ & tiền lỗ ở Chế độ Tối vi phạm tương phản WCAG AA (`3,49:1`)
- **Vị trí và bước thao tác:** `/ket-qua` → bật Chế độ Tối ở header → mở `Giải thưởng và thuế` → chọn/nhập `20.000.000.000 đ` (`Tính thuế TNCN`) hoặc chọn `0` số trùng ở `Máy tính Vé Bao`.
- **Quan sát** *(Thao tác chạy thật + `@axe-core/playwright@4.14.0` + `metrics.json` + ảnh `t5_p3_390_dark_tax_calc.png`, `dark_375_ket_qua_tax_contrast.png` + mã nguồn `app/globals.css:41, 1766, 1903`)*:
  - `@axe-core/playwright` báo **1 vi phạm mức `serious`** duy nhất trên toàn bộ 27 lượt quét: rule `color-contrast` trên `.prize-tax-calc__tax-amt` (`− 998.000.000 đ`, `14px` bold), đo được **`3,49:1`** (màu chữ `#d32f2f` trên nền `#171a22`, chuẩn AA yêu cầu `>= 4,5:1`).
  - `.system-prize-calc__kpi-val.negative` (`−70.000 đ`) rơi về `rgb(220, 38, 38)` (`#dc2626`) trên nền tối.
  - Mã nguồn `app/globals.css:1766, 1903` gọi `var(--color-danger, #d32f2f)` và `var(--color-danger, #dc2626)`, trong khi `:root` tại `app/globals.css:41` định nghĩa `--color-error: light-dark(oklch(48% 0.19 27), oklch(74% 0.15 27))` (ở Chế độ Tối, `oklch(74% 0.15 27)` quy đổi sRGB tương đương `~#fb8276`, cho tỉ lệ tương phản tính toán `~7,09:1` trên nền `#171a22`), không có biến `--color-danger`.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Người dùng Chế độ Tối (**P3**, người thị lực yếu buổi tối) nhiều khả năng khó đọc chính xác số tiền thuế bị khấu trừ và khoản lỗ.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (lỗi WCAG 1.4.3 trên số tiền tài chính thiết yếu, tái hiện mọi lúc); **Độ tin cậy: Cao** (đo trực tiếp từ `@axe-core/playwright` và `metrics.json`).
- **Nguyên nhân có thể có:** Lỗi gõ sai tên biến CSS (`--color-danger` thay vì `--color-error`).
- **Đề xuất (`Hiện tại → Đề xuất`):** `color: var(--color-danger, #d32f2f)` và `var(--color-danger, #dc2626)` → đổi thành `color: var(--color-error)` tại `app/globals.css:1766, 1903` (giữ token `oklch(74% 0.15 27)` trong Chế độ Tối).
- **Công sức & căn cứ:** **Nhỏ** — sửa 2 dòng CSS.
- **Tiêu chí kiểm chứng:** Quét lại `@axe-core/playwright` trong Dark Mode đạt `0` vi phạm trên 27/27 lượt và độ tương phản thực đo của `.prize-tax-calc__tax-amt` & `.system-prize-calc__kpi-val.negative` trên nền `#171a22` đạt `>= 4,5:1` (kỳ vọng `~7,09:1`).

#### PH-04 — Bật `Dò vé nhanh` dùng CSS `order: -1` làm sai thứ tự `Tab` so với bố cục hiển thị
- **Vị trí và bước thao tác:** `/ket-qua` → bấm nút `Dò vé nhanh` trên thanh phân đoạn → nhấn phím `Tab`.
- **Quan sát** *(Thao tác chạy thật + `metrics.json` `T2_P1.tabSequence` & `checkModeOrder` + mã nguồn `app/globals.css:2404`, `app/ket-qua/page.tsx:396`)*:
  - Khi bật `Dò vé nhanh`, `.kq-sections.is-check-first > .kq-check-wrap` gán `order: -1`, đưa khối `Dò vé` lên `top: 147 px` (trước `Các kỳ quay` ở `top: 707 px`), nhưng thứ tự DOM vẫn để `Các kỳ quay` đứng trước (`domCheckBeforeDraws: false`).
  - Kết quả đo `T2_P1.tabSequence`: nhấn `Tab` ngay sau `Dò vé nhanh` đưa tiêu điểm nhảy xuống nút `Power 6/55` (`y = 770 px`), `Mega 6/45`, ..., `Đọc to kết quả` (`y = 954 px`), bỏ qua hoàn toàn biểu mẫu `Dò vé` đang hiện trên màn hình đầu.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Người dùng điều hướng bàn phím (**P4**) và người dùng trình đọc màn hình nhiều khả năng sẽ mất phương hướng vì thứ tự bàn phím đi ngược bố cục hiển thị (nguy cơ vi phạm WCAG 2.4.3 & 1.3.2; *lưu ý: trình đọc màn hình thật `VoiceOver` / `TalkBack` chưa kiểm tra trực tiếp*).
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (đảo lộn thứ tự điều hướng cốt lõi của `/ket-qua`); **Độ tin cậy: Cao** (đo trực tiếp `tabSequence` trên trình duyệt chạy thật).
- **Nguyên nhân có thể có:** Dùng CSS `order: -1` để đảo vị trí hiển thị thay vì thay đổi thứ tự DOM hoặc tách panel theo tab.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Hai khối cùng render trong flex/grid và hoán vị bằng CSS `order: -1`.
  - *Đề xuất (Khuyến nghị):* Tách `/ket-qua` thành **3 tab DOM thực sự (`Mở thưởng | Dò vé | Giải & Thuế`)** với `role="tablist"` / `role="tabpanel"` chỉ hiển thị vùng đang chọn *(xem chi tiết & đánh đổi ở Mục 7)*, hoặc tối thiểu render khối `Check` lên trước trong DOM khi `viewMode === 'check'`.
  - *Vì sao can thiệp mức thấp hơn chưa đủ:* Mọi chỉnh sửa CSS đều không thay đổi được thứ tự DOM cho bàn phím và công nghệ hỗ trợ; cần đổi cấu trúc render/tab (mức 3).
- **Công sức & căn cứ:** **Vừa** — thay đổi cấu trúc render/tab trên `app/ket-qua/page.tsx`.
- **Tiêu chí kiểm chứng:** Nhấn `Tab` ngay sau khi chọn `Dò vé nhanh` (hoặc Tab `Dò vé`) phải đưa tiêu điểm vào thành phần tương tác đầu tiên bên trong khối `Dò vé` (`y < 500 px`).

#### PH-05 — Ô nhập `Mã kỳ` trong `Dò nâng cao` thiếu nhãn lập trình (`<label>`)
- **Vị trí và bước thao tác:** `/ket-qua` → `Dò vé nhanh` → mở `Dò nâng cao: nhiều kỳ, tìm kỳ cũ, dò mọi kỳ` → ô `Mã kỳ` (`#check-draw-id-input`).
- **Quan sát** *(Thao tác chạy thật + `metrics.json` `inputs[8]` + ảnh `dark_375_ket_qua_check_adv.png` + mã nguồn `app/ket-qua/check.tsx:2418-2436`)*:
  - Nhãn hiển thị trên màn hình là `<span>Mã kỳ</span>`, trong khi `<input id="check-draw-id-input" type="number" placeholder="VD: 195219">` không có `<label htmlFor>`, không có `aria-label` hay `aria-labelledby` (`"hasLabel": false` trong `metrics.json`).
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P4 (bàn phím)** và **người dùng trình đọc màn hình**: khi di chuyển vào trường này, trình đọc màn hình nhiều khả năng sẽ chỉ đọc đây là ô nhập số (kèm placeholder nếu hỗ trợ) mà không biết đây là ô nhập `"Mã kỳ"` (vi phạm WCAG 1.3.1, 3.3.2, 4.1.2); đồng thời chạm vào chữ `"Mã kỳ"` không kích hoạt focus vào ô nhập. *Lưu ý: kết quả đọc thực tế của `VoiceOver` / `TalkBack` chưa kiểm tra trực tiếp.*
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (thiếu nhãn lập trình cho trường nhập liệu trên hành trình cốt lõi); **Độ tin cậy: Cao** (xác nhận qua kiểm tra DOM trực tiếp trên sản phẩm chạy thật).
- **Nguyên nhân có thể có:** Dùng `<span>` bên trong `<form className="field">` thay vì `<label htmlFor>`.
- **Đề xuất (`Hiện tại → Đề xuất`):** `<span>Mã kỳ</span>` → `<label htmlFor="check-draw-id-input">Mã kỳ</label>`.
- **Công sức & căn cứ:** **Nhỏ** — sửa 1 thẻ JSX trong `app/ket-qua/check.tsx`.
- **Tiêu chí kiểm chứng:** `document.getElementById('check-draw-id-input').labels.length >= 1` và Accessibility Tree hiển thị `Accessible Name: "Mã kỳ"`.

#### PH-06 — Tùy chỉnh kế hoạch trên `/thiet-lap` mất sạch khi tải lại trang
- **Vị trí và bước thao tác:** `/thiet-lap` → chọn mức `2.000.000 đ` (hoặc đổi trò chơi, giờ mua, lọc bộ số) → tải lại trang (`Reload`).
- **Quan sát** *(Thao tác chạy thật trên `390×844`)*: Kiểm tra `localStorage` trước reload trả về rỗng `{}`; sau khi tải lại trang, ô `Ngân sách khác (đ)` quay về mặc định `"1.000.000"`.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P1, P3**. Người dùng nhiều khả năng mất toàn bộ công sức cấu hình nếu lỡ kéo làm mới trang trên điện thoại hoặc chuyển sang tab khác rồi bị trình duyệt nạp lại tab.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (mất dữ liệu cấu hình của người dùng); **Độ tin cậy: Cao** (tái hiện 100% khi tải lại trang).
- **Nguyên nhân có thể có:** Trạng thái kế hoạch của khách chỉ lưu trong bộ nhớ React, chưa ghi vào `localStorage`.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Khách chỉnh trên `/thiet-lap` chỉ giữ tạm trong React state.
  - *Đề xuất:* Tự động lưu nháp cấu hình `/thiet-lap` vào `localStorage` (ví dụ `vf_plan_draft_v1`), khôi phục ngay khi quay lại và mang theo sang bước đăng nhập/đăng ký (kèm đồng bộ mức ngân sách chọn thử ở `/` sang `/thiet-lap` khi bấm `Lập kế hoạch`).
- **Công sức & căn cứ:** **Nhỏ** — lưu và đọc JSON nháp qua `localStorage`.
- **Tiêu chí kiểm chứng:** Chọn `2.000.000 đ` và tắt 1 trò trên `/thiet-lap`, tải lại trang, mọi tùy chỉnh vẫn giữ nguyên.

#### PH-07 — Chuyển sang `Max 3D, 3D+` xóa trắng im lặng dãy số đang nhập và tải lại trang mất hết dữ liệu dò vé
- **Vị trí và bước thao tác:** `/ket-qua` → `Dò vé nhanh` → chọn `Power 6/55` → nhập `01 12 25 38 49 55` → (a) chọn `Max 3D, 3D+` ở ô `Trò chơi`, hoặc (b) tải lại trang (`Reload`).
- **Quan sát** *(Thao tác chạy thật + `metrics.json` + ảnh `t4_p4_375_switch_game_mid_entry.png` + mã nguồn `app/ket-qua/check.tsx:665-670`)*:
  - Khi đổi từ `Power 6/55` sang `Mega 6/45`, chuỗi số được giữ lại kèm nhắc hữu ích (`rangeHint`), nhưng khi đổi sang `Max 3D, 3D+`, `adaptPickTextForGame` trả chuỗi rỗng nên ô `Số trên vé` bị xóa trắng im lặng (`afterMax3dSwitchVal === ""`) không báo trước.
  - Sau `reload()`, ô `Số trên vé` trống trơn (`""`) và giao diện quay về tab `Kết quả mở thưởng`.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P4, P1**. Người dùng bấm nhầm sang `Max 3D` hoặc chuyển sang ứng dụng tin nhắn xem vé rồi quay lại bị trình duyệt tải lại tab nhiều khả năng sẽ phải nhập lại toàn bộ dãy số từ đầu hoặc bỏ dở tác vụ.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (xóa dữ liệu người dùng vừa nhập mà không cảnh báo/hoàn tác); **Độ tin cậy: Cao** (tái hiện 100%).
- **Nguyên nhân có thể có:** Hàm `adaptPickTextForGame` xóa chuỗi khác định dạng trực tiếp trên state chính, và state `viewMode` / `text` chưa lưu vào `sessionStorage` hoặc URL.
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* `switchCheckGame` ghi đè `""` khi khác kiểu trò; trạng thái `Dò vé nhanh` không đồng bộ URL/storage.
  - *Đề xuất:* (1) Lưu `draftByGame` theo từng trò khi `adaptPickTextForGame` không chuyển đổi được, kèm dòng thông báo nhỏ `"Đã tạm giữ dãy số Power 6/55 khi đổi sang Max 3D"` để chọn lại là có lại ngay. (2) Lưu `{ game, text, drawCount }` vào `sessionStorage` và đồng bộ `?view=check` lên URL.
- **Công sức & căn cứ:** **Vừa** — quản lý bản nháp theo trò + `sessionStorage`/URL query trong `check.tsx` & `page.tsx`.
- **Tiêu chí kiểm chứng:** Nhập 6 số `Power 6/55` → đổi sang `Max 3D` → đổi lại `Power 6/55` vẫn còn đủ 6 số; tải lại trang vẫn ở chế độ `Dò vé` và giữ nguyên dãy số.

#### PH-08 — Modal đăng nhập dùng bong bóng kiểm lỗi HTML5 tiếng Anh che đè nhãn `Quên mật khẩu?`
- **Vị trí và bước thao tác:** Bấm `Đăng nhập` ở header (hoặc `Tạo tài khoản` trên `/`, thanh CTA ở `/thiet-lap`) → để trống Email hoặc nhập `"khong-phai-email"` → bấm nút `Đăng nhập` cuối modal.
- **Quan sát** *(Thao tác chạy thật + ảnh `t8_auth_390_light_empty_err.png`, `t8_auth_390_light_invalid_err.png`)*:
  - Trình duyệt bật bong bóng tiếng Anh `"Please fill out this field."` / `"Please include an '@' in the email address. 'khong-phai-email' is missing an '@'."`, che đè trực tiếp lên nhãn `Mật khẩu` và liên kết `Quên mật khẩu?`.
- **Ảnh hưởng (*Suy luận*) & nhóm bị ảnh hưởng:** Ảnh hưởng **P1, P2, P4**. Thông báo lệch ngôn ngữ và che mất chính lối thoát `Quên mật khẩu?`, nên người dùng đang gặp trục trặc đăng nhập nhiều khả năng sẽ bối rối hoặc khó chạm đúng liên kết đặt lại mật khẩu.
- **Mức độ & Độ tin cậy:** **Nghiêm trọng** (nằm ngay trên cổng đăng nhập bắt buộc để lưu dữ liệu); **Độ tin cậy: Cao** (tái hiện 100% trên sản phẩm chạy thật).
- **Nguyên nhân có thể có:** `<form>` trong Modal Auth chưa tắt validation mặc định của trình duyệt (`noValidate`).
- **Đề xuất (`Hiện tại → Đề xuất`):**
  - *Hiện tại:* Dùng tooltip HTML5 mặc định tiếng Anh của trình duyệt.
  - *Đề xuất:* Thêm `noValidate` lên `<form>` trong `app/shell.tsx`, hiển thị lỗi inline tiếng Việt (`"Vui lòng nhập email."`, `"Email chưa đúng định dạng (ví dụ: ten@gmail.com)."`, `"Vui lòng nhập mật khẩu."`) gắn `aria-describedby` ngay dưới ô nhập (giống thông báo `"Hãy nhập email trước, rồi bấm Quên mật khẩu."` đã làm rất tốt ở `t8_auth_390_light_forgot.png`).
- **Công sức & căn cứ:** **Nhỏ** — bổ sung validate inline tiếng Việt trong `app/shell.tsx`.
- **Tiêu chí kiểm chứng:** Bấm gửi trống hoặc nhập sai email ở cả 2 tab `Đăng nhập` và `Tạo tài khoản` đều hiện lỗi tiếng Việt dưới ô nhập, không bật tooltip tiếng Anh và không che `Quên mật khẩu?`.

---

### Các phát hiện mức Trung bình và Nhẹ (dạng rút gọn đầy đủ)

- **PH-09 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Lỗi nhập số trên `/ket-qua` dùng 1 câu mẫu chung, thiếu ARIA và nút `Dò` khóa im lặng:**
  - *Quan sát (nguồn: Thao tác chạy thật + `metrics.json` `inputs[5]` + ảnh `t4_p4_375_error_letters.png`):* Cả 4 lỗi `01 02`, `01 01 02 03 04 05`, `01 02 03 04 05 99`, `abc` đều trả về đúng 1 chuỗi `"Số chưa đúng: cần 6 số từ 01 đến 55..."`; `#check-nums-input` có `"ariaInvalid": ""`, `"ariaDescribedBy": ""`, và nút `Dò` ở trạng thái `disabled` khi ô trống mà không nhắc lý do.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng gõ nhầm (đặc biệt trùng số hoặc vượt giới hạn) nhiều khả năng phải tự rà từng chữ số để sửa; người dùng trình đọc màn hình có nguy cơ không nhận diện được trạng thái lỗi (WCAG 3.3.1, 3.3.3; *trình đọc màn hình thật chưa kiểm tra*). **Mức Trung bình** vì gây chậm và tốn công sửa lỗi trên luồng cốt lõi nhưng vẫn có thể tự rà để sửa; **Độ tin cậy Cao** vì tái hiện trực tiếp 4/4 trường hợp.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại 1 thông báo mẫu chung, không có `aria-invalid`/`aria-describedby` → Đề xuất phân tích nguyên nhân cụ thể (`"Thiếu 4 số (mới có 2/6)"`, `"Số 01 bị trùng"`, `"Số 99 vượt quá 55"`) và gắn `aria-invalid={Boolean(err)}` + `aria-describedby`.
  - *Tiêu chí kiểm chứng:* Nhập `01 01 02 03 04 05` báo rõ `"Số 01 bị trùng"` và `#check-nums-input[aria-invalid="true"]`.

- **PH-10 (Trung bình · Độ tin cậy Trung bình · Công sức Nhỏ) — `inputMode="numeric"` trên `#check-nums-input` cản trở gõ `;`, `Bao N`, hoặc chữ Bingo18:**
  - *Quan sát (nguồn: Đo DOM chạy thật trong `metrics.json` `inputs[5]` + ảnh `t2_p1_375_check_mode.png` + mã nguồn `app/ket-qua/check.tsx:1768`; **lưu ý: bàn phím ảo iOS/Android thật chưa kiểm tra**):* `#check-nums-input` đặt `inputMode="numeric"`, trong khi đoạn hướng dẫn ngay trên yêu cầu `"nhiều dãy cách nhau bằng dấu chấm phẩy"`, còn `Bingo18` cần nhập chữ (`Lon`, `Hoa`, `Nho`) hoặc từ khóa `Bao`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Trên bàn phím số điện thoại iOS/Android thật, kiểu `numeric` nhiều khả năng chỉ hiển thị phím chữ số (thiếu dấu `;` và chữ cái), khiến người dùng nhiều khả năng không gõ được nhiều dãy hoặc chữ Bingo18 nếu không dán từ clipboard. **Mức Trung bình** vì vẫn dò từng dãy đơn hoặc dùng `Chọn trên bảng số` / dán SMS được; **Độ tin cậy Trung bình** vì đã quan sát rõ thuộc tính `inputMode="numeric"` trên DOM thật nhưng hành vi hiển thị phím cụ thể trên bàn phím ảo iOS/Android thật chưa kiểm tra trực tiếp.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `inputMode="numeric"` trên `#check-nums-input` → Đề xuất chuyển sang `inputMode="text"` (hoặc giữ `numeric` kèm nút chip `+ Thêm dãy (;)` ngay cạnh ô nhập cho vé nhiều dãy).
  - *Tiêu chí kiểm chứng:* Kiểm tra thuộc tính DOM `inputMode` và thử nhập dấu `;` cùng chữ `Lon` trực tiếp trên bàn phím ảo iOS/Android thật ở Lượt 3.

- **PH-11 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Lưới 2 cột `.check__form` trên màn hình hẹp làm lệch hàng, cắt chữ kỳ quay và gãy nút Max 3D:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t2_p1_375_check_mode.png`, `t4_p4_375_switch_game_mid_entry.png`):* Cột `Kỳ quay` chứa thêm nút `Tìm mã kỳ cũ` đẩy `<select>` thấp hơn cột `Trò chơi`; tên kỳ bị cắt cụt thành `#01425, 17/11/...`; placeholder `6 số từ 01 đến 55...` bị cắt ở cuối; khi chọn `Max 3D, 3D+`, hai nút `3D Cơ bản` và `3D+ (2 bộ)` bị ép quấn 2 dòng.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng nhiều khả năng khó đọc ngày mở thưởng của kỳ đang dò để xác nhận đúng tờ vé, dễ nhầm kỳ. **Mức Trung bình** vì gây chậm và dễ nhầm trên tác vụ cốt lõi nhưng vẫn mở `<select>` chọn lại được; **Độ tin cậy Cao** vì thấy rõ trên ảnh chụp 375 px.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `.check__form` chia 2 cột chật ở `<= 390 px` → Đề xuất ở `<= 30rem` xếp `.check__form` thành 1 cột dọc (`grid-template-columns: 1fr`), đặt `Tìm mã kỳ cũ` gọn cạnh nhãn trên cùng một hàng full-width.
  - *Tiêu chí kiểm chứng:* Ở `360×800 AA` và `375×812`, `<select>` kỳ quay hiển thị đầy đủ `#01425, 17/11/2026` không dấu `...` và nút `3D Cơ bản | 3D+ (2 bộ)` nằm trên 1 dòng.

- **PH-12 (Trung bình · Độ tin cậy Cao · Công sức Vừa) — Mở `Chọn trên bảng số` (`NumberGrid`) đẩy `Kỳ quay` và nút `Dò` xuống ~`1.000 px` ngoài khung nhìn:**
  - *Quan sát (nguồn: Thao tác chạy thật + đo `scrollHeight` + ảnh `t3_p2_360_aa_bao7_selected.png`, `t3_p2_360_aa_numbergrid.png`):* 12 nút `Bao` trải 4 hàng + khay `Đang chọn:` + 55 bóng làm `scrollHeight` tăng từ `2.955 px` lên `3.786 px` (`360×800 AA`), đẩy nút `Dò` xuống ngoài màn hình sau khi chọn đủ `7/7` số.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người mới hoặc người lớn tuổi (**P1, P2**) chọn xong đủ số nhiều khả năng tưởng đã xong hoặc phải loay hoay cuộn tìm nút `Dò`. **Mức Trung bình** vì vẫn cuộn xuống bấm `Dò` được sau khi dò tìm; **Độ tin cậy Cao** vì đo và chụp trực tiếp trên `360×800 AA`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại 12 nút Bao dàn 4 hàng và nút `Dò` trôi xa xuống dưới → Đề xuất gom 12 nút Bao thành 1 hàng cuộn ngang hoặc `<select>`, và ghim nút `Dò` ở đáy khung nhìn (`position: sticky` trên tabbar) khi `NumberGrid` đang mở.
  - *Tiêu chí kiểm chứng:* Trên `360×800 AA`, khi đang mở `NumberGrid` và chọn đủ 6–7 số, nút `Dò` luôn nhìn thấy ngay trong khung nhìn mà không cần cuộn.

- **PH-13 (Trung bình · Độ tin cậy Trung bình · Công sức Vừa) — 3 điểm vào dò vé trùng vai trò trên `/ket-qua` và `Dò với mọi kỳ` ẩn sâu trong `Dò nâng cao`:**
  - *Quan sát (nguồn: Thao tác chạy thật + `metrics.json` `scrollHeight: 2806..6000` + ảnh `t2_p1_375_above_fold.png`, `t3_p3_390_backtest_hist.png`):* Đầu trang hiển thị cùng lúc nút `✓ Dò vé` cạnh `<h1>`, thanh phân đoạn `Kết quả mở thưởng | Dò vé nhanh` và các nút `✓ Dò kỳ này` trên thẻ kỳ. Toàn trang dài `2.806–6.000 px`, trong khi `Dò với mọi kỳ` bị ẩn trong `<details>` `Dò nâng cao`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người mới (**P1**) nhiều khả năng phân vân giữa `✓ Dò vé` và `Dò vé nhanh`, còn người chơi thường xuyên (**P3**) dễ bỏ qua `Dò với mọi kỳ`. **Mức Trung bình** vì không chặn hoàn thành nhưng làm tăng tải nhận thức và công sức cuộn trên màn hình cốt lõi; **Độ tin cậy Trung bình** vì mức độ phân vân phụ thuộc vào thói quen người dùng thật.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại 1 trang dài nhồi 3 nút dò vé ở đầu trang + `Dò với mọi kỳ` giấu trong `<details>` → Đề xuất gộp thành 3 tab rõ ràng (`Mở thưởng | Dò vé | Giải & Thuế`), bỏ nút `✓ Dò vé` trùng lặp ở `<h1>`, và đưa `Dò với mọi kỳ` thành nút phụ ngay cạnh `Lưu vào Sổ vé` *(xem Mục 7)*.
  - *Tiêu chí kiểm chứng:* Mỗi hành động chính ở đầu trang `/ket-qua` chỉ có 1 lối vào duy nhất, chiều dài cuộn mỗi tab giảm xuống `~900–1.500 px`.

- **PH-14 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Hộp kiểm ĐB `< 24 px`, chồng lấn vùng chạm `44 px` ở Vé Bao/Thuế và link `24,6 px` không có `::after`:**
  - *Quan sát (nguồn: Đo DOM chạy thật trong `metrics.json` + ảnh `t5_p3_390_light_bao_calc.png`, `t5_p3_390_light_tax_calc.png`, `t6_plan_375_bottom.png`):* (1) Hộp kiểm `"Trúng thêm bóng đặc biệt săn Jackpot 2"` trong `Máy tính Vé Bao` có thẻ `<label>` cao chỉ **`22 px`** (`275×22 px`, `input` `22×22 px` — vi phạm WCAG 2.2 SC 2.5.8 tối thiểu `24×24 px`); (2) Cụm nút `0..6` (`.system-prize-calc__ball-btn`, `34×36 px`, `gap 4px`) có tâm cách nhau `38 px` nên vùng giả `::after` `44 px` bị **chồng lấn `6 px`**; (3) Các chip mức giải nhanh thuế (`.prize-tax-calc__presets`, cao `36 px`, `gap dọc 4px`) **chồng lấn `4 px`** theo chiều dọc; (4) Link `a("v7.3.0")` trên `/thiet-lap` đo được **`51,7×24,6 px`** không có `::after` `44 px`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng thao tác một tay hoặc ngón tay to (**P2, P3**) nhiều khả năng chạm nhầm nút kế bên hoặc bấm trượt hộp kiểm ĐB. **Mức Trung bình** (vi phạm chuẩn tiếp cận WCAG 2.5.8 `24 px` và khuyến nghị cảm ứng `44 px`, gây thao tác nhầm nhưng vẫn bấm lại được); **Độ tin cậy Cao** vì đo kích thước bounding-box trực tiếp trên DOM.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `<label>` ĐB `22 px`, `gap 4px` gây chồng lấn vùng chạm `44 px`, link `v7.3.0` thiếu `::after` → Đề xuất đặt `min-height: 44px` cho `<label>` checkbox ĐB; tăng `gap` lên `var(--space-xs)` (`8px`) cho cụm nút `0..6` và chip mức giải thuế; bổ sung `::after` `44 px` cho các nút/link độc lập `< 44 px` (hoặc gỡ card thừa ở `PH-26`).
  - *Tiêu chí kiểm chứng:* `0` thành phần tương tác ngoài văn bản nội tuyến có vùng chạm `< 24 px`; khoảng cách tâm giữa các nút có `::after` `44 px` đạt `>= 44 px`.

- **PH-15 (Trung bình · Độ tin cậy Cao · Công sức Vừa) — Thứ tự DOM của thanh tab đáy, vòng `Tab` trong modal Auth và viền focus `input[type="time"]`:**
  - *Quan sát (nguồn: Kiểm tra bàn phím `Tab` trực tiếp trên trình duyệt chạy thật ở `/`, `/thiet-lap` bước Tab #23 và Auth `<dialog>` ở `390×844` + ảnh `focus_nav_tab.png`, `focus_auth_modal.png`):* (1) Trên `/` và `/thiet-lap`, phím `Tab` bước 6–9 đi qua 4 tab thanh đáy (`Hôm nay`, `Sổ vé`, `Kết quả`, `Kế hoạch`) rồi bước 10 mới vào CTA chính trong `<main>`; (2) Trong Auth `<dialog>`, phím `Tab` bỏ qua tab `Tạo tài khoản` do dùng cơ chế chuyển bằng phím mũi tên trong nhóm tab (*roving tabindex*) và ở bước #9 sau nút submit `Đăng nhập` rơi ra `document.body` (`insideDialog: false`) trước khi vòng về nút `Đóng` (#10); (3) Ô `<input type="time">` (`Giờ mua khác`, bước Tab #23 trên `/thiet-lap`) trả `matchesFocusVisible: false`, `outline: 2px solid rgba(0, 0, 0, 0)`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng bàn phím (**P4**) nhiều khả năng phải bấm thừa 4 lần `Tab` ở mỗi trang, dễ mất phương hướng nếu tiêu điểm rơi ra `body` trong hộp thoại và khó nhận ra đang đứng ở ô `Giờ mua khác` (WCAG 2.4.7; *trình đọc màn hình thật `VoiceOver`/`TalkBack` chưa kiểm tra*). **Mức Trung bình** vì vẫn hoàn thành được tác vụ bằng bàn phím nhưng tốn thao tác thừa và thiếu phản hồi focus ở một ô nhập; **Độ tin cậy Cao** vì tái hiện trực tiếp qua kịch bản `Tab`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `<nav>` đáy đặt trước `<main>` trong DOM, `<dialog>` cho phép focus chạm `body` và `time` không có viền focus rõ → Đề xuất chuyển `<nav>` thanh đáy xuống sau `<main>` trong DOM (vẫn ghim CSS `fixed` ở đáy); khóa vòng `Tab` khép kín bên trong `<dialog>`; bổ sung `:focus-within` hiển thị viền `2px solid var(--color-accent)` cho `.input` chứa `type="time"`.
  - *Tiêu chí kiểm chứng:* `Tab` sau header vào thẳng CTA đầu `<main>`; `activeElement` không chạm `body` khi `Tab` trong `<dialog>`; `Giờ mua khác` hiện rõ viền focus khi `Tab` tới.

- **PH-16 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Công tắc `"Chỉ mua khi jackpot lớn hoặc chia giải"` tách rời khỏi nhãn chữ:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t6_plan_390_free_mode_top.png` trên `/thiet-lap` → `Tự do theo trò`):* `<input role="switch">` nằm trơ trọi một dòng phía trên câu nhãn chữ, trái ngược với 6 công tắc trò chơi bên dưới (cùng hàng ngang bên trái huy hiệu tên trò).
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P3**) nhiều khả năng khựng lại vì không chắc công tắc thuộc về đoạn giải thích trên hay dòng chữ dưới. **Mức Trung bình** vì nằm trên hành trình cốt lõi `/thiet-lap` và phá vỡ tính nhất quán ngay trong cùng màn hình nhưng vẫn bấm bật/tắt được; **Độ tin cậy Cao** vì thấy rõ trên ảnh chụp.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại công tắc và nhãn xếp chồng 2 dòng tách rời → Đề xuất bọc `<input role="switch">` và nhãn `"Chỉ mua khi jackpot lớn hoặc chia giải"` trong cùng một hàng flex ngang (`align-items: center`).
  - *Tiêu chí kiểm chứng:* Trên `360×800` và `390×844`, công tắc và nhãn nằm trên cùng một hàng ngang.

- **PH-17 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Tiêu đề `"Cách trả tiền (không mất phí) và ngày bắt đầu"` thiếu trường ngày bắt đầu khi mở:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t6_plan_390_payment_expanded.png` trên `/thiet-lap`):* Mở `<summary>` chỉ hiện `Trả tiền qua: [MoMo, phí 3% | Không mất phí]`, không có ô chọn ngày bắt đầu ở trạng thái khách.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng mở mục này để dời ngày bắt đầu kế hoạch sang đầu tháng sau nhiều khả năng bị hụt kỳ vọng hoặc mất công tìm kiếm. **Mức Trung bình** vì nhãn hứa chức năng không có trên màn hình khách nhưng không chặn hoàn thành phần ngân sách; **Độ tin cậy Cao** vì kiểm tra trực tiếp trạng thái mở rộng.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `<summary>` luôn ghi `"Cách trả tiền (không mất phí) và ngày bắt đầu"` dù không có ô ngày → Đề xuất đổi nhãn ở trạng thái khách thành `"Cách trả tiền (không mất phí)"` (hoặc hiển thị bộ chọn ngày bắt đầu cho cả khách).
  - *Tiêu chí kiểm chứng:* Mọi nội dung nêu trong tiêu đề `<summary>` đều xuất hiện khi mở rộng.

- **PH-18 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Nút ngân sách & tab phân đoạn rớt 2 dòng chật ở `360×800 + AA`:**
  - *Quan sát (nguồn: Thao tác chạy thật trên `360×800 AA` + ảnh `t1_home_360_aa_top.png`, `t6_plan_360_aa_top.png`):* Khi bật chữ to `AA`: chip `1.000.000 đ` và link `Xem phương pháp` trên `/` bị đẩy rớt xuống hàng 2; trên `/thiet-lap`, thanh `Theo ngân sách tháng | Tự do theo trò` và chip `2.000.000 đ` cũng rớt 2 dòng, làm phần đầu trang kéo dài đẩy nội dung chính sát thanh tab đáy.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng chữ to trên màn hình hẹp (**P2**) nhiều khả năng phải cuộn nhiều hơn mới thấy trọn vùng thao tác đầu trang. **Mức Trung bình** vì ảnh hưởng trực tiếp tới màn hình đầu của cả `/` và `/thiet-lap` khi bật `AA` nhưng vẫn bấm được; **Độ tin cậy Cao** vì quan sát rõ trên ảnh chụp `360×800 AA`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại nhãn `"Theo ngân sách tháng"` dài và padding chip giữ cố định khi `AA` → Đề xuất rút gọn nhãn phân đoạn thành `"Theo ngân sách"` / `"Tự do theo trò"`, và giảm đệm ngang nhẹ cho 3 chip ngân sách `/` ở `data-text="lg"` để giữ trên 1 hàng.
  - *Tiêu chí kiểm chứng:* Thanh phân đoạn `/thiet-lap` và 3 chip `/` nằm trên 1 hàng ở `360×800 AA` mà không tràn ngang.

- **PH-19 (Trung bình · Độ tin cậy Trung bình · Công sức Nhỏ) — OCR đọc sót dãy B & mã kỳ trên ảnh thử nghiệm, tự cuộn làm khuất cảnh báo & nút crop:**
  - *Quan sát (nguồn: Thao tác chạy thật với ảnh PNG tổng hợp + ảnh `t3_ocr_after_scan.png`, `t3_ocr_crop_dialog_375.png`, `verify_crop_settled_375.png`):* Ảnh thử nghiệm gồm `KY #01200` và 2 dãy `A`, `B`, nhưng hệ thống chỉ điền 1 dãy (`03 11 19 27 38 44`) và giữ kỳ `#01423`; đồng thời trang tự cuộn xuống `.check__res` khiến dòng nhắc `.check__ocr-msg` (`"Đã đọc Power 6/55 · 1 dãy số từ ảnh. Hãy kiểm tra lại số trước khi dò."`) bị đẩy khuất lên trên màn hình. Ngoài ra trong `OcrCropDialog`, ảnh cao đẩy 2 nút `Hủy / Quét vùng đã chọn` xuống dưới phải cuộn. *(Lưu ý: độ chính xác OCR với vé giấy và camera thật chưa kiểm tra.)*
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng quét ảnh nhiều khả năng tin nhầm kết quả `"Không trúng."` khi máy đọc sót dòng hoặc sai kỳ mà không nhìn thấy dòng nhắc kiểm tra lại. **Mức Trung bình** vì là công cụ phụ trên `/ket-qua` nhưng ảnh hưởng trực tiếp tới độ tin cậy của kết quả dò; **Độ tin cậy Trung bình** vì mới kiểm thử trên ảnh PNG tổng hợp chứ chưa thử với vé giấy thật qua camera.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `.check__ocr-msg` nằm trên form bị cuộn qua và `OcrCropDialog` đẩy nút xuống dưới → Đề xuất đưa `.check__ocr-msg` vào ngay đầu thẻ kết quả `.check__res` (hoặc nhắc rõ khi chưa nhận diện được mã kỳ), và cố định chiều cao vùng canvas trong `OcrCropDialog` để nút `Hủy / Quét vùng đã chọn` luôn hiện sẵn *(phần nâng độ chính xác nhận diện Tesseract trên vé nhiều dãy thật là hạng mục riêng cần kiểm thử ngoài thực tế)*.
  - *Tiêu chí kiểm chứng:* Thông báo kiểm tra lại số OCR luôn hiển thị trong khung nhìn cùng với kết quả dò; 2 nút trong `OcrCropDialog` luôn thấy ngay không cần cuộn.

- **PH-20 (Trung bình · Độ tin cậy Cao · Công sức Nhỏ) — Chú thích `Backtest` trên `/phuong-phap` gọi `"vạch đen"` khi Chế độ Tối hiện vạch màu trắng:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `dark_375_phuong_phap_backtest.png` + mã nguồn `app/phuong-phap/page.tsx:207`):* Vạch kỳ vọng `.bt__exp` trong Chế độ Tối hiển thị rõ nét bằng **màu trắng**, nhưng dòng chú thích ngay dưới vẫn viết `"vạch đen là kỳ vọng toán học lý thuyết"`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng bật Chế độ Tối (**P3**) nhiều khả năng bối rối khi tìm `"vạch đen"` trên nền thanh màu xám tối. **Mức Trung bình** vì làm sai lệch thông tin giải thích biểu đồ ở Chế độ Tối nhưng không chặn các tác vụ chính; **Độ tin cậy Cao** vì thấy rõ mâu thuẫn trên ảnh chụp Dark Mode.
  - *Đề xuất (Hiện tại → Đề xuất):* `"vạch đen là kỳ vọng toán học lý thuyết"` → `"vạch đứng đậm nét là kỳ vọng toán học lý thuyết"` (hoặc dùng ký hiệu minh họa đổi màu theo theme).
  - *Tiêu chí kiểm chứng:* Chú thích khớp trực quan ở cả Chế độ Sáng lẫn Chế độ Tối.

- **PH-21 (Nhẹ · Độ tin cậy Trung bình · Công sức Nhỏ) — `/so-ve` ở chế độ khách thiếu hướng dẫn và thiếu lối tắt sang `Dò vé` không cần đăng nhập:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `so_ve_375_light.png`, `so_ve_360_aa.png`, `360x800_so-ve_fold.png`):* Khối `Ví dụ sổ vé` có `0` tương tác, không có câu giải thích đây là dữ liệu mẫu tĩnh hay cách vé được lưu vào sổ, không có liên kết sang `/ket-qua` để dò thử miễn phí; ở `360×800` chân trang sát mép thanh đáy.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người mới (**P1, P2**) chưa muốn tạo tài khoản nhiều khả năng hiểu nhầm phải đăng nhập mới dò được vé. **Mức Nhẹ** vì vẫn tự bấm qua tab `Kết quả` ở thanh đáy được; **Độ tin cậy Trung bình** vì phản ứng thực tế phụ thuộc vào mức độ quen thanh điều hướng của người mới.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `/so-ve` khách chỉ có nút `Đăng nhập` và thẻ mẫu tĩnh → Đề xuất thêm dòng chú thích ngắn dưới `Ví dụ sổ vé` và 1 nút phụ `"Dò vé không cần đăng nhập"` trỏ tới `/ket-qua?view=check` (kèm `padding-bottom` thoáng hơn cho `<main>`).
  - *Tiêu chí kiểm chứng:* Người chưa đăng nhập vào `/so-ve` thấy rõ lối tắt sang `Dò vé` trong 1 chạm.

- **PH-22 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — `Kiểm tra kết quả mới` ẩn trong `Tìm kỳ khác`; kết quả tìm kỳ cũ bị đẩy xuống dưới ở `360×800 AA`:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t2_p2_360_tim_ky_khac.png`, `t2_p2_360_search_result.png`):* Nút `Kiểm tra kết quả mới` nằm cuối `<details>` `Tìm kỳ khác`; khi nhập `01587`, hộp tìm kiếm chiếm phần trên nên thẻ kết quả `#01587` rơi xuống mép đáy `800 px`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P2**) nhiều khả năng khó tìm thấy nút làm mới dữ liệu hoặc tưởng tìm mã kỳ chưa trả kết quả. **Mức Nhẹ** vì không chặn việc xem kỳ quay và chỉ cần cuộn nhẹ; **Độ tin cậy Cao** vì tái hiện trực tiếp trên `360×800 AA`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại nút làm mới nằm ẩn trong `<details>` và tìm kỳ cũ không cuộn tới kết quả → Đề xuất đặt nút làm mới nhỏ ngay cạnh dòng `Cập nhật 18/11/2026 ...` và tự cuộn nhẹ tới thẻ kết quả sau khi tìm.
  - *Tiêu chí kiểm chứng:* Nút làm mới thấy ngay tại đầu mục `Các kỳ quay`; kết quả tìm kỳ cũ nằm gọn trong khung nhìn sau khi tìm.

- **PH-23 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Bảng `Máy tính Vé Bao` 4 cột ép chữ; checkbox ĐB mốc 4 số không báo lý do; hàng bảng thuế lệch dòng:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t5_p3_390_light_bao_calc.png`, `t5_p3_390_light_tax_calc.png`):* Bảng Vé Bao không dùng `.fold` nên tiêu đề `Hạng / giải`, `Số giải / trúng`, `Đơn giá / giải` bị ngắt 2 dòng; tick `Trúng thêm bóng đặc biệt săn Jackpot 2` khi chọn `4` số chính không đổi bảng thưởng và không giải thích; `.prize-tax-calc__row` ngắt dòng trái/phải không đều giữa `Tổng giải trước thuế:` và `Thu nhập tính thuế:`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P3**) nhiều khả năng tưởng tick ĐB bị lỗi ở mốc 4 số và thấy bảng thuế kém gọn mắt. **Mức Nhẹ** vì các con số tính toán vẫn đúng và nằm ở khối công cụ phụ; **Độ tin cậy Cao** vì quan sát trực tiếp trên ảnh chụp.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại bảng Vé Bao 4 cột tĩnh, checkbox ĐB `< 5` số im lặng và hàng thuế chia không đều → Đề xuất áp dụng class `.fold` cho `.system-prize-calc__table` trên mobile; vô hiệu hóa/chú thích `"Cần trúng đủ 5 số chính + ĐB để ăn Jackpot 2"` khi `< 5` số; dùng `grid-template-columns: minmax(0, 1fr) auto` cho `.prize-tax-calc__row`.
  - *Tiêu chí kiểm chứng:* Bảng Vé Bao xếp thẻ `.fold` gọn ở `375 px` và checkbox ĐB có giải thích rõ khi chọn `< 5` số.

- **PH-24 (Nhẹ · Độ tin cậy Trung bình · Công sức Nhỏ) — Thiếu mốc/chú giải trực tiếp trên biểu đồ `JackpotChart`, `Thử chơi 1 năm` và thuật ngữ thống kê giải thích muộn:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `phuong_phap_375_jchart_view.png`, `phuong_phap_375_backtest_view.png`, `t6_plan_390_sim_1year.png`):* Trên `/phuong-phap`, `JackpotChart` (`343×56 px`) không có mốc trục trên SVG, còn `dải P5–P95`, `độ lệch z`, `mức sai sót (q)` xuất hiện trước đoạn chú thích cuối `Backtest`. Trên `/thiet-lap`, thanh ngang `Thử chơi 1 năm` chỉ ghi chữ `hòa vốn` dưới vạch đứng mà chưa chú thích vùng tô xanh (`8/10 lần`) và vạch xanh đậm.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người mới (**P1**) nhiều khả năng khó đọc nhanh ý nghĩa trực quan của biểu đồ và vùng tô màu. **Mức Nhẹ** vì chỉ ảnh hưởng khả năng đọc nhanh thông tin tham khảo chứ không chặn thao tác; **Độ tin cậy Trung bình** vì mức độ hiểu biểu đồ phụ thuộc vào trình độ thống kê của người dùng thật.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại chú thích `P5–P95` đặt cuối khối, `JackpotChart` và thanh `Thử chơi 1 năm` thiếu nhãn ngắn → Đề xuất thêm giải nghĩa ngắn ngay đầu `Backtest` (`"dải P5–P95: 90% trường hợp nằm trong khoảng này"`), thêm 2 mốc min/max nhỏ cạnh `JackpotChart` và 1 dòng chú giải dưới thanh `Thử chơi 1 năm` (`"vùng xanh: 8/10 lần · vạch xanh: hay gặp nhất"`).
  - *Tiêu chí kiểm chứng:* Người mới đọc hiểu ý nghĩa vùng tô màu mà không phải dò xuống cuối đoạn chữ.

- **PH-25 (Nhẹ · Độ tin cậy Trung bình · Công sức Nhỏ) — Ô số `Max 3D` ẩn `opacity: 0` trong `200ms+` đầu khi chuyển tab:**
  - *Quan sát (nguồn: Thao tác chạy thật + ảnh `t2_p2_360_aa_max3d.png` chụp ở `600ms` so với `verify_max3d_settled.png` ở `1.600ms` + mã nguồn `app/globals.css:397`):* Khi mới chuyển sang `Max 3D, 3D+`, ảnh đầu chỉ hiện nhãn `Đặc biệt`, `Nhất`, `Nhì` trống số trước khi hiện đủ 20 bộ số do `.latest .stub` đặt `animation-delay: calc(200ms + var(--i, 0) * 60ms)` từ `opacity: 0`.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P1, P2**) trên máy chậm nhiều khả năng có cảm giác ô số bị trống thoáng qua khi vừa bấm chuyển tab. **Mức Nhẹ** vì số tự hiện đầy đủ ngay sau đó; **Độ tin cậy Trung bình** vì mức độ chú ý phụ thuộc tốc độ máy và mắt nhìn của từng người.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại `.latest .stub` khởi đầu ở `opacity: 0` kèm delay `200ms+` → Đề xuất bỏ `opacity: 0` khởi đầu trên `.latest .stub` (giữ chuyển động nhẹ không delay).
  - *Tiêu chí kiểm chứng:* Chuyển sang tab `Max 3D, 3D+` thấy đầy đủ số ngay ở frame hiển thị đầu tiên.

- **PH-26 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Thẻ `Thông tin ứng dụng` cuối `/thiet-lap` lặp lại nội dung footer:**
  - *Quan sát (nguồn: Thao tác chạy thật trên `/thiet-lap` + ảnh `t6_plan_375_bottom.png`, `375x812_thiet-lap_full.png`):* Cuối `/thiet-lap` có card `Thông tin ứng dụng` (`Wave UX v7`, `v7.3.0`, `35689a9`) lặp lại chính pill `v7.3.0 · 35689a9` của footer ngay bên dưới (đồng thời chứa link `a("v7.3.0")` cao `24,6 px` đã ghi ở `PH-14`).
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P3**) phải cuộn qua một khối thông tin trùng lặp không phục vụ việc lập kế hoạch ở cuối trang. **Mức Nhẹ** vì chỉ làm trang dài thêm một đoạn ngắn ở cuối; **Độ tin cậy Cao** vì quan sát rõ trên ảnh toàn trang `/thiet-lap`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại thẻ `Thông tin ứng dụng` lặp lại footer ở cuối `/thiet-lap` → Đề xuất gỡ thẻ `Thông tin ứng dụng` khỏi `/thiet-lap` (giữ thông tin phiên bản ở footer toàn cục và `/phuong-phap`).
  - *Tiêu chí kiểm chứng:* Cuối `/thiet-lap` kết thúc gọn sau `Dự kiến tháng` / `Thử chơi 1 năm`, không còn thẻ trùng lặp phía trên footer.

- **PH-27 (Nhẹ · Độ tin cậy Cao · Công sức Nhỏ) — Khung mã QR MoMo trên `/ung-ho` bị lệch trái trong thẻ `Mã chuyển tiền`:**
  - *Quan sát (nguồn: Thao tác chạy thật trên `/ung-ho` + ảnh `t8_ungho_360_aa_top.png`, `t8_ungho_390_dark.png`, `375x812_ung-ho_fold.png`):* Khối ảnh QR có bề rộng cố định hẹp hơn thẻ cha và nằm dính sát mép trái thẻ `Mã chuyển tiền`, chừa khoảng trống lớn bên phải.
  - *Ảnh hưởng (suy luận), lý do xếp mức & độ tin cậy:* Người dùng (**P2**) thấy bố cục kém cân đối trực quan ở khu vực trung tâm của trang `/ung-ho` (tuy nhiên mã QR và nút `Chép` vẫn thao tác được). **Mức Nhẹ** vì chỉ là lỗi thẩm mỹ không cản trở việc quét mã hoặc sao chép số tài khoản; **Độ tin cậy Cao** vì quan sát đồng nhất trên cả `360+AA`, `375` và `390+Dark`.
  - *Đề xuất (Hiện tại → Đề xuất):* Hiện tại khung QR căn trái theo dòng mặc định → Đề xuất thêm `margin-inline: auto` (hoặc `align-self: center`) để căn giữa khung QR trong thẻ `Mã chuyển tiền`.
  - *Tiêu chí kiểm chứng:* Ở `360×800 AA`, `375×812` và `390×844`, ảnh QR nằm chính giữa theo chiều ngang trong thẻ `Mã chuyển tiền`.

---

### Các chủ đề chung (Nguyên nhân gốc xuyên suốt)
1. **Nhồi quá nhiều công cụ và tùy chọn vào một màn hình cuộn dọc đơn:** Cả `/thiet-lap` (`~2.300 px`) và `/ket-qua` (`2.806–6.000 px`) đều xếp chồng toàn bộ chức năng chính lẫn máy tính phụ vào một luồng cuộn, làm mất định hướng, đẩy nút chính (`Dò`) ra khỏi tầm mắt và buộc dùng các mẹo CSS (`position: sticky` trong card ở `PH-01`, `order: -1` ở `PH-04`).
2. **Mất dữ liệu nhập liệu khi thay đổi ngữ cảnh:** Cả `/thiet-lap` (`PH-06`) và `/ket-qua` (`PH-07`) đều chưa lưu nháp cục bộ (`localStorage` / `sessionStorage`) và chưa giữ nháp khi chuyển định dạng trò chơi.
3. **Thiếu đồng bộ giữa giao diện tiếng Việt, Chế độ Tối và trợ năng chi tiết:** Biến màu thiếu `--color-danger` (`PH-03`), lỗi HTML5 tiếng Anh (`PH-08`), chú thích `"vạch đen"` trên nền tối (`PH-20`), thông báo lỗi chung chung (`PH-09`), thiếu `<label>` (`PH-05`), và một số vùng chạm/nhãn phụ chưa khớp chuẩn `44 px` (`PH-14`, `PH-15`).

---

## 6. Điểm đang làm tốt, nên giữ

1. **Responsive không tràn ngang trên toàn bộ 8 tuyến và mọi cấu hình thử nghiệm:** `scrollWidth === clientWidth` (`0` trang tràn ngang trên `360×800 + AA`, `375×812`, `390×844` cả Light và Dark Mode) và `0` lỗi runtime console/network.
2. **Tuyên bố giá trị và minh bạch ngay màn hình đầu (`/`):** Câu mở đầu giải thích rõ ứng dụng giúp đặt ngân sách – chọn số – tự dò và **không bán vé**, kết hợp biểu đồ `Nhận lại bao nhiêu` giúp thể hiện rõ kỳ vọng hoàn trả ngay từ màn hình đầu.
3. **Bảng gấp `.scroll.fold` trên di động (`/ket-qua`, `/phuong-phap`):** Tự động chuyển các bảng nhiều cột thành thẻ dọc `nhãn : giá trị` sạch sẽ, đọc trọn vẹn không cần vuốt ngang.
4. **Chế độ chữ to `AA` (`18px`) và chống tự phóng to iOS (`16px` input):** Hoạt động đồng bộ trên toàn trang; hầu hết chữ chính/phụ và màu bóng số đều có độ tương phản cao (`Power 6/55` `10,06:1`, bóng `ĐB` `6,37:1` Sáng / `8,28:1` Tối, nút `Dò` `7,84:1` Sáng / `9,16:1` Tối, thấp nhất Cluster A là `6,34:1` Sáng / `7,26:1` Tối).
5. **Kỹ thuật mở rộng vùng chạm ảo `44 px` qua `::after` & nền tảng khả năng tiếp cận (A11y) tốt:** `<html lang="vi">`, `1` `<h1>` duy nhất mỗi trang, `skip-link` hoạt động tốt, viền `:focus-visible` `2px solid` rõ nét, `Escape` đóng modal trả focus đúng nút mở, và các nút gọn như `SpeakButton`, `::after` chip ngân sách, `.number-grid__balls .ball-chip` (`gap 8,3 px`, không chồng lấn) đạt kích thước chạm chuẩn.
6. **Các công cụ tiện ích thực tế cao:** Dán tin nhắn SMS tự nhận diện trò chơi và nhiều dãy `;`, `Lịch sử dò gần đây (1/5)`, đọc số tiếng Việt `/api/tts` (`HTTP 200`), cảnh báo đụng hàng kèm trấn an xác suất bình đẳng, và phiếu chia tiền `/nhom?v=...` chỉ xem rõ ràng.

---

## 7. Kế hoạch hành động & Đề xuất tái thiết kế bố cục di động

### A. Nhóm ưu tiên thực hiện *(xếp theo tác động và công sức — mỗi mã `PH-01`..`PH-27` nằm ở đúng 1 dòng)*

| Nhóm ưu tiên | Công việc | Loại | Giải quyết mã | Lợi ích kỳ vọng (định tính) | Công sức | Phụ thuộc |
|---|---|---|---|---|---|---|
| **Làm ngay** | Sửa `var(--color-danger, ...)` → `var(--color-error)` ở `app/globals.css:1766, 1903` | Sửa nhanh | PH-03 | Đạt chuẩn tương phản WCAG AA cho tiền thuế & tiền lỗ ở Chế độ Tối | Nhỏ | Không |
| **Làm ngay** | Gắn `<label htmlFor="check-draw-id-input">` và thêm `aria-invalid` + `aria-describedby` + thông báo lỗi chi tiết theo từng nguyên nhân cho `#check-nums-input` | Sửa nhanh | PH-05, PH-09 | Trình đọc màn hình có tên trường `Mã kỳ`; người gõ sai biết ngay lỗi thiếu/trùng/vượt số | Nhỏ | Không |
| **Làm ngay** | Đổi `#check-nums-input` sang `inputMode="text"` (hoặc thêm chip `+ Dãy mới (;)`) và xếp `.check__form` thành 1 cột ở `<= 30rem` | Sửa nhanh | PH-10, PH-11 | Hỗ trợ gõ `;` / chữ Bingo18 trên bàn phím điện thoại; hết cắt cụt ngày kỳ quay & gãy nút Max 3D | Nhỏ | Không |
| **Làm ngay** | Thêm `noValidate` lên form Modal Auth + hiển thị lỗi inline tiếng Việt | Sửa nhanh | PH-08 | Chấm dứt bong bóng tiếng Anh che `Quên mật khẩu?` | Nhỏ | Không |
| **Làm ngay** | Lưu nháp cấu hình `/thiet-lap` vào `localStorage` | Sửa nhanh | PH-06 | Khách không bị mất thiết lập khi tải lại trang hoặc đăng nhập giữa chừng | Nhỏ | Quyết định SP #2 |
| **Làm ngay** | Tăng `<label>` checkbox ĐB lên `44 px`, tăng `gap: 8px` cho nút `0..6` Vé Bao & chip mức giải thuế, bổ sung `::after` `44 px` cho link/nút nhỏ | Sửa nhanh | PH-14 | Hết lỗi `< 24 px` WCAG 2.5.8 và hết chồng lấn vùng chạm `44 px` | Nhỏ | Không |
| **Làm ngay** | Đưa switch `"Chỉ mua khi jackpot lớn..."` cùng hàng ngang với nhãn; sửa nhãn `"Cách trả tiền (không mất phí)"`; rút gọn nhãn phân đoạn & giảm đệm chip ở `360×800 AA` | Sửa nhanh | PH-16, PH-17, PH-18 | Xóa lệch hàng, hụt kỳ vọng và rớt dòng đẩy nút ở màn hẹp chữ to `AA` | Nhỏ | Quyết định SP #3 |
| **Lên kế hoạch** | **Tái cấu trúc `/thiet-lap` thành 3 khối thẻ theo bước + thanh neo đáy cố định không che chữ**, kèm giải thích ngân sách nhỏ `50k–100k` & `Còn dư` *(xem Thiết kế 1 bên dưới)* | Thiết kế lại | PH-01, PH-02 | Không còn thanh nổi che `Kiểu chơi` / `Thử chơi 1 năm`; người ngân sách nhỏ hiểu đúng kết quả | Vừa | Quyết định SP #3, chốt copy CTA |
| **Lên kế hoạch** | **Tách `/ket-qua` thành 3 tab DOM thật (`Mở thưởng \| Dò vé \| Giải & Thuế`)**, bỏ `order: -1` & nút `✓ Dò vé` thừa, ghim nút `Dò` khi mở `NumberGrid` *(xem Thiết kế 2 bên dưới)* | Thiết kế lại | PH-04, PH-12, PH-13 | Đúng thứ tự `Tab`/SR; bỏ trùng nút; giảm cuộn >60%; không mất nút `Dò` khi mở bảng số | Vừa | Quyết định SP #1 |
| **Lên kế hoạch** | Lưu nháp dò vé theo trò (`draftByGame`) + `sessionStorage` + `?view=check` khi đổi sang `Max 3D` hoặc tải lại trang | Sửa logic | PH-07 | Không mất số vừa nhập khi bấm nhầm trò chơi hay tải lại trang | Vừa | Không |
| **Lên kế hoạch** | Đưa `<nav>` đáy xuống sau `<main>` trong DOM, khóa vòng `Tab` modal Auth không chạm `body`, thêm `:focus-within` cho `input[type="time"]` | Sửa luồng DOM | PH-15 | Thứ tự bàn phím tự nhiên từ header vào `<main>`, không rớt focus ra `body`, thấy rõ focus ở `Giờ mua khác` | Vừa | Không |
| **Làm khi tiện** | Đưa cảnh báo OCR `.check__ocr-msg` vào ngay thẻ `.check__res` & giữ thanh nút `OcrCropDialog` luôn hiển thị | Sửa nhanh | PH-19 | Người quét ảnh không bị mất cảnh báo khi trang tự cuộn và thấy ngay nút `Hủy / Quét` | Nhỏ | Không |
| **Làm khi tiện** | Sửa `"vạch đen"` → `"vạch đứng đậm nét"` (`/phuong-phap`); giải nghĩa ngắn `P5–P95` đầu `Backtest`, thêm mốc min/max `JackpotChart` & chú giải vùng xanh `Thử chơi 1 năm` | Sửa nhanh | PH-20, PH-24 | Chú thích khớp Chế độ Tối và người mới dễ đọc biểu đồ hơn | Nhỏ | Không |
| **Làm khi tiện** | Thêm chú thích mẫu & nút phụ `"Dò vé không cần đăng nhập"` trên `/so-ve` khách; căn giữa khung QR MoMo trên `/ung-ho` | Sửa nhanh | PH-21, PH-27 | Khách ở `/so-ve` biết lối sang dò thử miễn phí; thẻ QR `/ung-ho` cân đối | Nhỏ | Không |
| **Làm khi tiện** | Đưa nút làm mới ra cạnh `Cập nhật ...` & cuộn tới kết quả tìm kỳ cũ; dùng `.fold` cho bảng Vé Bao & chú thích ĐB `< 5` số; bỏ `opacity: 0` delay trên `.latest .stub`; gỡ card `Thông tin ứng dụng` trùng footer trên `/thiet-lap` | Sửa nhanh | PH-22, PH-23, PH-25, PH-26 | Trau chuốt các trường hợp phụ và bỏ khối trùng lặp cuối `/thiet-lap` | Nhỏ | Không |
| **Chưa nên làm** | *(Không có mục nào thuộc nhóm Tác động thấp / Công sức lớn trong phạm vi đánh giá này)* | — | — | — | — | — |

---

### B. Bản thiết kế tái cấu trúc di động chi tiết (Mobile Revamp Blueprints)

#### 1. Tái cấu trúc trang Lập kế hoạch (`/thiet-lap`) — giải quyết `PH-01`, `PH-02` *(triển khai phối hợp cùng các sửa nhanh `PH-06`, `PH-16`, `PH-17`, `PH-18` và `PH-26`)*
- **Công sức & phụ thuộc:** **Vừa** — chỉnh bố cục CSS/JSX của `/thiet-lap` và logic hiển thị ước tính ngân sách nhỏ; phụ thuộc **Quyết định SP #2** (lưu nháp `localStorage`) và **Quyết định SP #3** (quy tắc hiển thị ngân sách `50k–100k`).
- **Vì sao chỉ sửa câu chữ hoặc chỉnh nhỏ CSS chưa đủ:** Ở bản hiện tại, toàn bộ `/thiet-lap` nằm trong một thẻ dài `~2.300 px` dùng `position: sticky` bên trong thẻ. Mọi chỉnh sửa copy nút hay cỡ chữ đều không ngăn được hộp `sticky` đè lên `Kiểu chơi` ở `360–390 px` và đè lên 2 dòng cuối của `Thử chơi 1 năm`. Cần tái cấu trúc thành 3 thẻ theo bước kết hợp thanh neo đáy cố định ngoài thẻ.
- **Hiện tại → Đề xuất:**
  1. **Cấu trúc 3 khối thẻ dọc rõ ràng** *(thay cho 1 thẻ dài nối liền)*:
     - **Bước 1 — Mức chi & giờ nhắc:** Thanh phân đoạn rút gọn nhãn `"Theo ngân sách"` | `"Tự do theo trò"` (`PH-18`), các chip ngân sách `300k / 500k / 1M / 2M`, ô `Khác`, mục mở rộng đổi nhãn thành `"Cách trả tiền (không mất phí)"` (`PH-17`), và chọn `Giờ mua`.
     - **Bước 2 — Kiểu chơi & trò chơi:** Ở chế độ `Theo ngân sách`, giữ 3 thẻ radio `Kiểu chơi`; nếu chọn `Tự do theo trò`, đưa công tắc `"Chỉ mua khi jackpot lớn hoặc chia giải"` vào **cùng hàng ngang** bên trái nhãn giống 6 trò bên dưới (`PH-16`).
     - **Bước 3 — Dự kiến đến hết tháng & chơi thử 1 năm:** Đổi tiêu đề rõ thành `"Dự kiến từ hôm nay đến hết tháng 11"`; nếu ngân sách `>= 10.000 đ` nhưng số vé còn lại bằng `0`, hiển thị hộp giải thích lý do + gợi ý chuyển `Tự do theo trò` và **giữ nguyên số tiền nhận lại trên mỗi `10.000 đ`** ở `Kiểu chơi` (không hiện `0 đ`). Dưới thanh `Thử chơi 1 năm`, thêm 1 dòng chú giải (`PH-24`).
  2. **Thanh neo đáy cố định (`position: fixed`) thay thế hộp `sticky`:** Đặt full-width ngay phía trên thanh tab đáy (`bottom: var(--tabbar)`), cao gọn 1 hàng (`<= 56 px`), nền đục có viền trên nhẹ (`border-top`), bên trái gọn `26 vé · 260.000 đ`, bên phải nút 1 dòng **`Lưu kế hoạch`** (nếu chưa đăng nhập, mở modal kèm tiêu đề `"Đăng nhập để lưu kế hoạch"`), đồng thời tăng `padding-bottom` của `<main>` thêm `~80 px` để 4 dòng của `Thử chơi 1 năm` luôn cuộn thoát hoàn toàn.
- **Đánh đổi & kiểm tra nguy cơ gây hại:**
  - *Đánh đổi trên màn hình hẹp chữ to (`360×800 AA` — P2):* Thanh neo đáy cố định (`~56 px`) cộng với thanh tab đáy (`~61 px`) và header (`~64 px`) sẽ chiếm tổng cộng `~181 px` chiều cao dọc (~`22,6%` khung nhìn `800 px`), thu hẹp cửa sổ đọc cuộn của P2. Vì vậy thanh neo **bắt buộc** chỉ được cao 1 hàng (`<= 56 px`, nút tối đa 3 chữ). Nếu kiểm thử thực tế với P2 cho thấy khung nhìn vẫn chật, **phương án dự phòng** là bỏ thanh ghim hoàn toàn, chỉ đặt khối CTA tĩnh ở cuối `Bước 3 — Dự kiến tháng` (không chiếm chiều cao khung nhìn khi cuộn, đổi lại người dùng chỉnh ở Bước 1 phải cuộn xuống mới thấy tổng vé).
  - *Bảo toàn điểm đang tốt:* Giữ nguyên cơ chế không tràn ngang `0` lỗi và nút thử nghiệm không cần đăng nhập.

#### 2. Tái cấu trúc trang Kết quả & Dò vé (`/ket-qua`) — giải quyết `PH-04`, `PH-12`, `PH-13` *(triển khai phối hợp cùng các sửa nhanh `PH-03`, `PH-05`, `PH-09`, `PH-10`, `PH-11`, `PH-14` và `PH-07`)*
- **Công sức & phụ thuộc:** **Vừa** — thay đổi cấu trúc tab DOM và điều phối cuộn/sticky trên `app/ket-qua/page.tsx` & `check.tsx`; phụ thuộc **Quyết định SP #1**.
- **Vì sao chỉ sửa CSS hoặc đổi nhãn chưa đủ:** Trang hiện gộp 5 công cụ vào 1 luồng cuộn `2.806–6.000 px` và dùng CSS `order: -1` để đảo khối `Dò vé` lên đầu, khiến `Tab` bàn phím nhảy sai xuống phần kỳ quay bên dưới. Không thể khắc phục lỗi thứ tự DOM và sự quá tải thông tin chỉ bằng CSS hay sửa nhãn; cần tách panel DOM thật.
- **Hiện tại → Đề xuất:**
  1. **Đầu trang chuyển thành 3 Tab DOM thực sự (`role="tablist"` + chỉ render/hiển thị `role="tabpanel"` đang chọn, bỏ `order: -1` và bỏ nút pill `✓ Dò vé` cạnh `<h1>`):**
     - **Tab 1 — `Mở thưởng`** *(mặc định)*: Thanh chip 6 trò chơi, ngăn `Tìm kỳ khác`, thẻ `Kỳ mới nhất` + `SpeakButton` + `✓ Dò kỳ này` (chuyển thẳng sang Tab 2 và điền sẵn kỳ + focus ô số), và danh sách kỳ trước.
     - **Tab 2 — `Dò vé`:** Chứa khối `Check` (kèm các sửa nhanh `.check__form` 1 cột `<= 30rem`, `inputMode="text"` hoặc chip `;`, lỗi chi tiết + ARIA, `<label>` cho `Mã kỳ`, và `draftByGame` + `sessionStorage` + `?view=check`). Khi mở `Chọn trên bảng số`, thu gọn 12 nút `Bao` thành `<select>`/`cuộn 1 hàng` và **ghim nút `Dò` ngay trên thanh tab đáy** (`PH-12`). Đặt `Dò với mọi kỳ` thành nút phụ ngay cạnh `Lưu vào Sổ vé`.
     - **Tab 3 — `Giải & Thuế`:** Đưa `Bảng cơ cấu giải`, `Tính thuế TNCN` và `Máy tính Vé Bao` lên thành tab riêng (giảm chiều cao Tab 1 & Tab 2 từ `6.000 px` xuống `~900–1.500 px`).
- **Đánh đổi & kiểm tra nguy cơ gây hại:**
  - *Đánh đổi với người dùng thường xuyên (**P3**):* Tách thành 3 tab khiến P3 nếu muốn vừa liếc lại 6 số mở thưởng vừa đối chiếu với form `Dò vé` hoặc `Giải & Thuế` sẽ phải bấm chuyển tab thay vì cuộn trong cùng 1 trang như trước.
  - *Cách giảm thiểu:* (1) Khi ở Tab 2 (`Dò vé`) và đang chọn dò 1 kỳ cụ thể, hiển thị 1 dòng tóm tắt gọn ngay dưới `<select>` kỳ quay (ví dụ `#01425 · 17/11 · 06 12 18 29 33 41 | ĐB 34`) để không cần chuyển lại Tab 1; (2) giữ nguyên lối tắt `✓ Dò kỳ này` từ Tab 1 nhảy thẳng sang Tab 2 đã điền sẵn kỳ.
  - *Bảo toàn điểm đang tốt:* Giữ nguyên bảng gấp `.fold`, dán SMS đa dòng `;`, `SpeakButton` đọc tiếng Việt và `Lịch sử dò gần đây`.

#### 3. Tinh chỉnh có mục tiêu trên các trang còn lại *(thuộc nhóm `Làm ngay` / `Lên kế hoạch` `PH-15` / `Làm khi tiện`)*
- **Trang chủ `/`:** Giữ cấu trúc hiện tại vì rất gọn; giảm đệm ngang nhẹ cho 3 chip `300.000 đ / 500.000 đ / 1.000.000 đ` ở chế độ `AA` (`360×800`) để nằm trọn 1 hàng (`PH-18`), và truyền mức ngân sách đang chọn thử sang `/thiet-lap` qua query/storage (`PH-06`).
- **Sổ vé `/so-ve` (khách):** Giữ khối `Đăng nhập` + `Ví dụ sổ vé`, thêm 1 dòng chú thích `"Đây là ví dụ minh họa — vé bạn lưu từ Hôm nay hoặc Dò vé sẽ hiện tại đây"` và 1 nút phụ **`Dò vé không cần đăng nhập`** trỏ tới `/ket-qua?view=check` (`PH-21`).
- **Phương pháp `/phuong-phap` & Ủng hộ `/ung-ho`:** Giải thích ngắn `P5–P95` ở đầu `Backtest` (`PH-24`), sửa `"vạch đen"` → `"vạch đứng đậm nét"` (`PH-20`), căn giữa ảnh QR trên `/ung-ho` (`PH-27`).
- **Shell & Modal `<dialog>`:** Đưa `<nav>` thanh tab đáy xuống sau `<main>` trong DOM (`PH-15`); thêm `noValidate` + lỗi inline tiếng Việt (`PH-08`) và giữ vòng `Tab` khép kín bên trong modal Auth (`PH-15`).

---

## 8. Kế hoạch kiểm chứng và đo lường

### Bảng số đo cơ sở (Baseline — tự đo ngày `18/11/2026`)

| Tác vụ | Số đo cơ sở | Giá trị hiện tại | Cách đo |
|---|---|---|---|
| **T1 — Trang chủ `/`** | Số bước ngắn nhất đổi mức `1M` & lấy bộ số khác; số vùng chạm `< 44 px` hiệu dụng | **2 bước / 2 chạm** (0 nhập, 4 chọn); **`0 / 21`** vùng chạm `< 44 px` hiệu dụng | Tự đếm trên luồng thật `375×812`; script DOM `getBoundingClientRect` + `::after` |
| **T2 — Kết quả `/ket-qua`** | Số bước xem game khác / đọc to / tìm kỳ cũ | **1 chạm** game chip / `Đọc to kết quả`; **2 bước** tìm kỳ cũ (`Tìm kỳ khác` → nhập mã) | Tự đếm trên `375×812` & `360×800 AA` |
| **T3 — Dò vé `/ket-qua`** | Đường đi ngắn nhất dò đơn vs `NumberGrid` Bao 7; chiều cao trang khi mở bảng số | Dò đơn: **3 bước** (1 trường, 0–2 chọn); `NumberGrid` Bao 7: **10 bước** (`5` nếu `Chọn ngẫu nhiên`); chiều cao **`3.786 px`**, đẩy nút `Dò` xuống ~`1.000 px` | Tự đếm trên `375×812` & `360×800 AA`; đo `scrollHeight` |
| **T4 — Phục hồi lỗi `/ket-qua`** | Số trường mất khi đổi sang `Max 3D` hoặc `reload` | **`1 / 1` (`100%` số đã nhập)** bị xóa sạch | Thao tác chạy thật trên `375×812` |
| **T5 — Giải & Thuế `/ket-qua`** | Số bước tính thuế & mô phỏng Bao 8; tổng chiều cao trang khi mở | Thuế: **3 bước**; Bao: **4 bước**; chiều cao **`5.899 px`** (`390×844`) / **`6.000 px`** (`375×812`) | Tự đếm & đo `scrollHeight` |
| **T6 — Kế hoạch `/thiet-lap`** | Số bước tối thiểu; dữ liệu mất sau `reload`; vùng chạm `< 44 px` hiệu dụng | **3 bước / 3 chạm** (tối đa 15+ trường); **`100%`** thiết lập mất sau `reload`; **`1 / 46`** vùng chạm `< 44 px` hiệu dụng *(link `v7.3.0` `51,7×24,6 px` không có `::after`; ghi chú: `3` nút radio `18 px` nằm trong `<label>` lớn nên vùng chạm hiệu dụng vẫn `>= 44 px`, đồng bộ cách đếm của `T1` và `PH-14`)* | Tự đếm trên `390×844`; `page.reload()`; script DOM `375×812` |
| **T7 — Tuyến phụ** | Số bước chính; tương tác trong mẫu `/so-ve` khách | `/phuong-phap`: **1** (tổng quan) / **2–8** (chi tiết); `/so-ve` khách: **0** tương tác trong mẫu; `/nhom`: **1** bước phục hồi lỗi | Tự đếm trên `375×812` |
| **Toàn cục — WCAG 2.2 AA** | Lỗi Axe (`27` lượt); tương phản thấp nhất; tràn ngang; nhãn & vùng chạm | **`1 / 27`** lượt lỗi Axe (`3,49:1` ở `.prize-tax-calc__tax-amt` Dark); **`0 / 8`** tuyến tràn ngang; **`1`** ô thiếu nhãn (`#check-draw-id-input`); **`1`** vùng chạm `< 24 px` (`22 px` checkbox ĐB); **`2`** cụm chồng lấn `4–6 px`; **`1`** lỗi `order: -1` Tab; **`1`** vòng Tab modal chạm `body`; **`1`** `time` mất `:focus-visible` | `@axe-core/playwright@4.14.0`, Canvas sRGB contrast, DOM audit trên `360+AA`, `375`, `390+Dark` |

### Các giả thuyết ưu tiên kiểm chứng với người dùng thật
1. **Cách hiểu ngân sách nhỏ & `Còn dư` trên `/thiet-lap` (`PH-02`):**
   - *Tuyển chọn:* 5 người thỉnh thoảng chơi Vietlott bằng điện thoại, thường mua `50.000–200.000 đ/tháng`.
   - *Tác vụ (tình huống, không nêu tên nút):* *"Bạn định dành tối đa 100.000 đ trong tháng này để mua Vietlott; hãy thử xem tháng này bạn nên mua những vé nào và hết khoảng bao nhiêu tiền."*
   - *Quan sát & dấu hiệu đạt/chưa đạt:* Đạt nếu người tham gia giải thích đúng số vé dự kiến còn lại đến cuối tháng và không nghĩ ứng dụng tính sai; chưa đạt nếu họ thắc mắc vì sao ra `0 vé` hoặc không hiểu số `Còn dư`.
2. **Định hướng 3 tab & bảng số trên `/ket-qua` (`PH-04`, `PH-12`, `PH-13`):**
   - *Tuyển chọn:* 5–6 người chơi Vietlott chưa từng dùng Vietlott Fortune (trong đó ít nhất 2 người `>= 50` tuổi bật chữ to điện thoại).
   - *Tác vụ:* *"Bạn vừa mua tờ vé Power 6/55 hôm qua; hãy kiểm tra xem tối qua có trúng giải nào không bằng cách chọn 6 số trên điện thoại."*
   - *Quan sát & dấu hiệu đạt/chưa đạt:* Đạt nếu đa số người thử nghiệm *(đề xuất tham khảo: `>= 80%`, tương đương tối thiểu `5/6` người thử nghiệm để thấy xu hướng rõ ở mẫu nhỏ; ngưỡng mục tiêu chính thức do chủ sản phẩm quyết định)* tìm thấy ngay chỗ dò vé mà không phân vân giữa các nút và bấm được `Dò` không cần hỏi trợ giúp.
3. **Độ tin cậy OCR vé giấy thật qua máy ảnh (`PH-19`):**
   - *Tuyển chọn:* 5 người cầm vé giấy Power 6/55 và Max 3D thật ở điều kiện ánh sáng phòng/quán cà phê.
   - *Tác vụ:* *"Hãy dùng điện thoại kiểm tra xem tờ vé giấy trên tay bạn có trúng thưởng không."*
   - *Quan sát & dấu hiệu đạt:* Tỉ lệ đọc đủ cả dãy số và mã kỳ, và người dùng có nhận ra sai sót nhờ thông báo kiểm tra lại số hay không.

### Chỉ số sản phẩm nên theo dõi trước & sau khi sửa *(cùng định nghĩa đo)*
- **Hành trình `/thiet-lap`:** (1) Tỉ lệ hoàn thành từ lúc đổi ngân sách/trò đến lúc bấm `Lưu kế hoạch` (hoặc mở đăng nhập lưu); (2) Tỉ lệ thoát trang ngay sau khi nhập mức ngân sách `< 200.000 đ`.
- **Hành trình `/ket-qua`:** (1) Tỉ lệ bỏ dở giữa chừng sau khi gõ vào ô số hoặc mở `NumberGrid` mà không bấm `Dò`; (2) Tỉ lệ lỗi nhập liệu theo loại (`thiếu`, `trùng`, `vượt`) và tỉ lệ sửa thành công trong cùng phiên; (3) Lượt sử dụng `Dò với mọi kỳ` và `Giải thưởng & Thuế` trước/sau khi tách 3 tab.
- **Chỉ số kiểm thử người dùng thật:** Tỉ lệ hoàn thành không cần trợ giúp, số lỗi mắc phải, thời gian hoàn thành, điểm tự chấm độ dễ `SEQ` sau mỗi tác vụ *(chủ sản phẩm chốt ngưỡng mục tiêu cụ thể)*.

### Câu hỏi mà đánh giá mô phỏng không trả lời được
- Người dùng thật đọc tin nhắn/vé thật có ưu tiên chụp ảnh OCR, dán SMS, hay bấm từng bóng trên `NumberGrid`?
- Sau khi thấy thông báo `"Không bán vé"` và `"xổ số là may rủi"`, mức độ tin tưởng và động lực quay lại tạo tài khoản để nhận nhắc lịch mua thực tế đạt bao nhiêu?
- Trên màn hình iOS Safari và TalkBack/VoiceOver thật, bàn phím ảo trên `#check-nums-input`, các hộp thoại đáy (`TicketSheet`, `OcrCropDialog`, `LiveCameraGuide`) và `/api/tts` hoạt động ra sao trong điều kiện mạng di động yếu?

---

## 9. Phụ lục

### A. Lỗi chức năng / kỹ thuật đã gặp *(tóm tắt ngắn gọn kèm tái hiện)*
1. **Biến CSS `--color-danger` không tồn tại** (`app/globals.css:1766, 1903`): Rơi về `#d32f2f` / `#dc2626` khiến Chế độ Tối chỉ đạt `3,49:1` ở `.prize-tax-calc__tax-amt` *(tái hiện: `/ket-qua` → Dark Mode → `Tính thuế TNCN`; đối chiếu `:root` tại `app/globals.css:41` dùng `--color-error` với `oklch(74% 0.15 27)` ~ `#fb8276`)*.
2. **Thiếu `<label>` liên kết cho `#check-draw-id-input`** (`app/ket-qua/check.tsx:2418-2436`): `"hasLabel": false` trong `metrics.json` *(tái hiện: mở `Dò nâng cao` → kiểm tra DOM ô `Mã kỳ`)*.
3. **Chuyển sang `Max 3D` xóa trắng ô số đã nhập** (`app/ket-qua/check.tsx:665-670`): `adaptPickTextForGame` trả chuỗi rỗng *(tái hiện: nhập 6 số Power 6/55 → chọn `Max 3D, 3D+`)*.
4. **OCR ảnh tổng hợp bỏ sót dãy B và `KY #01200`** (`t3_ocr_after_scan.png`): Ảnh 2 dãy chỉ nhận diện 1 dãy và giữ kỳ mặc định `#01423`.
5. **Viền focus `input[type="time"]` trên Chromium bị ẩn** (`/thiet-lap` bước Tab #23): `outline: 2px solid rgba(0, 0, 0, 0)`.

### B. Giả thuyết cần kiểm tra *(chưa đủ bằng chứng hành vi thực tế hoặc bị giới hạn bởi Nguyên tắc 9)*
- Người dùng ở trạng thái đã đăng nhập có thấy trường chọn `ngày bắt đầu` trong mục `"Cách trả tiền ... và ngày bắt đầu"` trên `/thiet-lap` hay không?
- Chất lượng âm thanh phát ra của `SpeakButton` (`/api/tts` trả `HTTP 200` và bật `aria-pressed="true"` trong headless Chromium) có rõ ràng trên loa điện thoại thật không?
- Người dùng mới có hiểu đúng cách tính `Còn dư, không phải tiêu` khi bỏ bớt một số trò chơi ở `/thiet-lap` không?
- Trên bàn phím ảo iOS Safari và Android thật, `inputMode="numeric"` ở `#check-nums-input` có khóa mất phím dấu `;` và chữ cái hay không?
- Toàn bộ hành trình sau đăng nhập (T9: `/`, `/so-ve` thật, `TicketSheet`, lưu `/thiet-lap`, `Xóa tài khoản`) và bấm `Mở MoMo` trên `/ung-ho` có phát sinh vướng mắc nào khác không?

### C. Chi tiết môi trường, cách đo & kết quả kiểm tra khả năng tiếp cận (WCAG 2.2 AA)
- **Môi trường:** `http://localhost:3000` (`next start`, `v7.3.0 · 35689a9`, commit `2e0e12a`), Playwright `1.65.0` Chromium (`deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true`), 3 cấu hình `375×812`, `360×800 + AA` (`data-text="lg"`, root `18px`), `390×844 + Dark` (`data-theme="dark"`).
- **Quét tự động `@axe-core/playwright@4.14.0` (`axe-core@4.14.0`):** Tags `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']`, tổng **27 lượt** tại `375×812` (`9 URL × 2 theme = 18` + `3 trạng thái mở rộng × 2 theme = 6` + `3 lượt AA = 3`):
  - **26/27 lượt: `0 violations`.**
  - **1/27 lượt (`/ket-qua [do-ve-expanded, dark]`): `1 violation (serious)`** — `color-contrast` trên `.prize-tax-calc__tax-amt` (`3.49:1`, `#d32f2f` trên `#171a22`, `14px` bold, chuẩn `>= 4.5:1`).
  - *Mục `incomplete` từ Axe:* Quả bóng gradient `.ball[aria-hidden="true"]` (`1` ở `/`, `12` ở `/so-ve` & `/nhom?v=`, `71` ở `/ket-qua`, `1` ở `/thiet-lap`) và nút `AA` (`label-content-name-mismatch` do thẻ `<small>` bên trong `A<small>A</small>`, tên tiếp cận `"AA, chữ to"` vẫn khớp ngữ nghĩa).
- **Đo tương phản thủ công (Canvas sRGB alpha-compositing):**
  - *Cluster A (Sáng / Tối):* thấp nhất đạt `6,34:1` (pill footer) ở Sáng và `7,26:1` ở Tối — **0 lỗi**.
  - *Cluster B (`/ket-qua`):* Sáng đạt toàn bộ (`h1` `16,11:1`, `.jump-check` `6,35:1`, bóng Power `10,06:1`, bóng ĐB `6,37:1`, `Dò` `7,84:1`, `.prize-tax-calc__tax-amt` `4,98:1`, `.prize-tax-calc__net-val` `7,18:1`). Tối đạt hầu hết (`h1` `16,88:1`, bóng Power `9,78:1`, bóng ĐB `8,28:1`, `Dò` `9,16:1`), **trừ `.prize-tax-calc__tax-amt` (`3,49:1`) và `.system-prize-calc__kpi-val.negative` (`rgb(220, 38, 38)` fallback)**.

### D. Danh mục bằng chứng ảnh chụp & dữ liệu (Tổng: `153` ảnh PNG + JSON đo đạc)
- **Thư mục gốc:** `/Users/anhtrinh/.gemini/antigravity/brain/51f0df97-099c-4e37-9aa9-59a477ede4e8/scratch/evidence/`
  - `survey/` (**47 PNG**): Toàn bộ 8 tuyến trên `375×812`, `360×800`, `390×844` + trạng thái `dark`, `large_text`, `auth_modal`, `max3d`, `bingo18`, `check_fold`, `num_picker`, `free_mode`, `404` *(kèm `survey_metrics.json`, `states_metrics.json` tại thư mục trạng thái survey)*.
  - `cluster_a/` (**47 PNG**): `t1_home_*` (13), `t6_plan_*` (19), `t8_*` cho Auth / `/ung-ho` / `/chinh-sach-rieng-tu` / `404` (15).
  - `cluster_b/` (**32 PNG** + `metrics.json`): `t2_*` (11), `t3_*` (11 gồm OCR & camera), `t4_*` (4), `t5_*` (6).
  - `cluster_c/` (**27 PNG**): `phuong_phap_*` (8), `so_ve_*` (3), `nhom_*` (6), `dark_375_*` (6), `focus_*` (4).
