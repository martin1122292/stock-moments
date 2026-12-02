// Watcher persistent state — file-based JSON (watcher/state/state.json).
//
// Purpose: a restart must NOT re-trigger old moments. The state records the
// day-open reference price, the last processed Chainlink round id, and when
// the last moment opened (cooldown). All bigint values are stored as strings
// (bigints do not survive JSON). This file is git-ignored (runtime state,
// not code).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const WATCHER_TIMEZONE = "Asia/Ho_Chi_Minh";

export interface WatcherState {
  version: 1;
  symbol: string;
  /** Local day (YYYY-MM-DD, Asia/Ho_Chi_Minh) this state belongs to. */
  dayLabel: string;
  /** Day-open reference price (raw feed answer, bigint as string). */
  referencePrice: string | null;
  referenceRoundId: string | null;
  referenceUpdatedAt: string | null; // ISO timestamp of the reference reading
  /** Last Chainlink round id processed (bigint as string). */
  lastProcessedRoundId: string | null;
  /** ISO timestamp when the last moment was opened (null = none yet). */
  lastMomentOpenedAt: string | null;
  momentsOpenedToday: number;
}

/** Local day label (YYYY-MM-DD) for a date in the watcher timezone. */
export function dayLabelFor(date: Date, timeZone = WATCHER_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function freshState(dayLabel: string): WatcherState {
  return {
    version: 1,
    symbol: "NVDA",
    dayLabel,
    referencePrice: null,
    referenceRoundId: null,
    referenceUpdatedAt: null,
    lastProcessedRoundId: null,
    lastMomentOpenedAt: null,
    momentsOpenedToday: 0,
  };
}

/** Load state from disk; returns null when no state file exists yet. */
export function loadState(path: string): WatcherState | null {
  if (!existsSync(path)) return null;
  const raw = JSON.parse(readFileSync(path, "utf8")) as WatcherState;
  if (raw.version !== 1 || typeof raw.dayLabel !== "string") {
    throw new Error(
      `Watcher state at ${path} is not version 1 — delete it to reset.`
    );
  }
  return raw;
}

export function saveState(path: string, state: WatcherState): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(state, null, 2) + "\n", "utf8");
}

/** True when a moment opened less than `cooldownMs` ago (no new moment yet). */
export function isCooldownActive(
  state: WatcherState,
  nowMs: number,
  cooldownMs: number
): boolean {
  if (!state.lastMomentOpenedAt) return false;
  return nowMs - Date.parse(state.lastMomentOpenedAt) < cooldownMs;
}
