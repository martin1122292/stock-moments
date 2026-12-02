// Stock Moments watcher — entry point.
//
// Commands:
//   npm run check   — one-shot live check against Base mainnet (read-only).
//   npm run watch   — poll loop: reads the feed every POLL_INTERVAL_MS and
//                     evaluates moves vs the persisted day-open reference.
//                     DRY-RUN by default (logs "TRIGGER", sends nothing).
//                     LIVE mode (sends real createMoment txs) needs
//                     WATCHER_LIVE=true + WATCHER_PRIVATE_KEY in the
//                     environment (watcher/.env, git-ignored).
//   npm run status  — read-only setup check: feed, nextMomentId, watcher
//                     role + ETH balance. No key needed, sends nothing.
//   npm run close <id> — close moment <id> early (needs WATCHER_PRIVATE_KEY;
//                     sends one closeMoment tx from the watcher wallet).
//
// Env: BASE_RPC_URL, CHAINLINK_NVDA_FEED_ADDRESS, MOMENT_NFT_ADDRESS,
// WATCHER_ADDRESS, WATCHER_POLL_MS, WATCHER_STATE_PATH, WATCHER_LIVE,
// WATCHER_PRIVATE_KEY (live mode only, never logged, never committed).
// dotenv loads watcher/.env first — it must stay the first import.
import "dotenv/config";
import { formatEther } from "viem";
import {
  CHAINLINK_NVDA_FEED_ADDRESS,
  MOMENT_CAP,
  MOMENT_COOLDOWN_MS,
  MOMENT_NFT_ADDRESS,
  MOMENT_WINDOW_MS,
  MOVE_THRESHOLD_BPS,
  NVDAC_ADDRESS,
  POLL_INTERVAL_MS,
  PREMIUM_PRICE_USDC,
  RARE_MOVE_THRESHOLD_BPS,
  STATE_PATH,
  WATCHER_ADDRESS,
  WATCHER_LIVE,
} from "./config.js";
import {
  closeMomentTx,
  getNextMomentId,
  hasWatcherRole,
  makeWatcherWallet,
  openMoment,
} from "./contract.js";
import { evaluateMove, formatPrice } from "./detect.js";
import { isFeedConfigured, makeClient, readFeed, readToken } from "./feed.js";
import {
  dayLabelFor,
  freshState,
  isCooldownActive,
  loadState,
  saveState,
} from "./state.js";

async function check(): Promise<void> {
  const client = makeClient();
  console.log(`Base mainnet (chain 8453) — NVDAc ${NVDAC_ADDRESS}`);

  // 1. Live read of the NVDAc token itself — proves the RPC + viem path.
  // (name() dropped Day 2: the B20 precompile times out on it.)
  const token = await readToken(client);
  console.log(
    `Token: symbol=${token.symbol} decimals=${token.decimals}`
  );

  // 2. Feed read — only possible once the feed address is pinned.
  if (!isFeedConfigured()) {
    console.log(
      `Feed: SKIPPED — CHAINLINK_NVDA_FEED_ADDRESS is UNVERIFIED (see src/config.ts). ` +
        `Pin it from data.chain.link, then re-run this check.`
    );
    return;
  }
  const feed = await readFeed(client);
  console.log(
    `Feed ${CHAINLINK_NVDA_FEED_ADDRESS}: ${feed.description} ` +
      `round=${feed.roundId} price=${formatPrice(feed.answer, feed.decimals)} ` +
      `updatedAt=${new Date(Number(feed.updatedAt) * 1000).toISOString()} stale=${feed.stale}`
  );
}

/** Read-only setup check — feed, contract state, watcher role + balance. */
async function status(): Promise<void> {
  const client = makeClient();
  console.log(`MomentNFT: ${MOMENT_NFT_ADDRESS}`);
  console.log(`Watcher wallet: ${WATCHER_ADDRESS}`);
  console.log(
    `Mode: ${WATCHER_LIVE ? "LIVE (sends txs when a moment triggers)" : "dry-run (no txs)"} ` +
      `— WATCHER_PRIVATE_KEY ${process.env.WATCHER_PRIVATE_KEY ? "is set" : "is NOT set"}`
  );
  const feed = await readFeed(client);
  console.log(
    `Feed ${CHAINLINK_NVDA_FEED_ADDRESS}: ${feed.description} ` +
      `round=${feed.roundId} price=${formatPrice(feed.answer, feed.decimals)} ` +
      `updatedAt=${new Date(Number(feed.updatedAt) * 1000).toISOString()} stale=${feed.stale}`
  );
  const nextId = await getNextMomentId(client);
  console.log(`nextMomentId: ${nextId} (${nextId === 0n ? "no moments yet" : `latest moment id ${nextId - 1n}`})`);
  const hasRole = await hasWatcherRole(client, WATCHER_ADDRESS);
  console.log(`Watcher holds WATCHER_ROLE: ${hasRole}`);
  const balance = await client.getBalance({ address: WATCHER_ADDRESS });
  console.log(`Watcher ETH balance: ${formatEther(balance)} ETH`);
  if (!hasRole) {
    console.log("WARNING: watcher wallet does NOT hold WATCHER_ROLE — live mode will refuse to start.");
  }
  if (balance === 0n) {
    console.log("WARNING: watcher wallet holds 0 ETH — it cannot pay gas until funded.");
  }
}

/**
 * Validate the live-mode setup BEFORE polling starts (fail fast, no tx):
 * key present + well-formed, wallet holds WATCHER_ROLE. Balance is logged
 * (warning when 0) but does not block startup — the wallet may be funded
 * after the watcher starts.
 */
async function liveWallet(): Promise<ReturnType<typeof makeWatcherWallet>> {
  const key = process.env.WATCHER_PRIVATE_KEY;
  if (!key) {
    throw new Error(
      "WATCHER_LIVE=true but WATCHER_PRIVATE_KEY is not set. " +
        "Put the watcher wallet key in watcher/.env (git-ignored) or export it, then restart."
    );
  }
  const wallet = makeWatcherWallet(key);
  console.log(`Live mode: watcher wallet ${wallet.address}`);
  const client = makeClient();
  const hasRole = await hasWatcherRole(client, wallet.address);
  if (!hasRole) {
    throw new Error(
      `Watcher wallet ${wallet.address} does NOT hold WATCHER_ROLE on ${MOMENT_NFT_ADDRESS}. ` +
        "Grant it first (grant:watcher-role), then restart. Refusing to start live mode."
    );
  }
  const balance = await client.getBalance({ address: wallet.address });
  console.log(`Watcher wallet balance: ${formatEther(balance)} ETH`);
  if (balance === 0n) {
    console.log("WARNING: watcher wallet holds 0 ETH — createMoment txs will fail until it is funded.");
  }
  return wallet;
}

async function watch(): Promise<void> {
  const client = makeClient();
  if (!isFeedConfigured()) {
    throw new Error(
      "Cannot watch: CHAINLINK_NVDA_FEED_ADDRESS is UNVERIFIED — pin it first (see src/config.ts)."
    );
  }
  // Live-mode guards run once, before the first poll — a bad setup fails
  // here, never mid-loop after a trigger.
  const wallet = WATCHER_LIVE ? await liveWallet() : null;
  const pollMs = Number(process.env.WATCHER_POLL_MS ?? POLL_INTERVAL_MS);
  console.log(
    `Watching NVDA feed every ${pollMs / 1000}s ` +
      `(threshold ±${MOVE_THRESHOLD_BPS} bps, rare ±${RARE_MOVE_THRESHOLD_BPS} bps, ` +
      `cooldown ${MOMENT_COOLDOWN_MS / 60000} min). State: ${STATE_PATH}. ` +
      (WATCHER_LIVE
        ? "LIVE mode: triggers send real createMoment txs."
        : "Dry-run: no transactions are ever sent from here.")
  );
  for (;;) {
    try {
      const feed = await readFeed(client);
      const today = dayLabelFor(new Date());
      let state = loadState(STATE_PATH);
      if (!state || state.dayLabel !== today) {
        // New day (or first run): fresh reference. A day rollover resets the
        // reference to the first reading of the new day, so a restart can
        // never re-trigger yesterday's moments.
        if (state && state.dayLabel !== today) {
          console.log(`Day rolled over ${state.dayLabel} -> ${today}: reference reset.`);
        }
        state = freshState(today);
      }

      if (state.referencePrice === null) {
        state.referencePrice = feed.answer.toString();
        state.referenceRoundId = feed.roundId.toString();
        state.referenceUpdatedAt = new Date(Number(feed.updatedAt) * 1000).toISOString();
        console.log(
          `Reference price set for ${today}: ${formatPrice(feed.answer, feed.decimals)} (round ${feed.roundId})`
        );
        state.lastProcessedRoundId = feed.roundId.toString();
      } else {
        const ev = evaluateMove(
          BigInt(state.referencePrice),
          feed.answer,
          MOVE_THRESHOLD_BPS,
          RARE_MOVE_THRESHOLD_BPS
        );
        const alreadySeen =
          state.lastProcessedRoundId !== null &&
          feed.roundId <= BigInt(state.lastProcessedRoundId);
        const coolingDown = isCooldownActive(state, Date.now(), MOMENT_COOLDOWN_MS);
        console.log(
          `round=${feed.roundId} price=${formatPrice(feed.answer, feed.decimals)} ` +
            `move=${ev.moveBps} bps (${ev.direction}) triggered=${ev.triggered} rare=${ev.rare} ` +
            `stale=${feed.stale} seen=${alreadySeen} cooldown=${coolingDown}`
        );
        if (ev.triggered && !feed.stale && !alreadySeen && !coolingDown) {
          if (!WATCHER_LIVE || !wallet) {
            console.log(
              `TRIGGER — moment would open here: ${ev.direction} ${ev.moveBps} bps, ` +
                `rare=${ev.rare} (dry-run, no tx sent).`
            );
            state.lastMomentOpenedAt = new Date().toISOString();
            state.momentsOpenedToday += 1;
            state.lastProcessedRoundId = feed.roundId.toString();
          } else {
            // Live: send createMoment from the watcher wallet. On failure
            // the round is deliberately NOT marked processed, so the next
            // poll re-evaluates (and retries) the same round.
            try {
              const { momentId, txHash } = await openMoment({
                publicClient: client,
                walletClient: wallet.walletClient,
                input: {
                  symbol: "NVDA",
                  dateLabel: today,
                  price: feed.answer,
                  priceDecimals: feed.decimals,
                  pctMoveBps: ev.moveBps,
                  chainlinkRoundId: feed.roundId,
                  closesAtSeconds:
                    Math.floor(Date.now() / 1000) + MOMENT_WINDOW_MS / 1000,
                  cap: BigInt(MOMENT_CAP),
                  premium: ev.rare,
                  premiumPriceUsdc: ev.rare ? BigInt(PREMIUM_PRICE_USDC) : 0n,
                },
              });
              console.log(
                `MOMENT OPENED id=${momentId} tx=${txHash} ` +
                  `${ev.direction} ${ev.moveBps} bps rare=${ev.rare} closes in ${MOMENT_WINDOW_MS / 3600000}h`
              );
              state.lastMomentOpenedAt = new Date().toISOString();
              state.momentsOpenedToday += 1;
              state.lastProcessedRoundId = feed.roundId.toString();
            } catch (err) {
              console.error(
                "createMoment FAILED — round NOT marked processed, will retry next poll:",
                err
              );
            }
          }
        } else {
          state.lastProcessedRoundId = feed.roundId.toString();
        }
      }
      saveState(STATE_PATH, state);
    } catch (err) {
      // Transient RPC failure must not kill the watcher: log and retry on
      // the next poll. State is untouched on a failed poll.
      console.error(`poll error (retrying in ${pollMs / 1000}s):`, err);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** Close one moment early — one closeMoment tx from the watcher wallet. */
async function closeCmd(momentIdRaw: string | undefined): Promise<void> {
  if (momentIdRaw === undefined || !/^\d+$/.test(momentIdRaw)) {
    throw new Error("Usage: npm run close <momentId> (non-negative integer)");
  }
  const key = process.env.WATCHER_PRIVATE_KEY;
  if (!key) {
    throw new Error(
      "WATCHER_PRIVATE_KEY is not set. Put the watcher wallet key in watcher/.env (git-ignored) or export it."
    );
  }
  const wallet = makeWatcherWallet(key);
  const client = makeClient();
  const hasRole = await hasWatcherRole(client, wallet.address);
  if (!hasRole) {
    throw new Error(
      `Watcher wallet ${wallet.address} does NOT hold WATCHER_ROLE on ${MOMENT_NFT_ADDRESS}.`
    );
  }
  const momentId = BigInt(momentIdRaw);
  const { txHash } = await closeMomentTx({
    publicClient: client,
    walletClient: wallet.walletClient,
    momentId,
  });
  console.log(`Moment ${momentId} closed early. Tx: ${txHash}`);
}

const cmd = process.argv[2];
if (cmd === "check") {
  await check();
} else if (cmd === "watch") {
  await watch();
} else if (cmd === "status") {
  await status();
} else if (cmd === "close") {
  await closeCmd(process.argv[3]);
} else {
  console.error("Usage: npm run check | npm run watch | npm run status | npm run close <momentId>");
  process.exit(1);
}
