import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { buildPlayerUpdateEconomySnapshot } from "./player-update-economy.js";
import { applyTileToPlayerSummary, createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";

const player: DomainPlayer = {
  id: "p", isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 }, strategicResources: { FOOD: 10 }
};
const land = (x: number, extra: Partial<DomainTileState> = {}): DomainTileState => ({ x, y: 10, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", ...extra });
type Tier = NonNullable<DomainTileState["town"]>["populationTier"];
const town = (x: number, populationTier: Tier = "TOWN"): DomainTileState => land(x, { town: { type: "MARKET", populationTier, name: `T${x}` } });
const building = (type: "MANUFACTORY" | "TRADE_NEXUS", status: "active" | "under_construction" = "active"): Partial<DomainTileState> => ({ economicStructure: { ownerId: "p", type, status } });
const perDay = (list: DomainTileState[]) => {
  const tiles = new Map(list.map((tile) => [`${tile.x},${tile.y}`, tile]));
  const summary = createEmptyPlayerRuntimeSummary();
  for (const [key, tile] of tiles) applyTileToPlayerSummary(summary, key, tile);
  const snapshot = buildPlayerUpdateEconomySnapshot(player, summary, tiles);
  return { income: snapshot.incomePerMinute * 1440, townUpkeep: (snapshot.economyBreakdown.GOLD.sinks.find((bucket) => bucket.label === "Town upkeep")?.amountPerMinute ?? 0) * 1440, sinks: snapshot.economyBreakdown.GOLD.sinks };
};
// A dock pays the House something for the upkeep to come out of.
const docks = Array.from({ length: 12 }, (_, n) => land(100 + n * 2, { dockId: `d${n}` }));

describe("every town costs coin, and earns from its first coin building", () => {
  it("earns nothing and costs 2 a day before it has one", () => {
    const base = perDay(docks);
    const bare = perDay([...docks, town(10), land(11)]);
    expect(bare.income).toBeCloseTo(base.income, 2);
    expect(bare.townUpkeep).toBeCloseTo(2, 3);
    expect(bare.sinks.find((bucket) => bucket.label === "Town upkeep")?.count).toBe(1);
  });

  it("costs 2, 6, 18 and 36 a day by size", () => {
    const rich = Array.from({ length: 60 }, (_, n) => land(200 + n * 2, { dockId: `r${n}` }));
    for (const [tier, cost] of [["TOWN", 2], ["CITY", 6], ["GREAT_CITY", 18], ["METROPOLIS", 36]] as const) {
      expect(perDay([...rich, town(10, tier), land(11)]).townUpkeep, tier).toBeCloseTo(cost, 3);
    }
  });

  it("earns, and still costs its upkeep, once a Manufactory or a Trade Nexus works there", () => {
    for (const type of ["MANUFACTORY", "TRADE_NEXUS"] as const) {
      const done = perDay([...docks, town(10), land(11, building(type))]);
      expect(done.income).toBeGreaterThan(perDay(docks).income + 1);
      expect(done.townUpkeep).toBeCloseTo(2, 3);
    }
  });

  it("never takes more than half of what the House earns", () => {
    const poor = perDay([docks[0]!, town(10), land(11), town(30), land(31)]);
    expect(poor.townUpkeep).toBeCloseTo(Math.min(4, poor.income / 2), 2);
    expect(perDay([town(10), land(11)]).townUpkeep).toBe(0);
  });
});
