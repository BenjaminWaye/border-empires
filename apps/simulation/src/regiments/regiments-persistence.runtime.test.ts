import { describe, expect, it } from "vitest";
import type { RegimentState } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";

// Regiments live on the player record; they must survive a snapshot -> cold boot round trip
// (runtime-snapshot-sections.ts -> runtime-hydration.ts) and show in exportState.
const regiments: RegimentState[] = [
  { id: "rg-a-0", homeX: 4, homeY: 5, size: 100, status: "TRAINING", readyAt: 9_000 },
  { id: "rg-a-1", homeX: 4, homeY: 5, size: 100, status: "MARCHING", targetX: 8, targetY: 5, departedAt: 1_000, arrivesAt: 241_000 }
];

const humanPlayer = (id: string) => ({
  id,
  isAi: false,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  regiments: structuredClone(regiments)
});

describe("regiments persistence", () => {
  it("keeps a House's regiments across a snapshot round trip", () => {
    const runtime = new SimulationRuntime({ now: () => 1_000, initialPlayers: new Map([["p1", humanPlayer("p1")]]), seedTiles: new Map(), initialState: { tiles: [], activeLocks: [] } });
    expect(runtime.exportState().players.find((player) => player.id === "p1")?.regiments).toEqual(regiments);

    const sections = runtime.exportSnapshotSections();
    const restarted = new SimulationRuntime({ now: () => 2_000, seedTiles: new Map(), initialState: sections.initialState });
    expect(restarted.exportState().players.find((player) => player.id === "p1")?.regiments).toEqual(regiments);
  });
});
