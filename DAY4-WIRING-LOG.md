# Day-4 wiring log — x402 premium mint in the frontend (29/11/2026)

Scope: wire the v4 contract's `mintPremium` into the frontend so a rare
(±5%) moment can be minted for $0.50 USDC via x402. Done the evening of
29/11, right after the v4 deploy was verified onchain
(0x57a24380e3a6c0c1c4Afc50Bd6a3E8586Da616CB). No mainnet transactions,
no keys. Brown's grant steps (WATCHER_ROLE + backup admin) are still
pending at the time of writing — the watcher must not run until they are
confirmed.

Read first: `DAY4-FIX-LOG.md` §1 (EIP-3009 design), `DAY4-X402-LOG.md`
(the blocker), `frontend/node_modules/next/dist/docs/01-app/02-guides/server-and-client-boundary.md`
(the Next.js house rule — read before writing frontend code).

---

## 1. What was built

`frontend/app/lib/momentNft.ts`:
- `USDC_ADDRESS` (native USDC on Base, verified 27/11) + `TREASURY_ADDRESS`
  (Brown's wallet, read back from the v4 contract) + `X402_VALIDITY_SECONDS = 3600`.
- `EIP3009_TYPES` + `buildEip3009Authorization()` — the EIP-3009
  authorization **byte-for-byte identical** to the one the x402 Exact
  client builds: domain `{ name: "USD Coin", version: "2", chainId: 8453,
  verifyingContract: USDC }`, types `TransferWithAuthorization(from, to,
  value, validAfter, validBefore, nonce)` in that field order, message
  `{ from, to: TREASURY, value, validAfter, validBefore, nonce }`.
  Verified against `contracts/test/MomentNFT.test.ts` `signAuth` — same
  domain, same types, same order.
- `mintPremium(momentId, amount, validAfter, validBefore, nonce, v, r, s)`
  added to `MOMENT_NFT_ABI`.

`frontend/app/MomentSection.tsx` (already a `'use client'` component —
all new code stays in the client module graph, per the Next.js boundary
guide; no secrets cross the boundary, only public addresses):
- Premium mint flow: `handlePremiumMint()` builds a fresh random 32-byte
  nonce, `validAfter = 0`, `validBefore = now + 3600`, signs the typed
  data with wagmi `useSignTypedData`, splits the 65-byte signature with
  viem `parseSignature` into `(v, r, s)`, then calls `mintPremium` via the
  existing `useWriteContract` — so the same hash / receipt / refetch flow
  covers premium mints too.
- Button states: `Connect wallet to mint` → `Mint rare — $0.50 USDC via
  x402` → `Sign the $0.50 USDC payment in your wallet…` → `Minting rare
  moment…` → `Minting…` (confirming). Premium errors show inline
  (`Premium mint failed: …`); a rejected signature resets to idle.
- Free mints unchanged. The premium gallery row and the note under the
  button now describe the one-signature flow.

## 2. Design decision — wagmi signTypedData, not @x402/evm internals

`@x402/evm` 2.32.0 IS installed, and `signEIP3009Authorization` exists
in its bundle — but it has **no public type declaration** (the .d.ts
files only export the high-level `registerExactEvmScheme` /
`x402Client` API, which is built around an HTTP 402 server flow).
Stock Moments has no HTTP server: the payment requirements (asset,
amount, payee, network, 1h validity) are all known locally, and the
contract is the settler. Importing the internal helper from a deep path
with no types would be fragile.

So the frontend signs with wagmi's `useSignTypedData` directly. The
produced authorization is **identical bytes** to what the x402 Exact
client signs (same domain, types, message — proven by the contract's
own 20/20 tests, which sign the same typed data and settle it through
the same `mintPremium`). The payment IS an x402 Exact-scheme payment:
EIP-3009 authorization, $0.50 USDC to TREASURY, 1h validity, settled
atomically with the mint. No separate `approve` transaction exists in
this flow, by design.

## 3. Safety notes

- The wallet signs **one** typed-data message; the user sees the exact
  amount ($0.50), payee (Brown's `0x91b3869f…`), and expiry (1h) in the
  wallet prompt before signing. The contract computes the price onchain
  from the moment's stored `premiumPriceUsdc` — a signed value that does
  not match reverts, so under/overpayment is impossible.
- Nonce is fresh random 32 bytes per attempt; USDC enforces one-time
  use, so a replayed signature reverts.
- If the user rejects the signature, nothing is sent and the button
  resets. If the mint tx reverts (bad signature, expired, window
  closed), the USDC authorization is never settled — no payment without
  a mint.
- wagmi is configured **Base-only** (`chains: [base]`, injected
  connector — see `app/providers.tsx`), so the mint tx always lands on
  Base 8453, matching the EIP-712 domain's chainId. No chain-mismatch
  risk.
- The deployer wallet's `echo ${#...}` hiccup during deploy (bad
  substitution, then 70 instead of 66) did not affect the deploy —
  Basescan shows the v4 tx succeeded with the exact measured gas.

## 4. Verification

- `npx tsc --noEmit`: clean (exit 0).
- `npm run build` (Next 16.4.6, Turbopack): compiled successfully,
  TypeScript clean, 4/4 static pages generated (exit 0).
- **NOT yet tested live:** a real paid mint needs a real ±5% moment
  (markets closed for the weekend; first chance is Monday 30/11) plus
  Brown's wallet signature. Live test plan (30/11): wait for a rare
  moment (or a watcher dry-run to confirm the trigger), connect a wallet
  holding ~$1 USDC + a little Base ETH, click the rare moment's mint
  button, check the payee is Brown's `0x91b3869f…` before signing, then
  sign + submit. Check: NFT balance +1, USDC −$0.50, Basescan shows the
  USDC transfer and the mint in the same tx. Total test cost: ~$0.50
  USDC + a few cents of gas.
- The typed-data shape is proven by the contract's own test suite
  (20/20, re-run 29/11): the same domain/types/message settle through
  the same `mintPremium` against MockUSDC, whose EIP-712 domain is
  identical to real USDC's ("USD Coin"/"2").

## 5. Package

`build/frontend.zip` rebuilt 29/11 ~17:00 (31 files, includes the updated
`.env.local` pointing at the v4 contract). Re-uploaded; link expires
1/12 ~17:00 +07. The watcher zip is unchanged since the address swap
(16:37); the watcher still must NOT run until the grants are confirmed.
