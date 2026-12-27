import type { DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { POOR_ODDS_MEMORY_MS, poorOddsTargetKeysFor, rememberPoorOddsTargets } from "./poor-odds-memory.js";

const rivalTile = (extra: Partial<DomainTileState> = {}): DomainTileState => ({ x: 12, y: 10, terrain: "LAND", ownerId: "human-1", ownershipState: "SETTLED", ...extra });
const flag = { muster: { ownerId: "human-1", amount: 100, mode: "HOLD", updatedAt: 0, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }] } } as Partial<DomainTileState>;

const remembering = (tile: DomainTileState) => {
  const tiles = new Map([["12,10", tile]]);
  rememberPoorOddsTargets(tiles, "ai-1", ["12,10"], 1_000);
  return { tiles, keys: (nowMs = 2_000) => poorOddsTargetKeysFor(tiles, "ai-1", nowMs) };
};

describe("poor odds memory", () => {
  it("drops ground that has lost its defenders: that always falls", () => {
    const world = remembering(rivalTile());
    expect(world.keys()).toEqual(["12,10"]);
    world.tiles.set("12,10", rivalTile({ ownershipState: "FRONTIER" }));
    expect(world.keys()).toEqual([]);
  });

  // Owner 2026-12-27: regiments on a flag defend its frontier tile, which the planner's worker can't see.
  it("keeps frontier land while a flag of regiments holds it", () => {
    const world = remembering(rivalTile({ ownershipState: "FRONTIER", ...flag }));
    expect(world.keys()).toEqual(["12,10"]);
    world.tiles.set("12,10", rivalTile({ ownershipState: "FRONTIER" }));
    expect(world.keys()).toEqual([]);
  });

  it("forgets after an hour, or when the tile changes hands", () => {
    expect(remembering(rivalTile()).keys(1_000 + POOR_ODDS_MEMORY_MS)).toEqual([]);
    const world = remembering(rivalTile());
    world.tiles.set("12,10", rivalTile({ ownerId: "human-2" }));
    expect(world.keys()).toEqual([]);
  });
});
