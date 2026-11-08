# Dữ liệu kỳ quay (snapshot 07/11/2026 ~07:00 giờ VN)
| Tệp | Kỳ | Ghi chú |
|---|---|---|
| power655.csv | #1–#1420 (01/08/2017–05/11/2026) | 100% khớp ≥2 nguồn. Kỳ #944 của kho vietvudanh bị lỗi (chứa kết quả Mega) đã thay bằng bản thanhnhu/WhiteKing. Kỳ #1421 (07/11: 05 19 20 26 44 53 + 39) nằm trong artifact-export/updates (mới 1 nguồn). |
| mega645.csv | #1–#1585 (20/07/2016–06/11/2026) | 100% khớp. Kỳ #1–197 chỉ có ở hai kho cũ (TruongPhanNT, WhiteKing) → crawler không tự lấy được, phải seed từ CSV này. |
| lotto535.csv | #1–#993 (29/06/2025–07/11/2026 13:00) | cột draw_time suy từ chẵn/lẻ của kỳ (lẻ 13:00, chẵn 21:00). 795 khớp 2 nguồn, 198 kỳ gần nhất 1 nguồn. |
| max3d.csv | #1–#1155 (22/04/2019–06/11/2026) | 20 bộ ba số theo thứ tự chính thức DB1 DB2, G1×4, G2×6, G3×8. Max 3D+ dùng chung. Kỳ #346: một kho (WhiteKing) gán nhầm ID, đã loại. |
| max3dpro.csv | #1–#801 (14/09/2021–05/11/2026) | 24 kỳ gần nhất 1 nguồn. #802 (07/11) trong artifact-export/updates. |
| bingo18.csv | #83123–#194953 (03/12/2024–07/11/2026 06:54) | 99.117 kỳ; thiếu toàn bộ trước 03/12/2024 (kỳ #1 ngày 10/09/2022) và 12.714 kỳ rải rác; 159 kỳ/ngày. 120 kỳ tiếp theo trong artifact-export/updates. |

status: verified = ≥2 bản cào độc lập khớp; single = 1 nguồn; chưa có nguồn chính thức nào (official) vì vietlott.vn chặn bot. sources: danh sách nguồn phân tách bằng "|". Mô tả nguồn: sources.json; thống kê: stats.json.
Seed Supabase: import CSV → draws (numbers = JSON array theo định dạng trong schema.sql) và draw_sources (một dòng mỗi nguồn). Script gợi ý: viết `seed.py` đọc CSV này; crawler chỉ lấy kỳ mới (> max draw_id) nên seed trước khi chạy crawler.
