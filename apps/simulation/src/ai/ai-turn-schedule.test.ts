import { MANPOWER_REFILL_WINDOW_MS, nextManpowerRefillAtMs } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { AI_TURN_IDLE_MS, AI_TURN_MAX_MS, AI_TURN_WAKE_GRACE_MS, createAiTurnSchedule, type AiTurnEnded } from "./ai-turn-schedule.js";

const setup = (startMs = 1_000_000) => {
  let nowMs = startMs;
  const ended: AiTurnEnded[] = [];
  const schedule = createAiTurnSchedule({ now: () => nowMs, onTurnEnded: (sample) => ended.push(sample) });
  return { schedule, ended, advance: (ms: number) => { nowMs += ms; }, now: () => nowMs };
};

describe("AI turn schedule", () => {
  it("starts a turn on first sight and keeps playing while commands flow", () => {
    const { schedule, advance, ended } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    for (let i = 0; i < 10; i += 1) {
      advance(AI_TURN_IDLE_MS - 1_000);
      schedule.recordCommand("ai-7");
      expect(schedule.canPlan("ai-7")).toBe(true);
    }
    expect(ended).toEqual([]);
  });

  // Regression: an AI that spent its refill (Kettleford on 14 manpower,
  // production 2026-12-14) re-planned every ~4s for hours, every plan a WAIT.
  it("ends the turn once idle and sleeps until the next refill", () => {
    const { schedule, advance, ended, now } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    schedule.recordCommand("ai-7");
    advance(AI_TURN_IDLE_MS);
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

  it("caps a turn at the length of a long visit even when the AI keeps acting", () => {
    const { schedule, advance, ended } = setup();
    expect(schedule.canPlan("ai-7")).toBe(true);
    for (let elapsed = 0; elapsed < AI_TURN_MAX_MS; elapsed += 60_000) {
      advance(60_000);
      schedule.recordCommand("ai-7");
      if (elapsed + 60_000 < AI_TURN_MAX_MS) expect(schedule.canPlan("ai-7")).toBe(true);
    }
    expect(schedule.canPlan("ai-7")).toBe(false);
    expect(ended.map((sample) => sample.reason)).toEqual(["turn_cap"]);
  });

  it("sleeps at most one refill window plus the grace", () => {
    const { schedule, advance, ended, now } = setup(123_456_789);
    schedule.canPlan("ai-3");
    advance(AI_TURN_IDLE_MS);
    schedule.canPlan("ai-3");
    const sleepMs = ended[0]!.sleepUntilMs - now();
    expect(sleepMs).toBeGreaterThan(AI_TURN_WAKE_GRACE_MS);
    expect(sleepMs).toBeLessThanOrEqual(MANPOWER_REFILL_WINDOW_MS + AI_TURN_WAKE_GRACE_MS);
  });

  it("keeps each AI on its own schedule", () => {
    const { schedule, advance } = setup();
    schedule.canPlan("ai-1");
    schedule.canPlan("ai-2");
    advance(AI_TURN_IDLE_MS - 1);
    schedule.recordCommand("ai-2");
    advance(1);
    expect(schedule.canPlan("ai-1")).toBe(false);
    expect(schedule.canPlan("ai-2")).toBe(true);
  });

  it("ignores commands recorded while asleep", () => {
    const { schedule, advance, ended } = setup();
    schedule.canPlan("ai-7");
    advance(AI_TURN_IDLE_MS);
    schedule.canPlan("ai-7");
    schedule.recordCommand("ai-7");
    expect(schedule.canPlan("ai-7")).toBe(false);
    expect(ended).toHaveLength(1);
  });
});
