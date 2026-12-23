import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { WORLDBREAKER_IMPACT_SEC } from "../client-worldbreaker-shot/worldbreaker-shot-timeline.js";
import { applySovereignSiegeEngineStrikeAnnouncement, worldbreakerFeedText } from "./client-sovereign-siege-engine-strike-network.js";

const announcement = {
  type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
  strikeId: "s1:bc",
  occurredAt: 1_000,
  casterName: "Ash",
  sourceX: 4,
  sourceY: 6,
  targetX: 40,
  targetY: 41,
  townName: "Vel",
  populationTier: "GREAT_CITY",
  populationLost: 2_000_000,
  townDestroyed: true,
  targetOwnerName: "Oak"
};

describe("Worldbreaker Shot announcement", () => {
  it("starts the charge at the engine, the shell at the target and the world shake for every player, with the news after impact", () => {
    const state = createInitialState();
    const feed: string[] = [];
    const scheduled: Array<{ delayMs: number }> = [];
    let flickers = 0;
    applySovereignSiegeEngineStrikeAnnouncement(announcement, {
      state,
      playScreenFlicker: () => { flickers += 1; },
      appendFeedEntry: (entry) => feed.push(entry.text),
      requestViewRefresh: () => {},
      schedule: (_task, delayMs) => scheduled.push({ delayMs })
    });
    expect(state.sovereignSiegeEngineChargeFxQueue).toEqual([expect.objectContaining({ x: 4, y: 6 })]);
    expect(state.sovereignSiegeEngineStrikeFxQueue).toEqual([expect.objectContaining({ x: 40, y: 41 })]);
    expect(state.sovereignSiegeEngineStrikeShakeQueue).toHaveLength(1);
    // Nothing is announced in the feed until the shell has landed.
    expect(feed).toEqual([]);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]!.delayMs).toBeGreaterThan(WORLDBREAKER_IMPACT_SEC * 1000);
    // A replay of the same broadcast plays nothing twice.
    applySovereignSiegeEngineStrikeAnnouncement(announcement, { state, appendFeedEntry: () => {}, requestViewRefresh: () => {}, schedule: () => scheduled.push({ delayMs: 0 }), playScreenFlicker: () => { flickers += 1; } });
    expect(flickers).toBe(1);
    expect(state.sovereignSiegeEngineStrikeFxQueue).toHaveLength(1);
    expect(scheduled).toHaveLength(1);
  });

  it("says what the shot did", () => {
    expect(worldbreakerFeedText({ casterName: "Ash", targetOwnerName: "Oak", townName: "Vel", populationLost: 2_000_000, townDestroyed: true })).toBe(
      "Ash's Worldbreaker Shot wiped Oak's Vel off the map — 2,000,000 lives lost."
    );
    expect(worldbreakerFeedText({ casterName: "Ash", targetOwnerName: "", townName: "", populationLost: 0, townDestroyed: false })).toBe(
      "Ash's Worldbreaker Shot cratered open ground."
    );
  });
});
