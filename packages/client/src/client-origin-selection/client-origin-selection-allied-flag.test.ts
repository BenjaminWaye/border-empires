import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { createClientOriginSelection } from "./client-origin-selection.js";
import type { Tile } from "../client-types.js";

// Owner decision 2026-12-08: the player's own flag on an ally's land launches attacks and claims.
const setup = () => {
  const state = createInitialState();
  state.me = "me";
  state.allies = ["ally"];
  const wrap = (value: number) => ((value % 450) + 450) % 450;
  const selector = createClientOriginSelection({ state, keyFor: (x, y) => `${x},${y}`, wrapX: wrap, wrapY: wrap });
  const add = (tile: Tile) => state.tiles.set(`${tile.x},${tile.y}`, tile);
  return { state, selector, add };
};
const flag = { ownerId: "me", amount: 100, mode: "HOLD" as const, updatedAt: 0 };

describe("origin selection from a flag on allied ground", () => {
  it("picks the ally's tile carrying the player's flag when no own tile touches the target", () => {
    const { selector, add } = setup();
    add({ x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    add({ x: 9, y: 10, terrain: "LAND", ownerId: "ally", ownershipState: "SETTLED", muster: flag });
    expect(selector.pickOriginForTarget(10, 10)).toMatchObject({ x: 9, y: 10 });
  });

  it("prefers the player's own land, and ignores ally tiles without the player's flag", () => {
    const { selector, add } = setup();
    add({ x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    add({ x: 9, y: 10, terrain: "LAND", ownerId: "ally", ownershipState: "SETTLED", muster: flag });
    add({ x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    expect(selector.pickOriginForTarget(10, 10)).toMatchObject({ x: 11, y: 10 });
    const other = setup();
    other.add({ x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    other.add({ x: 9, y: 10, terrain: "LAND", ownerId: "ally", ownershipState: "SETTLED", muster: { ...flag, ownerId: "ally" } });
    expect(other.selector.pickOriginForTarget(10, 10)).toBeUndefined();
  });
});

describe("launch tile warning from a flag on allied ground", () => {
  it("warns that the ally's tile and the flag are lost when the attack is beaten back", async () => {
    const { launchTileRiskNote } = await import("../client-launch-tile-risk/client-launch-tile-risk.js");
    const target = { ownerId: "enemy", ownershipState: "SETTLED" as const };
    expect(launchTileRiskNote("me", { x: 9, y: 10, ownerId: "ally" }, target, 0.5)).toContain("your ally loses (9, 10) and your flag there");
    expect(launchTileRiskNote("me", { x: 9, y: 10, ownerId: "me" }, target, 0.5)).toContain("you lose (9, 10)");
  });
});
