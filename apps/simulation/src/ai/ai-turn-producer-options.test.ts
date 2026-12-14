import { describe, expect, it, vi } from "vitest";

import { aiTurnsEnabledFromEnv, createAiTurnHooks, periodicPlayerSyncCycleMs, withAiTurns, type AiTurnHooks } from "./ai-turn-producer-options.js";
import { AI_TURN_IDLE_MS, AI_TURN_IDLE_PLANS } from "./ai-turn-schedule.js";
import type { createWorkerAiCommandProducer } from "./ai-command-producer-worker.js";
import type { AutomationPlannerDiagnostic } from "./automation-command-planner-types.js";

type Options = Parameters<typeof createWorkerAiCommandProducer>[0];

const baseOptions = (extra: Partial<Options> = {}): Options =>
  ({ runtime: {} as Options["runtime"], aiPlayerIds: ["ai-7"], submitCommand: async () => undefined, ...extra }) as Options;

const hooks = (nowRef: { ms: number }, extra: Partial<AiTurnHooks> = {}): AiTurnHooks => ({ enabled: true, now: () => nowRef.ms, onTurnEnded: vi.fn(), ...extra });

const noop = (playerId: string) => ({ playerId }) as AutomationPlannerDiagnostic;

describe("withAiTurns", () => {
  it("ends the turn from idle plans, then skips the AI before the CPU budget check", () => {
    const clock = { ms: 5_000_000 };
    const budgetCheck = vi.fn(() => true);
    const onNoCommand = vi.fn();
    const turnHooks = hooks(clock);
    const wrapped = withAiTurns(baseOptions({ playerBudgetCheck: budgetCheck, onNoCommand }), turnHooks);

    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(true);
    clock.ms += AI_TURN_IDLE_MS;
    for (let i = 0; i < AI_TURN_IDLE_PLANS; i += 1) wrapped.onNoCommand!(noop("ai-7"));
    expect(onNoCommand).toHaveBeenCalledTimes(AI_TURN_IDLE_PLANS);
    expect(turnHooks.onTurnEnded).toHaveBeenCalledWith(expect.objectContaining({ playerId: "ai-7", reason: "idle", sleepingAis: 1 }));
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(false);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
  });

  it("keeps the turn going on every submitted command and still forwards it", () => {
    const clock = { ms: 5_000_000 };
    const onCommand = vi.fn();
    const turnHooks = hooks(clock);
    const wrapped = withAiTurns(baseOptions({ onCommand }), turnHooks);
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(true);
    clock.ms += AI_TURN_IDLE_MS;
    wrapped.onCommand!({ playerId: "ai-7", commandType: "EXPAND" });
    for (let i = 0; i < AI_TURN_IDLE_PLANS; i += 1) wrapped.onNoCommand!(noop("ai-7"));
    expect(turnHooks.onTurnEnded).not.toHaveBeenCalled();
    expect(onCommand).toHaveBeenCalledWith({ playerId: "ai-7", commandType: "EXPAND" });
  });

  it("waits a full periodic sync cycle before judging a large AI set idle", () => {
    const aiPlayerIds = Array.from({ length: 60 }, (_, index) => `ai-${index + 1}`);
    expect(periodicPlayerSyncCycleMs({ aiPlayerIds })).toBe(300_000);
    expect(periodicPlayerSyncCycleMs({ aiPlayerIds, periodicPlayerSyncBatchSize: 4, playerSyncIntervalMs: 1_000 })).toBe(15_000);
    const clock = { ms: 5_000_000 };
    const turnHooks = hooks(clock);
    const wrapped = withAiTurns(baseOptions({ aiPlayerIds }), turnHooks);
    wrapped.playerBudgetCheck!("ai-7");
    clock.ms += AI_TURN_IDLE_MS;
    for (let i = 0; i < 10; i += 1) wrapped.onNoCommand!(noop("ai-7"));
    expect(turnHooks.onTurnEnded).not.toHaveBeenCalled();
    clock.ms += 300_000;
    wrapped.onNoCommand!(noop("ai-7"));
    expect(turnHooks.onTurnEnded).toHaveBeenCalledTimes(1);
  });

  it("returns the options untouched when turns are switched off", () => {
    const options = baseOptions();
    expect(withAiTurns(options, hooks({ ms: 0 }, { enabled: false }))).toBe(options);
  });

  it("is on unless SIMULATION_AI_TURNS=0", () => {
    expect(aiTurnsEnabledFromEnv({})).toBe(true);
    expect(aiTurnsEnabledFromEnv({ SIMULATION_AI_TURNS: "1" })).toBe(true);
    expect(aiTurnsEnabledFromEnv({ SIMULATION_AI_TURNS: "0" })).toBe(false);
  });

  it("counts and logs each turn end", () => {
    const metrics = { incrementSimAiTickThrottled: vi.fn() };
    const emitLog = vi.fn();
    const turnHooks = createAiTurnHooks(metrics, emitLog, {});
    turnHooks.onTurnEnded({ playerId: "ai-7", reason: "idle", turnMs: 1, commandCount: 0, sleepUntilMs: 0, sleepingAis: 1 });
    expect(metrics.incrementSimAiTickThrottled).toHaveBeenCalledWith("turn_ended");
    expect(emitLog).toHaveBeenCalledWith("info", "simulation ai turn ended", expect.objectContaining({ playerId: "ai-7", sleepUntil: "1970-01-01T00:00:00.000Z" }));
  });
});
