// Stock Moments watcher — configuration.
//
// Sources: plan §1/§3 (stock-moments-plan-20261126.md) and the Day-1
// verification (day1-verification-20261126.md). Anything marked UNVERIFIED
// below must be pinned from a primary source before it is used onchain.

// Base mainnet.
export const BASE_CHAIN_ID = 8453;
export const BASE_RPC_URL =
  process.env.BASE_RPC_URL ?? "https://mainnet.base.org";

// NVDAc — VERIFIED 26/11/2026 (Aave assessment, Phantom token page,
// Financial Datasets). B20 token, 8 decimals. Beware lookalikes: only use
// this address.
export const NVDAC_ADDRESS =
  "0xb20000000000000000000078ee7ce2fE4908108C" as const;
export const NVDAC_DECIMALS = 8;

// Chainlink NVDA feed — PINNED 26/11/2026 evening (was UNVERIFIED at
// Day-1 close). Source: Coinbase public API
// GET https://api.coinbase.com/v1/tokenized-stocks/nav-feeds
// (docs: docs.base.org "List NAV Feed Addresses") — the nav_feeds entry
// whose contract_address is the NVDAc token (0xb200…108C) gives
// nav_feed_address 0x04689a41629776563E6822F76f2e57D148d28513.
// The feed is 24/5, 8 decimals, 0.5% deviation, 24h heartbeat (Aave
// assessment). Live read (`npm run check`) still to be re-run on Day 2 —
// the Day-1 attempt was interrupted by an approval timeout and must not be
// retried without approval. The Coinbase Onchain Registry the feed reads is
// 0x3f3E8cf41cdd3b1D118c16471aB0113DfDDd5CaD (Base docs).
export const CHAINLINK_NVDA_FEED_ADDRESS =
  process.env.CHAINLINK_NVDA_FEED_ADDRESS ??
  "0x04689a41629776563E6822F76f2e57D148d28513";

// Move threshold that opens a moment (plan §1/§7): ±2% vs reference price.
export const MOVE_THRESHOLD_BPS = 200;
// Rare-moment threshold (x402 premium mint, Day 4): ±5%.
export const RARE_MOVE_THRESHOLD_BPS = 500;

// Feed heartbeat per the Aave assessment: 24h, 0.5% deviation. The feed is
// 24/5 — it holds its last value over weekends (gaps of ~52h over a normal
// weekend were observed), so a stale weekend read is expected, not a fault.
// The watcher flags staleness but never treats a weekend gap as an error.
export const FEED_HEARTBEAT_SECONDS = 24 * 3600;

// Poll interval for the watch loop.
export const POLL_INTERVAL_MS = 5 * 60 * 1000;

// Minimum gap between two moments for the same symbol (prevents a
// sustained move from opening a moment on every poll).
export const MOMENT_COOLDOWN_MS = 60 * 60 * 1000;

// Moment window + supply cap — Brown's REVISED decision, 26/11/2026
// 21:40 (supersedes the 24h / 100,000,000 set earlier the same evening).
// Cost-neutral: cap and closesAt are plain uint256 values stored per moment
// — storing 1,000 costs exactly the same gas as storing 100 or 100,000,000,
// and a 4h window costs the same as 24h. No per-wallet mint limit (anyone
// can mint; adding one would only add storage cost to minters, never to the
// project). Backup admin: the deployer grants DEFAULT_ADMIN_ROLE to a
// second wallet of Brown's after deploy (deploy script, optional
// BACKUP_ADMIN_ADDRESS) — one extra tx, ~$0.01.
export const MOMENT_WINDOW_MS = 4 * 3600 * 1000;
export const MOMENT_CAP = 1000;

// MomentNFT — official contract v4 (mintPremium x402), deployed 29/11/2026,
// verified onchain (bytecode matches the artifact byte-for-byte; USDC +
// TREASURY correct; nextMomentId 0). Deploy tx
// 0xb37a140533c218f5206f42753b40e2fba4a15730c5cb5a5034d2d2e9d4eecc78.
// Contracts #1 (0x6620…160C) and #2 (0x3D8D…b54) are abandoned — ignore them.
export const MOMENT_NFT_ADDRESS = (
  process.env.MOMENT_NFT_ADDRESS ??
  "0x57a24380e3a6c0c1c4Afc50Bd6a3E8586Da616CB"
) as `0x${string}`;

// Watcher wallet (public address only) — WATCHER_ROLE must be granted on the
// v4 contract (npm run grant:watcher-role); the old grant was on contract #2
// (27/11/2026, tx 0x2463f57f8d197376a5d88afcc5ba74d8515355cec7ea3051e8ab216edf505d24)
// and does NOT carry over. Do NOT run the watcher until the role is confirmed.
export const WATCHER_ADDRESS = (
  process.env.WATCHER_ADDRESS ??
  "0x6D6c423Fce3E7B214626a17F66AF866bfd49D171"
) as `0x${string}`;

// Premium (rare-moment, ±5%) mint price in USDC (6 decimals): $0.50.
// The x402 paid-mint path lands Day 4; until then premium moments open
// but their mint() reverts by design.
export const PREMIUM_PRICE_USDC = 500_000;

// Live mode: the watcher sends real createMoment/closeMoment transactions
// ONLY when WATCHER_LIVE=true AND WATCHER_PRIVATE_KEY is set (watcher/.env,
// git-ignored). Default is dry-run: evaluate + log, send nothing.
export const WATCHER_LIVE = process.env.WATCHER_LIVE === "true";

// Watcher persistent state file (relative to the watcher working dir).
// Override with WATCHER_STATE_PATH for tests/dry runs.
export const STATE_PATH =
  process.env.WATCHER_STATE_PATH ?? "state/state.json";
