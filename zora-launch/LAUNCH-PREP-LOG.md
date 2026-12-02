# Zora Coin Launch — Prep Log (NVDA Moments / NVM)

Prepared 26/11/2026 ~23:10. Folder: `build/zora-launch/`.
Contract #2 (MomentNFT) is already live on Base; this log covers ONLY the
community coin launch.

## Coin (final, approved by Brown 26/11)

- Name: **NVDA Moments** — Symbol: **NVM** — Chain: **Base mainnet (8453)**
- Creator (Brown's deployer wallet): `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9`
  (payout recipient defaults to the creator — Brown receives creator rewards)
- Description: "Community coin for Stock Moments — collectible moments from
  big NVDA moves on Base. NOT NVDA stock. No shareholder rights. Not
  affiliated with, endorsed by, or connected to NVIDIA Corporation.
  Entertainment / community only."
- Art: `build/zora/coin-art-draft.png` (2,6 MB PNG, approved as-is)
- Currency: **ETH** (pool trades in ETH) — Supply: fixed 1 billion —
  Uniswap V4 pool from launch — Trading fee 1% (creator gets 0.5% of volume)

## SDK — verified from the INSTALLED package (not the old skill doc)

- `@zoralabs/coins-sdk` **0.8.0** (installed, version confirmed on disk)
- `viem` **2.53.1** — exact version, required by the SDK's peer dep
  (`viem@"2.53.1"`; the first install failed on `viem@2.58.7` with an
  ERESOLVE conflict, fixed by pinning 2.53.1)
- `@zoralabs/protocol-deployments` **0.7.6** (for the factory ABI decode)
- Real 0.8.0 API (read from the installed `.d.ts` + bundle, confirmed
  against docs.zora.co/coins/sdk/create-coin):
  - `createCoin({ call, walletClient, publicClient })` — high-level, sends
    the tx and waits for the receipt (the old `(args, walletClient,
    publicClient)` positional shape is stale)
  - `createCoinCall(args)` → `{ calls: [{ to, data, value }], predictedCoinAddress }`
  - `createMetadataBuilder().withName().withSymbol().withDescription()
    .withImage(File).upload(uploader)` — `uploader` =
    `createZoraUploaderForCreator(creatorAddress)`
  - `validateCreateCoinCalls(calls, chainId)` — asserts 1 call, target is
    the chain's coin factory, value 0
  - Factory on Base (8453): `0x777777751622c0d3258f214F9DF38E35BF45baF3`
- **Starting market cap:** SDK 0.8.0's `createCoinCall` does NOT forward
  `startingMarketCap` (it is absent from the call it builds). The Zora API
  applies its default — per docs.zora.co, the default is **LOW** ("By
  default and for most coins on Zora, the starting market cap is LOW").
  Verify the starting price on the created coin after launch
  (zora.co/coin/base:<address>).

## Metadata URI — NOT YET OBTAINED (blocked on a Zora API key)

- The metadata upload was TESTED and failed cleanly, exactly as the SDK
  requires. `prepare-metadata.mjs` without a key exits 1 with:
  `ERROR: ZORA_API_KEY is not set. The Zora SDK's metadata uploader
  requires a Zora API key (free). ... https://zora.co/settings/developer`
- Root cause (verified in the installed SDK bundle): `ZoraUploader`'s
  constructor throws "API key is required for metadata interactions" when
  no key is set via `setApiKey()`. The uploader needs the key to mint a
  short-lived upload JWT from Zora's API.
- **What is needed (Brown only):** a free Zora API key — log in to
  https://zora.co → Settings → Developer → create an API key
  (https://zora.co/settings/developer). No wallet signing, no payment.
  Muse cannot create it: it requires Brown's Zora account session.
- No workaround was used. Do NOT substitute another uploader/IPFS pinning
  service without verifying it produces a metadata URI the Zora factory
  accepts — the SDK validates the URI content before creating the coin.
- Alternative route (no API key): the **Zora Metadata Builder web app**
  (upload the art in the browser while logged into Zora). If Brown uses
  that, take the resulting URI and run the launch with
  `METADATA_URI=<uri>`.

## Dry-run — createCoinCall verified (no tx sent, no key needed)

Run: `node create-coin.mjs --dry-run` (placeholder IPFS URI, metadata
validation skipped for the dry-run only).

- Zora API reachable: `createCoinCall` returned 1 call.
- Call target: `0x777777751622c0d3258f214F9DF38E35BF45baF3` — the Base coin
  factory. `validateCreateCoinCalls`: **PASS** (1 call, factory target,
  value 0 — no buy-on-create).
- Calldata: 1.416 bytes, decoded function `deploy` on the factory ABI.
  Decoded args verified: payoutRecipient = creator, owners = [creator],
  uri = placeholder URI, name = "NVDA Moments", symbol = "NVM",
  platformReferrer = 0x0, postDeployHook = 0x0.
- Predicted coin address for the PLACEHOLDER URI:
  `0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd` — **NOT the real coin
  address.** The predicted address changes with the real metadata URI;
  the real one is only known after the upload.
- Gas estimate (public Base RPC, from the creator address, no tx sent):
  **4.894.811 gas @ 6.000.739 wei ≈ 0,000029 ETH (~$0,10)** — matches the
  planned "~$0,02–0,10" creation cost. Real launch gas will be nearly
  identical (same function, similar arg sizes).

## Exact launch commands (Brown runs these on his laptop, in `zora-launch/`)

Prerequisite: `npm install` once in the folder (uses the pinned
package-lock.json). The folder is shipped as `zora-launch.zip` (no
node_modules inside).

Step 1 — upload art + metadata (needs the Zora API key, no private key):
```
ZORA_API_KEY=<key> npm run upload-metadata
```
Prints the metadata URI and saves it to `metadata.json`.

Step 2 — launch the coin (needs the creator private key in the shell only):
```
CREATOR_PRIVATE_KEY=0x... npm run create-coin
```
Prints the tx hash + coin address and saves them to `launch-result.json`.
If the key is missing, the script prints the fully prepared + validated
call first, then exits with a clear error and sends nothing. It also
aborts if the key belongs to a different address than the creator.

Step 3 — record the coin address:
```
NEXT_PUBLIC_ZORA_COIN_ADDRESS=<coin address>
```
in `build/frontend/.env.local` (do NOT write it anywhere before the real
launch — there is no coin address yet).

## Caveats

- **Sniper tax: 99% decaying to 1% over the first 10 seconds after
  launch — NEVER buy in the launch second.** Wait out the first seconds
  before any buy; the coin itself is created with value 0 (no buy on
  create).
- The launch is a real onchain transaction from Brown's wallet (gas only,
  ~$0,10). The coin is permanent once created: name, symbol, metadata
  URI and starting pool cannot be changed afterwards (the URI can be
  updated later via `updateCoinURI`, but the launch parameters cannot).
- The predicted coin address is deterministic for a given (creator, name,
  symbol, metadata URI) — after the metadata upload, re-run the dry-run
  to confirm the real predicted address before launching.
- Do not buy or trade the coin at launch to "test" it — the sniper tax
  applies to everyone, including the creator.

## UPDATE 26/11/2026 23:36 — verified: the Developer page needs login first

- Checked https://zora.co/settings/developer in a test browser (signed out):
  the page loads, heading "Developer API Key Configuration" exists — but with
  NO key list, form, or create button. Instead a login wall: "It's time to
  log into Zora" + a Login button. No Settings/Developer link in the sidebar
  while signed out.
- Conclusion: Brown must LOG IN to Zora first (connect wallet + sign in, or
  Sign up if no account yet); after login the same URL shows the key
  configuration. That is why he found nowhere to get a key.

## UPDATE 26/11/2026 23:53 — upload-metadata failed: art file missing on Brown's laptop

- Error: ENOENT, open '/home/khoadang86/zora/coin-art-draft.png'.
- Cause: prepare-metadata.mjs reads the art from ../zora/coin-art-draft.png
  (a `zora/` folder next to `zora-launch/`), but the zora-launch.zip did NOT
  include the art file — Brown only had the script, not the image.
- The API key itself worked: the script got past the key check and failed
  only on the missing file.
- Fix: sent the art file separately:
  https://muse.ai/files/1273414989197792/1483712710368030/utcab04e4x53sie7hdnygfxk/coin-art-draft.png
  (expires 28/11 ~23:53 +07). Brown downloads it to ~/zora/coin-art-draft.png
  (mkdir -p ~/zora first), then re-runs the same upload command.
- NOTE: Brown's API key is visible in the terminal screenshot he sent — do
  NOT repeat or record the key value anywhere (not quoted here by design).

## UPDATE 27/11/2026 00:03 — two fixes in prepare-metadata.mjs + art bundled

- Fix 1 (art): the script now looks for coin-art-draft.png FIRST next to
  itself (bundled in the zip), then in ../zora/. The art file (2.668.452
  bytes) is now inside zora-launch.zip — no separate download/placement.
- Fix 2 (crash found while testing fix 1): the script called
  builder.generateMetadata() BEFORE upload, which crashes — the SDK reads
  this.imageURL, set only BY the upload ("Cannot read properties of
  undefined"). The subagent never caught this: it only tested the no-key
  path (exits before that line). Removed the preview call; the upload
  returns the finished metadata, printed + validated after.
- Verified with a dummy key: script now reads the art, reaches the Zora API
  upload call, and fails only with "Failed to create upload JWT" (dummy key
  rejected — expected). With Brown's REAL key it should proceed to upload.
- New zip (v3, includes art + fixed script):
  https://muse.ai/files/1273414989197792/4202663973367746/cf605x5lj62qa8ykh259yzln/zora-launch.zip
  (expires 28/11 ~00:04 +07).

## UPDATE 27/11/2026 00:09 — upload actually SUCCEEDED; crash was in validation after it

- Brown's run: art found (2.668.452 bytes), upload completed, then crash:
  "Metadata animation_url, if provided, must be a string" at
  validateMetadataJSON (prepare-metadata.mjs:83).
- Root cause (read in the installed SDK bundle): the builder ALWAYS includes
  an `animation_url` key in the returned metadata object (value undefined —
  we set no animation), and the SDK's own validator uses an `in` presence
  check, so it rejects its own builder's output. The stored JSON never
  contains the key (JSON.stringify drops undefined) — the metadata on IPFS
  is fine; only the post-upload validation crashed, before the URI was
  printed/saved.
- Fix: strip `animation_url` when it isn't a string, before validating.
  Tested against the installed SDK: same metadata object throws without
  the strip, validates `true` with it.
- New zip (v4, fixed script + art):
  https://muse.ai/files/1273414989197792/1169720465596737/ovrbbzn6rl5g4u30t5ofcuin/zora-launch.zip
  (expires 28/11 ~00:09 +07). Re-running re-uploads identical content, so
  it produces the same metadata URI — nothing is lost.

## Metadata uploaded 27/11/2026 00:13 — VERIFIED

- Metadata URI (from Brown's run): **ipfs://bafybeiem5hy3xs2khnvn4gvvemusxsbhxjdmpb7wzjhitfq7j4pi66x73e**
  Saved to metadata.json on his laptop. "Metadata JSON valid: true".
- Verified with the SDK (launch-mode call build, no key, no tx): the SDK
  fetched + validated the real metadata URI successfully; call targets the
  Base factory, value 0; decoded args show the real URI, name "NVDA
  Moments", symbol "NVM", payoutRecipient = creator. validateCreateCoinCalls: PASS.
- **Predicted coin address: 0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd**
  CORRECTION to the earlier claim in this log: the predicted address does
  NOT change with the metadata URI — tested 3 different URIs, all give the
  same address (it is derived from creator/name/symbol/currency/chain).
  This is the address the coin WILL have when Brown launches with these args.
- Next: Brown runs `CREATOR_PRIVATE_KEY=0x... npm run create-coin` on his
  laptop (metadata.json already there). Then record the coin address in
  frontend/.env.local (NEXT_PUBLIC_ZORA_COIN_ADDRESS).

## UPDATE 27/11/2026 00:16 — metadata JSON read back from IPFS, fully verified

- Metadata read via Pinata gateway (ipfs.io/dweb.link blocked the cloud
  browser with Cloudflare "Your request was blocked"):
  {"name":"NVDA Moments","symbol":"NVM","description":"Community coin for
  Stock Moments — collectible moments from big NVDA moves on Base. NOT NVDA
  stock. No shareholder rights. Not affiliated with, endorsed by, or
  connected to NVIDIA Corporation. Entertainment / community only.",
  "image":"ipfs://bafybeigidcg4jxja7d2lkpwbvmy3eyr2axjqx24cwioz2z6tq36jajgwsa"}
- All fields correct: name, symbol, strengthened disclaimer, image CID
  present. No animation_url in the stored JSON (as expected — JSON drops
  undefined), no other fields.
- Predicted coin address re-confirmed: 0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd.
- Next: Brown runs `CREATOR_PRIVATE_KEY=0x... npm run create-coin`.

## COIN LAUNCHED 27/11/2026 00:32 — VERIFIED ONCHAIN

- Tx: 0x879cbb22a7e8592643ba200543c5525e3897f2f9a5533c30392a4a76dae03462
  status 1, block 62619589, gas used 4,467,306, from creator
  0x91b3...7Ac9, to Zora factory 0x7777...baF3.
- Coin: **0xD942eB31A18227D24c5eC99e4bAd8968EE930dFd** — EXACTLY the predicted
  address. Code present (45-byte proxy). name() "NVDA Moments",
  symbol() "NVM", decimals() 18. All verified via public Base RPC.
- frontend/.env.local updated: NEXT_PUBLIC_ZORA_COIN_ADDRESS set.
- Remaining Day-3 items: (1) watcher grant (Brown runs grant:watcher-role
  from zip v3, tx hash still awaited); (2) wiring watcher -> createMoment +
  frontend price card + mint button, then end-to-end check (no fake test
  moment on mainnet).

## WATCHER ROLE GRANTED 27/11/2026 00:51 — VERIFIED ONCHAIN

- Tx: 0x2463f57f8d197376a5d88afcc5ba74d8515355cec7ea3051e8ab216edf505d24
  status 1, block 62625241, gas used 51,303, from deployer 0x91b3...7Ac9,
  to MomentNFT #2 0x3D8D...4b54.
- hasRole(WATCHER_ROLE, 0x6D6c423Fce3E7B214626a17F66AF866bfd49D171) = true
  (role hash 0x2125d1e2...37c89). Watcher wallet is live on contract #2.
- Day-3 onchain steps ALL DONE: contract #2 deployed (both admins), Zora
  coin launched, watcher role granted.
- Remaining: wiring — watcher sends real createMoment txs (currently
  dry-run only) + frontend price card + mint button + end-to-end check
  (no fake test moment on mainnet). Watcher key goes into watcher/.env on
  Brown's laptop at wiring time; Muse never sees it.
