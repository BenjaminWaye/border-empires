import { describe, expect, it, vi } from "vitest";
import { structureBuildDurationMs } from "@border-empires/shared";

import { SimulationRuntime } from "../runtime/runtime.js";

// Regression: every build, forts included, was refused inside an AFC's 3×3
// footprint, so an AFC could never be fortified. A fort may now go on the AFC
// tile itself, which every attack on the site fights over. Footprint tiles,
// other builds and relic sites stay closed.

const player = {
  id: "player-1",
  isAi: false,
  points: 100_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
};

const owned = { terrain: "LAND" as const, ownerId: "player-1", ownershipState: "SETTLED" as const };
const afc = { ownerId: "player-1", status: "active" as const, activatedAt: 0, modules: [], houseModules: [] };

const build = async (centre: object, structureType: string, x: number, y: number) => {
  const tiles: object[] = [
    { x: 10, y: 10, ...owned, ...centre },
    // FOOD slots for the Palisade, and an AFC away from the site to keep construction open.
    ...[30, 31, 32, 33].map((x) => ({ x, y: 30, ...owned, resource: "FARM" as const })),
    { x: 40, y: 40, ...owned, afc }
  ];
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dy = -2; dy <= 2; dy += 1) if (dx || dy) tiles.push({ x: 10 + dx, y: 10 + dy, ...owned });
  }
  const runtime = new SimulationRuntime({
    now: () => Date.now(),
    initialPlayers: new Map([["player-1", { ...player, techIds: new Set<string>() }]]),
    seedTiles: new Map(),
    initialState: { tiles: tiles as never, activeLocks: [] }
  });
  const rejections: string[] = [];
  runtime.onEvent((event) => {
    if (event.eventType === "COMMAND_REJECTED") rejections.push(event.message);
  });
  runtime.submitCommand({
    commandId: "build-1",
    sessionId: "session-1",
    playerId: "player-1",
    clientSeq: 0,
    issuedAt: Date.now(),
    type: "BUILD_STRUCTURE" as never,
    payloadJson: JSON.stringify({ x, y, structureType })
  });
  await Promise.resolve();
  vi.advanceTimersByTime(structureBuildDurationMs("PALISADE"));
  await Promise.resolve();
  const fortAt = (tx: number, ty: number) => {
    const tile = runtime.exportVisibleStateForPlayer("player-1").tiles.find((t) => t.x === tx && t.y === ty) as unknown as { fortJson?: string } | undefined;
    return tile?.fortJson ? JSON.parse(tile.fortJson) : undefined;
  };
  return { rejections, fortAt };
};

describe("fortifying an AFC site", () => {
  it("builds a Palisade on the AFC itself", async () => {
    vi.useFakeTimers();
    try {
      const result = await build({ afc }, "PALISADE", 10, 10);
      expect(result.rejections).toEqual([]);
      expect(result.fortAt(10, 10)).toMatchObject({ ownerId: "player-1", variant: "PALISADE", status: "active" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a fort off the AFC's footprint tiles", async () => {
    vi.useFakeTimers();
    try {
      const result = await build({ afc }, "PALISADE", 11, 9);
      expect(result.rejections).toEqual(["Cannot build inside an AFC footprint"]);
      expect(result.fortAt(11, 9)).toBeUndefined();
      expect(result.fortAt(10, 10)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still keeps other builds off the AFC site", async () => {
    vi.useFakeTimers();
    try {
      const result = await build({ afc }, "OBSERVATORY", 11, 10);
      expect(result.rejections.length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still keeps forts off a relic site", async () => {
    vi.useFakeTimers();
    try {
      const result = await build({ naturalWonder: { type: "WARPRESS" } }, "PALISADE", 10, 10);
      expect(result.rejections).toEqual(["Cannot build inside a relic footprint"]);
      expect(result.fortAt(10, 10)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
