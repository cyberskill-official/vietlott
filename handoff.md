# Vietlott Fortune — Handoff cho Claude Code

Mục tiêu: dựng lại "Vietlott Fortune" (hiện là artifact tại https://claude.ai/artifact/DxshBoQVg1ttG8yUoU6EoS) thành web app cá nhân chạy lâu dài trên **Vercel (Next.js) + Supabase (Postgres) + GitHub Actions (crawler)**, chi phí ~0 đ/tháng, cho **một người dùng** chơi Vietlott theo ngân sách cố định (mặc định 1.000.000 đ/tháng), với mọi việc tự động trừ hành động "Đã mua vé".

Ngôn ngữ giao diện: tiếng Việt. Mã nguồn, tên bảng, biến: tiếng Anh. Giờ: luôn Asia/Ho_Chi_Minh (+07:00, không DST).

---

## 0. Bất biến (không được vi phạm dù yêu cầu sau này có thay đổi)
1. **Không tự điền kết quả.** Một kỳ chỉ tồn tại khi có nguồn; `verified` chỉ khi ≥ 2 nguồn độc lập khớp; mâu thuẫn → `conflict` và không dùng để tính vé.
2. **Chỉ vé đã xác nhận mua mới tính chi phí.** Kỳ trong kế hoạch mà không bấm "Đã mua" trước giờ khóa → hiển thị "không chơi", chi phí 0, **không tạo gợi ý thay thế**. Trạng thái này được suy ra từ thời gian, không lưu.
3. **Một lựa chọn cho mỗi kỳ, cố định.** Bộ số sinh từ SHA-256(salt|game|key|nonce) (mục 4.1); không có nút bốc lại. Email, trang web và crawler phải cho ra cùng bộ số (test vectors trong `reference/test_vectors.json`).
4. **Không hứa lãi.** Mọi màn hình gợi ý in hoàn trả kỳ vọng của vé (13% đến 57%) và câu "không có cơ sở để kỳ vọng có lãi". Tín hiệu thống kê chỉ được dùng theo quy tắc đăng ký trước ở mục 4.4.
5. **Jackpot và kỳ chia giải Lotto không tính từ bảng cố định**: `prize_rule = null`, người dùng nhập `actual_won`.

---

## 1. Kiến trúc đích
```
GitHub Actions (cron 19:17 / 21:47 / 07:23 ICT)        Supabase (Postgres, RLS)             Vercel (Next.js)
  crawler/crawl.py                                     draws, draw_sources, tickets,        /  Hôm nay (kế hoạch, bộ số, đếm ngược, Đã mua)
  - tải 3 kho cào vietlott.vn  ─────────────────────►  settlements, settings, sync_runs  ◄── /so-ve, /ket-qua, /phuong-phap, /thiet-lap
  - đối chiếu, upsert, quyết toán vé                   (service key chỉ trong CI;           (anon key + Supabase Auth, 1 user)
  - email động qua Resend (tùy chọn)                    anon key + RLS trong trình duyệt)
Google Calendar: sự kiện lặp 17:30 hằng ngày (nhắc email + popup) — độc lập với app.
```
Lý do (đã nghiên cứu, chi tiết `research/findings.md`): vietlott.vn chặn IP ngoài VN và bot → không cào trực tiếp từ CI; trang artifact của claude.ai không mở được kết nối mạng và DB của nó chỉ ghi được từ trang hoặc từ Claude; Bingo18 sinh ~58.000 kỳ/năm, Postgres chứa cả 7 trò ≈10 MB/năm (gói Free 500 MB).

Giới hạn gói miễn phí phải nhớ: Supabase Free **tạm dừng sau 7 ngày không hoạt động** (crawler ghi `sync_runs` mỗi ngày là đủ); GitHub Actions cron có thể trễ vài phút đến hàng chục phút (tránh phút 0, dùng 3 lần chạy/ngày); Vercel Hobby chỉ dùng cá nhân, Cron cũ tối đa 1 lần/ngày nên **không** đặt crawler ở Vercel; Resend Free 100 email/ngày.

---

## 2. Nội dung gói
```
handoff.md                      ← tệp này
data/*.csv, data/README.md      ← lịch sử 6 trò kèm status/sources (seed cho Supabase); Max 3D+ dùng max3d.csv
supabase/schema.sql             ← bảng, enum, RLS (đã viết tay, chưa chạy trên Supabase thật → chạy và sửa lỗi cú pháp nếu có)
crawler/crawl.py, requirements.txt, .github/workflows/crawl.yml ← crawler đã chạy thử dry-run với kho thật và selftest offline OK
reference/picks_reference.py|.js, test_vectors.json ← thuật toán bộ số, PHẢI port đúng từng bit
reference/engine.js, ui.js, template.html, artifact-index.html ← bản artifact v3 (lịch, giải thưởng, quyết toán, planner, UI)
reference/fortune_daily.py      ← tác vụ hằng ngày (đối chiếu + bộ số + quyết toán + email) dùng cho Claude scheduled task
reference/vietlott_backtest.py, build_snapshot.py ← kiểm định walk-forward và hợp nhất nguồn (Python)
design/tokens.css, base.css, notes.md ← theme Dusk (hallmark) + nguyên tắc giao diện
research/findings.md, backtest_summary_2026-11-07.json ← sự kiện đã xác minh, RTP, kết quả kiểm định
artifact-export/settings.json, updates/*.json, meta_sync.json ← trạng thái hiện tại của artifact (chưa có vé nào)
docs/scheduled_task_prompt.md   ← tùy chọn: tác vụ định kỳ của Claude gửi bản tin sáng
```

---

## 3. Luật chơi đã mã hóa (chi tiết số tiền trong `research/findings.md` và `reference/engine.js` → `GAMES`)
| game | Quay (ICT) | Khóa bán | Vé 10.000 đ | Dữ liệu |
|---|---|---|---|---|
| power655 | T3 T5 T7 18:00 | 17:45 | 6 số 01–55, kết quả 6 số + số đặc biệt | riêng |
| mega645 | T4 T6 CN 18:00 | 17:45 | 6 số 01–45 | riêng |
| lotto535 | hằng ngày 13:00 và 21:00 | 12:30 / 20:30 | 5 số 01–35 + ĐB 01–12; kỳ lẻ 13:00, kỳ chẵn 21:00 | riêng |
| max3d | T2 T4 T6 18:00 | 17:45 | 1 bộ 3 chữ số | riêng (20 số/kỳ: ĐB 2, Nhất 4, Nhì 6, Ba 8) |
| max3dplus | như max3d | 17:45 | 2 bộ 3 chữ số | **dùng draws của max3d** |
| max3dpro | T3 T5 T7 18:00 | 17:45 | 2 bộ 3 chữ số A, B (thứ tự quan trọng ở giải ĐB) | riêng |
| bingo18 | 06:06 → 21:54, 6 phút/kỳ, 159 kỳ/ngày | ngay trước kỳ | cược "1 số" (1–6) | riêng; ID kỳ ước lượng từ mốc #194944 = 06:06 ngày 07/11/2026 (đã kiểm trên MoMo 09/11: #195384 quay 18:18) |

Giờ khóa 17:45 là quy định kênh Vietlott SMS; ứng dụng ngân hàng/ví được giả định giống. Phiên mua mặc định 17:30.

---

## 4. Thuật toán (port từ `reference/`, có test)
### 4.1 Bộ số xác định (bắt buộc giống hệt)
`seed = uint32 big-endian của 4 byte đầu SHA-256("{salt}|{game}|{key}|{nonce}")` → `mulberry32(seed)` → `sampleK` (Fisher–Yates bán phần trên [1..N], lấy k số, sắp xếp).
- key: `YYYY-MM-DD` (một kỳ/ngày), `YYYY-MM-DDT21` hoặc `T13` (Lotto), ID kỳ dạng chuỗi (Bingo18).
- power655/mega645: 6 số; tăng nonce đến khi bộ số không "phổ biến" (toàn ≤31, ≥4 số liên tiếp, cấp số cộng) nếu `avoid_popular`.
- lotto535: một luồng rng: 5 số rồi `special = 1 + floor(rng*12)`.
- max3d: `mk()` = 2 chữ số từ rng + (chữ số hàng đơn vị nóng nếu tín hiệu đang bật, ngược lại chữ số thứ 3 từ rng). max3dplus/max3dpro: hai số `a`, `b`, `b` khác `a`.
- bingo18: `1 + floor(rng*6)`.
Test vectors (salt `VF-2026`): seed(power655|2026-11-07|0)=1048845609; power655 2026-11-07 → 26 28 33 41 46 49; mega645 2026-11-08 → 01 09 19 24 27 43; lotto535 2026-11-09T21 → 07 18 20 23 29 + ĐB 10; max3d 2026-11-09 → 513 (không tín hiệu) / 516 (đuôi 6); max3dpro 2026-11-10 (đuôi 6) → 156, 036; bingo18 195219 → 5.

### 4.2 Kế hoạch mua theo ngân sách (`reference/ui.js` → `eligibleSlots`, `monthPlan`, `pickEven`)
- Tham số: `budget` (đ), `buy_time` (mặc định 17:30), `plan[game] = {on, target|null}`, giá vé 10.000 đ.
- Kỳ "mua được" = kỳ trong tháng có giờ khóa ≥ buy_time + 2 phút (ở phiên mua duy nhất trong ngày). Với 17:30: mọi kỳ 18:00, Lotto 21:00 (khóa 20:30), Bingo18 kỳ đầu tiên quay sau buy_time + 3 phút (17:36).
- Phân bổ theo thứ tự ưu tiên hoàn trả `['bingo18','max3d','max3dpro','power655','mega645','lotto535','max3dplus']`: mỗi trò lấy `min(target hoặc toàn bộ kỳ mua được, còn lại)`; trò bị cắt ngân sách thì chọn kỳ **chia đều** (`index = floor((i+0.5)*E/n)`).
- Mặc định 1.000.000 đ, tháng 11/2026: Bingo18 30, Max 3D 13, Max 3D Pro 12, Power 12, Mega 13, Lotto 5/35 20 (của 30), Max 3D+ tắt → 100 vé; kỳ vọng mất ≈ 623.000 đ (chưa kể jackpot).
- Màn hình Hôm nay chỉ hiện kỳ trong kế hoạch (kỳ tiếp theo của mỗi trò, xếp theo giờ khóa). Kỳ không trong kế hoạch không hiện, không tính "không chơi".

### 4.3 Quyết toán và thuế (`crawler/crawl.py` → `settle`, đã có selftest)
Vé ↔ kỳ đối chiếu theo **ngày + giờ quay** (không theo ID dự kiến, vì nghỉ lễ làm ID lệch); Bingo18 theo ID. Trạng thái vé: `open` (chưa quay) → `unverified` (đã quay, chưa có kết quả) / `provisional` (1 nguồn) / `settled` (≥2 nguồn) / `conflict`. Thuế: 10% phần vượt 20.000.000 đ mỗi vé (từ 1/7/2026, Luật 109/2025/QH15; trước đó 10.000.000 đ); `actual_won` do người dùng nhập luôn thắng thế.

### 4.4 Phương pháp và tín hiệu (`reference/engine.js` → `evalLotto`, `evalMax3dFamily`, `evalBingo`)
Mọi chiến lược chấm walk-forward (kỳ t chỉ dùng kỳ < t) so với mốc ngẫu nhiên; **dùng tín hiệu khi z ≥ 3,3, đủ mẫu (Power/Mega/Lotto ≥ 300 kỳ; chữ số Max 3D ≥ 3.000 số; Bingo18 ≥ 2.000 kỳ) và dương ở cả hai nửa**; nửa sau chuyển âm hoặc z tụt dưới ngưỡng → tự quay về ngẫu nhiên. Tín hiệu duy nhất đang bật: chữ số hàng đơn vị 6 ở họ Max 3D (z 3D Pro 3,43; gộp 4,30; Max 3D "yếu"). Tính lại sau mỗi kỳ xác minh (có thể tính trong crawler và lưu `sync_runs.summary.signal`, UI chỉ đọc).

### 4.5 Đồng bộ
Kỳ "đã quay mà chưa có kết quả" = kỳ theo lịch có draw_at ≤ now mà không có dòng `draws` khả dụng (xem `dueMissing`). Hiển thị bằng chữ: "đủ đến kỳ #…", "n kỳ đã quay chưa có kết quả", "m kỳ nguồn mâu thuẫn".

---

## 5. Supabase
Chạy `supabase/schema.sql`. Seed từ `data/*.csv` (viết `crawler/seed.py`: CSV → `draws` + `draw_sources`, numbers theo định dạng trong schema). Chỉ sau khi seed mới chạy crawler (crawler lấy kỳ > max(draw_id) và đọc lại 60 kỳ cuối để nâng `single` → `verified`). Auth: một tài khoản email; RLS như trong schema. Service-role key chỉ nằm trong GitHub Secrets.

## 6. Crawler (GitHub Actions)
`crawler/crawl.py` đã: tải 3 kho, kiểm tra hợp lệ (bỏ dòng hỏng như kỳ Power #944 trong kho gốc), đối chiếu, upsert `draws`/`draw_sources`, quyết toán `tickets` → `settlements`, ghi `sync_runs`. Việc còn lại: (a) `seed.py`; (b) thêm nguồn HTML độc lập thứ ba (xskt.com.vn hoặc minhchinh.com) cho Lotto/Max 3D Pro/Bingo18 vì thanhnhu chỉ có Power/Mega; (c) email động qua Resend khi: có vé trúng, kỳ Lotto chia giải sắp tới (jackpot > 12 tỷ), hoặc sau 2 lần chạy vẫn "chưa có kết quả"; (d) lưu `prizes`/`jackpot` thực tế nếu tìm được nguồn (vietlott.vn chỉ đọc được từ IP Việt Nam → tùy chọn self-hosted runner).

## 7. Web app (Next.js trên Vercel)
Trang `/` (Hôm nay) là màn hình duy nhất cần dùng hằng ngày: danh sách kỳ trong kế hoạch, bộ số, đếm ngược (cập nhật mỗi giây), nút "Đã mua vé này" → insert `tickets` (`id = game_key`, `confirmed_at = now`), "Hoàn tác" trước giờ khóa. Sau giờ khóa không sửa được. Các tab khác và quy tắc giao diện: `design/notes.md`. Dùng theme Dusk (`design/tokens.css`), font Wix Madefor, chữ số tabular, không chấm trạng thái, một nút filled mỗi màn. Tham khảo bố cục trong `reference/template.html`; logic trong `reference/ui.js` (planner, derivePick, ledger) có thể port gần nguyên văn sang TypeScript.

## 8. Nhắc nhở
- Lịch: sự kiện Google Calendar lặp hằng ngày 17:30–17:45 "Mua vé Vietlott (xem Vietlott Fortune)" với nhắc email + popup trước 15 phút trên lịch anh.trinh@phoenix-dx.com (connector đã có; lần tạo đầu chưa được phê duyệt). Tệp .ics tương đương sinh từ app (xem `icsText` trong `reference/ui.js`).
- Email: Resend từ crawler (động) hoặc tác vụ định kỳ của Claude (`docs/scheduled_task_prompt.md`, email `reference/fortune_daily.py` → `email.txt`). Người nhận: anh.trinh@phoenix-dx.com.

## 9. Di chuyển từ artifact
Artifact hiện chưa có vé. Khi app chạy: xuất `.json` từ tab Thiết lập của artifact (tickets, manual, settings) → import vào `tickets`/`draw_sources`/`settings`; `artifact-export/` có settings hiện tại và các kỳ cập nhật tối 07/11 (Power #1421, Max 3D Pro #802, 120 kỳ Bingo18, mới 1 nguồn). Giữ artifact làm nơi thử phân tích.

## 10. Lộ trình gợi ý cho các phiên Claude Code
- **M0 (1 phiên)**: tạo repo; chạy schema trên Supabase; viết `seed.py` và seed CSV; chạy `crawl.py --dry-run` rồi thật; bật workflow; kiểm tra `sync_runs` có dòng mới. Nghiệm thu: `select game, max(draw_id), count(*) from draws group by 1` khớp `data/stats.json` + kỳ mới.
- **M1**: port `picks_reference` sang TS, test với `test_vectors.json`; port planner + schedule (`slotsBetween`, `expectedIdForSlot`, Bingo18 mapping) + unit test theo `reference/ui.js`/`engine.js`.
- **M2**: Next.js + Supabase Auth; trang Hôm nay với đếm ngược và Đã mua/Hoàn tác; Sổ vé với trạng thái suy ra từ `settlements` + "không chơi" suy ra từ plan.
- **M3**: Kết quả (danh sách, nhập tay nguồn chính thức → `draw_sources`), Thiết lập (ngân sách, giờ mua, email, kế hoạch), xuất/nhập JSON, tải .ics.
- **M4**: Phương pháp: port `evalLotto`/`evalMax3dFamily`/`evalBingo` (chạy trong crawler, UI đọc) và bảng z; email Resend; Google Calendar (hoặc hướng dẫn nhập .ics).
- **M5**: giám sát: cảnh báo khi crawler thất bại 2 ngày; sao lưu `pg_dump` hằng tuần lên repo riêng (Supabase Free không có backup tự động).

Nghiệm thu luồng (đã kiểm thử trên artifact, lặp lại trên app): (1) kế hoạch tháng đúng 100 vé với mặc định; (2) bộ số trùng test vectors; (3) bấm Đã mua → vé xuất hiện, chi phí 10.000; (4) crawler ghi kết quả → vé `settled`/`provisional` đúng giải; (5) kỳ không bấm → "không chơi", chi phí 0; (6) nguồn mâu thuẫn → vé `conflict`, không tính; (7) email/lịch đến đúng địa chỉ.

## 11. Quyết định còn mở / rủi ro
- Ứng dụng mua thực tế (ngân hàng/ví) có khóa sớm hơn 17:45 không → đổi `buy_time`/cutoff.
- Bingo18: ID kỳ ước lượng theo mốc; cần cách xác nhận ID in trên vé (nhập tay ở form Đã mua nếu khác).
- Lotto 5/35 kỳ chia giải: hiện không có nguồn máy đọc cho số tiền thực; người dùng nhập `actual_won`.
- Nguồn thứ ba độc lập cho Lotto/3D Pro/Bingo18 còn thiếu; đến khi có, nhiều kỳ sẽ ở trạng thái `single` một thời gian.
- Nếu kho vietvudanh ngừng cập nhật: dự phòng là self-hosted runner ở Việt Nam cào vietlott.vn (endpoint AjaxPro, xem findings).
