import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMove, formatPrice } from "./detect.js";

test("no trigger below the ±2% threshold", () => {
  // $147.39 -> $149.00 = +1.09% (109 bps)
  const ev = evaluateMove(14_739_000_000n, 14_900_000_000n, 200, 500);
  assert.equal(ev.moveBps, 109n);
  assert.equal(ev.triggered, false);
  assert.equal(ev.rare, false);
  assert.equal(ev.direction, "up");
});

test("triggers at exactly +2%", () => {
  // $100.00 -> $102.00 = +2.00% (200 bps)
  const ev = evaluateMove(10_000_000_000n, 10_200_000_000n, 200, 500);
  assert.equal(ev.moveBps, 200n);
  assert.equal(ev.triggered, true);
  assert.equal(ev.rare, false);
});

test("down move triggers and is rare at -5%", () => {
  // $200.00 -> $190.00 = -5.00% (-500 bps)
  const ev = evaluateMove(20_000_000_000n, 19_000_000_000n, 200, 500);
  assert.equal(ev.moveBps, -500n);
  assert.equal(ev.absMoveBps, 500n);
  assert.equal(ev.triggered, true);
  assert.equal(ev.rare, true);
  assert.equal(ev.direction, "down");
});

test("flat price does not trigger", () => {
  const ev = evaluateMove(14_739_000_000n, 14_739_000_000n, 200, 500);
  assert.equal(ev.moveBps, 0n);
  assert.equal(ev.triggered, false);
  assert.equal(ev.direction, "flat");
});

test("formatPrice renders 8-decimal answers", () => {
  assert.equal(formatPrice(14_739_000_000n, 8), "147.39000000");
});

test("rejects non-positive prices", () => {
  assert.throws(() => evaluateMove(0n, 100n, 200, 500));
  assert.throws(() => evaluateMove(100n, 0n, 200, 500));
});
