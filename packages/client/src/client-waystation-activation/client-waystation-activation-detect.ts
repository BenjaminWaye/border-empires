import { structureArtIconHtml } from "../client-build-menu-icons/client-build-menu-icons.js";
import { relatedStructureTypesForTech } from "../client-tech-detail-ui/client-tech-structure-unlocks.js";
import type { TechInfo } from "../client-types.js";
import { parseGatewayStructureJson } from "../client-gateway-sync/client-gateway-sync-town-summary.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { showWaystationActivationOverlay, type WaystationActivationInfo } from "./client-waystation-activation.js";

/**
 * How old (server clock) an activation record may be and still pop the live
 * card. The collect's own TILE_DELTA_BATCH arrives within moments; anything
 * older is the tile re-sending its permanent consumed record.
 */
export const WAYSTATION_LIVE_POPUP_MAX_AGE_MS = 5 * 60_000;

/**
 * A consumed waystation keeps its activation record forever, so any later
 * delta of that tile carries it again -- e.g. withdrawing releases every old
 * territory tile, and a new empire's landing then popped a reward from the
 * previous empire. Only a freshly stamped record is a live activation;
 * unstamped (legacy) records never are.
 */
export const isFreshWaystationActivation = (activatedAt: number | undefined, serverNow: number): boolean =>
  typeof activatedAt === "number" && serverNow - activatedAt <= WAYSTATION_LIVE_POPUP_MAX_AGE_MS;

export type WaystationTech = { id: string; name: string } & Partial<Pick<TechInfo, "effects">>;

/** The art of the first building a tech unlocks. */
const techArt = (tech: WaystationTech | undefined): string | undefined => {
  if (!tech?.effects) return undefined;
  for (const type of relatedStructureTypesForTech({ effects: tech.effects })) {
    const art = structureArtIconHtml(type, "wsr-art");
    if (art) return art;
  }
  return undefined;
};

export type WaystationActivationUpdate = { x: number; y: number; waystationJson?: string };

/** The subset of a waystation's granted-effect detail this popup needs -- shaped to match both `Tile["waystation"]` (the live path) and a WAYSTATION_ACTIVATED event-log entry (the reconnect catch-up path), so buildWaystationActivationInfo below can serve both without either caller reshaping its data first. */
export type WaystationActivationDetail = {
  activated?: boolean;
  activatedByPlayerId?: string;
  activatedAt?: number;
  grantedEffect?: WaystationActivationInfo["grantedEffect"];
  revealedAtX?: number;
  revealedAtY?: number;
  grantedTechId?: string;
  grantedResource?: WaystationActivationInfo["grantedResource"];
  grantedTownName?: string;
  grantedTownX?: number;
  grantedTownY?: number;
  grantedGold?: number;
  grantedGoldTier?: WaystationActivationInfo["grantedGoldTier"];
  grantedManpower?: number;
};

/**
 * Builds the popup payload for an activated-and-owned-by-me waystation, or
 * undefined if it isn't a qualifying activation (dormant, not mine, or
 * missing its granted effect). Shared by the live TILE_DELTA_BATCH path
 * below and the reconnect catch-up path (client-waystation-activation-catchup.ts)
 * so both popups render identically.
 */
export const buildWaystationActivationInfo = (
  waystation: WaystationActivationDetail | undefined,
  x: number,
  y: number,
  me: string,
  techCatalog: ReadonlyArray<WaystationTech>,
  onJumpToLocation: () => void,
  onViewTech?: (techId: string) => void
): WaystationActivationInfo | undefined => {
  if (!waystation?.activated || waystation.activatedByPlayerId !== me || !waystation.grantedEffect) return undefined;
  const revealedTown =
    waystation.grantedEffect === "VISION" &&
    typeof waystation.revealedAtX === "number" &&
    typeof waystation.revealedAtY === "number" &&
    (waystation.revealedAtX !== x || waystation.revealedAtY !== y);
  const grantedTech = waystation.grantedTechId ? techCatalog.find((t) => t.id === waystation.grantedTechId) : undefined;
  const grantedTechName = grantedTech?.name;
  const grantedTechArt = techArt(grantedTech);
  return {
    x,
    y,
    grantedEffect: waystation.grantedEffect,
    revealedTown,
    ...(typeof waystation.revealedAtX === "number" ? { revealedAtX: waystation.revealedAtX } : {}),
    ...(typeof waystation.revealedAtY === "number" ? { revealedAtY: waystation.revealedAtY } : {}),
    ...(grantedTechName ? { grantedTechName, grantedTechId: waystation.grantedTechId } : {}),
    ...(grantedTechArt ? { grantedTechArt } : {}),
    ...(waystation.grantedResource ? { grantedResource: waystation.grantedResource } : {}),
    ...(waystation.grantedTownName ? { grantedTownName: waystation.grantedTownName } : {}),
    ...(typeof waystation.grantedTownX === "number" ? { grantedTownX: waystation.grantedTownX } : {}),
    ...(typeof waystation.grantedTownY === "number" ? { grantedTownY: waystation.grantedTownY } : {}),
    ...(typeof waystation.grantedGold === "number" ? { grantedGold: waystation.grantedGold } : {}),
    ...(waystation.grantedGoldTier ? { grantedGoldTier: waystation.grantedGoldTier } : {}),
    ...(typeof waystation.grantedManpower === "number" ? { grantedManpower: waystation.grantedManpower } : {}),
    onJumpToLocation,
    ...(onViewTech ? { onViewTech } : {})
  };
};

/**
 * Reads reward records from a TILE_DELTA_BATCH before they are discarded
 * from the map state. Shows the activation-result popup for at most one
 * tile per batch (mirroring emitTownCaptureIfCaptured's "one popup per
 * batch" choice -- multi-activation batches are rare and stacking several
 * popups instantly would be worse than showing one).
 *
 * Looks up the granted tech's display name from `techCatalog` (the same
 * catalog the Tech Tree UI already renders from) rather than duplicating a
 * tech-name lookup -- see client-tech-html.ts's `tech?.name` usage.
 */
export const emitWaystationActivationIfActivated = (
  input: {
    tileUpdates: WaystationActivationUpdate[];
    me: string;
    techCatalog: ReadonlyArray<WaystationTech>;
    onJumpToLocation: (x: number, y: number) => void;
    /** Opens the tech detail panel for a tech id, wiring the TECH reward's Open button. Omit to leave it out. */
    onViewTech?: (techId: string) => void;
  },
  deps: {
    showOverlay: (info: WaystationActivationInfo) => void;
    markSeen?: (x: number, y: number) => void;
    /** Checks the same persisted "already shown" set the reconnect catch-up path uses (client-waystation-activation-catchup.ts), so an eventLog sync that raced ahead of this TILE_DELTA_BATCH and already popped the popup doesn't cause a second one here. */
    isSeen?: (x: number, y: number) => boolean;
    /** Current server time (ms); defaults to the local clock corrected by the server clock offset. */
    serverNow?: () => number;
  } = {
    showOverlay: showWaystationActivationOverlay
  }
): void => {
  for (const update of input.tileUpdates) {
    const waystation = parseGatewayStructureJson<WaystationActivationDetail>(update.waystationJson);
    if (!waystation?.activated) continue;
    const serverNow = deps.serverNow?.() ?? Date.now() + serverClock.offsetMs();
    if (!isFreshWaystationActivation(waystation.activatedAt, serverNow)) continue;
    // Jump target depends on the effect: VISION jumps to the revealed town,
    // POPULATION jumps to the town that got the burst, and a resource
    // site is at the former waystation.
    const jumpX = waystation.grantedEffect === "POPULATION" ? waystation.grantedTownX ?? update.x : waystation.revealedAtX ?? update.x;
    const jumpY = waystation.grantedEffect === "POPULATION" ? waystation.grantedTownY ?? update.y : waystation.revealedAtY ?? update.y;
    const info = buildWaystationActivationInfo(
      waystation,
      update.x,
      update.y,
      input.me,
      input.techCatalog,
      () => input.onJumpToLocation(jumpX, jumpY),
      input.onViewTech
    );
    if (!info) continue;
    if (deps.isSeen?.(update.x, update.y)) continue;
    deps.markSeen?.(update.x, update.y);
    deps.showOverlay(info);
    return;
  }
};
