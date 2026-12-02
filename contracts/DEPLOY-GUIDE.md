# Hướng dẫn deploy MomentNFT — BẢN SỬA (Option A, 27/11/2026)

Gói này deploy **MomentNFT bản sửa** — thêm hàm mint trả phí `mintPremium`
(USDC qua x402) cho moment hiếm. Contract #2 đã deploy trước đây
(0x3D8D…) không có hàm này và không nâng cấp được, nên phải deploy
contract mới; contract #2 sẽ bị bỏ qua giống như contract #1 trước đây.
Mọi thông số khác giữ nguyên: cap 1.000, cửa mint 4h, không giới hạn mint
mỗi ví, giá premium 0,50 USDC về ví Brown.

## Chuẩn bị
1. Cài Node.js 20+ (kiểm tra: `node -v`, `npm -v`).
2. Giải nén gói này ĐÈ LÊN thư mục contracts cũ (node_modules giữ nguyên,
   không cần cài lại), mở Terminal, `cd contracts`.
3. Ví deployer (ví chính của anh) cần có một ít ETH trên Base làm gas
   (deploy ~2.971.659 gas, dưới ~$1). Nạp trước nếu chưa có.

## Deploy
1. Trong Terminal, đặt key (key KHÔNG rời khỏi máy anh, không gửi cho Muse, không paste vào chat). **Đặt biến bằng `export` trên dòng riêng TRƯỚC khi chạy lệnh** — biến đặt không có `export`, hoặc đặt ở dòng khác mà không export, thì script sẽ không thấy key (lỗi này đã gặp 26/11):
   ```
   export DEPLOYER_PRIVATE_KEY=0x...
   ```
   Để có admin dự phòng (ví thứ hai của anh): `export BACKUP_ADMIN_ADDRESS=0xbda8dfd4e0ade15b0a02da318777764ec1ac6987`
   Kiểm tra biến đã vào shell chưa: `echo ${#DEPLOYER_PRIVATE_KEY}` phải in ra **66**.
2. Chạy deploy:
   ```
   npm run deploy:base
   ```
3. Khi chạy xong, Terminal in ra: địa chỉ contract + địa chỉ USDC + địa chỉ TREASURY + tx hash. **Kiểm tra 2 dòng USDC / TREASURY khớp với:** USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, TREASURY `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9`. Gửi địa chỉ contract + tx hash cho Muse (chỉ địa chỉ + tx hash, không gửi key).

## Sau deploy (làm theo thứ tự, mỗi bước 1 giao dịch)
1. **Cấp WATCHER_ROLE cho ví watcher** (địa chỉ ví watcher đã có: `0x6D6c423Fce3E7B214626a17F66AF866bfd49D171`) — chạy từ thư mục contracts, với key đã export ở trên:
   ```
   export CONTRACT_ADDRESS=0x... (địa chỉ contract MỚI vừa deploy)
   export WATCHER_ADDRESS=0x6D6c423Fce3E7B214626a17F66AF866bfd49D171
   npm run grant:watcher-role
   ```
2. **Nếu lúc deploy chưa cấp admin dự phòng** (không đặt BACKUP_ADMIN_ADDRESS), cấp sau bằng:
   ```
   export CONTRACT_ADDRESS=0x... (địa chỉ contract MỚI)
   export BACKUP_ADMIN_ADDRESS=0xbda8dfd4e0ade15b0a02da318777764ec1ac6987
   npm run grant:backup-admin
   ```
3. Gửi địa chỉ contract mới + 2 tx hash cấp quyền cho Muse — Muse sẽ cập nhật watcher + frontend sang contract mới, rồi nối x402 + kiểm tra mint trả phí bằng tiền thật nhỏ.
4. **Contract #2 cũ (0x3D8D…) không dùng nữa** — không cần làm gì với nó (không giữ tiền, không có moment nào). Watcher CHƯA chạy nên không có moment nào bị mất.

## Lưu ý an toàn
- Private key chỉ nằm trong Terminal của anh, không lưu vào file trong repo, không commit, không gửi chat.
- Nếu Terminal báo lỗi, chụp màn hình / copy lỗi gửi cho Muse.
