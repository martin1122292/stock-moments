// create-coin.mjs — build (and, with a key, execute) the Zora coin creation.
//
// Modes:
//   node create-coin.mjs --dry-run
//     Builds the createCoin call with a PLACEHOLDER metadata URI (the real
//     URI does not exist yet — the metadata upload needs a Zora API key),
//     validates it against the Zora factory, estimates gas, decodes the
//     calldata and prints everything. Sends NO transaction, needs NO key.
//     The predicted coin address in dry-run mode is NOT the real one — it
//     changes with the real metadata URI.
//   node create-coin.mjs            (launch — Brown runs this on his laptop)
//     Requires metadata.json (from `npm run upload-metadata`) or METADATA_URI,
//     and CREATOR_PRIVATE_KEY in the environment. Prints the metadata URI +
//     the prepared call first; if the key is missing it exits with a clear
//     error and sends nothing. With the key it sends the createCoin tx from
//     Brown's wallet (gas only) and prints the tx hash + coin address.
//
// NOTE on SDK 0.8.0: createCoinCall does NOT forward `startingMarketCap` —
// the Zora API applies its own default. The arg is kept below for
// forward-compatibility, but do not assume LOW is applied; verify the
// starting price on the created coin after launch.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createCoin,
  createCoinCall,
  validateCreateCoinCalls,
} from "@zoralabs/coins-sdk";
import { coinFactoryABI } from "@zoralabs/protocol-deployments";
import {
  createPublicClient,
  createWalletClient,
  http,
  decodeFunctionData,
} from "viem";
import { base } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

const HERE = dirname(fileURLToPath(import.meta.url));
const CREATOR = "0x91b3869f46278e4710d41AfD811c093ae76D7Ac9";
const FACTORY_BASE = "0x777777751622c0d3258f214F9DF38E35BF45baF3";
const RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";
// Well-known public IPFS example CID — placeholder ONLY for the dry-run.
// The real launch must use the URI from metadata.json.
const DRY_RUN_URI = "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

const dryRun = process.argv.includes("--dry-run");

let metadataUri;
if (dryRun) {
  metadataUri = DRY_RUN_URI;
  console.log("DRY-RUN MODE: placeholder metadata URI (NOT the real coin metadata).");
} else {
  metadataUri =
    process.env.METADATA_URI ||
    (existsSync(join(HERE, "metadata.json"))
      ? JSON.parse(readFileSync(join(HERE, "metadata.json"), "utf8")).uri
      : null);
  if (!metadataUri) {
    console.error(
      "ERROR: no metadata URI. Run `ZORA_API_KEY=<key> npm run upload-metadata` first\n" +
        "to create metadata.json, or set METADATA_URI."
    );
    process.exit(1);
  }
}

const callArgs = {
  creator: CREATOR,
  name: "NVDA Moments",
  symbol: "NVM",
  metadata: { type: "RAW_URI", uri: metadataUri },
  currency: "ETH",
  chainId: 8453,
  startingMarketCap: "LOW", // NOTE: ignored by SDK 0.8.0's createCoinCall (see header).
  ...(dryRun ? { skipMetadataValidation: true } : {}),
};

console.log("Creator:", CREATOR);
console.log("Name:", callArgs.name, "| Symbol:", callArgs.symbol, "| Currency:", callArgs.currency, "| Chain:", callArgs.chainId);
console.log("Metadata URI:", metadataUri);

const { calls, predictedCoinAddress } = await createCoinCall(callArgs);
console.log("Calls returned:", calls.length);
const call = calls[0];
console.log("Call target:", call.to);
console.log("Call value:", call.value.toString(), "(must be 0 — no buy-on-create)");
console.log("Calldata bytes:", (call.data.length - 2) / 2);
console.log("Predicted coin address:", predictedCoinAddress);

// SDK-side validation: exactly one call, targeting the Base coin factory, value 0.
validateCreateCoinCalls(calls, 8453);
console.log("validateCreateCoinCalls: PASS (1 call, target is the Base coin factory, value 0)");
if (call.to.toLowerCase() !== FACTORY_BASE.toLowerCase()) {
  throw new Error(`Call target ${call.to} is not the expected Base factory ${FACTORY_BASE}`);
}

// Decode the factory deploy calldata and check the encoded args.
const decoded = decodeFunctionData({ abi: coinFactoryABI, data: call.data });
console.log("Decoded function:", decoded.functionName);
console.log("Decoded args:", JSON.stringify(decoded.args, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
const [payoutRecipient, owners, uri, name, symbol] = decoded.args;
if (uri !== metadataUri) throw new Error("Decoded URI does not match the metadata URI");
if (name !== "NVDA Moments") throw new Error("Decoded name mismatch");
if (symbol !== "NVM") throw new Error("Decoded symbol mismatch");
if (payoutRecipient.toLowerCase() !== CREATOR.toLowerCase()) throw new Error("Decoded payoutRecipient is not the creator");
console.log("Calldata check: PASS (uri, name, symbol, payoutRecipient all encode correctly)");

// Gas estimate for the deploy tx (read-only, no key needed, no tx sent).
const publicClient = createPublicClient({ chain: base, transport: http(RPC_URL) });
const gas = await publicClient.estimateGas({
  account: CREATOR,
  to: call.to,
  data: call.data,
  value: 0n,
});
const gasPrice = await publicClient.getGasPrice();
const costWei = gas * gasPrice;
console.log(`Estimated gas: ${gas} @ ${gasPrice} wei -> ~${(Number(costWei) / 1e18).toFixed(6)} ETH`);

if (dryRun) {
  console.log("DRY-RUN DONE. No transaction sent. Re-run without --dry-run (with a real metadata URI + key) to launch.");
  process.exit(0);
}

// --- Launch mode: the key is required from here on. ---
const key = process.env.CREATOR_PRIVATE_KEY;
if (!key || !key.startsWith("0x") || key.length !== 66) {
  console.error(
    "ERROR: CREATOR_PRIVATE_KEY is not set (or not a 0x-prefixed 32-byte hex key).\n" +
      "The call above is fully prepared and validated — nothing was sent.\n" +
      "To launch, run (key stays in Brown's shell only, never committed):\n" +
      "  CREATOR_PRIVATE_KEY=0x... npm run create-coin"
  );
  process.exit(1);
}
const account = privateKeyToAccount(key);
if (account.address.toLowerCase() !== CREATOR.toLowerCase()) {
  throw new Error(`Key belongs to ${account.address}, not the creator ${CREATOR}. Aborting.`);
}
const walletClient = createWalletClient({ account, chain: base, transport: http(RPC_URL) });
const result = await createCoin({ call: callArgs, walletClient, publicClient });
console.log("Coin created!");
console.log("Tx hash:", result.hash);
console.log("Coin address:", result.address);
console.log("Deployment:", JSON.stringify(result.deployment, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
writeFileSync(
  join(HERE, "launch-result.json"),
  JSON.stringify({ hash: result.hash, address: result.address, metadataUri, deployment: result.deployment }, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n"
);
console.log("Saved to launch-result.json — record the coin address in frontend/.env.local (NEXT_PUBLIC_ZORA_COIN_ADDRESS).");
