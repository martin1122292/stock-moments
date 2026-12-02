# Stock Moments — build (Day 2)

Meme-track entry for the Base Stocks Maxxing builder quest (Coinbase).
Plan: `../files/stock-moments-plan-20261126.md`.
Day-1 verification + versions: `DAY1-LOG.md` (read it first).
Day-2 work: `DAY2-LOG.md`.

## What this is

- **Moment NFTs**: when NVDA (B20 token `NVDAc`) moves ±2% in a day, a
  limited mint window opens for a collectible "moment" NFT on Base mainnet.
  Metadata + card art are generated **onchain** (`uri()` returns a data-URI
  JSON with an SVG card) — no server or IPFS dependency for the MVP.
- **Zora community coin**: a brand-new community coin launched on Zora
  during the season (Day 3). It is NOT NVDA stock and carries no shareholder
  rights — entertainment/community token only.
- **Frontend**: Next.js + **wagmi + viem** (Day 2: OnchainKit was retired by
  Base — repo archived, no replacement — and Brown confirmed dropping it on
  26/11 17:57; the $13,000 OnchainKit prize is not pursued).
- **x402**: rare moments (±5%) mint via a $0.50 USDC pay-per-mint (Day 4).

## Layout

```
build/
├── README.md            — this file
├── DAY1-LOG.md          — Day-1 verification, versions, build results, blockers
├── DAY2-LOG.md          — Day-2 work: live feed read, MomentNFT metadata,
│                          watcher state, frontend wagmi refactor
├── DAY3-PREP-LOG.md     — Day-3 prep: deploy script, contract review, coin
│                          proposal, watcher-wallet plan (deploy/launch done
│                          26–27/11 — see the log's UPDATE sections)
├── DAY3-WIRING-LOG.md   — Day-3 wiring: watcher live-tx mode, frontend
│                          price card + mint button, end-to-end check
├── DAY4-X402-LOG.md     — Day-4: the deployed contract cannot support an
│                          x402-paid mint (blocker) + paths forward
├── DAY4-FIX-LOG.md      — Day-4 fix (Option A): mintPremium via EIP-3009,
│                          tests, deploy package (contracts-deploy-v4.zip)
├── contracts/           — Hardhat (MomentNFT, ERC-1155, onchain metadata)
├── watcher/             — Node/TS price watcher (Chainlink NVDAc feed)
│   └── state/           — runtime state (git-ignored): day reference, last round
├── zora-launch/         — Zora coin launch scripts (SDK 0.8.0; coin live 27/11)
└── frontend/            — Next.js 16 + wagmi/viem app
```

## How to run each part

### Contracts

```bash
cd contracts
npm install
npx hardhat compile
npx hardhat test
```

No deployment yet. `hardhat.config.ts` has a Base mainnet network entry
(RPC only) and deliberately **no private key anywhere**. Deployment is a
Day-3 step that needs Brown's contract review first and his own wallet.

### Watcher

```bash
cd watcher
npm install
npm run typecheck
npm test                 # unit tests for move detection + state + contract args
npm run check            # one-shot live read against Base mainnet (read-only)
npm run status           # read-only setup check: feed, nextMomentId, watcher role + balance
npm run watch            # poll loop — DRY-RUN by default (logs only, no tx)
# Live mode (sends real createMoment txs when a moment triggers):
#   1. put the watcher wallet key in watcher/.env (git-ignored):
#        WATCHER_LIVE=true
#        WATCHER_PRIVATE_KEY=0x...   # watcher wallet ONLY, never the main wallet
#   2. npm run watch
npm run close <id>       # close moment <id> early (needs WATCHER_PRIVATE_KEY)
```

`npm run check` reads the NVDAc token (symbol/decimals) and the Chainlink
NVDA feed live — verified working on Day 2 (see DAY2-LOG.md). The feed
address is pinned in `watcher/src/config.ts`. State persists to
`state/state.json` (day-open reference, last processed round id, cooldown);
override with `WATCHER_STATE_PATH`. Poll interval override for dry runs:
`WATCHER_POLL_MS=15000`. Live mode refuses to start without the key, and
refuses to start when the wallet does not hold `WATCHER_ROLE` (both checked
before the first poll). A failed createMoment is retried on the next poll
(the round is not marked processed); a duplicate open for the same
Chainlink round is refused onchain-check first. See DAY3-WIRING-LOG.md.

### Frontend

```bash
cd frontend
npm install
npm run dev              # http://localhost:3000
npm run build            # production build
```

No API keys are needed for the MVP: the wallet connects via wagmi's
injected connector and the Base RPC is public. Set the contract addresses
in `.env.local` after the Day-3 deployment/launch (see `.env.example`).

## Watcher → contract wiring (Day 3 — implemented, see DAY3-WIRING-LOG.md)

Actors: the **watcher** (off-chain service, holds a `WATCHER_ROLE` key),
the **MomentNFT** contract (Base mainnet), and **users** (mint).

1. **Poll.** Every 5 min the watcher reads the Chainlink NVDA feed
   (`latestRoundData`) and evaluates the move vs the persisted day-open
   reference (local day, Asia/Ho_Chi_Minh; first reading of the day is the
   reference; a day rollover resets it).
2. **Trigger — ALL must hold:** abs move ≥ 200 bps (±2%); feed not stale
   (`updatedAt` within the 24h heartbeat); round id not already processed;
   ≥ 60 min since the last moment opened (cooldown); reference set.
   Rare moment = abs move ≥ 500 bps (±5%).
3. **Open.** The watcher sends `createMoment(symbol="NVDA",
   dateLabel=<local YYYY-MM-DD>, price=<feed answer>,
   priceDecimals=8, pctMoveBps, chainlinkRoundId,
   closesAt=now+4h, cap=1000, premium=<rare>,
   premiumPriceUsdc=<rare ? 500000 : 0>)` from the watcher wallet — only
   in live mode (`WATCHER_LIVE=true` + `WATCHER_PRIVATE_KEY` in
   `watcher/.env`); dry-run is the default and only logs. Before writing,
   the watcher reads the latest onchain moment's Chainlink round id and
   refuses a duplicate open for the same round.
   Window + cap per Brown's revised 26/11 decision (was 4h / 100, briefly
   24h / 100,000,000, now 4h / 1000). Cost-neutral: cap and closesAt are
   plain uint256 values — 1,000 costs the same gas as 100. Backup admin:
   deployer grants DEFAULT_ADMIN_ROLE to Brown's second wallet after deploy
   (deploy script, optional BACKUP_ADMIN_ADDRESS). Gas is paid by the
   watcher wallet (needs ~$1–2 of ETH on Base).
4. **Close.** The window closes at `closesAt`, or early via `closeMoment`
   (watcher closes early if the feed goes stale or at market close).
5. **Mint.** Users call `mint(id, amount)` directly — free (gas only).
   Premium moments revert until the Day-4 x402 paid-mint path lands.
6. **Anti-retrigger.** `lastProcessedRoundId` + 60-min cooldown + one
   reference per day, all persisted in `state/state.json`, so a restart
   can never re-open yesterday's moments or double-open one round.
7. **Deploy setup (Day 3).** Brown deploys MomentNFT from his wallet
   (gets `DEFAULT_ADMIN_ROLE`), grants `WATCHER_ROLE` to the watcher
   wallet address, and funds the watcher wallet with a little ETH. The
   watcher wallet is a fresh project wallet (key in `watcher/.env`, never
   committed) — NOT Brown's main wallet.
8. **Failure modes.** Feed stale → no moment opens, watcher logs.
   Watcher down → moments are missed (acceptable; the daily-recap moment
   in the plan covers quiet days). Transient RPC failure → the poll logs
   the error and retries next poll; state is untouched on a failed poll.

## Approval gates ahead (need Brown)

| Step | When | Needs Brown |
| --- | --- | --- |
| MomentNFT contract review | Day 2 (27/11, tonight) | Review before any deploy |
| Deploy MomentNFT to Base mainnet | Day 3 (28/11) | Approve + his wallet signs (Muse never holds keys) |
| Zora community coin launch | Day 3 (28/11) | Approve name/symbol/art + his wallet signs |
| Demo mints / coin buys with real USDC | Day 3–5 (29–30/11) | His wallet + a few USDC |
| Demo video + X post draft + Submission Form draft | Day 7 (2/12) | Approve before any submission |
| Final submission (form + X post) | Day 9 (4/12) | Approve before submitting |

## Hard limits (this agent's run — Day-3 wiring)

- NO transactions sent by this agent (no mainnet tx of any kind, no moment
  created real or fake). The watcher code CAN send createMoment/closeMoment
  in live mode — but only when Brown runs it himself with the key in
  watcher/.env on his laptop. This run verified the live-mode guards
  read-only (refusal without a key / without the role).
- NO private key or seed generated, printed, stored, or committed. The
  live-mode tests used a freshly generated throwaway key that was never
  written to disk and is gone.
- NO redeploy, NO contract changes, NO address changes. Contract #2
  (0x3D8D…4b54) and the Zora coin (0xD942…0dFd) are untouched.
- NO submissions, NO X posts.
