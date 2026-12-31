import { describe, expect, it } from "vitest";

import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN, manufactoryGoldProductionMultiplier, plainTownCoinPerMinute } from "@border-empires/game-domain";

import { buildPlayerUpdateEconomySnapshot, hasSupportedStructure, refreshTownEconomyFields, supportSummaryForTown, townGoldPerMinuteForPlayer } from "./player-update-economy.js";
import { createEmptyPlayerRuntimeSummary, applyTileToPlayerSummary, type PlayerRuntimeSummary } from "../player-runtime-summary.js";

const makePlayer = (): DomainPlayer => ({
  id: "player-1",
  isAi: false,
  points: 0,
  manpower: 0,
  techIds: new Set<string>(),
  allies: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  strategicResources: { FOOD: 10 }
});

const manufactoryTile = (ownerId: string, x: number, y: number): DomainTileState => ({
  x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", economicStructure: { ownerId, type: "MANUFACTORY", status: "active" }
});

const summaryForTiles = (tiles: ReadonlyMap<string, DomainTileState>) => {
  const summary = createEmptyPlayerRuntimeSummary();
  for (const [tileKey, tile] of tiles) applyTileToPlayerSummary(summary, tileKey, tile);
  return summary;
};

describe("buildPlayerUpdateEconomySnapshot", () => {
  it("assigns a shared support tile to one town for support and structure effects", () => {
    const player = makePlayer();
    const westTown: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: { type: "MARKET", populationTier: "TOWN", name: "West" }
    };
    const eastTown: DomainTileState = {
      x: 12,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: { type: "MARKET", populationTier: "TOWN", name: "East" }
    };
    const sharedSupport: DomainTileState = {
      x: 11,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      economicStructure: { ownerId: player.id, type: "MANUFACTORY", status: "active" }
    };
    const tiles = new Map<string, DomainTileState>([
      ["10,10", westTown],
      ["11,10", sharedSupport],
      ["12,10", eastTown]
    ]);

    expect(supportSummaryForTown(player.id, westTown, tiles)).toEqual({ supportCurrent: 1, supportMax: 1, innerCurrent: 1, innerMax: 1 });
    expect(supportSummaryForTown(player.id, eastTown, tiles)).toEqual({ supportCurrent: 0, supportMax: 0, innerCurrent: 0, innerMax: 0 });
    expect(hasSupportedStructure(player.id, westTown, "MANUFACTORY", tiles)).toBe(true);
    expect(hasSupportedStructure(player.id, eastTown, "MANUFACTORY", tiles)).toBe(false);
  });

  it("adds connected dock route income when both dock endpoints are settled by the player", () => {
    const player = makePlayer();
    const tiles = new Map<string, DomainTileState>([
      ["10,10", { x: 10, y: 10, terrain: "LAND", ownerId: player.id, ownershipState: "SETTLED", dockId: "dock-a" }],
      ["50,50", { x: 50, y: 50, terrain: "LAND", ownerId: player.id, ownershipState: "SETTLED", dockId: "dock-b" }]
    ]);

    const economy = buildPlayerUpdateEconomySnapshot(player, summaryForTiles(tiles), tiles, {
      dockLinksByDockTileKey: new Map([
        ["10,10", ["50,50"]],
        ["50,50", ["10,10"]]
      ])
    });

    // 1.5 was the pre-gold-rescope figure; DOCK_INCOME_PER_MIN is now cut
    // 288x, with each dock's
    // contribution rounded to 6dp as it's accumulated into the bucket.
    expect(economy.incomePerMinute).toBe(0.005208);
    expect(economy.economyBreakdown.GOLD.sources).toContainEqual(
      expect.objectContaining({ label: "Docks", amountPerMinute: 0.005208, count: 2 })
    );
  });

  it("derives connected town bonus when the rewrite town state has no stored bonus", () => {
    const player = makePlayer();
    const tiles = new Map<string, DomainTileState>([
      [
        "10,10",
        {
          x: 10,
          y: 10,
          terrain: "LAND",
          ownerId: player.id,
          ownershipState: "SETTLED",
          town: { type: "FARMING", populationTier: "TOWN", name: "One" }
        }
      ],
      [
        "11,10",
        {
          x: 11,
          y: 10,
          terrain: "LAND",
          ownerId: player.id,
          ownershipState: "SETTLED",
          town: { type: "MARKET", populationTier: "TOWN", name: "Two" }
        }
      ],
      [
        "10,9",
        {
          x: 10,
          y: 9,
          terrain: "LAND",
          ownerId: player.id,
          ownershipState: "SETTLED",
          economicStructure: { ownerId: player.id, type: "TRADE_NEXUS", status: "active" }
        }
      ]
    ]);

    const economy = buildPlayerUpdateEconomySnapshot(player, summaryForTiles(tiles), tiles);

    // Only the town whose plot holds the Nexus has a coin building; the other makes no coin of its own yet.
    expect(economy.incomePerMinute).toBe(0.010417);
    expect(economy.economyBreakdown.GOLD.sources).toContainEqual(
      expect.objectContaining({ label: "Towns", amountPerMinute: 0.010417 })
    );
  });

  it("applies first-three-town gold output domains only to the first three settled towns by ownership order", () => {
    const player = makePlayer();
    player.techIds.add("trade");
    player.domainIds = new Set<string>(["mercantile-charter"]);
    const tiles = new Map<string, DomainTileState>();
    for (const [x, name, populationTier] of [
      [10, "One"],
      [20, "Two"],
      [30, "Three"],
      [0, "Four", "METROPOLIS"]
    ] as const) {
      const tile: DomainTileState = {
        x,
        y: 10,
        terrain: "LAND",
        ownerId: player.id,
        ownershipState: "SETTLED",
        town: { type: "FARMING", populationTier: populationTier ?? "TOWN", name }
      };
      tiles.set(`${x},10`, tile);
      tiles.set(`${x + 1},10`, manufactoryTile(player.id, x + 1, 10)); // a town makes coin once it has a coin building
    }
    const summary: PlayerRuntimeSummary = {
      ...createEmptyPlayerRuntimeSummary(),
      territoryTileKeys: new Set(["0,10", "10,10", "20,10", "30,10"]),
      settledTileCount: 4,
      townCount: 4,
      ownedTownTierByTile: new Map([
        ["10,10", "TOWN"],
        ["20,10", "TOWN"],
        ["30,10", "TOWN"],
        ["0,10", "METROPOLIS"]
      ])
    };

    const economy = buildPlayerUpdateEconomySnapshot(player, summary, tiles);

    // 13.2: three towns with the first-three bonus and a Monumental City (x2.1) without it; each town's Manufactory adds
    // 10% of its plain coin and its flat share.
    const expected = (13.2 + 4 * 2 * 0.1) / 288 + 4 * MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN;
    expect(economy.incomePerMinute).toBeCloseTo(expected, 5);
    expect(economy.economyBreakdown.GOLD.sources).toContainEqual(
      expect.objectContaining({ label: "Towns", amountPerMinute: expect.closeTo(expected, 5), count: 4 })
    );
  });

  it("an active Hydrogarden on a FARM tile adds no strategicProductionPerMinute.FOOD (slot-based, not yield-based)", () => {
    // FOOD joined TITANIUM/CRYSTAL/UMBRITE as slot-based (§5.4) — a Hydrogarden's
    // real effect now is boosting FOOD *slot supply* (structure-slots.ts),
    // a separate mechanism this snapshot doesn't compute.
    const player = makePlayer();
    const farmTile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      resource: "FARM",
      economicStructure: { ownerId: player.id, type: "HYDROGARDEN", status: "active" }
    };
    const tiles = new Map<string, DomainTileState>([["10,10", farmTile]]);

    const withHydrogarden = buildPlayerUpdateEconomySnapshot(player, summaryForTiles(tiles), tiles);

    expect(withHydrogarden.strategicProductionPerMinute.FOOD).toBe(0);
    expect(withHydrogarden.economyBreakdown.FOOD.sources).not.toContainEqual(
      expect.objectContaining({ label: "Hydrogarden", resourceKey: "FOOD" })
    );
  });

  it("regression: Hydrogarden gives no food bonus on FISH tiles", () => {
    const player = makePlayer();
    const fishTile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      resource: "FISH",
      economicStructure: { ownerId: player.id, type: "HYDROGARDEN", status: "active" }
    };
    const tiles = new Map<string, DomainTileState>([["10,10", fishTile]]);

    const economy = buildPlayerUpdateEconomySnapshot(player, summaryForTiles(tiles), tiles);

    expect(economy.economyBreakdown.FOOD.sources).not.toContainEqual(
      expect.objectContaining({ label: "Hydrogarden" })
    );
  });

  // Replenishment update (docs/replenishment-update-plan.md D4): gold has no
  // storage cap any more, so goldCapIncomePerMinute — a separate,
  // cap-only-facing accumulator — was retired outright rather than kept in
  // sync with incomePerMinute. The domains that used to carry
  // townGoldCapMult/dockGoldCapMult (Provincial Governors, Treasury State,
  // Enduring Realm, Golden Hegemony) now carry townGoldOutputMult/
  // dockGoldOutputMult instead, which boost real income and so are covered
  // by the ordinary incomePerMinute assertions below.

  it("townGoldOutputMult boosts a non-settlement town's real gold income", () => {
    const base = makePlayer();
    const boosted = makePlayer();
    boosted.domainIds = new Set(["provincial-governors"]); // townGoldOutputMult: 1.25
    const tiles = new Map<string, DomainTileState>([
      ["10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN", name: "T" } }]
    ]);
    const baseEconomy = buildPlayerUpdateEconomySnapshot(base, summaryForTiles(tiles), tiles);
    const boostedEconomy = buildPlayerUpdateEconomySnapshot(boosted, summaryForTiles(tiles), tiles);
    expect(boostedEconomy.incomePerMinute).toBeCloseTo(baseEconomy.incomePerMinute * 1.25, 4);
  });

  it("townGoldOutputMult does not apply to settlement income", () => {
    const base = makePlayer();
    const boosted = makePlayer();
    boosted.domainIds = new Set(["provincial-governors"]); // townGoldOutputMult: 1.25
    const tiles = new Map<string, DomainTileState>([
      ["10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT", name: "S" } }]
    ]);
    const baseEconomy = buildPlayerUpdateEconomySnapshot(base, summaryForTiles(tiles), tiles);
    const boostedEconomy = buildPlayerUpdateEconomySnapshot(boosted, summaryForTiles(tiles), tiles);
    expect(boostedEconomy.incomePerMinute).toBeCloseTo(baseEconomy.incomePerMinute, 6);
  });
});

describe("townGoldPerMinuteForPlayer — manufactory stacking", () => {
  // manufactory-stacking task: each active Manufactory in a town's support ring
  // contributes its own +10% (additive), not a single flat +10%/+35% for
  // "any Manufactory present." Builds a town tile with N Manufactory filling its
  // 8-tile support ring (plus enough remaining ring tiles settled to keep
  // supportRatio at 1, isolating the assertion to the manufactory multiplier).
  const buildTownWithManufactory = (manufactoryCount: number) => {
    const player = makePlayer();
    const townTile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: { type: "MARKET", populationTier: "TOWN", name: "Stackville" }
    };
    const ringOffsets = [
      [-1, -1], [0, -1], [1, -1],
      [-1, 0], [1, 0],
      [-1, 1], [0, 1], [1, 1]
    ];
    const tiles = new Map<string, DomainTileState>([["10,10", townTile]]);
    ringOffsets.forEach(([dx, dy], i) => {
      const x = 10 + dx!;
      const y = 10 + dy!;
      const isManufactory = i < manufactoryCount;
      tiles.set(`${x},${y}`, {
        x, y, terrain: "LAND", ownerId: player.id, ownershipState: "SETTLED",
        ...(isManufactory ? { economicStructure: { ownerId: player.id, type: "MANUFACTORY", status: "active" } } : {})
      });
    });
    const fedTownKeys = new Set(["10,10"]);
    return { player, townTile, tiles, fedTownKeys };
  };

  // Both `buildTownWithManufactory` calls being compared here always keep
  // supportMax/supportRatio at 8/8 (every ring tile is settled regardless of
  // whether it holds a Manufactory), so the only thing that differs between them
  // is manufactoryCount — isolating the assertion to the additive per-manufactory
  // stacking rather than a support-ratio side effect.
  const expectedGoldPerMinute = (baseWithNoManufactory: number, manufactoryCount: number, clearingHouseActive = false): number =>
    baseWithNoManufactory * manufactoryGoldProductionMultiplier(manufactoryCount, clearingHouseActive) + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * manufactoryCount;

  it("1 active Manufactory grants +10% town gold production (baseline, must not regress)", () => {
    const { player, townTile } = buildTownWithManufactory(0);
    const baseWithNoManufactory = plainTownCoinPerMinute(1, 1); // with none it makes nothing (townEarnsCoin)
    const { tiles, fedTownKeys } = buildTownWithManufactory(1);
    const withOneManufactory = townGoldPerMinuteForPlayer(player, townTile, townTile.town!, tiles, fedTownKeys);
    expect(withOneManufactory).toBeCloseTo(expectedGoldPerMinute(baseWithNoManufactory, 1), 6);
  });

  it("5 active Manufactories in the support ring each add their share, more where they touch, and are not capped", () => {
    const { player, townTile } = buildTownWithManufactory(0);
    const baseWithNoManufactory = plainTownCoinPerMinute(1, 1); // with none it makes nothing (townEarnsCoin)
    const { tiles, fedTownKeys } = buildTownWithManufactory(5);
    const withFiveManufactory = townGoldPerMinuteForPlayer(player, townTile, townTile.town!, tiles, fedTownKeys);
    expect(withFiveManufactory).toBeCloseTo(expectedGoldPerMinute(baseWithNoManufactory, 7.5), 6);
    // Explicitly rule out the old non-stacking behavior (flat +10% no
    // matter how many Manufactory) regressing back in.
    const oldNonStackingBehavior = expectedGoldPerMinute(baseWithNoManufactory, 1);
    expect(withFiveManufactory).toBeGreaterThan(oldNonStackingBehavior);
  });
});

describe("refreshTownEconomyFields", () => {
  it("re-stamps isFed from the freshly computed fed-key set so wire townJson cannot lie about fed state", () => {
    const player = makePlayer();
    const tile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: {
        type: "FARMING",
        populationTier: "TOWN",
        supportCurrent: 5,
        supportMax: 5,
        // Stale isFed:true — must be overwritten when fedTownKeys says otherwise.
        isFed: true,
        baseGoldPerMinute: 2,
        population: 1000,
        maxPopulation: 25_000,
        connectedTownCount: 0,
        connectedTownBonus: 0,
        hasManufactory: false,
        manufactoryActive: false,
        hasIncubationEngine: false,
        incubationEngineActive: false,
      }
    };
    const tiles = new Map<string, DomainTileState>([["10,10", tile]]);
    const fedTownKeys = new Set<string>(); // tile is NOT fed in the fresh computation

    const refreshed = refreshTownEconomyFields(tile.town!, tile, player, tiles, fedTownKeys);

    expect(refreshed.isFed).toBe(false);
    expect(refreshed.goldPerMinute).toBe(0);
  });

  it("keeps isFed=true when the tile is in the fresh fed-key set", () => {
    const player = makePlayer();
    const tile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: {
        type: "FARMING",
        populationTier: "TOWN",
        supportCurrent: 5,
        supportMax: 5,
        isFed: false, // stale false — should flip to true after restamp
        baseGoldPerMinute: 2,
        population: 1000,
        maxPopulation: 25_000,
        connectedTownCount: 0,
        connectedTownBonus: 0,
        hasManufactory: false,
        manufactoryActive: false,
        hasIncubationEngine: false,
        incubationEngineActive: false,
      }
    };
    const tiles = new Map<string, DomainTileState>([["10,10", tile], ["11,10", manufactoryTile(player.id, 11, 10)]]);
    const fedTownKeys = new Set<string>(["10,10"]);

    const refreshed = refreshTownEconomyFields(tile.town!, tile, player, tiles, fedTownKeys);

    expect(refreshed.isFed).toBe(true);
    expect(refreshed.goldPerMinute).toBeGreaterThan(0);
  });

  it("treats settlements as always fed regardless of fedTownKeys membership", () => {
    const player = makePlayer();
    const tile: DomainTileState = {
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: player.id,
      ownershipState: "SETTLED",
      town: {
        type: "FARMING",
        populationTier: "SETTLEMENT",
        supportCurrent: 0,
        supportMax: 0,
        isFed: false,
        baseGoldPerMinute: 1,
        population: 500,
        maxPopulation: 2500,
        connectedTownCount: 0,
        connectedTownBonus: 0,
        hasManufactory: false,
        manufactoryActive: false,
        hasIncubationEngine: false,
        incubationEngineActive: false,
      }
    };
    const tiles = new Map<string, DomainTileState>([["10,10", tile]]);
    const fedTownKeys = new Set<string>(); // empty — settlement still fed

    const refreshed = refreshTownEconomyFields(tile.town!, tile, player, tiles, fedTownKeys);

    expect(refreshed.isFed).toBe(true);
  });

});

describe("buildPlayerUpdateEconomySnapshot — integrityEconMult", () => {
  const makeSettledTownTile = (x: number, y: number): DomainTileState => ({
    x,
    y,
    terrain: "LAND",
    ownerId: "player-1",
    ownershipState: "SETTLED",
    town: { type: "FARMING", populationTier: "TOWN", name: `Town${x}` }
  });

  const player = makePlayer();

  it("default mult=1 produces identical output to explicit mult=1 (parity)", () => {
    const tiles = new Map<string, DomainTileState>([["10,10", makeSettledTownTile(10, 10)], ["11,10", manufactoryTile("player-1", 11, 10)]]);
    const summary = summaryForTiles(tiles);
    const base = buildPlayerUpdateEconomySnapshot(player, summary, tiles);
    const explicit = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1);
    expect(base.incomePerMinute).toBe(explicit.incomePerMinute);
    expect(base.strategicProductionPerMinute).toEqual(explicit.strategicProductionPerMinute);
  });

  it("high mult scales up incomePerMinute", () => {
    const tiles = new Map<string, DomainTileState>([["10,10", makeSettledTownTile(10, 10)], ["11,10", manufactoryTile("player-1", 11, 10)]]);
    const summary = summaryForTiles(tiles);
    const base = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1);
    const boosted = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1.25);
    expect(boosted.incomePerMinute).toBeGreaterThan(base.incomePerMinute);
  });

  it("mult has nothing left to scale in strategicProductionPerMinute.FOOD (slot-based, not yield-based)", () => {
    // FOOD joined TITANIUM/CRYSTAL/UMBRITE as slot-based (§5.4) — a bare FARM tile
    // no longer produces a mult-scalable FOOD rate at all.
    const farmTile: DomainTileState = {
      x: 11, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FARM"
    };
    const tiles = new Map<string, DomainTileState>([
      ["10,10", makeSettledTownTile(10, 10)],
      ["11,10", farmTile]
    ]);
    const summary = summaryForTiles(tiles);
    const base = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1);
    const boosted = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1.25);
    expect(boosted.strategicProductionPerMinute.FOOD).toBe(0);
    expect(base.strategicProductionPerMinute.FOOD).toBe(0);
  });

  it("low mult (< 1) reduces incomePerMinute", () => {
    const tiles = new Map<string, DomainTileState>([["10,10", makeSettledTownTile(10, 10)], ["11,10", manufactoryTile("player-1", 11, 10)]]);
    const summary = summaryForTiles(tiles);
    const base = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 1);
    const reduced = buildPlayerUpdateEconomySnapshot(player, summary, tiles, undefined, 0.8);
    expect(reduced.incomePerMinute).toBeLessThan(base.incomePerMinute);
  });
});

// Converter mode-flip economy tests live in
// player-update-economy-converter-mode.test.ts (500-line budget extraction).
