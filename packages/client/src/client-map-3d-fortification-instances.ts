import type { PostNeighborhood } from "./client-garrison-post/post-neighborhood.js";
import { postFlag, type PostAppearance } from "./client-garrison-post/post-flag.js";
import { postAboveGround, postFor, type SummitAt } from "./client-garrison-post/post.js";
// Per-tile fortification-layer meshes for the true-3D renderer (siege tower,
// fort/Palisade/siege battery, Relay Beacon), extracted from client-map-3d.ts's
// terrain rebuild loop. The 2D counterpart is drawTileFortificationOverlays2D.
import type { PlayerCosmeticSelection } from "@border-empires/shared";
import type { Tile } from "./client-types.js";
import { buildingSkinFor } from "./client-building-skin/building-skin.js";
import { constructionSiteForRebuild } from "./client-construction-afc-offset/client-construction-afc-offset.js";
import { isFortWreckedByCapture } from "./client-capture-aftermath/client-capture-aftermath.js";
import type { CaptureAftermathFx3D } from "./client-capture-aftermath/client-map-3d-capture-aftermath-fx.js";
import type { FortOverlay } from "./client-map-3d-fort-overlay.js";
import type { RelayBeaconOverlay } from "./client-map-3d-relay-beacon-overlay.js";
import type { SiegeTowerOverlay } from "./client-map-3d-siege-tower-overlay.js";
import {
  DEFAULT_CONTACT_SHADOW_RADIUS_TILES,
  LARGE_CONTACT_SHADOW_RADIUS_TILES,
  type ContactShadowOverlay
} from "./client-map-3d-contact-shadow/client-map-3d-contact-shadow.js";
import {
  fortificationOpeningForTile,
  fortificationOverlayKindForTile,
  siegeAimAwareFacingRadiansForTile,
  stackedRelayBeaconForTile
} from "./client-fortification-overlays/client-fortification-overlays.js";

export type FortificationInstanceOverlays = {
  fortOverlay: Pick<FortOverlay, "addInstance"> & Partial<Pick<FortOverlay, "posts">>;
  relayBeaconOverlay: Pick<RelayBeaconOverlay, "addInstance">;
  siegeTowerOverlay: Pick<SiegeTowerOverlay, "addInstance">;
  contactShadowOverlay: Pick<ContactShadowOverlay, "addShadow">;
  /** Scorched ground under a fort breached in a capture. */
  captureAftermathFx?: Pick<CaptureAftermathFx3D, "addFortBreachGround">;
};

export type FortificationInstanceDeps = {
  effectiveOverlayColor?: (id: string) => string;
  state: PostAppearance & PostNeighborhood & {
    tiles: Map<string, Tile>;
    tilesRevision: number;
    siegeAimOverrides: Map<string, { targetX: number; targetY: number; expiresAt: number }>;
    /** Every House's shown cosmetics: a fort is drawn in its owner's building skin. */
    playerCosmetics?: ReadonlyMap<string, PlayerCosmeticSelection>;
  };
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
};

export type FortificationInstanceSite = { summitAt?: SummitAt; farmLift?: number; x: number; z: number; surfaceY: number; wx: number; wy: number };

export const addFortificationInstancesForTile = (
  tile: Tile,
  site: FortificationInstanceSite,
  overlays: FortificationInstanceOverlays,
  deps: FortificationInstanceDeps,
  nowMs: number,
  // A tile remembered under fog: drawn as last seen, with nothing moving and
  // no build in progress (we no longer know how far it got).
  remembered = false
): void => {
  const { x, z, surfaceY, wx, wy } = site;
  const post = remembered ? undefined : postFor(tile, deps.state, site.summitAt);
  if (post && overlays.fortOverlay.posts) {
    const flag = postFlag(deps.state, tile.ownerId, deps.effectiveOverlayColor);
    overlays.fortOverlay.posts.add(x, z, surfaceY, postAboveGround(post, surfaceY, site.farmLift ?? 0), flag);
  }
  const siegeTowerVariant = tile.siegeBattery?.variant === "SIEGE_TOWER" || tile.siegeBattery?.variant === "DREAD_TOWER" ? tile.siegeBattery.variant : undefined;
  const beaconStill = remembered || tile.economicStructure?.status === "inactive";
  // A beacon being built or removed is laid out in phases. `nowMs` is the rebuild's
  // performance.now(), used only to pace the owner's AFC index rescans (the construction
  // window itself is in epoch ms, which the site lookup reads from the wall clock).
  const beaconSite = !remembered && tile.economicStructure?.type === "RELAY_BEACON" ? constructionSiteForRebuild(deps.state, tile, "economicStructure", nowMs) : undefined;
  if (siegeTowerVariant) {
    overlays.siegeTowerOverlay.addInstance(x, z, surfaceY, wx, wy, siegeTowerVariant, remembered || tile.siegeBattery?.status === "under_construction" || tile.siegeBattery?.status === "removing");
    overlays.contactShadowOverlay.addShadow(x, z, surfaceY, LARGE_CONTACT_SHADOW_RADIUS_TILES);
    return;
  }
  const fortKind = fortificationOverlayKindForTile(tile);
  if (fortKind === "RELAY_BEACON") {
    overlays.relayBeaconOverlay.addInstance(x, z, surfaceY, wx, wy, beaconStill, beaconSite);
    overlays.contactShadowOverlay.addShadow(x, z, surfaceY, DEFAULT_CONTACT_SHADOW_RADIUS_TILES);
    return;
  }
  if (!fortKind) return;
  const fortDeps = { tiles: deps.state.tiles, keyFor: deps.keyFor, wrapX: deps.wrapX, wrapY: deps.wrapY };
  const opening = fortificationOpeningForTile(tile, fortDeps);
  const facingRad = fortKind === "SIEGE_BATTERY" ? siegeAimAwareFacingRadiansForTile(tile, fortDeps, deps.state.siegeAimOverrides, nowMs) : undefined;
  // A fort being built or removed rises in phases. A fort *upgrade* keeps the standing tier at full
  // height (it is still defending), so it only gets the ambient work around it.
  const fortSite = tile.fort && !remembered ? constructionSiteForRebuild(deps.state, tile, "fort", nowMs) : undefined;
  const fortConstruction = fortSite ? { site: fortSite, keepStanding: Boolean(tile.fort?.upgradingFrom) } : undefined;
  // A fort just captured with its tile stands breached while the capturing troops hold it.
  const breachSeed = !remembered && isFortWreckedByCapture(tile) ? wx * 73 + wy * 151 + ((tile.captureHoldUntil ?? 0) % 997) : undefined;
  const siegeFrozen = fortKind === "SIEGE_BATTERY" && (tile.siegeBattery?.status === "under_construction" || tile.siegeBattery?.status === "removing");
  const skin = buildingSkinFor(deps.state.playerCosmetics, tile.ownerId);
  const breach = overlays.fortOverlay.addInstance(x, z, surfaceY, fortKind, opening, wx, wy, facingRad, fortConstruction, remembered || siegeFrozen, breachSeed, skin);
  if (breach && breachSeed !== undefined) overlays.captureAftermathFx?.addFortBreachGround(x, z, surfaceY, breach.facing, breachSeed);
  // LARGE: fort walls run WALL_LENGTH = 0.86 tiles (client-map-3d-fort-overlay.ts) — same reasoning as towns.
  overlays.contactShadowOverlay.addShadow(x, z, surfaceY, LARGE_CONTACT_SHADOW_RADIUS_TILES);
  // A beacon stacked under the fort gets its own mesh: the walls ring the tile
  // edge and the beacon stands in the middle, so the fort no longer hides it.
  if (stackedRelayBeaconForTile(tile)) overlays.relayBeaconOverlay.addInstance(x, z, surfaceY, wx, wy, beaconStill, beaconSite);
};
