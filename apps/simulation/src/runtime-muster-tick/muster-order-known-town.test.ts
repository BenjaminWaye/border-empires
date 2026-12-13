import { afcModuleFixtureTile } from "../runtime/runtime.test-helpers.js";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { SimulationRuntime } from "../runtime/runtime.js";
import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { BARBARIAN_PLAYER_ID } from "../ai/system-job-barbarian-planner.js";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

type SeedTileInput = RecoveredSimulationState["tiles"][number];

const makePlayer = (id: string) => ({
  id,
  isAi: false,
  points: 10_000,
  manpower: 150,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

/** player-1's explored memory: just these tiles, as runs (unexplored count, explored count, ...). */
const exploredRuns = (tiles: Array<{ x: number; y: number }>) => {
  const cells = tiles.map(({ x, y }) => y * WORLD_WIDTH + x).sort((a, b) => a - b);
  const runs: number[] = [];
  let at = 0;
  for (const cell of cells) {
    runs.push(cell - at, 1);
    at = cell + 1;
  }
  return [{ playerId: "player-1", width: WORLD_WIDTH, height: WORLD_HEIGHT, runs }];
};

// Screenshot 2026-12-13: a Take towns flag beside an Insurgent town five tiles off said "No enemy town or
// House land in sight" and never moved. Territory sees one tile past owned land, so the town and the
// Insurgent land around it sat in the fog, though the player had seen them. Flag at (50,50) on own land
// (48..50, 50); neutral (47,50); Insurgent land (46,50) and their town (45,50), both out of vision.
const scenario = (explored: boolean) => {
  const tiles: SeedTileInput[] = [
    { x: 50, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: 100, updatedAt: 1_000, mode: "ADVANCE", focus: "TOWNS" } },
    { x: 49, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
    { x: 48, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
    { x: 47, y: 50, terrain: "LAND" },
    { x: 46, y: 50, terrain: "LAND", ownerId: BARBARIAN_PLAYER_ID, ownershipState: "BARBARIAN" },
    { x: 45, y: 50, terrain: "LAND", ownerId: BARBARIAN_PLAYER_ID, ownershipState: "BARBARIAN", town: { type: "MARKET", populationTier: "TOWN" } }
  ];
  return new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["player-1", makePlayer("player-1")], [BARBARIAN_PLAYER_ID, { ...makePlayer(BARBARIAN_PLAYER_ID), isAi: true }]]),
    initialState: {
      tiles: [afcModuleFixtureTile("player-1"), ...tiles],
      activeLocks: [],
      ...(explored ? { exploredTiles: exploredRuns([{ x: 45, y: 50 }, { x: 46, y: 50 }]) } : {})
    }
  });
};

// The muster-fired commands, as "ACTION:x,y".
const musterCommands = (runtime: SimulationRuntime): string[] => {
  const seen: SimulationEvent[] = [];
  runtime.onEvent((event) => seen.push(event));
  runtime.tickMuster(1_000);
  return seen
    .filter((event): event is Extract<SimulationEvent, { eventType: "COMMAND_ACCEPTED" }> => event.eventType === "COMMAND_ACCEPTED" && /:muster-(advance|march):/.test(event.commandId))
    .map((command) => `${command.actionType}:${command.targetX},${command.targetY}`);
};

describe("Take towns and a town known in the fog", () => {
  it("closes in on an Insurgent town the player has seen, though it is in the fog now", () => {
    expect(musterCommands(scenario(true))).toEqual(["EXPAND:47,50"]);
  });

  it("still ignores a town the player has never seen", () => {
    expect(musterCommands(scenario(false))).toEqual([]);
  });
});
