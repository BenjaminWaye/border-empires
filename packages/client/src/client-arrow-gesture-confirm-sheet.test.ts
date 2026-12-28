import { describe, expect, it, vi } from "vitest";
import type { EffortConfirmSheetOptions } from "./client-effort-confirm-sheet/client-effort-confirm-sheet.js";

const sheets: EffortConfirmSheetOptions[] = [];
vi.mock("./client-effort-confirm-sheet/client-effort-confirm-sheet.js", () => ({
  showEffortConfirmSheet: (options: EffortConfirmSheetOptions) => {
    sheets.push(options);
    return { close: vi.fn() };
  }
}));

import { claimCostNote, showArrowGestureConfirmSheet } from "./client-arrow-gesture-confirm-sheet.js";
import { createInitialState } from "./client-state/client-state.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

// Playtest 2026-11-12 (pt-snacker): after "Go" on the march sheet nothing on
// screen said the march had left.
describe("showArrowGestureConfirmSheet Go feedback", () => {
  const open = (sent: boolean) => {
    sheets.length = 0;
    const state = createInitialState();
    state.me = "me";
    state.manpowerCap = 1_000;
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me" });
    const pushFeed = vi.fn();
    const sendGameMessage = vi.fn((payload: unknown) => (payload as { type?: string }).type === "SET_MUSTER" ? sent : true);
    showArrowGestureConfirmSheet(state, { x: 1, y: 1 }, { x: 4, y: 1 }, keyFor, { sendGameMessage, pushFeed, renderHud: vi.fn() });
    return { state, pushFeed };
  };

  it("logs the march to the feed once Go sends it, with no pop-up card", () => {
    const { state, pushFeed } = open(true);
    expect(state.captureAlert).toBeUndefined();
    sheets[0]!.onConfirm(120, undefined);
    expect(state.captureAlert).toBeUndefined();
    expect(pushFeed).toHaveBeenCalledWith("March sent: 120 manpower from (1, 1) to (4, 1)", "combat", "info");
  });

  it("says nothing when the march could not be sent", () => {
    const { state, pushFeed } = open(false);
    sheets[0]!.onConfirm(120, undefined);
    expect(state.captureAlert).toBeUndefined();
    expect(pushFeed).not.toHaveBeenCalled();
  });
});

// 2026-11-12 playtest (pt-predator): a 295-manpower march down an empty beach
// took the pool from 943 to ~97. Each claim on the way is charged to the pool
// on top of the flag's commitment, and the sheet never said so.
describe("March To sheet claim cost", () => {
  it("states the per-claim manpower cost under the commitment", () => {
    sheets.length = 0;
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me" });
    showArrowGestureConfirmSheet(state, { x: 1, y: 1 }, { x: 9, y: 1 }, keyFor, { sendGameMessage: vi.fn(() => true), pushFeed: vi.fn(), renderHud: vi.fn() });
    // Three abreast, (2..8, 0..2), as the march claims them. No home anchors: every claim is the base price.
    expect(sheets[0]!.describe!(60, "normal")).toContain("about 21 tiles to claim on the way: ~210 more manpower (10 each)");
  });

  // Regression (first-15 r4, pt-predator): manpower fell by ~850 after a 438 commit. The claims on the way and the
  // flag filling past the commitment were never totalled on the sheet.
  it("totals the claims on the way and says when the flag fills past the commitment", () => {
    sheets.length = 0;
    const state = createInitialState();
    state.me = "me";
    state.manpowerCap = 2_000;
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me" });
    state.tiles.set("2,1", { x: 2, y: 1, terrain: "LAND", ownerId: "me" });
    state.tiles.set("3,1", { x: 3, y: 1, terrain: "SEA" });
    showArrowGestureConfirmSheet(state, { x: 1, y: 1 }, { x: 9, y: 1 }, keyFor, { sendGameMessage: vi.fn(() => true), pushFeed: vi.fn(), renderHud: vi.fn() });
    // (2..8, 0..2) between them: one owned, one sea, nineteen to claim.
    expect(sheets[0]!.describe!(438, "normal")).toContain("about 19 tiles to claim on the way: ~190 more manpower (10 each)");
    expect(sheets[0]!.note!(438, undefined)).toContain("The flag fills to 600");
  });

  it("prices each claim on the way by its own distance from home", () => {
    sheets.length = 0;
    const state = createInitialState();
    state.me = "me";
    state.expandPriceAnchors = [{ x: 1, y: 1 }];
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me" });
    showArrowGestureConfirmSheet(state, { x: 1, y: 1 }, { x: 8, y: 1 }, keyFor, { sendGameMessage: vi.fn(() => true), pushFeed: vi.fn(), renderHud: vi.fn() });
    // (2..7, 0..2): distances 1..6 cost 10, 10, 10, 15, 20, 25, three tiles of each.
    expect(sheets[0]!.describe!(60, "normal")).toContain("about 18 tiles to claim on the way: ~270 more manpower (10–25 each)");
  });

  it("adds nothing when the cost is unknown", () => {
    expect(claimCostNote([])).toBe("");
    expect(claimCostNote([], 0)).toBe("");
    expect(claimCostNote([], 15)).toBe(" · each tile claimed on the way costs 15 more manpower");
  });
});

// Review of #3213: the fix lives in the sheet's wiring (way-tile previews out, their cached odds into the labels).
describe("showArrowGestureConfirmSheet win-chance labels", () => {
  it("previews the enemy tiles on the arrow and labels them with their server odds once cached", () => {
    sheets.length = 0;
    const state = createInitialState();
    state.me = "me";
    state.manpowerCap = 1_000;
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me" });
    state.tiles.set("3,1", { x: 3, y: 1, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    state.tiles.set("4,1", { x: 4, y: 1, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    const sendGameMessage = vi.fn(() => true);
    showArrowGestureConfirmSheet(state, { x: 1, y: 1 }, { x: 4, y: 1 }, keyFor, { sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn() });
    const sheet = sheets[0]!;
    sheet.describe!(sheet.floor, undefined);
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "ATTACK_PREVIEW", fromX: 1, fromY: 1, toX: 3, toY: 1, march: true }));
    state.attackPreviewCacheByKey.set("1,1->3,1", { fromKey: "1,1", toKey: "3,1", valid: true, winChance: 0.88, receivedAt: Date.now() });
    sheet.describe!(sheet.floor, undefined);
    expect(state.winChancePaint?.entries.find((entry) => entry.x === 3)?.winChance).toBeCloseTo(0.88, 6);
  });
});
