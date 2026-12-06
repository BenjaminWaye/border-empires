// Owner 2026-12-06: growing a town into a City does a lot, but should feel like it, with celebratory music and confetti.
import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { CITY_CONFETTI, celebrateTownTierUpgrades } from "./client-town-tier-celebration.js";
import { emitTownTierUpgrades } from "./client-town-tier-upgrade-detect.js";
import { createInitialTownTierUpgradeFxState } from "./client-town-tier-upgrade-fx.js";

const effects = () => ({ confetti: vi.fn(), fanfare: vi.fn() });

describe("City upgrade celebration", () => {
  it("throws confetti and plays a fanfare for City and beyond", () => {
    for (const tier of ["CITY", "GREAT_CITY", "METROPOLIS"] as const) {
      const fx = effects();
      expect(celebrateTownTierUpgrades([tier], fx)).toBe(true);
      expect(fx.confetti).toHaveBeenCalledWith(CITY_CONFETTI);
      expect(fx.fanfare).toHaveBeenCalledTimes(1);
    }
  });

  it("stays quiet when a Settlement becomes a Town", () => {
    const fx = effects();
    expect(celebrateTownTierUpgrades(["TOWN"], fx)).toBe(false);
    expect(fx.confetti).not.toHaveBeenCalled();
    expect(fx.fanfare).not.toHaveBeenCalled();
  });

  it("is a bigger burst than a Manifest unlock", () => {
    expect(CITY_CONFETTI.pieces).toBeGreaterThan(24);
  });

  const town = (x: number, tier: "TOWN" | "CITY", ownerId = "me"): Tile =>
    ({ x, y: 0, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { name: `T${x}`, type: "MARKET", population: 1, populationTier: tier } }) as unknown as Tile;

  const run = (before: Tile[], after: Tile[]) => {
    const tiles = new Map(after.map((t) => [`${t.x},0`, t]));
    const celebrate = vi.fn();
    emitTownTierUpgrades({
      state: { me: "me", tiles, ...createInitialTownTierUpgradeFxState() },
      tileUpdates: after.map((t) => ({ x: t.x, y: 0 })),
      previousTileByKey: new Map(before.map((t) => [`${t.x},0`, t])),
      keyFor: (x, y) => `${x},${y}`,
      nowMs: 1,
      pushFeed: () => undefined,
      celebrate
    });
    return celebrate;
  };

  it("celebrates once per update, even when two of your towns grow at once", () => {
    const celebrate = run([town(1, "TOWN"), town(2, "TOWN")], [town(1, "CITY"), town(2, "CITY")]);
    expect(celebrate).toHaveBeenCalledTimes(1);
    expect(celebrate).toHaveBeenCalledWith(["CITY", "CITY"]);
  });

  it("does not celebrate a rival's town or a town that did not grow", () => {
    expect(run([town(1, "TOWN", "rival")], [town(1, "CITY", "rival")])).not.toHaveBeenCalled();
    expect(run([town(1, "CITY")], [town(1, "CITY")])).not.toHaveBeenCalled();
  });
});
