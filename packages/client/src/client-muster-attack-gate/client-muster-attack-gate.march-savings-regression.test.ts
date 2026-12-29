import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { ownFightHoldsTile } from "../client-network/client-frontier-error-reset.js";
import { findClosestMuster, findClosestOwnedMusterTile, findFundedMusterWithinRange } from "./client-muster-attack-gate.js";

// Fast playtest run 5 (pt-predator): the client picks the paying flag as the server does (resolveMusterSource).
const flag = (x: number, mode: "HOLD" | "MARCH", amount = 200): Tile =>
  ({ x, y: 10, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", mode, amount, updatedAt: 0, ...(mode === "MARCH" ? { commitManpower: 595 } : {}) } }) as Tile;

const stateWith = (...tiles: Tile[]) => {
  const state = createInitialState();
  state.me = "me";
  for (const tile of [...tiles, { x: 20, y: 11, terrain: "LAND", ownerId: "foe" } as Tile]) state.tiles.set(`${tile.x},${tile.y}`, tile);
  return state;
};

describe("the flag that pays for an attack", () => {
  it("is another one in range before a march saving for its target", () => {
    const state = stateWith(flag(20, "MARCH"), flag(25, "HOLD"));
    expect(findFundedMusterWithinRange(state, 20, 10, 10)?.tile.x).toBe(25);
    expect(findClosestMuster(state, 20, 11)?.tile.x).toBe(25);
    expect(findClosestOwnedMusterTile(state, 20, 10, 20, 11)?.tile.x).toBe(25);
  });

  it("is the march when no other can pay", () => {
    expect(findFundedMusterWithinRange(stateWith(flag(20, "MARCH"), flag(25, "HOLD", 0)), 20, 10, 10)?.tile.x).toBe(20);
  });
});

describe("an attack refused because the tile is locked", () => {
  it("says nothing when the player's own flag is fighting there, and only then", () => {
    const state = stateWith();
    expect(ownFightHoldsTile(state, "LOCKED", "20,11", 1_000)).toBe(false);
    state.outgoingMusterAttacksByTile.set("20,11", { resolvesAt: 5_000, isExpand: false } as never);
    expect(ownFightHoldsTile(state, "LOCKED", "20,11", 1_000)).toBe(true);
    expect(ownFightHoldsTile(state, "LOCKED", "20,11", 6_000)).toBe(false);
    expect(ownFightHoldsTile(state, "NOT_ADJACENT", "20,11", 1_000)).toBe(false);
  });
});
