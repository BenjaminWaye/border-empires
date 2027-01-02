import { describe, expect, it } from "vitest";
import { REGIMENT_PLAYER_MAX, REGIMENT_SIZE, aiWarReserveManpower } from "@border-empires/shared";

import { aiBuildManpowerFloor } from "../ai-build-manpower-floor.js";
import { chooseAutomationPreplanCommand } from "./ai-preplan-command.js";
import { aiRegimentTrainReserve, chooseAiRegimentTrain, regimentTrainInputFor, type AiRegimentTrainInput } from "./ai-regiment-train-planner.js";
import { isAutomationPreplanCommand } from "./ai-command-producer-worker-guards.js";
import { mergePreplanDiagnostic } from "./ai-preplan-diagnostic-merge.js";
import type { PlannerRegimentDefence } from "./ai-regiment-defence-view.js";

// Home A (10,10) borders rival ai-2 two tiles east; home B (40,40) has no rival near.
const owners = new Map<string, string>([["12,10", "ai-2"], ["13,10", "ai-2"]]);
const defence = (overrides: Partial<PlannerRegimentDefence> = {}): PlannerRegimentDefence => ({
  homes: [
    { x: 40, y: 40, capacity: 2, count: 0, waiting: 0, ready: [] },
    { x: 10, y: 10, capacity: 2, count: 0, waiting: 0, ready: [] }
  ],
  total: 0,
  training: 0,
  flagsWaiting: [],
  ...overrides
});
const input = (overrides: Partial<AiRegimentTrainInput> = {}): AiRegimentTrainInput => ({
  defence: defence(),
  manpower: 1_000,
  manpowerCapacity: 1_000,
  musterStagedManpower: 0,
  threatened: false,
  hostilePlayerIds: new Set(["ai-2"]),
  ownerAt: (x, y) => owners.get(`${x},${y}`),
  ...overrides
});

describe("chooseAiRegimentTrain", () => {
  it("trains at the home nearest a hostile border when regiments are on, manpower is spare and there is room", () => {
    expect(chooseAiRegimentTrain(input())).toEqual({ outcome: "trained", target: { x: 10, y: 10 } });
  });

  // Playtest 2026-12-27: the AI rival's AFC lay 6 tiles behind its border, so it never raised an army to attack with.
  it("trains behind the border for a flag waiting for regiments, at the home nearest it", () => {
    const behind = { ownerAt: () => undefined };
    expect(chooseAiRegimentTrain(input({ ...behind, defence: defence({ flagsWaiting: [{ x: 38, y: 40 }] }) }))).toEqual({ outcome: "trained", target: { x: 40, y: 40 } });
  });

  // Round 7 of the six-player playtest (2026-12-31): 0 regiments in 20 AI Houses; no rival was within 4 tiles of a home.
  it("keeps a home guard with no rival near: one for each home, two more beside a rival", () => {
    const far = { ownerAt: () => undefined };
    const alone = { ...far, hostilePlayerIds: new Set<string>() };
    expect(chooseAiRegimentTrain(input(alone))).toEqual({ outcome: "trained", target: { x: 40, y: 40 } });
    const one = [{ x: 40, y: 40, capacity: 2, count: 1, waiting: 1, ready: ["a"] }, { x: 10, y: 10, capacity: 2, count: 0, waiting: 0, ready: [] }];
    expect(chooseAiRegimentTrain(input({ ...alone, defence: defence({ homes: one, total: 1 }) }))).toEqual({ outcome: "trained", target: { x: 10, y: 10 } });
    const each = [{ ...one[0]!, capacity: 6 }, { ...one[1]!, count: 1 }];
    expect(chooseAiRegimentTrain(input({ ...alone, defence: defence({ homes: each, total: 2 }) })).outcome).toBe("no_hostile");
    expect(chooseAiRegimentTrain(input({ ...far, defence: defence({ homes: each, total: 3 }) })).outcome).toBe("trained");
    expect(chooseAiRegimentTrain(input({ ...far, defence: defence({ homes: each, total: 4 }) })).outcome).toBe("no_border_home");
  });

  it("does nothing while regiments are off (no regiment view)", () => {
    expect(chooseAiRegimentTrain(input({ defence: undefined }))).toEqual({ outcome: "disabled" });
  });

  it("keeps the build manpower floor: no order that would leave the pool below it", () => {
    const threatened = { threatened: true, manpowerCapacity: 1_000 };
    expect(chooseAiRegimentTrain(input({ ...threatened, manpower: REGIMENT_SIZE + aiBuildManpowerFloor() - 1 })).outcome).toBe("below_reserve");
    expect(chooseAiRegimentTrain(input({ ...threatened, manpower: REGIMENT_SIZE + aiBuildManpowerFloor() })).outcome).toBe("trained");
  });

  it("keeps the unmet war reserve too while calm, counting staged muster", () => {
    const warReserve = aiWarReserveManpower(5_000);
    expect(aiRegimentTrainReserve({ threatened: false, manpowerCapacity: 5_000, musterStagedManpower: 0 })).toBe(Math.max(aiBuildManpowerFloor(), warReserve));
    expect(chooseAiRegimentTrain(input({ manpowerCapacity: 5_000, manpower: REGIMENT_SIZE + warReserve - 1 })).outcome).toBe("below_reserve");
    expect(chooseAiRegimentTrain(input({ manpowerCapacity: 5_000, manpower: REGIMENT_SIZE + warReserve - 1, musterStagedManpower: warReserve })).outcome).toBe("trained");
  });

  it("does nothing when every home is at capacity", () => {
    const full = defence({ homes: [{ x: 10, y: 10, capacity: 2, count: 2 }, { x: 40, y: 40, capacity: 1, count: 1 }], total: 3 });
    expect(chooseAiRegimentTrain(input({ defence: full })).outcome).toBe("no_room");
  });

  it("skips a full border home for the next one with room near a hostile", () => {
    const homes = [{ x: 10, y: 10, capacity: 1, count: 1 }, { x: 14, y: 12, capacity: 2, count: 0, waiting: 0, ready: [] }, { x: 40, y: 40, capacity: 2, count: 0, waiting: 0, ready: [] }];
    expect(chooseAiRegimentTrain(input({ defence: defence({ homes, total: 1 }) }))).toEqual({ outcome: "trained", target: { x: 14, y: 12 } });
  });

  it("orders one at a time, stops at the House cap, on a rejection cooldown and once its guard stands", () => {
    expect(chooseAiRegimentTrain(input({ defence: defence({ training: 1, total: 1 }) })).outcome).toBe("training");
    expect(chooseAiRegimentTrain(input({ defence: defence({ total: REGIMENT_PLAYER_MAX }) })).outcome).toBe("house_max");
    expect(chooseAiRegimentTrain(input({ coolingDown: true })).outcome).toBe("cooldown");
    expect(chooseAiRegimentTrain(input({ hostilePlayerIds: new Set(), defence: defence({ total: 2 }) })).outcome).toBe("no_hostile");
  });
});

describe("regimentTrainInputFor", () => {
  it("reads hostiles from the view, leaving out overseas neighbours, and adds threat ids", () => {
    const built = regimentTrainInputFor(
      {
        manpower: 500,
        hostileNeighbours: [{ playerId: "ai-2", availableManpower: 10 }, { playerId: "ai-3", availableManpower: 10, overseas: true }],
        defenceThreat: { threatened: true, threatPlayerIds: ["player-7"] },
        regimentDefence: defence()
      },
      new Map([["1,1", { ownerId: "ai-2" }], ["2,2", { ownerId: null }]])
    );
    expect([...built.hostilePlayerIds].sort()).toEqual(["ai-2", "player-7"]);
    expect(built.threatened).toBe(true);
    expect(built.ownerAt(1, 1)).toBe("ai-2");
    expect(built.ownerAt(2, 2)).toBeUndefined();
  });
});

describe("preplan integration", () => {
  const base = {
    playerId: "ai-1",
    points: 0,
    techIds: [],
    domainIds: [],
    strategicResources: {},
    settledTileCount: 1,
    townCount: 0,
    hasActiveLock: false,
    ownedTiles: [],
    clientSeq: 7,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime" as const
  };

  it("emits a normal TRAIN_REGIMENT {x, y} through the producer's preplan path", () => {
    const result = chooseAutomationPreplanCommand({ ...base, regimentTrain: input() });
    expect(result.command?.type).toBe("TRAIN_REGIMENT");
    expect(JSON.parse(result.command?.payloadJson ?? "{}")).toEqual({ x: 10, y: 10 });
    expect(result.diagnostic).toMatchObject({ preplanReason: "train_regiment", regimentTrain: "trained" });
    expect(isAutomationPreplanCommand("TRAIN_REGIMENT")).toBe(true);
  });

  it("defers with the skip reason on the diagnostic, which survives the worker merge", () => {
    const result = chooseAutomationPreplanCommand({ ...base, regimentTrain: input({ manpower: 0 }) });
    expect(result.command).toBeUndefined();
    expect(result.diagnostic.regimentTrain).toBe("below_reserve");
    const merged = mergePreplanDiagnostic({ playerId: "ai-1", sessionPrefix: "ai-runtime", frontierEnemyTargetCount: 0, frontierNeutralTargetCount: 0, canAttack: false, canExpand: false }, result.diagnostic);
    expect(merged.regimentTrain).toBe("below_reserve");
  });

  it("holds off while the TRAIN_REGIMENT rejection cooldown is on", () => {
    const result = chooseAutomationPreplanCommand({ ...base, regimentTrain: input(), decisionCooldowns: { TRAIN_REGIMENT: true } });
    expect(result.command).toBeUndefined();
    expect(result.diagnostic.regimentTrain).toBe("cooldown");
  });
});
