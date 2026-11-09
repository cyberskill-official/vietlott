# Kết quả nghiên cứu đã xác minh (07/11/2026)

## Luật, lịch, khóa bán
| Trò | Quay | Khóa bán | Vé | Nguồn |
|---|---|---|---|---|
| Power 6/55 | T3/T5/T7 18:00 | 17:45 (Vietlott SMS: 15 phút trước giờ quay) | 6 số 01–55; J1 ≥30 tỷ, J2 ≥3 tỷ; 5/6 40tr, 4/6 500k, 3/6 50k | info.vietlott-sms.vn/quydinh.html; 24h.com.vn |
| Mega 6/45 | T4/T6/CN 18:00 | 17:45 | 6 số 01–45; JP ≥12 tỷ; 5/6 10tr, 4/6 300k, 3/6 30k | vietlott.vn |
| Lotto 5/35 | hằng ngày 13:00 & 21:00 | 12:30 & 20:30 (30 phút) | 5 số 01–35 + ĐB 01–12; Độc đắc **từ 6 tỷ**; Nhất 10tr (5 số), Nhì 5tr (4+ĐB), Ba 500k (4), Tư 100k (3+ĐB), Năm 30k (3), KK 10k (ĐB + 0–2 số) | info.vietlott-sms.vn/lotto535/; vietlott.vn/vi/choi/lotto535 |
| Max 3D | T2/T4/T6 18:00 | 17:45 | 1 bộ 3 số; ĐB 1tr, Nhất 350k, Nhì 210k, Ba 100k (210k/100k chưa thấy trên trang chính thức) | vietlott.vn/vi/choi/max3d |
| Max 3D+ | dò trên kết quả Max 3D | 17:45 | 2 bộ 3 số; ĐB 1 tỷ (cả hai trùng 2 ĐB, không cần thứ tự), Nhất 40tr, Nhì 10tr, Ba 5tr, Tư 1tr (cả hai trong 20 số), Năm 150k, Sáu 40k (tính từng số, cộng dồn) | vietlott.vn/vi/choi/max3d; Tuổi Trẻ |
| Max 3D Pro | T3/T5/T7 18:00 | 17:45 | 2 bộ 3 số; ĐB 2 tỷ (đúng thứ tự), Phụ ĐB 400tr (ngược), Nhất 30tr, Nhì 10tr, Ba 4tr, Tư 1tr, Năm 100k, Sáu 40k | vietlott.vn/vi/choi/max3dpro |
| Bingo18 | 6 phút/kỳ, 159 kỳ/ngày, 06:06 → 21:54 (MoMo 09/11/2026: #195384 bán đến ≈18:17, quay 18:18) | ngay trước kỳ (chưa có quy định theo giây) | 3 số 1–6; mệnh giá bội 10.000 đ, tối đa 1.000.000 đ/kỳ; bảng thưởng đã khớp trang Vietlott và VNPAY | vietlott.vn/vi/choi/bingo; 24h.com.vn (18/09/2024) |

Lotto 5/35 "Chia Giải Độc Đắc": khi Độc đắc vượt 12 tỷ mà không ai trúng, kỳ 21:00 của ngày liền sau chia toàn bộ quỹ: Nhất 2/6, Nhì/Ba/Tư/Năm mỗi giải 1/6 (giải không có người trúng thì chia tiếp cho giải khác). Ví dụ kỳ #00874 (08/09/2026): mỗi giải Nhất 1.286.224.500 đ. Vì vậy phải lưu số tiền thực tế theo kỳ (cột `draws.prizes`) thay vì chỉ bảng cố định.

Hạn mức: Lotto 5/35 trên Vietlott SMS 2,5 triệu/kỳ từ 20/07/2026 (vietlott.vn tin hoạt động); thông báo 01/05/2026: dãy số 5tr/sản phẩm/ngày, ma trận 2,1tr, quay nhanh 1tr/kỳ. Ảnh "1.000.000/kỳ" của ứng dụng đối tác có thể cũ.

## Hoàn trả lý thuyết (RTP) cho vé 10.000 đ
Bingo18 "1 số" 56,9% (Lớn/Nhỏ 56,25%, Hòa 50%); Max 3D 54,6%; Max 3D+ ≈54,8%; Max 3D Pro ≈55,1%; Lotto 5/35 giải cố định 17,35% (+ jackpot, kế hoạch trả thưởng tổng 55%); Power giải cố định 13,45%; Mega 13,7%. Mọi trò đều thiết kế trả thưởng ~55% doanh thu.

## Kiểm định dữ liệu (xem research/backtest_summary_2026-11-07.json)
Power (1.420 kỳ), Mega (1.585 kỳ), Lotto 5/35 (993 kỳ): không chiến lược nào (nóng/lạnh/gan/lặp/cặp/logistic) vượt ngẫu nhiên; tần suất quá khứ không dự báo kỳ sau; Bingo18 (99k kỳ) đồng đều và độc lập. Max 3D/3D Pro: chữ số hàng đơn vị **6** vượt 10% bền (z riêng 2,75 / 3,43; gộp 4,30) → được dùng cho Max 3D Pro, "yếu" cho Max 3D/3D+; nâng hoàn trả ≈54% → ≈58%, vẫn lỗ.

## Nguồn dữ liệu máy đọc được
- vietlott.vn chặn IP ngoài Việt Nam và bot → crawler trên GitHub phải đọc kho công khai: vietvudanh/vietlott-data (6 trò, cập nhật ~12:00 & 00:00 UTC), thanhnhu/vietlott (Power/Mega, bản cào độc lập), Cyndaquil322/vietlott-data (độc lập, có thể trễ). googlesky/vietlott-data chỉ sao chép upstream (không độc lập; bỏ số ĐB Lotto). pqminh-4 không truy cập được bằng đường dẫn chuẩn.
- Bingo18 trước 03/12/2024 chưa có nguồn công khai; Mega #1–197 chỉ có trong hai kho cũ (TruongPhanNT, WhiteKing) → đã đưa vào CSV.

## Hạ tầng miễn phí (số liệu cuối 2026)
- Supabase Free: 500 MB DB, 2 dự án, Edge Functions 500k lần/tháng, **tạm dừng sau 7 ngày không hoạt động** (ghi hằng ngày là đủ để tránh).
- Vercel Hobby: cá nhân, phi thương mại; Cron cũ 1 lần/ngày; Schedules (beta) tối thiểu 15 phút, 5.000 lần/kỳ thanh toán.
- GitHub Actions: 2.000 phút/tháng cho repo riêng; cron có thể trễ, tránh phút 0; workflow repo công khai tắt sau 60 ngày không hoạt động.
- Resend Free: 3.000 email/tháng, 100/ngày.
- Claude scheduled tasks (gói trả phí): chạy trên máy chủ, dùng connector; chưa có tài liệu xác nhận ghi được vào DB artifact.

## Chưa xác minh
Giá trị 210k/100k của Max 3D trên trang chính thức; cộng dồn giải Năm/Sáu của Max 3D+ (suy từ Pro và từ RTP ≈55%); xử lý vé gửi sau giờ khóa; giây khóa của từng kỳ Bingo18; giờ khóa trên ứng dụng ngân hàng (giả định giống Vietlott SMS).

## Chọn kỳ theo hoàn trả (nghiên cứu 09/11/2026)
Không thuật toán dự đoán nào thắng ngẫu nhiên trên Power/Mega/Lotto (kiểm định walk-forward, chi-bình-phương Mega p = 0,94). Cái tăng hoàn trả là cấu trúc luật chơi:
- **Kỳ chia giải Lotto 5/35** = kỳ 21:00 **ngày sau** kỳ mà jackpot (không ai trúng) vượt 12 tỷ; vượt lúc 13:00 thì 21:00 cùng ngày vẫn là kỳ thường (#872, #932, #988…). Hoàn trả thực sau thuế của 6 kỳ chia giải gần nhất ≈ 101% (#806–#988; các kỳ đầu 2026 ≈ 123–130%, giảm dần vì vé bán tăng từ 2M lên 3M+).
- **Số đặc biệt ít người đánh**: tỷ lệ người trúng Khuyến khích so với kỳ vọng: 01 → 0,71×, 12 → 0,82×, 02 → 0,86×; 07–09 → 1,16–1,26×. Chỉ có ích ở kỳ chia giải (giải chia theo số người trúng).
- **Mega/Power theo jackpot**: vé bán ≈ a·J^b (Mega 2,65·J^0,533: 1,2M vé ở 40 tỷ, 2,5M ở 150 tỷ; Power 0,123·J^0,655). Sau thuế và chia jackpot, Mega ≈ 55% ở 40 tỷ, 93% ở 80 tỷ; Power cần Jackpot 1 ≈ 125 tỷ trở lên để vượt vé giải cố định.
- **Max 3D đuôi 6**: tần suất 10,87% (Max 3D, z 4,41) và 11,09% (Pro, z 4,58) trên toàn mẫu; chi-bình-phương hàng đơn vị Max 3D p ≈ 1e-6. Giải Max 3D cố định nên chọn đuôi 6 không tốn gì nếu thiên lệch biến mất.
- **Thuế**: 10% phần giải trên 20 triệu mỗi vé từ 1/7/2026 (Luật Thuế TNCN 109/2025/QH15), trước đó 10 triệu.
- Đã loại: bandit/Thompson (mọi chiến lược đều được chấm mỗi kỳ, không có gì để khám phá), Holm/BH (z ≥ 3,3 đã chặt như Bonferroni), Kelly (phần tối ưu < 1 vé), bao/wheeling (chỉ đổi phương sai), tránh số phổ biến ở Max 3D (giải cố định, không chia).
