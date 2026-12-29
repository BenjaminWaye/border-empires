import type { ClientState } from "../client-state/client-state.js";

/**
 * An order going out selects its tile, unless the player is aiming an ability: a queued claim took the picked Aether
 * Wall origin away from under the player (fast playtest run 7, pt-techtree).
 */
export const selectUnlessAiming = (
  state: Pick<ClientState, "selected"> & Partial<Pick<ClientState, "aetherWallTargeting" | "crystalTargeting">>,
  tile: { x: number; y: number }
): void => {
  if (state.aetherWallTargeting?.active || state.crystalTargeting?.active) return;
  state.selected = { x: tile.x, y: tile.y };
};

/** A queued order just went out: its tile is selected (unless aiming) and the HUD redrawn. */
export const showSentOrder = (state: Parameters<typeof selectUnlessAiming>[0], tile: { x: number; y: number }, deps: { renderHud: () => void }): void => {
  selectUnlessAiming(state, tile);
  deps.renderHud();
};
