// The one way into the Sector Map during a game (owner, 2026-12-07): Space View
// zoomed out past its strategic map, so only Dukes (accounts holding a Planet)
// reach it in game. Players without a Planet see other sectors only on the join
// card, where funding is offered once the public sector is full, or through an
// invite link. client-sector-map-overlay.ts registers the opener on web builds
// with hosted sectors on; elsewhere opening does nothing.
type SectorMapOpener = (onClose?: () => void) => void;
let opener: SectorMapOpener | undefined;
let closer: (() => void) | undefined;

export const registerSectorMapOpener = (open: SectorMapOpener | undefined, close?: () => void): void => {
  opener = open;
  closer = open ? close : undefined;
};

/** Closes the Sector Map if it is open: "My sectors" needs the screen to explain a refused entry. */
export const closeSectorMap = (): void => {
  closer?.();
};

/** Opens the Sector Map if this build has one (false when it does not); `onClose` runs when it closes. */
export const openSectorMap = (onClose?: () => void): boolean => {
  if (!opener) return false;
  opener(onClose);
  return true;
};
