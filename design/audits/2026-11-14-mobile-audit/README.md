# Báo Cáo Audit Toàn Diện Giao Diện & Tính Năng (Mobile-First) — Vietlott Fortune

> **Lưu ý kho lưu trữ**: Các ảnh chụp PNG nặng dưới `evidence/` đã được dọn khỏi nhánh chính để giữ repo gọn nhẹ; bản nhị phân gốc vẫn được lưu đầy đủ trong lịch sử git.

- **Mục tiêu kiểm toán**: Đánh giá thực tế toàn bộ giao diện, luồng người dùng, khả năng truy cập (WCAG AA), hiệu năng và độ hoàn thiện trên điện thoại của Vietlott Fortune dưới 3 góc nhìn: **Product Designer**, **QA Engineer**, và **Senior Frontend Engineer**.
- **Danh mục trang & luồng đối chiếu trước kiểm toán**: [`00-catalog.md`](./00-catalog.md)
- **Tệp số đo định lượng tổng hợp**: [`evidence/metrics-summary.json`](./evidence/metrics-summary.json)
- **Báo cáo triển khai, review độc lập & nghiệm thu cuối cùng (Phase 4 & Phase 5)**: [`05-final-verification-report.md`](./05-final-verification-report.md)

---

## 1. Môi Trường, Phạm Vi & Độ Bao Phủ Kiểm Tra

### 1.1. Thông tin môi trường kiểm tra thực tế
| Hạng mục | Chi tiết xác minh |
| :--- | :--- |
| **URL kiểm tra** | `https://vietlott.cyberskill.world` |
| **Phiên bản triển khai (`/version`)** | Commit `ffbba847f0f6dd65507abcecd68379499271d0ca` (khớp 100% với `HEAD` tại kho mã local) |
| **Thời điểm kiểm tra** | `2026-11-14 22:52` → `2026-11-15 00:13` (GMT+7 / `Asia/Ho_Chi_Minh`) |
| **Công cụ thực thi** | Trình duyệt tự động hóa trực tiếp (`webview_browser` qua subagent kiểm toán thực tế, 183 bước tương tác + 68 ảnh chụp màn hình) kết hợp bộ kiểm thử Playwright Chromium (`phone` Pixel 7 & `desktop` `1280×900`) |
| **Trạng thái tài khoản** | **Guest** (ẩn danh) & **Signed-in** (`zintaen@gmail.com` — hiển thị `Stephen`, liên kết Google, 48 vé tháng 11/2026, đã chi `494.400 đ` / ngân sách `1.000.000 đ`, nhận lại `62.000 đ`, 3 vé trúng). Kết thúc phiên đã **đăng xuất sạch** |
| **An toàn dữ liệu** | **100% Read-Only (0 thao tác ghi DB)** trên môi trường thật; các luồng ghi (`Ghi vé`, `Hoàn tác`, `Lưu kế hoạch`, `Offline Outbox`) được xác minh trên môi trường cô lập local |
| **Ma trận Viewport** | `360×800` (điện thoại hẹp + chế độ chữ to `AA` 112.5%), `390×664` (chuẩn first-fold theo `design/notes.md`), `390×844` (chuẩn iPhone phổ thông), `430×932` (điện thoại cỡ lớn), `800×900` (tablet sát ngưỡng `48rem` / `768px`), `1280×900` (desktop đối chiếu hồi quy) |
| **Ma trận Giao diện** | Giao diện Tối (`data-theme="dark"` mặc định) & Sáng (`data-theme="light"`), Cỡ chữ Thường (`100%`) & Chữ to `AA` (`112.5%`) |

> **Giới hạn kiểm chứng bắt buộc nêu rõ**: Toàn bộ thao tác browser trong đợt này chạy trên trình duyệt tự động hóa với **viewport emulation** (`webview_browser` & Playwright Chromium trên macOS), **KHÔNG phải bằng chứng đã kiểm tra trên thiết bị vật lý thật** (iPhone iOS Safari / Android Chrome vật lý). Các hạng mục phụ thuộc phần cứng thiết bị thật (camera sau đọc vé nhiệt, bàn phím ảo iOS + vùng khuyết Dynamic Island / Home Indicator, Web Push thực tế, deep link sang ứng dụng Vietlott SMS / MoMo) được tách riêng ở **Mục 3.2 & Mục 4**.

### 1.2. Độ bao phủ theo trang & luồng người dùng
Đối chiếu với [`00-catalog.md`](./00-catalog.md), **10/10 route và thành phần toàn cục** đã được kiểm tra:

| Nhóm | Trang / Luồng | Guest (Live) | Signed-in (Live Read-only) | Local Isolated / E2E (Write & Offline) | Đánh giá tổng quan |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Toàn cục** | `Shell` Topbar, Bottom `nav.tabs` (4 tab), `AA`, Sáng/Tối, Skip-link | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra | Có lỗi chấm đỏ giả `Hôm nay` (`F-01`), lặp truy vấn mạng (`F-08`) |
| **Toàn cục** | Modal `Đăng nhập` / `Tạo tài khoản` / `Quên mật khẩu` | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra | Có lỗi chạm `34×34px` nút mắt mật khẩu (`F-05`), vị trí thanh sticky / ARIA tabs (`F-06`) |
| **Tab 1** | `/` (`Hôm nay`): Hero khách, thử ngân sách, lịch 14 ngày, danh sách vé theo ngày, mở `TicketSheet` | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra (`mua/hoàn tác/offline`) | Tốt trên `390×664`; có lỗi lặp chữ `"Đã mua 4 vé"` trên từng dòng vé lẻ (`F-04`) |
| **Sheet** | `TicketSheet` (`Ghi vé`): chọn bộ số, dán số, yêu thích, chia sẻ SMS (`9969`) / sao chép, đóng trả focus | Đã kiểm tra | Đã kiểm tra (không submit) | Đã kiểm tra (`submit` + `OcrCropDialog`) | Luồng mượt; có lỗi `aria-labelledby` treo khi đóng (`F-06c`) & chip yêu thích sát nhau (`F-05b`) |
| **Tab 2** | `/so-ve`: `Ví dụ sổ vé` (Guest), thẻ chờ lĩnh thưởng, lọc trạng thái/trò chơi, báo cáo tháng & năm | Đã kiểm tra | Đã kiểm tra (48 vé thật) | Đã kiểm tra (`offline` + `outbox`) | **Phát hiện lỗi nghiêm trọng khi tải lại `/so-ve` lúc mất mạng (`F-02`)**; nút `+ Ghi vé` lệch chuẩn ghost (`F-07b`) |
| **Tab 3** | `/ket-qua`: lọc 6 trò chơi, tìm kỳ quay, bảng giải, đọc to kết quả, biểu mẫu `Dò vé` (nhiều dãy, Bao, nhiều kỳ) | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra (kể cả OCR local) | Logic dò vé chính xác; trùng tên truy cập `"Trò chơi"` (`F-07a`); upload ảnh live bị chặn quyền sandbox (`R-01`) |
| **Tab 4** | `/thiet-lap` (`Kế hoạch`): ngân sách, bật/tắt trò chơi, tạm nghỉ, thanh `.apply` nổi, `Thử chơi 1 năm`, yêu thích, tài khoản | Đã kiểm tra | Đã kiểm tra (discard sạch) | Đã kiểm tra (lưu DB cô lập) | **Nhãn `"hòa vốn"` bị cắt thành `"hòa vối"` ở `360px` (`F-03`)** |
| **Phụ trợ** | `/phuong-phap`: bảng hoàn trả, biểu đồ SVG, kiểm chứng 22 tháng ở `360px` + `AA` | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra | Không tràn ngang (`0` phần tử tràn ở `360px` + `AA`), chữ rõ ràng |
| **Phụ trợ** | `/nhom`: chia tiền vé nhóm không lưu máy chủ (`?g=`), làm tròn `1.000 đ` | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra | Tính toán đúng, không ghi máy chủ |
| **Phụ trợ** | `/ung-ho`, `/chinh-sach-rieng-tu`, trang `404` (`/khong-ton-tai`), `/version` | Đã kiểm tra | Đã kiểm tra | Đã kiểm tra | Ổn định; trên tablet `800×900` phát hiện thiếu media query `(pointer: coarse)` (`F-05a`) |

---

## 2. Phân Tách Số Đo Thực Tế vs. Nhận Định Chuyên Môn

### 2.1. Số đo định lượng thực tế (Measured Facts)
1. **Tài nguyên & DOM trên bản triển khai (`390×844`, Guest, xem [`metrics-summary.json`](./evidence/metrics-summary.json))**:
   - Tổng dung lượng CSS biên dịch: **1 tệp duy nhất `94.431 bytes` (~92,2 KB giải nén)**, `0` thẻ `<style>` nội tuyến.
   - Số nút DOM (`document.querySelectorAll('*').length`) rất gọn nhẹ: `/` (**87** nodes), `/so-ve` (**91** nodes), `/thiet-lap` (**91** nodes), `/phuong-phap` (**95** nodes), `/ket-qua` (**226** nodes).
   - Số chunk JS tải theo route: **10–13 chunks**.
   - **Số request Supabase REST phát sinh mỗi lần mở trang (Guest)**: `/` (**18** requests), `/so-ve` (**16** requests), `/thiet-lap` (**19** requests), `/ket-qua` (**21** requests), `/phuong-phap` (**25** requests) — do `loadCtx()` bị gọi trùng lặp 2–3 lần đồng thời (`F-08`).
2. **Độ tương phản màu sắc WCAG 2.x (quy đổi chuẩn OKLCH/`color-mix` → sRGB Relative Luminance)**:
   - **Giao diện Tối (`dark`)**: chữ chính trên nền (`16.88:1`), chữ phụ `.meta` trên thẻ (`7.27:1`), nút chính `.btn` (`9.16:1`), nút `.btn.ghost` (`12.93:1`), tab đang chọn (`8.58:1`), tab thường (`7.27:1`), nhãn 5 nhóm trò chơi (`7.63:1` → `8.87:1`). **100% vượt chuẩn WCAG AA (`4.5:1`) và AAA (`7.0:1`)**.
   - **Giao diện Sáng (`light`)**: chữ chính trên nền (`16.11:1`), chữ phụ `.meta` trên thẻ (`7.47:1`), nút chính `.btn` (`7.84:1`), nút `.btn.ghost` (`15.11:1`), tab đang chọn (`7.84:1`), tab thường (`7.47:1`), nhãn 5 nhóm trò chơi (`6.53:1` → `7.59:1`). **100% vượt chuẩn WCAG AA (`4.5:1`)**.
3. **Tràn ngang (Horizontal Overflow)**:
   - Đo `document.documentElement.scrollWidth === window.innerWidth` trên toàn bộ route chính/phụ tại `360×800` (cả Thường & `AA`), `390×664`, `390×844`, `430×932`, `800×900`, `1280×900`: **0 trang bị tràn ngang toàn cục**, nhưng có **1 trường hợp cắt chữ cục bộ bên trong container `overflow: clip`** tại `/thiet-lap` (`F-03`: cạnh phải `.sim` là `313.00px`, cạnh phải chữ `"hòa vốn"` vươn tới `315.29px` ở chữ thường và `318.06px` ở chữ `AA`, bị xén mất `2.29px`–`5.06px`).
4. **Khoảng cách an toàn với thanh điều hướng đáy (`nav.tabs`)**:
   - Tại `360×800`, đỉnh `nav.tabs` ở `y = 739.0px`; đáy liên kết chân trang (`Phương pháp · Ủng hộ · Quyền riêng tư`) khi cuộn hết trang `/so-ve` dừng ở `y = 711.53px` (khoảng hở an toàn **`27.47px`**, không bị che).
5. **Kết quả bộ kiểm thử tự động hiện có trên commit `ffbba847f`**:
   - `npm run check` (Biome + Ruff): **PASS** (`0` lỗi).
   - `npx tsc --noEmit -p .`: **PASS** (`0` lỗi).
   - `npm test` (Unit tests `lib/*.test.ts`): **PASS 203/203** (`7.35s`).
   - `npm run e2e` (Playwright 490 kịch bản trên `phone` & `desktop`): **488 PASS, 1 SKIPPED, 1 FAIL** (`[phone] TC-F12-02` tại `e2e/roadmap_features.spec.ts:1928` — làm lộ lỗi thực tế `F-02`).

### 2.2. Nhận định chuyên môn (Qualitative Assessments — tách khỏi số đo)
- **Điểm mạnh nổi bật**: Hệ thống phân cấp thị giác, bảng màu OKLCH Sáng/Tối, ngôn ngữ tiếng Việt đời thường (không dùng thuật ngữ xác suất khó hiểu ở bề mặt chính), tốc độ phản hồi DOM nhẹ (<100 nodes ở 4/5 trang chính) và cơ chế mở rộng vùng chạm `44×44px` bằng pseudo-element trên điện thoại (`<= 48rem`) được thiết kế rất chỉn chu.
- **Các giả thuyết / nhiễu ban đầu đã được kiểm chứng và loại bỏ (KHÔNG báo lỗi giả)**:
  1. *Độ tương phản thẻ `Ví dụ sổ vé` ở chế độ Tối*: Ảnh chụp lúc vừa chuyển trang bắt trúng frame thứ 100ms của hiệu ứng `@keyframes page-in` (`opacity` đang tăng); chụp lại sau 200ms ([`02-guest-sove-dark-verified.png`](./evidence/02-guest-sove-dark-verified.png)) xác nhận chữ sáng rõ (`16.88:1`).
  2. *Số lượng vé trúng thưởng trên `/so-ve`*: Xác minh trực tiếp dữ liệu tài khoản `Stephen` có đúng **3 vé trúng** (2 Bingo18 + 1 Lotto 5/35 `#01004`), khớp nhất quán giữa chip lọc `Trúng thưởng` và tổng kết năm.
  3. *Heading rỗng `""` khi quét `innerText`*: Do thẻ `<h3>` nằm trong `<details>` đang đóng (`display: none`), cây truy cập (Accessibility Tree) hoàn toàn hợp lệ.

---

## 3. Danh Sách Phát Hiện Có Bằng Chứng

### 3.1. Lỗi Đã Xác Nhận (`Lỗi đã xác nhận` — 8 phát hiện, sắp theo mức ưu tiên)

---

#### `F-01` — Chấm đỏ thông báo trên tab `Hôm nay` bật sai (false positive) dù hôm nay không còn vé nào cần mua
- **Trang / Luồng**: Thanh điều hướng toàn cục `Shell` (`nav.tabs` đáy màn hình trên mobile / đầu trang trên desktop) & trang `/` (`Hôm nay`).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **CAO (High — P1)** · Gây hiểu nhầm trực tiếp ở thành phần điều hướng xuất hiện trên mọi màn hình; người dùng liên tục bấm quay lại tab `Hôm nay` vì tưởng còn vé sắp đóng sổ nhưng màn hình lại báo *"Không còn vé nào cần mua lúc này"*.
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Đăng nhập tài khoản đã có kế hoạch chơi và đã mua hết các kỳ mở trong ngày (ví dụ `zintaen@gmail.com` tối 14/11/2026 sau 18:00), hoặc tài khoản đang bật chế độ **Tạm nghỉ** (`pauseUntil`).
  2. Mở `/` (`Hôm nay`) hoặc bất kỳ tab nào (`/so-ve`, `/thiet-lap`) trên viewport `360×800` / `390×844`.
  3. Quan sát biểu tượng tab `Hôm nay` ở thanh điều hướng đáy so với nội dung trang `Hôm nay`.
- **Kết quả mong đợi**: Chấm đỏ cảnh báo trên tab `Hôm nay` chỉ sáng khi **trong ngày hôm nay** thực sự có ít nhất 1 kỳ vé thuộc kế hoạch đang ở trạng thái mở cần mua (`slotState === 'open'`, chưa mua, chưa đóng sổ, không nằm trong kỳ tạm nghỉ `pauseUntil` và không bị bỏ qua do ngưỡng Jackpot).
- **Kết quả thực tế**: Trang `Hôm nay` hiển thị rõ *"Không còn vé nào cần mua lúc này"*, nhưng biểu tượng tab `Hôm nay` dưới đáy vẫn hiện chấm đỏ nổi bật trên mọi trang.
- **Tác động người dùng (đặc biệt trên mobile)**: Trên điện thoại, thanh tab đáy luôn cố định trong tầm mắt; chấm đỏ giả tạo cảm giác lo lắng bỏ sót vé và làm mất độ tin cậy của hệ thống nhắc mua vé.
- **Bằng chứng**:
  - Ảnh chụp thực tế: [`evidence/06-signedin-today-false-red-badge-and-4ve.png`](./evidence/06-signedin-today-false-red-badge-and-4ve.png), [`evidence/07-ticketsheet-sms-360.png`](./evidence/07-ticketsheet-sms-360.png), [`evidence/09-thietlap-sim-hoavon-clipped-360-aa.png`](./evidence/09-thietlap-sim-hoavon-clipped-360-aa.png).
  - Log bước kiểm tra: `.agents/audits/2026-11-14-mobile-audit/raw-steps/step_87.json`.
- **Nguyên nhân đã xác minh**:
  - Tại `app/shell.tsx:61-64`, `todayBadge` tính bằng `todayRows(ctx, now).some((r) => !r.ticket && now < r.slot.closeAt)`. Tuy nhiên hàm `todayRows()` (`lib/app.ts:944-1016`) trả về các kỳ kế hoạch trong cửa sổ **45 ngày tới** (`now + 45 * 86400_000`), không phải riêng ngày hôm nay! Do đó chỉ cần ngày mai hoặc tuần sau có kỳ chưa mua là `todayBadge` luôn `true`.
  - Ngoài ra, cả `app/shell.tsx:61-64` lẫn `app/page.tsx:873` (`slotState(r, now, null)`) đều chưa truyền `ctx.settings.pauseUntil`, khiến khi người dùng đang tạm nghỉ (`pauseUntil`), trạng thái kỳ mở vẫn không tôn trọng kỳ nghỉ một cách đồng nhất.
- **Hướng xử lý**:
  - Tạo hàm thuần dùng chung `hasOpenTodayTicket(ctx: Ctx, now: number): boolean` trong `lib/app.ts` kiểm tra `r.slot.date === vnDate(now) && slotState(r, now, ctx.settings.pauseUntil) === 'open'`.
  - Dùng `hasOpenTodayTicket(ctx, now)` cho `todayBadge` tại `app/shell.tsx:61-64` và truyền `effectiveCtx.settings.pauseUntil` thay cho `null` tại `app/page.tsx:873`.
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  1. Unit test kiểm chứng `hasOpenTodayTicket` trả `false` khi: (a) chỉ còn kỳ mở ở ngày mai/tương lai, (b) tất cả kỳ hôm nay đã mua hoặc đã qua `closeAt`, (c) kỳ hôm nay bị `skipped` (chưa đạt ngưỡng Jackpot), (d) tài khoản đang trong thời gian `pauseUntil`; trả `true` khi và chỉ khi có kỳ hôm nay thực sự `open`.
  2. E2E mobile xác nhận khi trang `Hôm nay` hiện *"Không còn vé nào cần mua lúc này"*, tab `Hôm nay` không có chấm đỏ `.tab-dot`.

---

#### `F-02` — Tải lại hoặc mở trực tiếp `/so-ve` khi mất mạng bị Service Worker ghi đè bằng màn hình `"Không có mạng"`, làm mất quyền xem 50 vé đã lưu offline
- **Trang / Luồng**: `/so-ve` (`Sổ vé` ở chế độ mất mạng / chập chờn 4G) & Service Worker `public/sw.js`.
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **CAO (High — P1)** · Phá vỡ trực tiếp tính năng PWA xem lại sổ vé khi mất mạng (ví dụ đứng ở đại lý sóng yếu hoặc trên tàu xe muốn mở `/so-ve` đối chiếu số vé đã mua) và gây fail kịch bản E2E `[phone] TC-F12-02`.
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Đăng nhập, mở `/so-ve` khi có mạng (ứng dụng lưu 50 vé gần nhất vào `localStorage['vf_sove_cache_v1']` tại `app/so-ve/page.tsx:46` và Service Worker `/sw.js` kích hoạt + `clients.claim()`).
  2. Ngắt kết nối mạng (`offline`) rồi bấm tải lại trang `/so-ve` (hoặc mở lại tab `/so-ve` từ màn hình chính).
- **Kết quả mong đợi**: `/so-ve` hiển thị băng rôn `.offline-banner` (*"Đang ngoại tuyến — hiển thị 50 vé lưu gần nhất trên máy"*) cùng danh sách vé đã lưu trong bộ nhớ máy.
- **Kết quả thực tế**: Sau khi `sw.js` giành quyền điều khiển (`clients.claim()`), mọi yêu cầu điều hướng (`e.request.mode === 'navigate'`) lúc offline tới `/so-ve` bị `sw.js` chặn và trả về trang HTML tĩnh `offlinePage(s)` vốn **chỉ đọc `/__vf-today`**. Nếu người dùng chưa mở `/` trước đó thì hiện thẳng *"Không có mạng — Hãy kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại."*; ngay cả khi đã mở `/` thì vẫn không hiển thị được sổ vé `/so-ve` đã lưu.
- **Tác động người dùng (đặc biệt trên mobile)**: Người dùng điện thoại di chuyển ngoài đường / vào điểm bán vé mất sóng không thể mở lại `Sổ vé` để đọc dãy số hoặc kiểm tra vé chờ lĩnh thưởng dù dữ liệu đã nằm sẵn trong máy.
- **Bằng chứng**:
  - Kết quả chạy `npm run e2e`: FAIL tại `[phone] e2e/roadmap_features.spec.ts:1928` (`TC-F12-02: Reloading /so-ve while offline renders cached tickets seamlessly`) — `TimeoutError: locator('.offline-banner') not found`, DOM thực tế hiển thị `<h1>Không có mạng</h1>`.
  - Mã nguồn xác minh: `public/sw.js:76-80` & `app/so-ve/page.tsx:39-50`.
- **Nguyên nhân đã xác minh**:
  - `app/so-ve/page.tsx` lưu vé vào `localStorage` (`vf_sove_cache_v1`) và `lib/app.ts:407-419` (`loadOfflineCache`) đã hỗ trợ dựng lại `Ctx` khi client React mount. Tuy nhiên `public/sw.js` không lưu cache App Shell HTML/JS của `/so-ve` (hoặc snapshot `/__vf-sove` trong Cache Storage), nên khi reload lúc offline, trình duyệt không tải được bundle React của `/so-ve` mà rơi vào nhánh `catch` của `public/sw.js:77-80`.
  - Test `TC-F12-02` trước đây chỉ pass ngẫu nhiên khi `page.reload()` diễn ra trước lúc `sw.js` hoàn tất `activate` + `clients.claim()`.
- **Hướng xử lý**:
  - Lưu cache App Shell & tài nguyên tĩnh (`/_next/static/...`) khi online trong `public/sw.js` (chiến lược Network-first cho `navigate`, fallback về App Shell HTML đã cache của route đó để React mount và đọc `vf_sove_cache_v1` + `.offline-banner`), đồng thời đồng bộ snapshot `/__vf-sove` vào Cache Storage để ngay cả khi chưa có HTML shell của `/so-ve` vẫn render được danh sách vé offline kèm `.offline-banner` nhất quán.
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  1. Cập nhật `TC-F12-02` chờ tường minh `await navigator.serviceWorker.ready` (đảm bảo SW đã kiểm soát trang) trước khi bật `context.setOffline(true)` và `page.reload()`.
  2. Chạy lặp lại `TC-F12-02` tối thiểu 5 lần liên tiếp trên project `phone` & `desktop`: 100% PASS, hiển thị `.offline-banner` và đầy đủ số trên vé đã cache.

---

#### `F-03` — Nhãn `"hòa vốn"` trong biểu đồ mô phỏng `Thử chơi 1 năm` (`/thiet-lap`) bị cắt mất chữ ở mép phải trên màn hình hẹp `360px`
- **Trang / Luồng**: `/thiet-lap` (`Kế hoạch`) → mở mục `<details class="more sim">` **"Thử chơi 1 năm"**.
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **TRUNG BÌNH (Medium — P2)** · Lỗi hiển thị trực quan rõ rệt trên điện thoại Android phổ thông (`360px`), đặc biệt nặng khi người lớn tuổi bật chữ to `AA` (`"hòa vốn"` bị xén thành `"hòa vối"`).
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Mở `/thiet-lap` ở viewport `360×800` (chế độ chữ thường hoặc bật `AA` chữ to).
  2. Cuộn xuống và bấm mở **"Thử chơi 1 năm"**.
  3. Quan sát nhãn dưới vạch trắng bên phải thanh `.sim__bar`.
- **Kết quả mong đợi**: Nhãn `"hòa vốn"` hiển thị trọn vẹn đầy đủ dấu và ký tự `"n"` cuối từ ở mọi kích thước màn hình `>= 360px` và cả khi bật `AA`.
- **Kết quả thực tế**: Ký tự `"n"` ở cuối từ `"hòa vốn"` bị cắt dọc ở mép phải container, nhìn thành `"hòa vối"`.
- **Tác động người dùng (đặc biệt trên mobile)**: Gây cảm giác lỗi giao diện và khó đọc đúng mốc tài chính quan trọng nhất trên thanh mô phỏng 1 năm.
- **Bằng chứng**:
  - Ảnh chụp thực tế: [`evidence/09-thietlap-sim-hoavon-clipped-360-aa.png`](./evidence/09-thietlap-sim-hoavon-clipped-360-aa.png).
  - Số đo hình học chính xác (`step_169.json` & [`metrics-summary.json`](./evidence/metrics-summary.json)):
    - Khung `<details class="more sim">::details-content` có `overflow: clip` (`app/globals.css:347`), mép phải nằm tại **`x = 313.00px`** (`x = 32px`, `width = 281px`).
    - Ở chữ thường: `hoaVonRect` có `x = 271.05px, width = 44.23px` → mép phải **`315.29px`** (bị cắt **`2.29px`**).
    - Ở chữ to `AA`: `hoaVonRect` có `x = 268.29px, width = 49.77px` → mép phải **`318.06px`** (bị cắt **`5.06px`**, mất nửa chữ `"n"`).
- **Nguyên nhân đã xác minh**:
  - `YearSim` (`app/thiet-lap/page.tsx:1652,1688`) tính `top = Math.max(r.spent, q(0.9)) * 1.08`, khiến vạch `r.spent` hầu như luôn nằm ở `1 / 1.08 = 92.59%` chiều ngang thanh (`260.2px / 281px`, chỉ còn `20.8px` tới mép phải).
  - Trong khi đó `app/globals.css:900` đặt `.sim__even small { right: 0; transform: translateX(50%); }`, đẩy một nửa chiều rộng nhãn (`~22px–25px`) tràn qua mốc `313.00px` của `details.more::details-content { overflow: clip }`.
- **Hướng xử lý**:
  - Khi vị trí vạch hòa vốn nằm gần sát mép phải (ví dụ `> 82%`) hoặc mặc định cho `.sim__even` ở vùng biên phải, neo nhãn sang phải vạch (`right: 0; transform: none`) hoặc kẹp biên (clamp) để nhãn luôn nằm gọn trong bề rộng `.sim__bar` mà không cần nới `overflow` gây lệch bố cục.
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Trên viewport `320×568` và `360×800` (cả Thường & `AA`), `hoaVonRect.left >= simBarRect.left` và `hoaVonRect.right <= simBarRect.right` (`0px` bị cắt).

---

#### `F-04` — Danh sách vé theo ngày trên trang `Hôm nay` lặp lại chữ `"Đã mua N vé"` trên từng dòng vé riêng lẻ
- **Trang / Luồng**: `/` (`Hôm nay`, trạng thái đã đăng nhập, danh sách vé trong ngày có mua nhiều hơn 1 vé cho cùng 1 kỳ quay).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **TRUNG BÌNH (Medium — P2)** · Gây hiểu lầm trực tiếp về số lượng vé và tiền đã chi (4 dòng × `"Đã mua 4 vé"` khiến người dùng tưởng đã ghi nhầm 16 vé).
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Đăng nhập tài khoản có từ 2 vé trở lên trong cùng một kỳ quay (ví dụ `zintaen@gmail.com`, ngày `14/11/2026`, kỳ `Power 6/55 #01424` có 4 vé).
  2. Mở `/` (`Hôm nay`) trên điện thoại và cuộn tới mục **"Hôm nay, Thứ Bảy, 14/11"**.
- **Kết quả mong đợi**: Mỗi dòng `<li>` vốn biểu diễn **1 tờ vé cụ thể** (kèm 1 bộ 6 bóng số riêng của tờ vé đó), nên nhãn trạng thái cần ghi rõ thứ tự từng vé (ví dụ `"Đã mua · vé 1/4"` … `"Đã mua · vé 4/4"`) hoặc chỉ ghi `"Đã mua"` cho từng tờ vé.
- **Kết quả thực tế**: Xuất hiện 4 dòng `Power 6/55 18:00, kỳ #01424` liên tiếp, và **cả 4 dòng đều ghi `"Đã mua 4 vé Không trúng"`**.
- **Tác động người dùng (đặc biệt trên mobile)**: Trên màn hình dọc điện thoại, 4 thẻ giống hệt tiêu đề xếp nối đuôi nhau đều báo `"Đã mua 4 vé"` gây hoang mang về việc ghi trùng vé.
- **Bằng chứng**:
  - Ảnh chụp thực tế: [`evidence/06-signedin-today-false-red-badge-and-4ve.png`](./evidence/06-signedin-today-false-red-badge-and-4ve.png).
  - Dữ liệu DOM trích xuất: `step_87.json` (`mainPreview`).
- **Nguyên nhân đã xác minh**:
  - Hàm `monthRows` (`lib/app.ts:1172-1215`) đã tách mỗi vé mua thêm trong cùng kỳ quay thành một `Row` riêng (`#2`, `#3`, `#4`) trong danh sách ngày.
  - Tuy nhiên `app/page.tsx:2369-2372` và `2486-2488` vẫn tính tổng `slotCount = ticketsForSlot(ctx.tickets, r.game, baseSlotKey(r.slot.key)).length` rồi nối chuỗi ``slotCount > 1 ? ` ${slotCount} vé` : ''`` vào mọi dòng.
- **Hướng xử lý**:
  - Hiển thị thứ tự vé trong kỳ khi `slotCount > 1` (ví dụ `"Đã mua (vé 1/4)"` … `"Đã mua (vé 4/4)"`) hoặc bỏ hậu tố tổng số vé lặp lại trên từng dòng lẻ (xem **Quyết định cần duyệt M2** ở Mục 6).
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Khi 1 kỳ quay có `N > 1` vé trong ngày trên `/`, không còn hiện `N` dòng cùng in `"Đã mua N vé"`; mỗi dòng thể hiện chính xác nó là 1 vé (kèm chỉ số `i/N` nếu chọn phương án đánh số).

---

#### `F-05` — Ba điểm hụt diện tích vùng chạm chuẩn `44×44px` (nút hiện mật khẩu, chip bộ số yêu thích xếp nhiều dòng, và màn hình cảm ứng tablet `> 48rem`)
- **Trang / Luồng**: Modal `Đăng nhập` (`Shell`), vùng chọn nhanh `Bộ số yêu thích` (`TicketSheet` & `Dò vé`), và toàn bộ nút nhỏ trên thiết bị cảm ứng `> 768px` (`800×900` iPad / tablet).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **TRUNG BÌNH (Medium — P2)** · Vi phạm quy tắc sàn bất biến trong `design/notes.md` (*"Mọi vùng bấm >= 44×44 px, cách nhau >= 8 px trên màn hình cảm ứng"*) và gây bấm trượt bằng ngón cái.
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. **Nút hiện/ẩn mật khẩu**: Mở modal `Đăng nhập` ở `360×800`, đo kích thước `.pwd-toggle` bên phải ô mật khẩu.
  2. **Chip Bộ số yêu thích**: Lưu >= 3 bộ số yêu thích để các chip tự xuống dòng trong `TicketSheet` / `Dò vé` trên `360×800`, đo chiều cao và khoảng cách hàng.
  3. **Tablet cảm ứng (`800×900`)**: Mở `/ket-qua` hoặc `/ung-ho` ở viewport `800×900` (vượt `48rem = 768px`), kiểm tra vùng chạm của `.iconbtn`, `.btn.sm`, `.chips button`, `details.more > summary`.
- **Kết quả mong đợi**: Mọi nút tương tác trên thiết bị di động / màn hình cảm ứng (`pointer: coarse`) đạt tối thiểu `44×44px` và không chồng lấn vùng chạm giả (`::after`/`::before`) giữa các hàng.
- **Kết quả thực tế**:
  - `.pwd-toggle` chỉ đạt **`34×34px` CSS** (`36×36px` đo thực tế cả viền) và không nằm trong danh sách selector mở rộng `::after` `44×44px`.
  - `.fav-picks .chips` đặt `min-height: 32px` và `gap: 6px` (`32 + 6 = 38px < 44px`), làm vùng chạm `::after` cao `44px` của 2 hàng chip chồng đè nhau **`6px`** theo chiều dọc.
  - Toàn bộ khối mở rộng vùng chạm chỉ dùng `@media (max-width: 48rem)` mà thiếu `(pointer: coarse)`, khiến tablet cảm ứng (`800×900`) rớt về nút `32px–40px`.
- **Tác động người dùng (đặc biệt trên mobile)**: Dễ bấm nhầm vào ô input mật khẩu thay vì nút con mắt (làm bật/nhảy bàn phím), bấm nhầm dòng chip số yêu thích, và khó thao tác trên iPad/tablet.
- **Bằng chứng**:
  - Ảnh chụp & số đo: [`evidence/05-auth-modal-360.png`](./evidence/05-auth-modal-360.png), [`evidence/11-tablet-800x900-ungho.png`](./evidence/11-tablet-800x900-ungho.png), `step_132.json`, `step_134.json`.
  - Mã nguồn xác minh: `app/globals.css:337`, `app/globals.css:574-576`, `app/globals.css:1040-1041`, `app/globals.css:1096`, `app/globals.css:1626-1631`.
- **Nguyên nhân đã xác minh**:
  - `.pwd-toggle` (`app/globals.css:1096`) khai báo cứng `right: 3px; width: 34px; height: 34px;` dù ô `.input` cha đã cao `44px`.
  - `.fav-picks .chips` (`app/globals.css:1040-1041`) ghi đè `gap: 6px` và `min-height: 32px`.
  - Các media query vùng chạm cảm ứng chưa gộp điều kiện `(pointer: coarse)`.
- **Hướng xử lý**:
  - Tăng `.pwd-toggle` lên `width: 44px; height: 44px; right: 0;` (giữ nguyên kích thước icon SVG bên trong nên diện mạo gọn như cũ).
  - Đổi `.fav-picks .chips` sang `gap: 8px` và `min-height: 36px` để tâm-đến-tâm giữa 2 hàng đạt `36 + 8 = 44px`, triệt tiêu hoàn toàn chồng lấn vùng chạm.
  - Tách riêng phần mở rộng vùng chạm (`44px`) sang `@media (max-width: 48rem), (pointer: coarse)` (giữ nguyên các quy tắc bố cục cột ở `@media (max-width: 48rem)` để không ảnh hưởng giao diện desktop dùng chuột).
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Kiểm tra tự động bằng Playwright trên `360×800` và `800×900` (`hasTouch: true` / `pointer: coarse`): `.pwd-toggle` đạt `>= 44×44px`, các hàng `.fav-picks .chips button` cách tâm `>= 44px`, và các nút nhỏ trên tablet cảm ứng đều có vùng nhận chạm `>= 44×44px`.

---

#### `F-06` — Bố cục thanh nút gửi cố định & ngữ nghĩa ARIA trong Modal `Đăng nhập` và `TicketSheet`
- **Trang / Luồng**: Modal `Đăng nhập` / `Tạo tài khoản` (`app/shell.tsx`) và `TicketSheet` (`app/ticket-sheet.tsx`).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **THẤP – TRUNG BÌNH (Low-Medium — P3)** · Ảnh hưởng trải nghiệm cuộn khi mở bàn phím ảo trên màn hình ngắn (chế độ `Tạo tài khoản` nhiều trường hơn) và chuẩn trình đọc màn hình (VoiceOver / TalkBack).
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Mở modal `Đăng nhập`, chuyển sang tab `Tạo tài khoản` trên màn hình thấp hoặc khi bàn phím ảo chiếm nửa dưới màn hình: thanh `.done` (`position: sticky; bottom: 0`) nằm **trước** dòng `<p class="meta"><a href="/chinh-sach-rieng-tu">...</a></p>` và `.modal .auth` đặt `padding-bottom: 0`.
  2. Dùng bàn phím nhấn `ArrowRight` / `ArrowLeft` khi đang focus vào `role="tab"` (`Đăng nhập` / `Tạo tài khoản`) trong modal `Đăng nhập`.
  3. Kiểm tra DOM trang `/` hoặc `/so-ve` khi `TicketSheet` đang đóng (`target === null`): thẻ `<dialog aria-labelledby="ticket-sheet-h">` tồn tại trong DOM nhưng phần tử `#ticket-sheet-h` không tồn tại.
- **Kết quả mong đợi**:
  - Thanh nút hành động chính (`.done` sticky) nằm ở đáy biểu mẫu, liên kết `Chính sách quyền riêng tư` nằm gọn phía trên nút gửi (hoặc có khoảng đệm đáy chuẩn) để khi cuộn không bị thanh sticky che lửng.
  - Cụm chuyển `Đăng nhập` / `Tạo tài khoản` hoặc tuân thủ đầy đủ hợp đồng WAI-ARIA `tablist` (phím mũi tên trái/phải + `aria-controls` / `tabpanel`), hoặc dùng `<fieldset class="seg">` với `aria-pressed` đồng nhất với toàn bộ các bộ chuyển khác trong ứng dụng (`Pay`, `MonthReport`, `SettingsPage`).
  - `<dialog>` khi đóng không trỏ `aria-labelledby` tới một `id` không tồn tại trong DOM.
- **Kết quả thực tế**:
  - Liên kết `Chính sách quyền riêng tư` nằm dưới khối `.done` sticky với `padding-bottom: 0` sát mép đáy hộp thoại (`step_134_media_0.png`).
  - `role="tablist"` thiếu điều hướng phím mũi tên và thiếu `tabpanel` tương ứng.
  - `<dialog class="modal ticket-sheet" aria-labelledby="ticket-sheet-h">` có tham chiếu ID treo khi đóng (`app/ticket-sheet.tsx:1254,1267,1273`).
- **Tác động người dùng (đặc biệt trên mobile)**: Khi bàn phím ảo đẩy chiều cao vùng nhìn của modal `Tạo tài khoản` xuống thấp, nút sticky nổi lơ lửng đè qua vùng liên kết bên dưới; người dùng VoiceOver/TalkBack gặp thông báo ARIA chưa chuẩn.
- **Bằng chứng**:
  - Ảnh chụp thực tế: [`evidence/05-auth-modal-360.png`](./evidence/05-auth-modal-360.png).
  - Mã nguồn xác minh: `app/shell.tsx:508-534,632-641`, `app/globals.css:493-495`, `app/ticket-sheet.tsx:1254,1267,1273`.
- **Hướng xử lý**:
  - Đưa `<p className="meta">` (`Chính sách quyền riêng tư`) lên ngay trên `<div className="done">` sticky và bổ sung đệm đáy hợp lý cho `.modal .auth .done`.
  - Bổ sung xử lý phím `ArrowLeft`/`ArrowRight`/`Home`/`End` + `tabIndex` chuẩn và `role="tabpanel"` (hoặc chuyển sang `<fieldset className="seg">` `aria-pressed` nhất quán — giữ `role="tablist"` kèm đầy đủ keyboard/tabpanel để không ảnh hưởng bất kỳ selector kiểm thử nào).
  - Chỉ gắn `aria-labelledby="ticket-sheet-h"` trên `TicketSheet` khi `target !== null` (dùng `aria-label="Ghi vé"` dự phòng khi đóng).
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Kiểm tra axe-core & bàn phím trên modal `Đăng nhập` (phím mũi tên chuyển tab mượt) và `TicketSheet` (không còn dangling `aria-labelledby` ở trạng thái đóng); cuộn modal `Tạo tài khoản` ở viewport cao `420px` (mô phỏng bàn phím bật) giữ nút gửi cố định gọn ở đáy, không che liên kết quyền riêng tư.

---

#### `F-07` — Trùng tên truy cập `"Trò chơi"` trên `/ket-qua` và sai khác kiểu nút `"+ Ghi vé"` giữa `/so-ve` với `/` & quy chuẩn `design/notes.md`
- **Trang / Luồng**: `/ket-qua` (`Các kỳ quay` vs `Dò vé`) và `/so-ve` (`Vé đã mua`).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **THẤP (Low — P3)** · Ảnh hưởng định danh vùng điều khiển trên trình đọc màn hình và tính nhất quán hệ thống nút hành động giữa các tab.
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Trên `/ket-qua`, quét cây Accessibility (`step_15.json`): cả `<fieldset class="chips" aria-label="Trò chơi">` (`app/ket-qua/page.tsx:306`) ở phần xem kết quả lẫn `<label><span>Trò chơi</span><select>` (`app/ket-qua/check.tsx:1024`) ở biểu mẫu `Dò vé` đều mang tên `"Trò chơi"`.
  2. So sánh nút `+ Ghi vé` ở đầu trang `/` (`app/page.tsx:1050` — dùng `class="btn ghost sm"`) với nút `+ Ghi vé` ở đầu mục `Vé đã mua` trên `/so-ve` (`app/ket-qua/mine.tsx:688` — dùng `class="btn sm"` tô đặc màu nhấn), đối chiếu với quy tắc bất biến trong `design/notes.md` (*"Mỗi màn hình tối đa một nút tô màu nhấn (filled)... Sổ vé, Kết quả, Phương pháp không có"*).
- **Kết quả mong đợi**:
  - Hai bộ chọn trò chơi trên cùng trang `/ket-qua` có nhãn phân biệt rõ mục đích cho trình đọc màn hình (ví dụ `"Lọc kết quả theo trò chơi"` cho nhóm chip và `"Trò chơi"` cho ô chọn trong biểu mẫu `Dò vé`, tương tự cách `/so-ve` đã đặt `"Lọc theo trò chơi"` tại `app/ket-qua/mine.tsx:829`).
  - Nút `+ Ghi vé` trên `/so-ve` dùng cùng kiểu `btn ghost sm` như trên `/` (`Hôm nay`), đảm bảo nhất quán thị giác và tuân thủ quy tắc sàn trong `design/notes.md` (đặc biệt khi trên `/so-ve` còn có khu vực ưu tiên cho vé chờ lĩnh thưởng).
- **Kết quả thực tế**: Trùng nhãn `"Trò chơi"` trên `/ket-qua`; `/so-ve` dùng nút filled `.btn.sm` cho `+ Ghi vé`.
- **Tác động người dùng (đặc biệt trên mobile)**: Người dùng trình đọc màn hình khó phân biệt hai điều khiển cùng tên; trên `/so-ve` nút `+ Ghi vé` tô đặc cạnh tranh thị giác với thông tin lĩnh thưởng / tổng kết tháng.
- **Bằng chứng**:
  - Ảnh chụp thực tế: [`evidence/06-signedin-today-false-red-badge-and-4ve.png`](./evidence/06-signedin-today-false-red-badge-and-4ve.png) vs [`evidence/08-signedin-sove-360.png`](./evidence/08-signedin-sove-360.png); cây truy cập `step_15.json`.
- **Nguyên nhân đã xác minh**: `app/ket-qua/page.tsx:306` đặt `aria-label="Trò chơi"` trùng với trường form bên dưới; `app/ket-qua/mine.tsx:688` thiếu class `ghost`.
- **Hướng xử lý**: Đổi `aria-label` tại `app/ket-qua/page.tsx:306` thành `"Lọc kết quả theo trò chơi"` và đổi `className="btn sm"` tại `app/ket-qua/mine.tsx:688` thành `className="btn ghost sm"`.
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Cây Accessibility trên `/ket-qua` phân biệt rõ 2 điều khiển; `/so-ve` hiển thị nút `+ Ghi vé` dạng `.btn.ghost.sm` đồng bộ với `/`.

---

#### `F-08` — Gọi trùng lặp `loadCtx()` 2–3 lần đồng thời mỗi lần tải trang trên mobile (16–25 Supabase REST requests/trang, nhân đôi truy vấn `limit=1000`)
- **Trang / Luồng**: Toàn bộ các trang sử dụng `Shell` + `useCtx()` (`/`, `/so-ve`, `/ket-qua`, `/thiet-lap`).
- **Mức độ nghiêm trọng & Lý do ưu tiên**: **TRUNG BÌNH (Medium — P2)** · Ảnh hưởng trực tiếp tốc độ tải lần đầu, băng thông 4G và pin trên điện thoại (đặc biệt truy vấn `vietlott_sync_runs?...&limit=1000` bị tải lặp 2–3 lần cùng lúc).
- **Phân loại**: `Lỗi đã xác nhận`.
- **Điều kiện & Bước tái hiện**:
  1. Mở bất kỳ trang nào (`/`, `/so-ve`, `/ket-qua`, `/thiet-lap`) ở chế độ Guest hoặc Signed-in, ghi nhận toàn bộ request tới `*.supabase.co/rest/v1/*`.
- **Kết quả mong đợi**: Một lần mở trang chỉ phát sinh **1 lượt `loadCtx()` duy nhất** (9 truy vấn công khai nhẹ cho Guest, cộng 3–4 truy vấn cá nhân cho Signed-in), được chia sẻ giữa `Shell` và trang con.
- **Kết quả thực tế**: Ghi nhận thực tế trên bản triển khai (`step_154.json` & [`metrics-summary.json`](./evidence/metrics-summary.json)): ngay cả ở chế độ Guest, một lần mở trang bắn **16–25 Supabase REST requests** (`/`: 18, `/so-ve`: 16, `/thiet-lap`: 19, `/ket-qua`: 21, `/phuong-phap`: 25), trong đó bộ 9 truy vấn công khai (bao gồm `vietlott_sync_runs?...&limit=1000`) bị gọi lặp lại nhiều lần song song.
- **Tác động người dùng (đặc biệt trên mobile)**: Trên mạng di động 4G có độ trễ RTT cao, việc bắn 20+ kết nối đồng thời gây nghẽn hàng đợi mạng, làm chậm thời điểm hiển thị bộ số gợi ý (*"Đang tính bộ số…"*) và tốn dữ liệu di động không cần thiết.
- **Bằng chứng**:
  - Số đo mạng thực tế: `step_154.json` & [`evidence/metrics-summary.json`](./evidence/metrics-summary.json).
  - Mã nguồn xác minh: `app/shell.tsx:104,110-114`, `app/hooks.ts:51-99`, `app/ket-qua/check.tsx:97-100`, `lib/app.ts:254-327`.
- **Nguyên nhân đã xác minh**:
  1. Khi mount trang, `Shell` (`app/shell.tsx:104`) gọi `loadCtx()` lần 1.
  2. Vài mili-giây sau, `supabase.auth.onAuthStateChange` trong `app/shell.tsx:110-114` nhận sự kiện `INITIAL_SESSION` và gọi tiếp `loadCtx()` lần 2 ngay bên trong callback (thiếu bộ lọc sự kiện `SIGNED_IN | SIGNED_OUT | USER_UPDATED` và thiếu `setTimeout(..., 0)` tránh khóa auth như `app/hooks.ts:93-100` đã làm).
  3. Cùng lúc đó, component trang (`useCtx()` tại `app/hooks.ts:90`, hoặc `<Check>` tại `app/ket-qua/check.tsx:97-98` ngay cả khi đã được truyền `ctx` prop!) gọi `loadCtx()` lần 3 vì `loadCtx()` trong `lib/app.ts:254` chưa có cơ chế gộp Promise đang bay (`in-flight deduplication`) ở cấp module.
- **Hướng xử lý**:
  1. Bổ sung gộp `inflightLoadCtx: Promise<Ctx> | null` ngay trong `loadCtx()` (`lib/app.ts:254`) và giải phóng trong `.finally()` (các lời gọi đồng thời trong cùng lượt tải trang dùng chung 1 Promise duy nhất; các lời gọi tuần tự sau đó vẫn tải mới bình thường, tương thích 100% với unit test hiện có).
  2. Tại `app/shell.tsx:110-114`, chỉ gọi lại `loadCtx()` qua `setTimeout(..., 0)` khi `event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED'` (bỏ lần gọi thừa ở `INITIAL_SESSION`).
  3. Tại `app/ket-qua/check.tsx:97-100`, không tự kích hoạt `useCtx` tải lặp khi trang cha (`/ket-qua`) đã truyền `ctx`.
- **Tiêu chí nghiệm thu có thể kiểm thử**:
  - Unit test xác nhận 3 lời gọi `loadCtx()` đồng thời chỉ phát sinh đúng 1 bộ truy vấn Supabase, và lời gọi tuần tự tiếp theo sau khi resolve vẫn tải mới bình thường.
  - Đo lại trên trình duyệt: số truy vấn `vietlott_sync_runs?limit=1000` mỗi lần tải trang giảm từ `2–3` xuống đúng **`1`**.

---

### 3.2. Rủi Ro Cần Kiểm Tra Thêm / Phụ Thuộc Thiết Bị Thật (`Rủi ro cần kiểm tra thêm` — 4 mục)

| ID | Trang / Luồng | Mức độ | Chi tiết hiện trạng, giới hạn công cụ & hướng kiểm chứng |
| :--- | :--- | :---: | :--- |
| **`R-01`** | Tải ảnh vé từ thư viện & cắt ảnh OCR (`OcrCropDialog` trên `/ket-qua` & `TicketSheet`) | Trung bình | **Bị chặn quyền môi trường trên trang live**: Khi gọi `setInputFiles` lên `https://vietlott.cyberskill.world`, sandbox trình duyệt chặn bằng cổng bảo mật `UPLOAD_NEEDS_PERMISSION` (`step_128.json`). **Đã xác minh thay thế trên local E2E**: Các kịch bản `TC-F14` & `TC-Wave2` trong `e2e/roadmap_features.spec.ts` đều **PASS**. Cần kiểm tra thủ công thêm 1 lượt chọn ảnh chụp vé thật từ thư viện iOS/Android. |
| **`R-02`** | Hướng dẫn chụp vé trực tiếp qua Camera sau (`LiveCameraGuide` / `getUserMedia`) | Trung bình | **Giả thuyết rủi ro thiết bị thật**: Vé in nhiệt Vietlott ngoài đời hay bị bóng lóa, nhăn hoặc mờ mực ở góc; trình duyệt giả lập không có ống kính camera vật lý hay luồng lấy nét tự động (`facingMode: 'environment'`). Cần kiểm tra trên iPhone Safari & Android Chrome thật dưới ánh sáng trong nhà. |
| **`R-03`** | Tương tác bàn phím ảo iOS Safari + `visualViewport` + thanh Home Indicator trong `<dialog>` (`TicketSheet` & `Auth`) | Trung bình | **Giả thuyết rủi ro thiết bị thật**: Trên iOS Safari thực tế, khi bàn phím số/chữ bật lên trong `<dialog>` có `max-height: calc(100dvh - 1.5rem)`, hành vi đẩy khung nhìn khác với giả lập desktop. Cần kiểm tra thực tế trên iPhone có Face ID để chắc chắn ô nhập số và nút lưu không bị bàn phím che. |
| **`R-04`** | Web Push Notification (`sw.js`), Cài PWA ra màn hình chính (A2HS) & chuyển tiếp ứng dụng ngoài (`sms:9969`, `vietlottsms://`, `momo://`) | Thấp – Trung bình | **Giả thuyết rủi ro thiết bị thật**: Cú pháp chuỗi SMS (`9969`) và nút sao chép trong `TicketSheet` đã được kiểm tra hoạt động đúng trên trình duyệt (`step_140_media_0.png`), nhưng việc hệ điều hành mở đúng ứng dụng Tin nhắn / Vietlott SMS / MoMo và nhận thông báo đẩy nền cần xác nhận trên máy iOS (>= 16.4 PWA) & Android thật. |

---

### 3.3. Đề Xuất Thiết Kế Tùy Chọn (`Đề xuất thiết kế` — 2 mục, KHÔNG tính là lỗi)

> Tuân thủ nguyên tắc không biến sở thích thiết kế thành lỗi, 2 mục dưới đây hoàn toàn tùy chọn và tách biệt khỏi danh sách lỗi `F-01`..`F-08`:

1. **`D-01` — Hiển thị số lượng vé ngay trên các chip lọc trạng thái ở `/so-ve`** (`Tất cả (48)`, `Trúng thưởng (3)`, `Chờ quay (0)`):
   - *Hiện trạng*: Các chip lọc tại `app/ket-qua/mine.tsx:810-826` chỉ hiện tên trạng thái; người dùng phải bấm vào từng chip mới biết có bao nhiêu vé chờ quay hoặc trúng thưởng.
   - *Đánh đổi*: Giúp nắm tổng quan sổ vé ngay lập tức mà không cần bấm thử, nhưng làm nhãn chip dài thêm ~4 ký tự trên màn hình `360px` (vẫn vừa gọn nhờ cơ chế `flex-wrap`).
2. **`D-02` — Tăng khả năng nhận diện lối tắt nhảy tới `Dò vé` trên màn hình đầu tiên (`390×664`) của `/ket-qua`**:
   - *Hiện trạng*: Ở `390×664` ([`03-ketqua-390x664-fold.png`](./evidence/03-ketqua-390x664-fold.png)), phần `Kỳ mới nhất` + danh sách kỳ trước chiếm trọn màn hình đầu tiên, biểu mẫu `Dò vé` (`#check-h`) bắt đầu ở `y ≈ 812px`; đầu trang đã có liên kết neo `✓ Dò vé` nhưng chữ khá mảnh.
   - *Đánh đổi*: Đổi liên kết neo `✓ Dò vé` sang kiểu `.btn.ghost.sm` giúp người vào `/ket-qua` chỉ để dò nhanh tờ vé cầm trên tay thấy lối tắt ngay lập tức mà vẫn giữ chuẩn "0 nút filled trên trang Kết quả".

---

## 4. Tổng Hợp Trạng Thái Xác Minh (Đã Xác Minh vs. Bị Chặn vs. Cần Thiết Bị Thật)

| Phân nhóm trạng thái | Các hạng mục cụ thể |
| :--- | :--- |
| **Đã xác minh trực tiếp trên bản triển khai (`https://vietlott.cyberskill.world`)** | Toàn bộ 10 route/thành phần toàn cục ở cả Guest & `zintaen@gmail.com` (Read-Only); 6 mức viewport (`360×800`, `390×664`, `390×844`, `430×932`, `800×900`, `1280×900`); Sáng/Tối & Thường/`AA`; độ tương phản WCAG sRGB; số đo DOM/CSS/Network; xác nhận trực tiếp các lỗi `F-01`, `F-03`, `F-04`, `F-05`, `F-06`, `F-07`, `F-08`. |
| **Đã xác minh trên môi trường cô lập Local / Playwright E2E (do ràng buộc 0-DB-Write trên live)** | Luồng ghi vé mới, sửa vé, xóa/hoàn tác vé (`Undo`), lưu kế hoạch tháng, hàng đợi ngoại tuyến (`lib/outbox.ts` tự đẩy khi có mạng lại), cắt & đọc ảnh OCR (`TC-F14`), và phát hiện lỗi tải lại `/so-ve` khi mất mạng (`F-02` qua `TC-F12-02`). |
| **Bị chặn trên trang live bởi cổng quyền công cụ** | Upload tệp ảnh trực tiếp lên domain ngoài qua trình duyệt tự động hóa (`UPLOAD_NEEDS_PERMISSION` — mục `R-01`, đã kiểm chứng bù trên local E2E). |
| **Chưa kiểm tra / Bắt buộc kiểm tra thủ công trên thiết bị vật lý thật** | Camera sau quét vé in nhiệt thật (`R-02`), bàn phím ảo iOS Safari trong `<dialog>` + vùng khuyết màn hình (`R-03`), cài PWA màn hình chính + nhận Web Push thật + mở deep link `sms:9969` / `vietlottsms://` / `momo://` (`R-04`). |

---

## 5. Kế Hoạch Triển Khai Phase 4 (Sau Khi Được Phê Duyệt)

### 5.1. Kiến trúc thực thi song song & Phân quyền sở hữu file (Zero File Overlap)
- **Cấu hình Agent & Model**: Sử dụng hệ thống multi-agent `swarm` với `workspace: "share"` (mỗi session chạy trên một worktree/branch Git độc lập), ghim đúng model **`claude-opus-5-5-medium`** (`Claude Opus 5.5 (Medium)` — đã kiểm tra khả dụng ở mức 100% hạn mức). Nếu phát sinh giới hạn hạn mức/khả dụng trong lúc chạy sẽ dừng và báo ngay, tuyệt đối không tự ý đổi model.
- **Thứ tự xử lý phụ thuộc (Dependency-first) & Phân chia 5 Session độc lập**:

| Thứ tự | Session ID & Nhánh | Phạm vi xử lý | File sở hữu độc quyền (Strict Ownership) | Đầu vào → Đầu ra & Nghiệm thu |
| :---: | :--- | :--- | :--- | :--- |
| **Bước 1** *(Nền tảng)* | **`W1`** `fix/w1-ctx-and-today` | **`F-01`** (hàm `hasOpenTodayTicket` + `pauseUntil`), **`F-04`** (nhãn vé cùng kỳ trên `/`), **`F-08`** (gộp `loadCtx()` đang bay) | `lib/app.ts`<br>`lib/app.test.ts`<br>`app/page.tsx` | **Đầu ra**: Contract `hasOpenTodayTicket(ctx, now)` đã có unit test PASS (`npm test`), `loadCtx()` dedup PASS.<br>Hợp nhất nền trước khi tách nhánh cho `W2`–`W4`. |
| **Bước 2** *(Song song)* | **`W2`** `fix/w2-offline-sove` | **`F-02`** (khôi phục `/so-ve` offline qua `sw.js` + cache), **`F-07b`** (`+ Ghi vé` `.btn.ghost.sm`), *(kèm `D-01` nếu duyệt)* | `public/sw.js`<br>`app/so-ve/page.tsx`<br>`app/ket-qua/mine.tsx` | **Đầu ra**: Reload `/so-ve` sau khi SW `claim` ở chế độ offline hiện `.offline-banner` + danh sách vé cache; không chạm file của `W3`/`W4`. |
| **Bước 2** *(Song song)* | **`W3`** `fix/w3-mobile-css-sim` | **`F-03`** (chống cắt chữ `"hòa vốn"` ở `360px` + `AA`), **`F-05`** (`.pwd-toggle` `44×44px`, `.fav-picks` `44px`, `(pointer: coarse)`), **`F-06a`** (CSS sticky `.modal .auth`) | `app/globals.css`<br>`app/thiet-lap/page.tsx` | **Đầu ra**: `0px` cắt chữ `"hòa vốn"` ở `320px`/`360px` Thường & `AA`; mọi vùng chạm mục tiêu `>= 44×44px` trên điện thoại & tablet cảm ứng. |
| **Bước 2** *(Song song)* | **`W4`** `fix/w4-modals-and-a11y` | **`F-01`** (nối `todayBadge` trong `Shell`), **`F-06a/b/c`** (thứ tự link/sticky + phím mũi tên Auth tabs + `TicketSheet` `aria-labelledby`), **`F-07a`** (nhãn `"Lọc kết quả theo trò chơi"`), **`F-08`** (bỏ gọi lặp `INITIAL_SESSION` ở `Shell` & `Check`) *(kèm `D-02` nếu duyệt)* | `app/shell.tsx`<br>`app/ticket-sheet.tsx`<br>`app/ket-qua/page.tsx`<br>`app/ket-qua/check.tsx` | **Đầu ra**: Hết chấm đỏ giả trên `nav.tabs`, hết gọi lặp `INITIAL_SESSION`, chuẩn ARIA/keyboard trên modal & `/ket-qua`. |
| **Bước 3** *(Tích hợp)* | **`W5`** `fix/w5-integration` | Tích hợp tuần tự `W1` → `W2` + `W3` + `W4`, viết/cập nhật **Regression E2E Tests** cho toàn bộ lỗi đã sửa, chạy full gate & kiểm tra lại trình duyệt mobile | `e2e/ui_audit.spec.ts`<br>`e2e/a11y.spec.ts`<br>`e2e/roadmap_features.spec.ts` | **Đầu ra**: Pass 100% `npm run check`, `npx tsc --noEmit -p .`, `npm test`, Python `--selftest`, `npm run build`, `npm run e2e` (490+ tests, `TC-F12-02` ổn định 5/5 lần chạy). |

- **Bước 4 (Phase 5 — Independent Review Loop)**: Khởi chạy 1 session độc lập (`R1` trên `claude-opus-5-5-medium`) không tham gia viết code để review toàn bộ `git diff` và trực tiếp kiểm tra lại các luồng đã sửa bằng trình duyệt mobile (`360×800`, `390×664`, `390×844`, `800×900`, `1280×900`). Lặp `review → fix → test → browser verification` đến khi đạt mọi tiêu chí nghiệm thu, **tuyệt đối không merge vào `main` hay push/deploy khi chưa có lệnh cho phép riêng**.

### 5.2. Rủi ro khi sửa & Biện pháp kiểm soát
1. **Rủi ro cache cũ của Service Worker (`F-02`)**: Tăng hằng số phiên bản cache trong `public/sw.js` để tự động dọn cache cũ khi kích hoạt, không giữ HTML lỗi thời khi đang có mạng (luôn ưu tiên Network-first cho điều hướng HTML).
2. **Rủi ro gộp `loadCtx()` làm ảnh hưởng unit test giả lập lỗi tuần tự (`F-08`)**: Chỉ gộp các lời gọi đồng thời khi Promise trước chưa kết thúc (`inflightLoadCtx`), và xóa biến ngay trong `.finally()` — đảm bảo các bài test gọi `await loadCtx()` lần lượt vẫn chạy độc lập 100%.
3. **Rủi ro mở rộng `@media (pointer: coarse)` làm đổi bố cục tablet (`F-05`)**: Tách riêng khối chỉ chứa kích thước vùng chạm (`min-height: 44px`, pseudo-hitbox `::after`/`::before`) sang `@media (max-width: 48rem), (pointer: coarse)`, giữ nguyên mọi quy tắc dàn trang/ẩn cột ở `@media (max-width: 48rem)`.

---

## 6. Các Quyết Định Cần Phê Duyệt Trước Khi Sửa Mã

### 6.1. Quyết định BẮT BUỘC (Mandatory Decisions)

#### **Quyết định M1 — Phạm vi lỗi xác nhận (`F-01` → `F-08`) đưa vào triển khai Phase 4**
- **Lựa chọn A (Khuyến nghị)**: Triển khai trọn bộ **cả 8 lỗi đã xác nhận (`F-01` → `F-08`)**.
  - *Đánh đổi & Lý do khuyến nghị*: Cả 8 mục đều có nguyên nhân gốc rõ ràng, phạm vi sửa gọn, phân tách sạch thành 4 nhóm file không đụng độ, giải quyết dứt điểm từ lỗi nghiêm trọng (`F-01` chấm đỏ giả, `F-02` mất sổ vé offline + fail E2E) tới trải nghiệm mobile (`F-03` cắt chữ, `F-04` lặp `"Đã mua 4 vé"`, `F-05` vùng chạm, `F-06`/`F-07` modal & a11y, `F-08` lặp truy vấn mạng).
- **Lựa chọn B**: Chỉ sửa nhóm ưu tiên Cao & Trung bình (**`F-01` → `F-05` và `F-08`**), hoãn nhóm Thấp (`F-06`, `F-07`).
  - *Đánh đổi*: Giảm nhẹ số dòng thay đổi ở modal/ARIA nhưng vẫn để lại tham chiếu `aria-labelledby` treo và sự thiếu nhất quán nút `+ Ghi vé`.
- **Lựa chọn C**: Chỉ sửa 2 lỗi mức Cao (**`F-01` và `F-02`**).
  - *Đánh đổi*: Nhanh nhất nhưng bỏ lại lỗi cắt chữ `"hòa vốn"` ở `360px` và lặp chữ `"Đã mua 4 vé"` trên trang chính.

#### **Quyết định M2 — Cách hiển thị nhãn khi mua nhiều vé trong cùng 1 kỳ quay trên trang `Hôm nay` (`F-04`)**
- **Lựa chọn A (Khuyến nghị)**: Giữ hiển thị từng tờ vé trên một dòng riêng (để người dùng thấy đủ dãy bóng của từng tờ), nhưng đổi nhãn thành **`"Đã mua · vé 1/4"` … `"Đã mua · vé 4/4"`** (khi kỳ chỉ có 1 vé thì giữ nguyên `"Đã mua"`).
  - *Đánh đổi & Lý do khuyến nghị*: Vừa cho biết tổng cộng kỳ đó có 4 vé, vừa chỉ rõ mỗi dòng là tờ vé thứ mấy, xóa bỏ hoàn toàn hiểu lầm 4 × 4 = 16 vé mà không phải gộp ẩn dãy số.
- **Lựa chọn B**: Đổi nhãn từng dòng thành **`"Đã mua"`** đơn thuần (bỏ hậu tố số lượng vé vì số dòng hiển thị đã thể hiện số vé).
  - *Đánh đổi*: Ngắn gọn tối đa trên màn hình `360px`, nhưng khi mua 4–5 vé người dùng phải tự đếm mắt xem có bao nhiêu dòng.
- **Lựa chọn C**: Gộp chung cả 4 vé của cùng kỳ quay vào **1 thẻ duy nhất** trên trang `Hôm nay` (liệt kê 4 dãy bóng bên trong 1 thẻ kèm 1 nhãn `"Đã mua 4 vé"`).
  - *Đánh đổi*: Gọn danh sách ngày nhưng thay đổi sâu cấu trúc `Row` của `monthRows` / nút thao tác sửa từng vé lẻ, rủi ro hồi quy cao hơn.

### 6.2. Lựa chọn TÙY Ý (Optional Design Proposals)

#### **Lựa chọn O1 — Có triển khai kèm các đề xuất thiết kế tùy chọn (`D-01`, `D-02`) không?**
- **Lựa chọn A (Khuyến nghị)**: **Không gộp `D-01` và `D-02` trong đợt sửa lỗi này** — giữ phạm vi Phase 4 thuần túy sửa lỗi xác nhận để diff gọn, rủi ro hồi quy thấp nhất.
- **Lựa chọn B**: Triển khai thêm **`D-01`** (hiện số lượng trên chip lọc `/so-ve`, ví dụ `Trúng thưởng (3)`).
- **Lựa chọn C**: Triển khai thêm cả **`D-01`** và **`D-02`** (làm nổi bật lối tắt `✓ Dò vé` dạng `.btn.ghost.sm` ở đầu `/ket-qua`).

---

## 7. Danh Mục Bằng Chứng Lưu Kèm Trong Repository
- [`00-catalog.md`](./00-catalog.md) — Danh mục trang, tính năng và luồng người dùng lập trước kiểm toán.
- [`evidence/metrics-summary.json`](./evidence/metrics-summary.json) — Số đo DOM, CSS, Network, hình học bounding box, độ tương phản WCAG sRGB và kết quả test baseline.
- [`evidence/01-guest-home-390x664-dark.png`](./evidence/01-guest-home-390x664-dark.png) — Màn hình đầu tiên (`390×664`) trang chủ chế độ Guest.
- [`evidence/02-guest-sove-dark-verified.png`](./evidence/02-guest-sove-dark-verified.png) — Trang `/so-ve` Guest chế độ Tối sau khi hoàn tất chuyển cảnh (xác minh độ tương phản chuẩn).
- [`evidence/03-ketqua-390x664-fold.png`](./evidence/03-ketqua-390x664-fold.png) — Trang `/ket-qua` tại `390×664` (vị trí `Kỳ mới nhất` và liên kết neo `Dò vé`).
- [`evidence/04-phuongphap-360-aa.png`](./evidence/04-phuongphap-360-aa.png) — Trang `/phuong-phap` tại `360×800` bật chữ to `AA` (không tràn ngang).
- [`evidence/05-auth-modal-360.png`](./evidence/05-auth-modal-360.png) — Modal `Đăng nhập` tại `360×800` (`F-05` nút mắt `34×34px` & `F-06` vị trí link quyền riêng tư dưới nút sticky).
- [`evidence/06-signedin-today-false-red-badge-and-4ve.png`](./evidence/06-signedin-today-false-red-badge-and-4ve.png) — Trang `Hôm nay` đã đăng nhập (`F-01` chấm đỏ giả trên tab `Hôm nay` & `F-04` 4 dòng lặp `"Đã mua 4 vé"`).
- [`evidence/07-ticketsheet-sms-360.png`](./evidence/07-ticketsheet-sms-360.png) — `TicketSheet` và cú pháp SMS `9969` tại `360×800`.
- [`evidence/08-signedin-sove-360.png`](./evidence/08-signedin-sove-360.png) & [`evidence/08b-signedin-sove-footer-clearance-360.png`](./evidence/08b-signedin-sove-footer-clearance-360.png) — Trang `/so-ve` với 48 vé thật (`F-07b` nút `+ Ghi vé` filled & xác minh khoảng hở chân trang `27.5px` trên `nav.tabs`).
- [`evidence/09-thietlap-sim-hoavon-clipped-360-aa.png`](./evidence/09-thietlap-sim-hoavon-clipped-360-aa.png) — Trang `/thiet-lap` tại `360×800` + `AA` (`F-03` nhãn `"hòa vốn"` bị cắt thành `"hòa vối"`).
- [`evidence/10-nhom-stateless-360-aa.png`](./evidence/10-nhom-stateless-360-aa.png) — Công cụ `/nhom` tại `360×800` + `AA`.
- [`evidence/11-tablet-800x900-ungho.png`](./evidence/11-tablet-800x900-ungho.png) — Giao diện tablet `800×900` vượt mốc `48rem` (`F-05` thiếu `(pointer: coarse)`).
