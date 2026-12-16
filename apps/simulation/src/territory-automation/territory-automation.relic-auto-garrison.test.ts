import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";

import { SimulationRuntime } from "../runtime/runtime.js";

// Staging season-49: every AI-held relic sat FRONTIER inside its owner's reach
// for a day, because auto-settle only took towns, docks, resources and
// town-support tiles, and the AI has no Garrison decision of its own. A relic
// that never garrisons never operates and never gives off its aether wake.
const actor = (id: string, isAi: boolean) => ({
  id,
  isAi,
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
const reachTownEastOf = (x: number, y: number, ownerId = "ai-1"): DomainTileState[] => [
  { x: x + 1, y, terrain: "LAND", ownerId, ownershipState: "SETTLED" },
  { x: x + 2, y, terrain: "LAND", ownerId, ownershipState: "SETTLED" },
  { x: x + 3, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN" } }
];

const pendingAfterTick = async (playerId: string, isAi: boolean, tiles: DomainTileState[]): Promise<string[]> => {
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([[playerId, actor(playerId, isAi)]]),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  await runtime.tickTerritoryAutomation(1_000);
  return runtime.exportState().pendingSettlements.map((settlement) => settlement.tileKey);
};

describe("auto-settle garrisons captured relics", () => {
  // Owner rule 2026-12-15: a relic makes its own reach, so an out-of-reach live relic garrisons too.
  it("starts a garrison on an AI House's live relic in or out of reach, but not on a depleted one", async () => {
    expect((await pendingAfterTick("ai-1", true, [
      ...reachTownEastOf(30, 30),
      { x: 30, y: 30, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 } },
      ...reachTownEastOf(60, 60),
      { x: 60, y: 60, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "BASTION_FRAME", relicVersion: 1, remainingUses: 0 } },
      { x: 120, y: 120, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "FOUNDRY_HEART", relicVersion: 1 } }
    ])).sort()).toEqual(["120,120", "30,30"]);
  });

  it("leaves a human's relic to be garrisoned by hand (no reach-only auto-garrison for humans)", async () => {
    expect(await pendingAfterTick("human-1", false, [
      ...reachTownEastOf(30, 30, "human-1"),
      { x: 30, y: 30, terrain: "LAND", ownerId: "human-1", ownershipState: "FRONTIER", naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 } }
    ])).toEqual([]);
  });

  it("still garrisons a depleted relic that sits in a grown town's support ring, like any ring tile", async () => {
    expect(await pendingAfterTick("ai-1", true, [
      { x: 31, y: 30, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN" } },
      { x: 30, y: 30, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER", naturalWonder: { type: "BASTION_FRAME", relicVersion: 1, remainingUses: 0 } }
    ])).toEqual(["30,30"]);
  });
});
