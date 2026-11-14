# Thiết kế (web app, bản "Giấy vé" v3)

Toàn bộ hệ thống nằm trong `app/globals.css`; không dùng thư viện UI hay Tailwind.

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

## Bản 4: ít thông tin hơn, có chuyển động (11/2026)
- Hôm nay đã đăng nhập: khối `.next` là điểm nhấn duy nhất (sọc màu trò, bộ số, nút filled, đồng hồ `Clock` tới từng giây). Vé kế tiếp không lặp lại trong danh sách "Các kỳ khác". Dưới đó `.mine` (vé tháng có thanh tiến độ, đã chi, lãi/lỗ).
- Thông tin phụ gấp lại bằng `<details class="more">`: "Vì sao bộ số này" trên từng vé, các mục `.fold-sec` Cả nhà, Sổ tháng, Đồng bộ kết quả; lời giải thích dài ở Sổ vé và Kết quả là `.hint`. Câu hoàn trả 13% đến 57% vẫn ở cuối trang Hôm nay và trong hero khách.
- `app/clock.tsx`: mỗi chữ số có key theo giá trị nên chỉ chữ số đổi mới chạy `tick`; `role="timer"` với `aria-label` đọc đủ giờ/phút/giây. Dưới 15 phút đổi sang `--color-warn` (bỏ nhịp nháy cũ).
- Chuyển động: trang vào bằng `rise` có stagger nhỏ, bóng trong `.next` `pop` lần lượt, dấu check "Đã mua" `pop`, thanh tiến độ tween bằng `transform`, `<details>` mở bằng `interpolate-size` (trình duyệt chưa hỗ trợ thì mở tức thì). Tất cả tắt khi `prefers-reduced-motion`.
- Thiết lập: ghi chú dài thành hai `.hint`; Đổi mật khẩu, Đổi email, Sao lưu là `.fold-sec` gấp sẵn. Phương pháp: mỗi trò là một dòng `.methods` (tên trò và nhãn kết luận: tên chiến lược đang dùng hoặc "Ngẫu nhiên"), mở ra mới thấy câu tóm tắt và bảng kiểm định; quy tắc đổi phương pháp gấp. Sổ vé: Hội chỉ hiện một câu, lý do kỳ vọng không đổi nằm chung trong "Quy tắc chia tiền trúng".
- Màn hẹp: trò đang tắt trong bảng Kế hoạch chỉ còn ô chọn và tên; nút chọn trò ở Kết quả nằm một hàng cuộn ngang; cột Nguồn của bảng kết quả chỉ hiện trên máy tính.
- Trang chủ khách: hero hai cột, bên phải là thẻ `.next.hero__draw` với đồng hồ lớn tới kỳ quay gần nhất; "Kỳ sắp quay" (bỏ dòng đã lên hero) ngay dưới, Cả nhà sau.
- "Các kỳ khác" nhóm theo ngày (`.tickets__day`: Hôm nay, Ngày mai, thứ và ngày), trên thẻ chỉ còn giờ quay. Chỉ hiện vé hôm nay và ngày mai; vé từ ngày kia trở đi nằm trong `.fold-sec` "Các ngày sau" (nếu không có vé gần thì hiện thẳng). Dòng kỳ của `.next` ghi "quay 18:00 hôm nay" thay vì ngày tháng năm. Khối `.next` có key theo kỳ nên khi bấm mua, vé kế tiếp hiện ra lại với hiệu ứng; cạnh nút có câu "Mua trong ứng dụng Vietlott, rồi bấm để ghi sổ." Đổi theme thì nền và chữ chuyển màu mượt.
- Kết quả: kỳ mới nhất là thẻ `.next.latest` (bóng lớn; Max 3D in Đặc biệt to, Nhất/Nhì/Ba dạng cuống nhỏ theo hạng), bảng dùng bóng nhỏ `.balls.mini` cho Power, Mega, Lotto, Bingo18; số liệu kho gấp thành một dòng.
- Thanh tab desktop: gạch chân `::after` mở rộng bằng `scaleX`; trên điện thoại biểu tượng tab đang chọn `pop`. Trạng thái đang tải là khối `.loading` cao 220px thay cho dòng chữ trơn.

## Điện thoại (≤ 48rem)
- Tab chuyển thành **thanh dưới cố định** 5 mục có biểu tượng SVG (`.tabs`), chừa `env(safe-area-inset-bottom)`; `.panel` chừa chỗ bằng `--tabbar`. Email ẩn ở thanh trên (có trong title), còn "Đăng xuất" và nút theme.
- Bảng rộng dùng `.scroll.fold`: ở điện thoại mỗi `tr` thành một thẻ, mỗi `td[data-l]` in nhãn cột bên trái và giá trị bên phải; `td.full` là dòng tiêu đề (chip trò + giờ). Ở desktop vẫn là bảng thường.
- `.btn` full chiều rộng, `.btn.sm` và chip thì không.

## Quy tắc Floor (giữ nguyên)
Chỉ dùng token màu; không chấm trạng thái trang trí (chấm trong `.game` là màu nhận diện, luôn đi cùng tên); không chuỗi ngăn bằng dấu chấm giữa; không nhãn tracked-caps; `:focus-visible` rõ; `prefers-reduced-motion` tắt mọi chuyển động ; `overflow-x: clip`; `tabular-nums` cho mọi con số; **một nút filled duy nhất mỗi màn** (`.btn` không `.ghost`: Hôm nay = thẻ kế tiếp, trang chủ của khách = "Bắt đầu lập kế hoạch", Thiết lập = "Lưu thiết lập", modal = "Đăng nhập" hoặc "Đăng ký tài khoản này", trạng thái rỗng của khách = "Đăng nhập hoặc tạo tài khoản"; Sổ vé, Kết quả, Phương pháp không có). Biểu tượng chỉ là SVG inline (`app/icons.tsx`), không emoji, luôn kèm chữ hoặc `aria-label`; ngoại lệ duy nhất là 🎉 trên Bảng tin (handoff 2).

## Handoff 2: trang chủ công khai và "Cả nhà"
- **Modal đăng nhập** `.modal`: `<dialog>` gốc mở bằng `showModal()` (focus trap, Esc, `::backdrop` do trình duyệt lo), chứa nguyên `.auth` cũ, nút đóng `.iconbtn.modal__x`. Mở từ mọi nơi bằng `openAuth()` (`app/hooks.ts`, sự kiện `vf-auth`); tài khoản Auth dùng chung chưa gắn `app` thấy "Chưa đăng ký" ngay trong modal. Trang cần tài khoản dùng `NeedsLogin` (`.section.empty`) thay vì thay cả trang bằng form.
- **Trang chủ khách**: `.hero` (h1 + câu ngân sách và hoàn trả thật + CTA filled), băng Cả nhà, `.duo` (Bảng tin | Bản đồ), "Kỳ sắp quay" dùng lại `.sync`.
- **Băng tổng quan** `.band`: một hàng lưới ngay dưới `.next`, hai nhóm `.band__group` (Của tôi, Cả nhà) mỗi nhóm 3 ô `.band__item` (`.band__v` số, `.band__l` nhãn), dòng phụ `.band__foot`; hai nhóm cạnh nhau khi đủ 2 × 26rem, xếp dọc khi hẹp hơn. Dưới 2 người chơi, ô tỷ lệ nhận lại nói thẳng "Mới có 1 người chơi".
- **`.duo`**: Bảng tin và Bản đồ hai cột khi đủ 2 × 24rem, xếp dọc ở ~820px và điện thoại.
- **Bảng tin** `.feed`: mỗi dòng chip `.game` + câu, số tiền `tabular-nums`, nút `.btn.ghost.sm.cheer` có `aria-pressed` và `aria-label` "Chúc mừng, n lượt" (bật: nền `--color-accent-soft`).
- **Lưới phủ số** `.cover__grid`: ô nhỏ `--game-soft` chưa phủ, `--game-fill` + `--game-on` đã phủ, chữ ẩn "đã phủ/chưa phủ" cho trình đọc màn hình; số cột qua `--cols` (Power 11, Mega 9, Lotto 7 + ĐB 6, Max 3D 5 nhóm trăm có số đếm, Bingo18 6). Là mục cuối của "Cả nhà", nằm dưới các thẻ vé.
- **Hội** (Sổ vé, `.pool`): câu bắt buộc về kỳ vọng và quy tắc chia ở đầu mục, mã mời `.code` (chọn cả bằng một chạm), danh sách thành viên theo biệt danh, bảng theo kỳ `.scroll.fold` (vé góp, tổng trúng, phần mỗi người); tạo/vào hội là hai form ghost. Trên thẻ vé đã mua: "Góp vào hội …" ghost (một hội: nút; nhiều hội: `select.input.sm`), sau khi góp hiện trạng thái kèm biểu tượng `users` và "Bỏ góp" trước giờ khóa.
- **Điện thoại nhỏ (≤ 22,5rem / 360px)**: wordmark chỉ còn biểu tượng (tên vẫn có cho trình đọc màn hình) để nút Đăng nhập/Đăng xuất và nút theme vừa một hàng; trong bảng gấp, ô nhiều dòng (`.stack-sm`, bảng Hội) đặt nhãn lên dòng riêng, input co lại cạnh nhãn dài thay vì đẩy bảng tràn; số tiền dùng khoảng trắng không ngắt trước "đ". Đã quét tràn ngang mọi trang ở 320, 375 và 820px (khách và đã đăng nhập).

## Bản 5: dễ hiểu cho người không rành kỹ thuật (11/2026)
- Tab: Hôm nay, Kết quả (Vé của tôi + kết quả kỳ quay; Sổ vé gộp vào đây, `/so-ve` chuyển hướng), Hội (tab riêng), Phương pháp, Thiết lập.
- Hoàn trả nói bằng tiền thay vì %: "mỗi 10.000 đ trả lại trung bình … đ".
- Hôm nay: kỳ bị bỏ qua là thẻ một dòng `.ticket.is-skip` (tên trò, kỳ, nhãn "Không mua", lý do), không bộ số, không cột bên. Cạnh "Đã mua" có ô "Trả qua MoMo (+3%)".
- Thiết lập: trình hướng dẫn `.steps` (câu hỏi đánh số `.step__n`, chip không chấm màu `.chips.plain`, thẻ lựa chọn `.choice`), bảng "ngân sách đi đâu" `.budget`, một nút filled "Áp dụng kế hoạch"; Thông báo và nhắc lịch là mục riêng với nút ghost "Lưu".
- Phương pháp: câu trả lời thẳng ở đầu trang, biểu đồ thanh `.bars` (tiền trả lại mỗi 10.000 đ), bốn thẻ `.cards` "Ứng dụng làm gì", "Những cách không có tác dụng"; bảng kiểm định gấp ở cuối.
- Kết quả: cột Nhận là chữ, nút "Sửa" chỉ ở vé trúng; bỏ form nhập kết quả tay.

## Bản 6: tương tác và hình ảnh thay cho chữ (11/2026)
- Tab Hôm nay thành **Lịch chơi**: vé cần mua tiếp theo ở trên, lịch tháng `.cal` (7 cột, mỗi ngày một chấm `.dot` mỗi trò: vòng = cần mua, đặc = đã mua, xám = bỏ lỡ; sao = ngày Lotto chia giải; ‹ › đổi tháng), vòng tiến độ `.ring` (đã mua/kế hoạch) cùng đã chi, đã nhận; bấm một ngày để xem `.dayrow` của ngày đó.
- Mua một chạm: "Đã mua" dùng mặc định; nút `sliders` mở `.buy__opts` (mệnh giá dạng `.seg`, cách trả "MoMo +3%" | "Cách khác" + phí đ, số tự chọn, ghi chú).
- Bỏ Hội hoàn toàn (tab, góp vé, cột Hội).
- Phương pháp: thẻ có số lớn `.cards__big`, thanh tiến độ jackpot `.meter` (hiện tại / cần), cách không tác dụng là chip gạch ngang `.nope`.
- Thiết lập: kiểu chơi có chấm màu các trò và một con số lớn; trò mua được là chip `.reach` kèm số kỳ.

## Bản 7: soát lại theo người dùng phổ thông (11/2026)
- Nút mua là "Tôi đã mua" (hành động, không phải trạng thái); chỉ hiện cho hôm nay và ngày mai, ngày sau có liên kết "Tôi đã mua trước". Mỗi vé có "Cách mua vé này" (mở ứng dụng nào, bấm gì, số nào). Bingo18 ghi số kỳ ngay cạnh giờ quay.
- Tài khoản chưa có vé và trang khách: thẻ "Bắt đầu trong 3 bước" / "Cách dùng" (`.steps3`). Tài khoản mới bắt đầu với kế hoạch gợi ý "Ít lỗ nhất".
- Lịch chơi trên máy tính: lịch và ngày đang chọn đặt cạnh nhau (`.plan2`), ô lịch vuông hơn, chấm 11px, vòng tiến độ có nhãn.
- Thiết lập: trò chơi là danh sách công tắc `.gamerow` (số vé tới cuối tháng, thanh tiền trả lại mỗi 10.000 đ, đầy = hòa vốn); số vé tối đa và vé ngày chia giải nằm trong "Tùy chỉnh thêm".
- Kết quả: Vé của tôi là thẻ gọn `.tk` (trò, giờ, kỳ, nhãn kết quả, bộ số, chi và nhận); kỳ không chơi gộp một dòng gấp.
- Phương pháp: 4 thẻ cùng cấu trúc (tiêu đề, một hình hoặc con số, một dòng), lưới 2×2.
- Bỏ thuật ngữ còn sót: "hoàn trả", "dòng số", "phủ", "tài khoản" → "trả lại", "bộ số", "đã chọn", "người dùng".

## Bản 8: chữ nghĩa dễ hiểu (11/2026)
- Kiểu chơi: "Ít lỗ nhất", "Trúng nhỏ đều", "Săn jackpot", mỗi kiểu một câu nói rõ sẽ mua gì; con số luôn viết "Bỏ 10.000 đ, nhận lại trung bình … đ".
- Mọi con số có nhãn ("30 kỳ", "22 vé", "nhận lại 5.690 đ"); bảng ngân sách: vé sẽ mua, để dành cho ngày chia giải, còn dư không phải tiêu, tổng tối đa.
- "Khóa bán" thành "Hạn mua"; vé lỡ là "Bỏ lỡ"; ghi chú "Vì sao bộ số này" bằng lời thường; bỏ ".ics", ".json", "Sổ vé", "hệ thống đăng nhập dùng chung"; thống nhất dùng "ứng dụng".

## Bản 9: Lịch chơi gọn, Phương pháp dễ đọc (11/2026)
- Lịch chơi: một dòng tóm tắt tháng (đã mua x/y vé, thanh mảnh, đã chi, đã nhận) `.summary`; dải 2 tuần `.strip` (nút ngày nhỏ, chấm theo trò, cuộn ngang trên điện thoại); vé của ngày đang chọn; lịch cả tháng gấp trong "Xem cả tháng". Bỏ vòng tròn lớn và bố cục hai cột.
- Phương pháp: lời thường ("xổ số là may rủi", "chọn bừa", "11 / 100 số trúng có đuôi 6", "đang 15,7 tỷ, cần 46 tỷ"); phần số liệu chi tiết đổi nhãn (Cách chọn, Số lần thử, Chọn bừa, Độ lệch z, có tác dụng / chưa chắc / như chọn bừa); tên các cách chọn số trong lib/methods.ts bằng lời thường.

## Bản 10: gọn và hết "giọng máy" (11/2026)
Áp cho mọi màn hình. Khi luật này trái với các bản trước thì luật này thắng. Không xóa tính năng nào.

### Bố cục
- Mỗi màn hình một việc chính, và việc đó phải thấy được trong màn hình đầu ở 390×664.
- Một lớp thẻ: trong `.section` không lồng thêm thẻ có viền; tách các mục bằng khoảng trắng hoặc một đường kẻ.
- Mỗi mục (vé, kỳ quay, trò chơi) chỉ hiện nội dung, một nút chính và nhiều nhất một nút phụ. Mọi thao tác khác (sao chép, đọc to, gợi ý khác, mở ví, đổi số, cách mua, vì sao, chia nhóm, khoe, pháo hoa, gửi ảnh, xuất tệp) nằm trong một mục gấp "Thêm" (`details.more`), không thêm thư viện.
- Một thông tin chỉ hiện một lần trên một màn hình.
- Đồng hồ đếm ngược chỉ dùng cho một mục kế tiếp duy nhất trên màn hình; các mục khác ghi giờ.
- Vẫn giữ: một nút filled mỗi màn, vùng chạm 44px, không tràn ngang ở 320px.

### Hình
- Nút: filled cho việc chính, ghost cho việc phụ, còn lại là chữ gạch chân. Không xếp quá hai nút ghost cạnh nhau.
- Màu chỉ dùng cho tên trò (`.game`, bóng) và màu nhấn. Trạng thái viết bằng chữ thường kèm biểu tượng; nhãn màu `.tag` chỉ còn cho "Chờ quay" và "Trúng".
- Không nền chuyển màu, không hiệu ứng trang trí trên mặt thẻ.

### Chữ
- Tiêu đề là cụm danh từ tối đa 4 từ; không "/", "&", ngoặc đơn, dấu hai chấm. `h1` trùng tên tab: Hôm nay, Sổ vé, Kết quả, Kế hoạch.
- Dưới tiêu đề nhiều nhất một câu (khoảng 90 ký tự), và chỉ khi câu đó cho người dùng biết phải làm gì. Không câu kể tính năng.
- Nút là động từ kèm đối tượng, 1 đến 3 từ: "Ghi vé", "Dò vé", "Tôi đã mua", "Lưu".
- Không dấu chấm than, không gạch ngang dài, không in đậm giữa câu trừ con số và số tiền, không "(không bắt buộc)".
- Cảnh báo tối đa hai câu ngắn: việc cần làm trước, lý do sau.
- Một ý một cách gọi: "nhận lại khoảng … đ" (cho mỗi 10.000 đ bỏ ra), "kỳ", "vé", "bộ số", "ứng dụng". Cấm trên mặt chính: kỳ vọng, trung vị, hoàn trả, tỷ lệ %, P5–P95, tái hiện, kiểm định, "10k", "TB". Các từ này chỉ được nằm trong mục gấp "Số liệu chi tiết" của trang Phương pháp.
- Ví dụ minh họa không bịa người hay tiền trúng lớn; ghi rõ "Ví dụ".
