// prepare-metadata.mjs — upload the approved coin art + metadata to IPFS via
// the Zora SDK uploader and save the metadata URI for the launch.
//
// Usage:
//   ZORA_API_KEY=<key> npm run upload-metadata
//
// - Needs a Zora API key (FREE). Brown creates one in his Zora account:
//   log in to https://zora.co -> Settings -> Developer -> create an API key.
//   The SDK's Zora uploader hard-requires it (throws "API key is required
//   for metadata interactions" without one) — this is a Zora-side rule, not
//   something Muse can bypass or work around.
// - No private key is needed. No transaction is sent. The upload is
//   content-addressed (IPFS) and the resulting URI is reusable for the launch.
// - Writes the URI to metadata.json (git-ignored) and prints it.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  setApiKey,
  createMetadataBuilder,
  createZoraUploaderForCreator,
  validateMetadataJSON,
} from "@zoralabs/coins-sdk";

const HERE = dirname(fileURLToPath(import.meta.url));
const CREATOR = "0x91b3869f46278e4710d41AfD811c093ae76D7Ac9";
export const COIN = {
  name: "NVDA Moments",
  symbol: "NVM",
  description:
    "Community coin for Stock Moments — collectible moments from big NVDA moves on Base. NOT NVDA stock. No shareholder rights. Not affiliated with, endorsed by, or connected to NVIDIA Corporation. Entertainment / community only.",
};
// Art lookup: first next to this script (bundled in the zip since 27/11 —
// the earlier zip did NOT include the art, so Brown hit ENOENT), then in
// the ../zora/ folder next to zora-launch/ (original layout).
const ART_CANDIDATES = [
  join(HERE, "coin-art-draft.png"),
  join(HERE, "..", "zora", "coin-art-draft.png"),
];
const ART_PATH = ART_CANDIDATES.find((p) => existsSync(p));
if (!ART_PATH) {
  console.error(
    "ERROR: coin art file (coin-art-draft.png) not found.\n" +
      "Looked in:\n" +
      ART_CANDIDATES.map((p) => "  - " + p).join("\n") +
      "\nPut coin-art-draft.png in one of those places and run again."
  );
  process.exit(1);
}

const apiKey = process.env.ZORA_API_KEY;
if (!apiKey) {
  console.error(
    "ERROR: ZORA_API_KEY is not set.\n" +
      "The Zora SDK's metadata uploader requires a Zora API key (free).\n" +
      "Brown: log in to https://zora.co, go to Settings -> Developer\n" +
      "https://zora.co/settings/developer, create an API key, then run:\n" +
      "  ZORA_API_KEY=<key> npm run upload-metadata\n" +
      "No transaction is sent by this script and no private key is needed."
  );
  process.exit(1);
}
setApiKey(apiKey);

const art = readFileSync(ART_PATH);
console.log(`Art: ${ART_PATH} (${art.length} bytes)`);
const imageFile = new File([art], "coin-art-draft.png", { type: "image/png" });

const builder = createMetadataBuilder()
  .withName(COIN.name)
  .withSymbol(COIN.symbol)
  .withDescription(COIN.description)
  .withImage(imageFile);

// NOTE (27/11 fix): do NOT call builder.generateMetadata() before upload —
// the SDK's generateMetadata reads this.imageURL, which is only set BY the
// upload, so previewing first crashes with "Cannot read properties of
// undefined". The upload itself returns the finished metadata, which is
// printed + validated below.
const { url, metadata } = await builder.upload(
  createZoraUploaderForCreator(CREATOR)
);
// SDK quirk (27/11): the builder always includes an `animation_url` key in
// the returned metadata object (value undefined when no animation was set),
// and the SDK's own validateMetadataJSON rejects a present-but-undefined
// animation_url ("if provided, must be a string"). The stored JSON never
// contains it (JSON.stringify drops undefined), so drop the key when it
// isn't a string before validating.
if (typeof metadata.animation_url !== "string") {
  delete metadata.animation_url;
}
console.log("Metadata JSON valid:", validateMetadataJSON(metadata));
console.log("Metadata URI:", url);
writeFileSync(
  join(HERE, "metadata.json"),
  JSON.stringify(
    { uri: url, name: COIN.name, symbol: COIN.symbol, description: COIN.description, metadata },
    null,
    2
  ) + "\n"
);
console.log("Saved to metadata.json — reuse this URI for the launch.");
