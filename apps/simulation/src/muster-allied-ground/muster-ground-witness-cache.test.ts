import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { isSimulationMusterGround, musterGroundWitnessCacheSize } from "./muster-allied-ground.js";

const land = (x: number, y: number, ownerId?: string): DomainTileState => ({ x, y, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState: "SETTLED" as const } : {}) });
const actor = { id: "p1", allies: new Set(["p2"]) };

// Own (0,0), then a strip of the ally's land out to (5,0) where the flag stands.
const strip = (): Map<string, DomainTileState> => {
  const tiles = new Map<string, DomainTileState>([["0,0", land(0, 0, "p1")]]);
  for (let x = 1; x <= 5; x += 1) tiles.set(`${x},0`, land(x, 0, "p2"));
  return tiles;
};

describe("allied-ground witness route cache", () => {
  it("re-checks a held route without walking the ally's land again", () => {
    const tiles = strip();
    const flag = tiles.get("5,0")!;
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(true);
    expect(musterGroundWitnessCacheSize(tiles)).toBe(1);
    const reads = vi.spyOn(tiles, "get");
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(true);
    expect(reads.mock.calls.length).toBe(7); // the route's six tiles plus the anchor check on its end, no flood
  });

  it("walks again once the route breaks, and answers from the live map", () => {
    const tiles = strip();
    const flag = tiles.get("5,0")!;
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(true);
    tiles.set("3,0", land(3, 0, "p3"));
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(false);
    expect(musterGroundWitnessCacheSize(tiles)).toBe(0);
    tiles.set("3,1", land(3, 1, "p2"));
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(true); // a detour round the break
  });

  it("drops the route when the alliance ends", () => {
    const tiles = strip();
    const flag = tiles.get("5,0")!;
    expect(isSimulationMusterGround(tiles, actor, flag)).toBe(true);
    expect(isSimulationMusterGround(tiles, { id: "p1", allies: new Set<string>() }, flag)).toBe(false);
  });
});
