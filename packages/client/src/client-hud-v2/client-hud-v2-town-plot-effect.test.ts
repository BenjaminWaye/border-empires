// Playtest 2026-12-25: "I don't get to see how this will affect the town's stats" -- the plot pick showed what
// Manufactories cost, never what they do to the town's coin.
import { buildEffectsHtml } from "./client-hud-v2-build-effects.js";
import { describe, expect, it } from "vitest";
import { MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN, manufactoryGoldProductionMultiplier, townModifierTotalsFromCounts } from "@border-empires/game-domain";
import { TOWN_FOCUS_MULTIPLIERS } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { buildNoGainText, coinPerMinuteWithManufactories, plotBuildEffectText, plotEffectIsWarning } from "./client-hud-v2-town-plot-effect.js";

type Town = NonNullable<Tile["town"]>;
const PER_DAY = 1_440;
const town = (extra: Partial<Town> = {}): Town => ({
  name: "Aurispire", type: "FARMING", terrainProfile: "GRASS", coastal: false, populationTier: "METROPOLIS",
  population: 10_000_000, maxPopulation: 20_000_000, baseGoldPerMinute: 0, goldPerMinute: 0, supportCurrent: 0, supportMax: 24,
  isFed: true, connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false, manufactoryCount: 0,
  hasIncubationEngine: false, incubationEngineActive: false, ...extra
}) as Town;
const hub = (extra: Partial<Town> = {}, tile: Partial<Tile> = {}): Tile =>
  ({ x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: town(extra), ...tile });

/** The server's formula (townGoldPerMinuteForPlayer), with `base` standing for everything Manufactories multiply. */
const serverCoin = (base: number, copies: number, opts: { clearingHouse?: boolean; uplift?: number; focus?: number; sellOff?: number } = {}): number =>
  (opts.focus ?? 1) * (base * manufactoryGoldProductionMultiplier(copies, opts.clearingHouse ?? false, opts.uplift ?? 1) + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * copies + (opts.sellOff ?? 0));

describe("town plot pick effect", () => {
  it("projects the coin the server will compute once the Manufactories stand", () => {
    const plain = town({ manufactoryCount: 9, hasManufactory: true, goldPerMinute: serverCoin(0.1, 9) });
    expect(coinPerMinuteWithManufactories(plain, 3, 1)).toBeCloseTo(serverCoin(0.1, 12), 9);

    const sellOff = 16 / PER_DAY;
    const opts = { clearingHouse: true, uplift: 1.2, focus: TOWN_FOCUS_MULTIPLIERS.COMMERCE.coin, sellOff };
    const full = town({
      manufactoryCount: 2, hasManufactory: true, clearingHouseActive: true, focus: "COMMERCE", goldPerMinute: serverCoin(0.1, 2, opts),
      // Two works selling off their slot, as the server lists them: their coin is not multiplied.
      townModifierTotals: townModifierTotalsFromCounts({ UMBRITE_WORKS: 2 })
    });
    expect(coinPerMinuteWithManufactories(full, 4, 1.2)).toBeCloseTo(serverCoin(0.1, 6, opts), 9);
  });

  it("states the town's coin before and after, per day", () => {
    // 100 coin/day base: each Manufactory adds 10% of it and a flat 8.
    const tile = hub({ goldPerMinute: 100 / PER_DAY });
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 1)).toBe("Town coin 100 → 118/day (+18)");
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 3)).toBe("Town coin 100 → 154/day (+54)");
  });

  it("adds the gain to a dock town's own total", () => {
    const tile = hub({ goldPerMinute: 100 / PER_DAY }, { dockId: "d1", yieldRate: { goldPerMinute: 150 / PER_DAY } });
    expect(plotBuildEffectText({ domainIds: [] }, tile, "MANUFACTORY", 1)).toBe("Town coin 150 → 168/day (+18)");
  });

  it("promises no coin from an unfed town, and only the building's own figures while the town's coin is unknown", () => {
    expect(plotBuildEffectText({ domainIds: [] }, hub({ isFed: false }), "MANUFACTORY", 3)).toBe("No coin from this town until it is fed");
    const unknown = hub();
    delete (unknown.town as Partial<Town>).goldPerMinute;
    expect(plotBuildEffectText({ domainIds: [] }, unknown, "MANUFACTORY", 3)).toBe("Coin +24 · Coin production +30%");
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
    const told = (tiles: Tile[]): string => plotBuildEffectText({ domainIds: [], tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])) }, tiles[0]!, "TRADE_NEXUS", 1);
    expect(told([at(5), ...road(6, 7), at(8)])).toBe("Town coin 100 → 150/day (+50) · 2 linked towns: +100 coin/day");
    // Scholastic Exchanges adds 0.2 to every step, as in the simulation.
    const linked = [at(5), ...road(6, 7), at(8)];
    const upgraded = { domainIds: ["schools"], domainCatalog: [{ id: "schools", effects: { connectedTownStepBonusAdd: 0.2 } }, { id: "other", effects: { connectedTownStepBonusAdd: 9 } }] as never, tiles: new Map(linked.map((tile) => [`${tile.x},${tile.y}`, tile])) };
    expect(plotBuildEffectText(upgraded, linked[0]!, "TRADE_NEXUS", 1)).toBe("Town coin 100 → 170/day (+70) · 2 linked towns: +140 coin/day");
    // The middle town ends the road: it links to both, they only to it.
    expect(told([at(5), ...road(6), at(7), ...road(8), at(9)])).toBe("Town coin 100 → 150/day (+50) · 2 linked towns: +140 coin/day");
    expect(told([at(5), ...road(6, 7), at(8, { isFed: false })])).toBe("Town coin 100 → 150/day (+50) · 2 linked towns: +50 coin/day");
    expect(told([at(5), ...road(6), { ...road(7)[0]!, ownershipState: "FRONTIER" }, at(8)])).toBe("No other town linked by garrisoned land: no extra coin yet");
    expect(told([at(5, { connectedTownCount: 1, connectedTownBonus: 0.5 }), ...road(6, 7), at(8)])).toBe("A Trade Nexus already serves this town: no extra coin");
    // In gain green, "no extra coin" read as good news (fast playtest run 12, pt-grandparent).
    expect(plotEffectIsWarning(told([at(5), ...road(6)]))).toBe(true);
    expect(plotEffectIsWarning(told([at(5), ...road(6, 7), at(8)]))).toBe(false);
  });
});
