import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";

// A strait: every column is land except x = 13, sea from top to bottom.
vi.mock("@border-empires/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@border-empires/shared")>()),
  worldSeedWasSet: () => true,
  terrainAt: (x: number) => (x === 13 ? "SEA" : "LAND")
}));

const { rememberedTerrainAt } = await import("./client-remembered-terrain.js");
const { planWaypoint } = await import("../client-waypoint-planner/client-waypoint-planner.js");
const { formatWaypointSummary } = await import("../client-waypoint-menu-actions/client-waypoint-menu-actions.js");
const { computeMiniMapViewBox } = await import("../client-minimap/client-minimap-view-box.js");

const keyFor = (x: number, y: number): string => `${x},${y}`;
const home: Tile = { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
const strip = (): Set<string> => {
  const seen = new Set<string>();
  for (let x = 9; x <= 17; x += 1) for (let y = 0; y < 320; y += 1) seen.add(keyFor(x, y));
  return seen;
};
const stateWith = (discoveredTiles: Set<string>) => ({
  me: "me",
  tiles: new Map([[keyFor(10, 10), home]]),
  dockPairs: [],
  allies: [],
  activeTruces: [],
  domainIds: [],
  discoveredTiles
});

afterEach(() => vi.restoreAllMocks());

describe("terrain remembered from an earlier session", () => {
  it("answers only for explored ground this session holds no tile for", () => {
    const state = stateWith(new Set([keyFor(10, 10), keyFor(13, 10)]));
    expect(rememberedTerrainAt(state, 13, 10)).toBe("SEA");
    expect(rememberedTerrainAt(state, 10, 10)).toBeUndefined();
    expect(rememberedTerrainAt(state, 14, 10)).toBeUndefined();
  });

  // Regression (fast playtest run 5, pt-explorer): after a reload Expand To quoted a straight line over charted sea.
  it("does not route Expand To across sea explored before the reload", () => {
    const plan = planWaypoint({ x: 16, y: 10 }, { state: stateWith(strip()) as never, keyFor });
    expect(plan.steps.some((step) => step.target.x === 13)).toBe(false);
    expect(planWaypoint({ x: 13, y: 10 }, { state: stateWith(strip()) as never, keyFor }).blockReason).toBe("TARGET_BARRIER");
  });

  it("still routes over unexplored ground and says how much of the way is unexplored", () => {
    const plan = planWaypoint({ x: 12, y: 16 }, { state: stateWith(new Set([keyFor(10, 10), keyFor(11, 11)])) as never, keyFor });
    expect(plan.reachable).toBe(true);
    expect(plan.unexploredCount).toBe(5);
    expect(formatWaypointSummary(plan)).toMatch(/^6 expand \(5 unexplored\) — about /);
  });

  // Regression (fast playtest run 6): 500 manpower quoted straight over an unexplored strait, 985 once the line met it.
  it("does not plan a line over unexplored sea, and never gives away what the target is", () => {
    const state = stateWith(new Set([keyFor(10, 10)])) as never;
    expect(planWaypoint({ x: 16, y: 10 }, { state, keyFor }).steps.some((step) => step.target.x === 13)).toBe(false);
    expect(planWaypoint({ x: 13, y: 10 }, { state, keyFor }).reachable).toBe(true);
  });

  it("frames charted ground on the Map screen, and again once more is explored", () => {
    const discovered = new Set([keyFor(10, 10), keyFor(200, 100)]);
    const args = { tiles: new Map([[keyFor(10, 10), home]]), discovered, fogDisabled: false, canvasW: 200, canvasH: 200 };
    const box = computeMiniMapViewBox(args);
    expect((200 - box.x0 + 640) % 640).toBeLessThan(box.w);
    discovered.add(keyFor(300, 100));
    const wider = computeMiniMapViewBox(args);
    expect((300 - wider.x0 + 640) % 640).toBeLessThan(wider.w);
  });
});
