// Extracted from client-network.ts's JOIN_SEASON_ACK handler to keep that
// (already oversized) file from growing -- see AGENTS.md's 500-line cap.
//
// A live (mid-session) JOIN_SEASON spawn is the one case where the camera
// legitimately overrides a restored/persisted position: the player had no
// territory when that camera position was saved, so it's meaningless now.
// No second INIT is sent after JOIN_SEASON_ACK (see
// handle-join-season-message.ts on the gateway), so state.homeTile would
// otherwise never get set for a spawn that happens after the initial
// connect -- see centerOnOwnedTile() in client-view-refresh.ts, which falls
// back to homeTile precisely because the chunk containing the new tiles
// hasn't loaded yet (the camera was elsewhere when chunks were last
// subscribed).
import { clearCameraLocation } from "./client-view-refresh.js";
import type { ClientState } from "./client-state/client-state.js";
import type { PlayerRespawnNotice } from "./client-types.js";

// msg.spawnTile arrives off the wire as unknown -- validate it here rather
// than trusting a bare cast, since a malformed/tampered payload would
// otherwise write NaN/undefined straight into camX/camY.
export const parseJoinSeasonAckSpawnTile = (value: unknown): { x: number; y: number } | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const { x, y } = value as { x?: unknown; y?: unknown };
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x: Number(x), y: Number(y) };
};

export const applyJoinSeasonSpawnRecenter = (
  state: Pick<ClientState, "homeTile" | "camX" | "camY" | "camSubX" | "camSubY" | "me">,
  spawnTile: { x: number; y: number } | undefined,
  requestViewRefreshSafely: (radius?: number, force?: boolean) => void
): void => {
  if (!spawnTile) return;
  state.homeTile = spawnTile;
  state.camX = spawnTile.x;
  state.camY = spawnTile.y;
  state.camSubX = 0;
  state.camSubY = 0;
  // Deliberately no `state.selected = spawnTile`: the player didn't pick the
  // landing tile, so it shouldn't wear the selection marker (playtest: "the
  // tile the AFC landed on was selected, maybe I accidentally clicked it?").

  // The stale pre-spawn camera in localStorage is worse than useless here --
  // reload it and the player lands back on the meaningless position this
  // just overrode. Clear it so a reload instead falls through to the normal
  // homeTile-driven INIT recenter.
  clearCameraLocation(state.me || undefined);
  requestViewRefreshSafely(undefined, true);
};

/**
 * A redeploy's landing (Redeploy, or Withdraw and redeploy): the camera was left on the old, now unexplored,
 * spot. Only the PLAYER_UPDATE of the landing itself carries the notice (the simulation's landing-notice.ts), so
 * neither an ordinary update nor signing in moves the camera; INIT, which repeats the notice, must not call this.
 */
export const recenterOnRespawnLanding = (
  state: Parameters<typeof applyJoinSeasonSpawnRecenter>[0],
  notice: PlayerRespawnNotice | undefined,
  requestViewRefreshSafely: (radius?: number, force?: boolean) => void
): void => {
  const match = /^(\d+),(\d+)$/.exec(notice?.spawnTileKey ?? "");
  if (match) applyJoinSeasonSpawnRecenter(state, { x: Number(match[1]), y: Number(match[2]) }, requestViewRefreshSafely);
};
