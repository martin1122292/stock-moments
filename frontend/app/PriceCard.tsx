'use client';

import { useEffect, useState } from 'react';
import { useReadContract } from 'wagmi';
import {
  AGGREGATOR_V3_ABI,
  CHAINLINK_NVDA_FEED_ADDRESS,
  FEED_HEARTBEAT_SECONDS,
  formatFeedPrice,
  formatUtc,
} from './lib/momentNft';

// Live NVDA price card — reads the Chainlink feed on Base directly from the
// browser (wagmi useReadContract, refetched every 60s). Client component:
// the query starts empty on the server prerender and fills in after
// hydration (TanStack Query pattern per the Next.js client-side fetching
// guide). Time-dependent text (stale warning, "x min ago") renders only
// after mount, so the server HTML and the hydrated HTML never disagree.
export default function PriceCard() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const {
    data: round,
    isPending: roundPending,
    isError: roundError,
  } = useReadContract({
    address: CHAINLINK_NVDA_FEED_ADDRESS,
    abi: AGGREGATOR_V3_ABI,
    functionName: 'latestRoundData',
    query: { refetchInterval: 60_000 },
  });
  const { data: decimals } = useReadContract({
    address: CHAINLINK_NVDA_FEED_ADDRESS,
    abi: AGGREGATOR_V3_ABI,
    functionName: 'decimals',
  });
  const { data: description } = useReadContract({
    address: CHAINLINK_NVDA_FEED_ADDRESS,
    abi: AGGREGATOR_V3_ABI,
    functionName: 'description',
  });

  const feedDecimals = decimals ?? 8;
  const roundId = round?.[0];
  const answer = round?.[1];
  const updatedAt = round?.[3];
  const stale =
    mounted && updatedAt !== undefined
      ? Date.now() / 1000 - Number(updatedAt) > FEED_HEARTBEAT_SECONDS
      : false;
  const updatedAgoMin =
    mounted && updatedAt !== undefined
      ? Math.max(0, Math.floor((Date.now() / 1000 - Number(updatedAt)) / 60))
      : null;

  return (
    <section className="rounded-xl border border-black/[.08] dark:border-white/[.145] p-5">
      <h2 className="text-lg font-medium">NVDA — live price</h2>
      {roundPending ? (
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Reading the Chainlink feed…
        </p>
      ) : roundError || answer === undefined ? (
        <p className="mt-2 text-red-500">
          Could not read the feed — check your connection and refresh.
        </p>
      ) : (
        <div className="mt-2">
          <p className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
            ${formatFeedPrice(answer, feedDecimals)}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {description ?? 'Coinbase NVDA'} · Chainlink round{' '}
            <span className="font-mono">{roundId?.toString()}</span>
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Updated {updatedAt !== undefined ? formatUtc(updatedAt) : '—'}
            {updatedAgoMin !== null ? ` (${updatedAgoMin} min ago)` : ''}
          </p>
          {stale ? (
            <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Feed is stale (no update in 24h) — the feed is 24/5, so a
              weekend gap is expected. The watcher will not open a moment
              from a stale feed.
            </p>
          ) : null}
        </div>
      )}
      <p className="mt-3 text-sm text-zinc-500">
        Moment opens when NVDA moves ±2% vs the day reference; ±5% opens a
        rare (x402) moment.
      </p>
    </section>
  );
}
