'use client';

import {
  BASESCAN_URL,
  ZORA_COIN_ADDRESS,
  ZORA_COIN_URL,
  truncateAddress,
} from './lib/momentNft';

// Zora community coin — NVDA Moments (NVM), launched 27/11/2026 on Base.
// Address comes from NEXT_PUBLIC_ZORA_COIN_ADDRESS (.env.local); the links
// are plain anchors, no wallet interaction.
export default function ZoraCoin() {
  if (!ZORA_COIN_ADDRESS) {
    return (
      <section className="rounded-xl border border-black/[.08] dark:border-white/[.145] p-5">
        <h2 className="text-lg font-medium">Community coin</h2>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          The Zora community coin launches on Day 3 — check back soon.
        </p>
      </section>
    );
  }
  return (
    <section className="rounded-xl border border-black/[.08] dark:border-white/[.145] p-5">
      <h2 className="text-lg font-medium">Community coin — NVDA Moments (NVM)</h2>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Brand-new community coin on Zora, launched during the season. NOT
        NVDA stock — no shareholder rights, entertainment / community only.
      </p>
      <p className="mt-2 font-mono text-sm">
        {truncateAddress(ZORA_COIN_ADDRESS)}{' '}
        <span className="text-zinc-500">({ZORA_COIN_ADDRESS})</span>
      </p>
      <p className="mt-2 flex flex-wrap gap-4 text-sm">
        <a
          className="underline"
          href={`${BASESCAN_URL}/address/${ZORA_COIN_ADDRESS}`}
          target="_blank"
          rel="noreferrer"
        >
          View on Basescan
        </a>
        <a
          className="underline"
          href={ZORA_COIN_URL(ZORA_COIN_ADDRESS)}
          target="_blank"
          rel="noreferrer"
        >
          View on Zora
        </a>
      </p>
    </section>
  );
}
