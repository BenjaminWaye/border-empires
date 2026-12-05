import { describe, expect, it } from "vitest";
import { createSystemJobWorkerCore } from "./system-job-worker-core.js";
import type { PlannerPlayerView } from "./planner-world-view.js";

// The system-runtime planner must price each EXPAND as the runtime will:
// by distance from the House's nearest settled town, AFC or dock. Here the
// only claim is 11 tiles from home: 10 + 8 × 5 = 50 manpower.
const PRICE = 50;

const planWith = (manpower: number): Record<string, unknown> | undefined => {
  const posted: Record<string, unknown>[] = [];
  const core = createSystemJobWorkerCore((msg) => posted.push(msg));
  const player = {
    id: "ai-3",
    points: 1_000,
    manpower,
    techIds: [],
    domainIds: [],
    tileCollectionVersion: 1,
    topologyVersion: 1,
    territoryTileKeys: ["10,10"],
    frontierTileKeys: ["10,10"],
    expandPriceAnchors: [{ x: 0, y: 10 }]
  } as unknown as PlannerPlayerView;
  core.handleMessage({
    type: "init",
    worldView: {
      tiles: [
        { x: 10, y: 10, terrain: "LAND", ownerId: "ai-3", ownershipState: "FRONTIER" },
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
  it("proposes nothing when manpower is below the claim's distance price", () => {
    expect(planWith(PRICE - 1)?.command).toBeNull();
  });

  it("proposes EXPAND once manpower covers the distance price", () => {
    expect(planWith(PRICE)?.command).toMatchObject({ type: "EXPAND" });
  });
});
