import test from "node:test";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  buildCreateMomentArgs,
  isValidPrivateKey,
  makeWatcherWallet,
  type CreateMomentInput,
} from "./contract.js";

function validInput(overrides: Partial<CreateMomentInput> = {}): CreateMomentInput {
  return {
    symbol: "NVDA",
    dateLabel: "2026-11-27",
    price: 15_500_000_000n,
    priceDecimals: 8,
    pctMoveBps: 250n,
    chainlinkRoundId: 36893488147419105151n,
    closesAtSeconds: Math.floor(Date.now() / 1000) + 4 * 3600,
    cap: 1000n,
    premium: false,
    premiumPriceUsdc: 0n,
    ...overrides,
  };
}

test("buildCreateMomentArgs orders args for the contract call", () => {
  const input = validInput();
  const args = buildCreateMomentArgs(input);
  assert.equal(args[0], "NVDA");
  assert.equal(args[1], "2026-11-27");
  assert.equal(args[2], 15_500_000_000n);
  assert.equal(args[3], 8);
  assert.equal(args[4], 250n);
  assert.equal(args[5], 36893488147419105151n);
  assert.equal(args[6], BigInt(input.closesAtSeconds));
  assert.equal(args[7], 1000n);
  assert.equal(args[8], false);
  assert.equal(args[9], 0n);
});

test("buildCreateMomentArgs accepts a rare (premium) moment", () => {
  const args = buildCreateMomentArgs(
    validInput({ premium: true, premiumPriceUsdc: 500_000n, pctMoveBps: 520n })
  );
  assert.equal(args[8], true);
  assert.equal(args[9], 500_000n);
});

test("buildCreateMomentArgs rejects a bad dateLabel", () => {
  assert.throws(() => buildCreateMomentArgs(validInput({ dateLabel: "20261127" })), /dateLabel/);
  assert.throws(
    () => buildCreateMomentArgs(validInput({ dateLabel: "2026-11-27T00:00" })),
    /dateLabel/
  );
});

test("buildCreateMomentArgs rejects a bad symbol", () => {
  assert.throws(() => buildCreateMomentArgs(validInput({ symbol: "" })), /symbol/);
  assert.throws(
    () => buildCreateMomentArgs(validInput({ symbol: "NVDA-STOCK-X" })),
    /symbol/
  );
});

test("buildCreateMomentArgs rejects cap 0 and a past closesAt", () => {
  assert.throws(() => buildCreateMomentArgs(validInput({ cap: 0n })), /cap/);
  assert.throws(
    () =>
      buildCreateMomentArgs(
        validInput({ closesAtSeconds: Math.floor(Date.now() / 1000) - 60 })
      ),
    /closesAt/
  );
});

test("buildCreateMomentArgs rejects a round id that does not fit uint80", () => {
  assert.throws(
    () => buildCreateMomentArgs(validInput({ chainlinkRoundId: 2n ** 80n })),
    /uint80/
  );
});

test("isValidPrivateKey accepts only 0x + 64 hex chars", () => {
  assert.equal(isValidPrivateKey(`0x${"a".repeat(64)}`), true);
  assert.equal(isValidPrivateKey("a".repeat(64)), false); // missing 0x
  assert.equal(isValidPrivateKey(`0x${"a".repeat(63)}`), false); // too short
  assert.equal(isValidPrivateKey(`0x${"g".repeat(64)}`), false); // not hex
  assert.equal(isValidPrivateKey(""), false);
});

test("makeWatcherWallet derives the address from the key (no key printed)", () => {
  // Freshly generated throwaway key — never a real key, never stored.
  const key = generatePrivateKey();
  const { address } = makeWatcherWallet(key);
  assert.equal(address, privateKeyToAccount(key).address);
  assert.match(address, /^0x[0-9a-fA-F]{40}$/);
});

test("makeWatcherWallet rejects a malformed key", () => {
  assert.throws(() => makeWatcherWallet("not-a-key"), /WATCHER_PRIVATE_KEY/);
  assert.throws(() => makeWatcherWallet("0x1234"), /WATCHER_PRIVATE_KEY/);
});
