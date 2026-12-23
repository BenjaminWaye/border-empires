// Buildings on a tile remembered under fog: seen before, out of sight now.
// The client keeps the tile as it was the last time it was witnessed (the
// FOG delta freezes it), so its town, structures, fort, dock, watchtower,
// waystation, Aether Fabrication Complex (with its docked modules) and raw resource site are drawn where they stood -- but standing still: no spinning
// parts, no smoke or steam, no build in progress, no owner-only badges. They
// sit under the fogged mist, which hazes every building material above the
// sheet (client-map-3d-fogged-mist-haze.ts). The 2D counterpart is
// drawRememberedStructures2D.
import { isSeaTerrain, type ResourceType } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { addRawResourceInstance, type RawResourceOverlays } from "../client-map-3d-raw-resource-dispatch/client-map-3d-raw-resource-dispatch.js";
import { resolvedMapResource3D } from "../client-resource-networks/network-resource-3d.js";
import { fishingWaterDirection } from "../client-food-tile-placement.js";
import { forestTreeKeepSlot } from "../client-map-3d-forest-structure-gate.js";
import type { TownOverlay } from "../client-map-3d-town-overlay.js";
import { buildingSkinFor } from "../client-building-skin/building-skin.js";
import type { DockOverlay } from "../client-map-3d-dock-overlay.js";
import type { WatchtowerOverlay } from "../client-map-3d-watchtower-overlay.js";
import type { WaystationOverlay } from "../client-map-3d-waystation-overlay.js";
import type { AfcOverlayGroup } from "../client-map-3d-afc-module-family.js";
import { isAfcModelHiddenForJoinDrop, type AfcJoinDropState } from "../client-afc-join-drop/client-afc-join-drop-state.js";
import { townIdentityForTile } from "../client-town-identity.js";
import { harbourFacingAt, rotationForFacing } from "../client-harbour-slipways/client-harbour-slipways.js";
import { DEFAULT_CONTACT_SHADOW_RADIUS_TILES, LARGE_CONTACT_SHADOW_RADIUS_TILES } from "../client-map-3d-contact-shadow/client-map-3d-contact-shadow.js";
import { addBuildingInstancesForTile, type BuildingOverlays, type BuildingState } from "./client-map-3d-building-instances.js";
import {
  addFortificationInstancesForTile,
  type FortificationInstanceDeps,
  type FortificationInstanceOverlays
} from "../client-map-3d-fortification-instances.js";

export type RememberedBuildingLayers = {
  readonly townOverlay: Pick<TownOverlay, "addInstance">;
  readonly dockOverlay: Pick<DockOverlay, "addInstance">;
  readonly watchtowerOverlay: Pick<WatchtowerOverlay, "addInstance">;
  readonly waystationOverlay: Pick<WaystationOverlay, "addInstance">;
  readonly afcOverlay: Pick<AfcOverlayGroup, "addAfc">;
  /** Economic structures, district buildings and Aether Towers; its contact shadows serve every layer here. */
  readonly buildings: BuildingOverlays;
  readonly fortifications: FortificationInstanceOverlays;
  /** The tile's raw resource (farmland, fishing site, deposit...), the same layers the live pass draws it with. */
  readonly rawResources: RawResourceOverlays;
};

export type RememberedBuildingContext = FortificationInstanceDeps & {
  readonly state: FortificationInstanceDeps["state"] & BuildingState & { readonly afcJoinDrop: AfcJoinDropState };
  readonly terrainAt: (wx: number, wy: number) => Tile["terrain"];
  /** Heightfield elevation at a world tile, for the dock deck. */
  readonly elevationAt: (wx: number, wy: number) => number;
  readonly dockEndpointKeys: ReadonlySet<string>;
  readonly rebuildStartAt: number;
  readonly afcPadSurfaceY: (wx: number, wy: number) => number;
};

export type RememberedBuildingSite = {
  readonly x: number;
  readonly z: number;
  readonly surfaceY: number;
  readonly flatOverlayY: number;
  readonly wx: number;
  readonly wy: number;
  readonly tileKey: string;
};

/** The resource a remembered tile was last seen with, limited to what the 3D map draws (no synthetic photo-mode fill). */
export const rememberedResource3D = (tile: Tile | undefined, wx: number, wy: number): ResourceType | undefined =>
  resolvedMapResource3D(wx, wy, "LAND", tile, false, undefined, false);

/** Tree slots left standing on a remembered forest tile: as in sight, an Umbrite deposit drawn there gets its clearing. */
export const rememberedForestKeepSlot = (tile: Tile | undefined, wx: number, wy: number): ((slot: number) => boolean) | undefined =>
  forestTreeKeepSlot(tile, rememberedResource3D(tile, wx, wy), wx, wy);

export const addRememberedBuildingsForTile = (
  tile: Tile,
  site: RememberedBuildingSite,
  layers: RememberedBuildingLayers,
  context: RememberedBuildingContext
): void => {
  if (tile.terrain !== "LAND") return;
  const { x, z, surfaceY, wx, wy } = site;
  const shadows = layers.buildings.contactShadowOverlay;
  if (tile.dockId || context.dockEndpointKeys.has(site.tileKey)) {
    const dockSurfaceY = Math.max(context.elevationAt(wx, wy), -0.04) + 0.02;
    layers.dockOverlay.addInstance(x, z, dockSurfaceY, rotationForFacing(harbourFacingAt(context.terrainAt, wx, wy)), wx, wy, buildingSkinFor(context.state.playerCosmetics, tile.ownerId));
    shadows.addShadow(x, z, dockSurfaceY, DEFAULT_CONTACT_SHADOW_RADIUS_TILES);
  }
  const townTier = townIdentityForTile(tile)?.populationTier;
  if (townTier) {
    layers.townOverlay.addInstance(x, z, surfaceY, townTier, wx, wy, true, undefined, buildingSkinFor(context.state.playerCosmetics, tile.ownerId));
    shadows.addShadow(x, z, surfaceY, LARGE_CONTACT_SHADOW_RADIUS_TILES);
  }
  if (tile.watchtower) {
    layers.watchtowerOverlay.addInstance(x, z, surfaceY, wx, wy, tile.watchtower, true);
    shadows.addShadow(x, z, surfaceY, DEFAULT_CONTACT_SHADOW_RADIUS_TILES);
  }
  if (tile.waystation) {
    layers.waystationOverlay.addInstance(x, z, surfaceY, wx, wy, tile.waystation, true);
    shadows.addShadow(x, z, surfaceY, DEFAULT_CONTACT_SHADOW_RADIUS_TILES);
  }
  if (tile.afc && !isAfcModelHiddenForJoinDrop(context.state.afcJoinDrop, wx, wy)) {
    const padY = context.afcPadSurfaceY(wx, wy);
    layers.afcOverlay.addAfc(x, z, padY, wx, wy, tile.afc.modules ?? [], true);
    shadows.addShadow(x, z, site.flatOverlayY, LARGE_CONTACT_SHADOW_RADIUS_TILES);
  }
  addBuildingInstancesForTile(tile, site, layers.buildings, context.state, context.rebuildStartAt, tile.resource, true);
  addFortificationInstancesForTile(tile, site, layers.fortifications, context, context.rebuildStartAt, true);
  // Player report 2026-11-25: resources didn't show through the fog. The tile keeps the resource it was last seen with.
  const resource = rememberedResource3D(tile, wx, wy);
  if (resource) {
    const isWaterAt = (nx: number, ny: number): boolean => isSeaTerrain(context.terrainAt(context.wrapX(nx), context.wrapY(ny)));
    addRawResourceInstance(layers.rawResources, resource, tile, { sceneX: x, sceneZ: z, surfaceY, flatOverlayY: site.flatOverlayY, worldTileX: wx, worldTileY: wy }, () => fishingWaterDirection(isWaterAt, wx, wy));
    shadows.addShadow(x, z, resource === "FISH" ? site.flatOverlayY : surfaceY, DEFAULT_CONTACT_SHADOW_RADIUS_TILES);
  }
};
