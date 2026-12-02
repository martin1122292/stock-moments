'use client';

import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider, createConfig, http } from 'wagmi';
import { base } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';

// Day 2: OnchainKit is RETIRED (repo archived, no replacement library —
// see DAY1-LOG.md; Brown confirmed the switch 17:57 on 26/11). Wallet
// connection is now plain wagmi + viem, Base only, injected connector
// (MetaMask / Coinbase Wallet extension / any injected wallet). No CDP API
// key and no extra account are needed for the MVP.
const config = createConfig({
  chains: [base],
  connectors: [injected()],
  transports: {
    [base.id]: http(),
  },
});

const queryClient = new QueryClient();

export function Providers(props: { children: ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </WagmiProvider>
  );
}
