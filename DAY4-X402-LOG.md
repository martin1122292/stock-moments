# Day-4 x402 log — Stock Moments (27/11/2026)

Scope: implement the x402 paid mint for RARE (±5%) moments.
**Outcome: STOPPED — the deployed contract cannot support an x402-paid mint.
No code was changed, no package installed, no transaction sent, no key
generated/printed/stored. This log is the design investigation + the blocker
+ the paths forward, for Brown's decision.**

Onchain facts used (verified earlier, not re-verified here except where noted):
- MomentNFT (official, contract #2): `0x3D8D26CB24C2074a78c148E007933D67f0434b54`
  (Base 8453). Deployed 26/11/2026; bytecode verified byte-for-byte against
  the compiled artifact. Cap 1,000 per moment, window 4h.
- Zora coin NVDA Moments (NVM): `0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd`
  (unaffected by anything in this log).
- Watcher wallet holds WATCHER_ROLE on contract #2 (granted 27/11).
- No moments exist yet on contract #2 (`nextMomentId` = 0, checked Day 3).

---

## 1. Design investigation — the blocker

### What the deployed `mint()` actually does

`contracts/contracts/MomentNFT.sol`, `mint()` (lines ~150–160):

```solidity
function mint(uint256 momentId, uint256 amount) external {
    Moment storage m = moments[momentId];
    require(m.exists, "MomentNFT: moment does not exist");
    require(isWindowOpen(momentId), "MomentNFT: mint window is closed");
    require(amount > 0, "MomentNFT: amount must be > 0");
    require(!m.premium, "MomentNFT: premium mint not enabled yet (x402, Day 4)");
    require(totalSupply(momentId) + amount <= m.cap, "MomentNFT: cap exceeded");
    _mint(msg.sender, momentId, amount, "");
    emit MomentMinted(momentId, msg.sender, amount);
}
```

The compiled ABI (checked this pass, `contracts/artifacts/.../MomentNFT.json`)
confirms it: the contract has exactly ONE mint function, `nonpayable`, and
**zero payable functions**. There is no `mintPremium`, no USDC `transferFrom`,
no EIP-3009 handling, no facilitator/treasury address, no signature check,
and no function that can flip a moment's `premium` flag (only `closeMoment`
touches `closesAt`). `createMoment` sets `premium` once, immutably.

The contract is NOT upgradeable (Day-3 review). The deployed bytecode is the
code above — nothing can be added to it.

### Why the designed flow cannot work

The Day-4 design was: the mint button for a RARE moment first takes the
$0.50 USDC payment via x402 to Brown's wallet, and only on successful
settlement submits the mint tx.

That flow is impossible on this contract, because the mint tx itself always
reverts for a premium moment — `require(!m.premium)` applies to every caller
(the minter, the watcher, the admin; there is no role that bypasses it).
x402 can settle the USDC payment (the facilitator moves the money), but no
facilitator, relayer, or server can make the contract mint: the only
function that mints refuses premium moments unconditionally.

**If the payment flow were built literally, a user would pay $0.50 USDC and
then the mint transaction would revert — money taken, no NFT delivered.**
That is why this pass stopped instead of implementing it.

### How the gap happened

The Day-2 contract comment says premium moments "revert here on purpose so
the paid path cannot be bypassed before x402 is wired in" — but no
payment-accepting mint function was ever written. The revert was a
placeholder, not a hook: there is nothing for Day 4 to wire the payment
into. The Day-3 review caught "not upgradeable" but not that the premium
mint has no onchain path at all.

### Live consequence if nothing changes

The watcher (Day-3 wiring) opens a moment with `premium = true` and
`premiumPriceUsdc = 500_000` on any ±5% NVDA move. The first real ±5% move
would create a moment that NOBODY can mint — a dead moment in the gallery,
with a mint button that can never succeed. Free (±2%) moments are
unaffected and mint fine.
Mitigating fact: the watcher is not running yet (Brown has not placed the
watcher key / started it), so no moment exists and nothing is live at risk
right now. The decision below should be made before the watcher goes live.

---

## 2. x402 v2 API — verified from the installed packages

Checked this pass against the packages on disk (never from memory):

| Fact | Evidence |
|---|---|
| `@x402/core` **2.32.0** + `@x402/evm` **2.32.0** installed | `frontend/node_modules/@x402/`, `frontend/package.json` |
| `@x402/fetch` and `@x402/next` **NOT installed** | No such dirs under `frontend/node_modules/@x402/` (the Day-1 `wrapFetchWithPayment` / `withX402` pattern needs them) |
| Watcher has **no x402** | `watcher/package.json` deps: only `dotenv`, `viem` |
| Scheme: **Exact**, EIP-3009 `TransferWithAuthorization` | `@x402/evm` README: "EVM implementation of the x402 payment protocol using the Exact payment scheme with EIP-3009" |
| V2 network id for Base | CAIP-2 `eip155:8453`; validity window 1h (default) |
| Default facilitator | `https://x402.org/facilitator` (hardcoded default in `@x402/core` dist + used in the core README quickstart: `new HTTPFacilitatorClient({ url: 'https://x402.org/facilitator' })`) |
| Facilitator API key needed? | **No, for the default public facilitator.** No `apiKey` / `CDP_API_KEY` string exists anywhere in the installed `@x402/core` or `@x402/evm` dist. The CDP-hosted facilitator is an alternative endpoint (Day-1 note: first 1,000 settlements/month free) and would need a CDP key — but nothing in the default path requires one. |
| Header names (v2) | `X-PAYMENT` (+ `X-PAYMENT-RESPONSE`) appear in `@x402/core` client code — the Day-1 warning about disagreeing sources is resolved by reading the installed code, not memory. |

**Conclusion: the facilitator is NOT a blocker.** The only blocker is the
contract. Had the contract supported a paid mint, the implementation would
have used the public `x402.org` facilitator with no key, plus `npm install
@x402/fetch` (client payment) in the frontend.

---

## 3. Paths forward — Brown's decision (nothing done without his yes)

### Option A — Redeploy a fixed MomentNFT (keeps the $10,000 x402 prize in play)

- New contract version: add a payment-accepting premium mint. Recommended
  shape (sketch only — needs a proper review before any deploy):
  `mintPremium(momentId, amount)` — requires premium, window open, under
  cap; pulls `premiumPriceUsdc * amount` USDC from the caller via
  `transferFrom` to Brown's wallet (caller approves USDC first), or
  executes an EIP-3009 `transferWithAuthorization` built by the x402 client
  (the genuine x402 Exact-scheme flow: the frontend's x402 client builds
  the payment payload, the contract settles it). Then `_mint` as today.
  USDC on Base is the standard `0x833589fCD6eDb6E08f4c7C32D4f71b54bd029029`
  — re-confirm on Basescan before use.
- Cost: ~$1 deploy gas only. Nothing is lost onchain: `nextMomentId` is 0,
  no moments and no mints exist yet on contract #2; the Zora coin is
  untouched.
- Work after deploy: Brown deploys (same Terminal flow as 26/11, his wallet
  signs); re-grant WATCHER_ROLE on the NEW contract; update the contract
  address in `watcher/src/config.ts` + `frontend/.env.local`; re-verify
  onchain; then Day-4 x402 wiring can proceed as originally planned.
  Contract #2 would be abandoned, exactly like contract #1 was.
- **This is a new deployment decision — it needs Brown's explicit approval.
  It was NOT done in this pass.**

### Option B — Drop the premium/x402 feature (keep everything deployed)

- One watcher change: rare moments are created with `premium = false`
  (free mint, gas only, like regular moments). The ±5% "rare" label stays
  as a display trait; the $0.50 price goes away.
- Keeps contract #2, the coin, the watcher wiring, and the frontend as-is.
- Loses eligibility for the **$10,000 x402 partner prize** ("Best use of
  x402") — there would be no x402 use left in the project. The main Meme
  track ($61,000) is unaffected.

### Option C — x402 for something else (not recommended)

- E.g. an x402-gated tip or premium content. The project has no server,
  so a purely client-side payment with no onchain delivery is a donation
  with extra steps — weak for the prize and no product value. Not pursued.

---

## 4. What was NOT done in this pass

- No code changes anywhere (contracts/, watcher/, frontend/ untouched).
- No packages installed (`@x402/fetch`, `@x402/next` deliberately not
  installed — no working mint path to wire them into).
- No transactions sent, no moments created, no keys generated/printed/stored.
- The frontend mint button is unchanged: premium moments stay disabled with
  "Rare moment — paid mint via x402 (Day 4)", which is currently the honest
  state — the contract reverts them.

## 5. Verification this pass (workspace still green)

Re-ran after the investigation to confirm no regressions:

- Watcher `npm test`: **18/18 passing** (0 fail).
- Watcher `npm run typecheck` (`tsc --noEmit`): **clean**.
- Frontend `npm run build`: **PASS** (`/` statically prerendered).
- These are the Day-3 results re-confirmed, not new work.

## 6. End-to-end test with small real money

**Not applicable until the blocker is resolved** — there is currently no
working premium mint to test, and testing the literal designed flow would
take $0.50 from the tester for a reverting mint. Do not test it.

After Option A is approved and the fixed contract is deployed + wired, the
live test (Brown runs it himself) is:
1. Wait for (or watch for) a real ±5% NVDA move, or open a test moment via
   the watcher in dry-run first to confirm the trigger logic.
2. In the frontend, connect a wallet holding ~$1 USDC + a little Base ETH.
3. Click the rare moment's mint button: sign the USDC payment authorization
   ($0.50 USDC to Brown's wallet) — check the payee address is Brown's
   `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9` before signing.
4. Sign/submit the mint tx (gas only, ~$0.001–0.01). Check: NFT balance +1
   for the moment id, USDC −$0.50, Basescan shows both the payment and the
   mint.
5. Total cost of the test: ~$0.50 USDC (kept as the NFT + Brown receives the
   $0.50) + a few cents of gas.

---

## CORRECTION 27/11/2026 — the USDC address in this log was WRONG

The address `0x833589fCD6eDb6E08f4c7C32D4f71b54bd029029` quoted in §3 of
this log is **NOT USDC** — it matches nothing on Basescan. The correct
native USDC on Base is **`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`**,
re-confirmed 27/11/2026 on the live Basescan token page, in the
installed `@x402/evm` 2.32.0 default-asset list, and by six independent
sources (see `DAY4-FIX-LOG.md` §0 for the full evidence). The fixed
contract and deploy script use the correct address. Do not use the
`...bd029029` variant anywhere.
