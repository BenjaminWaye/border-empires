import {
  EXPAND_MANPOWER_COST,
  FRONTIER_CLAIM_COST,
  MUSTER_TRANSIT_MS_PER_TILE,
  OBSERVATORY_CAST_RADIUS as SHARED_OBSERVATORY_CAST_RADIUS,
  OBSERVATORY_PROTECTION_RADIUS as SHARED_OBSERVATORY_PROTECTION_RADIUS,
  OBSERVATORY_VISION_BONUS as SHARED_OBSERVATORY_VISION_BONUS,
  frontierClaimDurationMsAt,
  garrisonBaseDurationMsAt,
  isForestTileAt,
  isHillsTileAt,
  isTropicalForestLatitudeAt
} from "@border-empires/shared";


export const OBSERVATORY_VISION_BONUS = SHARED_OBSERVATORY_VISION_BONUS;
export const OBSERVATORY_PROTECTION_RADIUS = SHARED_OBSERVATORY_PROTECTION_RADIUS;
export const OBSERVATORY_CAST_RADIUS = SHARED_OBSERVATORY_CAST_RADIUS;
export const SKY_DOCK_BOMBARD_RADIUS = 30;
export const MIN_ZOOM = 10;
export const MAX_ZOOM = 192;
export const DEFAULT_ZOOM = 22;
// Both tuned empirically on-device via the Settings zoom debug readout,
// not derived from DEFAULT_ZOOM — mobile screens want a level closer to
// MAX_ZOOM than the desktop default.
export const MOBILE_LOGIN_ZOOM = 58;
export const DOUBLE_TAP_ZOOM_STEP = 32;
export const GOLD_COST_EPSILON = 1e-6;
export const RENDERER_PROMPT_STORAGE_KEY = "border-empires-renderer-prompt-v1";
export const CAMERA_LOCATION_STORAGE_KEY = "border-empires-camera-location-v1";
// Per-account last-viewed camera, keyed by player id. CAMERA_LOCATION_STORAGE_KEY
// above only holds the most recent account's position (read at boot, before
// the server says who is logged in); this one lets a second account on the
// same browser get its own position back -- see reconcileStoredCameraForPlayer().
export const CAMERA_LOCATION_BY_PLAYER_STORAGE_KEY = "border-empires-camera-location-by-player-v1";
export const DISCOVERED_TILES_STORAGE_KEY = "border-empires-discovered-tiles-v1";
// Shared across every "still waiting on auth/session" overlay (the initial
// Firebase auth busy modal in client-auth-ui.ts, and the post-connect
// map-loading overlay in client-map-loading-view.ts). A warm login on
// staging/prod completes in well under 5s, so anything past 8s is already
// abnormal enough to justify a low-risk "grab diagnostics" affordance, even
// though it isn't yet long enough to offer more drastic actions like retry
// or reload (see ACTION_AFFORDANCE_THRESHOLD_MS in client-map-loading-view.ts).
export const AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS = 8_000;

// A backgrounded tab's socket getting dropped and reconnected (Chrome
// suspends/throttles hidden tabs) is the single most common reason
// state.connection briefly leaves "initialized". Reconnecting in place
// usually finishes well under a second, so blocking the whole game with the
// full map-loading overlay for every one of those blips is worse than the
// disconnect itself. This grace window lets client-hud.ts hold off showing
// that overlay until a disconnect has actually outlasted a normal in-place
// reconnect — see state.disconnectedSince in client-state.ts.
export const RECONNECT_OVERLAY_GRACE_MS = 1_200;

export { MUSTER_TRANSIT_MS_PER_TILE };
export const MUSTER_AUTO_FLAG_THRESHOLD_TILES = 20;
// A parked attack's auto-created flag (SET_MUSTER) is fire-and-forget — no
// optimistic local state, no ack tracking. If the server rejects it (e.g.
// MUSTER_LIMIT: "max 3 muster tiles per player") the pending attack would
// otherwise wait forever on a flag that will never exist. Past any slow
// answer: at 5s a busy server's flag went up just after its attack had been
// cancelled (fast playtest run 10, pt-predator, on both days). MUSTER_LIMIT itself
// ends the wait at once (expireRefusedMusterFlags).
export const MUSTER_FLAG_REQUEST_TIMEOUT_MS = 30_000;

export const canAffordCost = (gold: number, cost: number): boolean => gold + GOLD_COST_EPSILON >= cost;

export const formatGoldAmount = (gold: number): string => gold.toFixed(2);

export const isForestTile = isForestTileAt;
export const isHillsTile = isHillsTileAt;
// Call only for a tile already known to draw as forest (see isTropicalForestLatitudeAt).
export const isTropicalForestLatitude = isTropicalForestLatitudeAt;

// Was previously reimplemented locally -- now delegates to the shared
// formula so it can't drift out of sync with the sim's authoritative one.
export const frontierClaimDurationMsForTile = frontierClaimDurationMsAt;
// Garrison time is the frontier claim time on the same tile (shared garrison-duration.ts).
export const settleDurationMsForTile = garrisonBaseDurationMsAt;

export const frontierClaimCostLabelForTile = (x: number, y: number, expandManpowerCost = EXPAND_MANPOWER_COST): string => {
  const seconds = Math.round(frontierClaimDurationMsForTile(x, y) / 1000);
  const costLabel = `${expandManpowerCost} manpower + ${FRONTIER_CLAIM_COST} coin`;
  if (isForestTile(x, y)) return `${costLabel} • ${seconds}s (Forest)`;
  if (isHillsTile(x, y)) return `${costLabel} • ${seconds}s (Hills)`;
  return `${costLabel} • ${seconds}s`;
};
