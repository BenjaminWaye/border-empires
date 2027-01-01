import { PHOTO_MODE_BODY_CLASS } from "../client-photo-mode/client-photo-mode.js";
import { showCaptureAlert } from "../client-alerts/client-alerts.js";
import { createHostileMusterAnnouncer, type HostileMusterNearBorder } from "../client-hostile-muster-alerts/client-hostile-muster-alerts.js";
import { createEmptyFlagAnnouncer } from "../client-regiments/client-regiments-empty-flag.js";
import { createWornArmyAnnouncer } from "../client-regiments/client-regiments-worn.js";
import { createPopupBlockedCheck } from "../client-map-unobstructed/client-popup-gate.js";
import { occupationSurveyController } from "../client-occupation-survey.js";
import type { ClientState } from "../client-state/client-state.js";
import { createBattleWarningsFrame } from "../client-battle-warnings/client-battle-warnings-frame.js";
import { drawRegimentMapMarkers } from "../client-regiments-map/client-regiments-map-canvas.js";
import { drawHeldGroundBadges, heldGroundBadges } from "../client-map-3d-capture-hold-badge.js";
import { fallbackOwnerColor, resolveOwnerColor } from "../client-owner-colors/client-owner-colors.js";
import { isTrue3DRendererActive } from "../client-renderer-mode.js";
import { drawPersistentAlertLocators, persistentAlertsForState, type PersistentAlert } from "./client-persistent-alerts.js";

// Persistent-alert tile scan is O(all tiles ever discovered this session,
// up to WORLD_WIDTH*WORLD_HEIGHT) and measured at ~5.78ms avg / 20.5ms p99
// on mobile when run every frame. Town-unfed / muster-active status only
// changes on human timescales, so recomputing on a ~220ms cadence is
// visually lossless while cutting scan frequency by ~80-90%.
export const PERSISTENT_ALERTS_RECOMPUTE_INTERVAL_MS = 220;

// After the map first has tiles, enemy flags already near the border are
// recorded without a toast for this long: tiles stream in over the first
// seconds, and a flag that has stood there for hours isn't news on login.
export const HOSTILE_MUSTER_ANNOUNCE_WARMUP_MS = 15_000;

export type PersistentAlertsFrameDrawDeps = Omit<Parameters<typeof drawPersistentAlertLocators>[1], "nowMs" | "precomputedAlerts">;

/**
 * Per-frame persistent alert step for the runtime loop, shared by the 2D and
 * true-3D renderers (the locators are a HUD overlay on the 2D canvas either
 * way): recompute the alert list on its cadence, toast when an enemy muster
 * flag newly appears near the border, and draw the off-screen locators.
 */
const isPhotoModeOn = (): boolean => typeof document !== "undefined" && document.body.classList.contains(PHOTO_MODE_BODY_CLASS);

export const createPersistentAlertsFrame = (
  state: ClientState
): ((nowMs: number, drawDeps: PersistentAlertsFrameDrawDeps) => void) => {
  let cache: PersistentAlert[] = [];
  let computedAt = 0;
  const hostileMusterAnnouncer = createHostileMusterAnnouncer();
  const emptyFlagAnnouncer = createEmptyFlagAnnouncer();
  const wornArmyAnnouncer = createWornArmyAnnouncer();
  let warmUpUntil: number | undefined;
  // The town-survey popup is held (not dropped) while What's New, the
  // Activity dashboard or the lobby is open or about to open.
  const surveyPopupGate = createPopupBlockedCheck();
  // "Under attack" banner + lost-tile flash (client-battle-warnings/).
  const battleWarningsFrame = createBattleWarningsFrame(state);
  return (nowMs, drawDeps) => {
    occupationSurveyController.installViewHandler((report) => { state.camX = report.x; state.camY = report.y; });
    occupationSurveyController.sync({ camX: state.camX, camY: state.camY, camSubX: 0, camSubY: 0, selected: undefined, techIds: state.techIds ?? [], presentationReady: !surveyPopupGate.isBlocked(state, Date.now()) }, drawDeps.worldToScreen, drawDeps.size, drawDeps.halfW, drawDeps.halfH);
    if (computedAt === 0 || nowMs - computedAt >= PERSISTENT_ALERTS_RECOMPUTE_INTERVAL_MS) {
      cache = persistentAlertsForState(state);
      computedAt = nowMs;
      if (warmUpUntil === undefined && state.me && state.tiles.size > 0) warmUpUntil = nowMs + HOSTILE_MUSTER_ANNOUNCE_WARMUP_MS;
      const hostileMusters = cache.flatMap((alert): HostileMusterNearBorder[] => (alert.hostileMuster ? [alert.hostileMuster] : []));
      const announcement = hostileMusterAnnouncer.announce(hostileMusters, nowMs, {
        // Never stomp a toast that is still showing (a combat result, say);
        // pending flags wait until the toast slot frees up.
        canShow: !state.captureAlert || state.captureAlert.until <= Date.now(),
        silent: warmUpUntil === undefined || nowMs < warmUpUntil
      });
      if (announcement) showCaptureAlert(state, announcement.title, announcement.detail, announcement.tone, undefined, announcement.focus);
      // One toast as each of your flags runs out of regiments (owner 2026-12-23); the hostile-flag toast goes first.
      const ownFlags = [...state.tiles.values()].flatMap((tile) => (tile.muster && tile.muster.ownerId === state.me ? [{ x: tile.x, y: tile.y, amount: tile.muster.amount, regiments: tile.muster.regiments }] : []));
      const empty = emptyFlagAnnouncer(ownFlags, !announcement && (!state.captureAlert || state.captureAlert.until <= Date.now()), nowMs);
      const notice = empty ?? wornArmyAnnouncer(state, ownFlags, !announcement && (!state.captureAlert || state.captureAlert.until <= Date.now()));
      if (notice) showCaptureAlert(state, notice.title, notice.detail, "warn", undefined, notice.focus);
    }
    // Photo mode captures the bare map: no "!" pins over it (both renderers draw them here). The pins'
    // tap areas go too, or a tap meant for the map hits an invisible pin and jumps the camera.
    const photoMode = isPhotoModeOn();
    battleWarningsFrame({ ctx: drawDeps.ctx, canvas: drawDeps.canvas, worldToScreen: drawDeps.worldToScreen, size: drawDeps.size, halfW: drawDeps.halfW, halfH: drawDeps.halfH, photoMode });
    // True-3D only: the regiments' ETA labels and battle markers over the 3D map (the 3D scene walks the
    // columns itself; the 2D map draws all of it in drawMusterOverlays2D).
    if (!photoMode && isTrue3DRendererActive()) {
      const { ctx, worldToScreen, size, halfW, halfH } = drawDeps;
      drawHeldGroundBadges(ctx, heldGroundBadges(state, Date.now()), worldToScreen, size, halfW, halfH, (ownerId) => resolveOwnerColor(ownerId, state.playerColors, fallbackOwnerColor));
      drawRegimentMapMarkers(ctx, worldToScreen, size, halfW, halfH, { drawColumns: false });
    }
    if (!photoMode) drawPersistentAlertLocators(state, { ...drawDeps, nowMs, precomputedAlerts: cache });
    else state.persistentAlertLocators = [];
  };
};
