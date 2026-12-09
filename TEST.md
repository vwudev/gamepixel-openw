# TEST – PIXEL WORLD P9

Môi trường: Chromium (Playwright) chạy bản game thật, `?test`.

## Anim (xem bằng ảnh chụp trong game)
- Chặt cây, đào đá: nhân vật giữ cùng chiều cao với idle qua các frame, chân không trượt (so từng frame).
- Câu cá: Idle/Cast/Wait/Reel cùng tỉ lệ với Player; dây câu bám đúng đầu cần; không lỗi lật hướng.

## Bản đồ
| Kiểm tra | Kết quả |
|---|---|
| Console/pageerror khi tải, di chuyển 9 khu vực, câu cá, đào, chặt | Không lỗi |
| Chụp màn hình 9 khu (hub, shrine, ruộng, mỏ, hồ, sông+cầu, hamlet, trại gỗ, Dragonmere) | Đường/nhà/ruộng/hàng rào/bờ cát hiển thị đúng, không đè nhau |
| Minimap 150x150 | Hiển thị đủ hồ, sông, cầu, đường, ruộng, mỏ, nhà |
| 6 bot chạy 75 giây | Hoàn thành chuỗi nhiệm vụ, qua cầu sông, không bot nào kẹt trong vật cản |
| Bot câu cá (ép questStage=4, 50 giây) | Cả 6 bot tới được bến Mirror Lake (tây) và Sunburst (đông) và câu được cá |
| Người chơi câu ở bến Mirror Lake | Cast → wait ổn, dây câu đúng |
| 40 cổng Rift sinh ngẫu nhiên | 0 cổng trên đường/ruộng/nước/khu đã đặt |
| Save/load, save cũ mapSize=100 | Tải được, về spawn (75,79), không bị kẹt |
| FPS (3 giây rAF) | ~60 |

Chưa kiểm tra: máy di động thật, thời gian chơi dài trên 10 phút, so sánh chụp ảnh chi tiết từng frame chặt cây bằng số đo (mới kiểm bằng mắt).
