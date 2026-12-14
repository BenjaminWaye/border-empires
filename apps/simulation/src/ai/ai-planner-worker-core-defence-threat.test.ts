import { describe, expect, it } from "vitest";

import { createAiPlannerWorkerCore } from "./ai-planner-worker-core.js";
import type { PlannerPlayerView, PlannerTileView, PlannerWorldView } from "./planner-world-view.js";

// Wiring cover: the threat is computed on the main thread and must survive the
// hop into the planner worker's input, or the AI never fortifies (PR #3315 review).
const tile = (over: Partial<PlannerTileView> & { x: number; y: number }): PlannerTileView => ({ terrain: "LAND", ...over });

const planFor = (defenceThreat: PlannerPlayerView["defenceThreat"]): { type?: string; payloadJson?: string } | undefined => {
  const tiles: PlannerTileView[] = [
    tile({ x: 8, y: 8, ownerId: "ai-1", ownershipState: "SETTLED", town: { populationTier: "TOWN" } }),
    tile({ x: 9, y: 8, ownerId: "human-1", ownershipState: "SETTLED" }),
    tile({ x: 8, y: 9, ownerId: "human-1", ownershipState: "SETTLED" })
  ];
  const player: PlannerPlayerView = {
    id: "ai-1",
    points: 5_000,
    manpower: 1_000,
    manpowerCapacity: 12_330,
    hasActiveLock: false,
    tileCollectionVersion: 1,
    topologyVersion: 1,
    topologyDirtyTileKeys: [],
    territoryTileKeys: ["8,8"],
    reachTileKeys: ["8,8", "9,8", "8,9"],
    frontierTileKeys: [],
    hotFrontierTileKeys: [],
    strategicFrontierTileKeys: [],
    buildCandidateTileKeys: ["8,8"],
    pendingSettlementTileKeys: [],
    townTileKeys: ["8,8"],
    activeDevelopmentProcessCount: 0,
    settledTileCount: 1,
    townCount: 1,
    ownedTileCount: 1,
    frontierTileCount: 0,
    slotSupplyByResource: { FOOD: 4 },
    slotDemandByResource: { FOOD: 1 },
    ...(defenceThreat ? { defenceThreat } : {})
  };
  const worldView: PlannerWorldView = { tiles, players: [player] };
  const posted: Record<string, unknown>[] = [];
  const core = createAiPlannerWorkerCore((msg) => posted.push(msg));
  core.handleMessage({ type: "init", worldView });
  core.handleMessage({ type: "plan", playerId: "ai-1", clientSeq: 1, issuedAt: Date.now(), skipPreplan: true });
  return posted.find((m) => m.type === "command")?.command as { type?: string; payloadJson?: string } | undefined;
};

describe("planner worker — defence threat wiring", () => {
  it("fortifies against the House named in the exported threat", () => {
    expect(planFor({ threatened: true, threatPlayerIds: ["human-1"] })?.payloadJson).toBe(JSON.stringify({ x: 8, y: 8, structureType: "PALISADE" }));
  });

  it("does not build a Palisade without a threat", () => {
    expect(planFor(undefined)?.payloadJson ?? "").not.toContain("PALISADE");
  });
});
