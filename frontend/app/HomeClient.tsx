'use client';

import MomentSection from './MomentSection';
import PriceCard from './PriceCard';
import WalletButton from './WalletButton';
import ZoraCoin from './ZoraCoin';

// Day-3 wiring: live NVDA price from the Chainlink feed, latest moment +
// mint button from MomentNFT (contract #2, Base), and the Zora coin link.
// Wallet is plain wagmi (OnchainKit retired, Day 2).
export default function HomeClient() {
  return (
    <div className="flex flex-col flex-1 items-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col gap-8 py-12 px-6 bg-white dark:bg-black">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
              Stock Moments
            </h1>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              Big NVDA moves, minted as collectible moments on Base.
            </p>
          </div>
          <WalletButton />
        </header>

        <PriceCard />

        <MomentSection />

        <ZoraCoin />

        <footer className="border-t border-black/[.08] dark:border-white/[.145] pt-4 text-xs leading-5 text-zinc-500">
          <p>
            Stock Moments is a community collectibles experiment. The Zora
            community coin and moment NFTs are NOT shares of NVIDIA
            Corporation and carry no shareholder rights (no voting, no
            dividends). Not available to users in the United States.
          </p>
        </footer>
      </main>
    </div>
  );
}
