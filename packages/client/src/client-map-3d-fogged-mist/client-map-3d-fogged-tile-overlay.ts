import type { Color } from "three";
import type { HillNeighborFlags, RoadCutDirections } from "../client-map-3d-hill-shape.js";
import { normalizeColorForThree } from "../client-three-color/client-three-color.js";
import type { OwnershipOverlay } from "../client-map-3d-ownership-overlay.js";
import { exploredLandTint, type ResourceLensState } from "../client-resource-lens/client-resource-lens.js";
import { rememberedBorderSides, type RememberedBorderDeps } from "../client-tile-borders/client-remembered-borders.js";
import type { Tile } from "../client-types.js";
import { addRememberedBorder } from "./client-map-3d-remembered-border.js";

// One remembered ("fogged") tile's footprint for the fog overlays in
// client-map-3d.ts (the slate wash and the last-known owner tint): flat
// tiles get one quad between their corners, hill tiles drape over the dome.
export type FoggedOverlayTile = {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  /** Corner heights (ground + overlay rise, no hill bonus) at (x0,z0), (x1,z0), (x0,z1), (x1,z1). */
  readonly corner00Y: number;
  readonly corner10Y: number;
  readonly corner01Y: number;
  readonly corner11Y: number;
  readonly isHill: boolean;
  readonly hillNeighbors: HillNeighborFlags;
  readonly wx: number;
  readonly wy: number;
  readonly roadDirs: RoadCutDirections | undefined;
};

export const addFoggedOverlayTile = (overlay: OwnershipOverlay, tile: FoggedOverlayTile, color: Color): void => {
  const { x0, x1, z0, z1, corner00Y, corner10Y, corner01Y, corner11Y } = tile;
  if (tile.isHill) {
    overlay.addHillTile(x0, x1, z0, z1, corner00Y, corner10Y, corner01Y, corner11Y, color, false, tile.hillNeighbors, tile.wx, tile.wy, tile.roadDirs);
  } else {
    overlay.addTile(x0, corner00Y, z0, x1, corner10Y, z0, x0, corner01Y, z1, x1, corner11Y, z1, color, false);
  }
};


export type FoggedOverlayTileDeps = {
  readonly cornerYAt: (wx: number, wy: number) => number;
  readonly rise: number;
  readonly isHillsAt: (wx: number, wy: number) => boolean;
  readonly hillNeighborsAt: (wx: number, wy: number) => HillNeighborFlags;
  readonly hillCutAt: (wx: number, wy: number) => RoadCutDirections | undefined;
};

/** The footprint of the fogged tile (wx, wy) centred on scene (x, z); (wxNext, wyNext) are its wrapped +1 neighbours. */
export const foggedOverlayTileAt = (deps: FoggedOverlayTileDeps, x: number, z: number, wx: number, wy: number, wxNext: number, wyNext: number): FoggedOverlayTile => ({
  x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5,
  corner00Y: deps.cornerYAt(wx, wy) + deps.rise,
  corner10Y: deps.cornerYAt(wxNext, wy) + deps.rise,
  corner01Y: deps.cornerYAt(wx, wyNext) + deps.rise,
  corner11Y: deps.cornerYAt(wxNext, wyNext) + deps.rise,
  isHill: deps.isHillsAt(wx, wy), hillNeighbors: deps.hillNeighborsAt(wx, wy), wx, wy, roadDirs: deps.hillCutAt(wx, wy)
});

export type ExploredLandOverlayDeps = FoggedOverlayTileDeps & {
  readonly state: ResourceLensState;
  readonly fogDarkenOverlay: OwnershipOverlay;
  readonly fogOwnershipOverlay: OwnershipOverlay;
  /** Outlines another House's remembered land; see client-map-3d-remembered-border.ts. */
  readonly rememberedBorderOverlay: OwnershipOverlay;
  readonly borders: RememberedBorderDeps;
  readonly ownerColor: (ownerId: string) => string;
  readonly scratch: Color;
};

/** Explored ground out of sight: its slate wash, then on land the last known owner's tint, or on the Resources lens the resource's. */
export const addExploredLandOverlays = (
  deps: ExploredLandOverlayDeps,
  at: { readonly tile: Tile | undefined; readonly terrain: Tile["terrain"] | undefined; readonly x: number; readonly z: number; readonly wx: number; readonly wy: number; readonly wxNext: number; readonly wyNext: number; readonly wash: Color | undefined }
): void => {
  const footprint = foggedOverlayTileAt(deps, at.x, at.z, at.wx, at.wy, at.wxNext, at.wyNext);
  if (at.wash) addFoggedOverlayTile(deps.fogDarkenOverlay, footprint, at.wash);
  if (at.terrain !== "LAND") return;
  // An owner's FRONTIER is excluded: an ephemeral claim, so tinting stale fog data as "still his" is misleading --
  // stacked on the fog darkening it just read as a dark disconnected box.
  if (!deps.state.showResourceOverlay && at.tile?.ownershipState === "FRONTIER") return;
  const tint = exploredLandTint(deps.state, at.tile, deps.ownerColor);
  if (!tint) return;
  deps.scratch.set(normalizeColorForThree(tint));
  addFoggedOverlayTile(deps.fogOwnershipOverlay, footprint, deps.scratch);
  const sides = deps.state.showResourceOverlay ? undefined : rememberedBorderSides(at.tile, deps.borders); // the Resources lens hides borders
  if (sides) addRememberedBorder(deps.rememberedBorderOverlay, footprint, sides, deps.scratch);
};
