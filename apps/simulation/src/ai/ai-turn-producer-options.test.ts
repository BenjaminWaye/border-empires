import { describe, expect, it, vi } from "vitest";

import { aiTurnsEnabledFromEnv, createAiTurnHooks, withAiTurns, type AiTurnHooks } from "./ai-turn-producer-options.js";
import { AI_TURN_IDLE_MS } from "./ai-turn-schedule.js";
import type { createWorkerAiCommandProducer } from "./ai-command-producer-worker.js";

type Options = Parameters<typeof createWorkerAiCommandProducer>[0];

const baseOptions = (extra: Partial<Options> = {}): Options =>
  ({ runtime: {} as Options["runtime"], aiPlayerIds: ["ai-7"], submitCommand: async () => undefined, ...extra }) as Options;

const hooks = (nowRef: { ms: number }, extra: Partial<AiTurnHooks> = {}): AiTurnHooks => ({
  enabled: true,
  now: () => nowRef.ms,
  onAsleepSkip: vi.fn(),
  onTurnEnded: vi.fn(),
  ...extra
});

describe("withAiTurns", () => {
  it("skips a sleeping AI before the CPU budget check and counts the skip", () => {
    const clock = { ms: 5_000_000 };
    const budgetCheck = vi.fn(() => true);
    const turnHooks = hooks(clock);
    const wrapped = withAiTurns(baseOptions({ playerBudgetCheck: budgetCheck }), turnHooks);

    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(true);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
    clock.ms += AI_TURN_IDLE_MS;
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(false);
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(false);
    expect(budgetCheck).toHaveBeenCalledTimes(1);
    expect(turnHooks.onAsleepSkip).toHaveBeenCalledTimes(2);
    expect(turnHooks.onTurnEnded).toHaveBeenCalledWith(expect.objectContaining({ playerId: "ai-7", reason: "idle", sleepingAis: 1 }));
  });

  it("keeps the turn going on every submitted command and still forwards it", () => {
    const clock = { ms: 5_000_000 };
    const onCommand = vi.fn();
    const wrapped = withAiTurns(baseOptions({ onCommand }), hooks(clock));
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(true);
    clock.ms += AI_TURN_IDLE_MS - 1;
    wrapped.onCommand!({ playerId: "ai-7", commandType: "EXPAND" });
    clock.ms += AI_TURN_IDLE_MS - 1;
    expect(wrapped.playerBudgetCheck!("ai-7")).toBe(true);
    expect(onCommand).toHaveBeenCalledWith({ playerId: "ai-7", commandType: "EXPAND" });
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

  it("feeds the turn_asleep counter and logs turn ends", () => {
    const metrics = { incrementSimAiTickThrottled: vi.fn() };
    const emitLog = vi.fn();
    const turnHooks = createAiTurnHooks(metrics, emitLog, {});
    turnHooks.onAsleepSkip();
    turnHooks.onTurnEnded({ playerId: "ai-7", reason: "idle", turnMs: 1, commandCount: 0, sleepUntilMs: 0, sleepingAis: 1 });
    expect(metrics.incrementSimAiTickThrottled).toHaveBeenCalledWith("turn_asleep");
    expect(emitLog).toHaveBeenCalledWith("info", "simulation ai turn ended", expect.objectContaining({ playerId: "ai-7", sleepUntil: "1970-01-01T00:00:00.000Z" }));
  });
});
