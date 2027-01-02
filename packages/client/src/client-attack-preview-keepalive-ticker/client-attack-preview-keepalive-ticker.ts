import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { attackEffortSheetTargetKey } from "../client-launch-attack-effort/client-launch-attack-effort.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { ODDS_WATCH_CAP, attackOddsWatchKeys } from "../client-attack-odds/client-attack-odds.js";

/**
 * The Launch Attack panel's win-chance line/breakdown reads from a preview
 * cached with a 5s TTL (ATTACK_PREVIEW_CACHE_TTL_MS, client-queue-logic.ts).
 * Nothing re-requested that preview once it aged out -- so a player who left
 * an enemy tile's menu open past 5s would watch the win chance and "how this
 * is calculated" breakdown vanish on the next unrelated re-render (a routine
 * TILE_DELTA_BATCH tick, for example), even though nothing about the combat
 * math had actually changed.
 *
 * Re-request once a second, but only while a single-tile menu is open on an
 * attackable enemy tile and the current preview has actually gone stale, so
 * this stays as cheap as the other per-second HUD tickers (renderVictoryHoldAlert,
 * startTileMenuDecayTicker) it sits alongside. The response handler in
 * client-network.ts (ATTACK_PREVIEW_RESULT) already re-renders the open menu
 * once the fresh preview lands, so this ticker only needs to fire the
 * request -- not repaint anything itself.
 *
 * The Launch Attack effort sheet closes the tile menu while it is open, so
 * its target (effortSheetTargetKey) is kept fresh the same way; otherwise its
 * Normal / Extra / Double odds read a preview that had already aged out.
 */
export const startAttackPreviewKeepaliveTicker = (
  state: ClientState,
  deps: {
    isTileOwnedByAlly: (tile: Tile) => boolean;
    attackPreviewIsStaleForTarget: (tile: Tile) => boolean;
    requestAttackPreviewForTarget: (tile: Tile) => void;
    /** Test seam; defaults to the open Launch Attack effort sheet's target. */
    effortSheetTargetKey?: () => string | undefined;
  }
): void => {
  setInterval(() => keepAttackPreviewAlive(state, deps), 1_000);
};

/**
 * Only one preview is tracked as pending, so the other targets of a region would read "stale" again while their
 * reply is in flight; each is re-asked at most this often. Bounded: spent entries are swept every pass.
 */
const EXTRA_TARGET_RETRY_MS = 2_500;
const lastExtraRequestAt = new Map<string, number>();

/**
 * One keepalive pass: the open single-tile menu's target, else the open effort sheet's, then the other targets
 * of that attack whose odds are on screen (a connected region's tiles, client-attack-odds.ts). With regiments on, also
 * the targets of attacks waiting on a flag: their previews say how many regiments they take and whether the odds fell.
 */
export const keepAttackPreviewAlive = (
  state: ClientState,
  deps: Parameters<typeof startAttackPreviewKeepaliveTicker>[1],
  nowMs = Date.now()
): void => {
  const menuKey = state.tileActionMenu.visible && state.tileActionMenu.mode === "single" ? state.tileActionMenu.currentTileKey : "";
  const targetKey = menuKey || (deps.effortSheetTargetKey ?? attackEffortSheetTargetKey)();
  // Spent entries go, so this holds at most the watched targets (ODDS_WATCH_CAP).
  for (const [key, at] of lastExtraRequestAt) if (nowMs - at >= EXTRA_TARGET_RETRY_MS) lastExtraRequestAt.delete(key);
  const refresh = (key: string, extra: boolean): void => {
    const target = state.tiles.get(key);
    if (!target || !target.ownerId || target.ownerId === state.me || deps.isTileOwnedByAlly(target)) return;
    if (!deps.attackPreviewIsStaleForTarget(target)) return;
    if (extra && nowMs - (lastExtraRequestAt.get(key) ?? 0) < EXTRA_TARGET_RETRY_MS) return;
    if (extra) lastExtraRequestAt.set(key, nowMs);
    deps.requestAttackPreviewForTarget(target);
  };
  if (flagsFillFromRegimentsOnly()) for (const entry of state.pendingMusterAttacks.slice(0, ODDS_WATCH_CAP)) {
    const key = `${entry.targetX},${entry.targetY}`;
    if (key !== targetKey) refresh(key, true);
  }
  if (!targetKey) return;
  for (const key of attackOddsWatchKeys(targetKey)) if (key !== targetKey) refresh(key, true);
  // The tapped tile last, so it holds the one pending slot its menu's "Calculating..." reads.
  refresh(targetKey, false);
};
