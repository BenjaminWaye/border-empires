import { describe, expect, it } from "vitest";
import { terrainAdjustedTownManpower } from "@border-empires/shared";
import type { Tile, TileMenuView } from "../client-types.js";
import { townScreenRegions } from "./client-hud-v2-town.js";
import { biotaLoss, upgradeBiotaWarning } from "./client-hud-v2-town-biota-fix.js";

const fmt = (v: number): string => Math.round(v).toLocaleString("en-US");
const cap = (tier: "TOWN" | "CITY" | "GREAT_CITY"): number => terrainAdjustedTownManpower(tier, undefined, false).cap;

// Playtest 2026-12-11: a City ready to upgrade only said "Will be Unruly: needs luxury biota (0 of 3)", with the
// upgrade as the screen's one gold button and nothing saying what to do or what the upgrade would really give.
describe("HUD v2 town screen biota fix", () => {
  it("counts the manpower cap and Coin a short town is missing", () => {
    const loss = biotaLoss({ tier: "CITY", profile: undefined, coastal: false, supply: { received: 0, needed: 1 }, coinPerDay: 1000 });
    expect(loss.manpowerCap).toBeCloseTo(cap("CITY") - cap("TOWN"));
    expect(loss.coinPerDay).toBeGreaterThan(0);
    expect(biotaLoss({ tier: "CITY", profile: undefined, coastal: false, supply: { received: 0, needed: 1 }, coinPerDay: 0 }).coinPerDay).toBe(0);
  });

  it("says what an upgrade into Unruly would give, in numbers", () => {
    const text = upgradeBiotaWarning({ tier: "CITY", profile: undefined, coastal: false, supply: undefined, coinPerDay: 1000 }, "GREAT_CITY", { received: 0, needed: 3 });
    expect(text).toContain("Will be Unruly: 0 of 3 luxury biota. As a Great City it gives ");
    expect(text).toContain(`+${fmt(cap("TOWN"))} manpower cap (not +${fmt(cap("GREAT_CITY"))})`);
    expect(text).toMatch(/and [\d,]+ Coin\/day \(not [\d,]+\) until supplied$/);
  });

  it("makes the biota fix the primary button over an upgrade that would turn the town Unruly", () => {
    const grow = { id: "grow_city_to_great_city", label: "Upgrade City to Great City", cost: "80 coin + 1 FOOD slot", warning: "Will be Unruly: needs luxury biota (0 of 3)" };
    const view = { title: "Vesperspire", actions: [grow], buildings: [] } as unknown as TileMenuView;
    const city = {
      x: 0, y: 300, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
      town: { name: "Vesperspire", type: "MARKET", goldPerMinute: 5, isFed: true, population: 1_498_018, maxPopulation: 3_000_000, populationTier: "CITY", connectedTownCount: 0, connectedTownBonus: 0 }
    } as unknown as Tile;
    const left = townScreenRegions({
      town: city, focus: city, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined,
      biotaSteps: [{ kind: "vivarium", researched: true, lead: true, plots: "open" }],
      upgradeBiota: { target: "GREAT_CITY", shortfall: { received: 0, needed: 3 } }
    }).left;
    expect(left).toContain('class="v2s-btn v2t-grow"');
    expect(left).not.toContain("v2s-btn-primary v2t-grow");
    expect(left).toContain("Will be Unruly: 0 of 3 luxury biota. As a Great City");
    expect(left).toContain('data-v2-biota-build="build_vivarium">Build Vivarium</button>');
  });
});
