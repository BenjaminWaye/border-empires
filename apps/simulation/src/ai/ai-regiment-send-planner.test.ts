import { WORLD_WIDTH } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";

import { renderAiRegimentsPrometheusLines, resetAiRegimentsMetricsForTest } from "../metrics/metrics-ai-regiments.js";
import { recordAiPlannerDecision } from "../simulation-service/record-ai-planner-decision.js";
import { isAutomationPreplanCommand } from "./ai-command-producer-worker-guards.js";
import { chooseAutomationPreplanCommand } from "./ai-preplan-command.js";
import type { PlannerRegimentDefence } from "./ai-regiment-defence-view.js";
import { chooseAiRegimentSend } from "./ai-regiment-send-planner.js";

// Owner 2026-12-27: AI Houses send regiments to their flags, "otherwise they can't attack".
const home = (x: number, ids: string[], waiting = ids.length) => ({ x, y: 10, capacity: 6, count: waiting, waiting, ready: ids });
const defence = (overrides: Partial<PlannerRegimentDefence> = {}): PlannerRegimentDefence => ({
  homes: [home(40, ["far1", "far2"]), home(10, ["near1", "near2"])],
  total: 4,
  training: 0,
  flagsWaiting: [{ x: 13, y: 10 }],
  ...overrides
});

afterEach(() => resetAiRegimentsMetricsForTest());

describe("chooseAiRegimentSend", () => {
  it("sends one from the nearest home to a flag short of manpower", () => {
    expect(chooseAiRegimentSend(defence(), false)).toEqual({ outcome: "sent", target: { regimentId: "near1", x: 13, y: 10 } });
  });

  // Playtest 2026-12-29: the map wraps, and the regiments' distances didn't.
  it("sends from a home just over the map's seam before one farther away on this side", () => {
    const homes = [home(60, ["far1", "far2"]), home(WORLD_WIDTH - 3, ["over1", "over2"])];
    expect(chooseAiRegimentSend(defence({ homes, flagsWaiting: [{ x: 1, y: 10 }] }), false).target?.regimentId).toBe("over1");
  });

  it("keeps a home's last regiment back to defend it", () => {
    expect(chooseAiRegimentSend(defence({ homes: [home(10, ["only"])] }), false).outcome).toBe("no_spare");
    // A worn one left behind is a guard too; worn ones never go themselves.
    expect(chooseAiRegimentSend(defence({ homes: [home(10, ["whole"], 2)] }), false).target?.regimentId).toBe("whole");
    expect(chooseAiRegimentSend(defence({ homes: [home(10, [], 3)] }), false).outcome).toBe("no_spare");
  });

  it("sends none without a flag that needs it, with regiments off, or right after a refusal", () => {
    expect(chooseAiRegimentSend(defence({ flagsWaiting: [] }), false).outcome).toBe("no_flag");
    expect(chooseAiRegimentSend(undefined, false).outcome).toBe("disabled");
    expect(chooseAiRegimentSend(defence(), true).outcome).toBe("cooldown");
  });

  it("goes out as SEND_REGIMENT from the preplan step and is counted", () => {
    const result = chooseAutomationPreplanCommand({
      playerId: "ai-1", points: 0, manpower: 0, hasActiveLock: false, ownedTiles: [], clientSeq: 1, issuedAt: 1, sessionPrefix: "ai-runtime",
      regimentTrain: { defence: defence(), manpower: 0, threatened: false, hostilePlayerIds: new Set(), ownerAt: () => undefined }
    });
    expect(result.command).toMatchObject({ type: "SEND_REGIMENT", payloadJson: JSON.stringify({ regimentId: "near1", x: 13, y: 10 }) });
    expect(result.diagnostic).toMatchObject({ preplanReason: "send_regiment", regimentSend: "sent" });
    expect(isAutomationPreplanCommand("SEND_REGIMENT")).toBe(true);
  });
});
