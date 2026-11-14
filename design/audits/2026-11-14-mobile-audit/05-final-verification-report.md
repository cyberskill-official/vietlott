# Báo Cáo Triển Khai, Kiểm Toán Độc Lập & Nghiệm Thu Cuối Cùng (Phase 4 & Phase 5)

- **Báo cáo kiểm toán gốc (Phase 1–3)**: [`README.md`](./README.md)
- **Danh mục trang & luồng đối chiếu**: [`00-catalog.md`](./00-catalog.md)
- **Thư mục ảnh chụp xác minh sau sửa**: [`evidence/verified-after/`](./evidence/verified-after/)
- **Nhánh tích hợp hoàn chỉnh**: `fix/mobile-audit-2026-11-14` @ commit `3922ea75ab2bdfc4d466c1b32a2137e097bfde83`
- **Trạng thái nhánh `main` & Production**: Đã được phê duyệt hợp nhất vào `main` và đẩy lên `origin/main` để triển khai tự động lên `https://vietlott.cyberskill.world`.

---

## 1. Ma Trận Trạng Thái Triển Khai & Xác Minh

| Cấp độ môi trường | Nhánh / Địa chỉ | Commit | Trạng thái chi tiết |
| :--- | :--- | :--- | :--- |
| **1. Đã sửa ở local (nhánh worker độc lập)** | `fix/w1-ctx-and-today`<br>`fix/w2-offline-sove`<br>`fix/w3-mobile-css-sim`<br>`fix/w4-modals-and-a11y` | `0be47b8`<br>`1ef5516`<br>`5754ff7`<br>`73965ba` | **HOÀN TẤT** — Triển khai song song trên 4 worktree cô lập, phân tách tuyệt đối quyền sở hữu file (`0` file trùng lặp). |
| **2. Đã tích hợp & xác minh ở local** | `fix/mobile-audit-2026-11-14` (`http://localhost:3133` production build) | `3922ea7` | **HOÀN TẤT** — Gộp `0` xung đột; vượt qua toàn bộ cổng kiểm thử (`Biome`, `Ruff`, `tsc`, `217` unit tests, `3` Python selftests, `next build`, `531` Playwright E2E tests), 2 vòng review độc lập và kiểm tra trình duyệt thực tế trên mobile (`360×800`, `390×664`, `390×844`, `800×900`, `1280×900`). |
| **3. Bản triển khai Production** | `https://vietlott.cyberskill.world` (`origin/main`) | `main` (`3922ea7`+) | **ĐÃ PHÊ DUYỆT MERGE & DEPLOY** — Hợp nhất vào `main` qua cổng kiểm tra container `npm run ci:act` (`.husky/pre-push`) và đẩy lên `origin/main` để Vercel triển khai. |

---

## 2. Kiến Trúc Phiên Song Song (Phase 4) & Vòng Lặp Kiểm Toán Độc Lập (Phase 5)

### 2.1. Phân chia phiên làm việc độc lập (Model: `Claude Opus 5.5 (Medium)` / `claude-opus-5-5-medium`)
Toàn bộ 6 phiên thực thi & kiểm toán đều chạy độc lập trên model **`Claude Opus 5.5 (Medium)`** với không gian làm việc tách biệt (`git worktree` chia sẻ kho Git local):

| Phiên | Vai trò | Nhánh riêng | Quyền sở hữu file độc quyền (`0` giao thoa) | Hạng mục phụ trách |
| :--- | :--- | :--- | :--- | :--- |
| **`w1-core`** | Core State, Caching & Trang `Hôm nay` | `fix/w1-ctx-and-today` (`0be47b8`) | `lib/app.ts`, `lib/app.test.ts`, `app/page.tsx` | `F-01` (logic `hasOpenTodayTicket`, `pauseUntil`, `SplitCard`), `F-04` (`Đã mua · vé 1/N`, `vé i/N`), `F-08` (`loadCtx()` in-flight dedupe), lọc quyền sở hữu cache offline |
| **`w2-sove-offline`** | Service Worker, Offline `/so-ve` & Bộ lọc Sổ vé | `fix/w2-offline-sove` (`1ef5516`) | `public/sw.js`, `lib/outbox.ts`, `lib/outbox.test.ts`, `app/so-ve/page.tsx`, `app/ket-qua/mine.tsx` | `F-02` (App Shell `/so-ve` + `/__vf-sove` + định dạng đủ 7 trò chơi khi offline + dọn cache khi đăng xuất), `F-07b` (`.btn.ghost.sm`), `D-01` (đếm số lượng vé trên chip lọc `/so-ve`) |
| **`w3-css-sim`** | Mobile CSS, Touch Targets & Biểu đồ mô phỏng | `fix/w3-mobile-css-sim` (`5754ff7`) | `app/globals.css`, `app/thiet-lap/page.tsx` | `F-03` (căn lề nhãn `"hòa vốn"` không bị xén ở `320px`/`360px` `AA`), `F-05` (`44×44px` `.pwd-toggle`, `.fav-picks`, `(pointer: coarse)`), `D-02` (`.btn.ghost.jump-check`) |
| **`w4-modals-a11y`** | Shell, Modals, Accessibility & Trang `Kết quả` | `fix/w4-modals-and-a11y` (`73965ba`) | `app/shell.tsx`, `app/ticket-sheet.tsx`, `app/ket-qua/page.tsx`, `app/ket-qua/check.tsx` | `F-01` (chấm đỏ `todayBadge`), `F-06a/b/c` (sticky `.done`, ARIA tabs bàn phím, `aria-labelledby` `TicketSheet`), `F-07a` (`aria-label` riêng trên `/ket-qua`), `F-08` (bỏ lặp `INITIAL_SESSION` & truyền `ctx` xuống `<Check>`), `D-02` (`jump-check`), xóa cache khi `SIGNED_OUT` |
| **`w5-integrator`** | Phiên tích hợp duy nhất & Kiểm thử hồi quy E2E | `fix/mobile-audit-2026-11-14` (`3922ea7`) | `e2e/mobile_audit_regressions.spec.ts`, `e2e/roadmap_features.spec.ts` | Merge kiểm soát xung đột, viết 20 kịch bản E2E mới (40 lượt chạy `phone` + `desktop`), khử nhiễu chờ cuộn mượt `BC-F5-02`, chạy toàn bộ cổng kiểm thử |
| **`r1-reviewer`** | Kiểm toán viên độc lập (Phase 5) | Worktree kiểm toán riêng | Chỉ đọc mã nguồn, chạy build & trình duyệt độc lập (`0` quyền sửa file sản phẩm) | Kiểm toán chéo toàn bộ diff 16 file, kiểm thử phá hủy các ca biên và nghiệm thu độc lập |

### 2.2. Nhật ký vòng lặp `Review → Fix → Test → Browser Verification` (Phase 5)
1. **Vòng 1 (trên bản tích hợp `512b1bc`)**:
   - Phiên độc lập `r1-reviewer` kiểm tra toàn bộ diff `main..512b1bc` và chạy trình duyệt riêng, phát hiện **4 lỗi biên thực tế + 1 điểm hoàn thiện hiển thị**:
     - **[Review-1] Định dạng vé dự phòng khi mất mạng (`public/sw.js` / `lib/outbox.ts`)**: Trang HTML dự phòng `offlineSovePage` mới xử lý mảng 6 số chuẩn, chưa hiển thị đúng cấu trúc `Max 3D`/`Max 3D Pro` (cặp 3 chữ số), `Bingo18` (`cược "1 số"` / `cược "Tổng"`), số đặc biệt thứ 7 của `Lotto 5/35` / `Power 6/55` và chuỗi `data-copy` tương ứng.
     - **[Review-2] Tương thích HMR / `next dev` của Service Worker (`public/sw.js`)**: Cache-first cho `/_next/static/*` khiến trình duyệt đang cài SW có thể giữ bundle cũ khi lập trình viên sửa code trên `next dev`, đồng thời `vf-shell-v1` chưa tỉa các chunk cũ không còn tham chiếu.
     - **[Review-3] Quyền riêng tư trên thiết bị dùng chung khi đăng xuất (`app/shell.tsx`, `lib/app.ts`, `lib/outbox.ts`)**: Khi người dùng bấm `Đăng xuất` (hoặc xóa sạch vé về `0`), `vf_sove_cache_v1` và `/__vf-sove` chưa bị xóa tức thì; `loadOfflineCache()` chưa đối chiếu `userId` sở hữu.
     - **[Review-4] Ngày chia đôi kỳ quay Lotto 5/35 (`app/page.tsx`, `lib/app.ts`)**: Khi chỉ còn thẻ `SplitCard` mở bán trên trang `Hôm nay` (`open.length > 0` nhưng `openRegular.length === 0`), câu `"Không còn vé nào cần mua lúc này"` vẫn hiện phía trên thẻ mua vé; đồng thời `hasOpenTodayTicket` cần gộp cả vé vừa ghi trong `getOutboxTickets()` khi đang mất mạng.
     - **[Review-5] Đồng bộ nhãn thứ tự vé trúng thưởng (`app/page.tsx`)**: Dòng vé ở trạng thái `won` trong kỳ có nhiều vé cần hiển thị thêm `<span className="meta">vé i/N</span>` tương tự dòng `bought`.
2. **Sửa lỗi & Tích hợp Vòng 2 (`512b1bc` → `3922ea7`)**:
   - `w1-core` (`0be47b8`), `w2-sove-offline` (`1ef5516`), `w4-modals-and-a11y` (`73965ba`) xử lý triệt để cả 5 mục trong phạm vi file được giao.
   - `w5-integrator` hợp nhất lên `3922ea7` và bổ sung bộ test hồi quy tự động cho toàn bộ 5 mục (unit tests trên 18 cấu trúc bộ số × 2 hàm = 36 phép đối chiếu `lib/outbox.ts` ↔ `public/sw.js`, E2E kiểm tra Lotto split-day, multi-ticket `won`, định dạng offline Max 3D / Bingo18 / Lotto và xóa sạch cache sau `SIGNED_OUT`).
3. **Nghiệm thu độc lập Vòng 2 (`3922ea7`)**:
   - `r1-reviewer` kiểm tra lại toàn bộ diff, tự chạy `next build` + `next dev` (sửa thử mã nguồn và reload dưới quyền điều khiển của SW để xác nhận bundle mới được tải ngay khi online và rơi về cache an toàn khi offline), xác nhận **`ZERO_DEFECTS_FOUND`** trên toàn bộ phạm vi phê duyệt.
   - Phiên trình duyệt độc lập kiểm tra lại giao diện mobile thực tế trên `http://localhost:3133` (cả chế độ Khách & tài khoản `zintaen@gmail.com` ở trạng thái Read-Only, đăng xuất sạch cuối phiên).

---

## 3. Tổng Hợp Thay Đổi Theo Tệp (`main..fix/mobile-audit-2026-11-14`)

Tổng cộng **16 tệp thay đổi** (`+2.211` / `-163` dòng), bao gồm **12 tệp mã sản phẩm** và **4 tệp kiểm thử**:

- [`lib/app.ts`](../../../lib/app.ts): Thêm `hasOpenTodayTicket(ctx, now)` (kết hợp `pauseUntil` và `getOutboxTickets()`), khử trùng lặp truy vấn đồng thời `loadCtx()` bằng biến promise dùng chung, và lọc vé offline theo đúng chủ sở hữu `cachedTicketsFor(tickets, meId)`.
- [`app/page.tsx`](../../../app/page.tsx): Truyền `effectiveCtx.settings.pauseUntil` vào `slotState` cho `todayRows`; ẩn khối `"Không còn vé nào cần mua lúc này"` khi `open.length > 0` (kể cả `SplitCard`); đánh số `"Đã mua · vé 1/N"` … `"Đã mua · vé N/N"` (và `"vé i/N"` cho vé trúng) khi một kỳ có từ 2 vé trở lên; đồng bộ `saveSoveCache` kể cả khi danh sách vé rỗng.
- [`public/sw.js`](../../../public/sw.js) & [`lib/outbox.ts`](../../../lib/outbox.ts): Bổ sung cache App Shell `vf-shell-v1` cho `/so-ve`, chiến lược network-first kèm fallback offline và tỉa chunk thừa cho `/_next/static/*`, endpoint nội bộ `/__vf-sove` (`mirrorSoveCache` / `clearSoveCache`), cùng trang dự phòng `offlineSovePage` hỗ trợ đầy đủ 7 trò chơi & thoát ký tự chống XSS.
- [`app/so-ve/page.tsx`](../../../app/so-ve/page.tsx) & [`app/ket-qua/mine.tsx`](../../../app/ket-qua/mine.tsx): Đổi nút `+ Ghi vé` sang `.btn.ghost.sm`; hiển thị số lượng vé trực tiếp trên các chip lọc trạng thái (`Tất cả (N)`, `Trúng thưởng (N)`, `Chờ quay (N)`, `Đã có kết quả (N)`); đồng bộ xóa cache khi rỗng hoặc đăng xuất.
- [`app/globals.css`](../../../app/globals.css) & [`app/thiet-lap/page.tsx`](../../../app/thiet-lap/page.tsx): Thêm lớp `.is-end` / `.is-start` cho vạch `.sim__even` để chữ `"hòa vốn"` bám lề phải thay vì tràn khỏi khung; nâng nút `.pwd-toggle` lên `44×44px`; tăng khoảng cách `.fav-picks .chips`; mở rộng media query vùng chạm sang `@media (max-width: 48rem), (pointer: coarse)`; định kiểu `.btn.ghost.jump-check`.
- [`app/shell.tsx`](../../../app/shell.tsx), [`app/ticket-sheet.tsx`](../../../app/ticket-sheet.tsx), [`app/ket-qua/page.tsx`](../../../app/ket-qua/page.tsx), [`app/ket-qua/check.tsx`](../../../app/ket-qua/check.tsx): Nối `todayBadge` với `hasOpenTodayTicket(ctx, now)`; giới hạn `onAuthStateChange` gọi lại `loadCtx()` chỉ cho `SIGNED_IN | SIGNED_OUT | USER_UPDATED` và xóa tức thì mọi kho cache vé khi `SIGNED_OUT`; đưa đoạn lưu ý quyền riêng tư lên trên thanh `.done` dính đáy trong hộp thoại Đăng nhập; bổ sung điều hướng phím mũi tên / `Home` / `End` và `tabpanel` chuẩn WAI-ARIA cho tab Đăng nhập; chỉ gắn `aria-labelledby="ticket-sheet-h"` khi `TicketSheet` đang mở; tách `<Check>` nhận `ctx` từ trang cha `/ket-qua`; đặt `aria-label="Lọc kết quả theo trò chơi"` và gắn lớp `jump-check` cho nút `"✓ Dò vé"`.
- [`lib/app.test.ts`](../../../lib/app.test.ts), [`lib/outbox.test.ts`](../../../lib/outbox.test.ts), [`e2e/mobile_audit_regressions.spec.ts`](../../../e2e/mobile_audit_regressions.spec.ts), [`e2e/roadmap_features.spec.ts`](../../../e2e/roadmap_features.spec.ts): Bổ sung 14 bài unit test mới và 20 kịch bản E2E hồi quy mới (40 lượt chạy trên `phone` + `desktop`), nâng cấp kiểm thử offline `TC-F12-02` và khử độ trễ cố định `200ms` trong `BC-F5-02`.

---

## 4. Danh Sách Phát Hiện Đã Đóng & Bằng Chứng Nghiệm Thu

| Mã | Mô tả ngắn | Trạng thái | Bằng chứng xác minh (Code, Test & Số đo trình duyệt thực tế) |
| :--- | :--- | :---: | :--- |
| **`F-01`** | Chấm đỏ giả trên tab `Hôm nay` khi không còn vé mở bán hoặc đang tạm nghỉ | **ĐÃ ĐÓNG** | Unit tests `hasOpenTodayTicket` trong [`lib/app.test.ts`](../../../lib/app.test.ts); 4 kịch bản E2E đóng băng đồng hồ trong [`e2e/mobile_audit_regressions.spec.ts`](../../../e2e/mobile_audit_regressions.spec.ts) (sau 18:00 khi đã khóa sổ, khi `pauseUntil` đang bật, ngày chia đôi kỳ Lotto 5/35, và ẩn chấm đỏ ngay khi ghi vé vào outbox lúc offline). |
| **`F-02`** | Tải lại `/so-ve` khi mất mạng bị rơi vào trang `"Đang mất mạng"` và làm gãy `TC-F12-02` | **ĐÃ ĐÓNG** | Khi mất mạng và reload `/so-ve`, App Shell `vf-shell-v1` + fallback `/__vf-sove` hiển thị đầy đủ sổ vé và thanh `.offline-banner` (`0` trang lỗi `"Đang mất mạng"`). Kịch bản `[phone] TC-F12-02` chạy lặp **10/10 PASS**; kiểm thử đầy đủ định dạng Max 3D, Bingo18, Lotto 5/35 offline và xóa sạch dữ liệu khi đăng xuất. |
| **`F-03`** | Chữ `"hòa vốn"` trong `Thử chơi 1 năm` (`/thiet-lap`) bị cắt mất `2.29px`–`5.06px` ở `360px` | **ĐÃ ĐÓNG** | Đo trực tiếp tại `360×800` chế độ chữ lớn `AA` (`data-text="lg"`): `.sim` `right = 313.00px`, `.sim__even` có class `sim__even is-end`, nhãn `"hòa vốn"` nằm ở `left = 243.41px` → `right = 293.18px` (cách mép phải **`19.82px`**, `0px` bị xén; ở `320×568` `AA` vẫn nằm gọn bên trong). Xem ảnh [`after-03-thietlap-sim-hoavon-unclipped-360-aa.png`](./evidence/verified-after/after-03-thietlap-sim-hoavon-unclipped-360-aa.png). |
| **`F-04`** | 4 dòng vé lẻ cùng kỳ trên `Hôm nay` đều ghi lặp `"Đã mua 4 vé"` (Quyết định `M2-A`) | **ĐÃ ĐÓNG** | Xác minh trực tiếp trên dữ liệu thật của tài khoản `Stephen` (kỳ `Power 6/55 #01424` ngày `14/11`) tại `360×800`: hiển thị rõ **`"Đã mua · vé 1/4"`**, **`"Đã mua · vé 2/4"`**, **`"Đã mua · vé 3/4"`**, **`"Đã mua · vé 4/4"`**, còn kỳ 1 vé (`Bingo18`, `Max 3D Pro`) giữ nguyên **`"Đã mua"`**. Xem ảnh [`after-04-today-multi-ticket-1-of-4-360.png`](./evidence/verified-after/after-04-today-multi-ticket-1-of-4-360.png). |
| **`F-05`** | Vùng chạm `< 44×44px` ở nút hiện mật khẩu, chip bộ số ruột và màn hình cảm ứng `> 768px` | **ĐÃ ĐÓNG** | Đo trực tiếp trên trình duyệt: `.pwd-toggle` đạt đúng **`44×44px`** (xem [`after-01-auth-modal-44px-and-sticky-done-360.png`](./evidence/verified-after/after-01-auth-modal-44px-and-sticky-done-360.png)); `.fav-picks .chips` đạt khoảng cách tâm dòng `>= 44px`; tại `800×900` với `hasTouch: true` (`pointer: coarse`), nút `AA` đạt `44×44px` trong khi con trỏ chuột desktop `1280×900` giữ nguyên thiết kế gọn `32px`. |
| **`F-06`** | Thứ tự thanh `.done` dính đáy, phím mũi tên tab Đăng nhập & `aria-labelledby` treo trên `TicketSheet` | **ĐÃ ĐÓNG** | Đo tại `360×800`: thanh `.done` là phần tử cuối cùng của form (`doneRect.top = 569.4px > metaRect.bottom = 553.4px`, xem [`after-01-auth-modal-44px-and-sticky-done-360.png`](./evidence/verified-after/after-01-auth-modal-44px-and-sticky-done-360.png)); phím `ArrowRight`/`ArrowLeft`/`Home`/`End` chuyển tab mượt kèm `role="tabpanel"`; `dialog.sheet` khi đóng không còn `aria-labelledby` trỏ tới ID không tồn tại. |
| **`F-07`** | Trùng nhãn ARIA `"Trò chơi"` trên `/ket-qua` & nút `+ Ghi vé` dùng kiểu nút đặc trên `/so-ve` | **ĐÃ ĐÓNG** | Trên `/ket-qua`, nhóm lọc kết quả có `aria-label="Lọc kết quả theo trò chơi"` tách biệt với nhóm `"Trò chơi"` của biểu mẫu Dò vé; trên `/so-ve`, nút `+ Ghi vé` dùng `btn ghost sm` (`0` nút đặc toàn trang, xem [`after-05-sove-ghost-btn-and-chip-counts-360.png`](./evidence/verified-after/after-05-sove-ghost-btn-and-chip-counts-360.png)). |
| **`F-08`** | Gọi lặp `loadCtx()` 2–3 lần đồng thời khi mở trang (16–25 requests Supabase REST) | **ĐÃ ĐÓNG** | Đo mạng thực tế sau sửa trên trình duyệt: `/` giảm từ **18 → 6** requests (**-67%**), `/ket-qua` giảm từ **21 → 6** requests (**-71%**), tương ứng đúng 1 lượt truy vấn duy nhất cho 6 bảng dữ liệu. |
| **`D-01`** | Hiển thị số lượng vé trên chip lọc trạng thái `/so-ve` | **ĐÃ ĐÓNG** | Xác minh trực tiếp với tài khoản `Stephen` tại `360×800`: hiển thị **`Tất cả (48)`**, **`Trúng thưởng (3)`**, **`Chờ quay (0)`**, **`Đã có kết quả (48)`**, giúp biết ngay `Chờ quay (0)` không có vé mà không cần bấm thử. Xem ảnh [`after-05-sove-ghost-btn-and-chip-counts-360.png`](./evidence/verified-after/after-05-sove-ghost-btn-and-chip-counts-360.png). |
| **`D-02`** | Tăng độ nhận diện thị giác cho liên kết nhảy nhanh `"✓ Dò vé"` đầu trang `/ket-qua` | **ĐÃ ĐÓNG** | Áp dụng `.btn.ghost.sm.jump-check` (nền `--color-accent-soft`, viền mảnh `--color-accent`, tương phản chữ **7.26:1** ở chế độ Tối và **6.35:1** ở chế độ Sáng, vượt chuẩn WCAG AA mà vẫn giữ quy tắc `0` nút đặc trên `/ket-qua`). Xem ảnh [`after-02-ketqua-jump-check-390x664.png`](./evidence/verified-after/after-02-ketqua-jump-check-390x664.png). |

---

## 5. Lệnh Kiểm Thử & Kết Quả Thực Tế Trên Nhánh Tích Hợp (`3922ea7`)

Toàn bộ các lệnh kiểm tra chất lượng theo quy chuẩn kho mã (`AGENTS.md`) đã được thực thi trên commit tích hợp `3922ea7`:

| Cổng kiểm tra | Lệnh thực thi | Kết quả |
| :--- | :--- | :--- |
| **Lint & Format (TS + Python)** | `npm run check` (`biome check` + `ruff check crawler`) | **PASS (`exit 0`)** — 106 tệp TS/JS/CSS/JSON sạch lỗi, toàn bộ tệp Python sạch lỗi. |
| **Kiểm tra kiểu tĩnh TypeScript** | `npx tsc --noEmit -p .` | **PASS (`exit 0`)** — `0` lỗi kiểu. |
| **Unit Tests** | `npm test` (`lib/app.test.ts`, `lib/outbox.test.ts`, `lib/ocr.test.ts`) | **PASS `217/217`** (`0` lỗi; tăng từ 203 lên 217 tests; chạy lặp 10 lần liên tiếp ổn định 100%). |
| **Python Crawler Selftests** | `python3 crawler/crawl.py --selftest && python3 crawler/remind.py --selftest && python3 crawler/maintain.py --selftest` | **PASS (`exit 0`)** — Cả 3 trình thu thập/nhắc lịch báo `selftest OK`. |
| **Production Build** | `npm run build` (Next.js 16.2.4 Turbopack) | **PASS (`exit 0`)** — Biên dịch sạch toàn bộ route tĩnh & động. |
| **Full Playwright E2E Suite** | `PLAYWRIGHT_SKIP_BUILD=1 PLAYWRIGHT_PORT=3115 npm run e2e` | **PASS `531 passed, 1 skipped, 0 failed`** (`2.5m` trên cả `phone` Pixel 7 và `desktop`; tăng từ `488/490` trước khi sửa lên `531/532`, sửa dứt điểm test `TC-F12-02` bị fail trước đó). |
| **Kiểm tra chống chập chờn (Flake check)** | `npx playwright test -g "TC-F12-02" --repeat-each=5` & `npx playwright test e2e/mobile_audit_regressions.spec.ts --repeat-each=3` | **PASS `10/10` & `126/126`** (`0` lượt chập chờn). |

---

## 6. Lỗi / Rủi Ro Còn Lại & Giới Hạn Kiểm Chứng

> **Nguyên tắc minh bạch**: Báo cáo này **KHÔNG tuyên bố "không còn lỗi trên toàn bộ ứng dụng"**. Dưới đây là các điểm ngoài phạm vi phê duyệt và các giới hạn môi trường cần lưu ý rõ:

1. **Điểm nhỏ có sẵn ngoài phạm vi đã duyệt (Pre-existing, mức độ Thấp)**:
   - Trên trang `/ket-qua` ở màn hình hẹp `360×800`, chip lọc trò chơi cuối cùng (`"Max 3D Pro"`) xuống dòng sát phía trên thanh mở rộng `<summary>` `"Tìm kỳ khác"`. Do cả hai đều mở rộng vùng chạm ảo `44px` qua pseudo-element `::after`, hai vùng chạm ảo chồng nhau `4px` theo chiều dọc (phần nút nhìn thấy bằng mắt cách nhau rõ ràng và không chồng lấn). Hạng mục này nằm ngoài phạm vi `F-01`–`F-08` nên chưa tự ý chỉnh sửa khoảng cách dọc của khối `.find-draw`.
2. **Rủi ro & giới hạn chưa thể khẳng định bằng Browser Emulation (`R-01` → `R-04`)**:
   - **`R-01` (Camera vật lý & đọc ảnh vé nhiệt thật)**: Quyền tải tệp cục bộ trên origin ngoài bị khóa bởi sandbox kiểm toán; luồng cắt ảnh & OCR đã pass trên E2E local nhưng vẫn cần thử trực tiếp bằng camera sau điện thoại dưới ánh sáng thực tế.
   - **`R-02` (Bàn phím ảo iOS Safari, Dynamic Island & Home Indicator)**: Emulation trên máy tính không tái hiện thanh công cụ bàn phím iOS (`Done` / tự động điền mật khẩu / gợi ý OTP) hay hành vi co giãn `visualViewport` thật của WebKit trên iPhone.
   - **`R-03` (Web Push thực tế sau khi cài PWA ra Màn hình chính)**: Phụ thuộc VAPID server thật và cơ chế cấp quyền thông báo của iOS 16.4+ Standalone PWA / Android Chrome.
   - **`R-04` (Chuyển tiếp ứng dụng `sms:9969?...` & deep link MoMo / Vietlott SMS)**: Phụ thuộc trình gọi tin nhắn và ứng dụng ví cài trên SIM nhà mạng Việt Nam.
3. **Lưu ý khi kiểm tra theo giờ thực tế**:
   - Chấm đỏ trên tab `Hôm nay` (`F-01`) phản ánh **đúng trạng thái thực tế của ngày hiện tại theo giờ Việt Nam (`Asia/Ho_Chi_Minh`)**: nếu kiểm tra vào đầu ngày có lịch quay chưa mua (ví dụ rạng sáng Chủ Nhật `15/11`), chấm đỏ bật sáng là **đúng thiết kế** vì có vé mở bán cần mua; chấm đỏ chỉ tắt sau khi đã ghi hết vé của ngày hôm đó, đã qua giờ khóa sổ `18:00` mà không còn kỳ mở, hoặc đang bật chế độ tạm nghỉ.

---

## 7. Checklist Kiểm Tra Thủ Công Trên Thiết Bị Thật & Sau Khi Deploy

### A. Trước hoặc ngay sau khi được phép Merge & Deploy lên `https://vietlott.cyberskill.world`
- [ ] Kiểm tra `/version` trên `https://vietlott.cyberskill.world` khớp SHA commit mới sau khi deploy.
- [ ] Mở trang `/` và `/ket-qua` với DevTools Network: xác nhận chỉ còn 1 đợt tải dữ liệu (6 requests REST thay vì 18–21 requests).
- [ ] Đăng nhập tài khoản thử nghiệm trên `/so-ve`, chờ trang tải xong (~2 giây để Service Worker lưu App Shell), bật **Chế độ máy bay (Airplane Mode)** và vuốt tải lại trang `/so-ve`: xác nhận sổ vé vẫn hiện đầy đủ kèm dải thông báo đang ngoại tuyến, không hiện trang lỗi `"Đang mất mạng"`.
- [ ] Tắt Chế độ máy bay, bấm **Đăng xuất**, sau đó bật lại Chế độ máy bay và mở `/so-ve`: xác nhận dữ liệu vé cá nhân đã được xóa sạch (chỉ hiện giao diện khách).

### B. Trên điện thoại vật lý thật (iPhone Safari iOS & Android Chrome)
- [ ] **iPhone Safari (`375px` / `390px`, bật cỡ chữ `AA`)**: Mở `/thiet-lap` → mở `"Thử chơi 1 năm"`, xác nhận chữ `"hòa vốn"` hiển thị trọn vẹn không chạm mép phải; mở hộp thoại `Đăng nhập`, chạm nút con mắt hiện mật khẩu bằng ngón cái và kiểm tra khi bàn phím ảo iOS bật lên thì nút `"Đăng nhập"` dính đáy vẫn cuộn và bấm được dễ dàng.
- [ ] **Camera đọc vé (`OcrCropDialog`)**: Mở `/ket-qua` → mục `Dò vé` → bấm biểu tượng máy ảnh, chụp trực tiếp một tờ vé in nhiệt Vietlott thật để kiểm tra lấy nét camera sau, khung cắt ảnh cảm ứng và độ chính xác nhận diện số.
- [ ] **Chia sẻ tin nhắn `9969` (`TicketSheet`)**: Mở một kỳ vé trên `Hôm nay` → bấm gửi SMS đặt vé để kiểm tra cú pháp tin nhắn điền sẵn vào ứng dụng Tin nhắn mặc định trên iOS (`sms:9969&body=...`) và Android (`sms:9969?body=...`).
- [ ] **Web Push trên PWA**: Thêm trang web vào Màn hình chính (Add to Home Screen), bật nhận thông báo trong `/thiet-lap` và kiểm tra thông báo đẩy gửi tới màn hình khóa.
