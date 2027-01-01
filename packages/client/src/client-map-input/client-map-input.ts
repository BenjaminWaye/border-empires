import { armyAtBadge } from "../client-muster-flag-badge/client-army-badge-tap.js";
import { townAtPlate } from "../client-town-nameplates/client-town-nameplate-tap.js";
import { noteMapPress } from "../client-scout-drone/client-scout-drone-closing-press.js";
import { noteGuideMapPanned, noteGuideMapZoomed } from "../client-tutorial-guide/tutorial-guide-input-signals.js";
import { DOUBLE_TAP_ZOOM_STEP, MAX_ZOOM, MIN_ZOOM } from "../client-constants.js";
import { noteZoomOutAttempt } from "../client-world-map/client-world-map-hint.js";
import { deltaYInPixels, zoomStepFor } from "../client-map-zoom-step/client-map-zoom-step.js";
import type { initClientDom } from "../client-dom.js";
import { bindMinimapDrag } from "../client-minimap/client-minimap-drag.js";
import { openWorldMap } from "../client-world-map/client-world-map.js";
import { mapOverview } from "../client-hud-v2/client-hud-v2-overlays.js";
import { persistentAlertLocatorAt } from "../client-persistent-alerts/client-persistent-alerts.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { TileTapInput } from "../client-tile-interaction/client-tile-interaction.js";
import { marchTargetDrag } from "../client-march-interaction/client-march-interaction.js";
import { cancelArmedModesOnEscape } from "./client-map-input-escape.js";
import { handleTownPlotPlacementTap, townPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";

type ClientDom = ReturnType<typeof initClientDom>;

type BindClientMapInputDeps = {
  canvas: ClientDom["canvas"];
  miniMapEl: ClientDom["miniMapEl"];
  tileActionMenuEl: ClientDom["tileActionMenuEl"];
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  keyFor: (x: number, y: number) => string;
  worldTileRawFromPointer: (offsetX: number, offsetY: number) => { gx: number; gy: number };
  computeDragPreview: () => void;
  requestViewRefresh: (radius?: number, force?: boolean) => void;
  maybeRefreshForCamera: (force?: boolean) => void;
  /** `tapInput` "touch" only inspects a tile (opens its sheet); see TileTapInput. */
  handleTileSelection: (wx: number, wy: number, clientX: number, clientY: number, tapInput: TileTapInput) => void;
  cancelOngoingCapture: () => void;
  hideTileActionMenu: () => void;
  clearCrystalTargeting: () => void;
  cancelBuildingPlacement: () => void;
  renderSidePanel: () => void;
  openBulkTileActionMenu: (targetKeys: string[], clientX: number, clientY: number) => void;
  requestAttackPreviewForHover: () => void;
  requestAttackPreviewForTarget: (tile: Tile) => void;
  interactionFlags: { suppressNextClick: boolean };
};

export const shouldCommitMouseSelection = (args: {
  button: number;
  boxSelectionMode: boolean;
  boxSelectionEngaged: boolean;
  mousePanMoved: boolean;
}): boolean => {
  return args.button === 0 && !args.boxSelectionMode && !args.boxSelectionEngaged && !args.mousePanMoved;
};

export type BoxSelectionMouseUpAction =
  | { type: "none" }
  | { type: "open-bulk-menu"; targetKeys: string[] };

export const resolveBoxSelectionMouseUpAction = (dragKeys: string[]): BoxSelectionMouseUpAction => {
  if (dragKeys.length === 0) return { type: "none" };
  return { type: "open-bulk-menu", targetKeys: dragKeys };
};

// Splits a continuous drag position into the integer camX/camY every other
// consumer assumes, plus a [0, 1) sub-tile fraction the 3D camera folds into
// its pan offset (client-map-3d-perspective-camera.ts) so panning glides
// instead of snapping a full tile at a time. Shared by the mouse and touch
// pan handlers below, which differ only in what fires the drag.
export const splitContinuousPan = (
  panStartContinuous: number,
  screenDeltaPx: number,
  zoom: number,
  wrap: (x: number) => number
): { camInt: number; camSub: number } => {
  const continuous = wrap(panStartContinuous - screenDeltaPx / zoom);
  const camInt = Math.floor(continuous);
  return { camInt, camSub: continuous - camInt };
};

export const isDoubleTap = (args: {
  now: number;
  location: { x: number; y: number };
  lastTapTime: number;
  lastTapLocation: { x: number; y: number } | undefined;
  maxDelayMs: number;
  maxDistancePx: number;
}): boolean => {
  const { now, location, lastTapTime, lastTapLocation, maxDelayMs, maxDistancePx } = args;
  if (lastTapTime <= 0 || !lastTapLocation) return false;
  if (now - lastTapTime >= maxDelayMs) return false;
  return Math.hypot(location.x - lastTapLocation.x, location.y - lastTapLocation.y) < maxDistancePx;
};

export const bindClientMapInput = (state: ClientState, deps: BindClientMapInputDeps): void => {
  const worldTileFromPointer = (offsetX: number, offsetY: number): { wx: number; wy: number } => {
    // A wheel-driven zoom is deferred up to one frame (see flushPendingWheelZoom
    // below); flush it before hit-testing so a click right after a scroll
    // gesture can't land against a stale zoom level while the screen already
    // shows the new one.
    flushPendingWheelZoom();
    const raw = deps.worldTileRawFromPointer(offsetX, offsetY);
    return { wx: deps.wrapX(raw.gx), wy: deps.wrapY(raw.gy) };
  };

  const focusPersistentAlertAtPointer = (offsetX: number, offsetY: number, clientX: number, clientY: number, tapInput: TileTapInput): boolean => {
    if (state.garrisonMany.active) return false;
    const locator = persistentAlertLocatorAt(state, offsetX, offsetY);
    if (!locator) return false;
    state.camX = deps.wrapX(locator.x);
    state.camY = deps.wrapY(locator.y);
    state.camSubX = 0;
    state.camSubY = 0;
    state.selected = { x: deps.wrapX(locator.x), y: deps.wrapY(locator.y) };
    deps.requestViewRefresh(2, true);
    deps.handleTileSelection(locator.x, locator.y, clientX, clientY, tapInput);
    return true;
  };

  // While a town plot pick runs (client-town-plot-placement.ts) a tap moves the chosen plot, never selects a tile.
  const pickTownPlotAtPointer = (offsetX: number, offsetY: number): boolean => {
    if (!townPlotPlacement()) return false;
    const { wx, wy } = worldTileFromPointer(offsetX, offsetY);
    return handleTownPlotPlacementTap(wx, wy);
  };

  // Mouse-up and touch-end commit once, giving alert locators priority over
  // the world tile underneath. Arm suppression only for the follow-up click.
  const commitPointerSelection = (offsetX: number, offsetY: number, clientX: number, clientY: number, tapInput: TileTapInput): boolean => {
    deps.interactionFlags.suppressNextClick = false;
    if (pickTownPlotAtPointer(offsetX, offsetY)) {
      deps.interactionFlags.suppressNextClick = true;
      return false;
    }
    const focusedAlert = focusPersistentAlertAtPointer(offsetX, offsetY, clientX, clientY, tapInput);
    if (!focusedAlert) {
      const { wx, wy } = townAtPlate(state, document, clientX, clientY) ?? armyAtBadge(state, deps.canvas, offsetX, offsetY) ?? worldTileFromPointer(offsetX, offsetY);
      deps.handleTileSelection(wx, wy, clientX, clientY, tapInput);
    }
    deps.interactionFlags.suppressNextClick = true;
    return focusedAlert;
  };

  bindMinimapDrag(state, {
    miniMapEl: deps.miniMapEl,
    wrapX: deps.wrapX,
    wrapY: deps.wrapY,
    requestViewRefresh: deps.requestViewRefresh,
    maybeRefreshForCamera: deps.maybeRefreshForCamera,
    onTap: () => openWorldMap(),
    panOnPress: () => mapOverview.open
  });

  deps.canvas.addEventListener("click", (ev) => {
    if (deps.interactionFlags.suppressNextClick) {
      deps.interactionFlags.suppressNextClick = false;
      return;
    }
    if (pickTownPlotAtPointer(ev.offsetX, ev.offsetY)) return;
    if (focusPersistentAlertAtPointer(ev.offsetX, ev.offsetY, ev.clientX, ev.clientY, "mouse")) return;
    const { wx, wy } = townAtPlate(state, document, ev.clientX, ev.clientY) ?? armyAtBadge(state, deps.canvas, ev.offsetX, ev.offsetY) ?? worldTileFromPointer(ev.offsetX, ev.offsetY);
    deps.handleTileSelection(wx, wy, ev.clientX, ev.clientY, "mouse");
  });

  let dragActive = false;
  let dragLastKey = "";
  let boxSelectionEngaged = false;
  let boxSelectionMode = false;
  let mousePanStart: { x: number; y: number; camX: number; camY: number } | undefined;
  let mousePanMoved = false;
  let touchHoldStart: { x: number; y: number } | undefined;
  let touchTapCandidate: { x: number; y: number } | undefined;
  const TOUCH_TAP_MAX_MOVE_PX = 12;
  const MOUSE_PAN_THRESHOLD_PX = 4;

  // Wheel deltas are converted to pixels and accumulated, then applied once
  // per animation frame. A trackpad fires wheel events well above 60Hz
  // (measured ~2.6 per frame mid-gesture), and every distinct `state.zoom`
  // write is a potential terrain rebuild in the 3D renderer — coalescing to
  // one write per frame drops the redundant ones without changing how far
  // the gesture travels. Converting to pixels before accumulating (rather
  // than summing raw deltaY and converting once) means a mid-gesture
  // deltaMode change, however unlikely, can't misconvert the events that
  // preceded it.
  let pendingWheelPixels = 0;
  let wheelFrame: number | undefined;

  const applyPendingWheelZoom = (): void => {
    wheelFrame = undefined;
    const pixels = pendingWheelPixels;
    pendingWheelPixels = 0;
    if (pixels === 0) return;
    noteGuideMapZoomed();
    noteZoomOutAttempt(state.zoom, pixels > 0, MIN_ZOOM); // the world map nudge (client-world-map-hint.ts)
    state.zoom = zoomStepFor({ zoom: state.zoom, deltaY: pixels, deltaMode: 0, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM });
  };

  // A wheel-driven zoom is deferred up to one frame (above); flush it before
  // any hit-testing (tile selection, drag-pan start) that reads state.zoom,
  // so a click right after a scroll gesture can't land against a stale zoom
  // level while the screen already shows the new one.
  const flushPendingWheelZoom = (): void => {
    if (wheelFrame === undefined) return;
    cancelAnimationFrame(wheelFrame);
    applyPendingWheelZoom();
  };

  deps.canvas.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    pendingWheelPixels += deltaYInPixels(ev.deltaY, ev.deltaMode);
    if (wheelFrame === undefined) wheelFrame = requestAnimationFrame(applyPendingWheelZoom);
  });

  window.addEventListener("keydown", (ev) => {
    const target = ev.target as HTMLElement | null;
    const tagName = target?.tagName;
    const editing = target?.isContentEditable || tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
    if (editing) return;

    if (ev.key === "Escape") {
      cancelArmedModesOnEscape(state, deps);
      return;
    }

    if (ev.key === "ArrowUp" || ev.key === "ArrowDown" || ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      ev.preventDefault();
      const step = ev.shiftKey ? 8 : 3;
      if (ev.key === "ArrowUp") state.camY = deps.wrapY(state.camY - step);
      if (ev.key === "ArrowDown") state.camY = deps.wrapY(state.camY + step);
      if (ev.key === "ArrowLeft") state.camX = deps.wrapX(state.camX - step);
      if (ev.key === "ArrowRight") state.camX = deps.wrapX(state.camX + step);
      state.camSubX = 0;
      state.camSubY = 0;
      noteGuideMapPanned();
      deps.maybeRefreshForCamera(true);
    }
  });
  window.addEventListener("mousedown", (ev) => {
    const target = ev.target as Node | null;
    if (!target) return;
    const inMenu = deps.tileActionMenuEl.contains(target);
    if (ev.button === 0) noteMapPress(state.tileActionMenu.visible && !inMenu); // a closing tap never starts a scout plan
    if (inMenu) return;
    deps.hideTileActionMenu();
  });
  window.addEventListener("resize", () => deps.renderSidePanel());

  deps.canvas.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0) return;
    flushPendingWheelZoom();
    dragActive = true;
    mousePanMoved = false;
    boxSelectionMode = ev.shiftKey && !state.garrisonMany.active;
    boxSelectionEngaged = false;
    mousePanStart = { x: ev.clientX, y: ev.clientY, camX: state.camX + state.camSubX, camY: state.camY + state.camSubY };
    const raw = deps.worldTileRawFromPointer(ev.offsetX, ev.offsetY);
    const pressedTile = state.tiles.get(deps.keyFor(deps.wrapX(raw.gx), deps.wrapY(raw.gy)));
    if (pressedTile) deps.requestAttackPreviewForTarget(pressedTile);
    // Pressing a march's destination drags it instead of panning the map.
    if (!boxSelectionMode && marchTargetDrag.begin(deps.wrapX(raw.gx), deps.wrapY(raw.gy), ev.clientX, ev.clientY)) mousePanStart = undefined;
    if (boxSelectionMode) {
      state.boxSelectStart = raw;
      state.boxSelectCurrent = raw;
      dragLastKey = deps.keyFor(deps.wrapX(raw.gx), deps.wrapY(raw.gy));
      deps.computeDragPreview();
    } else {
      state.boxSelectStart = undefined;
      state.boxSelectCurrent = undefined;
      state.dragPreviewKeys.clear();
      dragLastKey = "";
    }
  });
  deps.canvas.addEventListener("mousemove", (ev) => {
    if (!dragActive) return;
    if (marchTargetDrag.active()) {
      const at = deps.worldTileRawFromPointer(ev.offsetX, ev.offsetY);
      marchTargetDrag.move(deps.wrapX(at.gx), deps.wrapY(at.gy), ev.clientX, ev.clientY);
      return;
    }
    if (!boxSelectionMode && mousePanStart) {
      const dx = ev.clientX - mousePanStart.x;
      const dy = ev.clientY - mousePanStart.y;
      if (Math.abs(dx) > MOUSE_PAN_THRESHOLD_PX || Math.abs(dy) > MOUSE_PAN_THRESHOLD_PX) {
        mousePanMoved = true;
        deps.interactionFlags.suppressNextClick = true;
      }
      if (mousePanMoved) {
        const px = splitContinuousPan(mousePanStart.camX, dx, state.zoom, deps.wrapX);
        const py = splitContinuousPan(mousePanStart.camY, dy, state.zoom, deps.wrapY);
        state.camX = px.camInt;
        state.camY = py.camInt;
        state.camSubX = px.camSub;
        state.camSubY = py.camSub;
        noteGuideMapPanned();
        deps.maybeRefreshForCamera(false);
      }
      return;
    }
    const raw = deps.worldTileRawFromPointer(ev.offsetX, ev.offsetY);
    const k = deps.keyFor(deps.wrapX(raw.gx), deps.wrapY(raw.gy));
    if (k === dragLastKey) return;
    dragLastKey = k;
    boxSelectionEngaged = true;
    state.boxSelectCurrent = raw;
    deps.computeDragPreview();
  });
  window.addEventListener("mouseup", (ev) => {
    const marchDragMoved = marchTargetDrag.end() === "moved";
    if (dragActive && !marchDragMoved && shouldCommitMouseSelection({
      button: ev.button,
      boxSelectionMode,
      boxSelectionEngaged,
      mousePanMoved
    })) {
      const rect = deps.canvas.getBoundingClientRect();
      const insideCanvas =
        ev.clientX >= rect.left &&
        ev.clientX <= rect.right &&
        ev.clientY >= rect.top &&
        ev.clientY <= rect.bottom;
      if (insideCanvas) {
        const offsetX = ev.clientX - rect.left;
        const offsetY = ev.clientY - rect.top;
        commitPointerSelection(offsetX, offsetY, ev.clientX, ev.clientY, "mouse");
      }
    }
    if (dragActive && boxSelectionMode && boxSelectionEngaged) {
      const action = resolveBoxSelectionMouseUpAction([...state.dragPreviewKeys]);
      if (action.type === "open-bulk-menu") {
        deps.openBulkTileActionMenu(action.targetKeys, ev.clientX, ev.clientY);
      }
      deps.interactionFlags.suppressNextClick = true;
    }
    dragActive = false;
    boxSelectionMode = false;
    boxSelectionEngaged = false;
    mousePanStart = undefined;
    mousePanMoved = false;
    dragLastKey = "";
    state.boxSelectStart = undefined;
    state.boxSelectCurrent = undefined;
    state.dragPreviewKeys.clear();
  });
  window.addEventListener("contextmenu", (ev) => {
    const target = ev.target as Node | null;
    if (target && (deps.canvas.contains(target) || deps.tileActionMenuEl.contains(target))) {
      ev.preventDefault();
      deps.hideTileActionMenu();
      deps.cancelBuildingPlacement();
    }
  });

  let touchPanStart: { x: number; y: number; camX: number; camY: number } | undefined;
  let pinchStart: { distance: number; zoom: number } | undefined;
  let lastTapTime = 0;
  let lastTapLocation: { x: number; y: number } | undefined;
  let lastDoubleTapZoomIn = true;
  const DOUBLE_TAP_MAX_DELAY_MS = 300;
  const DOUBLE_TAP_MAX_DISTANCE_PX = 20;

  deps.canvas.addEventListener(
    "touchstart",
    (ev) => {
      noteMapPress(state.tileActionMenu.visible); // a tap that closes the menu never starts a scout plan
      if (ev.touches.length === 1) {
        const t = ev.touches[0];
        if (!t) return;
        touchPanStart = { x: t.clientX, y: t.clientY, camX: state.camX + state.camSubX, camY: state.camY + state.camSubY };
        touchHoldStart = { x: t.clientX, y: t.clientY };
        touchTapCandidate = { x: t.clientX, y: t.clientY };
        const rect = deps.canvas.getBoundingClientRect();
        const { wx, wy } = worldTileFromPointer(t.clientX - rect.left, t.clientY - rect.top);
        const touchedTile = state.tiles.get(deps.keyFor(wx, wy));
        if (touchedTile) deps.requestAttackPreviewForTarget(touchedTile);
        if (marchTargetDrag.begin(wx, wy, t.clientX, t.clientY)) touchPanStart = undefined;
        pinchStart = undefined;
      } else if (ev.touches.length === 2) {
        const a = ev.touches[0];
        const b = ev.touches[1];
        if (!a || !b) return;
        touchHoldStart = undefined;
        touchTapCandidate = undefined;
        marchTargetDrag.cancel();
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        deps.interactionFlags.suppressNextClick = true;
        pinchStart = { distance: d, zoom: state.zoom };
        touchPanStart = undefined;
      }
    },
    { passive: true }
  );

  deps.canvas.addEventListener(
    "touchmove",
    (ev) => {
      const t0 = ev.touches[0];
      if (ev.touches.length === 1 && t0 && marchTargetDrag.active()) {
        const rect = deps.canvas.getBoundingClientRect();
        const { wx, wy } = worldTileFromPointer(t0.clientX - rect.left, t0.clientY - rect.top);
        marchTargetDrag.move(wx, wy, t0.clientX, t0.clientY);
        return;
      }
      if (ev.touches.length === 1 && touchPanStart) {
        const t = ev.touches[0];
        if (!t) return;
        if (touchHoldStart) {
          const moved = Math.hypot(t.clientX - touchHoldStart.x, t.clientY - touchHoldStart.y);
          if (moved > TOUCH_TAP_MAX_MOVE_PX) {
            touchTapCandidate = undefined;
            deps.interactionFlags.suppressNextClick = true;
          }
        }
        const dx = t.clientX - touchPanStart.x;
        const dy = t.clientY - touchPanStart.y;
        const px = splitContinuousPan(touchPanStart.camX, dx, state.zoom, deps.wrapX);
        const py = splitContinuousPan(touchPanStart.camY, dy, state.zoom, deps.wrapY);
        state.camX = px.camInt;
        state.camY = py.camInt;
        state.camSubX = px.camSub;
        state.camSubY = py.camSub;
        noteGuideMapPanned();
        deps.maybeRefreshForCamera(false);
        return;
      }
      if (ev.touches.length === 2 && pinchStart) {
        touchTapCandidate = undefined;
        const a = ev.touches[0];
        const b = ev.touches[1];
        if (!a || !b) return;
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const factor = d / Math.max(1, pinchStart.distance);
        noteZoomOutAttempt(state.zoom, pinchStart.zoom * factor < MIN_ZOOM, MIN_ZOOM);
        state.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(pinchStart.zoom * factor)));
        noteGuideMapZoomed();
      }
    },
    { passive: true }
  );

  deps.canvas.addEventListener(
    "touchend",
    (ev) => {
      // Custom gestures already handle taps/pinch. Prevent compatibility mouse
      // events from committing the same tile again after the touch commit.
      ev.preventDefault();
      if (marchTargetDrag.end() === "moved") touchTapCandidate = undefined;
      if (touchTapCandidate && !pinchStart) {
        const now = Date.now();
        const doubleTapped = !state.garrisonMany.active && isDoubleTap({
          now,
          location: touchTapCandidate,
          lastTapTime,
          lastTapLocation,
          maxDelayMs: DOUBLE_TAP_MAX_DELAY_MS,
          maxDistancePx: DOUBLE_TAP_MAX_DISTANCE_PX
        });

        if (doubleTapped) {
          if (lastDoubleTapZoomIn) {
            state.zoom = Math.min(MAX_ZOOM, state.zoom + DOUBLE_TAP_ZOOM_STEP);
          } else {
            state.zoom = Math.max(MIN_ZOOM, state.zoom - DOUBLE_TAP_ZOOM_STEP);
          }
          // Flip so the next double-tap reverses direction; only a double-tap
          // itself should flip this, not the single taps that precede it,
          // otherwise every double-tap gesture would zoom in only.
          lastDoubleTapZoomIn = !lastDoubleTapZoomIn;
          noteGuideMapZoomed();
          lastTapTime = 0;
          lastTapLocation = undefined;
        } else {
          const rect = deps.canvas.getBoundingClientRect();
          const offsetX = touchTapCandidate.x - rect.left;
          const offsetY = touchTapCandidate.y - rect.top;
          if (!commitPointerSelection(offsetX, offsetY, touchTapCandidate.x, touchTapCandidate.y, "touch")) {
            lastTapTime = now;
            lastTapLocation = { x: touchTapCandidate.x, y: touchTapCandidate.y };
          }
        }
      }
      touchHoldStart = undefined;
      touchTapCandidate = undefined;
      touchPanStart = undefined;
      pinchStart = undefined;
    },
    { passive: false }
  );

  deps.canvas.addEventListener("mousemove", (ev) => {
    const { wx, wy } = worldTileFromPointer(ev.offsetX, ev.offsetY);
    state.hover = { x: wx, y: wy };
    deps.requestAttackPreviewForHover();
  });
};
