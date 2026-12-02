# Day-2 log — Stock Moments (26/11/2026 evening)

Plan: `../files/stock-moments-plan-20261126.md` (approved by Brown 17:01;
OnchainKit switch confirmed by Brown 17:57).
Scope tonight ONLY: live Chainlink read, finish MomentNFT, watcher state,
frontend wagmi refactor. No deploy, no transactions, no wallet, no spending,
no submissions, no X posts. All of that held.

## 1. Live Chainlink read — SUCCESS

`npm run check` (watcher), approval granted by Brown on the runtime card.

- Token: `NVDAc`, decimals **8**. (The `name()` call was dropped: the B20
  precompile does not answer `name()` over `eth_call` — the public RPC
  times out on selector `0x06fdde03`. Confirmed twice, Day 1 + Day 2.
  `feed.ts` now reads only `symbol()`/`decimals()`.)
- Feed `0x04689a41629776563E6822F76f2e57D148d28513`: description
  **"Coinbase NVDA"**, round **36893488147419105151**, price
  **$151.53047041**, updatedAt **2026-11-26T00:17:56Z**, stale=**false**.
  (Last update was during 25/11 extended hours; no 0.5% move since, so no
  new round yet — consistent with the feed's 0.5% deviation rule. The price
  matches the independent ChainReport oracle check from earlier today,
  $151.53.)
- Feed address (pinned on Day 1 evening from Coinbase's public nav-feeds
  API) is therefore **verified live**, not just listed.

## 2. What changed

```
build/
├── README.md                        — rewritten: wagmi frontend, wiring design (§Watcher → contract), Day-3 gates
├── DAY2-LOG.md                      — this file
├── contracts/
│   ├── contracts/MomentNFT.sol     — onchain metadata: uri() data-URI JSON + SVG card,
│   │                                 dateLabel field, price/pct formatters, optimizer+viaIR
│   ├── test/MomentNFT.test.ts      — 8 tests (was 4): + dateLabel validation, + 3 uri tests
│   └── hardhat.config.ts           — optimizer enabled + viaIR (stack-too-deep fix)
├── watcher/
│   ├── src/feed.ts                 — dropped name() from the token read (B20 precompile)
│   ├── src/index.ts                — watch loop uses persistent state; poll errors retry
│   ├── src/state.ts                — NEW: file-based state (day reference, last round, cooldown)
│   ├── src/state.test.ts           — NEW: 3 tests (timezone day label, save/load, cooldown)
│   ├── src/config.ts               — MOMENT_COOLDOWN_MS (60 min), STATE_PATH (+ env overrides)
│   ├── package.json                — test script now runs detect + state tests
│   └── .gitignore                  — state/ added
└── frontend/
    ├── package.json                — @coinbase/onchainkit REMOVED; @tanstack/react-query@5.108.4 added
    ├── app/providers.tsx           — WagmiProvider + QueryClientProvider (Base, injected connector)
    ├── app/WalletButton.tsx        — wagmi useAccount/useConnect/useDisconnect
    ├── app/layout.tsx              — no onchainkit CSS, no connection()/instant=false (static again)
    ├── app/page.tsx                — no Suspense boundary needed anymore
    ├── app/HomeClient.tsx          — direct WalletButton import; feed status updated to live-read result
    └── .env.example                — OnchainKit key removed; no keys needed for MVP
```

## 3. MomentNFT — finished (metadata/URI + art pipeline)

- `uri(id)` returns `data:application/json;base64,...` with name
  ("Stock Moments - NVDA +2.50% - 2026-11-26"), description (price, date,
  Chainlink round, "NOT shares" disclaimer), `image` = the onchain SVG
  card as `data:image/svg+xml;base64,...`, and attributes: Symbol, Date,
  Price (USD), Move, Move (bps), Chainlink Round, Supply Cap, Premium.
- Card art pipeline: **deterministic onchain SVG template** (600x600, dark
  `#0B0B0F`, green `#22C55E` up / red `#EF4444` down, big % move, price,
  date, round id, "NOT SHARES" footer) rendered from the moment data at
  `uri()` time. No external service, no IPFS dependency for the MVP.
  `dateLabel` (YYYY-MM-DD, set by the watcher) is a new `createMoment`
  argument, validated to length 10.
- Fixes: (1) `Strings.toString` does not exist for `int256` in OZ 5.6 —
  added a `_intToString` helper. (2) "Stack too deep" in the metadata
  builder — split into `_metadataHead`/`_attributesJson` helpers AND
  enabled optimizer + `viaIR: true` in hardhat.config.ts (compiler's own
  suggested fix; also cuts deploy gas; `uri()` is view-only).
- Test bug found by the suite: `"26/11/2026"` is 10 chars, so it passed
  the length check — the rejection test now uses `"20261126"` (8 chars).

## 4. Watcher — state + dry-run

- `src/state.ts`: `state/state.json` (git-ignored) holds `dayLabel`
  (Asia/Ho_Chi_Minh), `referencePrice`/`referenceRoundId`/
  `referenceUpdatedAt`, `lastProcessedRoundId`, `lastMomentOpenedAt`,
  `momentsOpenedToday`. Day rollover resets the reference; a restart can
  never re-trigger old moments. Cooldown: 60 min between moments.
- `npm run watch` dry-run (15s polls, temp state file, 40s, killed by
  `timeout`): reference set for 2026-11-26 at **$151.53047041** (same round
  as the live check); next polls evaluated (0 bps, flat, no trigger) and
  correctly deduped the already-seen round (`seen=true`). State file
  written correctly; the dry-run state file was deleted afterwards.
- Robustness: a failed poll (transient RPC error) now logs and retries
  next poll instead of crashing the loop; state is untouched on failure.

## 5. Frontend — OnchainKit dropped, wagmi/viem direct

- `@coinbase/onchainkit` uninstalled (101 packages removed);
  `@tanstack/react-query` 5.108.4 added (wagmi v2 needs it).
  `@x402/*` 2.32.0 kept for the Day-4 premium mint.
- Wallet: `WagmiProvider` + `createConfig({ chains: [base],
  connectors: [injected()], transports: { [base.id]: http() } })`;
  `WalletButton` uses `useAccount`/`useConnect`/`useDisconnect`
  (address shown truncated, Disconnect button). No WalletConnect project
  id, no CDP key, no extra account for the MVP.
- Side benefit: dropping OnchainKit removed the `crypto.randomUUID()`
  that forced `await connection()` + `instant = false`, so `/` is
  **statically prerendered** again (was dynamic on Day 1).
- Only remaining "onchainkit" matches in the app are comments explaining
  the removal; no code imports it.

## 6. Local build / test results

### Contracts — PASS
- `npx hardhat compile`: **24 files compiled** (evm target: cancun, viaIR).
- `npx hardhat test`: **8 passing** — the 4 Day-1 tests + dateLabel
  rejection + 3 uri tests (JSON metadata + SVG card content, down-move
  red accent, uri reverts for a missing moment).

### Watcher — PASS
- `npm run typecheck` (`tsc --noEmit`): **pass**.
- `npm test`: **9 passing** — 6 Day-1 detect tests + 3 state tests.
- `npm run check` (live): **pass** — see §1.
- `npm run watch` dry-run: **pass** — see §4.

### Frontend — PASS
- `npm run build`: **compiled successfully**; `/` and `/_not-found` static.
- Smoke test (`next start`, curl localhost): **HTTP 200**, page contains
  "Stock Moments", "No moments yet", "Connect Wallet". Server killed
  afterwards.

## 7. Versions (unchanged from Day 1 unless noted)

Hardhat 2.30.0 + toolbox 6.1.2 + OpenZeppelin 5.6.1; viem 2.58.7;
wagmi 2.19.5; Next 16.4.6; React 19.3.0; `@tanstack/react-query`
**5.108.4** (new direct dep); `@x402/*` 2.32.0 (kept for Day 4);
`@zoralabs/coins-sdk` 0.8.0 (Day 3, not installed yet).

## 8. Blockers / open questions

1. **Watcher wallet does not exist yet** — Day 3: create a fresh project
   wallet for the watcher (key in `watcher/.env`, never committed), grant
   it `WATCHER_ROLE`, fund it with ~$1–2 ETH on Base. NOT Brown's main
   wallet. Needs Brown's approval (it is a new wallet, but holds only
   gas money).
2. **Moment window length (4h) and cap (100) are defaults** in the wiring
   design — confirm with Brown at the Day-3 deploy review, or keep as is.
3. **AAPLc / GOOGLc / METAc B20 addresses** still unverified (P2 scope).
4. **x402 v2 header names** still to confirm against installed `@x402/*`
   2.32.0 on Day 4 — do not hardcode.

## 9. Next step — Day 3 (28/11)

1. Brown reviews the MomentNFT contract (this code) before any deploy.
2. Deploy MomentNFT to Base mainnet — his wallet signs; Muse never holds
   keys. Then grant `WATCHER_ROLE` to the watcher wallet + fund it.
3. Zora community coin launch — approve name/symbol/art first; his wallet
   signs the creation tx (gas only, ~$0.02–0.10).
4. Wire `watch` → `createMoment` (replace the dry-run log line) and the
   frontend price card + mint button to the deployed contract.
