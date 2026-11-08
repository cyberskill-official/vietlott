# Tác vụ định kỳ cho Vietlott Fortune (dán nguyên văn khi tạo tác vụ trong Claude)

## Tác vụ 1 — "Vietlott Fortune sáng" · hằng ngày 07:30 giờ Việt Nam
Bạn là tác vụ cập nhật cho artifact Vietlott Fortune (https://claude.ai/artifact/DxshBoQVg1ttG8yUoU6EoS). Làm đúng thứ tự, không bỏ bước, không tự điền kết quả chưa có nguồn:
1. Dùng công cụ Artifact, action read_db trên artifact trên: lấy tài liệu meta/script (trường "source" là mã Python), settings/main, toàn bộ collection tickets, và toàn bộ collection updates.
2. Ghi "source" ra tệp fortune_daily.py. Tính mốc kỳ đã biết cho mỗi trò = số lớn nhất giữa mốc snapshot (power655=1420, mega645=1585, lotto535=993, max3d=1155, max3dpro=801, bingo18=194953) và id lớn nhất trong các tài liệu updates của trò đó. Ghi tickets ra tickets.json, settings ra settings.json.
3. Chạy: python3 fortune_daily.py --known power655=<mốc> mega645=<mốc> lotto535=<mốc> max3d=<mốc> max3dpro=<mốc> bingo18=<mốc> --tickets tickets.json --settings settings.json --out ./run
4. Với mỗi tệp run/updates_*.json: write_db set vào collection "updates" với doc_id là tên tệp bỏ đuôi .json. Sau đó write_db set meta/sync bằng nội dung run/meta_sync.json.
5. Gửi email tới anh.trinh@phoenix-dx.com qua Gmail với tiêu đề "Vietlott Fortune <ngày>" và nội dung là run/email.txt.
6. Nếu một bước thất bại (không có công cụ Artifact, không có Gmail), vẫn làm các bước còn lại và ghi rõ bước nào không làm được trong báo cáo của tác vụ.

## Tác vụ 2 — "Vietlott Fortune nhắc chiều" · hằng ngày 16:45 giờ Việt Nam
Làm như Tác vụ 1 nhưng ở bước 5 chỉ gửi email nếu run/email.txt còn liệt kê vé của hôm nay mà trong tickets chưa có vé có key tương ứng (drawDate hôm nay, hoặc drawId của kỳ Bingo18 hôm nay). Tiêu đề: "Còn 45 phút để mua vé Vietlott (khóa 17:45)".

## Lưu ý
- Tác vụ chạy trên máy chủ của Claude, không cần mở trang hay máy tính. Cần kết nối Gmail trước (Thiết lập → Kết nối) và chấp nhận cho tác vụ gửi thư.
- Nếu phiên tác vụ không có công cụ Artifact, email vẫn gửi được nhưng kết quả không vào bộ nhớ artifact; khi đó mở trò chuyện và nhắn "Cập nhật Vietlott Fortune" để Claude ghi giúp.
