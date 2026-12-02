# Day-3 wiring log — Stock Moments (27/11/2026, ~00:52–01:30 +07)

Scope: wire the watcher to send real `createMoment`/`closeMoment` txs and
wire the frontend (live price card, mint button, Zora coin link), then an
end-to-end check. **No transaction was sent by this agent, no moment was
created (real or fake), no key was generated/printed/stored/committed.**
Contracts were not touched (no redeploy, no address changes).

Onchain facts used (verified earlier, not re-verified here except where the
e2e check reads them — see §4):
- MomentNFT (official, contract #2): `0x3D8D26CB24C2074a78c148E007933D67f0434b54` (Base 8453)
- Watcher wallet `0x6D6c423Fce3E7B214626a17F66AF866bfd49D171` holds `WATCHER_ROLE` (granted 27/11, tx `0x2463f57f…`)
- Zora coin NVDA Moments (NVM): `0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd`
- Chainlink NVDA feed: `0x04689a41629776563E6822F76f2e57D148d28513`

---

## 1. Watcher — live-tx wiring (`watcher/`)

### What changed

| File | Change |
|---|---|
| `src/config.ts` | Added `MOMENT_NFT_ADDRESS` (contract #2, env override), `WATCHER_ADDRESS` (public watcher address, env override), `PREMIUM_PRICE_USDC = 500_000` ($0.50, 6 decimals), `WATCHER_LIVE` (`process.env.WATCHER_LIVE === "true"`; default dry-run). Address constants typed as `` `0x${string}` ``. |
| `src/contract.ts` | **NEW.** Minimal MomentNFT ABI (`createMoment`, `closeMoment`, `nextMomentId`, `moments`, `WATCHER_ROLE`, `hasRole`). `isValidPrivateKey` (0x + 64 hex). `makeWatcherWallet` (viem `privateKeyToAccount` + `createWalletClient`, Base, public RPC; typed `WalletClient<Transport, Chain, Account>` so writes don't need per-call account/chain). `buildCreateMomentArgs` (pure, validated — mirrors the contract's `require`s: symbol 1–10 chars, dateLabel 10 chars, cap > 0, round id fits uint80, closesAt in future). `openMoment` (reads `nextMomentId` first, duplicate guard, writes, waits for receipt, checks status). `closeMomentTx` (same pattern). `getNextMomentId`, `getWatcherRole`, `hasWatcherRole` (read-only). |
| `src/contract.test.ts` | **NEW.** 9 tests: arg ordering, premium moment args, rejection of bad dateLabel / symbol / cap 0 / past closesAt / round id > uint80 max, key-format validation, wallet derivation from a freshly generated throwaway key (never stored), malformed-key rejection. |
| `src/index.ts` | `import "dotenv/config"` first (loads `watcher/.env` before config evaluates). `watch()`: live-mode guards run once before the first poll — missing/malformed key throws, wallet without `WATCHER_ROLE` throws (both fail fast, no tx). Balance logged, warning at 0 ETH. Trigger branch: dry-run logs `TRIGGER` as before; live mode sends `createMoment` (symbol NVDA, dateLabel = local day, price = feed answer, pctMoveBps, round id, closesAt = now + 4h, cap 1,000, premium = rare, premiumPriceUsdc = 500,000 if rare else 0) and waits for the receipt. **On a failed live open, the round is deliberately NOT marked processed** — the next poll re-evaluates and retries it. New commands: `status` (read-only: feed, nextMomentId, role, balance) and `close <id>` (one `closeMoment` tx, needs the key). Usage text updated. |
| `package.json` | Added `dotenv@^16.4.7`. Scripts: `close`, `status`; test now includes `contract.test.ts`. Description updated (no longer "never sends transactions" — dry-run by default, live when enabled). |
| `.env.example` | Documented `WATCHER_LIVE`, `WATCHER_PRIVATE_KEY` (watcher wallet ONLY, never the main wallet), plus the address/RPC overrides. |

### Safeguards preserved (all still in place)

- Staleness check (feed `updatedAt` within the 24h heartbeat; stale feed never opens a moment).
- 60-min cooldown between moments; day rollover resets the day-open reference.
- Dedupe by round id (`lastProcessedRoundId`).
- Cap 1,000 / window 4h from config (Brown's revised 26/11 decision).
- NEW: duplicate guard in `openMoment` — reads the latest onchain moment's
  Chainlink round id and refuses to open a second moment for the same round
  (covers a retry after a receipt timeout, or a restart after the tx landed
  but state was not saved). The watcher is the only `WATCHER_ROLE` holder,
  so nothing else can race it for `nextMomentId`.

### Results

- `npm run typecheck`: **clean**.
- `npm test`: **18/18 passing** (6 detect + 3 state + 9 new contract tests).
- `npm install` added 1 package (dotenv). No other dependency changes.

---

## 2. Frontend — live price card, moment + mint, coin link (`frontend/`)

House rule followed: read `node_modules/next/dist/docs/01-app/02-guides/server-and-client-boundary.md`
and `.../client-side-data-fetching/tanstack-query.md` before writing code.
Pattern used (per those guides + the Day-2 code): `'use client'` components
with wagmi `useReadContract`/`useWriteContract` (TanStack Query under the
hood). Queries start empty on the server prerender and fill in after
hydration; time-dependent text renders only after mount, and all displayed
timestamps use deterministic UTC formatting (`toISOString`-based) so the
server HTML and the hydrated HTML never disagree (no `toLocaleString()`).

### What changed

| File | Change |
|---|---|
| `app/lib/momentNft.ts` | **NEW.** Shared addresses (MomentNFT #2, Zora coin, Chainlink feed — env override `NEXT_PUBLIC_CHAINLINK_NVDA_FEED_ADDRESS`, default the pinned feed), minimal ABIs (AggregatorV3 + MomentNFT: `nextMomentId`, `moments`, `isWindowOpen`, `totalSupply`, `uri`, `mint`), formatters (`formatFeedPrice`, `formatPct`, `formatUtc`, `truncateAddress`), `parseMomentUri` (decodes the `data:application/json;base64` URI from `uri()`; returns null on malformed input, caller falls back to struct fields). |
| `app/PriceCard.tsx` | **NEW.** Live NVDA price from the Chainlink feed (`latestRoundData` + `decimals` + `description`, refetched every 60s). Shows price ($, 2 decimals), round id, updated time (UTC) + minutes-ago, and a stale warning when no update in 24h (feed is 24/5 — a weekend gap is expected, not a fault). Loading + error states. |
| `app/MomentSection.tsx` | **NEW.** Latest moment (`nextMomentId` → `moments(id)`, `isWindowOpen`, `totalSupply`, `uri`) with the onchain SVG card image, name, price, move %, date, Chainlink round, minted/cap, window state (open until / closed), premium flag. Mint button (`useWriteContract` + `useWaitForTransactionReceipt`, amount 1): disabled with a reason when not connected / premium (x402 Day 4) / window closed / sold out; otherwise "Mint 1 — free (gas only)". Tx states shown with a Basescan link; supply + window refetch after a confirmed mint. Empty state kept ("No moments yet — the watcher opens the first moment when NVDA moves ±2%") while `nextMomentId` is 0. |
| `app/ZoraCoin.tsx` | **NEW.** NVDA Moments (NVM) section: address from `NEXT_PUBLIC_ZORA_COIN_ADDRESS` (full + truncated), Basescan + zora.co links, "NOT NVDA stock" note. Placeholder text if the env var is empty. |
| `app/HomeClient.tsx` | Composes `<PriceCard />`, `<MomentSection />`, `<ZoraCoin />`; header/footer/disclaimer unchanged. |
| `.env.example` | Added `NEXT_PUBLIC_CHAINLINK_NVDA_FEED_ADDRESS` (pinned feed) alongside the two existing addresses. |

### Notes

- No WalletConnect project id, no CDP key (unchanged from Day 2).
- BigInt literals (`0n`, `1n`) are NOT used in the new files: the scaffold's
  tsconfig targets below ES2020, so all bigint constants are `BigInt(...)`
  calls. (First build failed typecheck on this; fixed without touching the
  tsconfig.)
- The `QueryClient` in `app/providers.tsx` is still a single module-level
  instance (Day-2 pattern). The Next.js TanStack guide recommends a fresh
  client per server render + a browser singleton; with a statically
  prerendered page and no server requests at runtime this is a non-issue
  in practice — left as-is, noted here for a future cleanup, not changed
  in this wiring pass.
- The mint button mints 1 copy per click (no per-wallet limit exists by
  Brown's decision; 1 is the sane default).

### Results

- `npm run build`: **PASS** — compiled, TypeScript clean, `/` statically
  prerendered (same as Day 2).
- Smoke test (`next start` on port 3100, curl): **HTTP 200**. Prerendered
  HTML contains "Stock Moments", "NVDA — live price", "Reading the
  Chainlink feed…", "Moment gallery", "Loading moments…", "NVDA Moments
  (NVM)", the coin address `0xD942…`, "Connect Wallet", and the
  "NOT shares of NVIDIA" disclaimer. (Price/moment data loads client-side
  after hydration — the loading states in the prerendered HTML are
  expected, per the client-fetching guide.) Server stopped afterwards.

---

## 3. End-to-end check (27/11/2026 ~01:15–01:30 +07) — read-only, no tx, no fake moment

| Check | Result |
|---|---|
| Watcher `npm run check` | **PASS.** Token NVDAc; feed "Coinbase NVDA" round `36893488147419105151`, price **$151.53047041**, updatedAt `2026-11-26T00:17:56Z`, stale=false (same round as Day 2 — no 0.5% move since, consistent with the feed's deviation rule). |
| Watcher `npm run status` (new) | **PASS.** MomentNFT `0x3D8D…4b54`; watcher `0x6D6c…D171`; mode dry-run, key NOT set; feed as above; **nextMomentId: 0 (no moments yet)**; **watcher holds WATCHER_ROLE: true**; watcher ETH balance **0.001 ETH** (~$3 gas money). |
| Live guard — `WATCHER_LIVE=true`, no key | **PASS (refused).** `Error: WATCHER_LIVE=true but WATCHER_PRIVATE_KEY is not set...` — fail-fast before polling, no tx. |
| Live guard — `WATCHER_LIVE=true` + freshly generated throwaway key | **PASS (refused).** `Error: Watcher wallet 0xA9a9…175 does NOT hold WATCHER_ROLE on 0x3D8D…4b54... Refusing to start live mode.` — the onchain role check works. The throwaway key was generated in-memory for this one test only, never written to disk, never printed (only its derived public address appears in the error), and is gone. No tx sent. |
| Dry-run loop (15s polls, temp state in /tmp, 40s) | **PASS.** Reference set for 2026-11-27 at $151.53047041; later polls deduped the seen round (0 bps, flat, no trigger). State file correct (`referencePrice 15153047041`, `momentsOpenedToday 0`). Temp state deleted afterwards; the real `state/state.json` was untouched. No tx sent. |
| Frontend build + smoke test | **PASS** (see §2). |
| Contracts / coin | **Not touched.** No redeploy, no new contract, no address changed, no moment created. |

What was NOT verified in this environment (honest gap): the frontend's
client-side queries resolving in a real browser after hydration (no live
browser available to this agent). The queries use the same addresses, ABIs,
and public RPC as the watcher reads verified live above (`npm run check` /
`status` read the exact feed + contract data the components display), and
the loading states render correctly — but the moment the page shows a live
price in a browser is still to be confirmed by opening it once.

---

## 4. What Brown still needs to do

1. **Place the watcher key** (only remaining manual step for the watcher):
   on his laptop, in `watcher/.env` (create it from `.env.example`):
   ```
   WATCHER_LIVE=true
   WATCHER_PRIVATE_KEY=0x...   # the WATCHER wallet key (0x6D6c...D171) — NEVER the main wallet key
   ```
   The file is git-ignored. Never send the key to Muse or anyone.
2. **Run the watcher** (from `watcher/`, after `npm install`):
   ```
   npm run watch
   ```
   It will fail fast with a clear error if the key is missing/malformed or
   the wallet lacks the role. While it runs: it polls every 5 min, opens a
   moment only on a real ±2% NVDA move (rare ±5% = premium), and logs each
   poll. Stop it with Ctrl+C. `npm run status` checks the setup anytime
   without a key.
3. **First real moment:** nothing to do — the watcher opens it
   automatically on the next genuine ±2% move. No fake test moment on
   mainnet (per the plan).
4. **Frontend:** `npm run dev` (or deploy it) and open it once to confirm
   the price card + gallery load live in a browser (see the honest gap
   in §3). The mint button needs a connected wallet (any injected wallet
   on Base) and only works once a moment is open.
5. **Optional:** `npm run close <id>` closes a moment early (needs the key).

## 5. Files changed (summary)

```
build/
├── README.md                  — watcher section + layout + hard limits updated for Day-3 wiring
├── DAY3-WIRING-LOG.md         — this file
├── watcher/
│   ├── package.json           — dotenv dep, close/status scripts, contract tests
│   ├── .env.example           — WATCHER_LIVE / WATCHER_PRIVATE_KEY documented
│   └── src/
│       ├── config.ts          — contract/watcher addresses, premium price, WATCHER_LIVE
│       ├── contract.ts        — NEW: MomentNFT writes + role/id reads
│       ├── contract.test.ts   — NEW: 9 tests
│       └── index.ts           — dotenv, live guards, trigger wiring, status/close commands
└── frontend/
    ├── .env.example           — Chainlink feed env var documented
    └── app/
        ├── lib/momentNft.ts   — NEW: addresses, ABIs, formatters, metadata parser
        ├── PriceCard.tsx      — NEW: live Chainlink price card
        ├── MomentSection.tsx  — NEW: latest moment + mint button
        ├── ZoraCoin.tsx       — NEW: coin address + Basescan/Zora links
        └── HomeClient.tsx     — composes the three new sections
```

## 6. Versions

Watcher: viem 2.58.7, dotenv 16.4.7 (new), tsx 4.23.15, typescript 5.9.3,
node:test. Frontend: Next 16.4.6, wagmi 2.19.5, viem 2.58.7, React 19.3.0,
@tanstack/react-query 5.108.4. Contracts untouched (Hardhat 2.30.0,
MomentNFT as deployed 26/11).
