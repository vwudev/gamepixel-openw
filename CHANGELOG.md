# CHANGELOG – PIXEL WORLD P9 (nền P8.1)

## A. Đồng bộ kích thước anim
- `assets/atlas.js`: chỉnh scale/anchor 4 trạng thái câu cá (idle 1.6619, cast 1.3516, wait 1.3786, reel 1.3786) để cao bằng Player Idle (đầu–chân ≈ 52 px màn hình).
- Chặt cây (`player_chop`) và đào đá (`player_mine`): thêm `fs` (scale theo từng frame) và `fax` (neo chân theo từng frame) → hết hiện tượng nhân vật phóng to/thu nhỏ giữa các frame. Không resize sprite sheet.
- `js/sprites.js`: `S.anim` đọc `fs`/`fax` (không có thì chạy như cũ).
- `js/fishing.js`: trạng thái BITE dùng `player_fish_idle` có lật hướng đúng; tính đầu cần theo hướng thực tế; nhãn bảng review hiển thị scale.
- `js/bot.js`: bóng bot = bóng người chơi (15).

## B. Bản đồ mới 150x150, cố định (hand-authored)
- **Mới `js/worldmap.js`**: toàn bộ bố cục là dữ liệu cố định + sampler seed cố định → mọi lần chơi, mọi máy đều giống nhau.
- Khu vực: World Tree & Shrine (bắc), Whispering Woods (tây bắc, trại tiều phu), Stonehold Quarry (đông bắc, cao nguyên đá + tinh thể + trại thợ mỏ), Sunburst Lake (đông), Hearthvale Village (trung tâm: quảng trường, 4 nhà, lửa trại, Elder Moss), Mirror Lake (tây, bến câu + Angler Finn), Sunfield Farmlands (6 ruộng có hàng rào, cổng, hàng cây trồng, 4 nhà nông), Silverrun River + cầu (nam), Riverside Hamlet (4 nhà, quảng trường), Moonpond Meadows, Dragonmere (đông nam, bến câu).
- Đường: trục Bắc–Nam và Đông–Tây, đường lên mỏ, đường tới bến, lối vào từng nhà; cây xếp hàng dọc đường, rừng/đồng cỏ theo noise có khoảng trống tự nhiên, viền cây ngoài rìa.
- Địa hình mới: đất ruộng, nền đá, bờ cát (overlay trong `tile()`), màu minimap tương ứng, minimap tự co theo MAP, nhãn khu vực mới.
- **Không có cối xay gió**: chỉ dùng asset sẵn có, game chưa có sprite cối xay. Chỗ này có thể thay bằng asset khi bạn có file.
- `js/game.js`: bỏ hàm sinh ngẫu nhiên cũ (lake/river/bridge/freeInZone…), dựng thế giới từ `PW.worldmap`; NPC, spawn, shrine, cầu, tài nguyên (cây/đá/berry/tinh thể), deer, đom đóm lấy từ layout; `PW.worldApi` thêm `SHRINE`, `fishSpots`, `botSpawns`.
- `js/bot.js`: bỏ các điểm cố định của bản đồ cũ; spawn/điểm câu/shrine lấy từ layout; tìm đường bằng A* trên lưới đi được (dùng đúng `blockedAt` của game) + làm thẳng đường.
- `js/dungeon.js`: cổng Rift chỉ xuất hiện trên cỏ/nền đá, không đè đường, ruộng, nhà, bờ nước, bến câu, shrine.
- `index.html`: thêm `worldmap.js`, tăng cache version `p9a`.

## Lưu ý
- Đổi `mapSize` 100→150 nên save cũ sẽ về điểm spawn mới và reset tài nguyên (cơ chế legacy có sẵn); inventory, tiến trình giữ nguyên.
- Gameplay không đổi.


## P12 — Tích hợp sheets thực vật, cá và NPC
- Chuẩn hóa và chuyển 13 sheet mới sang WebP lossless, giữ alpha và viền pixel.
- Thay `player_idle_up` và `player_fish_rod` bằng sheet mới; đồng bộ đúng 9 frame mỗi hoạt ảnh.
- Loại frame cuối có logo khỏi các sheet có watermark; riêng sheet koi nền trắng được tách nền và giữ đủ 12 frame vì không phát hiện logo.
- Đăng ký sheet thực vật, cá, bóng cá thường/quái vật và `npc_angler_finn_fishing` trong `assets/atlas.js`.
- `drawAngler()` dùng hoạt ảnh mới của Angler Finn.
- Danh sách nguồn, frame count, kích thước và dung lượng: `assets/P12_SHEETS_MANIFEST.csv`.
- Sheet bóng cá đã đăng ký atlas; hệ thống câu cá hiện vẫn vẽ bóng bằng renderer procedural cũ.
