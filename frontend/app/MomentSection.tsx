'use client';

import { useEffect, useState } from 'react';
import {
  useAccount,
  useChainId,
  useConfig,
  useReadContract,
  useSignTypedData,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from 'wagmi';
import { getWalletClient } from 'wagmi/actions';
import { base } from 'wagmi/chains';
import { parseSignature, toHex } from 'viem';
import {
  BASESCAN_URL,
  MOMENT_NFT_ABI,
  MOMENT_NFT_ADDRESS,
  X402_VALIDITY_SECONDS,
  buildEip3009Authorization,
  formatFeedPrice,
  formatPct,
  formatUtc,
  parseMomentUri,
} from './lib/momentNft';

// Latest moment + mint button. Reads the MomentNFT contract on Base:
// nextMomentId -> the latest moment's struct, window state, minted supply,
// and its onchain metadata (data-URI JSON with the SVG card). Regular
// moments mint free (gas only, plain wagmi write). Rare moments mint via
// the x402 Exact flow: the wallet signs one EIP-3009 USDC authorization
// ($0.50 to TREASURY, valid 1h) and mintPremium settles it atomically
// with the mint in a single transaction — no separate approve step.
export default function MomentSection() {
  const { address, isConnected, connector } = useAccount();
  // Network guard (fix 1 Dec 2026): the dApp only runs on Base (chain
  // 8453). On 30 Nov Brown's MetaMask was on another network while the
  // page showed Base — the mint went nowhere, no transaction ever reached
  // any chain, and the page stuck on "waiting for confirmation". Detect
  // the mismatch here, block minting, and offer a one-tap switch.
  //
  // Hardening (1 Dec 2026, 22:35): useChainId() reads wagmi's cached
  // state, which stayed at 8453 while the wallet was actually on Base
  // Sepolia (84532) — so the page showed "Mint 1" with no warning and
  // the mint failed at the wallet. Poll the LIVE chainId from the wallet
  // provider (viem WalletClient.getChainId does a real eth_chainId call)
  // instead; the guard below runs on the live value.
  const config = useConfig();
  const stateChainId = useChainId();
  const [liveChainId, setLiveChainId] = useState<number | null>(null);
  useEffect(() => {
    if (!isConnected) {
      setLiveChainId(null);
      return;
    }
    let stopped = false;
    const tick = async () => {
      try {
        const walletClient = await getWalletClient(config);
        const id = await walletClient.getChainId();
        if (!stopped) setLiveChainId(id);
      } catch {
        /* keep last known value */
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [config, connector, isConnected]);
  const chainId = liveChainId ?? stateChainId;
  const { switchChain, isPending: isSwitchingChain } = useSwitchChain();
  const wrongNetwork = isConnected && chainId !== base.id;

  const { data: nextMomentId, isPending: nextPending } = useReadContract({
    address: MOMENT_NFT_ADDRESS,
    abi: MOMENT_NFT_ABI,
    functionName: 'nextMomentId',
    query: { refetchInterval: 30_000 },
  });

  const latestId =
    nextMomentId !== undefined && nextMomentId > BigInt(0) ? nextMomentId - BigInt(1) : null;
  const hasMoment = latestId !== null;

  const { data: moment } = useReadContract({
    address: MOMENT_NFT_ADDRESS,
    abi: MOMENT_NFT_ABI,
    functionName: 'moments',
    args: [latestId ?? BigInt(0)],
    query: { enabled: hasMoment, refetchInterval: 30_000 },
  });
  const {
    data: windowOpen,
    refetch: refetchWindow,
  } = useReadContract({
    address: MOMENT_NFT_ADDRESS,
    abi: MOMENT_NFT_ABI,
    functionName: 'isWindowOpen',
    args: [latestId ?? BigInt(0)],
    query: { enabled: hasMoment, refetchInterval: 30_000 },
  });
  const {
    data: minted,
    refetch: refetchSupply,
  } = useReadContract({
    address: MOMENT_NFT_ADDRESS,
    abi: MOMENT_NFT_ABI,
    functionName: 'totalSupply',
    args: [latestId ?? BigInt(0)],
    query: { enabled: hasMoment, refetchInterval: 30_000 },
  });
  const { data: uri } = useReadContract({
    address: MOMENT_NFT_ADDRESS,
    abi: MOMENT_NFT_ABI,
    functionName: 'uri',
    args: [latestId ?? BigInt(0)],
    query: { enabled: hasMoment },
  });

  const {
    writeContract,
    data: hash,
    isPending: isWritePending,
    error: writeError,
    reset: resetWrite,
  } = useWriteContract();
  const { isLoading: isConfirming, isSuccess: isConfirmed } =
    useWaitForTransactionReceipt({ hash });

  // x402 premium-mint state: one wallet signature (the EIP-3009 USDC
  // authorization), then the mintPremium transaction.
  const [premiumStep, setPremiumStep] = useState<'idle' | 'signing' | 'minting'>('idle');
  const [premiumError, setPremiumError] = useState<string | null>(null);
  const { signTypedDataAsync } = useSignTypedData();

  // Keep the minted count + window state fresh after a successful mint.
  useEffect(() => {
    if (isConfirmed) {
      setPremiumStep('idle');
      void refetchSupply();
      void refetchWindow();
    }
  }, [isConfirmed, refetchSupply, refetchWindow]);

  if (nextPending || nextMomentId === undefined) {
    return (
      <section>
        <h2 className="text-lg font-medium">Moment gallery</h2>
        <p className="mt-3 text-zinc-500">Loading moments…</p>
      </section>
    );
  }

  if (!hasMoment || !moment || !moment[11]) {
    return (
      <section>
        <h2 className="text-lg font-medium">Moment gallery</h2>
        <div className="mt-3 rounded-xl border border-dashed border-black/[.15] dark:border-white/[.2] p-8 text-center text-zinc-500">
          No moments yet — the watcher opens the first moment when NVDA
          moves ±2%.
        </div>
        <MintNote />
      </section>
    );
  }

  const [
    symbol,
    dateLabel,
    price,
    priceDecimals,
    pctMoveBps,
    chainlinkRoundId,
    openedAt,
    closesAt,
    cap,
    premium,
    premiumPriceUsdc,
  ] = moment;
  const metadata = parseMomentUri(uri);
  const mintedCount = minted ?? BigInt(0);
  const soldOut = mintedCount >= cap;
  const canMint =
    isConnected &&
    !wrongNetwork &&
    windowOpen === true &&
    !soldOut &&
    premiumStep === 'idle';

  // Rare-moment mint (x402 Exact): sign one EIP-3009 USDC authorization in
  // the wallet, split the signature, and call mintPremium — the contract
  // settles the $0.50 payment and the mint atomically in one transaction.
  // If the signature is bad, expired, or the nonce was already spent, the
  // whole transaction reverts: nobody can pay without minting, or mint
  // without paying.
  async function handlePremiumMint() {
    if (!address || latestId === null || !premium) return;
    setPremiumError(null);
    setPremiumStep('signing');
    try {
      const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const now = BigInt(Math.floor(Date.now() / 1000));
      const validAfter = BigInt(0);
      const validBefore = now + BigInt(X402_VALIDITY_SECONDS);
      const typed = buildEip3009Authorization({
        from: address,
        value: premiumPriceUsdc,
        validAfter,
        validBefore,
        nonce,
      });
      const signature = await signTypedDataAsync(typed);
      const { r, s, v } = parseSignature(signature);
      setPremiumStep('minting');
      writeContract({
        chainId: base.id,
        address: MOMENT_NFT_ADDRESS,
        abi: MOMENT_NFT_ABI,
        functionName: 'mintPremium',
        args: [latestId, BigInt(1), validAfter, validBefore, nonce, Number(v), r, s],
      });
    } catch (e) {
      setPremiumStep('idle');
      setPremiumError(
        e instanceof Error ? e.message.split('\n')[0] : 'Payment signing failed',
      );
    }
  }

  let buttonLabel: string;
  if (!isConnected) buttonLabel = 'Connect wallet to mint';
  else if (wrongNetwork && isSwitchingChain)
    buttonLabel = 'Switching to Base…';
  else if (wrongNetwork) buttonLabel = 'Switch to Base to mint';
  else if (premium && premiumStep === 'signing')
    buttonLabel = 'Sign the $0.50 USDC payment in your wallet…';
  else if (premium && premiumStep === 'minting')
    buttonLabel = 'Minting rare moment…';
  else if (premium)
    buttonLabel = `Mint rare — $${(Number(premiumPriceUsdc) / 1_000_000).toFixed(2)} USDC via x402`;
  else if (windowOpen === false) buttonLabel = 'Mint window closed';
  else if (soldOut) buttonLabel = 'Sold out';
  else if (isWritePending) buttonLabel = 'Waiting for wallet…';
  else if (isConfirming) buttonLabel = 'Minting…';
  else buttonLabel = 'Mint 1 — free (gas only)';

  return (
    <section>
      <h2 className="text-lg font-medium">Latest moment</h2>
      <div className="mt-3 rounded-xl border border-black/[.08] dark:border-white/[.145] p-5">
        {metadata?.image ? (
          // The onchain SVG card (data URI) — rendered as-is from the contract.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={metadata.image}
            alt={metadata.name}
            className="w-full max-w-md rounded-lg"
          />
        ) : null}
        <p className="mt-3 text-xl font-semibold">
          {metadata?.name ?? `Stock Moments - ${symbol} ${formatPct(pctMoveBps)} - ${dateLabel}`}
        </p>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
          <dt>Price</dt>
          <dd className="font-mono">${formatFeedPrice(price, priceDecimals)}</dd>
          <dt>Move</dt>
          <dd className="font-mono">{formatPct(pctMoveBps)}</dd>
          <dt>Date</dt>
          <dd className="font-mono">{dateLabel}</dd>
          <dt>Chainlink round</dt>
          <dd className="font-mono">{chainlinkRoundId.toString()}</dd>
          <dt>Minted</dt>
          <dd className="font-mono">
            {mintedCount.toString()} / {cap.toString()}
          </dd>
          <dt>Window</dt>
          <dd>
            {windowOpen === true
              ? `open until ${formatUtc(closesAt)}`
              : `closed ${formatUtc(closesAt)}`}
          </dd>
          {premium ? (
            <>
              <dt>Premium</dt>
              <dd>
                rare moment — ${(Number(premiumPriceUsdc) / 1_000_000).toFixed(2)} USDC via x402 (EIP-3009, one signature)
              </dd>
            </>
          ) : null}
        </dl>
        <p className="mt-2 text-xs text-zinc-500">
          Opened {formatUtc(openedAt)} · Moment #{latestId.toString()} ·{' '}
          <a
            className="underline"
            href={`${BASESCAN_URL}/address/${MOMENT_NFT_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
          >
            View contract on Basescan
          </a>
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {wrongNetwork ? (
          <p className="rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Your wallet is on a different network — this app only runs on
            Base (chain 8453). Minting from another network never reaches
            the chain. Tap the button below to switch, then mint again.
          </p>
        ) : null}
        <button
          type="button"
          disabled={
            (!wrongNetwork && !canMint) ||
            isWritePending ||
            isConfirming ||
            isSwitchingChain
          }
          onClick={() => {
            if (wrongNetwork) {
              switchChain({ chainId: base.id });
              return;
            }
            if (premium) {
              void handlePremiumMint();
            } else if (latestId !== null) {
              writeContract({
                chainId: base.id,
                address: MOMENT_NFT_ADDRESS,
                abi: MOMENT_NFT_ABI,
                functionName: 'mint',
                args: [latestId, BigInt(1)],
              });
            }
          }}
          className="h-12 rounded-full bg-black px-5 font-medium text-white disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600 dark:bg-white dark:text-black dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
        >
          {buttonLabel}
        </button>
        {premiumError ? (
          <p className="text-sm text-red-500">
            Premium mint failed: {premiumError}
          </p>
        ) : null}
        {writeError ? (
          <p className="text-sm text-red-500">
            Mint failed: {writeError.message.split('\n')[0]}
          </p>
        ) : null}
        {hash ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {isConfirmed ? 'Minted! ' : 'Transaction sent — waiting for confirmation. '}
            <a
              className="underline"
              href={`${BASESCAN_URL}/tx/${hash}`}
              target="_blank"
              rel="noreferrer"
            >
              View on Basescan
            </a>{' '}
            {!isConfirmed ? (
              <button
                type="button"
                className="underline"
                onClick={() => resetWrite()}
              >
                (stuck? reset and try again)
              </button>
            ) : null}
          </p>
        ) : null}
        {isConnected ? (
          <p className="text-xs text-zinc-500">
            Wallet: {connector?.name ?? 'unknown'} · Chain:{' '}
            {chainId ?? '…'}
            {chainId === base.id
              ? ' (Base)'
              : chainId === 84532
                ? ' (Base Sepolia — wrong network)'
                : ''}
          </p>
        ) : null}
        <MintNote />
      </div>
    </section>
  );
}

function MintNote() {
  return (
    <p className="text-sm text-zinc-500">
      Regular moments mint free (gas only). Rare moments mint via x402
      ($0.50 USDC): sign the payment in your wallet, then the mint settles
      in the same transaction.
    </p>
  );
}
