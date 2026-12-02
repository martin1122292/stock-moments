# Day-1 log — Stock Moments scaffold (26/11/2026)

Plan: `../files/stock-moments-plan-20261126.md` (approved by Brown 17:01).
Scope today ONLY: scaffold + verification. No deploy, no transactions, no
wallet, no spending, no submissions, no X posts. All of that held.

## 1. Versions pinned (npm registry, checked 26/11/2026)

| Package | Version installed | Source |
| --- | --- | --- |
| hardhat | 2.30.0 (pinned, not latest 3.22.0) | `npm view hardhat@2` |
| @nomicfoundation/hardhat-toolbox | 6.1.2 | `npm view …@6` |
| @openzeppelin/contracts | 5.6.1 | npm registry |
| typescript (contracts + watcher) | 5.9.3 | `npm view typescript@5` |
| viem | 2.58.7 | npm registry |
| tsx | 4.23.15 | npm registry |
| @types/node | 22.20.7 | npm registry |
| next | 16.4.6 | create-next-app |
| react / react-dom | 19.3.0 | create-next-app |
| @coinbase/onchainkit | 1.1.3 | npm registry |
| wagmi | 2.19.5 | `npm view wagmi@2` |
| @x402/core, @x402/evm, @x402/svm | 2.32.0 | npm registry |
| @zoralabs/coins-sdk | 0.8.0 (NOT installed yet — Day 3) | npm registry |
| @coinbase/cdp-sdk | 1.62.0 (NOT installed yet — Day 4) | npm registry |

Why Hardhat 2.30.0 instead of latest 3.22.0: npm-only install, documented
config/test APIs, OpenZeppelin integration — no binary download needed in
this sandbox (Foundry would need foundryup + a binary). The contract is a
skeleton; the toolchain choice does not affect the design.

## 2. Docs verified

### Zora Coins SDK
- Package `@zoralabs/coins-sdk` **0.8.0** (npm latest; the Zora skill doc's
  0.5.2 is stale). Install: `npm install @zoralabs/coins-sdk viem`.
- `createCoin(coinParams, walletClient, publicClient)` — high-level, sends
  the tx. `createCoinCall()` — low-level, returns raw calldata for wagmi.
  Since v0.3.0 the SDK uses server-generated calldata.
- Cost: creating a coin costs **no fee to Zora, only network gas** on Base
  (~$0.02–0.10 per the docs/comparisons; Zora docs + launchpad fee tables
  agree). Trading fee 1% (creator gets 0.5% of volume). Sniper tax 99%
  decaying to 1% over the first 10 seconds after creation.
- Sources: https://docs.zora.co/coins/sdk,
  https://github.com/ourzora/zora-protocol/blob/HEAD/docs/public/skill.md,
  https://docs.zora.co/coins/contracts/rewards#early-launch-fee

### OnchainKit
- Latest **1.1.3** (npm). v1 requires React 19 + Node 20+; peer deps
  `viem@^2.27`, `wagmi@^2.16`.
- Next.js setup (verified from Base docs + OnchainKit docs): wrap the app in
  `OnchainKitProvider` with `apiKey={process.env.NEXT_PUBLIC_ONCHAINKIT_API_KEY}`
  and `chain={base}`, import `@coinbase/onchainkit/styles.css`. `MiniKitProvider`
  was removed in v1. `npm create onchain` scaffolds a project.
- ⚠️ **npm flags the whole `@coinbase/onchainkit` package as deprecated**
  ("Package no longer supported. Contact Support…", metadata modified
  2026-10-06). It still installs and builds (see §4), but check the
  OnchainKit repo / Base docs on Day 2 for whether a successor package
  exists — this matters for the $13,000 OnchainKit prize story.
- ⚠️ OnchainKit 1.1.3 peers on **wagmi 2.x** (`^2.16`). Installing wagmi
  3.7.11 first failed with ERESOLVE; fixed by pinning wagmi **2.19.5**.
- Sources: https://github.com/coinbase/onchainkit (v1 upgrade notes),
  https://base-a060aa97-danc-alpha-docs.mintlifysite.com/onchainkit/installation/nextjs

### x402 (Coinbase)
- Current line is **v2** under the `@x402/*` namespace (installed: 2.32.0).
  Legacy `x402-next` / `x402-fetch` / `x402` packages are frozen at 1.2.0 —
  do not use.
- Next.js shape for pay-per-mint: server route wrapped with `withX402`
  from `@x402/next` (price + payTo in USDC on Base, network `eip155:8453`),
  client pays via `wrapFetchWithPayment(fetch, client)` from `@x402/fetch`.
  Alternative server path: `createX402Server` from `@coinbase/cdp-sdk/x402`.
- Facilitator: free community facilitator `https://x402.org/facilitator`
  (testnet, no keys); mainnet uses the CDP-hosted facilitator
  (`https://api.cdp.coinbase.com/platform/v2/x402`, first 1,000 settlements
  per month free, then $0.001 each, auth via CDP_API_KEY_ID/SECRET).
  Payments are USDC via EIP-3009 `transferWithAuthorization`; the
  facilitator settles and pays gas — the buyer only signs.
- Note: the CDP SDK docs and an independent research note disagree on v2
  header names (`PAYMENT-REQUIRED`/`PAYMENT-SIGNATURE` vs legacy
  `X-PAYMENT`). Treat header names as an implementation detail to confirm
  against the installed `@x402/*` 2.32.0 package docs on Day 4 — do not
  hardcode either from memory.
- Sources: https://docs.cdp.coinbase.com/sdks/cdp-sdks-v2/typescript/x402,
  https://github.com/chee19/shopper-zero/blob/HEAD/docs/research/02-x402-payments.md

### Chainlink NVDA feed — UNVERIFIED (blocking for Day 2)
- Confirmed LIVE on Base (Aave assessment: "a dedicated Chainlink Coinbase
  NVDA feed is live on Base"; Chainlink docs list "Coinbase NVDA" and
  "Coinbase NVDA (24/7)" as Base Price feeds). But **no public source found
  today prints the feed proxy contract address** — Chainlink's
  tokenized-equity table shows "Contact us" instead of an address, and the
  Aave assessment does not include it.
- New facts from the Aave assessment (read 26/11): feed is **24/5** (24/7 in
  progress), updates on **0.5% deviation or 24h heartbeat**, holds its last
  value over market closures (observed gaps 52.45h over a weekend, 77.94h
  over a holiday weekend). Chainlink classifies pricing risk as **high**.
  The issuer's OracleRegistry can pause publication immediately. NVDAc
  multiplier is currently **1.000538** and can change immediately without a
  bound or notice. NVDAc: 8 decimals, transfer blocklist of 479 addresses,
  redemption restricted to 5 authorized addresses.
- Consequence for the watcher: weekend staleness is expected, not a fault —
  the code already treats it that way (24h heartbeat check + a comment).
  The "daily recap" moment in the plan covers quiet weekends.
- To pin on Day 2: Chainlink "Price Feed Addresses" page
  (data.chain.link) or the Coinbase OracleRegistry (its full address is
  also UNVERIFIED — sources only show the truncated `0x3f3E…5CaD`).
- Sources: https://docs.chain.link/data-feeds/tokenized-equity-feeds/24-7,
  https://governance.aave.com/t/tokenized-nvidia-corporation-shares-nvdac-on-aave-base-assessments/25941

## 3. What was scaffolded

```
build/
├── README.md
├── DAY1-LOG.md (this file)
├── contracts/
│   ├── package.json / hardhat.config.ts (solidity 0.8.28, evmVersion cancun, Base RPC only, NO keys)
│   ├── contracts/MomentNFT.sol   — ERC-1155 + AccessControl + ERC1155Supply
│   ├── test/MomentNFT.test.ts    — 4 tests
│   └── tsconfig.json / .gitignore
├── watcher/
│   ├── package.json / tsconfig.json / .env.example / .gitignore
│   └── src/config.ts / feed.ts / detect.ts / detect.test.ts / index.ts
└── frontend/                     — create-next-app (Next 16.4.6, Tailwind v4)
    ├── app/layout.tsx (Providers + connection() + instant=false)
    ├── app/providers.tsx (OnchainKitProvider, chain=base)
    ├── app/page.tsx (server wrapper + Suspense)
    ├── app/HomeClient.tsx (gallery/mint placeholders, disclaimer)
    ├── app/WalletButton.tsx (OnchainKit Wallet, client-only)
    └── .env.example
```

Contract design (skeleton): one ERC-1155 token id per moment; `WATCHER_ROLE`
opens/closes moments; per-moment supply cap; onchain metadata fields
(symbol, price, priceDecimals, pctMoveBps, chainlinkRoundId, openedAt,
closesAt, cap, premium, premiumPriceUsdc). Free mint only — premium moments
revert on purpose until the x402 paid mint lands (Day 4). ERC-1155 chosen
over ERC-721 because one id per moment with a capped supply maps exactly to
"limited mint per moment".

Watcher design: pure `evaluateMove()` (threshold ±2% / rare ±5%), viem
`readContract` for `latestRoundData` + `decimals` + `description`, staleness
check vs the 24h heartbeat. `npm run check` = one-shot live read;
`npm run watch` = poll loop skeleton (logs only, never sends a transaction).
No wallet code exists anywhere in the watcher.

Frontend design: App Router + OnchainKit `Wallet`/`ConnectWallet`, gallery
empty-state, mint button disabled, US geo-block + "not shares" disclaimer
in the footer. `NEXT_PUBLIC_ONCHAINKIT_API_KEY` via `.env.local` (see
`.env.example`); no key was created today.

## 4. Local build / test results

### Contracts — PASS
- `npx hardhat compile`: **20 Solidity files compiled** (evm target: cancun).
- `npx hardhat test`: **4 passing** — watcher opens moment / non-watcher
  cannot; mint up to cap then reverts; mint reverts after close; premium
  moment cannot be minted free.
- Fixes applied: (1) Hardhat defaulted to the Paris EVM, but OZ 5.6 uses
  the Cancun `mcopy` opcode → set `evmVersion: "cancun"` (Base supports
  Cancun via Ecotone). (2) Test called overloaded `totalSupply` — ethers v6
  needs the explicit `totalSupply(uint256)` signature.

### Watcher — PASS except the live read (see blocker)
- `npm run typecheck` (`tsc --noEmit`): **pass**.
- `npm test` (node:test, 6 cases): **6 passing** — below/above threshold,
  exact +2% trigger, -5% rare, flat, formatPrice, invalid prices.
- Fixes applied: (1) package needed `"type": "module"` (top-level await)
  + `@types/node` 22.20.7. (2) viem's bare `PublicClient` annotation does
  not accept the client `createPublicClient()` returns — used
  `ReturnType<typeof makeClient>` instead.
- ⚠️ **`npm run check` (live read against Base mainnet) did NOT complete**:
  the run was interrupted by an approval timeout before it finished, and it
  must not be retried without approval. Partial output showed a viem error
  object referencing the `name()` call on the NVDAc token, but the run did
  not finish cleanly, so **the live-read result is UNVERIFIED**. Possibly
  the B20 precompile does not expose `name()` over `eth_call`, or the
  public RPC rejected the call — to be determined when the check is re-run
  with approval. The feed read was going to be skipped anyway (address
  unverified), so no feed result was lost.

### Frontend — PASS
- `npm run build`: **compiled successfully**; routes `/` and `/_not-found`
  dynamic (ƒ), server-rendered on demand.
- Smoke test (`next dev`, curl localhost): **HTTP 200**, page contains
  "Stock Moments" and "No moments yet". Dev server killed afterwards.
- Fixes applied (3 rounds, all in the build):
  1. `@x402/*` peer deps missing: OnchainKit bundles `@coinbase/cdp-sdk`,
     whose x402 code imports `@x402/core/client`, `@x402/evm`,
     `@x402/evm/exact/client`, `@x402/evm/upto/client`,
     `@x402/svm/exact/client` → installed `@x402/core`, `@x402/evm`,
     `@x402/svm` @ 2.32.0.
  2. `crypto.randomUUID()` in `OnchainKitProvider` breaks static
     prerendering (Next 16). `export const dynamic = 'force-dynamic'` is
     incompatible with `cacheComponents`, so the layout now calls
     `await connection()` (Next 16 way to opt into dynamic rendering) plus
     `export const instant = false` (allows the blocking dynamic access).
     The Wallet is also loaded with `next/dynamic` `ssr: false` and the
     page content sits behind `<Suspense>`.
  3. House rules: the generated `frontend/AGENTS.md` (Next.js agent rules)
     was read before writing code; the bundled `node_modules/next/dist/docs/`
     index was consulted for App Router conventions.
- Note: `frontend/AGENTS.md` is auto-generated/re-added by `next dev` —
  leave it in place.

## 5. Blockers / open questions

1. **Chainlink NVDA feed contract address — UNVERIFIED.** Day 2's first
   job: pin it from data.chain.link (or the Coinbase OracleRegistry) and
   set `CHAINLINK_NVDA_FEED_ADDRESS` in `watcher/.env`, then re-run
   `npm run check`. Nothing onchain can be tested against the real feed
   until this lands.
2. **Watcher live read (`npm run check`) needs approval to re-run** (see
   §4). If the NVDAc `name()` call genuinely fails on the B20 precompile,
   drop `name()` from the token read and keep `decimals()`/`symbol()`.
3. **OnchainKit npm deprecation flag** (see §2). Verify on Day 2 whether a
   successor package exists; the $13,000 OnchainKit prize narrative should
   not rest on a deprecated package without checking.
4. **CDP API key for OnchainKit** (`NEXT_PUBLIC_ONCHAINKIT_API_KEY`): needs
   a Coinbase Developer Platform account + client key — Brown's account,
   not created today. Without it the provider renders but Basename/avatar
   lookups degrade.
5. **x402 v2 header names** disagree between sources (see §2) — confirm
   against the installed `@x402/*` 2.32.0 docs on Day 4, do not hardcode.
6. **AAPLc / GOOGLc / METAc B20 addresses** still unverified (P2 scope) —
   confirm each on the base.org/stocks registry if multi-stock lands.

## 6. Next step — Day 2 (27/11)

1. Pin the Chainlink NVDA feed address (blocker 1) → set it in the watcher
   → re-run `npm run check` with approval → record the live price/round.
2. Finish `MomentNFT`: metadata/URI scheme, per-moment art pipeline (the
   moment card image), watcher→contract wiring design (no deploy yet).
3. Finish the watcher: persist day-open reference + last processed round id
   (so a restart cannot re-trigger old moments); `watch` loop dry-run
   against the live feed (read-only).
4. Get the CDP API key (Brown's account) for the frontend.

## 7. What will need Brown's approval / signature later

- **Day 2 (27/11):** review of the MomentNFT contract (read the code
  before anything is deployed).
- **Day 3 (28/11):** deploy MomentNFT to Base mainnet — his wallet signs;
  Muse never holds keys. Zora coin launch — approve name/symbol/art, his
  wallet signs the creation tx (gas only, ~$0.02–0.10).
- **Day 3–5 (29–30/11):** demo mints / coin buys with a few USDC from his
  wallet.
- **Day 7 (2/12):** demo video (Muse records the screen demo), X post
  draft, Submission Form draft — approve before anything is submitted.
- **Day 9 (4/12):** final submission (form + X post) — approve first.

## UPDATE 26/11/2026 evening — OnchainKit is RETIRED (plan change, needs Brown's confirmation)

- **Finding (Base's own docs, "Migrated and Deprecated Products", updated 2026-11-13):** OnchainKit (`@coinbase/onchainkit`) is **Retired — deprecated and no longer maintained, GitHub repo archived, and there is NO replacement library.** Source: https://docs.base.org/sdks/migrated-products
- **Where to go now (per Base docs):** build wallet connection, reads, and transactions directly with **wagmi and viem**; use Coinbase Developer Platform only for services OnchainKit wrapped (e.g. Paymaster gas sponsorship). Migration guide (OnFinality, 2026-11-24): "For new apps, skip OnchainKit."
- **Impact on the plan:**
  - The scaffold's frontend currently uses `OnchainKitProvider` (1.1.3, installs/builds fine) — Day-2 work should refactor it to **wagmi 2.19.5 + viem 2.58.7 directly** (both already installed in the scaffold).
  - **CDP API key no longer needed for the MVP:** it was only required by OnchainKitProvider. With wagmi/viem direct, wallet connection needs no CDP account. CDP is only needed later if we want Paymaster gas sponsorship (optional).
  - **OnchainKit $13,000 prize implication:** the prize is for "Best use of OnchainKit" — but building a NEW app on an archived, unmaintained library is bad practice and weakens Completeness/Go-To-Market. Recommendation: do NOT chase it with OnchainKit 1.1.3; build on wagmi/viem instead. Whether the Quest page still lists the prize and whether judges would accept the archived version is a question for Brown — flag it in the Day-2 report.
- **Recommendation:** switch the frontend to wagmi + viem direct; drop the CDP-key dependency for the MVP; treat the $13k OnchainKit prize as not pursued unless Brown says otherwise.
