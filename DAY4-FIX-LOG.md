# Day-4 fix log — Stock Moments, Option A (27/11/2026)

Scope: fix the MomentNFT contract so rare (±5%) moments can mint via a
USDC payment (x402 Exact scheme), review it, test it, and prepare the
deploy package Brown runs on his laptop. **No mainnet transactions, no
keys, no changes to live contract #2, the Zora coin, watcher, or
frontend.** Brown approved Option A 27/11 20:52.

Read first: `DAY4-X402-LOG.md` (the blocker), `DAY2-LOG.md` + `DAY3-PREP-LOG.md` (deploy-package flow).

---

## 0. ⚠️ CORRECTION — the USDC address in earlier notes was WRONG

**The address `0x833589fCD6eDb6E08f4c7C32D4f71b54bd029029` that appears in
the task brief, in `DAY4-X402-LOG.md` §3, and in
`../files/day1-verification-20261126.md` is NOT USDC.** It matches nothing
on Basescan. It looks like a transcription error that propagated through
the workspace (`...bdA02913` → `...bd029029`).

**Correct native USDC on Base: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`**
— confirmed 27/11/2026 from four independent angles, all agreeing
character-for-character:
- **Basescan live token page** (crawled 27/11 13:54 UTC): USDC (USDC),
  FiatTokenProxy, 12.79M holders, ~$4.28B onchain market cap, at
  `0x833589fcd6edb6e08f4c7c32d4f71b54bda02913`.
- **Installed `@x402/evm` 2.32.0 code** (`exact/server/index.js`,
  `DEFAULT_ASSETS` for `eip155:8453`): asset
  `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, name "USD Coin",
  version "2", decimals 6.
- Six independent web sources (Polynopsis, cherry.fun,
  stablecoininsider, thecrypto.app, topofbase, chainitor) — all list the
  same address; all distinguish it from the old bridged USDbC
  (`0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA`), which is a different token.
- The wrong `...bd029029` variant appears in NONE of the search results.

**This is why the re-confirm step mattered:** had the wrong address been
hardcoded, every premium mint would have called a dead address (no code
→ silent no-op or revert) and the paid path would never have worked.
The fix uses the verified address everywhere (contract, deploy script,
this log). Correction notes were appended to `DAY4-X402-LOG.md` and to
`../files/day1-verification-20261126.md` so the typo cannot be reused.

---

## 1. Design — EIP-3009, not transferFrom

### What the x402 client actually builds (verified from installed code)

Read from `frontend/node_modules/@x402/evm/dist/cjs` (2.32.0), never
from memory:
- Scheme: **Exact**, EIP-3009 `transferWithAuthorization`.
- Authorization type (field order): `TransferWithAuthorization(address
  from, address to, uint256 value, uint256 validAfter, uint256
  validBefore, bytes32 nonce)`.
- EIP-712 domain: `{ name, version, chainId, verifyingContract: asset }`
  — the client takes `name`/`version` from the payment requirements'
  `extra` field, which the server fills from the default asset:
  **name "USD Coin", version "2"** for Base USDC.
- The client's `signEIP3009Authorization` signs exactly that typed
  data; the payload carries one 65-byte `signature`, which the frontend
  splits into (v, r, s) when calling the contract.
- The token contract itself verifies the signature against its own
  domain — the MomentNFT contract never handles domain parameters.

### Why EIP-3009 (chosen) over transferFrom (fallback)

- **EIP-3009 is what x402 Exact IS.** The x402 client produces an
  EIP-3009 authorization, not an ERC-20 approval. Using it means the
  paid mint is a genuine x402 settlement — the thing the $10,000 x402
  prize judges.
- **Atomic, one transaction.** Payment + mint settle together: if the
  USDC call reverts (bad signature, wrong value, expired, reused nonce,
  insufficient balance) the whole tx reverts. There is no state in
  which the user paid but got no NFT, and no state in which they minted
  without paying.
- **No extra user step.** `transferFrom` would need a separate `approve`
  transaction from the user first (2 txs, worse UX), and the approval
  is not something the x402 client produces.
- The fallback was NOT needed: EIP-3009 onchain is straightforward
  (one external call), and USDC on Base is a FiatTokenV2 with native
  `transferWithAuthorization`. No silent switch was made.

### The new function

```solidity
function mintPremium(
    uint256 momentId,
    uint256 amount,
    uint256 validAfter,
    uint256 validBefore,
    bytes32 nonce,
    uint8 v,
    bytes32 r,
    bytes32 s
) external
```

1. Checks (all revert with a named message): moment exists, window
   open, amount > 0, moment IS premium, premiumPriceUsdc > 0
   (a misconfigured 0-price premium moment must not mint for free),
   under cap, `validBefore > block.timestamp` (clear expiry error;
   USDC also enforces the window).
2. `value = premiumPriceUsdc * amount` — computed **onchain from the
   moment's stored price**, never taken from the caller. The signed
   authorization must match this exact value or USDC's signature check
   fails → underpayment is impossible.
3. `IERC3009(USDC).transferWithAuthorization(msg.sender, TREASURY,
   value, validAfter, validBefore, nonce, v, r, s)` — **payment first**.
4. `_mint(msg.sender, momentId, amount, "")` + `MomentMinted` event
   (same event as the free mint; premium mints are distinguishable
   onchain by the accompanying USDC Transfer to TREASURY in the same tx).

### What did NOT change

- `mint()` is byte-for-byte the same logic (comment updated): free
  mints only, still reverts for premium moments — the paid path cannot
  be bypassed, not even by the admin (there is no role that bypasses
  the `!m.premium` check, and `mintPremium` always pays).
- `createMoment` / `closeMoment` / `isWindowOpen` / `uri()` / metadata:
  untouched. Cap 1,000, window 4h, no per-wallet limit, premium price
  0.50 USDC — all as Brown decided 26/11 21:40.
- `WATCHER_ROLE`, `DEFAULT_ADMIN_ROLE`, deployer-as-admin: untouched.
- `TREASURY = 0x91b3869f46278e4710d41AfD811c093ae76D7Ac9` (Brown's
  deployer wallet) stays a hardcoded constant — an EOA, needs no code,
  fully testable as-is.

### One deliberate deviation from the brief: USDC is a constructor arg

The brief said to hardcode the USDC address. The contract instead takes
it as an **immutable constructor argument** (`address public immutable
USDC`), and `scripts/deploy.ts` hardcodes the verified address (not an
env var) when deploying. Reason: a source-code constant cannot be
tested against a mock — the mock lives at a different address, and a
call to an empty address succeeds vacuously, so the payment tests
would have passed without testing anything. The immutable is set once
at deploy and can never change afterwards, so the safety property is
identical; the deploy script pins the address so it cannot be
mistyped. `TREASURY` stays a constant (see above).

---

## 2. Security notes

- **Replay protection:** USDC enforces one-time nonce use per
  authorizer (`authorizationState`). A nonce can be spent once; the
  contract relies on USDC's enforcement and keeps no nonce state of
  its own. Test: reusing a nonce reverts.
- **Expiry window:** `validBefore` is checked explicitly by the
  contract (clear error) and enforced again by USDC; `validAfter` is
  enforced by USDC (strict `block.timestamp > validAfter`). The x402
  default validity window is 1 hour.
- **Exact amount:** the value is computed onchain; the authorization
  the user signed must cover exactly `premiumPriceUsdc * amount`.
  Overpaying in the signed value also fails (signature mismatch) —
  the user pays exactly the listed price, never more.
- **Order (payment before mint):** the USDC call is the only external
  call, and it happens before `_mint`. If it reverts, nothing changes.
  If it succeeds, the mint follows in the same tx. There is no
  interleaving in which payment and mint can disagree.
- **Reentrancy:** USDC's `transferWithAuthorization` makes no calls
  back into the sender or the recipient (FiatTokenV2 internal
  `_transfer`, no ERC-777 hooks, no callbacks), and TREASURY is an
  EOA. The only state change after the external call is `_mint` + the
  event. There is no reentrancy vector, so no `ReentrancyGuard` was
  added — the diff stays minimal, and the reasoning is recorded here.
- **`from` is always `msg.sender`:** the authorization must be signed
  by the minter. Nobody can spend someone else's authorization (USDC
  recovers the signer and requires it to equal `from`).
- **No funds held:** USDC goes straight to TREASURY, never to the
  contract. The contract holds no ETH/USDC, has no withdraw function,
  and there is nothing to drain. `mintPremium` is nonpayable.
- **Admin cannot redirect or bypass:** USDC and TREASURY are
  immutable; no setter, no role, no upgrade path. The admin's only
  powers remain role management (as in contract #2).

---

## 3. Exact diff per file

```
contracts/
├── contracts/MomentNFT.sol   — + IERC3009 interface (v,r,s overload only)
│                              + USDC immutable (constructor arg) + TREASURY
│                                constant + mintPremium() + updated comments
│                              (mint/createMoment/closeMoment/uri unchanged)
├── contracts/MockUSDC.sol    — NEW, TEST ONLY (never deployed to mainnet):
│                              faithful EIP-3009 mock — EIP712 domain
│                              "USD Coin"/"2", real signature recovery,
│                              validAfter/validBefore checks, one-time
│                              nonces, balance check
├── test/MomentNFT.test.ts    — deploy() now deploys MockUSDC + passes its
│                              address; + 12 mintPremium tests (§4)
├── scripts/deploy.ts         — passes the verified USDC address (hardcoded
│                              constant in the script) to the constructor;
│                              prints USDC + TREASURY after deploy
├── DEPLOY-GUIDE.md           — rewritten for the FIXED contract: same flow,
│                              post-deploy steps (grant WATCHER_ROLE +
│                              backup admin), USDC/TREASURY check after deploy
└── (unchanged) hardhat.config.ts, package.json, grant scripts, tsconfig
```

---

## 4. Tests — 20/20 passing (was 8/8)

`npx hardhat test` — **20 passing, 0 failing** (2s). `npx hardhat
compile`: 7 files, clean. `npx tsc --noEmit`: clean.

Original 8 (unchanged, still green): open-moment roles, bad dateLabel,
mint-to-cap, mint-after-close, free-mint-reverts-for-premium, 3 uri tests.

New 12 (`describe("MomentNFT.mintPremium")`, all against MockUSDC with
real EIP-712 signatures — the same typed data the x402 client signs):

| # | Test | Result |
|---|---|---|
| 1 | Premium mint succeeds with a valid authorization — NFT +1, totalSupply +1, alice USDC −0.50, TREASURY +0.50, nonce spent, `MomentMinted` emitted | ✔ |
| 2 | Multi-mint charges price × amount (3 × $0.50 = $1.50) | ✔ |
| 3 | Reverts for a non-premium moment ("moment is not premium") | ✔ |
| 4 | Reverts when the signed value ≠ price ("invalid signature" — no underpayment) | ✔ |
| 5 | Reverts with an expired authorization ("authorization expired") | ✔ |
| 6 | Reverts with a not-yet-valid authorization ("not yet valid") | ✔ |
| 7 | Reverts on reused nonce ("authorization is used or canceled" — no replay, no double charge) | ✔ |
| 8 | Reverts with insufficient USDC balance ("transfer amount exceeds balance") | ✔ |
| 9 | Reverts after the window closes | ✔ |
| 10 | Reverts above the cap | ✔ |
| 11 | Reverts when the premium price is 0 ("premium price must be > 0") | ✔ |
| 12 | Free `mint()` still reverts for premium moments (paid path cannot be bypassed) | ✔ |

Gas note: the mock's `transferWithAuthorization` mirrors real USDC's
checks; the only untested-by-mock item is USDC's own implementation
itself (Circle's audited FiatTokenV2) — the contract only calls its
public interface.

---

## 5. Deploy — measured + package

- **Deploy gas (measured locally, Hardhat network): 2,971,659**
  (contract #2 was 2,779,618 — the +192k is `mintPremium` + the extra
  immutable). At Base gas prices this is well under $1, as before.
- **Deploy package (same Terminal zip flow as 26/11):**
  `build/contracts-deploy-v4.zip` (86,262 bytes, 16 files) — the
  `contracts/` folder: MomentNFT.sol, MockUSDC.sol, test, scripts
  (deploy / grant-backup-admin / grant-watcher-role), package.json +
  lock, hardhat.config.ts, tsconfig.json, .gitignore, DEPLOY-GUIDE.md.
  No node_modules / artifacts / cache / typechain-types / .env.
  Brown extracts it OVER the old contracts folder (node_modules stays).

### Steps Brown runs (from DEPLOY-GUIDE.md — same flow as 26/11)

1. `cd contracts` (after extracting the zip over the old folder).
2. **Export vars on their own lines first** (the shell-var trap from
   26/11 — a var set without `export` is invisible to the script):
   ```
   export DEPLOYER_PRIVATE_KEY=0x...
   export BACKUP_ADMIN_ADDRESS=0xbda8dfd4e0ade15b0a02da318777764ec1ac6987
   ```
   Check: `echo ${#DEPLOYER_PRIVATE_KEY}` must print **66**.
3. `npm run deploy:base` — prints the new contract address, USDC,
   TREASURY, and the deploy tx hash.
4. **Verify the two printed lines match:** USDC
   `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, TREASURY
   `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9`. If either differs,
   STOP and tell Muse — do not proceed.
5. Grant `WATCHER_ROLE` to the watcher wallet
   (`0x6D6c423Fce3E7B214626a17F66AF866bfd49D171`) on the NEW contract:
   ```
   export CONTRACT_ADDRESS=0x... (new contract)
   export WATCHER_ADDRESS=0x6D6c423Fce3E7B214626a17F66AF866bfd49D171
   npm run grant:watcher-role
   ```
   (If the backup-admin grant was skipped at deploy time, run
   `npm run grant:backup-admin` with CONTRACT_ADDRESS +
   BACKUP_ADMIN_ADDRESS set.)
6. Send Muse: new contract address + deploy tx hash + the 2 grant tx
   hashes. **Do NOT run the watcher against the new contract until
   Muse confirms the address swap + re-verification.**

Expected output (deploy): `MomentNFT deployed at: 0x...`, `USDC
(immutable): 0x833589fC...`, `TREASURY (immutable):
0x91b3869f...`, `Deploy tx hash: 0x...`, plus the backup-admin grant
lines if BACKUP_ADMIN_ADDRESS was set.

### What happens after deploy (Muse's steps, no Brown action needed
### except the final live test)

1. Verify the new contract onchain (public Base RPC): bytecode matches
   the compiled artifact byte-for-byte; `USDC()` /
   `TREASURY()` read back correctly; deployer + backup admin hold
   DEFAULT_ADMIN_ROLE; watcher holds WATCHER_ROLE; `nextMomentId` = 0.
2. Update the contract address in `watcher/src/config.ts` +
   `frontend/.env.local` (NOT done in this pass — the address does not
   exist yet).
3. Wire x402 in the frontend (Day-4 wiring): the mint button for a
   rare moment builds the EIP-3009 authorization via the x402 client
   (payment requirements: asset = USDC above, amount = $0.50,
   payee = TREASURY, validity 1h), splits the signature into (v, r, s),
   and calls `mintPremium`. Free mints stay exactly as they are.
4. Live paid-mint test (Brown runs it himself, small real money):
   wait for a real ±5% NVDA move (or a watcher dry-run first to
   confirm the trigger), connect a wallet holding ~$1 USDC + a little
   Base ETH, click the rare moment's mint button, sign the USDC
   authorization (check the payee is Brown's
   `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9` before signing), then
   sign/submit the mint tx. Check: NFT balance +1, USDC −$0.50,
   Basescan shows both the USDC transfer and the mint in the same tx.
   Total test cost: ~$0.50 USDC + a few cents of gas.
5. Contract #2 (0x3D8D…) is abandoned like #1 was — it holds no funds
   and has no moments; nothing needs to be done with it. **The watcher
   must NOT be started against the new contract until steps 1–2 are
   confirmed**, or a ±5% move would open a moment on an unverified
   address.

---

## 6. Versions

Hardhat 2.30.0 + toolbox 6.1.2 + OpenZeppelin 5.6.1; Solidity 0.8.28
(cancun, optimizer + viaIR); x402 packages verified from disk:
`@x402/core` 2.32.0 + `@x402/evm` 2.32.0 (frontend/node_modules).
No packages installed in this pass. No transactions sent. No keys
generated, printed, or stored.
