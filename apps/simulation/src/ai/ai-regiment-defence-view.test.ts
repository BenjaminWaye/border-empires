import { afterEach, describe, expect, it } from "vitest";
import type { RegimentState } from "@border-empires/shared";

import { AI_REGIMENT_HOME_VIEW_MAX, regimentDefenceForPlannerView } from "./ai-regiment-defence-view.js";
import { renderAiRegimentsPrometheusLines, resetAiRegimentsMetricsForTest } from "../metrics/metrics-ai-regiments.js";

const town = (tier: "SETTLEMENT" | "TOWN" | "CITY", ownerId = "ai-1") => ({ ownerId, ownershipState: "SETTLED", town: { populationTier: tier } });
const regiment = (homeX: number, homeY: number, status: RegimentState["status"]): RegimentState => ({ id: `r-${homeX}-${homeY}-${status}`, homeX, homeY, size: 100, status });

afterEach(() => resetAiRegimentsMetricsForTest());

describe("regimentDefenceForPlannerView", () => {
  it("lists homes that can train with their capacity and regiments, flags included", () => {
    const tiles = new Map<string, Parameters<typeof regimentDefenceForPlannerView>[0]["tiles"] extends ReadonlyMap<string, infer T> ? T : never>([
      ["1,1", town("CITY")],
      ["2,2", town("SETTLEMENT")],
      ["3,3", { ownerId: "ai-1", ownershipState: "SETTLED", afc: { ownerId: "ai-1", status: "active" } }],
      ["4,4", { ownerId: "ai-1", ownershipState: "SETTLED", afc: { ownerId: "ai-1", status: "inactive" } }],
      ["9,9", { ownerId: "ai-1", muster: { ownerId: "ai-1", regiments: [{ id: "f1", homeX: 1, homeY: 1, size: 100 }] } }]
    ]);
    const view = regimentDefenceForPlannerView({
      playerId: "ai-1",
      regiments: [regiment(1, 1, "STATIONED"), regiment(3, 3, "TRAINING")],
      townTileKeys: ["1,1", "2,2"],
      afcTileKeys: ["3,3", "4,4"],
      flagTileKeys: ["9,9"],
      tiles
    });
    expect(view.homes).toEqual([
      { x: 3, y: 3, capacity: 6, count: 1, waiting: 0, ready: [] },
      { x: 1, y: 1, capacity: 2, count: 2, waiting: 1, ready: ["r-1-1-STATIONED"] }
    ]);
    expect(view.total).toBe(3);
    expect(view.training).toBe(1);
  });

  it("lists flags short of two regiments or of a battle's, with none on the way, and only full regiments as ready", () => {
    const held = [{ id: "a", homeX: 1, homeY: 1, size: 100 }, { id: "b", homeX: 1, homeY: 1, size: 100 }];
    const flag = (short: boolean, battle = true, regiments = held) => ({ ownerId: "ai-1", muster: { ownerId: "ai-1", regiments, insufficientManpower: short, ...(battle ? { regimentWait: {} } : {}) } });
    const view = regimentDefenceForPlannerView({
      playerId: "ai-1",
      regiments: [regiment(1, 1, "STATIONED"), { ...regiment(1, 1, "STATIONED"), id: "worn", size: 60 }, { ...regiment(1, 1, "MARCHING"), targetX: 8, targetY: 8 }],
      townTileKeys: ["1,1"], afcTileKeys: [], flagTileKeys: ["6,6", "7,7", "8,8", "9,9", "5,5"],
      tiles: new Map<string, ReturnType<typeof town> | ReturnType<typeof flag>>([["1,1", town("CITY")], ["6,6", flag(true, false)], ["7,7", flag(true)], ["8,8", flag(true)], ["9,9", flag(false)], ["5,5", flag(false, false, held.slice(0, 1))]])
    });
    expect(view.flagsWaiting).toEqual([{ x: 7, y: 7 }, { x: 5, y: 5 }]);
    expect(view.homes[0]).toMatchObject({ waiting: 2, ready: ["r-1-1-STATIONED"] });
  });

  it("caps the homes and counts the truncation", () => {
    const keys = Array.from({ length: AI_REGIMENT_HOME_VIEW_MAX + 3 }, (_, i) => `${i},0`);
    const tiles = new Map(keys.map((key) => [key, town("TOWN")] as const));
    const view = regimentDefenceForPlannerView({ playerId: "ai-1", regiments: undefined, townTileKeys: keys, afcTileKeys: [], flagTileKeys: undefined, tiles });
    expect(view.homes).toHaveLength(AI_REGIMENT_HOME_VIEW_MAX);
    expect(renderAiRegimentsPrometheusLines()).toContain("sim_ai_regiment_home_view_truncated_total 1");
  });
});
