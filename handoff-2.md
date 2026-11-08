# Handoff 2 — Trang chủ là bảng điều khiển, "Cả nhà", Hội, đăng nhập dạng modal

Đọc trước: `README.md` (quy ước, lệnh, các sai lệch đã ghi), `handoff.md` §0 (bất biến), `design/notes.md` (hệ thiết kế, quy tắc "hallmark"),
`supabase/schema.sql` (nguồn sự thật của DB), `lib/app.ts` (loadCtx, todayRows, ledger), `app/page.tsx`, `app/shell.tsx`, `app/globals.css`.
Ứng dụng đang chạy ở https://cyberskill-vietlott.vercel.app, auto-deploy khi push `main`. Mọi tên bảng/hàm/enum trong Supabase có tiền tố `vietlott_`
(project dùng chung "playground", ref `lvnzcwjxreamelewdwql`; Auth cũng dùng chung với app khác — xem cổng đăng ký `user_metadata.app === 'vietlott'` trong `shell.tsx`).

## 0. Bất biến vẫn giữ nguyên (không thương lượng)
- Không bao giờ hứa hẹn lãi. Mọi chỗ nói về tiền đều kèm hoàn trả kỳ vọng thật; tính năng hội/cộng đồng **không đổi kỳ vọng**, chỉ đổi *phân phối* (nhiều dòng số khác nhau → nhóm dễ trúng *một giải nào đó* hơn, nhưng tổng kỳ vọng y nguyên). Câu này phải xuất hiện ở nơi giới thiệu Hội.
- Không bảng xếp hạng, không "người may mắn nhất", không so sánh lãi/lỗ giữa người với người. Hợp tác, không ganh đua.
- Một kỳ = một bộ số cố định cho mỗi người (SHA-256(salt|game|key|nonce) → mulberry32; `lib/picks.ts`, bit-exact, có test). Không bốc lại, không "chọn số theo hội".
- Chỉ vé bấm "Đã mua" mới tốn tiền; "không chơi" là suy ra, không lưu. Mua/hoàn tác chỉ trước giờ khóa (policy `vietlott_close_at`).
- RLS là ranh giới bảo mật; client chỉ dùng anon key. Vé, thiết lập, quyết toán của ai người đó đọc. Mọi số liệu cộng đồng chỉ qua **hàm SQL `security definer` trả về tổng hợp** (count/sum/union số), không bao giờ trả `owner`, `id` vé hay email.
- Policy RLS dùng dạng initplan `(select auth.uid())` / `(select fn())` — dạng gọi hàm từng dòng từng gây statement timeout.
- Giao diện tiếng Việt, theme sáng mặc định ("Giấy vé") + Dusk tối, token `light-dark()`, màu trò chơi qua `data-game`, số dùng `tabular-nums`, **một** nút filled trên mỗi màn, không chấm trạng thái màu (xem `design/notes.md`). Điện thoại là hạng nhất (tab dưới, bảng gấp thành thẻ ở ≤ 48rem). Kiểm tra ở 375px và ~820px (bảng chưa gấp nhưng bị ép) — hai bề rộng từng lộ lỗi.

## 1. Việc cần làm (bốn ý + hai thay đổi khung)

### 1a. Trang chủ `/` là bảng điều khiển công khai; đăng nhập/đăng ký là modal
- Khách chưa đăng nhập vẫn thấy `/`: hero ngắn (một câu về ngân sách và kỳ vọng thật), dải "Cả nhà", Bảng tin, Bản đồ phủ số, kỳ sắp quay + jackpot hiện tại (đã có trong `summary.jackpots` của `vietlott_sync_runs`). Nút "Đăng nhập" (ghost) ở thanh trên và một CTA filled "Bắt đầu lập kế hoạch" mở modal.
- Người đã đăng nhập thấy đúng bố cục **A**: dải đếm ngược `.next` (giữ) → **băng tổng quan gọn** ngay dưới (một hàng lưới: 3 ô của tôi — tháng này đã mua x/N vé, đã chi, lãi/lỗ lũy kế — và 3 ô "Cả nhà", xem 1b) → các thẻ vé hôm nay (giữ nguyên) → Bảng tin và Bản đồ phủ số (hai cột ở desktop, xếp dọc ở điện thoại) → `.tally` → `.sync`. Việc hằng ngày vẫn cách một ngón tay; không thêm tab (đã đủ 5).
- Modal: dùng `<dialog>` gốc (không thư viện), chứa đúng form Login/Register hiện có trong `shell.tsx` kể cả màn "Chưa đăng ký" (tài khoản Auth dùng chung chưa gắn `app`). Mở từ nút Đăng nhập, từ CTA, và từ **bất kỳ hành động cần đăng nhập** (bấm "Đã mua", vào Sổ vé/Thiết lập…): các trang đó hiện trạng thái rỗng có nút mở modal thay vì thay cả trang bằng form. Đóng bằng Esc/nút; focus trap do `<dialog>` lo; sau khi đăng nhập xong thì đóng và tải lại ctx.
- DB: cho `anon` đọc `vietlott_draws`, `vietlott_draw_sources`, `vietlott_sync_runs` (dữ liệu công khai — thêm policy `to anon` song song policy `authenticated`). Vé, thiết lập, lịch sử, quyết toán **không** mở cho anon.
- `app/manifest.ts` `start_url` vẫn `/`.

### 1b. Băng "Cả nhà" (tổng hợp cộng đồng)
Một hàm `vietlott_community(p_date date)` (security definer, `stable`, grant execute cho anon + authenticated) trả về một jsonb:
- `members` (số tài khoản có `vietlott_settings`), `active_today` (số người có vé `confirmed_at` trong ngày VN đó), `tickets_today`,
- `lines_today`: mỗi trò → số **dòng số khác nhau** đã mua trong các kỳ còn mở hôm nay (hai người mua cùng bộ thì đếm 1; vì bộ số sinh theo salt từng người nên gần như luôn khác nhau — đây là sự thật hợp tác đáng hiển thị: "cả nhà phủ 7 dòng Power tối nay"),
- `spent_total`, `returned_total` (sum stake; sum coalesce(actual_won, prize_after_tax) của quyết toán settled/provisional) → giao diện in "cả nhà đã nhận lại 41,3% số đã chi" bên cạnh kỳ vọng lý thuyết,
- `on_budget`: `{n, of}` — số người có tổng stake tháng này ≤ `budget` trong thiết lập, trên tổng số người có vé tháng này.
Ba ô của băng: "x người mua hôm nay · y vé", "phủ z dòng số tối nay", "nhận lại p% (kỳ vọng 13–57%)"; dòng phụ "giữ ngân sách tháng này: n/of". Khi chưa đủ 2 người, chữ nói thẳng "mới có 1 người chơi" thay vì phần trăm trống. Chỉ `vnDate` (múi giờ VN) trong `lib/schedule.ts` cho ngày.

### 1c. Bảng tin (opt-in) + phản ứng 🎉
- `vietlott_profiles(owner uuid pk default auth.uid() references auth.users on delete cascade, nickname text unique check (length between 2 and 24), share_wins boolean default false, created_at)`. Người dùng đặt biệt danh và bật "Chia sẻ khi trúng" trong Thiết lập (mục mới "Cộng đồng"). RLS: đọc **chỉ qua hàm**; sửa của mình.
- Hàm `vietlott_feed(p_limit int)` (security definer, anon + authenticated): các quyết toán có giải (`prize_after_tax > 0` hoặc `actual_won > 0`) của người `share_wins`, mới nhất trước: `{key, nickname, game, prize_label, amount, at}` với `key = game||':'||draw_id||':'||owner-hash` (hash, không owner). Thêm cả sự kiện hệ thống không cần opt-in: "Kỳ #01587 Mega quay 11/11 — jackpot 15,7 tỷ" (từ `sync_runs`) để bảng tin không trống khi chưa ai trúng.
- `vietlott_reactions(key text, owner uuid default auth.uid(), primary key (key, owner))`: một 🎉 bật/tắt cho người đăng nhập; số lượng trả kèm trong `vietlott_feed`. Không bình luận, không emoji khác (YAGNI).
- Giao diện: danh sách gọn, chip trò `.game`, số tiền `tabular-nums`, nút 🎉 là `.btn ghost sm` có `aria-pressed`.

### 1d. Hội (quỹ chung, chia giải)
- Bảng: `vietlott_pools(id uuid pk default gen_random_uuid(), name text, owner uuid default auth.uid(), invite_code text unique default <8 ký tự ngẫu nhiên>, created_at)`; `vietlott_pool_members(pool_id, owner default auth.uid(), joined_at, primary key (pool_id, owner))`; cột mới `vietlott_tickets.pool_id uuid null references vietlott_pools`.
  RLS: thành viên đọc hội và danh sách thành viên của hội mình; vào hội bằng mã qua hàm `vietlott_join_pool(code)` (security definer, kiểm tra mã rồi insert); rời hội = xóa dòng của mình. `pool_id` của vé chỉ đặt/bỏ **trước giờ khóa** (mở rộng policy "tickets edit" hiện có: `grant update (actual_won, note, pool_id)` + điều kiện `vietlott_close_at`).
  Để thành viên thấy vé góp của nhau: hàm `vietlott_pool_tickets(pool_id)` (security definer, kiểm tra người gọi là thành viên) trả `{nickname|'ẩn danh', game, draw_id, slot_key, numbers, stake, status, prize_after_tax, actual_won}` — **chỉ cho vé có `pool_id` đó**, không lộ vé riêng.
- **Quy tắc chia** (viết đúng câu này trong giao diện): *Trong một kỳ, toàn bộ tiền trúng của các vé đã góp vào hội được gộp lại và chia cho các thành viên có vé góp trong kỳ đó, theo số vé mỗi người góp.* Tính ở client trong `lib/pool.ts` (hàm thuần, có test: 2 người góp 1 và 2 vé, một vé trúng 300.000 → 100.000 / 200.000; không ai góp → không chia). Ứng dụng **chỉ ghi sổ**, tiền do các bạn tự chuyển cho nhau; nói rõ điều đó.
- Giao diện: trong **Sổ vé**, mục "Hội" phía trên bảng: tạo hội (tên) / vào hội (mã) / mã mời để chia sẻ / thành viên / rời. Trên thẻ vé Hôm nay sau khi "Đã mua": nút ghost "Góp vào hội …" (chọn hội nếu > 1), trước giờ khóa có thể bỏ. Trong bảng Sổ vé: cột/thẻ "Hội" và phần nhận của tôi từ hội theo kỳ; `tally` thêm "nhận từ hội". Hội của tôi còn một bảng theo kỳ: vé góp của từng người (qua `vietlott_pool_tickets`), tổng trúng, phần mỗi người.
- Câu bắt buộc ở đầu mục Hội: "Góp vé vào hội không đổi kỳ vọng hoàn trả; chỉ chia đều may rủi: nhóm có nhiều dòng số khác nhau nên hay trúng giải nhỏ hơn, nhưng mỗi lần trúng chia nhỏ hơn."

### 1e. Bản đồ phủ số (tối nay, cả nhà)
- Dữ liệu từ `vietlott_community` (mở rộng `lines_today` kèm `covered`): Power/Mega → tập số 1–55/1–45 xuất hiện trong các vé đã mua cho kỳ còn mở gần nhất; Lotto → 1–35 + ĐB 1–12; Max 3D/3D+/Pro → 10 nhóm trăm (000–099 … 900–999) đếm số vé; Bingo18 → ba loại cược đếm số vé. Chỉ các kỳ **còn mở hôm nay**; không bao giờ trả số kèm người.
- Giao diện: lưới ô nhỏ theo màu trò (`--game-soft` chưa phủ, `--game-fill` đã phủ, chữ `--game-on`), tiêu đề "Tối nay cả nhà phủ 7/55 số Power"; ở điện thoại lưới 11 cột cho Power, 9 cho Mega, 7 cho Lotto. Trang trí có chừng mực: đây là mục cuối trong "Cả nhà", không được đẩy thẻ vé xuống.

## 2. Thứ tự làm việc đề nghị
1. Schema (một file SQL: bảng mới, policy anon, hàm `vietlott_community`, `vietlott_feed`, `vietlott_join_pool`, `vietlott_pool_tickets`, cột `pool_id`) → cập nhật `supabase/schema.sql` **và** áp dụng: `supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f <file>.sql`. Kiểm tra hàm bằng `--linked` query trước khi viết UI.
2. `lib/pool.ts` (chia giải, test), mở rộng `Ctx`/`loadCtx` (profiles, pools, community, feed — gọi song song như hiện tại; `loadCtx` phải chạy được **khi chưa đăng nhập**: chỉ gọi phần công khai).
3. Modal auth trong `shell.tsx` + trang chủ hai trạng thái (khách / đã đăng nhập).
4. Băng Cả nhà → Bảng tin → Bản đồ → Hội (Sổ vé, nút góp trên thẻ, Thiết lập "Cộng đồng").
5. README (ghi mọi sai lệch so với handoff này), `design/notes.md` (mẫu mới: băng tổng quan, modal, lưới phủ số, mục Hội).

## 3. Cách xác minh (bắt buộc trước khi mở PR)
- `npm test` (hiện 13 bài; thêm bài cho `lib/pool.ts` và cho tổng hợp nếu có logic client), `python3 crawler/crawl.py --selftest`, `npx next build`.
- Chạy dev server bằng `.claude/launch.json` cấu hình "web" (cổng 3000) và xem thật trong Browser pane ở 375px, ~820px và desktop, cả hai theme. Khách (chưa đăng nhập): `/` hiện được, không lỗi console, không gọi bảng riêng tư (xem network 401/403).
- Tài khoản thử: tạo bằng Admin API (`POST {SUPABASE_URL}/auth/v1/admin/users` với service key từ `.env.local`, `email_confirm: true`, `user_metadata: {app: 'vietlott'}`), chỉ đăng nhập trên localhost, **xóa sau khi xong** (dòng ở `vietlott_settings*`, `vietlott_tickets`, `vietlott_settlements` theo ticket_id, `vietlott_profiles`, `vietlott_pool*`, rồi `DELETE /auth/v1/admin/users/{id}`). Cần **hai** tài khoản thử để kiểm tra Hội và Cả nhà; kết thúc chỉ còn tài khoản thật của Anh (zintaen@gmail.com) — không đụng tới nó.
- Không in giá trị khóa/mật khẩu vào chat hay commit. `.env.local` đã có `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_*`.
- Cách commit: tác giả là zintaen@gmail.com (đã `git config` trong repo), không dòng attribution. Làm trên nhánh riêng, mở PR vào `main`, nêu trong mô tả PR những gì đã xác minh và những gì chưa.

## 4. Những gì không làm
- Không service worker/offline, không push notification, không bảng xếp hạng, không chat/bình luận, không đổi cách sinh số, không đổi crawler (quyết toán vé vẫn do `crawler/crawl.py`; phần chia hội tính ở client từ `vietlott_settlements`).
- Không thêm thư viện UI; `<dialog>`, CSS grid, `light-dark()` đã đủ. Không thêm tab thứ sáu.
