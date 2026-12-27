import { describe, expect, it, vi } from "vitest";
import { REGIMENT_AFC_CAPACITY, regimentHomeAt } from "@border-empires/shared";
import { createSeedPlayers, createSeedWorld, parseSimulationSeedProfile, simulationTileKey } from "./seed-state.js";
import { REGIMENTS_TEST_AI_PLAYERS, REGIMENTS_TEST_MANPOWER, applyRegimentsTestKit } from "./regiments-test-kit.js";

describe("regiments-test seed profile", () => {
  it("is a named profile", () => {
    expect(parseSimulationSeedProfile("regiments-test")).toBe("regiments-test");
  });

  it("gives player-1 a City, an active AFC, a muster flag and manpower to try regiments at once", () => {
    const world = createSeedWorld("season-20ai");
    const kit = applyRegimentsTestKit(world.players, world.tiles, 1_000);
    expect(kit).toBeDefined();
    const capital = world.tiles.get(simulationTileKey(kit!.capital.x, kit!.capital.y));
    expect(capital?.town?.populationTier).toBe("CITY");
    expect(regimentHomeAt(capital, "player-1")).toMatchObject({ kind: "town", capacity: 2, active: true });

    expect(kit!.afc).toBeDefined();
    const afc = world.tiles.get(simulationTileKey(kit!.afc!.x, kit!.afc!.y));
    expect(regimentHomeAt(afc, "player-1")).toEqual({ kind: "afc", capacity: REGIMENT_AFC_CAPACITY, active: true });
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      expect(world.tiles.get(simulationTileKey(kit!.afc!.x + dx, kit!.afc!.y + dy))).toMatchObject({ ownerId: "player-1", ownershipState: "SETTLED" });
    }

    expect(kit!.flag).toBeDefined();
    expect(world.tiles.get(simulationTileKey(kit!.flag!.x, kit!.flag!.y))?.muster).toMatchObject({ ownerId: "player-1", amount: 0 });
    expect(world.players.get("player-1")).toMatchObject({ manpower: REGIMENTS_TEST_MANPOWER });
  }, 120_000);

  it("puts a rival House, player-2, with a City on land bordering player-1's, to fight battles against", () => {
    const world = createSeedWorld("season-20ai");
    const rivalRecord = { ...world.players.get("player-1")!, id: "player-2", name: "player-2" };
    const kit = applyRegimentsTestKit(world.players, world.tiles, 1_000, rivalRecord);
    expect(kit?.rival).toBeDefined();
    const town = world.tiles.get(simulationTileKey(kit!.rival!.x, kit!.rival!.y));
    expect(town).toMatchObject({ ownerId: "player-2", ownershipState: "SETTLED", town: { populationTier: "CITY" } });
    expect(world.players.get("player-2")).toMatchObject({ isAi: false, manpower: REGIMENTS_TEST_MANPOWER });
    // Some tile of player-2's touches one of player-1's, so they can attack each other.
    const owned = (id: string) => [...world.tiles.values()].filter((tile) => tile.ownerId === id);
    const p1 = new Set(owned("player-1").map((tile) => `${tile.x},${tile.y}`));
    const borders = owned("player-2").some((tile) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => p1.has(`${tile.x + dx},${tile.y + dy}`))));
    expect(borders).toBe(true);
  }, 120_000);

  it("moves an AI House in next door only when REGIMENTS_TEST_NEAR_AI asks for it", () => {
    const aiTowns = (world: ReturnType<typeof createSeedWorld>) => [...world.tiles.values()].filter((tile) => tile.ownerId === "ai-1" && tile.town);
    const player1Capital = (world: ReturnType<typeof createSeedWorld>) => [...world.tiles.values()].find((tile) => tile.ownerId === "player-1" && tile.town)!;
    const gap = (world: ReturnType<typeof createSeedWorld>) => Math.max(Math.abs(aiTowns(world)[0]!.x - player1Capital(world).x), Math.abs(aiTowns(world)[0]!.y - player1Capital(world).y));
    expect(gap(createSeedWorld("regiments-test"))).toBeGreaterThan(20);
    vi.stubEnv("REGIMENTS_TEST_NEAR_AI", "1");
    try {
      const near = createSeedWorld("regiments-test");
      expect(aiTowns(near)).toHaveLength(1);
      expect(gap(near)).toBe(7);
      expect(aiTowns(near)[0]).toMatchObject({ ownershipState: "SETTLED", town: { populationTier: "CITY" } });
      expect(near.players.get("ai-1")).toMatchObject({ isAi: true, manpower: REGIMENTS_TEST_MANPOWER });
    } finally {
      vi.unstubAllEnvs();
    }
  }, 120_000);

  it("leaves the season-20ai world itself untouched", () => {
    const kitWorld = createSeedWorld("regiments-test");
    const plain = createSeedWorld("season-20ai");
    expect(kitWorld.summary.profile).toBe("regiments-test");
    expect([...plain.tiles.values()].some((tile) => tile.afc?.ownerId === "player-1")).toBe(false);
  }, 120_000);

  it("has only a few AI Houses, so the local server keeps up (owner 2026-12-23)", () => {
    const world = createSeedWorld("regiments-test");
    const aiHouses = [...world.players.values()].filter((player) => player.isAi && !player.id.startsWith("barbarian"));
    expect(aiHouses).toHaveLength(REGIMENTS_TEST_AI_PLAYERS);
    expect(world.summary.aiPlayers).toBe(REGIMENTS_TEST_AI_PLAYERS);
    // The server's roster, not only the map: it once still listed all 20, which kept respawning the other 16.
    expect([...createSeedPlayers("regiments-test").values()].filter((player) => player.isAi)).toHaveLength(REGIMENTS_TEST_AI_PLAYERS);
    // The kit still sets player-1 up next to its rival.
    expect([...world.tiles.values()].some((tile) => tile.afc?.ownerId === "player-1")).toBe(true);
    expect(world.players.get("player-2")?.isAi).toBe(false);
  }, 120_000);
});
