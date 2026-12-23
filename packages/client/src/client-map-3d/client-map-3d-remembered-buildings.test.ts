import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { addRememberedBuildingsForTile, rememberedForestKeepSlot, type RememberedBuildingContext } from "./client-map-3d-remembered-buildings.js";
import { createAfcJoinDropState } from "../client-afc-join-drop/client-afc-join-drop-state.js";

// Regression: buildings on fogged tiles used to vanish in 3D (the fog branch of
// the terrain rebuild drew only the ground). They now stay as last seen, but
// every layer is told to hold still and no build in progress is shown.
const layers = () => {
  const contactShadowOverlay = { addShadow: vi.fn() };
  return {
    townOverlay: { addInstance: vi.fn() },
    dockOverlay: { addInstance: vi.fn() },
    watchtowerOverlay: { addInstance: vi.fn() },
    waystationOverlay: { addInstance: vi.fn() },
    afcOverlay: { addAfc: vi.fn() },
    buildings: {
      contactShadowOverlay,
      structureOverlay: { addInstance: vi.fn() },
      umbriteExtractionRigOverlay: { addInstance: vi.fn() },
      umbriteWeaponsFactoryOverlay: { addInstance: vi.fn() },
      tradeNexusOverlay: { addInstance: vi.fn() },
      ambaricTransformerOverlay: { addInstance: vi.fn() },
      observatoryCooldownBadgeOverlay: { addInstance: vi.fn(), addSiphonModeInstance: vi.fn(), siphonDrain: { addDrainedTile: vi.fn() } }
    },
    fortifications: {
      contactShadowOverlay,
      fortOverlay: { addInstance: vi.fn() },
      relayBeaconOverlay: { addInstance: vi.fn() },
      siegeTowerOverlay: { addInstance: vi.fn() }
    },
    rawResources: {
      farmland: { addInstance: vi.fn() },
      fishing: { addInstance: vi.fn() },
      titaniumDeposit: { addInstance: vi.fn() },
      umbriteDeposit: { addInstance: vi.fn() },
      generic: { addInstance: vi.fn() }
    }
  };
};

const context = (tiles: Map<string, Tile>, dockEndpointKeys = new Set<string>(), afcJoinDrop = createAfcJoinDropState()): RememberedBuildingContext => ({
  state: { tiles, tilesRevision: 1, me: "me", siegeAimOverrides: new Map(), afcJoinDrop },
  keyFor: (x, y) => `${x},${y}`, wrapX: (x) => x, wrapY: (y) => y,
  terrainAt: (x) => (x > 5 ? "SEA" : "LAND"), elevationAt: () => 0.1, dockEndpointKeys, rebuildStartAt: 0, afcPadSurfaceY: () => 0.45
});

const site = { x: 1, z: 2, surfaceY: 0.3, flatOverlayY: 0.2, wx: 5, wy: 5, tileKey: "5,5" };

describe("remembered buildings on fogged 3D tiles", () => {
  it("draws the town, watchtower, waystation and dock standing still", () => {
    const target = layers();
    const tile: Tile = {
      x: 5, y: 5, terrain: "LAND", dockId: "d1",
      town: { type: "MARKET", populationTier: "CITY" } as NonNullable<Tile["town"]>,
      watchtower: { activated: false, revealUntil: Number.MAX_SAFE_INTEGER },
      waystation: { activated: false } as NonNullable<Tile["waystation"]>
    };
    addRememberedBuildingsForTile(tile, site, target, context(new Map([["5,5", tile]])));
    expect(target.townOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, "CITY", 5, 5, true, undefined, "default");
    expect(target.watchtowerOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5, tile.watchtower, true);
    expect(target.waystationOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5, tile.waystation, true);
    expect(target.dockOverlay.addInstance).toHaveBeenCalledTimes(1);
  });

  it("draws a fogged town and fort in their owner's building skin, as last seen", () => {
    const target = layers();
    const tile: Tile = {
      x: 5, y: 5, terrain: "LAND", ownerId: "rival",
      town: { type: "MARKET", populationTier: "CITY" } as NonNullable<Tile["town"]>,
      fort: { status: "active", ownerId: "rival" } as NonNullable<Tile["fort"]>
    };
    const ctx = context(new Map([["5,5", tile]]));
    const looks = new Map([["rival", { buildings: "buildings-void-legion" as const }]]);
    addRememberedBuildingsForTile(tile, site, target, { ...ctx, state: { ...ctx.state, playerCosmetics: looks } });
    expect(target.townOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, "CITY", 5, 5, true, undefined, "void-legion");
    expect(target.fortifications.fortOverlay.addInstance.mock.calls[0]?.[11]).toBe("void-legion");
  });

  it("freezes structures, shows no build in progress and no owner badge", () => {
    const target = layers();
    const tile: Tile = {
      x: 5, y: 5, terrain: "LAND", ownerId: "me",
      economicStructure: { type: "MANUFACTORY", status: "under_construction", ownerId: "me", completesAt: Number.MAX_SAFE_INTEGER } as NonNullable<Tile["economicStructure"]>,
      observatory: { status: "active", ownerId: "me", cooldownUntil: Number.MAX_SAFE_INTEGER } as NonNullable<Tile["observatory"]>
    };
    addRememberedBuildingsForTile(tile, site, target, context(new Map([["5,5", tile]])));
    expect(target.buildings.structureOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, "MANUFACTORY", undefined, undefined, true);
    expect(target.buildings.ambaricTransformerOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5, true, false);
    expect(target.buildings.observatoryCooldownBadgeOverlay.addInstance).not.toHaveBeenCalled();
  });

  it("freezes siege towers and relay beacons", () => {
    const tower = layers();
    const towerTile: Tile = { x: 5, y: 5, terrain: "LAND", siegeBattery: { status: "active", ownerId: "p2", variant: "SIEGE_TOWER" } as NonNullable<Tile["siegeBattery"]> };
    addRememberedBuildingsForTile(towerTile, site, tower, context(new Map([["5,5", towerTile]])));
    expect(tower.fortifications.siegeTowerOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5, "SIEGE_TOWER", true);

    const beacon = layers();
    const beaconTile: Tile = { x: 5, y: 5, terrain: "LAND", economicStructure: { type: "RELAY_BEACON", status: "active", ownerId: "p2" } as NonNullable<Tile["economicStructure"]> };
    addRememberedBuildingsForTile(beaconTile, site, beacon, context(new Map([["5,5", beaconTile]])));
    expect(beacon.fortifications.relayBeaconOverlay.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5, true, undefined);
  });

  it("draws the AFC and its docked modules standing still, unless it is still landing", () => {
    const target = layers();
    const tile: Tile = { x: 5, y: 5, terrain: "LAND", afc: { ownerId: "p2", status: "active", modules: ["trade", "radar"] } };
    addRememberedBuildingsForTile(tile, site, target, context(new Map([["5,5", tile]])));
    expect(target.afcOverlay.addAfc).toHaveBeenCalledWith(1, 2, 0.45, 5, 5, ["trade", "radar"], true);

    const landing = layers();
    const drop = { ...createAfcJoinDropState(), phase: "playing" as const, revealed: true, x: 5, y: 5 };
    addRememberedBuildingsForTile(tile, site, landing, context(new Map([["5,5", tile]]), new Set(), drop));
    expect(landing.afcOverlay.addAfc).not.toHaveBeenCalled();
  });

  it("draws the remembered raw resource under the fog", () => {
    // Regression (player report 2026-11-25): the fog branch skipped the resource pass, so resources vanished under fog.
    const target = layers();
    const farm: Tile = { x: 5, y: 5, terrain: "LAND", resource: "FARM" };
    addRememberedBuildingsForTile(farm, site, target, context(new Map([["5,5", farm]])));
    expect(target.rawResources.farmland.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5);

    const titanium = layers();
    const deposit: Tile = { x: 5, y: 5, terrain: "LAND", resource: "TITANIUM" };
    addRememberedBuildingsForTile(deposit, site, titanium, context(new Map([["5,5", deposit]])));
    expect(titanium.rawResources.titaniumDeposit.addInstance).toHaveBeenCalledWith(1, 2, 0.3, 5, 5);

    const fish = layers();
    const fishing: Tile = { x: 5, y: 5, terrain: "LAND", resource: "FISH" };
    addRememberedBuildingsForTile(fishing, site, fish, context(new Map([["5,5", fishing]])));
    expect(fish.rawResources.fishing.addInstance).toHaveBeenCalledWith(1, 2, 0.2, 5, 5, expect.objectContaining({ dx: 1, dy: 0 }));
  });

  it("skips the raw site when a farm improvement stands in for it, as in sight", () => {
    const target = layers();
    const tile: Tile = { x: 5, y: 5, terrain: "LAND", resource: "FARM", economicStructure: { type: "HYDROGARDEN", status: "active", ownerId: "p2" } as NonNullable<Tile["economicStructure"]> };
    addRememberedBuildingsForTile(tile, site, target, context(new Map([["5,5", tile]])));
    expect(target.rawResources.farmland.addInstance).not.toHaveBeenCalled();
  });

  it("clears the forest around a remembered Umbrite deposit, and only there", () => {
    // Regression: the fogged forest took no keep-slot filter, so trees grew through a remembered deposit.
    const keep = rememberedForestKeepSlot({ x: 5, y: 5, terrain: "LAND", resource: "UMBRITE", fogged: true }, 5, 5);
    expect(keep).toBeDefined();
    expect(Array.from({ length: 16 }, (_, slot) => keep!(slot))).toContain(false);
    expect(rememberedForestKeepSlot({ x: 5, y: 5, terrain: "LAND", resource: "FARM", fogged: true }, 5, 5)).toBeUndefined();
  });

  it("draws nothing on water", () => {
    const target = layers();
    addRememberedBuildingsForTile({ x: 5, y: 5, terrain: "SEA", dockId: "d1" }, site, target, context(new Map()));
    expect(target.dockOverlay.addInstance).not.toHaveBeenCalled();
  });
});
