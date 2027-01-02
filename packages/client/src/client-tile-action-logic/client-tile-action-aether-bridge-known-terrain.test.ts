import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import { computeCrystalTargets } from "./client-crystal-targeting.js";
import type { Tile, TileActionDef } from "../client-types.js";

// Regression coverage for the Aether Bridge coastal-land check reading real
// synced tile terrain instead of the procedural terrainAt() guess.
// terrainAt() recomputes terrain purely from the world seed, with no
// knowledge of server-side overrides (dock/channel carving, player-made
// mountains, connectivity fixes) -- exactly the kind of edit that clusters
// around coastlines. A tile whose neighbor is only "coastal" because of such
// an override must still be recognized, even though terrainAt() alone would
// say every neighbor is LAND.

const keyFor = (x: number, y: number): string => `${x},${y}`;

const baseDeps = {
  keyFor,
  parseKey: (k: string) => {
    const [x, y] = k.split(",").map(Number);
    return { x, y };
  },
  wrapX: (x: number) => x,
  wrapY: (y: number) => y,
  terrainAt: () => "LAND" as const, // procedural guess always disagrees with the carved channel below
  chebyshevDistanceClient: (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by)),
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

const findAction = (actions: TileActionDef[], id: TileActionDef["id"]): TileActionDef | undefined => actions.find((action) => action.id === id);

const stateWithNavigation = (): ReturnType<typeof createInitialState> => {
  const state = createInitialState();
  state.me = "me";
  state.techIds = ["navigation"];
  return state;
};

describe("Aether Bridge coastal check uses real synced tile terrain", () => {
  it("enables casting on a tile whose only sea neighbor is a synced override the procedural terrainAt() doesn't know about", () => {
    const state = stateWithNavigation();
    const obsTile: Tile = {
      x: 0,
      y: 0,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      observatory: { ownerId: "me", status: "active" }
    } as Tile;
    state.tiles.set(keyFor(0, 0), obsTile);
    const targetTile: Tile = { x: 5, y: 5, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(5, 5), targetTile);
    // A dock/channel-carved SEA tile diagonally adjacent -- terrainAt() (the
    // procedural fallback in baseDeps above) says "LAND" for every
    // coordinate, so only reading the real synced tile catches this.
    state.tiles.set(keyFor(6, 6), { x: 6, y: 6, terrain: "SEA" } as Tile);
    // My garrisoned shore on the far side of the channel: where the bridge starts.
    state.tiles.set(keyFor(7, 7), { x: 7, y: 7, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);

    const actions = menuActionsForSingleTile(state, targetTile, baseDeps as never);
    const bridge = findAction(actions, "aether_bridge");
    expect(bridge).toBeDefined();
    expect(bridge?.disabled).not.toBe(true);
    expect(JSON.stringify(bridge)).toContain("crosses up to 10 sea tiles");

    const { validTargets, originByTarget } = computeCrystalTargets(state, "aether_bridge", { ...baseDeps, selectedTile: () => undefined });
    expect(validTargets.has(keyFor(5, 5))).toBe(true);
    expect(originByTarget.get(keyFor(5, 5))).toBe(keyFor(7, 7));

    // The same coast held by an enemy whose Aether Tower shields it: the server
    // rejects the landing, so it isn't offered (and it glows red on the map).
    state.tiles.set(keyFor(5, 5), { ...targetTile, ownerId: "enemy", ownershipState: "SETTLED" } as Tile);
    const shielded = computeCrystalTargets(state, "aether_bridge", { ...baseDeps, selectedTile: () => undefined, hostileObservatoryProtectingTile: () => ({ x: 9, y: 9, ownerId: "enemy", relation: "enemy" as const }) });
    expect(shielded.validTargets.has(keyFor(5, 5))).toBe(false);

    // ...but a truced owner's shielded coast stays landable: the server only
    // blocks owners that are neither allied nor truced (isAlliedOrTruced).
    const truce = { otherPlayerId: "enemy", otherPlayerName: "Enemy", startedAt: 0, endsAt: Number.MAX_SAFE_INTEGER, createdByPlayerId: "me" };
    const truced = computeCrystalTargets(state, "aether_bridge", {
      ...baseDeps,
      selectedTile: () => undefined,
      hostileObservatoryProtectingTile: () => ({ x: 9, y: 9, ownerId: "enemy", relation: "enemy" as const }),
      activeTruceWithPlayer: (playerId?: string | null) => (playerId === "enemy" ? truce : undefined)
    });
    expect(truced.validTargets.has(keyFor(5, 5))).toBe(true);
  });

  // Fast playtest run 3, pt-techtree: "Valid targets in view: 85", then "no garrisoned coastal tile can reach this target".
  it("neither highlights nor offers a shore no garrisoned coast of yours can reach", () => {
    const state = stateWithNavigation();
    state.tiles.set(keyFor(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", observatory: { ownerId: "me", status: "active" } } as Tile);
    const target: Tile = { x: 12, y: 0, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(12, 0), target);
    for (let x = 2; x < 12; x += 1) state.tiles.set(keyFor(x, 0), { x, y: 0, terrain: "SEA" } as Tile);
    // Only frontier on this side, and it is not garrisoned.
    state.tiles.set(keyFor(1, 0), { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile);
    const targets = (): Set<string> => computeCrystalTargets(state, "aether_bridge", { ...baseDeps, selectedTile: () => undefined }).validTargets;
    expect(targets().size).toBe(0);
    expect(findAction(menuActionsForSingleTile(state, target, baseDeps as never), "aether_bridge")).toMatchObject({ disabled: true, disabledReason: "No garrisoned coast of yours 1 to 10 sea tiles away, straight across" });
    state.tiles.set(keyFor(1, 0), { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
    expect([...targets()]).toEqual([keyFor(12, 0)]);
    // On the coast it leaves from, it says to pick the other side (six-player playtest 2027-01-06, pt-predator).
    expect(findAction(menuActionsForSingleTile(state, state.tiles.get(keyFor(1, 0))!, baseDeps as never), "aether_bridge")).toMatchObject({ disabledReason: "Pick the far shore instead, while a drone sees it" });
  });

  it("keeps casting disabled when no real neighbor tile is sea, even though it's otherwise a plausible target", () => {
    const state = stateWithNavigation();
    const obsTile: Tile = {
      x: 0,
      y: 0,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      observatory: { ownerId: "me", status: "active" }
    } as Tile;
    state.tiles.set(keyFor(0, 0), obsTile);
    const targetTile: Tile = { x: 5, y: 5, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(5, 5), targetTile);

    const actions = menuActionsForSingleTile(state, targetTile, baseDeps as never);
    const bridge = findAction(actions, "aether_bridge");
    expect(bridge).toMatchObject({ disabled: true, disabledReason: "Target must be coastal land" });
  });

  it("wraps neighbor coordinates before the synced-tile lookup, so a target on the world seam still finds its wrapped-around sea neighbor", () => {
    const WORLD_WIDTH = 10;
    const wrappedDeps = { ...baseDeps, wrapX: (x: number) => ((x % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH };
    const state = stateWithNavigation();
    const obsTile: Tile = {
      x: 0,
      y: 0,
      terrain: "LAND",
      ownerId: "me",
      ownershipState: "SETTLED",
      observatory: { ownerId: "me", status: "active" }
    } as Tile;
    state.tiles.set(keyFor(0, 0), obsTile);
    // Target sits at the world's east edge (x = WORLD_WIDTH - 1); its
    // diagonal neighbor at unwrapped x = WORLD_WIDTH wraps to x = 0.
    const targetTile: Tile = { x: WORLD_WIDTH - 1, y: 5, terrain: "LAND" } as Tile;
    state.tiles.set(keyFor(WORLD_WIDTH - 1, 5), targetTile);
    state.tiles.set(keyFor(0, 6), { x: 0, y: 6, terrain: "SEA" } as Tile);

    const actions = menuActionsForSingleTile(state, targetTile, wrappedDeps as never);
    const bridge = findAction(actions, "aether_bridge");
    // It counts as coastal; what is missing is a garrisoned shore to start from.
    expect(bridge).toMatchObject({ disabledReason: "No garrisoned coast of yours 1 to 10 sea tiles away, straight across" });
  });
});
