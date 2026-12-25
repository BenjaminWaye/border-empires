import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { WORLDBREAKER_IMPACT_SEC } from "../client-worldbreaker-shot/worldbreaker-shot-timeline.js";
import { applySovereignSiegeEngineStrikeAnnouncement } from "./client-sovereign-siege-engine-strike-network.js";

const announcement = {
  type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
  strikeId: "s1:bc",
  occurredAt: 1_000,
  casterId: "p-ash",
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
    const scheduled: Array<{ delayMs: number }> = [];
    let flickers = 0;
    applySovereignSiegeEngineStrikeAnnouncement(announcement, {
      state,
      playScreenFlicker: () => { flickers += 1; },
      requestViewRefresh: () => {},
      schedule: (_task, delayMs) => scheduled.push({ delayMs })
    });
    expect(state.sovereignSiegeEngineChargeFxQueue).toEqual([expect.objectContaining({ x: 4, y: 6 })]);
    expect(state.sovereignSiegeEngineStrikeFxQueue).toEqual([expect.objectContaining({ x: 40, y: 41 })]);
    expect(state.sovereignSiegeEngineStrikeShakeQueue).toHaveLength(1);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]!.delayMs).toBeGreaterThan(WORLDBREAKER_IMPACT_SEC * 1000);
    // A replay of the same broadcast plays nothing twice.
    applySovereignSiegeEngineStrikeAnnouncement(announcement, { state, requestViewRefresh: () => {}, schedule: () => scheduled.push({ delayMs: 0 }), playScreenFlicker: () => { flickers += 1; } });
    expect(flickers).toBe(1);
    expect(state.sovereignSiegeEngineStrikeFxQueue).toHaveLength(1);
    expect(scheduled).toHaveLength(1);
  });

  // Owner, 2026-12-25: popups opened on top of the shot they had just fired, and there were two of them.
  it("shows nothing over the map to the player who fired, and one popup to everyone else", () => {
    const newsFor = (me: string): string[] => {
      const state = createInitialState();
      state.me = me;
      const popups: string[] = [];
      applySovereignSiegeEngineStrikeAnnouncement(announcement, {
        state,
        playScreenFlicker: () => {},
        requestViewRefresh: () => {},
        schedule: (task) => task(),
        showPopup: (info) => popups.push(info.casterName)
      });
      // Everyone, the shooter included, still sees the shot and finds it in World Events.
      expect(state.sovereignSiegeEngineStrikeFxQueue).toHaveLength(1);
      expect(state.sovereignSiegeEngineStrikeAnnouncements).toEqual([expect.objectContaining({ casterName: "Ash", townDestroyed: true })]);
      return popups;
    };
    expect(newsFor("p-ash")).toEqual([]);
    expect(newsFor("p-oak")).toEqual(["Ash"]);
  });
});
