import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { createNearestRivals, findNearestRival, RIVAL_CACHE_MS, RIVAL_LAND_CHANGED_MS, RIVAL_STAGE_TILES, RIVAL_STAGE_TILES_MAX, type NearestRivalDeps } from "./regiment-nearest-rival.js";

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
    expect(findNearestRival(deps, me)).toEqual({ playerId: "near", name: "House near", direction: "east", tiles: 11, from: { x: 12, y: 50 }, toward: { x: 22, y: 50 } });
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

  // Six-player playtest round 19 (pt-warlord): three ready regiments, docks on three islands, and "House Brassmoor, across water".
  it("is reached across water from the House's own dock, as a march sails", () => {
    const { deps, me } = world({ 10: "me", 12: "me", 40: "near" }, { sea: 20 });
    const landings = (from: string) => ({ ...deps, dockLandings: (key: string) => (key === from ? ["24,50", "25,50"] : undefined) });
    expect(findNearestRival(landings("12,50"), me)).toEqual({ playerId: "near", name: "House near", direction: "east", tiles: 16, from: { x: 12, y: 50 }, toward: { x: 36, y: 50 }, crossing: { x: 25, y: 50 } });
    // A dock that isn't the House's own isn't told.
    expect(findNearestRival(landings("15,50"), me)).toMatchObject({ playerId: "near", overWater: true });
  });

  it("sails on from a dock nobody owns past the first crossing, and tells only the first shore", () => {
    const { deps, me } = world({ 10: "me", 12: "me", 45: "near" }, { sea: 20, length: 40 });
    deps.tiles().get("35,50")!.terrain = "SEA";
    const links: Record<string, string[]> = { "12,50": ["24,50"], "26,50": ["40,50"] };
    expect(findNearestRival({ ...deps, dockLandings: (key) => links[key] }, me)).toEqual({ playerId: "near", name: "House near", direction: "east", tiles: 9, from: { x: 12, y: 50 }, toward: { x: 44, y: 50 }, crossing: { x: 24, y: 50 } });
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

  // Round 20 (pt-oldphone): a minute after a truce the page still offered a march on that House.
  it("is looked up again at once after a truce with it", () => {
    const { deps, me } = world({ 10: "me", 14: "near", 30: "far" });
    const rivals = createNearestRivals(deps);
    expect(rivals.of(me, 0)?.playerId).toBe("near");
    Object.assign(me, { truces: new Set(["near"]) });
    expect(rivals.changed(me, 1_000)).toBe(true);
    expect(rivals.of(me, 1_000)?.playerId).toBe("far");
    expect(rivals.changed(me, 2_000)).toBe(false);
  });

  // Round 18 (pt-predator): a strip claimed towards the rival, and the page still measured from where it began.
  it("is looked up again soon once the House's own land changed size", () => {
    const { deps, me, tiles } = world({ 10: "me", 30: "near" });
    const rivals = createNearestRivals(deps);
    expect(rivals.of(me, 0)).toMatchObject({ tiles: 20, from: { x: 10, y: 50 } });
    tiles.set("11,50", { x: 11, y: 50, terrain: "LAND", ownerId: "me" } as DomainTileState);
    expect(rivals.changed(me, RIVAL_LAND_CHANGED_MS - 1)).toBe(false);
    expect(rivals.changed(me, RIVAL_LAND_CHANGED_MS)).toBe(true);
    expect(rivals.of(me, RIVAL_LAND_CHANGED_MS)).toMatchObject({ tiles: 19, from: { x: 11, y: 50 } });
  });

  it("gives an army a stage of the way: empty land, never beside the rival, none when it is close or across water", () => {
    const toward = (owners: Record<number, string>, sea?: number) => {
      const { deps, me } = world(owners, sea === undefined ? {} : { sea });
      return findNearestRival(deps, me)?.toward;
    };
    expect(toward({ 10: "me", 45: "near" })).toEqual({ x: 10 + RIVAL_STAGE_TILES, y: 50 });
    expect(toward({ 10: "me", 18: "near" })).toEqual({ x: 17, y: 50 });
    expect(toward({ 10: "me", 18: "near", 17: "barbarian-1" })).toEqual({ x: 16, y: 50 });
    // Round 22 (pt-predator): four tiles short of a rival, and no way offered to go on.
    expect(toward({ 10: "me", 14: "near" })).toEqual({ x: 13, y: 50 });
    expect(toward({ 10: "me", 11: "near" })).toBeUndefined();
    expect(toward({ 10: "me", 30: "near" }, 20)).toBeUndefined();
  });

  // Round 20 (pt-warlord): three stages of 12, and still no enemy.
  it("goes up to twice as far in one march, as far as the pool pays for the land", () => {
    const stage = (manpower: number, rivalAt = 45) => findNearestRival(...(({ deps, me }) => [deps, me] as const)(world({ 10: "me", [rivalAt]: "near" }, { players: [house("me", { manpower }), house("near")] })))?.toward?.x;
    expect(stage(1_000)).toBe(10 + RIVAL_STAGE_TILES_MAX);
    expect(stage(180)).toBe(10 + 18);
    expect(stage(50)).toBe(10 + RIVAL_STAGE_TILES);
    // To the last empty tile before the rival.
    expect(stage(1_000, 30)).toBe(29);
  });
});
