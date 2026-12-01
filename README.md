# DEADZONE: LAST STAND

Game web 3D sinh tồn hậu tận thế Zombie phong cách CS:GO & Raft, hỗ trợ chơi nhiều người (Multiplayer WebSocket).

## Tính năng chính
- **Đồ họa 3D WebGL PBR** (Three.js, ACES Filmic, đổ bóng mềm, Bloom nhẹ, 19 model `.glb` CC0 + 8.500+ khóm cỏ 3D gió thổi).
- **Chu kỳ Ngày / Đêm**: Ban ngày 10 phút (600s), ban đêm 5 phút (300s) đồng bộ server; Zombie hung hãn hơn vào ban đêm.
- **Bản đồ 360×360m**: địa hình đồi dốc gồ ghề, đường nhựa, xe đổ nát, đèn đường và 8 căn nhà bỏ hoang có thể vào bên trong nhặt đồ.
- **Sinh tồn kiểu Raft**: thanh Máu, Thức ăn, Năng lượng; khai thác tài nguyên (Gỗ, Đá, Phế liệu sắt, Vải), chế tạo vật phẩm/đạn/súng và xây dựng căn cứ lưới 3D (Sàn, Tường, Khung cửa, Cầu thang, Rào chông sắt, Lửa trại).
- **Chiến đấu CS:GO & Multiplayer**: súng AK-47, Shotgun M870, USP-S, AWP Sniper (ngắm zoom), Rìu; Headshot 2.6×, Radar mini, hỗ trợ góc nhìn FPS/TPS (`V`) và nhiều phòng Multiplayer.

## Cài đặt & Chạy

```bash
npm install
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:3000` (mở nhiều tab hoặc chia sẻ IP LAN cổng `3000` để chơi Multiplayer).

## Kiểm thử

```bash
npm test
```

## Phím tắt
- `WASD` / `Shift` / `Ctrl` / `Space`: Di chuyển · Chạy · Ngồi · Nhảy
- `Chuột trái` / `Chuột phải` / `R`: Bắn (hoặc chặt tài nguyên) · Ngắm ADS · Nạp đạn
- `1–5` / `V` / `F`: Đổi vũ khí · Đổi góc nhìn FPS/TPS · Đèn pin
- `B` / `R` / `X`: Chế độ Xây dựng · Xoay · Tháo công trình
- `C` hoặc `Tab`: Chế tạo & Túi đồ
- `E` / `G` / `H` / `J`: Nhặt đồ & khai thác · Ăn · Hồi máu · Tăng lực
- `Enter`: Chat (hỗ trợ lệnh `/time night`, `/time day`, `/time dusk`, `/horde`)
