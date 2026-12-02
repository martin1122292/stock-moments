// Shared MomentNFT + Chainlink addresses, ABIs, and formatters for the
// Stock Moments frontend. All addresses are public onchain facts (verified
// Day 2–3); no secrets here. The full contract is in
// contracts/contracts/MomentNFT.sol.

// MomentNFT — official contract v4 (deployed 29/11/2026, mintPremium x402; contracts #1 and #2 are abandoned).
export const MOMENT_NFT_ADDRESS = (process.env
  .NEXT_PUBLIC_MOMENT_NFT_ADDRESS ?? "") as `0x${string}`;

// Zora community coin — NVDA Moments (NVM), launched 27/11/2026.
export const ZORA_COIN_ADDRESS = (process.env
  .NEXT_PUBLIC_ZORA_COIN_ADDRESS ?? "") as `0x${string}`;

// Native USDC on Base (Circle) — VERIFIED 27/11/2026 (Basescan + @x402/evm
// default assets). The x402 Exact payment asset for premium mints.
export const USDC_ADDRESS =
  "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as `0x${string}`;

// TREASURY — the payee of every premium mint (Brown's wallet). Read back
// from the v4 contract onchain (TREASURY()).
export const TREASURY_ADDRESS =
  "0x91b3869f46278e4710d41AfD811c093ae76D7Ac9" as `0x${string}`;

// x402 Exact payment: the EIP-3009 authorization is valid for 1 hour
// (the x402 default window).
export const X402_VALIDITY_SECONDS = 3600;

/**
 * Build the EIP-3009 authorization exactly as the x402 Exact client does
 * (see contracts/test/MomentNFT.test.ts signAuth — same domain, types, and
 * field order). The wallet signs TransferWithAuthorization(from, to, value,
 * validAfter, validBefore, nonce) under the USDC EIP-712 domain
 * (name "USD Coin", version "2"). USDC verifies the signature itself, so
 * the contract only has to settle it atomically with the mint.
 */
export const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export function buildEip3009Authorization(args: {
  from: `0x${string}`;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: `0x${string}`;
}) {
  return {
    domain: {
      name: "USD Coin",
      version: "2",
      chainId: 8453,
      verifyingContract: USDC_ADDRESS,
    },
    types: EIP3009_TYPES,
    primaryType: "TransferWithAuthorization" as const,
    message: {
      from: args.from,
      to: TREASURY_ADDRESS,
      value: args.value,
      validAfter: args.validAfter,
      validBefore: args.validBefore,
      nonce: args.nonce,
    },
  };
}
export const CHAINLINK_NVDA_FEED_ADDRESS = (process.env
  .NEXT_PUBLIC_CHAINLINK_NVDA_FEED_ADDRESS ??
  "0x04689a41629776563E6822F76f2e57D148d28513") as `0x${string}`;

export const BASESCAN_URL = "https://basescan.org";
export const ZORA_COIN_URL = (address: string) =>
  `https://zora.co/coin/base:${address.toLowerCase()}`;

// Feed heartbeat (Aave assessment): 24h. The feed is 24/5 — it holds its
// last value over weekends, so a stale weekend read is expected, not a fault.
export const FEED_HEARTBEAT_SECONDS = 24 * 3600;

// Minimal Chainlink AggregatorV3 interface (same as watcher/src/feed.ts).
export const AGGREGATOR_V3_ABI = [
  {
    name: "latestRoundData",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    name: "description",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

// Minimal MomentNFT interface — only what the gallery + mint button need.
export const MOMENT_NFT_ABI = [
  {
    name: "nextMomentId",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "moments",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [
      { name: "symbol", type: "string" },
      { name: "dateLabel", type: "string" },
      { name: "price", type: "int256" },
      { name: "priceDecimals", type: "uint8" },
      { name: "pctMoveBps", type: "int256" },
      { name: "chainlinkRoundId", type: "uint80" },
      { name: "openedAt", type: "uint256" },
      { name: "closesAt", type: "uint256" },
      { name: "cap", type: "uint256" },
      { name: "premium", type: "bool" },
      { name: "premiumPriceUsdc", type: "uint256" },
      { name: "exists", type: "bool" },
    ],
  },
  {
    name: "isWindowOpen",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "momentId", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "totalSupply",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "uri",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "momentId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "mint",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "momentId", type: "uint256" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    // x402 Exact paid mint (v4 contract): settles the EIP-3009 USDC
    // authorization atomically with the mint. (v, r, s) come from splitting
    // the wallet's 65-byte signature on the authorization above.
    name: "mintPremium",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "momentId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
      { name: "v", type: "uint8" },
      { name: "r", type: "bytes32" },
      { name: "s", type: "bytes32" },
    ],
    outputs: [],
  },
] as const;

/** Format a raw feed answer as dollars with 2 decimals, e.g. 15153047041 @ 8 -> "151.53". */
export function formatFeedPrice(answer: bigint, decimals: number): string {
  if (answer <= BigInt(0)) return "0.00";
  const scale = BigInt(10) ** BigInt(decimals);
  const whole = answer / scale;
  const frac2 = ((answer % scale) * BigInt(100)) / scale;
  return `${whole}.${frac2.toString().padStart(2, "0")}`;
}

/** Format signed basis points, e.g. 250 -> "+2.50%", -325 -> "-3.25%". */
export function formatPct(bps: bigint): string {
  const sign = bps >= BigInt(0) ? "+" : "-";
  const a = bps >= BigInt(0) ? bps : -bps;
  const whole = a / BigInt(100);
  const frac = a % BigInt(100);
  return `${sign}${whole}.${frac.toString().padStart(2, "0")}%`;
}

/**
 * Format a unix timestamp as a deterministic UTC string
 * ("2026-11-27 04:00:00 UTC"). Plain toISOString-based formatting, so the
 * server prerender and the browser hydration produce identical text (no
 * locale-dependent toLocaleString() — that would mismatch on hydration).
 */
export function formatUtc(unixSeconds: bigint | number): string {
  const d = new Date(Number(unixSeconds) * 1000);
  return `${d.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

/** Truncate an address for display, e.g. 0xD942…0dFd. */
export function truncateAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

export interface MomentMetadata {
  name: string;
  description: string;
  /** Onchain SVG card as a data:image/svg+xml;base64,... URI (usable as <img src>). */
  image: string;
  attributes: { trait_type: string; value: string | number | boolean }[];
}

/**
 * Decode the data:application/json;base64,... URI returned by MomentNFT.uri().
 * Returns null when the URI is missing or malformed — the caller falls back
 * to the struct fields read directly from the contract.
 */
export function parseMomentUri(uri: string | undefined): MomentMetadata | null {
  if (!uri || !uri.startsWith("data:application/json;base64,")) return null;
  try {
    const json = JSON.parse(atob(uri.slice("data:application/json;base64,".length))) as MomentMetadata;
    if (typeof json.name !== "string" || typeof json.image !== "string") return null;
    return json;
  } catch {
    return null;
  }
}
