import { describe, expect, it } from "vitest";
import { applyInitManpowerFields, applyPlayerUpdateManpowerFields, type PlayerUpdateManpowerState } from "./client-player-update-manpower.js";

const baseState = (): PlayerUpdateManpowerState => ({
  manpower: 100,
  nextManpowerBatchAmount: undefined,
  nextManpowerBatchAmountAt: undefined,
  manpowerSyncedAt: undefined,
  manpowerCap: 150,
  manpowerRegenPerMinute: 0.2,
  logisticsThroughputPerMinute: 0.2,
  expandManpowerCost: 10,
  expandPriceAnchors: [],
  expandDistanceCostMult: 1,
  settleManpowerCost: 20,
  instantGarrisonsRemaining: 0,
  devQueueManpowerReservedTileKeys: new Set<string>()
});

describe("applyPlayerUpdateManpowerFields", () => {
  it("takes the base EXPAND price from PLAYER_UPDATE", () => {
    const state = baseState();
    applyPlayerUpdateManpowerFields(state, { type: "PLAYER_UPDATE", manpower: 80, expandManpowerCost: 50 });
    expect(state.expandManpowerCost).toBe(50);
    expect(state.manpower).toBe(80);
  });

  it("takes the EXPAND price anchors and distance multiplier, dropping malformed anchors", () => {
    const state = baseState();
    applyPlayerUpdateManpowerFields(state, {
      expandPriceAnchors: [{ x: 3, y: 4 }, { x: "5", y: 6 }, null, { x: 7 }],
      expandDistanceCostMult: 0.5
    });
    expect(state.expandPriceAnchors).toEqual([{ x: 3, y: 4 }]);
    expect(state.expandDistanceCostMult).toBe(0.5);
    applyPlayerUpdateManpowerFields(state, { expandPriceAnchors: "nope", expandDistanceCostMult: "x" });
    expect(state.expandPriceAnchors).toEqual([{ x: 3, y: 4 }]);
    expect(state.expandDistanceCostMult).toBe(0.5);
  });

  it("keeps the last value for fields the message omits", () => {
    const state = baseState();
    state.expandManpowerCost = 15;
    applyPlayerUpdateManpowerFields(state, { type: "PLAYER_UPDATE", manpowerCap: 300 });
    expect(state.expandManpowerCost).toBe(15);
    expect(state.manpowerCap).toBe(300);
    expect(state.manpower).toBe(100);
  });
});

it("keeps a projected batch current through PLAYER_UPDATE", () => {
  const state = baseState();
  applyPlayerUpdateManpowerFields(state, { nextManpowerBatchAmount: 1 }, 5_000);
  expect(state.nextManpowerBatchAmount).toBe(1);
  expect(state.nextManpowerBatchAmountAt).toBe(5_000);
  applyPlayerUpdateManpowerFields(state, { nextManpowerBatchAmount: 0 });
  expect(state.nextManpowerBatchAmount).toBe(0);
});

it("tracks which queued tiles the server holds manpower for", () => {
  const state = baseState();
  applyPlayerUpdateManpowerFields(state, {
    devQueue: [
      { tileKey: "1,1", kind: "SETTLE", manpowerReserved: true },
      { tileKey: "2,2", kind: "SETTLE", awaitingManpower: true }
    ]
  });
  expect([...state.devQueueManpowerReservedTileKeys]).toEqual(["1,1"]);
  // A message without devQueue keeps the last known set.
  applyPlayerUpdateManpowerFields(state, { manpower: 5 });
  expect([...state.devQueueManpowerReservedTileKeys]).toEqual(["1,1"]);
});

describe("manpowerSyncedAt", () => {
  it("records when PLAYER_UPDATE or INIT last carried the pool", () => {
    const state = baseState();
    applyPlayerUpdateManpowerFields(state, { manpowerCap: 200 }, 1_000);
    expect(state.manpowerSyncedAt).toBeUndefined();
    applyPlayerUpdateManpowerFields(state, { manpower: 120 }, 2_000);
    expect(state.manpowerSyncedAt).toBe(2_000);
    applyInitManpowerFields(state, { manpower: 50, manpowerCap: 300, manpowerRegenPerMinute: 1 }, 3_000);
    expect(state).toMatchObject({ manpower: 50, manpowerCap: 300, manpowerRegenPerMinute: 1, nextManpowerBatchAmount: undefined, manpowerSyncedAt: 3_000 });
  });
});
