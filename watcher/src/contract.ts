// MomentNFT onchain writes — live mode only.
//
// The watcher is DRY-RUN by default: it evaluates the feed and logs what it
// would do. Real transactions are sent ONLY when WATCHER_LIVE=true and
// WATCHER_PRIVATE_KEY is set (watcher/.env, git-ignored; Brown places the
// key himself — Muse never generates, prints, stores, or commits it).
// This module never reads the key from anywhere else, and never logs it.
//
// Safety notes:
// - The watcher is the ONLY holder of WATCHER_ROLE, so nothing else can
//   race it for `nextMomentId`: the id read before the write is the id the
//   new moment gets.
// - `openMoment` waits for the receipt and checks its status; a failed tx
//   throws, and the caller must NOT advance lastProcessedRoundId (the same
//   round is re-evaluated and retried on the next poll).
import {
  createWalletClient,
  http,
  type Account,
  type Chain,
  type Transport,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  BASE_RPC_URL,
  MOMENT_NFT_ADDRESS,
} from "./config.js";
import type { WatcherClient } from "./feed.js";

// Minimal MomentNFT interface — only what the watcher needs (createMoment,
// closeMoment, and the read-only role/id getters). The full contract is in
// contracts/contracts/MomentNFT.sol.
export const MOMENT_NFT_ABI = [
  {
    name: "createMoment",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "symbol", type: "string" },
      { name: "dateLabel", type: "string" },
      { name: "price", type: "int256" },
      { name: "priceDecimals", type: "uint8" },
      { name: "pctMoveBps", type: "int256" },
      { name: "chainlinkRoundId", type: "uint80" },
      { name: "closesAt", type: "uint256" },
      { name: "cap", type: "uint256" },
      { name: "premium", type: "bool" },
      { name: "premiumPriceUsdc", type: "uint256" },
    ],
    outputs: [{ name: "momentId", type: "uint256" }],
  },
  {
    name: "closeMoment",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "momentId", type: "uint256" }],
    outputs: [],
  },
  {
    name: "nextMomentId",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    // Full Moment struct getter — used only to read the latest moment's
    // Chainlink round id (duplicate guard in openMoment).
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
    name: "WATCHER_ROLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "hasRole",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

// Wallet client with account + chain bound at creation, so writeContract
// does not need them passed per call. (The bare ReturnType of
// createWalletClient loses those generics and makes viem demand account +
// chain on every write.)
export type WatcherWalletClient = WalletClient<Transport, Chain, Account>;

export interface CreateMomentInput {
  symbol: string;
  /** Local day, YYYY-MM-DD (Asia/Ho_Chi_Minh). */
  dateLabel: string;
  /** Raw Chainlink answer (feed decimals). */
  price: bigint;
  priceDecimals: number;
  /** Signed move vs the day reference, basis points. */
  pctMoveBps: bigint;
  chainlinkRoundId: bigint;
  /** Mint-window close time, unix seconds (must be in the future). */
  closesAtSeconds: number;
  cap: bigint;
  premium: boolean;
  /** USDC amount (6 decimals) for a premium moment; 0 for regular. */
  premiumPriceUsdc: bigint;
}

const UINT80_MAX = 2n ** 80n - 1n;

/** True for a 0x-prefixed 32-byte hex private key. No key is ever logged. */
export function isValidPrivateKey(key: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(key);
}

/**
 * Build a viem wallet client from a watcher private key. Throws on a
 * malformed key. The key is used only to sign; it is never printed.
 */
export function makeWatcherWallet(privateKey: string): {
  walletClient: WatcherWalletClient;
  address: `0x${string}`;
} {
  if (!isValidPrivateKey(privateKey)) {
    throw new Error(
      "WATCHER_PRIVATE_KEY is not a 0x-prefixed 32-byte hex key " +
        "(expected 0x + 64 hex chars). Check watcher/.env."
    );
  }
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account,
    chain: base,
    transport: http(BASE_RPC_URL),
  });
  return { walletClient, address: account.address };
}

/**
 * Validate + order the createMoment arguments for the contract call.
 * Pure (no I/O) — unit-tested. Mirrors the contract's require() checks so
 * a bad moment is rejected before any transaction is built.
 */
export function buildCreateMomentArgs(input: CreateMomentInput): [
  string,
  string,
  bigint,
  number,
  bigint,
  bigint,
  bigint,
  bigint,
  boolean,
  bigint,
] {
  if (input.symbol.length < 1 || input.symbol.length > 10) {
    throw new Error("createMoment: symbol must be 1-10 chars");
  }
  if (input.dateLabel.length !== 10) {
    throw new Error("createMoment: dateLabel must be YYYY-MM-DD (10 chars)");
  }
  if (input.cap <= 0n) {
    throw new Error("createMoment: cap must be > 0");
  }
  if (input.chainlinkRoundId < 0n || input.chainlinkRoundId > UINT80_MAX) {
    throw new Error("createMoment: chainlinkRoundId does not fit uint80");
  }
  if (input.closesAtSeconds * 1000 <= Date.now()) {
    throw new Error("createMoment: closesAt must be in the future");
  }
  if (input.premiumPriceUsdc < 0n) {
    throw new Error("createMoment: premiumPriceUsdc must be >= 0");
  }
  return [
    input.symbol,
    input.dateLabel,
    input.price,
    input.priceDecimals,
    input.pctMoveBps,
    input.chainlinkRoundId,
    BigInt(input.closesAtSeconds),
    input.cap,
    input.premium,
    input.premiumPriceUsdc,
  ];
}

/** Read-only: the id the next created moment will get. */
export async function getNextMomentId(client: WatcherClient): Promise<bigint> {
  return client.readContract({
    address: MOMENT_NFT_ADDRESS as `0x${string}`,
    abi: MOMENT_NFT_ABI,
    functionName: "nextMomentId",
  });
}

/** Read-only: the WATCHER_ROLE hash from the contract (no magic constant). */
export async function getWatcherRole(client: WatcherClient): Promise<`0x${string}`> {
  return client.readContract({
    address: MOMENT_NFT_ADDRESS as `0x${string}`,
    abi: MOMENT_NFT_ABI,
    functionName: "WATCHER_ROLE",
  });
}

/** Read-only: does `address` hold WATCHER_ROLE on MomentNFT? */
export async function hasWatcherRole(
  client: WatcherClient,
  address: `0x${string}`
): Promise<boolean> {
  const role = await getWatcherRole(client);
  return client.readContract({
    address: MOMENT_NFT_ADDRESS as `0x${string}`,
    abi: MOMENT_NFT_ABI,
    functionName: "hasRole",
    args: [role, address],
  });
}

/**
 * Send createMoment from the watcher wallet and wait for the receipt.
 * Throws when the tx reverts or the receipt status is not success.
 * Returns the new moment id (read from nextMomentId before the write —
 * the watcher is the only WATCHER_ROLE holder, so nothing can race it)
 * and the tx hash.
 *
 * Duplicate guard: before writing, the latest onchain moment's Chainlink
 * round id is read — if it already matches this round (e.g. a retry after
 * a receipt timeout, or a restart after the tx landed but state was not
 * saved), the open is refused instead of creating a second moment for the
 * same round.
 */
export async function openMoment(args: {
  publicClient: WatcherClient;
  walletClient: WatcherWalletClient;
  input: CreateMomentInput;
}): Promise<{ momentId: bigint; txHash: `0x${string}` }> {
  const callArgs = buildCreateMomentArgs(args.input);
  const momentId = await getNextMomentId(args.publicClient);
  if (momentId > 0n) {
    const latest = await args.publicClient.readContract({
      address: MOMENT_NFT_ADDRESS as `0x${string}`,
      abi: MOMENT_NFT_ABI,
      functionName: "moments",
      args: [momentId - 1n],
    });
    if (latest[5] === args.input.chainlinkRoundId) {
      throw new Error(
        `a moment for Chainlink round ${args.input.chainlinkRoundId} already exists ` +
          `(latest moment id ${momentId - 1n}) — refusing to open a duplicate`
      );
    }
  }
  const txHash = await args.walletClient.writeContract({
    address: MOMENT_NFT_ADDRESS as `0x${string}`,
    abi: MOMENT_NFT_ABI,
    functionName: "createMoment",
    args: callArgs,
    chain: base,
  });
  const receipt = await args.publicClient.waitForTransactionReceipt({
    hash: txHash,
  });
  if (receipt.status !== "success") {
    throw new Error(
      `createMoment tx ${txHash} reverted (status ${receipt.status})`
    );
  }
  return { momentId, txHash };
}

/**
 * Send closeMoment (early close) from the watcher wallet and wait for the
 * receipt. Throws when the tx reverts. Used by the `close` CLI command.
 */
export async function closeMomentTx(args: {
  publicClient: WatcherClient;
  walletClient: WatcherWalletClient;
  momentId: bigint;
}): Promise<{ txHash: `0x${string}` }> {
  const txHash = await args.walletClient.writeContract({
    address: MOMENT_NFT_ADDRESS as `0x${string}`,
    abi: MOMENT_NFT_ABI,
    functionName: "closeMoment",
    args: [args.momentId],
    chain: base,
  });
  const receipt = await args.publicClient.waitForTransactionReceipt({
    hash: txHash,
  });
  if (receipt.status !== "success") {
    throw new Error(
      `closeMoment tx ${txHash} reverted (status ${receipt.status})`
    );
  }
  return { txHash };
}
