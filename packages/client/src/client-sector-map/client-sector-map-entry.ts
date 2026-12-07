// The one way into the Sector Map during a game (owner, 2026-12-07): Space View
// zoomed out past its strategic map, so only Dukes (accounts holding a Planet)
// reach it in game. Players without a Planet see other sectors only on the join
// card, where funding is offered once the public sector is full, or through an
// invite link. client-sector-map-overlay.ts registers the opener on web builds
// with hosted sectors on; elsewhere opening does nothing.
let opener: (() => void) | undefined;

export const registerSectorMapOpener = (open: (() => void) | undefined): void => {
  opener = open;
};

/** Opens the Sector Map if this build has one; false when it does not. */
export const openSectorMap = (): boolean => {
  if (!opener) return false;
  opener();
  return true;
};
