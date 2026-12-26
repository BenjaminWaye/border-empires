import { afcModuleFixtureTile } from "../runtime/runtime.test-helpers.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});
// The regiments switch is read when used; set it only while this file runs, so it can't leak into other files
// that share the test worker.
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

import type { MusterState } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";

// Owner 2026-12-23, "Regiments only": with standing regiments on, a human's flag holds what regiments bring it and
// never refills from the pool. Before this, a flag kept drawing the pool at the base rate up to its cap.
const runtimeWithFlag = (isAi: boolean) => {
  let nowMs = 1_000;
  const runtime = new SimulationRuntime({
    now: () => nowMs,
    initialPlayers: new Map([[
      "player-1",
      {
        id: "player-1",
        isAi,
        points: 10_000,
        manpower: 10_000,
        techIds: new Set<string>(),
        domainIds: new Set<string>(),
        mods: { attack: 1, defense: 1, income: 1, vision: 1 },
        techRootId: "rewrite-local",
        allies: new Set<string>()
      }
    ]]),
    initialState: {
      tiles: [
        afcModuleFixtureTile("player-1"),
        { x: 12, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET" as const, populationTier: "TOWN" as const } },
        {
          x: 10,
          y: 10,
          terrain: "LAND" as const,
          ownerId: "player-1",
          ownershipState: "SETTLED" as const,
          muster: { ownerId: "player-1", amount: 100, mode: "HOLD" as const, updatedAt: 1_000, setAt: 1_000 }
        }
      ],
      activeLocks: []
    }
  });
  return { runtime, advance: (ms: number) => { nowMs += ms; return nowMs; } };
};

const musterAt = (runtime: SimulationRuntime): MusterState | undefined => {
  const tile = runtime.exportState().tiles.find((entry) => entry.x === 10 && entry.y === 10);
  return tile?.musterJson ? (JSON.parse(tile.musterJson) as MusterState) : undefined;
};

const pool = (runtime: SimulationRuntime): number => runtime.exportPlayerDebugSnapshot().find((p) => p.id === "player-1")!.manpower;

describe("with regiments on, flags fill only from regiments", () => {
  it("a human's flag keeps what it holds and draws nothing from the pool", () => {
    const { runtime, advance } = runtimeWithFlag(false);
    const poolBefore = pool(runtime);
    runtime.tickMuster(advance(60_000));
    expect(musterAt(runtime)?.amount).toBe(100);
    expect(musterAt(runtime)?.ratePerMin).toBe(0);
    expect(pool(runtime)).toBeGreaterThanOrEqual(poolBefore);
  });

  it("an AI flag still fills from the pool: the AI doesn't train regiments", () => {
    const { runtime, advance } = runtimeWithFlag(true);
    runtime.tickMuster(advance(60_000));
    expect(musterAt(runtime)?.amount ?? 0).toBeGreaterThan(100);
  });
});
