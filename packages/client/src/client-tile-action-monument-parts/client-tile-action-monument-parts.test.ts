import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "../client-tile-action-logic/client-tile-action-logic.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { townHasSupportStructureType } from "../client-support-structures/client-support-structures.js";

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

// techIds unlocks the component's tech; a free CRYSTAL slot is needed too or
// every monument-component action disables on missingResourceSlotReason
// regardless of the ownership gate under test here.
const setupState = (): ClientState => {
  const state = createInitialState();
  state.me = "me";
  state.techIds = ["urban-mintworks"];
  state.resourceSlots.supply.CRYSTAL = 10;
  state.manpower = 5000;
  return state;
};

const greatCityTile = (x: number, y: number): Tile =>
  ({
    x,
    y,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    town: { populationTier: "GREAT_CITY" } as never
  }) as Tile;

describe("monument component build-menu gate", () => {
  it("disables a monument part build with 'Already built in another town' once the player owns it elsewhere (active)", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "me", status: "active" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, city, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_1");
    expect(action).toMatchObject({
      disabled: true,
      disabledReason: "Already built in another town"
    });
  });

  it("disables a monument part build while a matching one is still under_construction elsewhere", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "me", status: "under_construction" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, city, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_1");
    expect(action).toMatchObject({
      disabled: true,
      disabledReason: "Already built in another town"
    });
  });

  it("does not block a DIFFERENT part when only that part type is already owned elsewhere", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "me", status: "active" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, city, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_2");
    // Owning PART_1 elsewhere is a townHasAnyMonumentPart hit for this SAME
    // city too (any component already there), so this only proves the part-
    // specific reason isn't the (wrong) one firing -- not that the button is
    // enabled outright (see the DIFFERENT-city case below for that).
    expect(action?.disabledReason).not.toBe("Already built in another town");
  });

  it("enables a different part in a DIFFERENT city when only that part type is owned elsewhere", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    const otherCity = greatCityTile(20, 20);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(20, 20), otherCity);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "me", status: "active" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, otherCity, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_2");
    expect(action?.disabled).not.toBe(true);
  });

  it("does not block on a rival's part of the same type", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "rival",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "rival", status: "active" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, city, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_1");
    expect(action?.disabled).not.toBe(true);
  });

  it("does not block a part still mid-demolition (status 'removing') -- the server allows rebuilding it", () => {
    const state = setupState();
    const city = greatCityTile(0, 0);
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(9, 9), {
      x: 9,
      y: 9,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      economicStructure: { type: "IMPERIAL_EXCHANGE_PART_1", ownerId: "me", status: "removing" }
    } as Tile);

    const actions = menuActionsForSingleTile(state, city, baseDeps as never);
    const action = findAction(actions, "build_imperial_exchange_part_1");
    expect(action?.disabled).not.toBe(true);
  });

  // Player report: every Siege Engine part said "Part already built in nearby
  // town" -- including the ones built in the city being viewed, and a part
  // that was only blocked because this city already held a different part.
  const namedCity = (x: number, y: number, name: string): Tile =>
    ({ ...greatCityTile(x, y), town: { populationTier: "METROPOLIS", name } as never }) as Tile;
  const partTile = (x: number, y: number, type: string): Tile =>
    ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { type, ownerId: "me", status: "active" } }) as Tile;
  const openPlot = (x: number, y: number): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" }) as Tile;
  const realDeps = (state: ClientState) => ({
    ...baseDeps,
    townHasSupportStructure: (town: Tile | undefined, type: Parameters<typeof townHasSupportStructureType>[3]) =>
      townHasSupportStructureType(state.tiles, town, state.me, type)
  });

  it("says 'Already built in this city' for a part standing in the viewed city", () => {
    const state = setupState();
    const city = namedCity(0, 0, "Aurispire");
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(1, 0), partTile(1, 0, "IMPERIAL_EXCHANGE_PART_1"));
    state.tiles.set(keyFor(0, 1), openPlot(0, 1));

    const action = findAction(menuActionsForSingleTile(state, city, realDeps(state) as never), "build_imperial_exchange_part_1");
    expect(action).toMatchObject({ disabled: true, disabledReason: "Already built in this city" });
  });

  it("names the other town a part was built in", () => {
    const state = setupState();
    const city = namedCity(0, 0, "Aurispire");
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(20, 20), namedCity(20, 20, "Velmora"));
    state.tiles.set(keyFor(21, 20), partTile(21, 20, "IMPERIAL_EXCHANGE_PART_1"));
    state.tiles.set(keyFor(0, 1), openPlot(0, 1));

    const action = findAction(menuActionsForSingleTile(state, city, realDeps(state) as never), "build_imperial_exchange_part_1");
    expect(action).toMatchObject({ disabled: true, disabledReason: "Already built in Velmora" });
  });

  it("explains the one-part-per-city rule for a part not built anywhere yet", () => {
    const state = setupState();
    const city = namedCity(0, 0, "Aurispire");
    state.tiles.set(keyFor(0, 0), city);
    state.tiles.set(keyFor(1, 0), partTile(1, 0, "IMPERIAL_EXCHANGE_PART_1"));
    state.tiles.set(keyFor(0, 1), openPlot(0, 1));

    const action = findAction(menuActionsForSingleTile(state, city, realDeps(state) as never), "build_imperial_exchange_part_2");
    expect(action?.disabled).toBe(true);
    expect(action?.disabledReason).toMatch(/^This city already has .+ \(one Great Project part per city\)$/);
  });
});
