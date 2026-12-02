import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  dayLabelFor,
  freshState,
  isCooldownActive,
  loadState,
  saveState,
} from "./state.js";

test("dayLabelFor uses Asia/Ho_Chi_Minh", () => {
  // 2026-11-26T17:00:00Z = 2026-11-27 00:00 +07 — the local day is the 27th.
  assert.equal(dayLabelFor(new Date("2026-11-26T17:00:00Z")), "2026-11-27");
  assert.equal(dayLabelFor(new Date("2026-11-26T16:59:59Z")), "2026-11-26");
});

test("save/load roundtrips and missing file returns null", () => {
  const dir = mkdtempSync(join(tmpdir(), "watcher-state-"));
  try {
    const path = join(dir, "state.json");
    assert.equal(loadState(path), null);
    const s = freshState("2026-11-26");
    s.referencePrice = "15153047041";
    s.lastProcessedRoundId = "36893488147419105151";
    saveState(path, s);
    const loaded = loadState(path);
    assert.equal(loaded?.referencePrice, "15153047041");
    assert.equal(loaded?.lastProcessedRoundId, "36893488147419105151");
    assert.equal(loaded?.dayLabel, "2026-11-26");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cooldown blocks a second moment within the window", () => {
  const s = freshState("2026-11-26");
  assert.equal(isCooldownActive(s, Date.now(), 3_600_000), false);
  s.lastMomentOpenedAt = new Date(Date.now() - 10 * 60_000).toISOString();
  assert.equal(isCooldownActive(s, Date.now(), 3_600_000), true);
  s.lastMomentOpenedAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
  assert.equal(isCooldownActive(s, Date.now(), 3_600_000), false);
});
