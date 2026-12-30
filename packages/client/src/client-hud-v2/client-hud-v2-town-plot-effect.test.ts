// Playtest 2026-12-25: "I don't get to see how this will affect the town's stats" -- the plot pick showed what
// Manufactories cost, never what they do to the town's coin.
import { buildEffectsHtml } from "./client-hud-v2-build-effects.js";
import { describe, expect, it } from "vitest";
import {
  manufactoryGoldProductionMultiplier, plainTownCoinPerMinute, townCoinBonusMultiplier, townFlatCoinPerMinute, townModifierTotalsFromCounts, townPopulationMultiplier
} from "@border-empires/game-domain";
import { TOWN_FOCUS_MULTIPLIERS, townTerrainModifiers } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { buildNoGainText, coinPerMinuteWithManufactories, plotBuildEffectText, plotEffectIsWarning } from "./client-hud-v2-town-plot-effect.js";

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

  // Regression (fast playtest run 13, pt-techtree): the build row said only "Need 300 manpower".
  it("says on the build row that a Trade Nexus pays nothing here yet", () => {
    const town = hub({ goldPerMinute: 100 / PER_DAY });
    const noGain = (id: string) => buildNoGainText({ domainIds: [], tiles: new Map([[`${town.x},${town.y}`, town]]) }, town, id);
    const html = buildEffectsHtml({ id: "build_trade_nexus" }, { noGain });
    expect(html).toContain("No other town linked by garrisoned land: no extra coin yet");
    expect(html).toContain("v2t-warn");
    expect(buildEffectsHtml({ id: "build_manufactory" }, { noGain })).not.toContain("v2t-warn");
  });

  // Fast playtest run 9, pt-oldphone: 100 coin for the Manifest, then no word on whether any towns were linked.
  it("says what a Trade Nexus pays every linked town, and when it pays nothing", () => {
    const at = (x: number, extra: Partial<Town> = {}): Tile => ({ ...hub({ goldPerMinute: 100 / PER_DAY, ...extra }), x });
    const road = (...xs: number[]): Tile[] => xs.map((x) => ({ x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" }) as Tile);
    // As the server adds it (townCoinBonusMultiplier): a share of the plain coin, not of what the town makes with its other bonuses.
    const plainPerDay = plainTownCoinPerMinute(townTerrainModifiers("GRASS", false).goldMultiplier, 1) * PER_DAY;
    const gain = (bonus: number): number => Math.round(100 + plainPerDay * bonus) - 100;
    const own = (bonus: number): string => `Town coin 100 → ${100 + gain(bonus)}/day (+${gain(bonus)})`;
    const told = (tiles: Tile[]): string => plotBuildEffectText({ domainIds: [], tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])) }, tiles[0]!, "TRADE_NEXUS", 1);
    expect(told([at(5), ...road(6, 7), at(8)])).toBe(`${own(0.5)} · 2 linked towns: +${2 * gain(0.5)} coin/day`);
    // Scholastic Exchanges adds 0.2 to every step, as in the simulation.
    const linked = [at(5), ...road(6, 7), at(8)];
    const upgraded = { domainIds: ["schools"], domainCatalog: [{ id: "schools", effects: { connectedTownStepBonusAdd: 0.2 } }, { id: "other", effects: { connectedTownStepBonusAdd: 9 } }] as never, tiles: new Map(linked.map((tile) => [`${tile.x},${tile.y}`, tile])) };
    expect(plotBuildEffectText(upgraded, linked[0]!, "TRADE_NEXUS", 1)).toBe(`${own(0.7)} · 2 linked towns: +${2 * gain(0.7)} coin/day`);
    // The middle town ends the road: it links to both, they only to it.
    expect(told([at(5), ...road(6), at(7), ...road(8), at(9)])).toBe(`${own(0.5)} · 2 linked towns: +${gain(0.5) + gain(0.9)} coin/day`);
    expect(told([at(5), ...road(6, 7), at(8, { isFed: false })])).toBe(`${own(0.5)} · 2 linked towns: +${gain(0.5)} coin/day`);
    expect(told([at(5), ...road(6), { ...road(7)[0]!, ownershipState: "FRONTIER" }, at(8)])).toBe("No other town linked by garrisoned land: no extra coin yet");
    expect(told([at(5, { connectedTownCount: 1, connectedTownBonus: 0.5 }), ...road(6, 7), at(8)])).toBe("A Trade Nexus already serves this town: no extra coin");
    // In gain green, "no extra coin" read as good news (fast playtest run 12, pt-grandparent).
    expect(plotEffectIsWarning(told([at(5), ...road(6)]))).toBe(true);
    expect(plotEffectIsWarning(told([at(5), ...road(6, 7), at(8)]))).toBe(false);
  });
});
