# Zora coin launch — NVDA Moments (NVM)

Launch prep for Stock Moments (Base Stocks Maxxing, Meme track).
SDK: `@zoralabs/coins-sdk` 0.8.0, `viem` 2.53.1 (exact peer), Node 20+.

Coin: **NVDA Moments / NVM**, Base mainnet (8453), currency ETH.
Creator: `0x91b3869f46278e4710d41AfD811c093ae76D7Ac9` (payout = creator).
Art: `../zora/coin-art-draft.png` (approved as-is).

## Commands (run in this folder)

```sh
npm install
```

Step 1 — upload art + metadata (needs a FREE Zora API key; no private key):
```sh
ZORA_API_KEY=<key> npm run upload-metadata
```
Get the key at https://zora.co/settings/developer (log in to Zora →
Settings → Developer → create an API key). Prints the metadata URI and
saves it to `metadata.json`.

Step 2 — launch the coin (key stays in your shell only, never committed):
```sh
CREATOR_PRIVATE_KEY=0x... npm run create-coin
```
Prints the tx hash + coin address, saves them to `launch-result.json`.
Without the key it prints the prepared call and exits with an error —
nothing is sent.

Dry-run (no key, no tx) — verifies the call against the Zora factory:
```sh
node create-coin.mjs --dry-run
```

## After launch

Record the coin address in `build/frontend/.env.local`:
```
NEXT_PUBLIC_ZORA_COIN_ADDRESS=<coin address>
```

## Warnings

- Sniper tax 99% → 1% over the first 10 seconds: NEVER buy in the launch
  second.
- The coin is permanent once created; name/symbol/metadata URI cannot be
  changed afterwards.
- Full details: `LAUNCH-PREP-LOG.md`.
