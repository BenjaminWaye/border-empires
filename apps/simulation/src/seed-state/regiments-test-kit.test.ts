import { describe, expect, it } from "vitest";
import { REGIMENT_AFC_CAPACITY, regimentHomeAt } from "@border-empires/shared";
import { createSeedWorld, parseSimulationSeedProfile, simulationTileKey } from "./seed-state.js";
import { REGIMENTS_TEST_MANPOWER, applyRegimentsTestKit } from "./regiments-test-kit.js";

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

  it("leaves the season-20ai world itself untouched", () => {
    const kitWorld = createSeedWorld("regiments-test");
    const plain = createSeedWorld("season-20ai");
    expect(kitWorld.summary.profile).toBe("regiments-test");
    expect([...plain.tiles.values()].some((tile) => tile.afc?.ownerId === "player-1")).toBe(false);
  }, 120_000);
});
