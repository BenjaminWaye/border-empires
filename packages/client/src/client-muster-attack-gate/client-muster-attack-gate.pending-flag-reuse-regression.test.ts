import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { createInitialState } from "../client-state/client-state.js";
import { parkOrReuseMusterFlagForAttack } from "./client-muster-attack-gate.js";
import type { Tile } from "../client-types.js";

// Regression (first-15 round 2, pt-predator): Attack Connected Region with one flag left under the cap. The
// first target asked for a new flag; the next target, launched from a neighbouring tile, counted that flag as
// a full slot and was cancelled ("Muster flags full (2/2, 1 still being placed) · Attack cancelled"), while the
// first attack went ahead on the new flag. The later targets now reuse the flag being raised.
const tile = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", ...extra } as Tile);

describe("a flag still being placed", () => {
  it("funds the other targets of the same attack instead of cancelling them as over the cap", () => {
    const state = createInitialState();
    state.me = "me";
    state.musterFlagLimit = 2;
    state.tiles.set("100,0", tile(100, 0, { ownershipState: "SETTLED", muster: { ownerId: "me", amount: 0, mode: "MARCH", targetX: 110, targetY: 0, updatedAt: 0 } }));
    const fromA = tile(629, 282);
    const fromB = tile(629, 284);
    state.tiles.set("629,282", fromA);
    state.tiles.set("629,284", fromB);
    const enemy = (x: number, y: number): Tile => tile(x, y, { ownerId: "vanecliff" });
    const sendSetMuster = vi.fn();
    const pushFeed = vi.fn();
    const deps = { keyFor: (x: number, y: number) => `${x},${y}`, pushFeed, renderHud: vi.fn(), sendSetMuster };

    parkOrReuseMusterFlagForAttack(state, { from: fromA, to: enemy(630, 282), closest: undefined }, deps);
    parkOrReuseMusterFlagForAttack(state, { from: fromB, to: enemy(630, 284), closest: undefined }, deps);

    expect(sendSetMuster).toHaveBeenCalledTimes(1);
    expect(state.pendingMusterAttacks.map((entry) => entry.musterTileKey)).toEqual(["629,282", "629,282"]);
    expect(pushFeed.mock.calls.some(([message]) => String(message).includes("cancelled"))).toBe(false);
  });
});
