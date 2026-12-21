import { afterEach, describe, expect, it } from "vitest";
import { CURRENT_WORLDGEN_VERSION, WORLD_WIDTH, attackCrossesRiver, riverEdgeKeysForCurrentSeed, setWorldSeed } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import { createClientOriginSelection } from "./client-origin-selection.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const wrap = (value: number, size: number): number => ((value % size) + size) % size;

const createSelector = () => {
  const state = createInitialState();
  state.me = "me";
  return {
    state,
    selector: createClientOriginSelection({
      state,
      keyFor,
      wrapX: (x) => wrap(x, 450),
      wrapY: (y) => wrap(y, 450)
    })
  };
};

const addTile = (state: ReturnType<typeof createInitialState>, tile: Tile): void => {
  state.tiles.set(keyFor(tile.x, tile.y), tile);
};

describe("createClientOriginSelection", () => {
  it("prefers the adjacent origin with the strongest attack multiplier", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    addTile(state, {
      x: 11,
      y: 10,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      siegeBattery: { ownerId: "me", status: "active" }
    });

    expect(selector.pickOriginForTarget(10, 10)).toMatchObject({ x: 11, y: 10 });
  });

  it("applies owned outpost attack bonuses when ranking siege batteries", () => {
    const { state, selector } = createSelector();
    state.techIds = ["outpost-doctrine"];
    state.techCatalog = [
      {
        id: "outpost-doctrine",
        name: "Outpost Doctrine",
        tier: 1,
        description: "",
        mods: {},
        effects: { outpostAttackMult: 1.2 },
        requirements: { gold: 0, resources: {} }
      }
    ];
    addTile(state, { x: 20, y: 20, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    addTile(state, {
      x: 20,
      y: 19,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { ownerId: "me", type: "RELAY_BEACON", status: "active" }
    });
    addTile(state, {
      x: 21,
      y: 20,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      siegeBattery: { ownerId: "me", status: "active" }
    });

    expect(selector.pickOriginForTarget(20, 20)).toMatchObject({ x: 21, y: 20 });
  });

  it("picks a bridge origin when target is a bridged tile", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    addTile(state, { x: 0, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" });
    addTile(state, { x: 0, y: 8, terrain: "LAND" });
    state.activeAetherBridges = [
      {
        bridgeId: "br-1",
        ownerId: "me",
        from: { x: 0, y: 0 },
        to: { x: 0, y: 8 },
        startedAt: Date.now(),
        endsAt: Date.now() + 1_000_000
      }
    ];

    expect(selector.pickOriginForTarget(0, 8)).toMatchObject({ x: 0, y: 0 });
  });

  it("returns undefined for bridged target after bridge expires", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    addTile(state, { x: 0, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" });
    addTile(state, { x: 0, y: 8, terrain: "LAND" });
    state.activeAetherBridges = [
      {
        bridgeId: "br-1",
        ownerId: "me",
        from: { x: 0, y: 0 },
        to: { x: 0, y: 8 },
        startedAt: Date.now() - 2_000,
        endsAt: Date.now() - 1 // already expired
      }
    ];

    expect(selector.pickOriginForTarget(0, 8)).toBeUndefined();
  });

  it("ignores bridges owned by another player", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 0, y: 0, terrain: "LAND", ownerId: "other", ownershipState: "SETTLED" });
    addTile(state, { x: 0, y: 8, terrain: "LAND" });
    state.activeAetherBridges = [
      {
        bridgeId: "br-1",
        ownerId: "other",
        from: { x: 0, y: 0 },
        to: { x: 0, y: 8 },
        startedAt: Date.now(),
        endsAt: Date.now() + 1_000_000
      }
    ];

    expect(selector.pickOriginForTarget(0, 8)).toBeUndefined();
  });

  it("skips cut-off frontier origin in favor of a healthy adjacent tile", () => {
    const { state, selector } = createSelector();
    const now = Date.now();
    addTile(state, { x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    // Cut-off encircled frontier tile adjacent to target.
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", frontierDecayAt: now + 30_000, frontierDecayKind: "ENCIRCLEMENT" });
    // Healthy owned tile also adjacent to target.
    addTile(state, { x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });

    // Should pick the healthy tile, not the cut-off one.
    expect(selector.pickOriginForTarget(10, 10)).toMatchObject({ x: 11, y: 10 });
  });

  it("returns undefined when the only adjacent origin is cut off", () => {
    const { state, selector } = createSelector();
    const now = Date.now();
    addTile(state, { x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    // Only adjacent owned tile is cut off.
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", frontierDecayAt: now + 30_000, frontierDecayKind: "ENCIRCLEMENT" });

    expect(selector.pickOriginForTarget(10, 10)).toBeUndefined();
  });

  it("chains off a neutral neighbor that is only queued locally (not yet dispatched)", () => {
    const { state, selector } = createSelector();
    // B: neutral, adjacent to owned A, and sitting in the local action queue.
    addTile(state, { x: 10, y: 10, terrain: "LAND" });
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    state.actionQueue.push({ x: 10, y: 10, retries: 0 });
    // C: neutral, adjacent only to B (not to any owned tile).
    addTile(state, { x: 11, y: 11, terrain: "LAND" });

    expect(selector.pickOriginForTarget(11, 11)).toMatchObject({ x: 10, y: 10 });
    // Strict origin selection (real dispatch) must not treat a merely-queued
    // neutral tile as usable — it isn't owned yet.
    expect(selector.pickOriginForTarget(11, 11, true, false)).toBeUndefined();
  });

  it("chains off a neutral neighbor that is the in-flight EXPAND target", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 10, y: 10, terrain: "LAND" });
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    state.actionInFlight = true;
    state.actionCurrent = { x: 10, y: 10, retries: 0, actionType: "EXPAND" };
    addTile(state, { x: 11, y: 11, terrain: "LAND" });

    expect(selector.pickOriginForTarget(11, 11)).toMatchObject({ x: 10, y: 10 });
  });

  it("does not chain through an enemy-owned neighbor that merely has a queued ATTACK", () => {
    // actionQueue entries carry no actionType, so a queued attack on enemy
    // territory must not be mistaken for a pending EXPAND claim -- B here is
    // enemy-owned, not neutral land being claimed.
    const { state, selector } = createSelector();
    addTile(state, { x: 10, y: 10, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" }); // B
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" }); // A, owned, adjacent to B
    state.actionQueue.push({ x: 10, y: 10, retries: 0 }); // queued ATTACK on B
    addTile(state, { x: 11, y: 11, terrain: "LAND" }); // C, neutral, adjacent only to B

    expect(selector.pickOriginForTarget(11, 11)).toBeUndefined();
  });

  // Regression: a plain adjacent-tile expand click (client-adjacent-expand-
  // claim.ts) enqueues straight into state.waypoint, not state.actionQueue
  // -- it's only promoted into actionQueue/actionCurrent lazily, the next
  // time processActionQueue's topUpFromWaypoint runs (skipped entirely
  // while another action is still in flight). Before this fix, a tile
  // queued behind an in-flight claim was invisible to hasPendingExpandClaim
  // until that promotion happened, so the very next click adjacent to it
  // fell through to opening the tile menu instead of chaining -- exactly
  // the flow this function exists to support ("chains off a neutral
  // neighbor that is only queued locally" above, but via state.waypoint).
  it("chains off a neutral neighbor that is only queued via state.waypoint (not yet promoted to actionQueue)", () => {
    const { state, selector } = createSelector();
    // B: neutral, adjacent to owned A, queued only in state.waypoint --
    // simulating a click on B while some other action is still in flight,
    // so topUpFromWaypoint hasn't had a chance to promote it yet.
    addTile(state, { x: 10, y: 10, terrain: "LAND" });
    addTile(state, { x: 10, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    state.waypoint.push({ target: { x: 10, y: 10 } } as never);
    // C: neutral, adjacent only to B (not to any owned tile).
    addTile(state, { x: 11, y: 11, terrain: "LAND" });

    expect(selector.pickOriginForTarget(11, 11)).toMatchObject({ x: 10, y: 10 });
    // Strict origin selection (real dispatch) must not treat a merely-queued
    // neutral tile as usable — it isn't owned yet.
    expect(selector.pickOriginForTarget(11, 11, true, false)).toBeUndefined();
  });

  it("does not treat a plain unqueued neutral neighbor as a usable origin", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 10, y: 10, terrain: "LAND" });
    addTile(state, { x: 11, y: 11, terrain: "LAND" });

    expect(selector.pickOriginForTarget(11, 11)).toBeUndefined();
  });

  it("skips cut-off dock origins", () => {
    const { state, selector } = createSelector();
    const now = Date.now();
    // Target at (20,20) is enemy. No healthy adjacent tile — the only owned
    // tile touching target is a cut-off frontier, so the adjacent picker
    // returns nothing, and pickOriginForTarget falls back to the dock picker.
    addTile(state, { x: 20, y: 20, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
    // The only adjacent owned tile is cut off — adjacent picker will skip it.
    addTile(state, { x: 20, y: 19, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", frontierDecayAt: now + 30_000, frontierDecayKind: "ENCIRCLEMENT" });
    // Cut-off dock tile.
    addTile(state, { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", dockId: "dockA", frontierDecayAt: now + 30_000, frontierDecayKind: "ENCIRCLEMENT" });
    // Healthy dock tile linked to another tile adjacent to target.
    addTile(state, { x: 6, y: 6, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockB" });
    addTile(state, { x: 21, y: 20, terrain: "LAND" }); // neutral tile adjacent to target
    // Link dockB (6,6) to (21,20) — which is adjacent to target (20,20).
    state.dockPairs = [{ ax: 6, ay: 6, bx: 21, by: 20 }];
    // dockA is also linked to the same destination tile but is cut off.
    state.dockPairs.push({ ax: 5, ay: 5, bx: 21, by: 20 });

    // pickOriginForTarget: adjacent cut-off tile skipped → falls back to dock picker.
    // The dock picker must skip the cut-off dockA and return dockB.
    const origin = selector.pickOriginForTarget(20, 20);
    expect(origin).toBeDefined();
    expect(origin!.dockId).toBe("dockB");
  });

  it("picks a dock origin for a dock-to-dock attack (target is the dock destination)", () => {
    const { state, selector } = createSelector();
    // Player dock P on island A, enemy dock E on island B.
    // Dock pair directly connects P → E; the attack target IS the enemy dock tile.
    addTile(state, { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockP" });
    addTile(state, { x: 20, y: 8, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", dockId: "dockE" });
    state.dockPairs = [{ ax: 5, ay: 5, bx: 20, by: 8 }];

    const origin = selector.pickOriginForTarget(20, 8);
    expect(origin).toBeDefined();
    expect(origin!.x).toBe(5);
    expect(origin!.y).toBe(5);
  });

  it("picks a dock origin via reverse lookup when target dock routes lead to the player tile", () => {
    const { state, selector } = createSelector();
    // Pair stored with enemy dock as the ax/ay endpoint — reverse direction.
    addTile(state, { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockP" });
    addTile(state, { x: 20, y: 8, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", dockId: "dockE" });
    state.dockPairs = [{ ax: 20, ay: 8, bx: 5, by: 5 }];

    const origin = selector.pickOriginForTarget(20, 8);
    expect(origin).toBeDefined();
    expect(origin!.x).toBe(5);
    expect(origin!.y).toBe(5);
  });

  // Regression: clicking a neutral tile that sits next to the *far side* of
  // a settled dock pair (not the dock tile itself) must resolve a frontier
  // origin through the dock, the same as it would through plain border
  // adjacency, so the click can instant-expand instead of falling back to
  // the tile menu. This only works when callers leave allowAdjacentToDock at
  // its default (true) -- client-action-flow.ts previously hard-coded it to
  // false at every click site, which suppressed exactly this case.
  it("picks a dock origin for a neutral tile merely adjacent to the far dock (default allowAdjacentToDock)", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockP" });
    addTile(state, { x: 20, y: 8, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockQ" });
    state.dockPairs = [{ ax: 5, ay: 5, bx: 20, by: 8 }];
    // Neutral tile adjacent to dockQ (20,8), not the dock tile itself.
    addTile(state, { x: 21, y: 8, terrain: "LAND" });

    const origin = selector.pickOriginForTarget(21, 8);
    expect(origin).toBeDefined();
    expect(origin!.dockId).toBe("dockQ");
  });

  // Beach landings: a click site passes allowAdjacentToDock=false, so only
  // the server's landing ground (the linked dock or a coastal tile beside
  // it) may resolve a dock origin -- inland land beside the dock still may not.
  it("picks a dock origin for a beach beside the far dock even with allowAdjacentToDock off, but not for inland land", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", dockId: "dockP" });
    addTile(state, { x: 20, y: 8, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", dockId: "dockE" });
    state.dockPairs = [{ ax: 5, ay: 5, bx: 20, by: 8 }];
    addTile(state, { x: 21, y: 7, terrain: "SEA" });
    addTile(state, { x: 21, y: 8, terrain: "LAND", ownerId: "enemy", ownershipState: "FRONTIER" }); // beach: sea to its north
    addTile(state, { x: 20, y: 9, terrain: "LAND" }); // inland: land on every side
    for (const [x, y] of [[19, 9], [21, 9], [20, 10], [19, 8], [22, 8], [21, 9]] as const) addTile(state, { x, y, terrain: "LAND" });

    expect(selector.pickOriginForTarget(21, 8, false)?.dockId).toBe("dockP");
    expect(selector.pickOriginForTarget(20, 9, false)).toBeUndefined();
  });

  const townTile = (x: number, y: number, populationTier: NonNullable<Tile["town"]>["populationTier"]): Tile => ({
    x,
    y,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    town: {
      type: "MARKET",
      baseGoldPerMinute: 1,
      supportCurrent: 0,
      supportMax: 8,
      goldPerMinute: 1,
      cap: 100,
      isFed: true,
      population: 12000,
      maxPopulation: 100000,
      populationTier,
      connectedTownCount: 0,
      connectedTownBonus: 0,
      hasManufactory: false,
      manufactoryActive: false,
      hasIncubationEngine: false,
      incubationEngineActive: false,
    }
  });

  // Regression: this drives client-tile-action-logic.ts's townBuildSource,
  // which gates whether the building menu offers MANUFACTORY/INCUBATION_ENGINE/etc. on a
  // clicked tile -- a Great City/Monumental City's 2nd support ring (distance-2,
  // see supportRingRadiusForTier) must resolve to its town here too, or the
  // overlay renders the ring but the menu shows nothing when it's clicked.
  it("finds the owning GREAT_CITY town for a distance-2 support tile (2nd ring)", () => {
    const { state, selector } = createSelector();
    const town = townTile(10, 10, "GREAT_CITY");
    addTile(state, town);
    const supportTile: Tile = { x: 12, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
    addTile(state, supportTile);

    const result = selector.supportedOwnedTownsForTile(supportTile);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ x: 10, y: 10 });
  });

  it("does not treat a distance-2 tile as supported by a plain TOWN (no 2nd ring)", () => {
    const { state, selector } = createSelector();
    const town = townTile(10, 10, "TOWN");
    addTile(state, town);
    const supportTile: Tile = { x: 12, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
    addTile(state, supportTile);

    expect(selector.supportedOwnedTownsForTile(supportTile)).toHaveLength(0);
  });

  describe("river crossings", () => {
    afterEach(() => setWorldSeed(1));

    // A vertical river edge with land both sides, its far-bank tile and a
    // same-bank neighbour of the target that doesn't cross it.
    const riverSetup = () => {
      setWorldSeed(4242, "continents", CURRENT_WORLDGEN_VERSION);
      for (const key of riverEdgeKeysForCurrentSeed()) {
        if (key % 2 !== 1) continue;
        const corner = Math.floor(key / 2);
        const x = corner % WORLD_WIDTH;
        const y = Math.floor(corner / WORLD_WIDTH);
        if (x < 3 || y < 3 || x > 440 || y > 440) continue;
        // Target west of the edge, so the far-bank origin is its east
        // neighbour, which the scan (N, E, S, W, ...) visits before the
        // same-bank south/west ones.
        const target = { x: x - 1, y };
        const across = { x, y };
        const sameBank = [{ x: x - 1, y: y + 1 }, { x: x - 2, y }].find((t) => !attackCrossesRiver(t, target));
        if (sameBank && attackCrossesRiver(across, target)) return { target, across, sameBank };
      }
      throw new Error("seed 4242 has no usable river edge");
    };

    it("prefers a same-bank origin over an equal one across a river", () => {
      const { target, across, sameBank } = riverSetup();
      const { state, selector } = createSelector();
      addTile(state, { ...target, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
      // The far-bank origin comes first in the neighbour scan, so without the
      // river term it wins the tie.
      addTile(state, { ...across, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
      addTile(state, { ...sameBank, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
      expect(selector.pickOriginForTarget(target.x, target.y)).toMatchObject(sameBank);
    });

    it("still picks a siege battery across the river over a plain same-bank origin", () => {
      const { target, across, sameBank } = riverSetup();
      const { state, selector } = createSelector();
      addTile(state, { ...target, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" });
      addTile(state, { ...across, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", siegeBattery: { ownerId: "me", status: "active" } });
      addTile(state, { ...sameBank, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
      expect(selector.pickOriginForTarget(target.x, target.y)).toMatchObject(across);
    });
  });
});

// Review of the Great Project part fix: where two towns' support rings
// overlap, the build menu must anchor on the town the server assigns the
// tile to (nearest first), not the lowest-x town, or a part button enables
// and then gets refused (or greys out when the server would accept).
describe("supportedOwnedTownsForTile", () => {
  it("picks the nearer town where two support rings overlap, as the server does", () => {
    const { state, selector } = createSelector();
    addTile(state, { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { populationTier: "METROPOLIS" } as never });
    addTile(state, { x: 13, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { populationTier: "TOWN" } as never });
    const shared = { x: 12, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile;
    addTile(state, shared);

    expect(selector.supportedOwnedTownsForTile(shared).map((town) => [town.x, town.y])).toEqual([[13, 10]]);
  });
});
