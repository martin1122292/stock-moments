import HomeClient from "./HomeClient";

// Day 2: no Suspense boundary needed anymore — the OnchainKit Wallet that
// generated a random id during render is gone (wagmi hooks instead).
export default function Home() {
  return <HomeClient />;
}
