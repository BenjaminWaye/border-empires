// Playtest 2026-12-25: "I don't get to see how this will affect the town's stats" -- the plot pick showed what
// Manufactories cost, never what they do to the town's coin.
import { describe, expect, it } from "vitest";
import {
  manufactoryGoldProductionMultiplier, plainTownCoinPerMinute, townCoinBonusMultiplier, townFlatCoinPerMinute, townModifierTotalsFromCounts, townPopulationMultiplier
} from "@border-empires/game-domain";
import { TOWN_FOCUS_MULTIPLIERS, townTerrainModifiers } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { coinPerMinuteWithManufactories, plotBuildEffectText } from "./client-hud-v2-town-plot-effect.js";

type Town = NonNullable<Tile["town"]>;
const PER_DAY = 1_440;
const town = (extra: Partial<Town> = {}): Town => ({
  name: "Aurispire", type: "FARMING", terrainProfile: "GRASS", coastal: false, populationTier: "METROPOLIS",
  population: 10_000_000, maxPopulation: 20_000_000, baseGoldPerMinute: 0, goldPerMinute: 0, supportCurrent: 24, supportMax: 24,
  isFed: true, connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false, manufactoryCount: 0,
  hasIncubationEngine: false, incubationEngineActive: false, ...extra
}) as Town;
const hub = (extra: Partial<Town> = {}, tile: Partial<Tile> = {}): Tile =>
  ({ x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: town(extra), ...tile });

/** The server's formula (townGoldPerMinuteForPlayer) for the fixture town: METROPOLIS, 24/24 plots, plain terrain. */
const serverCoin = (copies: number, opts: { clearingHouse?: boolean; uplift?: number; focus?: number; sellOff?: number; inner?: number } = {}): number =>
  (opts.focus ?? 1) * (plainTownCoinPerMinute(townTerrainModifiers("GRASS", false).goldMultiplier, opts.inner ?? 1) * townCoinBonusMultiplier({
    tierMultiplier: townPopulationMultiplier("METROPOLIS"), outerRatio: 1, connectedTownBonus: 0,
    manufactoryMultiplier: manufactoryGoldProductionMultiplier(copies, opts.clearingHouse ?? false, opts.uplift ?? 1)
  }) + townFlatCoinPerMinute(copies, opts.sellOff ?? 0));

describe("town plot pick effect", () => {
  it("projects the coin the server will compute once the Manufactories stand", () => {
    const plain = town({ manufactoryCount: 9, hasManufactory: true, goldPerMinute: serverCoin(9) });
    expect(coinPerMinuteWithManufactories(plain, 3, 1)).toBeCloseTo(serverCoin(12), 9);

    const sellOff = 16 / PER_DAY;
    const opts = { clearingHouse: true, uplift: 1.2, focus: TOWN_FOCUS_MULTIPLIERS.COMMERCE.coin, sellOff };
    const full = town({
      manufactoryCount: 2, hasManufactory: true, clearingHouseActive: true, focus: "COMMERCE", goldPerMinute: serverCoin(2, opts),
      // Two works selling off their slot, as the server lists them: no percentage touches their coin.
      townModifierTotals: townModifierTotalsFromCounts({ UMBRITE_WORKS: 2 })
    });
    expect(coinPerMinuteWithManufactories(full, 4, 1.2)).toBeCloseTo(serverCoin(6, opts), 9);

    // Half the inner ring held halves the plain coin, and so what each copy adds.
    const short = town({ supportCurrent: 20, supportInnerCurrent: 4, supportInnerMax: 8, goldPerMinute: serverCoin(0, { inner: 0.5 }) });
    expect(coinPerMinuteWithManufactories(short, 3, 1)).toBeCloseTo(serverCoin(3, { inner: 0.5 }), 9);
  });

  it("states the town's coin before and after, per day", () => {
    // Each Manufactory adds 10% of the town's plain 10 coin/day and a flat 4, however rich the town already is.
    const tile = hub({ goldPerMinute: 100 / PER_DAY });
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 1)).toBe("Town coin 100 → 105/day (+5)");
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 3)).toBe("Town coin 100 → 115/day (+15)");
  });

  it("adds the gain to a dock town's own total", () => {
    const tile = hub({ goldPerMinute: 100 / PER_DAY }, { dockId: "d1", yieldRate: { goldPerMinute: 150 / PER_DAY } });
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 1)).toBe("Town coin 150 → 155/day (+5)");
  });

  it("promises no coin from an unfed town, and only the building's own figures while the town's coin is unknown", () => {
    expect(plotBuildEffectText({ domainIds: [] }, hub({ isFed: false }), "MANUFACTORY", 3)).toBe("No coin from this town until it is fed");
    const unknown = hub();
    delete (unknown.town as Partial<Town>).goldPerMinute;
    expect(plotBuildEffectText({ domainIds: [] }, unknown, "MANUFACTORY", 3)).toBe("Coin +12 · Coin production +30%");
  });

  it("totals other stacking buildings, and says nothing for one without a plain figure", () => {
    expect(plotBuildEffectText({ domainIds: [] }, hub(), "ANCILLARY_DEPOT", 3)).toMatch(/^Manpower cap \+\d+$/);
    expect(plotBuildEffectText({ domainIds: [] }, hub(), "CENSUS_HALL", 1)).toBe("");
    // New works refine: no Sell Off coin to promise (review of #3391).
    expect(plotBuildEffectText({ domainIds: [] }, hub(), "UMBRITE_WORKS", 1)).toBe("");
  });
});
