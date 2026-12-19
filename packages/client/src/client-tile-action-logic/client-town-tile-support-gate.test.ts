import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import { NO_FREE_PLOT_REASON, TOWN_PLOT_NEEDS_GARRISON_REASON, TOWN_PLOTS_TAKEN_REASON } from "./client-town-tile-support-gate.js";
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
  pickOriginForTarget: () => undefined,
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
  ownerSpawnShieldActive: () => false
} as const;

const findAction = (actions: TileActionDef[], id: TileActionDef["id"]): TileActionDef | undefined =>
  actions.find((action) => action.id === id);

const keyOf = (t: Pick<Tile, "x" | "y">): string => keyFor(t.x, t.y);

// A ring tile supports the town, so its own menu offers the plot buildings (what the town screen's Place reads).
const ringDeps = (town: Tile) => ({ ...baseDeps, supportedOwnedTownsForTile: (t: Tile) => (t === town || t.town ? [] : [town]) });

const setup = (ringState: Tile["ownershipState"]) => {
  const state = createInitialState();
  state.me = "me";
  state.techIds = ["trade"];
  state.gold = 10_000;
  state.manpower = 1_000;
  state.resourceSlots = { supply: { FOOD: 10, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } } as typeof state.resourceSlots;
  const town = { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { populationTier: "TOWN" } as never } as Tile;
  state.tiles.set(keyOf(town), town);
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (dx === 0 && dy === 0) continue;
    const t = { x: 5 + dx, y: 5 + dy, terrain: "LAND", ownerId: "me", ownershipState: ringState } as Tile;
    state.tiles.set(keyOf(t), t);
  }
  return { state, town };
};

// Playtest day 1 (guide step "Build a Manufactory"): on a town whose ring was not garrisoned yet, the town
// screen listed Build Manufactory as available and showed Place, but Place had no plot to build on and did
// nothing (client-hud-v2-town-runtime.ts returns when townBuildTarget finds none). The row now says why.
describe("support buildings ordered from the town tile", () => {
  it("are disabled with a garrison hint while no support plot is garrisoned", () => {
    const { state, town } = setup("FRONTIER");
    const manufactory = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory");
    expect(manufactory?.disabled).toBe(true);
    expect(manufactory?.disabledReason).toBe(TOWN_PLOT_NEEDS_GARRISON_REASON);
  });

  it("are disabled when every plot already has a building", () => {
    const { state, town } = setup("SETTLED");
    for (const [key, tile] of state.tiles) {
      if (key !== keyOf(town)) state.tiles.set(key, { ...tile, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } as never });
    }
    const manufactory = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory");
    expect(manufactory?.disabledReason).toBe(TOWN_PLOTS_TAKEN_REASON);
  });

  it("are disabled when every open plot already has a queued build", () => {
    const { state, town } = setup("SETTLED");
    for (const tile of state.tiles.values()) {
      if (tile === town) continue;
      state.developmentQueue.push({ kind: "SETTLE", x: tile.x, y: tile.y, tileKey: keyOf(tile), label: "queued" });
    }
    const manufactory = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory");
    expect(manufactory?.disabledReason).toBe(TOWN_PLOTS_TAKEN_REASON);
  });

  it("stay available once a support plot is open", () => {
    const { state, town } = setup("SETTLED");
    const manufactory = findAction(menuActionsForSingleTile(state, town, ringDeps(town) as never), "build_manufactory");
    expect(manufactory?.disabled).not.toBe(true);
  });
});

// Playtest Run 7 (achiever, citybuilder, grandparent): Vivarium and Ancillary Depot rows on the town stayed live
// with every plot taken, or with no plot that could take them, and Place then failed with "No open build plot".
describe("town rows a support plot must take", () => {
  const withTech = (ringState: Tile["ownershipState"]) => {
    const built = setup(ringState);
    built.state.techIds = ["trade", "census-records", "organized-supply"];
    return built;
  };
  it("disables Vivarium and Ancillary Depot when every plot already has a building", () => {
    const { state, town } = withTech("SETTLED");
    for (const [key, tile] of state.tiles) {
      if (key !== keyOf(town)) state.tiles.set(key, { ...tile, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } as never });
    }
    const actions = menuActionsForSingleTile(state, town, ringDeps(town) as never);
    expect(findAction(actions, "build_vivarium")?.disabledReason).toBe(TOWN_PLOTS_TAKEN_REASON);
    expect(findAction(actions, "build_ancillary_depot")?.disabledReason).toBe(TOWN_PLOTS_TAKEN_REASON);
  });

  it("disables Vivarium when plots are open but none of them can take it", () => {
    const { state, town } = withTech("SETTLED");
    // No ring tile supports this town on its own menu (e.g. claimed for a neighbour), so no plot offers Vivarium.
    const vivarium = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_vivarium");
    expect(vivarium?.disabled).toBe(true);
    expect(vivarium?.disabledReason).toBe(NO_FREE_PLOT_REASON);
  });

  it("keeps Vivarium live when an open plot can take it", () => {
    const { state, town } = withTech("SETTLED");
    const vivarium = findAction(menuActionsForSingleTile(state, town, ringDeps(town) as never), "build_vivarium");
    expect(vivarium?.disabled).not.toBe(true);
  });
});
