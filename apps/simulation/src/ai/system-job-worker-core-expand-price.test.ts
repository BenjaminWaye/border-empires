import { describe, expect, it } from "vitest";
import { expandManpowerCostForFrontierCount } from "@border-empires/shared";
import { createSystemJobWorkerCore } from "./system-job-worker-core.js";
import type { PlannerPlayerView } from "./planner-world-view.js";

// The system-runtime planner gated EXPAND on the flat base price (10) while
// the runtime charges the frontier-scaled price: a House holding 1,000
// frontier tiles (50 per claim) with 30 manpower kept proposing EXPANDs the
// runtime rejected.
const FRONTIER_TILES = 1_000;

const planWith = (manpower: number): Record<string, unknown> | undefined => {
  const posted: Record<string, unknown>[] = [];
  const core = createSystemJobWorkerCore((msg) => posted.push(msg));
  const frontierTileKeys = Array.from({ length: FRONTIER_TILES }, (_, i) => `${i},500`);
  const player = {
    id: "ai-3",
    points: 1_000,
    manpower,
    techIds: [],
    domainIds: [],
    tileCollectionVersion: 1,
    topologyVersion: 1,
    territoryTileKeys: ["10,10"],
    frontierTileKeys
  } as unknown as PlannerPlayerView;
  core.handleMessage({
    type: "init",
    worldView: {
      tiles: [
        { x: 10, y: 10, terrain: "LAND", ownerId: "ai-3", ownershipState: "SETTLED" },
        { x: 11, y: 10, terrain: "LAND" }
      ],
      players: [player],
      docks: []
    }
  });
  core.handleMessage({ type: "plan", playerId: "ai-3", clientSeq: 1, issuedAt: 1_000 });
  return posted.find((msg) => msg.type === "command");
};

describe("system-runtime planner EXPAND price", () => {
  const price = expandManpowerCostForFrontierCount(FRONTIER_TILES);

  it("proposes nothing when manpower is below the frontier-scaled price", () => {
    expect(price).toBe(50);
    expect(planWith(price - 1)?.command).toBeNull();
  });

  it("proposes EXPAND once manpower covers the frontier-scaled price", () => {
    expect(planWith(price)?.command).toMatchObject({ type: "EXPAND" });
  });
});
