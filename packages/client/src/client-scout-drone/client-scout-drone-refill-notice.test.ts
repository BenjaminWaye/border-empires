// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createInitialScoutDroneState, handleScoutDroneMessage } from "./client-scout-drone-state.js";
import { SCOUT_REFILL_NOTICE_MS, renderScoutRefillNotice, scoutRefillNoticeText } from "./client-scout-drone-refill-notice.js";
import { scoutChargeCount } from "./client-scout-drone-charge-status.js";
import type { FeedEntry } from "../client-types.js";

// Owner decision 2026-11-30: a newly seen town gives back a drone charge. The client shows the server's
// charges and a terse notice; it never decides the grant itself.
const stateWith = () => ({ ...createInitialScoutDroneState(), playerNames: new Map<string, string>() });
const granted = (usedAt: number[], x = 25, y = 20) => ({
  type: "SCOUT_CHARGE_GRANTED",
  reason: "TOWN_FOUND",
  x,
  y,
  charges: { max: 8, refillMs: 4 * 60 * 60_000, usedAt }
});
const identity = (t: number): number => t;

describe("SCOUT_CHARGE_GRANTED", () => {
  it("updates the drone's charges and raises the notice", () => {
    const state = stateWith();
    state.scoutDroneCharges = { max: 8, refillMs: 4 * 60 * 60_000, usedAt: [100, 200, 300] };
    const feed: FeedEntry[] = [];
    const renderHud = vi.fn();
    expect(handleScoutDroneMessage(granted([100, 200]), state, (entry) => feed.push(entry), renderHud, identity, 1_000)).toBe(true);
    expect(state.scoutDroneCharges?.usedAt).toEqual([100, 200]);
    expect(scoutChargeCount(state, 1_000)).toBe("6/8");
    expect(state.scoutRefillNotice).toEqual({ count: 1, at: 1_000 });
    expect(renderHud).toHaveBeenCalled();
    expect(feed[0]).toMatchObject({ title: "Town found", text: "+1 drone", feedOnly: true, focusX: 25, focusY: 20 });
  });

  it("adds towns found while the notice shows, and starts over once it has gone", () => {
    const state = stateWith();
    const push = () => undefined;
    handleScoutDroneMessage(granted([100, 200]), state, push, () => undefined, identity, 1_000);
    handleScoutDroneMessage(granted([100]), state, push, () => undefined, identity, 2_000);
    expect(state.scoutRefillNotice).toEqual({ count: 2, at: 2_000 });
    handleScoutDroneMessage(granted([]), state, push, () => undefined, identity, 2_000 + SCOUT_REFILL_NOTICE_MS);
    expect(state.scoutRefillNotice).toEqual({ count: 1, at: 2_000 + SCOUT_REFILL_NOTICE_MS });
  });

  it("ignores a grant with malformed charges", () => {
    const state = stateWith();
    expect(handleScoutDroneMessage({ type: "SCOUT_CHARGE_GRANTED", charges: "nope" }, state, () => undefined, () => undefined, identity, 1_000)).toBe(true);
    expect(state.scoutRefillNotice).toBeUndefined();
  });
});

describe("the refill notice", () => {
  it("reads as labels and numbers", () => {
    expect(scoutRefillNoticeText(1)).toBe("+1 drone · Town found");
    expect(scoutRefillNoticeText(3)).toBe("+3 drones · 3 Towns found");
  });

  it("shows while fresh and over the map, then goes", () => {
    const state = { scoutRefillNotice: { count: 1, at: 1_000 } as { count: number; at: number } | undefined };
    renderScoutRefillNotice(state, 1_500, true);
    const el = document.getElementById("scout-refill-notice")!;
    expect(el.textContent).toBe("+1 drone · Town found");
    expect(el.style.display).toBe("");
    renderScoutRefillNotice(state, 1_600, false);
    expect(el.style.display).toBe("none");
    renderScoutRefillNotice(state, 1_000 + SCOUT_REFILL_NOTICE_MS, true);
    expect(el.style.display).toBe("none");
    expect(state.scoutRefillNotice).toBeUndefined();
  });
});
