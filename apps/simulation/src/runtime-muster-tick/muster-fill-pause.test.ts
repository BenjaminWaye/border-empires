import { afcModuleFixtureTile } from "../runtime/runtime.test-helpers.js";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { MUSTER_BASE_RATE_PER_MIN, type MusterState } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { musterFillPausedCount } from "./muster-fill-pause.js";

// Playtest Run 7 (PR 6): a stopped / awaiting-orders flag kept refilling from the pool to its cap.
const makePlayer = (id: string, manpower: number) => ({
  id,
  isAi: false,
  points: 10_000,
  manpower,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

const runtimeWithFlags = (flags: ReadonlyArray<{ x: number; muster: Partial<MusterState> }>, isAi = false) => {
  let nowMs = 1_000;
  const runtime = new SimulationRuntime({
    now: () => nowMs,
    initialPlayers: new Map([["player-1", { ...makePlayer("player-1", 10_000), isAi }]]),
    initialState: {
      tiles: [
        afcModuleFixtureTile("player-1"),
        { x: 12, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET" as const, populationTier: "TOWN" as const } },
        ...flags.map(({ x, muster }) => ({
          x,
          y: 10,
          terrain: "LAND" as const,
          ownerId: "player-1",
          ownershipState: "SETTLED" as const,
          muster: { ownerId: "player-1", amount: 10, mode: "HOLD" as const, updatedAt: 1_000, setAt: 1_000, ...muster }
        }))
      ],
      activeLocks: []
    }
  });
  return { runtime, advance: (ms: number) => { nowMs += ms; return nowMs; } };
};

const musterAt = (runtime: SimulationRuntime, x: number): MusterState | undefined => {
  const tile = runtime.exportState().tiles.find((entry) => entry.x === x && entry.y === 10);
  return tile?.musterJson ? (JSON.parse(tile.musterJson) as MusterState) : undefined;
};

const pool = (runtime: SimulationRuntime): number => runtime.exportPlayerDebugSnapshot().find((p) => p.id === "player-1")!.manpower;

describe("a stopped or awaiting-orders flag pauses its fill", () => {
  it.each([
    ["is stopped short", { marchStopped: { x: 30, y: 10, at: 1_000 } }],
    ["is awaiting orders", { awaitingOrders: { at: 1_000 } }]
  ])("a flag that %s doesn't grow or draw the pool over a tick", (_label, marks) => {
    const { runtime, advance } = runtimeWithFlags([{ x: 10, muster: marks }]);
    const pausedBefore = musterFillPausedCount();
    const poolBefore = pool(runtime);
    runtime.tickMuster(advance(60_000));

    const muster = musterAt(runtime, 10);
    expect(muster?.amount).toBe(10);
    expect(muster?.ratePerMin).toBe(0);
    expect(pool(runtime)).toBeGreaterThanOrEqual(poolBefore);
    expect(musterFillPausedCount()).toBe(pausedBefore + 1);
  });

  it("gives a paused flag's throughput share to the flags still filling", () => {
    const { runtime, advance } = runtimeWithFlags([
      { x: 10, muster: { awaitingOrders: { at: 1_000 } } },
      { x: 11, muster: {} }
    ]);
    runtime.tickMuster(advance(30_000));
    expect(musterAt(runtime, 11)?.ratePerMin).toBeCloseTo(MUSTER_BASE_RATE_PER_MIN, 3);
    expect(musterAt(runtime, 11)?.amount).toBeCloseTo(10 + MUSTER_BASE_RATE_PER_MIN / 2, 2);
    expect(musterAt(runtime, 10)?.amount).toBe(10);
  });

  it("leaves AI flags filling: their planner gives new orders on its own", () => {
    const { runtime, advance } = runtimeWithFlags([{ x: 10, muster: { marchStopped: { x: 30, y: 10, at: 1_000 } } }], true);
    runtime.tickMuster(advance(30_000));
    expect(musterAt(runtime, 10)?.amount ?? 0).toBeGreaterThan(10);
  });

  it("resumes filling once the player gives the flag new orders", async () => {
    const { runtime, advance } = runtimeWithFlags([{ x: 10, muster: { awaitingOrders: { at: 1_000 } } }]);
    runtime.submitCommand({
      commandId: "set-orders",
      sessionId: "session-1",
      playerId: "player-1",
      clientSeq: 1,
      issuedAt: 1_000,
      type: "SET_MUSTER",
      payloadJson: JSON.stringify({ x: 10, y: 10, mode: "HOLD", focus: "NONE" })
    });
    await Promise.resolve();
    runtime.tickMuster(advance(30_000));
    expect(musterAt(runtime, 10)?.awaitingOrders).toBeUndefined();
    expect(musterAt(runtime, 10)?.amount ?? 0).toBeGreaterThan(10);
  });
});
