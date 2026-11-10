# Dữ liệu kỳ quay và nguồn đối chiếu trực tuyến

Từ tháng 11/2026, hệ thống đã ngừng hoàn toàn việc đọc các kho GitHub mirror (`gh:*`) và chuyển sang đối chiếu trực tiếp từ 4 nguồn web công khai độc lập (`crawler/crawl.py` và `crawler/backfill.py`):

| Nguồn | Địa chỉ | Phạm vi |
|---|---|---|
| `html:xskt` | https://xskt.com.vn | Power 6/55, Mega 6/45, Lotto 5/35, Max 3D, Max 3D Pro từ kỳ #1 đến hiện tại + bảng giải & jackpot hiện tại |
| `html:kqdt` | https://www.ketquadientoan.com | Power 6/55, Mega 6/45, Lotto 5/35, Max 3D, Max 3D Pro từ kỳ #1 đến hiện tại + bảng giải & jackpot |
| `html:minhngoc` | https://xosominhngoc.net.vn | Cả 6 trò chơi (gồm toàn bộ 159 kỳ Bingo18/ngày từ kỳ #1 ngày 10/09/2022 đến hiện tại) |
| `html:minhchinh` | https://www.minhchinh.com | Bingo18 trực tiếp theo ngày, phân trang AJAX và từng kỳ (`/kqxs-bingo18-ky-<id>`) |

## Trạng thái đối chiếu trên Supabase (`vietlott_draws`)
- **Power 6/55** (`#1`–nay, từ 01/08/2017): 100% `verified` (≥ 2 nguồn web độc lập khớp).
- **Mega 6/45** (`#1`–nay, từ 20/07/2016): 100% `verified`.
- **Lotto 5/35** (`#1`–nay, từ 29/06/2025): 100% `verified`.
- **Max 3D / 3D+** (`#1`–nay, từ 22/04/2019): 100% `verified`.
- **Max 3D Pro** (`#1`–nay, từ 14/09/2021): 100% `verified`.
- **Bingo18** (`#1`–nay, từ 10/09/2022): đầy đủ từ kỳ #1; các kỳ mới đối chiếu chéo `html:minhngoc` + `html:minhchinh`.

Toàn bộ dữ liệu kỳ quay và nguồn đối chiếu nằm trực tiếp trong bảng `vietlott_draws` và `vietlott_draw_sources` trên Supabase (khôi phục độc lập qua `crawler/backfill.py` và `crawler/crawl.py`).
