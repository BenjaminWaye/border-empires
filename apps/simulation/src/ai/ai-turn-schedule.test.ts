import { MANPOWER_REFILL_WINDOW_MS, nextManpowerRefillAtMs } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { AI_TURN_IDLE_MS, AI_TURN_IDLE_PLANS, AI_TURN_MAX_MS, AI_TURN_WAKE_GRACE_MS, createAiTurnSchedule, type AiTurnEnded } from "./ai-turn-schedule.js";

const setup = (startMs = 1_000_000, minTurnMs?: number) => {
  let nowMs = startMs;
  const ended: AiTurnEnded[] = [];
  const schedule = createAiTurnSchedule({ now: () => nowMs, onTurnEnded: (sample) => ended.push(sample), ...(minTurnMs ? { minTurnMs } : {}) });
  return { schedule, ended, advance: (ms: number) => { nowMs += ms; }, now: () => nowMs };
};

const idlePlans = (schedule: ReturnType<typeof createAiTurnSchedule>, playerId: string, count = AI_TURN_IDLE_PLANS): void => {
  for (let i = 0; i < count; i += 1) schedule.recordNoCommand(playerId);
};

describe("AI turn schedule", () => {
  it("keeps playing while commands flow", () => {
    const { schedule, advance, ended } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    for (let i = 0; i < 20; i += 1) {
      advance(AI_TURN_IDLE_MS);
      idlePlans(schedule, "ai-7", AI_TURN_IDLE_PLANS - 1);
      schedule.recordCommand("ai-7");
      expect(schedule.canPlan("ai-7")).toBe(true);
    }
    expect(ended).toEqual([]);
  });

  // Production 2026-12-14: Kettleford on 14 manpower re-planned every ~4s for hours, every plan a WAIT.
  it("ends the turn after idle plans and sleeps until the next refill", () => {
    const { schedule, advance, ended, now } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    schedule.recordCommand("ai-7");
    advance(AI_TURN_IDLE_MS);
    idlePlans(schedule, "ai-7");
    expect(schedule.canPlan("ai-7")).toBe(false);
    const wakeAt = nextManpowerRefillAtMs("ai-7", now()) + AI_TURN_WAKE_GRACE_MS;
    expect(ended).toEqual([{ playerId: "ai-7", reason: "idle", turnMs: AI_TURN_IDLE_MS, commandCount: 1, sleepUntilMs: wakeAt }]);
    expect(schedule.sleepingCount()).toBe(1);

    advance(wakeAt - now() - 1);
    expect(schedule.canPlan("ai-7")).toBe(false);
    advance(1);
    expect(schedule.canPlan("ai-7")).toBe(true);
    expect(schedule.sleepingCount()).toBe(0);
  });

  it("does not end a turn on time alone, while the AI is not being planned", () => {
    const { schedule, advance, ended } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    advance(AI_TURN_IDLE_MS * 10);
    expect(schedule.canPlan("ai-7")).toBe(true);
    idlePlans(schedule, "ai-7", AI_TURN_IDLE_PLANS - 1);
    expect(ended).toEqual([]);
    schedule.recordNoCommand("ai-7");
    expect(ended.map((sample) => sample.reason)).toEqual(["idle"]);
  });

  it("needs idle time since the last command, not just a streak", () => {
    const { schedule, advance, ended } = setup();
    schedule.canPlan("ai-7");
    advance(AI_TURN_IDLE_MS);
    schedule.recordCommand("ai-7");
    advance(AI_TURN_IDLE_MS - 1);
    idlePlans(schedule, "ai-7", 10);
    expect(ended).toEqual([]);
    advance(1);
    schedule.recordNoCommand("ai-7");
    expect(ended).toHaveLength(1);
  });

  it("holds an idle end until the planner view has resynced after waking", () => {
    const minTurnMs = 5 * 60_000;
    const { schedule, advance, ended } = setup(1_000_000, minTurnMs);
    schedule.canPlan("ai-7");
    advance(minTurnMs - 1);
    idlePlans(schedule, "ai-7", 10);
    expect(ended).toEqual([]);
    advance(1);
    schedule.recordNoCommand("ai-7");
    expect(ended).toHaveLength(1);
  });

  it("caps a turn even when the AI keeps submitting commands", () => {
    const { schedule, advance, ended } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    for (let elapsed = 60_000; elapsed < AI_TURN_MAX_MS; elapsed += 60_000) {
      advance(60_000);
      schedule.recordCommand("ai-7");
      expect(schedule.canPlan("ai-7")).toBe(true);
    }
    advance(60_000);
    expect(schedule.canPlan("ai-7")).toBe(false);
    expect(ended.map((sample) => sample.reason)).toEqual(["turn_cap"]);
  });

  it("sleeps at most one refill window plus the grace", () => {
    const { schedule, advance, ended, now } = setup(123_456_789);
    schedule.canPlan("ai-3");
    advance(AI_TURN_IDLE_MS);
    idlePlans(schedule, "ai-3");
    const sleepMs = ended[0]!.sleepUntilMs - now();
    expect(sleepMs).toBeGreaterThan(AI_TURN_WAKE_GRACE_MS);
    expect(sleepMs).toBeLessThanOrEqual(MANPOWER_REFILL_WINDOW_MS + AI_TURN_WAKE_GRACE_MS);
  });

  it("keeps each AI on its own schedule", () => {
    const { schedule, advance } = setup();
    schedule.canPlan("ai-1");
    schedule.canPlan("ai-2");
    advance(AI_TURN_IDLE_MS);
    idlePlans(schedule, "ai-1");
    schedule.recordNoCommand("ai-2");
    expect(schedule.canPlan("ai-1")).toBe(false);
    expect(schedule.canPlan("ai-2")).toBe(true);
  });
});
