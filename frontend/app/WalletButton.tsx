'use client';

import { useEffect, useState } from 'react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';

// Day 2: wagmi hooks replace the OnchainKit Wallet component (OnchainKit
// retired — see providers.tsx). Injected connector only: no WalletConnect
// project id, no extra account needed for the MVP.
function truncate(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export default function WalletButton() {
  const { address, isConnected, connector } = useAccount();
  const { connect, connectors, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();

  // Hydration fix (30/11/2026, extended 2/12): the wallet address AND the
  // connector list are client-only state — the server cannot know them.
  // EIP-6963 discovery adds one button per installed wallet (MetaMask,
  // OKX, SubWallet, …) only in the browser, so the server renders 1
  // button while a reconnected client renders N, and React throws a
  // hydration mismatch (and re-renders the tree, which can drop in-flight
  // mint state). Until mount, render exactly what the server renders: a
  // single disabled placeholder button.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          disabled
          className="h-10 rounded-full bg-black px-5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          Connect Wallet
        </button>
      </div>
    );
  }

  if (isConnected && address) {
    return (
      <div className="flex items-center gap-2">
        <span className="flex h-10 items-center rounded-full bg-zinc-100 px-4 font-mono text-sm dark:bg-zinc-800">
          {truncate(address)} · {connector?.name ?? 'wallet'}
        </span>
        <button
          type="button"
          onClick={() => disconnect()}
          className="h-10 rounded-full bg-zinc-200 px-4 text-sm font-medium dark:bg-zinc-800"
        >
          Disconnect
        </button>
      </div>
    );
  }

  // List every discovered wallet (fix 1 Dec 2026, 22:35): with several
  // injected wallets installed (MetaMask, SubWallet, …) the app used to
  // connect to connectors[0] blindly — possibly the wrong wallet on the
  // wrong network. Let the user pick the wallet explicitly.
  return (
    <div className="flex flex-col items-end gap-1">
      {connectors.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={isPending}
          onClick={() => connect({ connector: c })}
          className="h-10 rounded-full bg-black px-5 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          {isPending ? 'Connecting…' : `Connect ${c.name}`}
        </button>
      ))}
      {error ? (
        <span className="max-w-56 text-right text-xs text-red-500">{error.message}</span>
      ) : null}
    </div>
  );
}
