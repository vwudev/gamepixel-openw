# Pixel World P3 — Web Edition (tĩnh)

> **P3 (visual upgrade):** xem `docs/P3_REPORT.md`. Bản P2 ổn định được giữ ở `versions/p2/`. Game vẫn chạy bằng cách mở `index.html` (không cần server/build); thư mục `assets/`, `js/` phải đi kèm. Tạo lại asset: `python3 tools/build_assets.py`. Kiểm thử: `python3 tests/test_p3.py`.


Một file `index.html`, không build, không thư viện, không server. Chạy bằng cách mở file hoặc đẩy lên GitHub Pages.

## Đưa lên GitHub Pages
1. Đặt `index.html` ở gốc repo (hoặc trong thư mục `/docs`).
2. **Settings → Pages** → chọn branch và thư mục → Save.
3. Mở link Pages. (Thư mục `tests/` không cần cho việc chơi, có thể bỏ.)

## Điều khiển
- PC: `WASD`/mũi tên di chuyển, `E`/`Space` tương tác, `I`/`Tab` túi đồ, `Esc` menu.
- Cảm ứng: joystick bên trái, nút `ACT`, `BAG`, nút `MENU` góc phải trên.

## P2: lưu và nhập dữ liệu
Web tĩnh không có nơi lưu dữ liệu phía server, nên có hai lớp lưu:

| Lớp | Dùng để | Giới hạn |
|---|---|---|
| **Tự lưu (localStorage)** | Tiếp tục ngay khi mở lại trang. Lưu mỗi 15 giây, mỗi lần thu thập, khi ẩn tab. | Chỉ trong 1 trình duyệt/1 domain. Mất nếu xoá dữ liệu trang. Có thể tắt trong Menu. |
| **File lưu (.json)** | Bản sao lưu thật, chuyển sang máy/trình duyệt khác. Menu → *Save to file* / *Load from file…*, hoặc kéo thả file vào trang. | Bạn phải tự giữ file. |

Màn hình đầu có: **Continue** (từ tự lưu), **New Game** (tạo nhân vật: tên + màu áo), **Load Save File…**.

### Nội dung file lưu (`format: pixel-world-save`, `version: 2`)
Hồ sơ nhân vật (tên, màu áo), vị trí và hướng nhìn, túi đồ, thống kê (thời gian chơi, số lần thu thập), trạng thái 20 điểm tài nguyên (số lần còn lại, thời gian hồi), thời điểm lưu.

### Hồi sinh khi không chơi
Điểm tài nguyên đã cạn tiếp tục hồi theo thời gian thực trôi qua giữa lúc lưu và lúc nạp (tối đa 7 ngày). Tính một lần khi nạp, không mô phỏng liên tục.

### Kiểm tra khi nhập file
JSON hợp lệ, đúng `format`, kiểm tra phiên bản (file mới hơn/cũ hơn bị từ chối rõ ràng), checksum, rồi **làm sạch** từng trường: chỉ nhận vật phẩm trong danh sách (`wood`, `stone`, `berries`), ép số về khoảng hợp lệ, vị trí về trong bản đồ, tên bỏ ký tự điều khiển và `< >`, cắt 16 ký tự. File sai thì giữ nguyên game hiện tại và báo lỗi.

### Lưu ý bảo mật
Đây là game một người chơi chạy hoàn toàn ở trình duyệt, **không có server xác thực**. Checksum chỉ phát hiện file hỏng hoặc sửa tay vô ý, ai cũng có thể tính lại. Không dùng save này cho bảng xếp hạng, kinh tế chung hay bất cứ thứ gì cần chống gian lận. Điều đó chỉ có được khi có server (giai đoạn backend sau này).

## Thay đổi so với web P1
- **Sửa lỗi hướng di chuyển:** trước đây `D` đi chéo xuống phải, `S` đi chéo xuống trái. Nay di chuyển theo màn hình như bản Godot (phải = sang phải, xuống = thẳng xuống, tốc độ dọc bằng một nửa).
- Va chạm **trượt dọc** vật cản thay vì dừng cứng. NPC giờ là vật cản (giống bản Godot).
- Sắp xếp 576 ô nền một lần khi dựng map thay vì mỗi khung hình. Cập nhật chữ HUD 2 lần/giây thay vì mỗi khung hình.
- Menu `Esc` tạm dừng game. Tên nhân vật hiện trên đầu.

## Kiểm thử
```
pip install playwright && playwright install chromium
python3 tests/test_p2.py
```
52 kiểm tra trên Chromium thật: tạo nhân vật, hướng di chuyển, thu thập, xuất/nhập file, checksum, file bị sửa/hỏng/sai phiên bản, làm sạch dữ liệu độc hại, hồi sinh offline, tự lưu và Continue, bố cục điện thoại. Trang chấp nhận `?test=1` để lộ `window.__pixelWorld` cho bộ test; không dùng khi chơi.

## Hạn chế đã biết
- Chưa thử trên điện thoại thật và Safari/iOS (chỉ giả lập cảm ứng bằng Chromium).
- Hai tab cùng mở sẽ ghi đè tự lưu của nhau.
- Nếu trình duyệt chặn lưu trữ (chế độ riêng tư, một số trình duyệt nhúng), tự lưu không hoạt động; HUD báo rõ và file lưu vẫn dùng được.
- (P2) Sprite vẽ bằng code — từ P3 chỉ còn dùng làm phương án dự phòng khi asset lỗi.
