import { describe, expect, it } from "vitest";
import { isForestTileAt, isHillsTileAt, setWorldSeed, type ScoutDronePayload, type ScoutReportFindings } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";

// The report against the real vision code: hills see one tile further, a landmark is revealed with the tile
// beside it, and mountains block sight. The harness tests reveal a plain square, so they can't see any of this.
const human = {
  id: "player-1",
  isAi: false,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
};

const HALF_WIDTH = 6;
const LENGTH = 30;

/** A forest-free strip of the generated world whose centre row has hills exactly where `wanted` asks. */
const findStrip = (wanted: (hillsAt: (dx: number) => boolean) => boolean): { x: number; y: number } => {
  setWorldSeed(42);
  for (let y = 20; y < 420; y += 1) {
    for (let x = 20; x < 400; x += 1) {
      if (!wanted((dx) => isHillsTileAt(x + dx, y))) continue;
      let clear = true;
      for (let dy = -HALF_WIDTH; clear && dy <= HALF_WIDTH; dy += 1) for (let dx = 0; clear && dx <= LENGTH; dx += 1) clear = !isForestTileAt(x + dx, y + dy);
      if (clear) return { x, y };
    }
  }
  throw new Error("no such strip in the generated world");
};

/** Land around the strip, with the player's AFC at its start. */
const stripTiles = (at: { x: number; y: number }, extra: (dx: number, dy: number) => Partial<DomainTileState> | undefined): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let dy = -HALF_WIDTH; dy <= HALF_WIDTH; dy += 1) for (let dx = 0; dx <= LENGTH; dx += 1) {
    const home = dx === 0 && dy === 0;
    tiles.push({
      x: at.x + dx,
      y: at.y + dy,
      terrain: "LAND",
      ...(home ? { ownerId: "player-1", ownershipState: "SETTLED" as const, afc: { ownerId: "player-1", status: "active" as const } } : {}),
      ...extra(dx, dy)
    });
  }
  return tiles;
};

const world = (tiles: DomainTileState[]) => {
  let now = 1_000;
  let last: ScoutDronePayload | undefined;
  const runtime = new SimulationRuntime({ now: () => now, initialPlayers: new Map([["player-1", human]]), seedTiles: new Map(), initialState: { tiles, activeLocks: [] } });
  runtime.onEvent((event) => {
    if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "SCOUT_DRONE") last = JSON.parse(event.payloadJson) as ScoutDronePayload;
  });
  runtime.tickWatchtowerReveals(now);
  let flown = 0;
  /** Flies there and home, one tick per step, and returns the report. */
  return async (x: number, y: number): Promise<ScoutReportFindings> => {
    flown += 1;
    runtime.submitCommand({ commandId: `explore-${flown}`, sessionId: "s", playerId: "player-1", clientSeq: flown, issuedAt: now, type: "EXPLORE", payloadJson: JSON.stringify({ x, y }) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const flight = last!.flight!;
    expect(flight).toMatchObject({ targetX: x, targetY: y });
    for (const step of flight.steps) {
      now = step.at;
      runtime.tickWatchtowerReveals(now);
    }
    now = flight.landsAt;
    runtime.tickWatchtowerReveals(now);
    return last!.report!;
  };
};

describe("scout report finds, with real vision", () => {
  it("counts a new town first revealed from a hill, five tiles ahead", async () => {
    const at = findStrip((hills) => hills(10));
    const fly = world(stripTiles(at, (dx, dy) => (dx === 15 && dy === 0 ? { town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] } : undefined)));
    expect(await fly(at.x + 18, at.y)).toMatchObject({ towns: 1, focusX: at.x + 15, focusY: at.y });
    expect(await fly(at.x + 18, at.y)).toMatchObject({ towns: 0, tilesExplored: 0 });
  });

  it("does not find what a mountain range hides, on any flight", async () => {
    const at = findStrip((hills) => Array.from({ length: 19 }, (_, dx) => dx).every((dx) => !hills(dx)));
    const fly = world(stripTiles(at, (dx, dy) => (dy === 2 ? { terrain: "MOUNTAIN" } : dy === 3 && dx === 10 ? { resource: "FARM" } : dy === -3 && dx === 10 ? { resource: "FARM" } : undefined)));
    const first = await fly(at.x + 15, at.y);
    expect(first).toMatchObject({ resourceTiles: 1, sites: { resources: { FARM: [{ x: at.x + 10, y: at.y - 3 }] } } });
    expect(await fly(at.x + 15, at.y)).toMatchObject({ resourceTiles: 0, tilesExplored: 0 });
  });
});
