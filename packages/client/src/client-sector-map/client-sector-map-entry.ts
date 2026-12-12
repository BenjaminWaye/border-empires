// The one way into the Sector Map during a game (owner, 2026-12-07): Space View
// zoomed out, so only Dukes (accounts holding a Planet) reach it that way. The
// Court map and the Sector Map are one map (owner, 2026-12-11): Space View
// opens this one with its Court and Planets (client-sector-map-court.ts). A
// player without a Planet who is in a hosted sector as well as the public one
// gets the galaxy button instead (client-sector-map-launcher.ts, owner
// 2026-12-08). Others see other sectors only on the join card, where funding is
// offered once the public sector is full, or through an invite link.
// client-sector-map-overlay.ts registers the opener on web builds with hosted
// sectors on; elsewhere opening does nothing.
import type { SectorMapCourt } from "./client-sector-map-court.js";

/** False when the map cannot open over what is on screen now. */
type SectorMapOpener = (onClose?: () => void, court?: SectorMapCourt, onUnavailable?: () => void) => boolean | void;
let opener: SectorMapOpener | undefined;
let closer: (() => void) | undefined;
let refresher: (() => void) | undefined;

export const registerSectorMapOpener = (open: SectorMapOpener | undefined, close?: () => void, refresh?: () => void): void => {
  opener = open;
  closer = open ? close : undefined;
  refresher = open ? refresh : undefined;
};

/** Redraws an open galaxy map from Space View's latest status: raids, Probes, smoke and builds stay live. */
export const refreshSectorMap = (): void => {
  refresher?.();
};

/** Closes the Sector Map if it is open: "My sectors" needs the screen to explain a refused entry. */
export const closeSectorMap = (): void => {
  closer?.();
};

/**
 * Opens the Sector Map if this build has one (false when it does not, or it cannot open now); `onClose` runs when it closes. `court`
 * (Space View) draws the Court and the Planets on it. `onUnavailable` runs instead of opening "My sectors" when
 * the map cannot show (this page's sector did not load).
 */
export const openSectorMap = (onClose?: () => void, court?: SectorMapCourt, onUnavailable?: () => void): boolean => {
  if (!opener) return false;
  return opener(onClose, court, onUnavailable) !== false;
};
