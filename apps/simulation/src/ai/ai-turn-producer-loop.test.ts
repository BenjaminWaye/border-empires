/**
 * Regression (production 2026-12-14): an AI that had spent its manpower
 * refill was planned every few seconds for hours, every plan a WAIT. This
 * drives the real producer loop with a mock planner worker that never has a
 * command, and checks the producer stops sending plan requests once the turn
 * ends. Without withAiTurns the loop keeps planning on every tick.
 */
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";

class MockPlannerWorker extends EventEmitter {
  readonly planRequests: string[] = [];
  postMessage(msg: unknown): void {
    const message = msg as { type?: string; playerId?: string };
    if (message.type !== "plan" || !message.playerId) return;
    const playerId = message.playerId;
    this.planRequests.push(playerId);
    queueMicrotask(() => this.emit("message", { type: "command", playerId, command: null, diagnostic: { playerId, noCommandReason: "WAIT_BEACON_UNAFFORDABLE" } }));
  }
  terminate(): Promise<void> {
    return Promise.resolve();
  }
}

vi.mock("node:worker_threads", () => ({ Worker: MockPlannerWorker }));

const { createWorkerAiCommandProducer } = await import("./ai-command-producer-worker.js");
const { withAiTurns } = await import("./ai-turn-producer-options.js");
const { AI_TURN_IDLE_MS } = await import("./ai-turn-schedule.js");

const runtime = {
  queueDepths: () => ({ human_interactive: 0, human_noninteractive: 0, system: 0, ai: 0 }),
  exportPlannerWorldView: () => ({ tiles: [], players: [] }),
  exportPlannerPlayerViews: () => [],
  onEvent: () => () => undefined,
  exportTilesForKeys: async () => []
};

afterEach(() => {
  vi.useRealTimers();
});

const runTicks = async (producer: { tick: () => Promise<void> }, clock: { ms: number }, ticks: number, stepMs: number): Promise<void> => {
  for (let i = 0; i < ticks; i += 1) {
    clock.ms += stepMs;
    await producer.tick();
  }
};

describe("AI turns in the worker producer loop", () => {
  const makeProducer = (clock: { ms: number }, turns: boolean) => {
    let worker: MockPlannerWorker | undefined;
    const options = {
      runtime,
      aiPlayerIds: ["ai-7"],
      submitCommand: vi.fn(async () => undefined),
      now: () => clock.ms,
      playerSyncIntervalMs: 60_000,
      workerFactory: () => {
        worker = new MockPlannerWorker();
        return worker as never;
      }
    };
    const onTurnEnded = vi.fn();
    const producer = createWorkerAiCommandProducer(turns ? withAiTurns(options, { enabled: true, now: () => clock.ms, onTurnEnded }) : options);
    return { producer, planRequests: () => worker?.planRequests.length ?? 0, onTurnEnded };
  };

  it("stops planning a sleeping AI once its turn ends", async () => {
    const clock = { ms: 10_000_000 };
    const { producer, planRequests, onTurnEnded } = makeProducer(clock, true);
    await runTicks(producer, clock, 60, 5_000);
    expect(onTurnEnded).toHaveBeenCalledWith(expect.objectContaining({ playerId: "ai-7", reason: "idle" }));
    const plannedBeforeSleep = planRequests();
    expect(plannedBeforeSleep).toBeGreaterThanOrEqual(3);
    expect(plannedBeforeSleep).toBeLessThan(60);
    await runTicks(producer, clock, 100, 5_000);
    expect(planRequests()).toBe(plannedBeforeSleep);
    producer.close();
  });

  it("plans on every tick without turns (the behaviour being fixed)", async () => {
    const clock = { ms: 10_000_000 };
    const { producer, planRequests } = makeProducer(clock, false);
    await runTicks(producer, clock, 60, 5_000);
    expect(planRequests()).toBe(60);
    expect(AI_TURN_IDLE_MS).toBeLessThan(60 * 5_000);
    producer.close();
  });
});
