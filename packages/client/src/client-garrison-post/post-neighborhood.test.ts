import { WORLD_WIDTH, type FortVariant } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { computeFortPerimeterCoverage } from "../client-fort-perimeter/client-fort-perimeter.js";
import type { Tile } from "../client-types.js";
import { hasPost } from "./post.js";

const plot = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({
  x, y, terrain: "LAND", ownerId: "house", ownershipState: "SETTLED", ...extra
});
const stateOf = (...tiles: Tile[]) => ({ tiles: new Map(tiles.map(tile => [`${tile.x},${tile.y}`, tile])) });
const tile = plot(10, 20);
const neutral: Tile = { x: 11, y: 20, terrain: "LAND" };

describe("exposed garrison posts", () => {
  it("only shows a post beside known neutral or rival land on a cardinal edge", () => {
    expect(hasPost(tile, stateOf(tile, neutral))).toBe(true);
    expect(hasPost(tile, stateOf(tile, plot(11, 20, { ownerId: "rival" })))).toBe(true);
    expect(hasPost(tile, stateOf(tile, plot(11, 20, { ownershipState: "FRONTIER" })))).toBe(false);
    expect(hasPost(tile, stateOf(tile, plot(11, 21, { ownerId: "rival" })))).toBe(false);
    expect(hasPost(tile, stateOf(tile, { ...neutral, terrain: "MOUNTAIN" }))).toBe(false);
    expect(hasPost(tile, stateOf(tile, { ...neutral, terrain: "SEA" }))).toBe(false);
    expect(hasPost(tile, stateOf(tile))).toBe(false);
    const state = stateOf(tile, neutral);
    state.tiles.set("11,20", plot(11, 20));
    expect(hasPost(tile, state)).toBe(false);
  });

  it("hides posts along known allied borders and restores them if the alliance ends", () => {
    const ally = plot(11, 20, { ownerId: "ally" });
    const state = { ...stateOf(tile, ally), me: "house", allies: ["ally"] };
    expect(hasPost(tile, state)).toBe(false);
    expect(hasPost(ally, state)).toBe(false);
    state.allies = [];
    expect(hasPost(tile, state)).toBe(true);
    expect(hasPost(ally, state)).toBe(true);
  });

  it("checks cardinal land across the world seam", () => {
    const edge = plot(0, 20);
    const otherEdge = plot(WORLD_WIDTH - 1, 20, { ownerId: "rival" });
    expect(hasPost(edge, stateOf(edge, otherEdge))).toBe(true);
  });

  it.each(["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"] as const)(
    "matches the actual %s perimeter coverage, including diagonals", (variant: FortVariant) => {
      for (const distance of [1, 2, 3]) {
        const fort = plot(10 - distance, 20 - distance, { fort: { ownerId: "house", status: "active", variant } });
        const state = stateOf(tile, neutral, fort);
        const covered = computeFortPerimeterCoverage(state.tiles, 1000).has("10,20");
        expect(hasPost(tile, state, 1000)).toBe(!covered);
      }
    });

  it("restores posts when a protecting fort is disabled, dormant, removed or controlled by another House", () => {
    const fort = plot(8, 20, { fort: { ownerId: "house", status: "active", variant: "FORT" } });
    const state = stateOf(tile, neutral, fort);
    expect(hasPost(tile, state, 1000)).toBe(false);
    expect(hasPost(tile, { ...state, dormantStructures: [{ key: "8,20:fort" }] }, 1000)).toBe(true);
    state.tiles.set("8,20", { ...fort, fort: { ...fort.fort!, disabledUntil: 2000 } });
    expect(hasPost(tile, state, 1000)).toBe(true);
    expect(hasPost(tile, state, 2001)).toBe(false);
    state.tiles.set("8,20", { ...fort, ownerId: "rival" });
    expect(hasPost(tile, state, 1000)).toBe(true);
    state.tiles.delete("8,20");
    expect(hasPost(tile, state, 1000)).toBe(true);
  });
});
