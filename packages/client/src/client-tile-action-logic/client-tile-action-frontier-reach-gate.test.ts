/**
 * Fixed-border reach: EXPAND itself is no longer reach-gated server-side,
 * but SETTLE and outpost-family builds (siege batteries / relay beacon)
 * still are. A player-owned FRONTIER tile outside reach should show
 * settle_land / settle_many / build_relay_beacon /
 * build_siege_camp as visible-but-disabled with "Outside your reach",
 * instead of hiding them.
 */
import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import type { Tile, TileActionDef } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const baseDeps = {
  keyFor,
  parseKey: (k: string) => {
    const [x, y] = k.split(",").map(Number);
    return { x, y };
  },
  wrapX: (x: number) => x,
  wrapY: (y: number) => y,
  terrainAt: () => "LAND" as const,
  chebyshevDistanceClient: () => 0,
  isTileOwnedByAlly: () => false,
  hostileObservatoryProtectingTile: () => undefined,
  abilityCooldownRemainingMs: () => 0,
  formatCooldownShort: () => "",
  pushFeed: () => undefined,
  hideTileActionMenu: () => undefined,
  selectedTile: () => undefined,
  renderHud: () => undefined,
  requireAuthedSession: () => true,
  ws: { readyState: 1, send: () => undefined },
  attackPreviewDetailForTarget: () => undefined,
  attackPreviewPendingForTarget: () => false,
  attackPreviewManpowerCostForTarget: () => undefined,
  pickOriginForTarget: () => ({ x: 0, y: 0 }),
  buildDetailTextForAction: () => "",
  developmentSlotSummary: () => ({ used: 0, limit: 3, available: 3, busy: 0 }),
  developmentSlotReason: () => "",
  structureGoldCost: () => 500,
  structureCostText: (type: string) => `${type} cost`,
  supportedOwnedTownsForTile: () => [],
  supportedOwnedDocksForTile: () => [],
  townHasSupportStructure: () => false,
  activeTruceWithPlayer: () => undefined,
  pendingTruceWithPlayer: () => undefined,
  ownerSpawnShieldActive: () => false,
  connectedOwnedFrontierKeysFor: () => []
} as const;

const findAction = (actions: TileActionDef[], id: TileActionDef["id"]): TileActionDef | undefined =>
  actions.find((action) => action.id === id);

const stateWithTownAndFrontierTile = (frontierX: number, frontierY: number): {
  state: ReturnType<typeof createInitialState>;
  target: Tile;
} => {
  const state = createInitialState();
  state.me = "me";
  state.gold = 10_000;
  state.manpower = 10_000;
  state.resourceSlots = { supply: { FOOD: 10, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } };
  state.tiles.set(keyFor(0, 0), {
    x: 0,
    y: 0,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    town: { name: "Capital", type: "FARMING", populationTier: "SETTLEMENT" }
  } as Tile);
  // A settled FARM tile too, so the fixture matches a typical established empire.
  state.tiles.set(keyFor(0, 1), {
    x: 0,
    y: 1,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    resource: "FARM"
  } as Tile);
  const target: Tile = { x: frontierX, y: frontierY, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
  state.tiles.set(keyFor(frontierX, frontierY), target);
  return { state, target };
};

describe("owned FRONTIER tile outside reach — disabled with reason, not hidden", () => {
  it("shows settle_land disabled with 'Outside your reach' instead of hiding it", () => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50); // far outside TOWN_REACH_RADIUS = 3

    const actions = menuActionsForSingleTile(state, target, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBe(true);
    expect(settleLand?.disabledReason).toBe("Outside your reach");
  });

  // Fast playtest run 5 (pt-warlord): on land won inside a rival's reach the row said "Relay Beacon extends reach",
  // and he paid for a beacon that could not help.
  it("names the rival whose reach holds the land, and offers no beacon toward it", () => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50);
    target.reachOwnerId = "rival";
    state.playerNames.set("rival", "House Saltmarsh");
    const actions = menuActionsForSingleTile(state, target, baseDeps as never);
    expect(findAction(actions, "settle_land")).toMatchObject({ disabled: true, disabledReason: "Inside House Saltmarsh Reach · theirs until their towns and beacons there fall" });
    expect(findAction(actions, "relay_beacon_toward")).toBeUndefined();
  });

  it("leaves settle_land enabled (by normal cost rules) on a FRONTIER tile inside reach", () => {
    const { state, target } = stateWithTownAndFrontierTile(2, 2); // inside TOWN_REACH_RADIUS = 3

    const actions = menuActionsForSingleTile(state, target, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBeFalsy();
  });
});

// The siege ladder's own OUT_OF_REACH gate is weaker than settle_land's: it
// only blocks a FRONTIER tile no one's reach covers at all
// (tile.reachOwnerId undefined), not merely "outside MY OWN reach" -- see
// runtime-structure-command-handlers.ts's OUT_OF_REACH gate and
// tile.reachOwnerId's doc comment. A siege battery is meant to be pushed
// into contested/enemy territory, so a tile sitting in another player's
// reach is fair game.
describe("build_siege_camp's reach gate — weaker than settle_land's", () => {
  const siegeReadyDeps = { ...baseDeps, structureCostText: () => "" };

  it("shows build_siege_camp disabled with 'Outside your reach' when NO ONE's reach covers the tile", () => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50); // far outside TOWN_REACH_RADIUS = 3
    state.techIds = ["leatherworking"];
    state.resourceSlots!.supply.UMBRITE = 1;
    // No reachOwnerId at all -- true leapfrogging into ground no one's border covers.

    const actions = menuActionsForSingleTile(state, target, siegeReadyDeps as never);
    const siegeCamp = findAction(actions, "build_siege_camp");
    expect(siegeCamp).toBeDefined();
    expect(siegeCamp?.disabled).toBe(true);
    expect(siegeCamp?.disabledReason).toBe("Outside your reach");
  });

  it("leaves build_siege_camp enabled on a FRONTIER tile sitting inside ANOTHER player's reach", () => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50); // far outside MY OWN reach
    state.techIds = ["leatherworking"];
    state.resourceSlots!.supply.UMBRITE = 1;
    target.reachOwnerId = "rival-player"; // a rival's disk currently covers this tile

    const actions = menuActionsForSingleTile(state, target, siegeReadyDeps as never);
    const siegeCamp = findAction(actions, "build_siege_camp");
    expect(siegeCamp).toBeDefined();
    expect(siegeCamp?.disabled).toBeFalsy();
  });

  it("has no ' • settles this tile first' detail suffix on a FRONTIER tile -- the siege ladder never settles first", () => {
    const { state, target } = stateWithTownAndFrontierTile(2, 2); // inside my own reach
    state.techIds = ["leatherworking"];
    state.resourceSlots!.supply.UMBRITE = 1;

    const actions = menuActionsForSingleTile(state, target, siegeReadyDeps as never);
    const siegeCamp = findAction(actions, "build_siege_camp");
    expect(siegeCamp).toBeDefined();
    expect(siegeCamp?.detail).not.toContain("settles this tile first");
  });
});

// Manual Garrison mirrors the server's reach exemption (settleIgnoresReach):
// only tiles that produce their own reach (owner rule 2026-12-12) may be
// garrisoned outside reach.
describe("settle_land on out-of-reach tiles that make their own reach", () => {
  it.each([
    ["a town", { town: { name: "Far", type: "FARMING", populationTier: "TOWN" } }],
    ["a dock", { dockId: "dock-far" }],
    ["an AFC", { afc: { ownerId: "me", status: "active" } }]
  ])("leaves settle_land enabled on %s outside reach", (_label, extra) => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50);
    Object.assign(target, extra);

    const settleLand = findAction(menuActionsForSingleTile(state, target, baseDeps as never), "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBeFalsy();
  });
});

// Regression (2026-12-12 playtest): the FOOD warning's "Garrison" fix garrisoned a captured Hydrogarden outside
// reach, because the menu exempted every captured building.
describe("settle_land on out-of-reach captured buildings that make no reach", () => {
  it.each([
    ["a captured fort", { fort: { ownerId: "me", status: "active" } }],
    ["a captured observatory", { observatory: { ownerId: "me", status: "active" } }],
    ["a captured Hydrogarden", { resource: "FARM", economicStructure: { ownerId: "me", type: "HYDROGARDEN", status: "active" } }]
  ])("disables settle_land on %s outside reach", (_label, extra) => {
    const { state, target } = stateWithTownAndFrontierTile(50, 50);
    Object.assign(target, extra);

    const settleLand = findAction(menuActionsForSingleTile(state, target, baseDeps as never), "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBe(true);
  });
});

// Regression (2026-11 staging playtest): Build stayed lit on an owned FRONTIER
// tile outside reach. It garrisons first, the sim refuses that garrison as
// OUT_OF_REACH, and the player got a raw error plus a stuck "already queued".
describe("garrison-first builds on an owned FRONTIER tile outside reach", () => {
  const farmFrontier = (x: number, y: number) => {
    const fixture = stateWithTownAndFrontierTile(x, y);
    fixture.state.techIds = ["agriculture"];
    fixture.target.resource = "FARM";
    return fixture;
  };

  it("disables Build Hydrogarden with 'Outside your reach', even inside a rival's reach", () => {
    const { state, target } = farmFrontier(50, 50);
    target.reachOwnerId = "rival-player";
    const build = findAction(menuActionsForSingleTile(state, target, baseDeps as never), "build_hydrogarden");
    expect(build).toBeDefined();
    expect(build?.disabled).toBe(true);
    expect(build?.disabledReason).toBe("Outside your reach");
  });

  it("leaves Build Hydrogarden enabled inside your reach", () => {
    const { state, target } = farmFrontier(2, 2);
    const build = findAction(menuActionsForSingleTile(state, target, baseDeps as never), "build_hydrogarden");
    expect(build).toBeDefined();
    expect(build?.disabled).toBeFalsy();
  });
});
