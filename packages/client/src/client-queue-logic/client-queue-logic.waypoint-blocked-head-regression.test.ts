import { describe, expect, it, vi } from "vitest";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { trackerWaypoints } from "../client-hud-v2/client-hud-v2-waypoint-status.js";
import { topUpFromWaypoint } from "./client-queue-logic.js";

// First-15 playtest round 2: three queued expansions sat still for six minutes with Dev 0/3 free and nothing on
// screen. Only the head waypoint runs, and a head the planner could not reach (NO_PATH) stayed at the head, silently,
// holding every expansion behind it.

const keyFor = (x: number, y: number): string => `${x},${y}`;
const land = (x: number, y: number, ownerId = ""): Tile =>
  ({ x, y, ownerId, terrain: "LAND", ownershipState: ownerId ? "SETTLED" : "FRONTIER" }) as unknown as Tile;
const freshPlan = (target: { x: number; y: number }) => ({ target, steps: [], totalGold: 0, totalManpower: 0, totalDurationMs: 0, expandCount: 1, attackCount: 0, reachable: true });

/** One owned tile at (0,5) and a strip of land east of it; (6,5) is land ringed by sea, so no path reaches it. */
const stateWith = (targets: Array<{ x: number; y: number }>): ClientState => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_000;
  state.tiles = new Map<string, Tile>([[keyFor(0, 5), land(0, 5, "me")]]);
  for (let x = 1; x <= 9; x += 1) state.tiles.set(keyFor(x, 5), land(x, 5));
  for (let x = 5; x <= 7; x += 1) for (let y = 4; y <= 6; y += 1) {
    if (x !== 6 || y !== 5) state.tiles.set(keyFor(x, y), { ...land(x, y), terrain: "SEA" } as Tile);
  }
  const reach = new Set<string>();
  for (let x = -12; x <= 12; x += 1) for (let y = 0; y <= 12; y += 1) reach.add(keyFor(x, y));
  state.serverReach = reach;
  state.serverReachRevision = 1;
  state.waypoint = targets.map((target) => ({ target, plan: freshPlan(target) }));
  return state;
};

describe("a queued expansion the planner can't reach", () => {
  it("steps aside so the expansions behind it run, and says why", () => {
    const state = stateWith([{ x: 6, y: 5 }, { x: 2, y: 5 }]);
    const pushFeed = vi.fn();

    topUpFromWaypoint(state, keyFor, pushFeed);
    expect(state.waypoint.map((w) => keyFor(w.target.x, w.target.y))).toEqual(["2,5", "6,5"]);
    expect(pushFeed).toHaveBeenCalledTimes(1);

    // The reachable one now claims its first tile.
    expect(topUpFromWaypoint(state, keyFor, pushFeed)).toBe(true);
    expect(state.actionQueue.map((entry) => keyFor(entry.x, entry.y))).toEqual(["1,5"]);

    const rows = trackerWaypoints(state.waypoint);
    expect(rows[0]).toMatchObject({ x: 2, y: 5, waiting: false });
    expect(rows[1]).toMatchObject({ x: 6, y: 5, waiting: true });
    expect(rows[1]?.status).toMatch(/no way there/i);
  });

  it("alone, stays queued with its reason shown, announced once", () => {
    const state = stateWith([{ x: 6, y: 5 }]);
    const pushFeed = vi.fn();
    for (let i = 0; i < 5; i += 1) topUpFromWaypoint(state, keyFor, pushFeed);
    expect(state.waypoint).toHaveLength(1);
    expect(pushFeed).toHaveBeenCalledTimes(1);
    expect(trackerWaypoints(state.waypoint)[0]).toMatchObject({ waiting: true });
    expect(pushFeed.mock.calls[0]?.[0]).toBe("Expansion to (6, 5) is waiting: no way there yet.");
  });

  // Fast playtest run 3, pt-oldphone: Insurgents took the town mid-march and the notice read as a broken route.
  it("names who holds the place", () => {
    const notice = (ownerId: string): unknown => {
      const state = stateWith([{ x: 6, y: 5 }]);
      state.playerNames.set("ai-1", "Umberly");
      state.tiles.set(keyFor(6, 5), { ...land(6, 5, ownerId), town: { name: "Lothbloom" } } as unknown as Tile);
      const pushFeed = vi.fn();
      topUpFromWaypoint(state, keyFor, pushFeed);
      return pushFeed.mock.calls[0]?.[0];
    };
    expect(notice("barbarian-1")).toBe("Expansion to Lothbloom (6, 5) is waiting: Insurgents hold it, no way there yet.");
    expect(notice("ai-1")).toBe("Expansion to Lothbloom (6, 5) is waiting: Umberly holds it, no way there yet.");
  });
});

describe("tracker rows for a queue", () => {
  it("say the ones behind the head are waiting their turn, and a halted one is stuck", () => {
    const target = { x: 5, y: 5 };
    const rows = trackerWaypoints([
      { target, plan: freshPlan(target) },
      { target, plan: freshPlan(target) },
      { target, plan: freshPlan(target), stalledKey: "4,5" }
    ]);
    expect(rows.map((row) => row.status)).toEqual(["Claiming · spends manpower per tile", "Next in line · one claims at a time", "Stuck · the next claim keeps failing"]);
  });
});
