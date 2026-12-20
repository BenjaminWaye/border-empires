// Playtest Run 7: the sim charged 25% less with a Census Hall, but the upgrade button quoted the full price,
// and the button said "Metropolis" where every other label says "Monumental City".
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townGrowthAndPlotActions, townGrowthUpgradeLabel } from "../client-tile-action-logic/client-tile-action-town-growth.js";
import { townGrowthUpgradeQuote } from "./client-town-growth-quote.js";

const town = (tier: NonNullable<Tile["town"]>["populationTier"], population: number): Tile =>
  ({ x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Aelwatch", type: "MARKET", populationTier: tier, population } }) as Tile;

const hall = (status: "active" | "under_construction"): Tile =>
  ({ x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "CENSUS_HALL", status } }) as Tile;

const tilesWith = (...tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));

describe("town tier upgrade quote", () => {
  it("quotes the Census Hall discount the sim charges", () => {
    const t = town("TOWN", 150_000);
    expect(townGrowthUpgradeQuote(tilesWith(t, hall("active")), t, "me")?.goldCost).toBe(30);
  });

  it("charges the full price without an active Census Hall", () => {
    const t = town("TOWN", 150_000);
    expect(townGrowthUpgradeQuote(tilesWith(t), t, "me")?.goldCost).toBe(40);
    expect(townGrowthUpgradeQuote(tilesWith(t, hall("under_construction")), t, "me")?.goldCost).toBe(40);
  });

  it("puts the discounted price on the upgrade button", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 1_000;
    state.resourceSlots.supply.FOOD = 1;
    const t = town("TOWN", 150_000);
    for (const [key, tile] of tilesWith(t, hall("active"))) state.tiles.set(key, tile);
    const grow = townGrowthAndPlotActions(state, t).find((a) => a.id === "grow_town_to_city");
    expect(grow?.cost).toBe("30 coin + 1 FOOD slot");
  });
});

describe("town tier upgrade label", () => {
  it("names both tiers with the display labels", () => {
    expect(townGrowthUpgradeLabel("TOWN")).toBe("Upgrade Settlement to Town");
    expect(townGrowthUpgradeLabel("CITY")).toBe("Upgrade Town to City");
    expect(townGrowthUpgradeLabel("GREAT_CITY")).toBe("Upgrade City to Great City");
    expect(townGrowthUpgradeLabel("METROPOLIS")).toBe("Upgrade Great City to Monumental City");
  });
});
