// Pure move detection — no I/O, fully unit-tested (src/detect.test.ts).

export interface MoveEvaluation {
  /** Signed move vs the reference price, in basis points (1 bp = 0.01%). */
  moveBps: bigint;
  absMoveBps: bigint;
  /** True when the move opens a moment (abs move >= threshold). */
  triggered: boolean;
  /** True when the move is a rare moment (abs move >= rare threshold). */
  rare: boolean;
  direction: "up" | "down" | "flat";
}

export function evaluateMove(
  referencePrice: bigint,
  latestPrice: bigint,
  thresholdBps: number,
  rareThresholdBps: number
): MoveEvaluation {
  if (referencePrice <= 0n) throw new Error("referencePrice must be > 0");
  if (latestPrice <= 0n) throw new Error("latestPrice must be > 0");
  const diff = latestPrice - referencePrice;
  const moveBps = (diff * 10_000n) / referencePrice;
  const absMoveBps = moveBps < 0n ? -moveBps : moveBps;
  return {
    moveBps,
    absMoveBps,
    triggered: absMoveBps >= BigInt(thresholdBps),
    rare: absMoveBps >= BigInt(rareThresholdBps),
    direction: moveBps > 0n ? "up" : moveBps < 0n ? "down" : "flat",
  };
}

/** Format a raw feed answer (with `decimals`) as a human price string. */
export function formatPrice(answer: bigint, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const whole = answer / scale;
  const frac = answer % scale;
  return `${whole}.${frac.toString().padStart(decimals, "0")}`;
}
