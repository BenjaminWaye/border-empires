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
type Xy = { x: number; y: number };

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
const exploredRuns = (tiles: Xy[]) => {
  const cells = tiles.map(({ x, y }) => y * WORLD_WIDTH + x).sort((a, b) => a - b);
  const runs: number[] = [];
  let at = 0;
  for (const cell of cells) {
    runs.push(cell - at, 1);
    at = cell + 1;
  }
  return [{ playerId: "player-1", width: WORLD_WIDTH, height: WORLD_HEIGHT, runs }];
};

const TOWN = { type: "MARKET" as const, populationTier: "TOWN" as const };
const flagTile: SeedTileInput = { x: 50, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: 100, updatedAt: 1_000, mode: "ADVANCE", focus: "TOWNS" } };
const own = (x: number, y: number): SeedTileInput => ({ x, y, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" });
const camp = (x: number, y: number, extra: Partial<SeedTileInput> = {}): SeedTileInput => ({ x, y, terrain: "LAND", ownerId: BARBARIAN_PLAYER_ID, ownershipState: "SETTLED", ...extra });

// Screenshot 2026-12-13: a Take towns flag beside an Insurgent town five tiles off said "No enemy town or
// House land in sight" and never moved. Territory sees one tile past owned land, so the town and the
// garrisoned (SETTLED) camp land around it sat in the fog, though the player had seen them. Flag at (50,50)
// on own land (48..50, 50); neutral (47,50); camp land (46,50) and the camp's town (45,50), out of vision.
const scenario = (options: { remembered?: { ownerId: string }; townOwner?: string; explored?: Xy[]; extraTiles?: SeedTileInput[]; gap?: "LAND" | "SEA" } = {}) => {
  const tiles: SeedTileInput[] = [
    flagTile,
    own(49, 50),
    own(48, 50),
    { x: 47, y: 50, terrain: options.gap ?? "LAND" },
    camp(46, 50),
    camp(45, 50, { ownerId: options.townOwner ?? BARBARIAN_PLAYER_ID, town: TOWN }),
    ...(options.extraTiles ?? [])
  ];
  const remembered = options.remembered
    ? [{ playerId: "player-1", x: 45, y: 50, terrain: "LAND" as const, ownerId: options.remembered.ownerId, ownershipState: "SETTLED" as const, town: TOWN }]
    : [];
  return new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", makePlayer("player-1")],
      ["player-2", makePlayer("player-2")],
      // barbarian-1 is isAi:false in production, by design.
      [BARBARIAN_PLAYER_ID, makePlayer(BARBARIAN_PLAYER_ID)]
    ]),
    initialState: {
      tiles: [afcModuleFixtureTile("player-1"), ...tiles],
      activeLocks: [],
      exploredTiles: exploredRuns(options.explored ?? (options.remembered ? [{ x: 45, y: 50 }, { x: 46, y: 50 }] : [])),
      rememberedTiles: remembered
    } as RecoveredSimulationState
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

describe("Take towns and a town remembered in the fog", () => {
  it("closes in on an Insurgent camp town the player remembers, across its garrisoned land", () => {
    expect(musterCommands(scenario({ remembered: { ownerId: BARBARIAN_PLAYER_ID } }))).toEqual(["EXPAND:47,50"]);
  });

  it("ignores a town the player has never seen", () => {
    expect(musterCommands(scenario())).toEqual([]);
  });

  it("ignores a town founded where the player looked before it stood there", () => {
    expect(musterCommands(scenario({ explored: [{ x: 45, y: 50 }, { x: 46, y: 50 }] }))).toEqual([]);
  });

  it("ignores a remembered town that has changed hands since, rather than act on what the fog hides", () => {
    // Captured by player-2, whose land elsewhere touches player-1's: the flag must not start that war unseen.
    const rival: SeedTileInput = { x: 51, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" };
    const commands = musterCommands(scenario({ remembered: { ownerId: BARBARIAN_PLAYER_ID }, townOwner: "player-2", extraTiles: [rival] }));
    expect(commands).not.toContain("EXPAND:47,50");
  });

  it("keeps digging into a House it can reach when the only remembered town is across water", () => {
    // Sea at (47,50) cuts the camp off; player-2's land touches player-1's at (51,50).
    const rival: SeedTileInput = { x: 51, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" };
    const sea = scenario({ remembered: { ownerId: BARBARIAN_PLAYER_ID }, extraTiles: [rival], gap: "SEA" });
    expect(musterCommands(sea)).toEqual(["ATTACK:51,50"]);
  });
});
