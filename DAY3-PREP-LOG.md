# Day-3 prep log — Stock Moments (26/11/2026, tối)

Plan: `../files/stock-moments-plan-20261126.md` (approved by Brown 17:01;
OnchainKit switch confirmed 17:57; frontend = wagmi/viem).
Day-1: `DAY1-LOG.md` · Day-2: `DAY2-LOG.md` (live feed read $151.53,
MomentNFT 8/8 tests, watcher 9/9, frontend wagmi).

**Scope tonight ONLY: preparation. No deploy, no transactions, no wallet
creation/use, no private key or seed generation, no spending, no external
accounts, no submissions, no X posts. All of that held.**

---

## 1. Deploy prep — script sẵn sàng, chưa chạy

### Kiểm chứng lại tối nay
- `npx hardhat compile`: **Nothing to compile** (đã compile từ Day 2).
- `npx hardhat test`: **8/8 passing** (giữ nguyên sau khi sửa typing test).
- `npx tsc --noEmit`: **clean** — sửa 1 lỗi typing có từ trước trong test
  (test dùng `getContractFactory` trả về kiểu chung `BaseContract`; đã ép
  kiểu sang type `MomentNFT` sinh bởi TypeChain, không đổi logic test).

### Deploy script
- File: `contracts/scripts/deploy.ts`
- Lệnh: `npm run deploy:base` (= `hardhat run scripts/deploy.ts --network base`)
  từ thư mục `contracts/`.
- Biến môi trường duy nhất: `DEPLOYER_PRIVATE_KEY` (khóa ví deploy của
  Brown, dạng `0x...` 64 ký tự hex). Key **chỉ đọc từ env var**, không bao
  giờ hard-code, không ghi ra đĩa, không commit. `hardhat.config.ts` cũng
  chỉ lấy key từ env var này; nếu không có key thì network `base` không có
  signer nào và deploy sẽ lỗi ngay.
- Script làm đúng 3 việc rồi dừng: in chainId + địa chỉ deployer + số dư
  ETH → deploy `MomentNFT` → in địa chỉ contract + tx hash. **Không cấp
  role, không chuyển tiền, không động vào ví watcher.** Các bước sau deploy
  là bước riêng, cần duyệt riêng (xem §5).
- Đã kiểm chứng an toàn: chạy thử script khi **không có key** → lỗi rõ ràng
  ngay lập tức: `DEPLOYER_PRIVATE_KEY is not set (or not a 0x-prefixed
  32-byte hex key)...` — không có transaction nào được gửi.
- Gas deploy: chưa đo được khi chưa deploy thật (contract dùng optimizer +
  viaIR nên rẻ hơn mặc định; ước tính theo plan: deploy contract nhỏ dưới
  ~$1 trên Base). Con số thật sẽ thấy ở lúc deploy.

---

## 2. Tóm tắt contract MomentNFT — để Brown duyệt trước khi deploy

Đọc file gốc tại `contracts/contracts/MomentNFT.sol`. Dưới đây là bản tóm
tắt bằng tiếng Việt, không cần biết Solidity cũng hiểu được.

### Contract làm gì
- **MomentNFT** là một contract trên Base mainnet. Mỗi lần cổ phiếu NVDA
  (token NVDAc) biến động mạnh trong ngày (từ ±2%), một **"moment"** được
  mở — là một đợt mint giới hạn của một loại NFT sưu tầm (ERC-1155: mỗi
  moment là một mã token riêng, mint được nhiều bản nhưng có cap).
- Mỗi moment ghi sẵn: mã cổ phiếu (NVDA), ngày (YYYY-MM-DD), giá lúc mở,
  % biến động, số round Chainlink làm bằng chứng, giờ đóng cửa sổ, cap.
- **Ảnh + mô tả của NFT được vẽ ngay trong contract** (`uri()` trả về JSON
  + ảnh SVG 600×600: nền tối, xanh khi tăng / đỏ khi giảm, % biến động lớn,
  giá, ngày, số round, dòng "NOT SHARES - NO SHAREHOLDER RIGHTS"). Không
  cần server hay IPFS — ví và sàn đọc thẳng từ contract.

### Ai được làm gì
| Vai trò | Được làm |
|---|---|
| **Admin** — ví deploy của Brown (nhận `DEFAULT_ADMIN_ROLE` lúc deploy) | Cấp / thu hồi `WATCHER_ROLE` cho bất kỳ địa chỉ nào. Đây là quyền quản lý duy nhất. |
| **Watcher** — ví riêng của dự án (xem §4) | Mở moment mới (`createMoment`) và đóng sớm một moment (`closeMoment`). Không làm gì khác. |
| **Bất kỳ ai** | Mint moment đang mở (`mint`), miễn phí — chỉ trả gas. Hết cap hoặc hết giờ thì không mint được. |

### Cửa sổ mint + cap (mặc định)
- **Cửa sổ 4 giờ, cap 1.000 bản/moment** — quyết định sửa lại của Brown
  26/11/2026 21:40 (trước đó tối nay từng chốt 24h / 100.000.000, rồi đổi
  lại 4h / 1.000). Đây là số do watcher truyền vào mỗi lần mở moment,
  không hard-code trong contract. **Không ảnh hưởng vốn:** cap và closesAt
  chỉ là số uint256 lưu trong moment — lưu 1.000 tốn gas đúng bằng lưu 100
  hay 100.000.000; 4h tốn đúng bằng 24h. Gas mint do người mint trả, không
  phải dự án trả.
- Cooldown 60 phút giữa 2 moment và ngưỡng ±2% (±5% = moment hiếm) nằm ở
  **watcher offchain**, không nằm trong contract — contract chỉ tin
  watcher mở đúng lúc.
- Moment hiếm (`premium = true`) hiện **mint sẽ bị từ chối** cho tới khi
  x402 (Day 4, 29/11) xong — cố tình chặn để không ai mint chùa đường trả
  phí trước khi nó sẵn sàng.

### Contract KHÔNG làm được
- **Không tự đọc giá.** Contract không nối Chainlink — giá do watcher
  offchain đọc từ Chainlink rồi đưa vào lúc mở moment. Contract chỉ ghi
  lại số round làm bằng chứng.
- **Không mint vượt cap, không mint ngoài giờ, không mint moment không
  tồn tại** — tất cả đều bị chặn bằng `require`.
- **Không giữ tiền, không rút tiền.** Mint miễn phí nên contract không
  nhận ETH/USDC, không có hàm rút tiền — không có gì để bị rút.
- **Không nâng cấp được.** Deploy xong là cố định (không proxy). Nếu sau
  này phát hiện lỗi logic thì phải deploy contract mới và cập nhật
  frontend — nên bước review này là bước quan trọng nhất.

### Rủi ro / giới hạn chính (đọc trước khi duyệt)
1. **Tin tưởng watcher.** Contract tin hoàn toàn vào ví watcher: nếu key
   watcher lộ, kẻ xấu có thể mở moment giả (giá/ngày sai). Giảm thiểu: ví
   watcher riêng, chỉ giữ ~$1–2 ETH tiền gas, không giữ tài sản khác;
   admin (Brown) thu hồi `WATCHER_ROLE` bất cứ lúc nào bằng 1 giao dịch.
2. **Key admin (ví Brown).** Mất key admin = mất quyền quản lý role.
   **Đã có phương án sao lưu (quyết định của Brown 26/11 21:40):** sau khi
   deploy, ví deployer cấp `DEFAULT_ADMIN_ROLE` cho một ví thứ hai của
   Brown (địa chỉ do Brown cung cấp, qua biến `BACKUP_ADMIN_ADDRESS` của
   script deploy — 1 giao dịch, ~$0,01). Admin dự phòng có quyền ngang ví
   deployer (cấp/thu hồi role), chỉ dùng để sao lưu khi mất key chính.
   Không có timelock. Giữ key như mọi ví quan trọng khác.
3. **Feed 24/5.** Chainlink feed NVDA nghỉ cuối tuần (giữ giá cũ). Watcher
   kiểm tra độ tươi trước khi mở moment (không mở nếu feed quá cũ) — logic
   này nằm offchain, contract không tự kiểm tra.
4. **Mint miễn phí, không giới hạn mỗi ví.** Bất kỳ ai cũng mint được bao
   nhiêu tùy ý (quyết định của Brown 26/11 — không thêm giới hạn mỗi ví).
   Với cap 1.000 thì một người có thể gom nhiều bản (mint 1.000 bản tốn
   khoảng $10–50 gas nên vẫn có rào cản thực tế); đây là đồ sưu tầm miễn
   phí nên chấp nhận được.
5. **Không sửa được sau deploy.** Xem lại § "Không nâng cấp được" ở trên.

---

## 3. Đề xuất launch coin Zora

### 3 tên + symbol (Brown chọn 1)
| # | Tên | Symbol | Vì sao |
|---|---|---|---|
| **1 — KHUYẾN NGHỊ** | **Stock Moments** | **MOMENT** | Trùng tên sản phẩm, dễ nhớ, dễ tìm; không dùng trademark NVDA; rõ ràng là token cộng đồng xoay quanh các moment. |
| 2 | **Green Candle** | **CANDLE** | Meme "nến xanh" mỗi lần NVDA bật tăng; gắn với thẻ moment (xanh lên / đỏ xuống). Symbol hơi dài nhưng Zora chấp nhận (alt ngắn hơn: `GCNDL`). |
| 3 | **NVDA Moments** | **NVM** | Tên gọi thẳng, dễ tìm nhất cho người quan tâm NVDA — **nhưng CẢNH BÁO: dùng tên NVDA có rủi ro nhầm lẫn / trademark, dễ bị hiểu là token chính thức của NVIDIA; cần disclaimer mạnh hơn. Không khuyến nghị.** |

- Mô tả draft (dùng chung cho cả 3): *"Community coin for Stock Moments —
  collectible moments from big NVDA moves on Base. NOT NVDA stock. No
  shareholder rights. Entertainment / community only."*
- Tất cả các phương án đều tuân thủ: coin mới hoàn toàn, launch trong mùa
  thi trên Zora; **không bao giờ claim coin là cổ phiếu NVDA hay cho quyền
  cổ đông** (§6.7 trong bản nghiên cứu luật).

### Art
- File draft: `zora/coin-art-draft.png` (2,6 MB, PNG vuông).
- Đã xem lại bằng mắt: đúng phong cách house style — tối, cinematic, một
  nhân vật nam nhìn nghiêng phải, nến xanh phát sáng bốc lên phía sau, đồng
  vàng bay lơ lửng, **không có chữ**. Tông xanh lá khớp với thẻ moment.
- Art này là **bản draft** — Brown duyệt (hoặc yêu cầu vẽ lại) trước khi
  launch. Khi launch, art + metadata phải được upload qua Zora Metadata
  Builder để lấy URI (thường là IPFS) — bước này làm trong ngày 3.

### SDK — đã kiểm chứng lại tối nay (docs.zora.co)
- Package `@zoralabs/coins-sdk` **0.8.0** (chưa cài — cài ở ngày 3):
  `npm install @zoralabs/coins-sdk viem`.
- Gọi tạo coin (high-level, gửi tx + chờ receipt):
  `createCoin({ call, walletClient, publicClient })` — `call` do
  `createCoinCall(args)` build trước. **SỬA 26/11 (kiểm chứng từ SDK 0.8.0
  đã cài):** dạng positional `createCoin(args, walletClient, publicClient)`
  đã cũ, không còn đúng.
  Low-level cho wagmi: `createCoinCall()` trả về calldata thô.
- Tham số (`CreateCoinArgs`, theo docs):
  `creator` (địa chỉ ví Brown), `name`, `symbol`,
  `metadata: { type: "RAW_URI", uri }` (URI từ Metadata Builder),
  `currency` — **khuyến nghị `ETH`** (pool giao dịch bằng ETH),
  `chainId` (mặc định Base `8453`),
  `startingMarketCap` — **SỬA 26/11 (kiểm chứng từ SDK 0.8.0 đã cài):**
  `createCoinCall` KHÔNG chuyển `startingMarketCap` vào call — Zora API
  áp dụng mặc định của nó, theo docs là **LOW**. Kiểm tra giá khởi điểm
  của coin sau khi launch.  `platformReferrer?`, `additionalOwners?`, `payoutRecipientOverride?`
  (mặc định = creator, tức ví Brown nhận phần thưởng creator),
  `skipMetadataValidation?` (không bật).
- Metadata: dùng `createMetadataBuilder().withName().withSymbol()
  .withDescription()` để upload art + sinh URI (SDK tự validate URI).
- Số liệu đã kiểm chứng: tạo coin **chỉ tốn gas (~$0,02–0,10 trên Base,
  không phí tạo)**; supply cố định 1 tỷ; pool Uniswap V4 từ lúc launch; phí
  giao dịch 1% (creator nhận 0,5% volume). **Sniper tax 99% giảm dần về 1%
  trong 10 giây đầu — không mua ngay giây launch.**
- ZoraFactory (tham khảo, SDK tự xử lý): `0x777777751622c0d3258f214F9DF38E35BF45baF3`.

### Các bước ngày 3 + cần Brown ở đâu
1. Brown **duyệt tên + symbol + art** (chọn 1 trong 3 tên trên).
2. Upload art + build metadata URI bằng Zora Metadata Builder.
3. Chạy `createCoin` — **ví Brown ký giao dịch tạo coin** (chỉ tốn gas).
   `msg.sender` của giao dịch này chính là creator của coin.
4. Ghi lại địa chỉ coin + tx hash → đưa vào frontend `.env.local`.

---

## 4. Kế hoạch ví watcher (chưa tạo — chỉ ghi bước)

- **Ví watcher là ví MỚI, riêng cho dự án. KHÔNG phải ví chính của Brown.**
  Nó chỉ giữ tiền gas (~$1–2 ETH trên Base) và chỉ có quyền mở/đóng
  moment. Không giữ USDC, không mua bán gì.
- **Muse không tạo key, không chạm vào key.** Các bước:
  1. Brown tự tạo một ví mới trong app ví của anh (ví mới hoàn toàn).
  2. Brown chuyển **~$1–2 ETH trên Base** từ ví chính sang ví watcher
     mới này (tiền gas cho các lần mở/đóng moment).
  3. Brown gửi **địa chỉ ví watcher (public)** cho Muse — chỉ địa chỉ,
     không bao giờ gửi private key / seed.
  4. Sau khi deploy MomentNFT, Brown (ví deployer) ký giao dịch cấp
     `WATCHER_ROLE` cho địa chỉ ví watcher.
  5. Private key của ví watcher nằm trong `watcher/.env` **trên máy chạy
     watcher (laptop của Brown qua OpenClaw)** — do Brown tự đặt vào, Muse
     không bao giờ thấy key. File `.env` đã có trong `.gitignore`, không
     bao giờ commit.
- Nếu key watcher lộ / watcher bị lạm dụng: Brown thu hồi `WATCHER_ROLE`
  bằng 1 giao dịch từ ví deployer, rồi tạo ví watcher mới.

---

## 5. Checklist ngày 3 (28/11) — theo thứ tự

| # | Bước | Cần Brown |
|---|---|---|
| 1 | **Review contract** — đọc §2 của log này (hoặc code gốc `contracts/contracts/MomentNFT.sol`) | **Duyệt / từ chối deploy** |
| 2 | **Deploy MomentNFT** — `npm run deploy:base` với `DEPLOYER_PRIVATE_KEY` | **Ví Brown ký** (deploy tx, gas < ~$1) |
| 3 | Ghi địa chỉ contract vào `frontend/.env.local` | — |
| 4 | **Tạo ví watcher mới + nạp ~$1–2 ETH** (xem §4) | **Brown tạo ví + chuyển ETH + gửi địa chỉ** |
| 5 | **Cấp `WATCHER_ROLE`** cho ví watcher | **Ví deployer của Brown ký** |
| 6 | **Launch coin Zora** — duyệt tên/symbol/art (§3) → upload metadata → `createCoin` | **Duyệt tên/symbol/art + ví Brown ký** (chỉ tốn gas) |
| 7 | Nối watcher → `createMoment` (thay dòng log dry-run bằng tx thật) + frontend (price card + nút mint) trỏ vào contract đã deploy | — |
| 8 | Kiểm tra end-to-end (đọc contract từ frontend, watcher poll live) — **không tạo moment giả trên mainnet**; moment thật đầu tiên chỉ mở khi NVDA biến động thật ±2% | — |

## 6. Phiên bản (ngày 3)

Hardhat 2.30.0 + toolbox 6.1.2 + OpenZeppelin 5.6.1; Solidity 0.8.28
(cancun, optimizer + viaIR); viem 2.58.7; wagmi 2.19.5; Next 16.4.6;
`@zoralabs/coins-sdk` **0.8.0** (cài ở ngày 3); `@x402/*` 2.32.0 (Day 4).
Chainlink NVDA feed `0x04689a41629776563E6822F76f2e57D148d28513` — đã đọc
live ngày 2: "Coinbase NVDA", $151.53047041, round 36893488147419105151.

## UPDATE 26/11/2026 tối — thông số bước 2 (quyết định của Brown) + ảnh hưởng vốn

- Cửa sổ mint **24h**, cap **100.000.000**/moment (thay mặc định 4h / 100).
- **Không giới hạn mint mỗi ví** (ai cũng mint được).
- **Không thêm admin dự phòng** (chỉ ví deploy của Brown).
- **Moment premium:** moment hiếm (±5%) mint trả phí bằng USDC qua x402 (Day 4); giá mặc định trong thiết kế là **0,50 USDC/mint** (`premiumPriceUsdc = 500000`); USDC về ví Brown (payout recipient); facilitator 1.000 lần đầu/tháng miễn phí — premium là **nguồn thu, không phải chi phí**. Giá premium chưa chốt hẳn — Brown quyết ở Day 4 hoặc giữ 0,50 USDC.
- **Kết luận vốn: 4 thông số trên KHÔNG làm tăng vốn đầu tư.** Tổng vốn vẫn **~$10–20** như kế hoạch (deploy <~$1, ví watcher ~$2–5 tiền ETH làm gas, tạo coin Zora ~$0,02–0,10 gas, demo vài USDC).
- **Sửa lại con số đã nói trước đây:** ví watcher chỉ cần nạp **~$2–5 TIỀN ETH** (gas), không phải 1–2 ETH.

## UPDATE 26/11/2026 tối muộn — thông số bước 2 SỬA LẠI (quyết định của Brown 21:40, thay bản 21:33)

- Cửa sổ mint **4h**, cap **1.000**/moment (bản trước tối nay: 24h / 100.000.000 — đã đổi lại).
- **Không giới hạn mint mỗi ví** (ai cũng mint được) — giữ nguyên.
- **Thêm admin dự phòng** (thay quyết định trước "không thêm"): sau deploy, ví deployer cấp `DEFAULT_ADMIN_ROLE` cho ví thứ hai của Brown (địa chỉ do Brown cung cấp, qua biến `BACKUP_ADMIN_ADDRESS` của script deploy). Admin dự phòng có quyền ngang ví deployer, chỉ để sao lưu khi mất key chính.
- **Moment premium: giữ giá mint** — moment hiếm (±5%) giá **0,50 USDC**/mint như thiết kế; USDC về ví Brown; facilitator miễn phí 1.000 lần đầu/tháng.
- **Ảnh hưởng vốn: vẫn KHÔNG tăng.** Cap 1.000 / cửa 4h tốn gas đúng bằng mọi con số khác (uint256). Thêm admin dự phòng chỉ là 1 giao dịch cấp quyền ~$0,01. Tổng vốn vẫn **~$10–20** như kế hoạch.
- Lưu ý: với cap 1.000, câu chuyện "sưu tầm giới hạn" trở lại; một người vẫn có thể gom nhiều bản (mint 1.000 bản tốn ~$10–50 gas) — chấp nhận được với đồ miễn phí.

## DEPLOYED 26/11/2026 ~22:32 — MomentNFT live on Base mainnet

- Contract: **0x6620Bb25dacDe20742190e378F9Fa06bd866160C**
- Deploy tx: **0x0ee0c1002c1117666655157cc01e872f896e69f3ffe50b47d70666d65d6a03b0** (block 62583300, status 1, gas 2.779.618)
- Deployer: **0x91b3869f46278e4710d41AfD811c093ae76D7Ac9** (Brown's wallet)
- Verified onchain (public Base RPC, 22:32): deployed bytecode **matches the compiled artifact exactly** (24.920 bytes); deployer holds DEFAULT_ADMIN_ROLE; contract supports ERC1155; nextMomentId = 0 (no moments yet).
- Frontend .env.local updated with NEXT_PUBLIC_MOMENT_NFT_ADDRESS.
- **Backup admin: NOT granted.** The deploy script threw after the deploy: "BACKUP_ADMIN_ADDRESS is set but is not a valid address." The deploy itself was unaffected — Brown's wallet is currently the sole admin. Fix: new script scripts/grant-backup-admin.ts (+ npm script `grant:backup-admin`) grants the role without redeploying; needs the correct second-wallet address from Brown.
- deploy.ts improved: BACKUP_ADMIN_ADDRESS is now validated BEFORE deploying, so a typo fails fast instead of after the deploy tx.

## Backup admin address — provided by Brown 26/11/2026 22:45

- Second wallet: **0xbda8dfd4e0ade15b0a02da318777764ec1ac6987**
- Checked onchain 22:45: format valid, NOT yet an admin, wallet holds 0.00179 ETH (active wallet).
- Grant command (run from contracts/, deployer key in Brown's shell only):
  `CONTRACT_ADDRESS=0x6620Bb25dacDe20742190e378F9Fa06bd866160C BACKUP_ADMIN_ADDRESS=0xbda8dfd4e0ade15b0a02da318777764ec1ac6987 DEPLOYER_PRIVATE_KEY=0x... npm run grant:backup-admin`
- Status: awaiting Brown to run the grant.

## Grant script missing on Brown's laptop — fixed 26/11/2026 22:49

- Brown ran `npm run grant:backup-admin` and got "Missing script: grant:backup-admin".
- Cause: his local zip was downloaded at 22:02, BEFORE the grant script + npm script were added (22:33–22:34). His copy simply doesn't have the file. Not his mistake.
- Fix: rebuilt contracts-deploy.zip (v2, includes grant-backup-admin.ts + updated package.json + deploy.ts validation fix) and sent a new link: https://muse.ai/files/1273414989197792/1460260642218386/5lte9p5otdtrr9r7wjz69knp/contracts-deploy.zip (expires 28/11 ~22:49 +07).
- He extracts it OVER the old contracts folder (node_modules stays, no reinstall needed), then runs the full command WITH the env vars (he had also run the bare npm command without them).

## SECOND DEPLOY 26/11/2026 ~22:55 — Brown ran the deploy script again

- Brown's terminal output showed "MomentNFT deployed at: 0x3D8D..." — that is the
  DEPLOY script's output, not the grant script's. He re-ran the deploy command
  (with the env vars) instead of `npm run grant:backup-admin`, so a SECOND
  MomentNFT contract was created. Extra gas ~2,78M (< ~$1) — no other harm.
- Contract #2: **0x3D8D26CB24C2074a78c148E007933D67f0434b54**
  Deploy tx: **0x20e869bdf8ef1e95fdff34658ec11158da98e3dcc89f1f0a2f613cf651ce3b80**
  (block 62590601, status 1, gas 2.779.618, deployer 0x91b3...7Ac9 — same wallet)
  Grant tx: **0x15b5c0e2a43374a789294d6a12795f5dd0c483da3d4e87e9f4e78d76644b38e7**
  (status 1, gas 50.919, to contract #2)
- Verified onchain 22:55: contract #2 bytecode matches the artifact exactly;
  deployer admin ✓, backup admin (0xbda8...6987) ✓; nextMomentId 0; ERC1155 ✓.
- Contract #1 (0x6620...160C) has NO backup admin and NO moments — unused and
  harmless (holds no funds). DECISION: contract #2 is the official contract;
  frontend .env.local updated to 0x3D8D...; contract #1 is ignored from here on.

## Coin name CHOSEN 26/11/2026 23:01 — NVDA Moments / NVM

- Brown picked option 3 (NVDA Moments — NVM) via the options widget, after
  seeing the trademark/confusion warning in the message.
- Mitigation (per prep-log §3): use a STRONGER disclaimer in the coin
  description — add "Not affiliated with, endorsed by, or connected to
  NVIDIA Corporation." Full description:
  "Community coin for Stock Moments — collectible moments from big NVDA
  moves on Base. NOT NVDA stock. No shareholder rights. Not affiliated
  with, endorsed by, or connected to NVIDIA Corporation. Entertainment /
  community only."
- Art approval still pending (draft: zora/coin-art-draft.png).
- Next: art approval → upload art + metadata (Zora Metadata Builder / SDK)
  → createCoin (Brown's wallet signs, gas only) → record coin address.

## Art APPROVED 26/11/2026 ~23:02 — coin launch prep starts

- Brown approved the coin art draft (zora/coin-art-draft.png) as-is.
- Coin: NVDA Moments / NVM; description with strengthened disclaimer
  ("Not affiliated with, endorsed by, or connected to NVIDIA Corporation.").
- Launch prep (subagent, 23:02): install @zoralabs/coins-sdk 0.8.0, write
  create-coin script, test metadata upload with the approved art, dry-run
  createCoin call construction. NO transaction, NO private key — Brown signs
  the creation tx himself when the prep is verified.

## Watcher wallet — address provided by Brown 26/11/2026 23:14

- Watcher wallet: **0x6D6c423Fce3E7B214626a17F66AF866bfd49D171**
- Checked onchain 23:14: format valid, NOT yet a watcher, balance **0.001 ETH**
  (~$3 — right in the ~$2–5 gas-money range).
- Grant command (run from contracts/, deployer key in Brown's shell only):
  `CONTRACT_ADDRESS=0x3D8D26CB24C2074a78c148E007933D67f0434b54 WATCHER_ADDRESS=0x6D6c423Fce3E7B214626a17F66AF866bfd49D171 DEPLOYER_PRIVATE_KEY=0x... npm run grant:watcher-role`
- NOTE: the grant-watcher-role script was added AFTER the v2 zip (22:49), so
  Brown needs the v3 zip: https://muse.ai/files/1273414989197792/1007796198452994/794o8eizvg033ht7asmufes6/contracts-deploy.zip (expires 28/11 ~23:15 +07).
  Extract over the old contracts folder (node_modules stays).
- Status: awaiting Brown to run the grant.
