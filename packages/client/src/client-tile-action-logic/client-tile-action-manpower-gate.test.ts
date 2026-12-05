/**
 * Regression test for the client-side EXPAND/SETTLE manpower-gate fix.
 *
 * Bug: the "Settle Land" action (both the neutral-tile EXPAND variant and the
 * FRONTIER-tile SETTLE variant) only ever checked gold affordability
 * (state.gold >= FRONTIER_CLAIM_COST / SETTLE_COST) — never manpower. Once
 * EXPAND/SETTLE started costing EXPAND_MANPOWER_COST/SETTLE_MANPOWER_COST
 * manpower, this meant
 * the client could show these actions as available (and let a player click
 * them) when the server would actually reject the command with
 * INSUFFICIENT_MANPOWER.
 *
 * Fix: both actions now also check state.manpower against the respective
 * manpower cost, matching the pattern already used for structure builds
 * (PALISADE, FORT, RELAY_BEACON, SIEGE_BATTERY).
 */
import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST, SETTLE_MANPOWER_COST } from "@border-empires/shared";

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
  // Non-null so the "reachable" branch is exercised — these tests are about
  // the manpower/gold gate, not reachability.
  pickOriginForTarget: () => ({ x: 0, y: 0 }),
  buildDetailTextForAction: () => undefined,
  developmentSlotSummary: () => ({ used: 0, limit: 3, available: 3, busy: 0 }),
  developmentSlotReason: () => "",
  structureGoldCost: () => 0,
  structureCostText: () => "",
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

const richState = (): ReturnType<typeof createInitialState> => {
  const state = createInitialState();
  state.me = "me";
  state.gold = 10_000;
  state.manpower = 10_000;
  // A settled town within TOWN_REACH_RADIUS (3) of the (3,3) target used
  // below -- settle_land is now hidden entirely outside reach, so these
  // gold/manpower-gate assertions need a real reach anchor to even see the
  // action row at all.
  state.tiles.set(keyFor(0, 0), {
    x: 0,
    y: 0,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    town: { name: "Capital", type: "FARMING", populationTier: "SETTLEMENT" }
  } as Tile);
  // Settle Land/Settle Connected are hidden until the player has an established
  // economy (a settled town + a settled grain tile) -- give these fixtures a
  // settled FARM tile too, so the manpower-gate assertions below can still see
  // the action row.
  state.tiles.set(keyFor(1, 0), {
    x: 1,
    y: 0,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    resource: "FARM"
  } as Tile);
  return state;
};

describe("EXPAND/SETTLE client manpower gate", () => {
  it("disables Settle Land (EXPAND) on unclaimed neutral land when manpower is below EXPAND_MANPOWER_COST, even with plenty of gold", () => {
    const state = richState();
    state.manpower = EXPAND_MANPOWER_COST - 1;
    const neutral: Tile = { x: 3, y: 3, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(3, 3), neutral);

    const actions = menuActionsForSingleTile(state, neutral, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBe(true);
    expect(settleLand?.disabledReason).toBe(`Need ${EXPAND_MANPOWER_COST} manpower`);
  });

  it("enables Settle Land (EXPAND) on unclaimed neutral land once manpower covers EXPAND_MANPOWER_COST", () => {
    const state = richState();
    state.manpower = EXPAND_MANPOWER_COST;
    const neutral: Tile = { x: 3, y: 3, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(3, 3), neutral);

    const actions = menuActionsForSingleTile(state, neutral, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).not.toBe(true);
  });

  // Expand To is priced at its target tile by distance from the nearest settled town, AFC or dock the
  // server sends (expandPriceAnchors): the row's cost and its manpower gate use that tile's price.
  it("prices Expand To on a far tile higher than on a near tile", () => {
    const expandRow = (anchorX: number, manpower: number): TileActionDef | undefined => {
      const state = richState();
      state.manpower = manpower;
      state.expandPriceAnchors = [{ x: anchorX, y: 3 }];
      const neutral: Tile = { x: 3, y: 3, terrain: "LAND" } as Tile;
      state.tiles.set(keyFor(3, 3), neutral);
      const deps = { ...baseDeps, pickOriginForTarget: () => ({ x: 2, y: 3 }) };
      return findAction(menuActionsForSingleTile(state, neutral, deps as never), "settle_land");
    };
    // Anchor 1 tile away: base price. Anchor 7 tiles away: 10 + 5 x 4.
    expect(expandRow(4, 10_000)?.cost).toContain(`${EXPAND_MANPOWER_COST} manpower`);
    expect(expandRow(10, 10_000)?.cost).toContain("30 manpower");
    expect(expandRow(4, 20)?.disabled).not.toBe(true);
    expect(expandRow(10, 20)?.disabledReason).toBe("Need 30 manpower");
  });

  it("disables Settle Land (SETTLE) on an owned FRONTIER tile when manpower is below SETTLE_MANPOWER_COST, even with plenty of gold", () => {
    const state = richState();
    state.manpower = SETTLE_MANPOWER_COST - 1;
    const frontier: Tile = { x: 3, y: 3, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
    state.tiles.set(keyFor(3, 3), frontier);

    const actions = menuActionsForSingleTile(state, frontier, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).toBe(true);
    expect(settleLand?.disabledReason).toBe(`Need ${SETTLE_MANPOWER_COST} manpower`);
  });

  it("enables Settle Land (SETTLE) on an owned FRONTIER tile once manpower covers SETTLE_MANPOWER_COST", () => {
    const state = richState();
    state.manpower = SETTLE_MANPOWER_COST;
    const frontier: Tile = { x: 3, y: 3, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
    state.tiles.set(keyFor(3, 3), frontier);

    const actions = menuActionsForSingleTile(state, frontier, baseDeps as never);
    const settleLand = findAction(actions, "settle_land");
    expect(settleLand).toBeDefined();
    expect(settleLand?.disabled).not.toBe(true);
  });
});
