// Pan/zoom maths for the strategic map. Pure, so the gesture rules (zoom keeps
// the point under the cursor fixed; the galaxy can never be dragged out of
// reach) are unit-tested without a canvas.
import { MAX_MAP_ZOOM, MIN_MAP_ZOOM, type MapView } from "./client-strategic-map-layout.js";

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

// The map is a unit disc, so the galaxy's edge is one `scale` from the centre;
// panning may move the centre at most that far.
export const clampView = (view: MapView, fitScale: number): MapView => {
  const zoom = clamp(view.zoom, MIN_MAP_ZOOM, MAX_MAP_ZOOM);
  const reach = fitScale * zoom;
  return { zoom, panX: clamp(view.panX, -reach, reach), panY: clamp(view.panY, -reach, reach) };
};

// Zooms by `factor` about the screen point (cx, cy), which stays put.
export const zoomAbout = (view: MapView, factor: number, cx: number, cy: number, width: number, height: number, fitScale: number): MapView => {
  const zoom = clamp(view.zoom * factor, MIN_MAP_ZOOM, MAX_MAP_ZOOM);
  const ratio = zoom / view.zoom;
  const dx = cx - width / 2;
  const dy = cy - height / 2;
  return clampView({ zoom, panX: dx - (dx - view.panX) * ratio, panY: dy - (dy - view.panY) * ratio }, fitScale);
};

// A press that moves less than this is a click, not a drag.
export const DRAG_THRESHOLD_PX = 6;

// Zooming out past the widest leaves for the Sector Map (owner, 2026-12-07), so it takes a deliberate gesture
// that starts at the widest: wheel travel that starts after a pause with the map already at its widest (not the
// zoom that revealed the map, nor trackpad momentum) and pushes on by LEAVE_WHEEL_PX, which single mouse-wheel
// notches gather while less than LEAVE_GATHER_MS apart; or a pinch begun at the widest that closes to
// LEAVE_PINCH_RATIO of its span.
export const LEAVE_QUIET_MS = 300;
export const LEAVE_GATHER_MS = 1200;
export const LEAVE_WHEEL_PX = 240;
export const LEAVE_PINCH_RATIO = 0.75;
export const atWidest = (view: MapView): boolean => view.zoom <= MIN_MAP_ZOOM;
/** A wheel event's vertical travel in pixels, whatever unit the device reports it in. */
export const wheelPixels = (event: Pick<WheelEvent, "deltaY" | "deltaMode">): number =>
  event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 400 : 1);
