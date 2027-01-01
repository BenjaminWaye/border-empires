import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { createNearestRivals, findNearestRival, RIVAL_CACHE_MS, type NearestRivalDeps } from "./regiment-nearest-rival.js";

const house = (id: string, extra: Partial<DomainPlayer> = {}): DomainPlayer => ({ id, name: `House ${id}`, isAi: id !== "me", points: 0, manpower: 0, techIds: new Set(), allies: new Set(), ...extra }) as DomainPlayer;

/** A strip of land along row 50 from x=10; `owners` by x. `sea` cuts it. */
const world = (owners: Record<number, string>, options: { length?: number; sea?: number; players?: DomainPlayer[] } = {}) => {
  const tiles = new Map<string, DomainTileState>();
  for (let x = 10; x < 10 + (options.length ?? 40); x += 1) tiles.set(`${x},50`, { x, y: 50, terrain: x === options.sea ? "SEA" : "LAND", ...(owners[x] ? { ownerId: owners[x] } : {}) } as DomainTileState);
  const held = (playerId: string): string[] => [...tiles].flatMap(([key, tile]) => (tile.ownerId === playerId ? [key] : []));
  const players = new Map((options.players ?? [house("me"), house("near"), house("far"), house("barbarian-1")]).map((p) => [p.id, p]));
  const deps: NearestRivalDeps = { tiles: () => tiles, players: () => players, territoryTileKeys: held, afcTileKeys: (id) => held(id).slice(0, 1) };
  return { deps, tiles, me: players.get("me")! };
};

describe("the nearest rival", () => {
  it("is the first House over land, past Insurgents, with its way and distance from the border", () => {
    const { deps, me } = world({ 10: "me", 12: "me", 15: "barbarian-1", 23: "near", 40: "far" });
    expect(findNearestRival(deps, me)).toEqual({ playerId: "near", name: "House near", direction: "east", tiles: 11, from: { x: 12, y: 50 } });
  });

  // Six-player playtest 2027-01-06 (pt-warlord): "the war had no prize": beacons and sand, and never a town to march on.
  it("says which way its nearest garrisoned town lies, past land only claimed and never another House's", () => {
    const { deps, me, tiles } = world({ 10: "me", 20: "near", 24: "near", 28: "near", 32: "far" });
    const town = { populationTier: "TOWN" } as DomainTileState["town"];
    tiles.set("24,50", { ...tiles.get("24,50")!, town, ownershipState: "FRONTIER" });
    tiles.set("28,50", { ...tiles.get("28,50")!, town, ownershipState: "SETTLED" });
    expect(findNearestRival(deps, me)).toMatchObject({ playerId: "near", tiles: 10, town: { direction: "east", tiles: 18 } });
    tiles.set("28,50", { ...tiles.get("28,50")!, ownerId: "far" });
    expect(findNearestRival(deps, me)).toMatchObject({ playerId: "near", tiles: 10 });
    expect(findNearestRival(deps, me)?.town).toBeUndefined();
  });

  it("skips allies, truces and Houses knocked off the planet", () => {
    const players = [house("me", { allies: new Set(["near"]), truces: new Set(["truced"]) } as never), house("near"), house("truced"), house("out", { knockOut: {} } as never), house("far")];
    const { deps, me } = world({ 10: "me", 14: "near", 18: "truced", 22: "out", 30: "far" }, { players });
    expect(findNearestRival(deps, me)?.playerId).toBe("far");
  });

  it("with no land route, is the nearest base and says it lies across water", () => {
    const { deps, me } = world({ 10: "me", 30: "near", 40: "far" }, { sea: 20 });
    expect(findNearestRival(deps, me)).toMatchObject({ playerId: "near", direction: "east", tiles: 20, overWater: true });
  });

  it("is undefined when the House is alone", () => {
    const { deps, me } = world({ 10: "me" });
    expect(findNearestRival(deps, me)).toBeUndefined();
  });

  it("is looked up again only when the answer is old, and says when it changed", () => {
    const { deps, me, tiles } = world({ 10: "me", 30: "near" });
    const rivals = createNearestRivals(deps);
    expect(rivals.changed(me, 0)).toBe(false);
    tiles.set("20,50", { x: 20, y: 50, terrain: "LAND", ownerId: "far" } as DomainTileState);
    expect(rivals.of(me, RIVAL_CACHE_MS - 1)?.playerId).toBe("near");
    expect(rivals.changed(me, RIVAL_CACHE_MS)).toBe(true);
    expect(rivals.of(me, RIVAL_CACHE_MS)?.playerId).toBe("far");
  });
});
