# Thiết kế (web app, bản "Giấy vé" v3)

Toàn bộ hệ thống nằm trong `app/globals.css`; không dùng thư viện UI hay Tailwind. Bản Dusk cũ (`tokens.css`, `base.css`, `reference/template.html`) chỉ còn là tham khảo lịch sử.

## Theme
- **Sáng là mặc định** (giấy ấm, mực xanh đen), **tối là Dusk** (slate, periwinkle) được giữ và tinh chỉnh. Theme theo `prefers-color-scheme`; nút ở thanh trên (`app/theme.tsx`) ghi `localStorage.theme = light|dark` và đặt `html[data-theme]`. `app/layout.tsx` chèn script `beforeInteractive` đọc lại giá trị đó trước khi vẽ nên không nháy sai theme.
- Mỗi màu là **một token viết một lần** bằng `light-dark(sáng, tối)`; `color-scheme: light dark` trên `:root`, `html[data-theme=light|dark]` ép một phía. Vì vậy input, checkbox, date/time picker của trình duyệt cũng đổi theo.
- Bảng token (`:root`):
  - Mặt: `--color-paper`, `--color-paper-2`, `--color-paper-3` (nền và nền phụ), `--color-card` (thẻ vé, section, input), `--color-rule` (kẻ), `--color-shade` (màu bóng, dùng trong `--shadow-card`).
  - Mực: `--color-ink`, `--color-ink-2`, `--color-muted` (chữ phụ, vẫn ≥ 7:1 trên paper).
  - Hành động duy nhất: `--color-accent` (indigo), `--color-accent-ink`, `--color-accent-hi` (hover), `--color-accent-soft` (nền tab đang chọn), `--color-focus`.
  - Đếm ngược và cảnh báo: `--color-warn` (apricot) + `--color-warn-soft`; lỗi `--color-error` + `-soft`; đã xong `--color-success` + `-soft`.
- **Màu nhận diện trò chơi** qua thuộc tính `data-game` trên thẻ bao (li, tr, section, chip): `power655` đỏ (hue 18), `mega645` cam (45), `lotto535` xanh dương (252), họ `max3d`/`max3dplus`/`max3dpro` xanh lá (152), `bingo18` hồng tím (335). Từ `--g-h`/`--g-c` suy ra `--game-fill` (bóng, sọc thẻ, chấm chip), `--game-on` (chữ trên bóng: trắng ở sáng, mực tối ở tối), `--game-text` (chữ màu trên nền), `--game-soft` (nền chip, stub), `--game-line` (viền stub). Sáng: fill L 49% để chữ trắng đạt AA; tối: fill L 79% với chữ tối. Đo được ≥ 6,2:1 ở sáng và ≥ 8,3:1 ở tối cho mọi cặp.

## Mô típ vé và bóng
- `.ticket`: thẻ trắng có sọc màu trò ở mép trái (`::before`), phần đếm ngược và nút tách bằng đường **đục lỗ** (kẻ đứt). Trạng thái: `.is-next` (viền accent 2px, nút filled), `.is-done` (nền xanh nhạt, bóng mờ 80%, dòng "Đã mua hh:mm" có dấu check), `.is-closed` (nền paper-2, không bóng đổ), `.is-off` (kỳ được thả do ngưỡng jackpot).
- `.ball`: bóng tròn 42px tô màu trò, chữ Wix Madefor Display 700 tabular; `.ball.special`: bóng viền cho số đặc biệt Lotto, nhãn "ĐB" nhỏ; `.stub`: cuống vé chữ nhật có sọc trái cho số Max 3D; Bingo18 là một bóng + chú thích "cược “1 số”".
- `.game`: chip tên trò có chấm tròn màu trò (đây là **tên** có màu, không phải chấm trạng thái).

## Bố cục Hôm nay
- Đầu trang: h1 + ngày, câu bất biến về hoàn trả (13% đến 57%, "không có cơ sở để kỳ vọng có lãi"), rồi cảnh báo crawler dừng (nếu có) **ở ngay trên cùng** để thấy lúc 17:30.
- Dải `.next`: đếm ngược lớn tới kỳ mở kế tiếp, tên trò, số vé cần mua và đã mua, hướng dẫn một câu. Khi không còn kỳ mở: dấu check và "Đã mua n vé".
- Danh sách `.tickets` xếp theo giờ khóa. Mỗi dòng vẫn in câu hoàn trả kỳ vọng. Chỉ thẻ `.is-next` có nút filled "Đã mua vé này"; các thẻ mở khác dùng nút ghost cùng nhãn (vẫn mua được theo bất kỳ thứ tự nào). Sau giờ khóa: "Hết hạn, không chơi kỳ này" (không nút).
- Tổng tháng `.tally` 2 cột ở điện thoại; đồng bộ `.sync` là chip trò + chữ.

## Điện thoại (≤ 48rem)
- Tab chuyển thành **thanh dưới cố định** 5 mục có biểu tượng SVG (`.tabs`), chừa `env(safe-area-inset-bottom)`; `.panel` chừa chỗ bằng `--tabbar`. Email ẩn ở thanh trên (có trong title), còn "Đăng xuất" và nút theme.
- Bảng rộng dùng `.scroll.fold`: ở điện thoại mỗi `tr` thành một thẻ, mỗi `td[data-l]` in nhãn cột bên trái và giá trị bên phải; `td.full` là dòng tiêu đề (chip trò + giờ). Ở desktop vẫn là bảng thường.
- `.btn` full chiều rộng, `.btn.sm` và chip thì không.

## Quy tắc Floor (giữ nguyên)
Chỉ dùng token màu; không chấm trạng thái trang trí (chấm trong `.game` là màu nhận diện, luôn đi cùng tên); không chuỗi ngăn bằng dấu chấm giữa; không nhãn tracked-caps; `:focus-visible` rõ; `prefers-reduced-motion` tắt mọi chuyển động (kể cả nhịp nháy `.count.is-soon` dưới 15 phút); `overflow-x: clip`; `tabular-nums` cho mọi con số; **một nút filled duy nhất mỗi màn** (`.btn` không `.ghost`: Hôm nay = thẻ kế tiếp, Thiết lập = "Lưu thiết lập", Đăng nhập = "Đăng nhập"; Sổ vé, Kết quả, Phương pháp không có). Biểu tượng chỉ là SVG inline (`app/icons.tsx`), không emoji, luôn kèm chữ hoặc `aria-label`.
