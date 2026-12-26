import { drawPost } from "../client-garrison-post/post-2d.js";
import type { Tile } from "../client-types.js";
import { isFortWreckedByCapture } from "../client-capture-aftermath/client-capture-aftermath.js";
import { drawFortBreach2D } from "../client-map-2d-capture-aftermath.js";
import {
  drawCenteredOverlayRotatedWithAlpha,
  drawCenteredOverlayWithAlpha
} from "../client-map-render/client-map-render-centered-overlay.js";
import { drawConstructionAmbient2D, drawConstructionStructure2D } from "../client-construction-2d/client-construction-2d.js";
import { constructionSiteForTile } from "../client-construction-phase/client-construction-phase.js";
import { DEFAULT_CONSTRUCTION_LAYOUT, FORT_CONSTRUCTION_LAYOUT } from "../client-map-3d-construction/client-map-3d-construction-layout.js";
import {
  fortificationOpeningForTile,
  fortificationOverlayAlphaForTile,
  fortificationOverlayKindForTile,
  siegeAimAwareFacingRadiansForTile,
  stackedRelayBeaconForTile,
  type FortificationOpening,
  type FortificationOverlayDeps,
  type FortificationOverlayKind
} from "./client-fortification-overlays.js";
import { drawFortPerimeterCollapse2D, drawFortPerimeterWall2D, fortPerimeterCoverage } from "../client-fort-perimeter/client-fort-perimeter.js";
import { drawFiringSiegeSprite2D } from "../client-siege-fire-animation/siege-fire-2d.js";
import { fortPerimeterCollapses } from "../client-fort-perimeter/client-fort-perimeter-collapse.js";

// Which structure record a fortification overlay kind is built from; undefined for
// kinds that have no construction rendering yet (siege camps).
const NO_AIM_OVERRIDES: NonNullable<FortificationOverlayDeps["siegeAimOverrides"]> = new Map();

const constructionFieldFor = (kind: FortificationOverlayKind): "fort" | "economicStructure" | undefined =>
  kind === "RELAY_BEACON" ? "economicStructure" : ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"].includes(kind) ? undefined : "fort";

// Split out of client-runtime-loop.ts (already over the repo's 500-line
// file-growth cap): the 2D-canvas draw for a fortification overlay tile.
// Every kind gets a plain centered draw except SIEGE_BATTERY/Siege Battery,
// which aims itself at the nearest known rival tile, or at the battle it is
// firing on (see siegeAimAwareFacingRadiansForTile) -- the 2D counterpart to
// the 3D renderer's facingRad on the siege machine overlay.
export const drawFortificationOverlay2D = (
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  kind: FortificationOverlayKind,
  overlay: HTMLImageElement | undefined,
  px: number,
  py: number,
  size: number,
  facingDeps: FortificationOverlayDeps,
  epochMs: number = Date.now(),
  // Remembered under fog: drawn as last seen, with no build in progress.
  remembered = false
): void => {
  if (!overlay || !overlay.complete || !overlay.naturalWidth) return;
  // A Relay Beacon or a fort being built or removed is drawn in phases with a parts stack
  // and crew (docs/construction-animation-plan.md); siege camps keep the flat translucent
  // look until their own follow-up.
  const field = constructionFieldFor(kind);
  const site = field && !remembered ? constructionSiteForTile(tile, epochMs, field) : undefined;
  const layout = field === "fort" ? FORT_CONSTRUCTION_LAYOUT : DEFAULT_CONSTRUCTION_LAYOUT;
  // A fort *upgrade* keeps the previous tier standing and defending, so it stays fully
  // drawn below; only the ambient crates and crew are added on top.
  const upgradeInProgress = field === "fort" && Boolean(tile.fort?.upgradingFrom);
  if (site && !upgradeInProgress) {
    drawConstructionStructure2D(ctx, overlay, px, py, size, 1, site, epochMs, layout);
    return;
  }
  const alpha = fortificationOverlayAlphaForTile(tile, kind);
  const siegeTier = kind === "SIEGE_BATTERY" || kind === "SIEGE_TOWER" || kind === "DREAD_TOWER" ? kind : undefined;
  // Live map only: a siege structure that just fired turns to its battle and kicks/flares (siege-fire-curves.ts).
  const aimOverrides = remembered ? undefined : facingDeps.siegeAimOverrides;
  const facingRad = siegeTier === "SIEGE_BATTERY" ? siegeAimAwareFacingRadiansForTile(tile, facingDeps, aimOverrides ?? NO_AIM_OVERRIDES, performance.now()) : 0;
  if (siegeTier && aimOverrides && drawFiringSiegeSprite2D(ctx, overlay, siegeTier, { state: { siegeAimOverrides: aimOverrides }, keyFor: facingDeps.keyFor }, tile.x, tile.y, px, py, size, facingRad, alpha)) return;
  if (kind === "SIEGE_BATTERY") {
    // Canvas rotate() is visually clockwise for +angle in this y-down screen
    // space, the opposite handedness from the 3D renderer's Y-axis rotation
    // -- negate so both renderers turn to face the same screen direction.
    drawCenteredOverlayRotatedWithAlpha(ctx, overlay, px, py, size, -facingRad, 1, alpha);
    return;
  }
  drawCenteredOverlayWithAlpha(ctx, overlay, px, py, size, 1, alpha);
  if (site) drawConstructionAmbient2D(ctx, px, py, size, site, epochMs, layout);
};

// The tile's fortification overlay plus, when a Relay Beacon shares the tile
// with a Palisade/Fort, the beacon drawn on top so the fort doesn't hide it.
// 2D counterpart to addFortificationInstancesForTile (client-map-3d-fortification-instances.ts).
export const drawTileFortificationOverlays2D = (
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  px: number,
  py: number,
  size: number,
  deps: FortificationOverlayDeps,
  overlayImageFor: (kind: FortificationOverlayKind, opening: FortificationOpening) => HTMLImageElement | undefined,
  epochMs: number = Date.now(),
  remembered = false
): void => {
  if (!remembered) drawPost(ctx, tile, px, py, size, deps.perimeterWallState ?? deps, deps.postAppearance, deps.effectiveOverlayColor);
  if (!remembered && deps.perimeterWallState) {
    drawFortPerimeterWall2D(ctx, tile, fortPerimeterCoverage(deps.perimeterWallState), px, py, size);
    // A wall whose fort was purged, captured or lost falls instead of blinking out.
    const falling = fortPerimeterCollapses.active(epochMs);
    if (falling.size > 0) drawFortPerimeterCollapse2D(ctx, falling.get(`${tile.x},${tile.y}`), epochMs, px, py, size);
  }
  const kind = fortificationOverlayKindForTile(tile);
  if (!kind) return;
  drawFortificationOverlay2D(ctx, tile, kind, overlayImageFor(kind, fortificationOpeningForTile(tile, deps)), px, py, size, deps, epochMs, remembered);
  // A fort captured with its tile stands breached while the capturing troops hold it.
  if (!remembered && isFortWreckedByCapture(tile, epochMs)) drawFortBreach2D(ctx, tile, px, py, size, epochMs);
  if (stackedRelayBeaconForTile(tile)) {
    drawFortificationOverlay2D(ctx, tile, "RELAY_BEACON", overlayImageFor("RELAY_BEACON", "CLOSED"), px, py, size, deps, epochMs, remembered);
  }
};
