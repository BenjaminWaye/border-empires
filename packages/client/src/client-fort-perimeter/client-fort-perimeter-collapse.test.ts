import { afterEach, describe, expect, it } from "vitest";
import { bind, createState, FakeWebSocket } from "../client-network-init-message/client-network-test-harness.js";
import { createClientOptimisticStateController } from "../client-optimistic-state/client-optimistic-state.js";
import type { Tile } from "../client-types.js";
import { computeFortPerimeterCoverage, fortPerimeterCoverage, fortPerimeterWallEdges, resetFortPerimeterCoverage } from "./client-fort-perimeter.js";
import {
  FORT_PERIMETER_COLLAPSE_MS,
  MAX_FORT_PERIMETER_COLLAPSES,
  createFortPerimeterCollapseTracker,
  fortPerimeterCollapseProgress,
  fortPerimeterCollapses,
  lostFortPerimeterWalls
} from "./client-fort-perimeter-collapse.js";

const tile = (x: number, y: number, extra: Partial<Tile> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", detailLevel: "full", ...extra }) as Tile;
const FORT = { ownerId: "enemy", status: "active", variant: "FORT" } as const;

afterEach(() => resetFortPerimeterCoverage());

// Player report: after an Aether Purge left a fort's tile unclaimed, the
// perimeter wall on the surrounding tiles should come down -- and visibly so.
describe("Aether Purge on a fort tile", () => {
  it("drops the perimeter on the surrounding tiles and lets the old walls fall", () => {
    const state = createState();
    state.me = "me";
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const t = tile(10 + dx, 10 + dy, dx === 0 && dy === 0 ? { fort: { ...FORT } } as Partial<Tile> : {});
        state.tiles.set(`${t.x},${t.y}`, t);
      }
    }
    const { mergeIncomingTileDetail } = createClientOptimisticStateController({
      state, keyFor: (x: number, y: number) => `${x},${y}`, terrainAt: () => "LAND", tileVisibilityStateAt: () => "visible"
    } as Parameters<typeof createClientOptimisticStateController>[0]);
    const ws = new FakeWebSocket();
    bind(state, ws, { mergeIncomingTileDetail });

    expect(fortPerimeterCoverage(state).size).toBe(25);
    // The sim's purge delta: owner cleared, the built fort left standing on the neutral tile.
    ws.emit("message", {
      data: JSON.stringify({ type: "TILE_DELTA", updates: [{ x: 10, y: 10, terrain: "LAND", ownerId: null, ownershipState: null, detailLevel: "full", fortJson: JSON.stringify(FORT) }] })
    });

    const coverage = fortPerimeterCoverage(state);
    expect(coverage.size).toBe(0);
    expect(fortPerimeterWallEdges({ x: 12, y: 10 }, coverage)).toBeUndefined();
    const falling = fortPerimeterCollapses.active(Date.now());
    // The 16 tiles on the old ring's edge had walls; the interior tiles had none.
    expect(falling.size).toBe(16);
    expect(falling.get("12,10")?.edges).toMatchObject({ east: true, north: false, south: false, west: false, variant: "FORT" });
    expect(falling.has("11,10")).toBe(false);
  });
});

describe("lostFortPerimeterWalls", () => {
  const edgesFor = fortPerimeterWallEdges;
  const tilesOf = (...tiles: Tile[]) => new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));
  const fortAt = (x: number, y: number, extra: Partial<Tile> = {}) => tile(x, y, { fort: { ...FORT }, ...extra } as Partial<Tile>);
  const lost = (before: Map<string, Tile>, after: Map<string, Tile>) =>
    lostFortPerimeterWalls(computeFortPerimeterCoverage(before, 0), computeFortPerimeterCoverage(after, 0), after, edgesFor).map((entry) => entry.key).sort();

  it("ignores walls that move because the walled area grew", () => {
    expect(lost(tilesOf(fortAt(10, 10), tile(11, 10)), tilesOf(fortAt(10, 10), tile(11, 10), tile(12, 10)))).toEqual([]);
  });

  it("skips tiles that slipped into fog: losing sight is not the wall falling", () => {
    expect(lost(tilesOf(fortAt(10, 10), tile(11, 10)), tilesOf(fortAt(10, 10, { fogged: true }), tile(11, 10, { fogged: true })))).toEqual([]);
  });

  it("keeps a visible ring still when only the fort behind it went into fog", () => {
    expect(lost(tilesOf(fortAt(10, 10), tile(11, 10), tile(12, 10)), tilesOf(fortAt(10, 10, { fogged: true }), tile(11, 10), tile(12, 10)))).toEqual([]);
  });

  it("does not drop a wall when one ring tile changes hands but the fort stands", () => {
    const before = tilesOf(fortAt(10, 10), tile(11, 10), tile(12, 10));
    const after = tilesOf(fortAt(10, 10), tile(11, 10), tile(12, 10, { ownerId: "me" }));
    expect(lost(before, after)).toEqual([]);
  });

  it("drops the walls of every tile a lost fort covered", () => {
    const before = tilesOf(fortAt(10, 10), tile(11, 10), tile(12, 10));
    const { ownerId: _owner, ownershipState: _state, ...purged } = fortAt(10, 10);
    const after = tilesOf(purged as Tile, tile(11, 10), tile(12, 10));
    expect(lost(before, after)).toEqual(["10,10", "11,10", "12,10"]);
  });
});

describe("fort perimeter coverage resets", () => {
  it("a season or snapshot reset is not read as forts falling", () => {
    const state = createState();
    state.tiles.set("10,10", tile(10, 10, { fort: { ...FORT } } as Partial<Tile>));
    state.tiles.set("11,10", tile(11, 10));
    fortPerimeterCoverage(state);
    state.tiles.clear();
    resetFortPerimeterCoverage();
    state.tiles.set("10,10", tile(10, 10, { ownerId: "someone-else", fort: { ...FORT, ownerId: "someone-else" } } as Partial<Tile>));
    state.tilesRevision += 1;
    fortPerimeterCoverage(state);
    expect(fortPerimeterCollapses.active(Date.now()).size).toBe(0);
  });
});

describe("fort perimeter collapse tracker", () => {
  const entry = (i: number) => ({ key: `${i},0`, x: i, y: 0, edges: { north: true, east: false, south: false, west: false, variant: "FORT" as const } });

  it("expires a collapse once it has fallen", () => {
    const tracker = createFortPerimeterCollapseTracker();
    tracker.record([entry(1)], 1_000);
    expect(fortPerimeterCollapseProgress(tracker.active(1_000).get("1,0")!, 1_000 + FORT_PERIMETER_COLLAPSE_MS / 2)).toBeCloseTo(0.5);
    expect(tracker.active(1_000 + FORT_PERIMETER_COLLAPSE_MS).size).toBe(0);
  });

  it("cancels a fall once the tile is walled again", () => {
    const tracker = createFortPerimeterCollapseTracker();
    tracker.record([entry(1), entry(2)], 0);
    tracker.record([], 10, (key) => key === "1,0");
    expect([...tracker.active(10).keys()]).toEqual(["2,0"]);
  });

  it("still refreshes a tracked tile when the cap is reached", () => {
    const tracker = createFortPerimeterCollapseTracker();
    tracker.record(Array.from({ length: MAX_FORT_PERIMETER_COLLAPSES }, (_, i) => entry(i)), 0);
    tracker.record([entry(3)], 500);
    expect(tracker.active(500).get("3,0")?.startedAt).toBe(500);
  });

  it("bounds how many collapses it tracks", () => {
    const tracker = createFortPerimeterCollapseTracker();
    tracker.record(Array.from({ length: MAX_FORT_PERIMETER_COLLAPSES + 50 }, (_, i) => entry(i)), 0);
    expect(tracker.active(0).size).toBe(MAX_FORT_PERIMETER_COLLAPSES);
  });
});
