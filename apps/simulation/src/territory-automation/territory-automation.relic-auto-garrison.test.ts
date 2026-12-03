import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";

import { SimulationRuntime } from "../runtime/runtime.js";

// Staging season-49: every AI-held relic sat FRONTIER inside its owner's reach
// for a day, because auto-settle only took towns, docks, resources and
// town-support tiles, and the AI has no Garrison decision of its own. A relic
// that never garrisons never operates and never gives off its aether wake.
const ai = (id: string) => ({
  id,
  isAi: true,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }
});

/** A settled TOWN three tiles east of (x, y): its reach covers (x, y), its support ring (radius 1) does not. */
const reachTownEastOf = (x: number, y: number): DomainTileState[] => [
  { x: x + 1, y, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" },
  { x: x + 2, y, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" },
  { x: x + 3, y, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN" } }
];

describe("auto-settle garrisons captured relics in reach", () => {
  it("starts a garrison on a live relic in reach, but not on a depleted or out-of-reach one", async () => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([["ai-1", ai("ai-1")]]),
      seedTiles: new Map(),
      initialState: {
        tiles: [
          ...reachTownEastOf(30, 30),
          { x: 30, y: 30, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 } },
          ...reachTownEastOf(60, 60),
          { x: 60, y: 60, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "BASTION_FRAME", relicVersion: 1, remainingUses: 0 } },
          { x: 120, y: 120, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "FOUNDRY_HEART", relicVersion: 1 } }
        ],
        activeLocks: []
      }
    });

    await runtime.tickTerritoryAutomation(1_000);

    expect(runtime.exportState().pendingSettlements.map((settlement) => settlement.tileKey)).toEqual(["30,30"]);
  });
});
