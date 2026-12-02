import { createPublicClient, http } from "viem";
import { base } from "viem/chains";
import {
  BASE_RPC_URL,
  CHAINLINK_NVDA_FEED_ADDRESS,
  FEED_HEARTBEAT_SECONDS,
  NVDAC_ADDRESS,
} from "./config.js";

// Minimal Chainlink AggregatorV3 interface.
const AGGREGATOR_V3_ABI = [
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

const ERC20_MIN_ABI = [
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  // NOTE: no `name()` — the B20 precompile times out on it (Day 2).
] as const;

export function makeClient() {
  return createPublicClient({
    chain: base,
    transport: http(BASE_RPC_URL),
  });
}

// Concrete client type (avoids viem's bare-PublicClient generic mismatch:
// a bare `PublicClient` annotation does not accept the client that
// createPublicClient() actually returns).
export type WatcherClient = ReturnType<typeof makeClient>;

export interface FeedReading {
  roundId: bigint;
  answer: bigint;
  startedAt: bigint;
  updatedAt: bigint;
  decimals: number;
  description: string;
  /** True when updatedAt is older than the feed heartbeat. */
  stale: boolean;
}

export function isFeedConfigured(): boolean {
  return (
    CHAINLINK_NVDA_FEED_ADDRESS !==
    "0x0000000000000000000000000000000000000000"
  );
}

/** Read the Chainlink NVDA feed. Throws if the feed address is not configured. */
export async function readFeed(client: WatcherClient): Promise<FeedReading> {
  if (!isFeedConfigured()) {
    throw new Error(
      "CHAINLINK_NVDA_FEED_ADDRESS is not set (UNVERIFIED — see src/config.ts). " +
        "Pin it from data.chain.link before reading the feed."
    );
  }
  const [roundId, answer, startedAt, updatedAt] = await client.readContract({
    address: CHAINLINK_NVDA_FEED_ADDRESS as `0x${string}`,
    abi: AGGREGATOR_V3_ABI,
    functionName: "latestRoundData",
  });
  const [decimals, description] = await Promise.all([
    client.readContract({
      address: CHAINLINK_NVDA_FEED_ADDRESS as `0x${string}`,
      abi: AGGREGATOR_V3_ABI,
      functionName: "decimals",
    }),
    client.readContract({
      address: CHAINLINK_NVDA_FEED_ADDRESS as `0x${string}`,
      abi: AGGREGATOR_V3_ABI,
      functionName: "description",
    }),
  ]);
  const now = BigInt(Math.floor(Date.now() / 1000));
  return {
    roundId,
    answer,
    startedAt,
    updatedAt,
    decimals,
    description,
    stale: now - updatedAt > BigInt(FEED_HEARTBEAT_SECONDS),
  };
}

export interface TokenInfo {
  symbol: string;
  decimals: number;
}

/**
 * Read the NVDAc token contract itself (decimals/symbol). NOTE 26/11/2026
 * (Day 2): the B20 precompile does NOT answer `name()` over `eth_call` —
 * the public RPC times out on that selector (viem TimeoutError, confirmed
 * twice). `name()` was dropped; symbol/decimals are kept. The token name
 * ("NVIDIA Corporation", per the Aave assessment) is known from docs, not
 * from the chain.
 */
export async function readToken(client: WatcherClient): Promise<TokenInfo> {
  const [symbol, decimals] = await Promise.all([
    client.readContract({
      address: NVDAC_ADDRESS,
      abi: ERC20_MIN_ABI,
      functionName: "symbol",
    }),
    client.readContract({
      address: NVDAC_ADDRESS,
      abi: ERC20_MIN_ABI,
      functionName: "decimals",
    }),
  ]);
  return { symbol, decimals };
}
