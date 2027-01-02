// @vitest-environment happy-dom
// Playtest Run 7 (PR 6): a frontier retake priced "Spends 10 MP win or lose", then its flag drained about 225 MP/min
// refilling to its cap until disbanded. The sheet now says what the flag holds from the pool too.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defendingFortVariant, musterCapLevelToFit, musterFlagCap, requiredMusterForFort } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { attackFlagHoldsNote } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "./client-launch-attack-effort.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const POOL_CAP = 4_000;

const setup = (target: Partial<Tile> & { x: number; y: number }, flag: Partial<NonNullable<Tile["muster"]>> = {}) => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = POOL_CAP;
  state.manpower = POOL_CAP;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me" } as Tile);
  state.tiles.set("0,1", { x: 0, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: Date.now(), ...flag } } as Tile);
  state.tiles.set(keyFor(target.x, target.y), { terrain: "LAND", ownerId: "enemy", ...target } as Tile);
  const deps: AttackLaunchDeps = {
    keyFor,
    pickOriginForTarget: () => state.tiles.get("0,0"),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets: vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys })),
    processActionQueue: vi.fn(() => true),
    attackQueueFailureReason: () => "nope",
    pushFeed: vi.fn(),
    showCaptureAlert: vi.fn(),
    hideTileActionMenu: vi.fn()
  };
  return { state, deps };
};

const flagCapFor = (commit: number): number => Math.floor(musterFlagCap(POOL_CAP, musterCapLevelToFit(POOL_CAP, 0, commit)));

describe("the attack sheet states the flag's fill", () => {
  afterEach(() => hideEffortConfirmSheet());

  it("says how much the attack's flag holds from the pool, beside the one-strike spend", () => {
    const { state, deps } = setup({ x: 1, y: 0, ownershipState: "SETTLED" });
    const tile = state.tiles.get("1,0")!;
    launchAttacksWithEffort(state, { targetKeys: ["1,0"], scope: "single", selected: tile }, deps);
    const notes = (document.querySelector("[data-effort-details-lines]")?.textContent ?? "").split("\n");
    const floor = requiredMusterForFort(defendingFortVariant(tile.fort));
    expect(notes).toContain(`Spends ${floor} MP win or lose`);
    expect(notes.at(-1)).toContain(`Flag holds up to ${flagCapFor(floor)} MP from your pool`);
  });

  it("prices a frontier retake's flag at its cap, not the 10 MP strike", () => {
    const { state } = setup({ x: 1, y: 0, ownershipState: "FRONTIER" });
    expect(attackFlagHoldsNote(state, state.tiles.get("0,0"), state.tiles.get("1,0")!, 10)).toBe(`Flag holds up to ${flagCapFor(10)} MP from your pool`);
  });

  it("stops at the flag's spending limit", () => {
    const { state } = setup({ x: 1, y: 0, ownershipState: "FRONTIER" }, { spendCap: 120 });
    expect(attackFlagHoldsNote(state, state.tiles.get("0,0"), state.tiles.get("1,0")!, 10)).toBe("Flag holds up to 120 MP from your pool");
  });
});
