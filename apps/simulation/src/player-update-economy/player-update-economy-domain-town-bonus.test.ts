import { describe, expect, it } from "vitest";
import { plainTownCoinPerMinute, type DomainPlayer, type DomainTileState } from "@border-empires/game-domain";
import { DOMAIN_TOWN_BONUS_LABEL, buildPlayerUpdateEconomySnapshot, townGoldPerMinuteForPlayer } from "./player-update-economy.js";
import { applyTileToPlayerSummary, createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";

// First-15 playtest round 4 (pt-optimiser): the Towns list's coin/day never matched the Economy panel's "Towns" line.
// The town-coin domains (townGoldOutputMult: Provincial Governors, Treasury State, ...) were folded into the "Towns"
// line but never into the per-town rate the Towns list shows. "Towns" is now the sum of the per-town rates, and the
// domain share is its own line, so the two screens add up. The total income is unchanged.
const makePlayer = (domainIds: string[] = []): DomainPlayer => ({
  id: "player-1",
  isAi: false,
  points: 0,
  manpower: 0,
  techIds: new Set<string>(),
  domainIds: new Set(domainIds),
  allies: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  strategicResources: { FOOD: 10 }
});

const townTile: DomainTileState = { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN", name: "T" } };
const tiles = new Map<string, DomainTileState>([
  ["10,10", townTile],
  // A town makes coin once it has a working coin building.
  ["11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "MANUFACTORY", status: "active" } }]
]);
const summary = () => {
  const result = createEmptyPlayerRuntimeSummary();
  for (const [tileKey, tile] of tiles) applyTileToPlayerSummary(result, tileKey, tile);
  return result;
};
const goldSource = (economy: ReturnType<typeof buildPlayerUpdateEconomySnapshot>, label: string): number =>
  economy.economyBreakdown.GOLD.sources.find((source) => source.label === label)?.amountPerMinute ?? 0;

describe("Economy Towns line agrees with the per-town coin rates", () => {
  it("shows a town-coin domain as its own line, keeping Towns equal to the town's own rate", () => {
    const boosted = makePlayer(["provincial-governors"]); // townGoldOutputMult: 1.25
    const economy = buildPlayerUpdateEconomySnapshot(boosted, summary(), tiles);
    const townRate = townGoldPerMinuteForPlayer(boosted, townTile, townTile.town!, tiles, new Set(["10,10"]));
    expect(townRate).toBeGreaterThan(0);
    expect(goldSource(economy, "Towns")).toBeCloseTo(townRate, 6);
    expect(goldSource(economy, DOMAIN_TOWN_BONUS_LABEL)).toBeCloseTo(plainTownCoinPerMinute(1, 1) * 0.25, 6) // measured on the plain coin;
    const unboosted = buildPlayerUpdateEconomySnapshot(makePlayer(), summary(), tiles);
    expect(economy.incomePerMinute).toBeCloseTo(unboosted.incomePerMinute + plainTownCoinPerMinute(1, 1) * 0.25, 5);
  });

  it("adds no domain line without a town-coin domain", () => {
    const economy = buildPlayerUpdateEconomySnapshot(makePlayer(), summary(), tiles);
    expect(economy.economyBreakdown.GOLD.sources.map((source) => source.label)).not.toContain(DOMAIN_TOWN_BONUS_LABEL);
  });
});
