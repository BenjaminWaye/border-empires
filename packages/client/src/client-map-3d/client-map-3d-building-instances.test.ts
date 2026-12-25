import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { addBuildingInstancesForTile } from "./client-map-3d-building-instances.js";
import { addFortificationInstancesForTile } from "../client-map-3d-fortification-instances.js";

const site = { x: 0, z: 0, surfaceY: 0, wx: 0, wy: 0 };
const state = { tiles: new Map<string, Tile>(), tilesRevision: 1, me: "me" };
const overlays = () => ({
  contactShadowOverlay: { addShadow: vi.fn() },
  structureOverlay: { addInstance: vi.fn() },
  umbriteExtractionRigOverlay: { addInstance: vi.fn() },
  umbriteWeaponsFactoryOverlay: { addInstance: vi.fn() },
  tradeNexusOverlay: { addInstance: vi.fn() },
  ambaricTransformerOverlay: { addInstance: vi.fn() },
  observatoryCooldownBadgeOverlay: { addInstance: vi.fn(), addSiphonModeInstance: vi.fn(), siphonDrain: { addDrainedTile: vi.fn() } }
});

describe.each(["under_construction", "removing", "active", "inactive"] as const)("%s building routing", (status) => {
  it.each(["TRADE_NEXUS", "UMBRITE_WEAPONS_FACTORY"] as const)("passes construction state to %s", (type) => {
    const target = overlays();
    const tile: Tile = { x: 0, y: 0, terrain: "LAND", economicStructure: { type, status, ownerId: "me", pausedAt: 10 } };
    addBuildingInstancesForTile(tile, site, target, state, 0, undefined);
    const add = type === "TRADE_NEXUS" ? target.tradeNexusOverlay.addInstance : target.umbriteWeaponsFactoryOverlay.addInstance;
    expect(add).toHaveBeenCalledWith(0, 0, 0, 0, 0, status === "under_construction" || status === "removing");
  });
  it("passes construction and disabled state to the observatory", () => {
    const target = overlays();
    const tile: Tile = { x: 0, y: 0, terrain: "LAND", observatory: { status, ownerId: "me", pausedAt: 10 } };
    addBuildingInstancesForTile(tile, site, target, state, 0, undefined);
    expect(target.ambaricTransformerOverlay.addInstance).toHaveBeenCalledWith(
      0, 0, 0, 0, 0, status === "under_construction" || status === "removing", status === "inactive"
    );
  });
});

it.each(["under_construction", "removing", "active"] as const)("routes %s siege tower construction state", (status) => {
  const addInstance = vi.fn();
  const tile: Tile = { x: 0, y: 0, terrain: "LAND", siegeBattery: { status, ownerId: "me", variant: "SIEGE_TOWER" } };
  addFortificationInstancesForTile(tile, site, {
    siegeTowerOverlay: { addInstance }, fortOverlay: { addInstance: vi.fn() },
    relayBeaconOverlay: { addInstance: vi.fn() }, contactShadowOverlay: { addShadow: vi.fn() }
  }, { state: { ...state, siegeAimOverrides: new Map() }, keyFor: (x, y) => `${x},${y}`, wrapX: (x) => x, wrapY: (y) => y }, 0);
  expect(addInstance).toHaveBeenCalledWith(0, 0, 0, 0, 0, "SIEGE_TOWER", status !== "active");
});

// Player report 2026-12-14: a drained (Siphoned) tile showed only the flat 2D
// red X through the 3D view; the 3D renderer drew nothing of its own.
describe("Siphon drain routing", () => {
  const drained: Tile = { x: 0, y: 0, terrain: "LAND", ownerId: "victim", sabotage: { ownerId: "caster", endsAt: Number.MAX_SAFE_INTEGER, outputMultiplier: 0, observatoryTileKey: "5,6" } };
  it("sends a drained tile to the 3D drain layer with its caster tower", () => {
    const target = overlays();
    addBuildingInstancesForTile(drained, site, target, state, 0, undefined);
    expect(target.observatoryCooldownBadgeOverlay.siphonDrain.addDrainedTile).toHaveBeenCalledWith(0, 0, 0, 0, "5,6");
  });
  it("leaves remembered (fogged) tiles alone", () => {
    const target = overlays();
    addBuildingInstancesForTile(drained, site, target, state, 0, undefined, true);
    expect(target.observatoryCooldownBadgeOverlay.siphonDrain.addDrainedTile).not.toHaveBeenCalled();
  });
});

it("routes a bunker only for an exposed garrison outside a fort perimeter", () => {
  const tile: Tile = { x: 10, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
  const tiles = new Map<string, Tile>();
  const posts = { add: vi.fn(), clear: vi.fn(), commit: vi.fn(), dispose: vi.fn() };
  const draw = () => addFortificationInstancesForTile(tile, { ...site, wx: 10, wy: 20 }, {
    siegeTowerOverlay: { addInstance: vi.fn() }, fortOverlay: { addInstance: vi.fn(), posts },
    relayBeaconOverlay: { addInstance: vi.fn() }, contactShadowOverlay: { addShadow: vi.fn() }
  }, { state: { ...state, tiles, siegeAimOverrides: new Map() }, keyFor: (x, y) => `${x},${y}`, wrapX: (x) => x, wrapY: (y) => y }, 0);
  draw();
  expect(posts.add).not.toHaveBeenCalled();
  tiles.set("11,20", { x: 11, y: 20, terrain: "LAND" });
  draw();
  expect(posts.add).toHaveBeenCalledTimes(1);
  tiles.set("8,20", { x: 8, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
    fort: { ownerId: "me", status: "active", variant: "FORT" } });
  draw();
  expect(posts.add).toHaveBeenCalledTimes(1);
});
