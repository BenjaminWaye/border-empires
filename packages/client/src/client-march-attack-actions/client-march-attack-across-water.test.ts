import { afterEach, describe, expect, it, vi } from "vitest";

// A seeded world with a sea strait on rows 12-13 all the way round. The client
// has no tile data for the strait (never scouted): only the seeded terrain says
// it is water, as the real map on the server does.
vi.mock("@border-empires/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@border-empires/shared")>()),
  worldSeedWasSet: () => true,
  terrainAt: (_x: number, y: number) => (y === 12 || y === 13 ? "SEA" : "LAND")
}));

import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { markMusterUnlocked } from "../client-muster-unlock/client-muster-unlock-storage.js";
import { NO_LAND_ROUTE_REASON } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import { injectMarchAttackActions, marchAttackOptions } from "./client-march-attack-actions.js";

const NO_ORIGIN = "No bordering origin tile or linked dock";
const unlocked = { authEmail: "a@example.com", bridgeDebugSeasonId: "season-1" };

const stateWith = (tiles: Tile[]): ClientState => {
  const state = Object.assign(createInitialState(), unlocked);
  state.me = "me";
  state.musterFlagLimit = 2;
  state.tiles = new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));
  return state;
};

const beach: Tile = { x: 20, y: 15, terrain: "LAND", ownerId: "rival" };
const homeTiles: Tile[] = [
  { x: 20, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" },
  { x: 20, y: 11, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" },
  beach
];

const menu = (): TileMenuView => ({
  title: "",
  subtitle: "",
  tabs: ["overview", "actions"],
  overviewLines: [],
  actions: [
    { id: "launch_attack", label: "Launch Attack", disabled: true, disabledReason: NO_ORIGIN },
    { id: "attack_connected_region", label: "Attack Connected Region (3)", disabled: true, disabledReason: NO_ORIGIN }
  ] as TileActionDef[],
  buildings: [],
  crystal: []
});

// Playtest Run 7 (pt-oldphone, Days 13 and 15): a beach across the strait said "No bordering origin tile" yet
// offered a gold "Attack · From a new flag" at "Win chance 100%"; after Go the march stopped with "No land route".
// The client's route flood counted every unscouted tile as land, so it walked across the sea.
describe("March Attack on a beach across unscouted water", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("finds no route through seeded sea", () => {
    expect(marchAttackOptions(stateWith(homeTiles), beach)).toEqual({ flags: [] });
  });

  it("offers no Attack: Launch Attack stays disabled and says there is no land route", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) } });
    markMusterUnlocked(unlocked.authEmail, unlocked.bridgeDebugSeasonId);
    const view = menu();
    injectMarchAttackActions(view, beach, stateWith(homeTiles));
    expect(view.actions.some((action) => action.id.startsWith("march_attack"))).toBe(false);
    expect(view.actions.every((action) => action.disabled === true)).toBe(true);
    expect(view.actions[0]?.disabledReason).toBe(NO_LAND_ROUTE_REASON);
  });

  it("still offers the march, without the contradictory region row, when land joins the two", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) } });
    markMusterUnlocked(unlocked.authEmail, unlocked.bridgeDebugSeasonId);
    const bridged = stateWith([...homeTiles, { x: 21, y: 12, terrain: "LAND" }, { x: 21, y: 13, terrain: "LAND" }]);
    const view = menu();
    injectMarchAttackActions(view, beach, bridged);
    expect(view.actions.map((action) => action.id)).toEqual(["march_attack_new_flag"]);
  });
});
