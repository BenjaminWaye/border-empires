/**
 * Garrison visibility on your own FRONTIER tiles. Before a garrisoned town +
 * food tile exist, plain tiles still get Garrison (it is how you defend them
 * and what desert/tundra House Charges ask for), but only payoff tiles are
 * recommended.
 */
import { NEW_PLAYER_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { loadedAutoSettleState } from "../client-auto-settle-prompt/client-auto-settle-prefs.js";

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

const settledTownTile: Tile = {
  x: 0,
  y: 0,
  terrain: "LAND",
  ownerId: "me",
  ownershipState: "SETTLED",
  town: { name: "Capital", type: "FARMING", populationTier: "SETTLEMENT" }
} as Tile;

const frontierTile: Tile = { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;

describe("Garrison visibility on your own frontier", () => {
  // Six-player playtest 2026-12-31, pt-grandparent: only the tooltip said so, and the new town went unfed.
  it("says on a town's Garrison button how much food you are short, and nothing when you have it", () => {
    const state = createInitialState();
    state.me = "me";
    state.manpower = 500;
    const town = { ...frontierTile, town: { name: "Mythcrown", type: "FARMING", populationTier: "TOWN" } } as Tile;
    for (const tile of [settledTownTile, town]) state.tiles.set(keyFor(tile.x, tile.y), tile);
    const cost = (): string => findAction(menuActionsForSingleTile(state, town, baseDeps as never), "settle_land")?.cost ?? "";
    state.resourceSlots = { ...state.resourceSlots, supply: { ...state.resourceSlots.supply, FOOD: 5 }, demand: { ...state.resourceSlots.demand, FOOD: 4 } };
    expect(cost()).toContain(" · 3 food short");
    // Founding Concession feeds the first three towns for less.
    state.domainCatalog = [{ id: "concession", effects: { firstThreeTownsFoodSlotReduction: 2 } }] as never;
    state.domainIds = ["concession"];
    expect(cost()).toContain(" · 1 food short");
    state.resourceSlots = { ...state.resourceSlots, supply: { ...state.resourceSlots.supply, FOOD: 9 } };
    expect(cost()).toContain("manpower");
    expect(cost()).not.toContain("food short");
  });

  // Regression (Playtest Run 5, Priya): a plain sand frontier tile inside reach showed no Garrison at all
  // before a garrisoned town + food tile existed, while its "Your frontier" help said to garrison it and a
  // House Charge asked her to garrison 75% of a desert. She fell back to Build > Fortify > Palisade per tile.
  it("shows Garrison and Garrison Many on a plain owned FRONTIER tile before the economy is established", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), settledTownTile);
    state.tiles.set(keyFor(1, 0), frontierTile);

    const actions = menuActionsForSingleTile(state, frontierTile, baseDeps as never);
    const settle = findAction(actions, "settle_land");
    expect(settle).toBeDefined();
    expect(settle?.disabled).toBeFalsy();
    expect(settle?.recommended).toBeUndefined();
    expect(findAction(actions, "settle_many")?.disabled).toBe(false);
  });

  it("shows Garrison disabled with the reach reason on a plain frontier tile out of reach before the economy exists", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), settledTownTile);
    const far = { x: 50, y: 50, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
    state.tiles.set(keyFor(50, 50), far);

    const settle = findAction(menuActionsForSingleTile(state, far, baseDeps as never), "settle_land");
    expect(settle?.disabled).toBe(true);
    expect(settle?.disabledReason).toMatch(/^Outside your reach/);
  });

  // Owner rule 2026-12-15: a relic makes its own reach, so it garrisons outside reach. The sim garrisons
  // the whole site from its centre, so a tap on any of the relic's footprint tiles must offer it too.
  it.each([["the relic centre", 50, 50], ["a relic footprint tile", 51, 49]])(
    "offers Garrison on %s outside your reach",
    (_label, x, y) => {
      const state = createInitialState();
      state.me = "me";
      state.gold = 10_000;
      state.manpower = 10_000;
      state.tiles.set(keyFor(0, 0), settledTownTile);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const tile = { x: 50 + dx, y: 50 + dy, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
          if (dx === 0 && dy === 0) tile.naturalWonder = { type: "WARPRESS", relicVersion: 1, remainingUses: 5 };
          state.tiles.set(keyFor(tile.x, tile.y), tile);
        }
      }
      const tapped = state.tiles.get(keyFor(x, y))!;
      const settle = findAction(menuActionsForSingleTile(state, tapped, baseDeps as never), "settle_land");
      expect(settle).toBeDefined();
      expect(settle?.disabled).toBeFalsy();
    }
  );

  // Regression (first-15 round 2, Priya): Garrison was offered on her frontier tile while Insurgents were
  // capturing it, then failed with "Action failed: tile is under attack".
  it("disables Garrison with the reason on a tile an enemy is attacking", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), settledTownTile);
    state.tiles.set(keyFor(1, 0), frontierTile);
    state.incomingAttacksByTile.set(keyFor(1, 0), { attackerName: "Insurgents", resolvesAt: Date.now() + 18_000 });

    const settle = findAction(menuActionsForSingleTile(state, frontierTile, baseDeps as never), "settle_land");
    expect(settle?.disabled).toBe(true);
    expect(settle?.disabledReason).toMatch(/^Under attack by Insurgents · free in 1[78]s$/);
  });

  it("shows settle_land with its gain/upkeep line and auto-settle checkbox on a resource tile even before the economy exists", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.autoSettle = loadedAutoSettleState({ ...NEW_PLAYER_AUTO_SETTLE_PREFS });
    const farm = { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", resource: "FARM" } as Tile;
    state.tiles.set(keyFor(1, 0), farm);

    const actions = menuActionsForSingleTile(state, farm, baseDeps as never);
    const settle = findAction(actions, "settle_land");
    expect(settle?.detail).toContain("Gain: +1 food slot. Upkeep: none.");
    expect(settle?.autoSettleOption).toMatchObject({ category: "FARM", checked: false });
    expect(settle?.recommended).toBe(true);
  });

  it("shows and recommends Garrison on a grown town's support tile before the economy is established", () => {
    // Regression: support tiles counted as plain tiles, so without a garrisoned
    // food tile they had no Garrison option at all.
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), { ...settledTownTile, town: { name: "Capital", type: "FARMING", populationTier: "TOWN" } } as Tile);
    state.tiles.set(keyFor(1, 0), frontierTile);

    const settle = findAction(menuActionsForSingleTile(state, frontierTile, baseDeps as never), "settle_land");
    expect(settle).toBeDefined();
    expect(settle?.recommended).toBe(true);
  });

  it("also recommends it on a natural wonder, but not on a plain tile", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), settledTownTile);
    state.tiles.set(keyFor(2, 0), { x: 2, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", resource: "FARM" } as Tile);
    const wonder = { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", naturalWonder: { type: "RAINBOW_RIDGE" } } as unknown as Tile;
    const wonderSettle = findAction(menuActionsForSingleTile(state, wonder, baseDeps as never), "settle_land");
    expect(wonderSettle?.recommended).toBe(true);
    expect(wonderSettle?.autoSettleOption).toBeUndefined();
    expect(findAction(menuActionsForSingleTile(state, frontierTile, baseDeps as never), "settle_land")?.recommended).toBeUndefined();
  });

  it("shows settle_land at the bottom of the actions list once the economy is established", () => {
    const state = createInitialState();
    state.me = "me";
    state.gold = 10_000;
    state.manpower = 10_000;
    state.tiles.set(keyFor(0, 0), settledTownTile);
    state.tiles.set(keyFor(2, 0), { x: 2, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", resource: "FARM" } as Tile);
    state.tiles.set(keyFor(1, 0), frontierTile);

    const actions = menuActionsForSingleTile(state, frontierTile, baseDeps as never);
    const settleIndex = actions.findIndex((a) => a.id === "settle_land");
    expect(settleIndex).toBeGreaterThanOrEqual(0);
    // Settle Land is pushed after every other build/muster/ability action for
    // the tile -- only a handful of always-on trailing actions (retort recast,
    // crystal core, create-mountain, abandon-territory) come after it.
    expect(actions.length - settleIndex).toBeLessThanOrEqual(4);
  });
});
