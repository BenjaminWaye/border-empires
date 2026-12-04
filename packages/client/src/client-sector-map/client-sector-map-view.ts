// Moving around the Sector Map (docs/sector-map-plan.md §8): zoom buttons,
// cluster taps, the mouse wheel, dragging, and the keyboard. Each map host
// (the join overlay, the in-game overlay) redraws its whole content on every
// change, so the player's zoom and the map's measured size are kept per host
// and survive that. Zooming redraws the marker layer alone.
//
// Keyboard (UI review 2026-12-04): the map is one stop in the tab order, so
// the card's Land now is a few Tabs away instead of fifty; the arrow keys move
// between markers by where they are on screen; + and − zoom. The map measures
// itself so clusters are grouped in real pixels (clusterCellPercent).
import { clampView, FIT_VIEW, panView, zoomView, type SectorMapView } from "./client-sector-map-clusters.js";
import { sectorMapLayerHtml, type SectorMapLayerInput } from "./client-sector-map-layer.js";

const views = new WeakMap<HTMLElement, SectorMapView>();
const boxSizes = new WeakMap<HTMLElement, number>();

export const sectorMapViewFor = (host: HTMLElement): SectorMapView => views.get(host) ?? FIT_VIEW;
/** The map's width in pixels as last measured on this host; 0 before the first measure. */
export const sectorMapBoxPxFor = (host: HTMLElement): number => boxSizes.get(host) ?? 0;
export const resetSectorMapView = (host: HTMLElement): void => {
  views.delete(host);
};

export type SectorMapViewDeps = {
  /** What the map was drawn from, to redraw its markers when the player zooms or pans. */
  layer: Omit<SectorMapLayerInput, "view" | "boxPx">;
  onSelect: (key: string) => void;
};

const readTarget = (value: string | undefined): SectorMapView | undefined => {
  const [zoom, x, y] = (value ?? "").split(",").map(Number);
  return zoom !== undefined && x !== undefined && y !== undefined && [zoom, x, y].every(Number.isFinite) ? clampView({ zoom, x, y }) : undefined;
};

/** A press that moves this far (pixels) is a pan, and the tap it ends in selects nothing. */
const DRAG_THRESHOLD_PX = 5;
const WHEEL_ZOOM_STEP = 1.5;
/** A re-measure smaller than this (pixels) does not regroup the map. */
const RESIZE_TOLERANCE_PX = 8;

type Direction = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const DIRECTIONS: Record<Direction, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const centreOf = (el: HTMLElement): { x: number; y: number } => ({ x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 });

/** The nearest marker in that direction from `from`, favouring ones straight ahead; undefined at the edge. */
export const nextMarkInDirection = (marks: readonly HTMLElement[], from: HTMLElement, key: Direction): HTMLElement | undefined => {
  const [dx, dy] = DIRECTIONS[key];
  const origin = centreOf(from);
  let best: HTMLElement | undefined;
  let bestScore = Infinity;
  for (const mark of marks) {
    if (mark === from) continue;
    const point = centreOf(mark);
    const ahead = (point.x - origin.x) * dx + (point.y - origin.y) * dy;
    if (ahead <= 0) continue;
    const aside = Math.abs((point.x - origin.x) * dy) + Math.abs((point.y - origin.y) * dx);
    const score = ahead + 2 * aside;
    if (score < bestScore) {
      bestScore = score;
      best = mark;
    }
  }
  return best;
};

const moveFocus = (from: HTMLElement | undefined, to: HTMLElement): void => {
  if (from) from.tabIndex = -1;
  to.tabIndex = 0;
  to.focus();
};

/**
 * Binds one render's map: one listener each on this render's screen element (a new element every render,
 * so listeners never pile up).
 */
export const bindSectorMapView = (host: HTMLElement, screen: HTMLElement, deps: SectorMapViewDeps): void => {
  const layer = screen.querySelector<HTMLElement>("[data-sector-map-layer]");
  const map = screen.querySelector<HTMLElement>(".sector-map");
  const marks = (): HTMLElement[] => (layer ? Array.from(layer.querySelectorAll<HTMLElement>("[data-sector-map-mark]")) : []);
  const redraw = (): void => {
    if (!layer) return;
    const hadFocus = layer.contains(document.activeElement);
    layer.innerHTML = sectorMapLayerHtml({ ...deps.layer, view: sectorMapViewFor(host), boxPx: sectorMapBoxPxFor(host) });
    // A keyboard player who opened a cluster keeps their place: focus goes to the map's one tab stop.
    if (hadFocus) layer.querySelector<HTMLElement>('[data-sector-map-mark][tabindex="0"]')?.focus();
  };
  const setView = (view: SectorMapView): void => {
    views.set(host, clampView(view));
    redraw();
  };
  const measure = (): void => {
    const px = map?.clientWidth ?? 0;
    if (px <= 0 || Math.abs(px - sectorMapBoxPxFor(host)) < RESIZE_TOLERANCE_PX) return;
    boxSizes.set(host, px);
    redraw();
  };
  let press: { x: number; y: number; moved: boolean } | undefined;
  let suppressClick = false;
  screen.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    if (suppressClick && map?.contains(event.target)) {
      suppressClick = false;
      event.stopPropagation();
      return;
    }
    const selectKey = event.target.closest<HTMLElement>("[data-sector-map-select]")?.dataset.sectorMapSelect;
    if (selectKey !== undefined) return deps.onSelect(selectKey);
    const target = readTarget(event.target.closest<HTMLElement>("[data-sector-map-view]")?.dataset.sectorMapView);
    if (target) return setView(target);
    const zoom = event.target.closest<HTMLElement>("[data-sector-map-zoom]")?.dataset.sectorMapZoom;
    const view = sectorMapViewFor(host);
    if (zoom === "in") setView(zoomView(view, 2));
    else if (zoom === "out") setView(zoomView(view, 0.5));
    else if (zoom === "fit") setView(FIT_VIEW);
  });
  if (!map || !layer) return;
  map.addEventListener("keydown", (event) => {
    if (event.key in DIRECTIONS) {
      const current = event.target instanceof HTMLElement && event.target.matches("[data-sector-map-mark]") ? event.target : undefined;
      const all = marks();
      const next = current ? nextMarkInDirection(all, current, event.key as Direction) : all[0];
      event.preventDefault();
      if (next) moveFocus(current, next);
      return;
    }
    if (event.key === "+" || event.key === "=") setView(zoomView(sectorMapViewFor(host), 2));
    else if (event.key === "-" || event.key === "_") setView(zoomView(sectorMapViewFor(host), 0.5));
  });
  map.addEventListener("wheel", (event) => {
    event.preventDefault();
    setView(zoomView(sectorMapViewFor(host), event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP));
  }, { passive: false });
  map.addEventListener("pointerdown", (event) => {
    press = { x: event.clientX, y: event.clientY, moved: false };
  });
  map.addEventListener("pointermove", (event) => {
    if (!press) return;
    const rect = map.getBoundingClientRect();
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    if (rect.width <= 0 || rect.height <= 0) return;
    press = { x: event.clientX, y: event.clientY, moved: true };
    setView(panView(sectorMapViewFor(host), (dx / rect.width) * 100, (dy / rect.height) * 100));
  });
  const release = (): void => {
    suppressClick = press?.moved === true;
    press = undefined;
  };
  map.addEventListener("pointerup", release);
  map.addEventListener("pointercancel", release);
  map.addEventListener("pointerleave", () => { press = undefined; });
  measure();
  if (typeof ResizeObserver === "undefined") return;
  const observer = new ResizeObserver(() => {
    // The next render replaces this map: stop watching the old one.
    if (!map.isConnected) observer.disconnect();
    else measure();
  });
  observer.observe(map);
};
