import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import { NO_PLOT_RESOURCE_TILES_REASON, TOWN_PLOT_NEEDS_GARRISON_REASON, TOWN_PLOTS_FULL_REASON, TOWN_PLOTS_TAKEN_REASON } from "./client-town-tile-support-gate.js";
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
    expect(manufactory?.disabledReason).toBe(TOWN_PLOTS_FULL_REASON);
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
    const manufactory = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory");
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
    const actions = menuActionsForSingleTile(state, town, baseDeps as never);
    expect(findAction(actions, "build_vivarium")?.disabledReason).toBe(TOWN_PLOTS_FULL_REASON);
    expect(findAction(actions, "build_ancillary_depot")?.disabledReason).toBe(TOWN_PLOTS_FULL_REASON);
  });

  // Review of #3357: a Farm Plot never goes on a resource tile. With every open plot of this town a resource tile,
  // the Farm Plot row said nothing until Place failed; the Manufactory row, which can use those plots, stays live.
  it("disables a Farm Plot, with why, when every open plot is a resource tile", () => {
    const { state, town } = withTech("SETTLED");
    for (const [key, tile] of state.tiles) if (key !== keyOf(town)) state.tiles.set(key, { ...tile, resource: "TITANIUM" } as Tile);
    const actions = menuActionsForSingleTile(state, town, baseDeps as never);
    expect(findAction(actions, "build_farm_plot")).toMatchObject({ disabled: true, disabledReason: NO_PLOT_RESOURCE_TILES_REASON });
    expect(findAction(actions, "build_manufactory")?.disabled).not.toBe(true);
    // One plain open plot is enough.
    const { resource: _resource, ...plain } = state.tiles.get("4,4")!;
    state.tiles.set("4,4", plain);
    expect(findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_farm_plot")?.disabled).not.toBe(true);
  });

  // Review of #3357: one free FOOD slot and a Vivarium already queued left the Manufactory row live; the build
  // queued and then failed when its turn came.
  it("disables a build when the free slots are already spoken for by queued builds", () => {
    const { state, town } = withTech("SETTLED");
    state.resourceSlots = { supply: { FOOD: 1, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } } as typeof state.resourceSlots;
    expect(findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory")?.disabled).not.toBe(true);
    state.developmentQueue.push({ kind: "BUILD", x: 4, y: 4, tileKey: "4,4", label: "Vivarium", optimisticKind: "VIVARIUM",
      payload: { type: "BUILD_STRUCTURE", x: 4, y: 4, structureType: "VIVARIUM" } });
    const manufactory = findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory");
    expect(manufactory).toMatchObject({ disabled: true });
    expect(manufactory?.disabledReason).toBe("FOOD slot held by a queued build");
  });

  // Second review of #3357: the same row offered on the plot itself ignored the queued build, so the plot said
  // yes where the town said no.
  it("gives the plot's own row the same slot check as the town's", () => {
    const { state, town } = withTech("SETTLED");
    state.resourceSlots = { supply: { FOOD: 1, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } } as typeof state.resourceSlots;
    const plot = state.tiles.get("6,6")!;
    const deps = { ...baseDeps, supportedOwnedTownsForTile: () => [town] };
    expect(findAction(menuActionsForSingleTile(state, plot, deps as never), "build_manufactory")?.disabled).not.toBe(true);
    state.developmentQueue.push({ kind: "BUILD", x: 4, y: 4, tileKey: "4,4", label: "Vivarium", optimisticKind: "VIVARIUM",
      payload: { type: "BUILD_STRUCTURE", x: 4, y: 4, structureType: "VIVARIUM" } });
    expect(findAction(menuActionsForSingleTile(state, plot, deps as never), "build_manufactory")).toMatchObject({
      disabled: true, disabledReason: "FOOD slot held by a queued build"
    });
  });

  // Second review of #3357: the Build plots card counted a plot with a cancel still awaiting the server as open,
  // while Place would not use it, so the row read "No open plot can take this" instead of "plots taken".
  it("treats a plot with any change awaiting the server as taken, as the Build plots card does", () => {
    const { state, town } = withTech("SETTLED");
    for (const [key, tile] of state.tiles) {
      if (key !== keyOf(town)) state.tiles.set(key, { ...tile, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } as never });
    }
    state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", optimisticPending: "structure_cancel" } as Tile);
    expect(findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory")?.disabledReason).toBe(TOWN_PLOTS_FULL_REASON);
  });

  it("keeps Vivarium live when an open plot can take it", () => {
    const { state, town } = withTech("SETTLED");
    expect(findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_vivarium")?.disabled).not.toBe(true);
  });
});

// Playtest Run 7 (grandparent, newcomer, achiever): with every plot built on, nothing said a building could be removed.
describe("the reason on a town with no open plot", () => {
  const fullTown = (structure: Record<string, unknown>) => {
    const { state, town } = setup("SETTLED");
    for (const [key, tile] of state.tiles) {
      if (key !== keyOf(town)) state.tiles.set(key, { ...tile, economicStructure: { ownerId: "me", type: "MANUFACTORY", ...structure } as never });
    }
    const reason = () => findAction(menuActionsForSingleTile(state, town, baseDeps as never), "build_manufactory")?.disabledReason;
    return { state, reason };
  };

  it("says to remove a building when one can be removed", () => {
    expect(fullTown({ status: "active" }).reason()).toBe("Plots full. Remove a building first");
  });

  it("does not when every plot is still being built on", () => {
    expect(fullTown({ status: "under_construction" }).reason()).toBe(TOWN_PLOTS_TAKEN_REASON);
  });

  it("does not while a removal is running, sent or queued", () => {
    const running = fullTown({ status: "active" });
    running.state.tiles.set("4,4", { ...running.state.tiles.get("4,4")!, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "removing" } as never });
    expect(running.reason()).toBe(TOWN_PLOTS_TAKEN_REASON);

    const sent = fullTown({ status: "active" });
    sent.state.tiles.set("4,4", { ...sent.state.tiles.get("4,4")!, optimisticPending: "structure_remove" });
    expect(sent.reason()).toBe(TOWN_PLOTS_TAKEN_REASON);

    const queued = fullTown({ status: "active" });
    queued.state.developmentQueue.push({ kind: "BUILD", x: 4, y: 4, tileKey: "4,4", label: "Remove Manufactory", optimisticKind: "MANUFACTORY",
      payload: { type: "REMOVE_STRUCTURE", x: 4, y: 4 } } as never);
    expect(queued.reason()).toBe(TOWN_PLOTS_TAKEN_REASON);
  });

  it("asks for a garrison first when a plot still needs one", () => {
    const { state, reason } = fullTown({ status: "active" });
    state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile);
    expect(reason()).toBe(TOWN_PLOT_NEEDS_GARRISON_REASON);
  });
});
