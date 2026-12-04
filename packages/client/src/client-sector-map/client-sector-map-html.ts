// The Sector Map screen (docs/sector-map-plan.md §3–§5, §8): the galaxy
// around the Core with the player's own sectors, every open sector (grouped
// into clusters until the player zooms in), "Fund a new sector" as an
// unclaimed world, and the selected sector's card beside the map (below it
// on a phone). Used by the join card (client-sector-map-join.ts) and by the
// in-game Sectors entry (client-sector-map-overlay.ts).
import "./client-sector-map.css";
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { writeLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { clampView, FIT_VIEW, panView, zoomView, type SectorMapView } from "./client-sector-map-clusters.js";
import { hasOpenSectors, sectorMapLayerHtml, type SectorMapLayerInput } from "./client-sector-map-layer.js";

export type SectorMapHtmlInput = Omit<SectorMapLayerInput, "view"> & {
  /** The selected sector's card (client-sector-map-card.ts, or the join card for this page's sector). */
  cardHtml: string;
  /** Where the map is zoomed and panned to; the whole galaxy when absent. */
  view?: SectorMapView;
};

// The view of each map host (the join overlay, the in-game overlay): both redraw their whole content on
// every change, and the player's zoom must survive that. Keyed by the host element, so it goes with it.
const views = new WeakMap<HTMLElement, SectorMapView>();
export const sectorMapViewFor = (host: HTMLElement): SectorMapView => views.get(host) ?? FIT_VIEW;
export const resetSectorMapView = (host: HTMLElement): void => {
  views.delete(host);
};

const zoomControlsHtml = (rows: SectorMapHtmlInput["rows"]): string => {
  if (!hasOpenSectors(rows)) return "";
  return `<div class="sector-map-zoom">
          <button type="button" class="panel-btn" data-sector-map-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="out" aria-label="Zoom out">−</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="fit">Fit</button>
        </div>`;
};

export const sectorMapHtml = (input: SectorMapHtmlInput): string => `
    <div class="sector-map-screen" data-sector-map>
      <div class="sector-map" role="group" aria-label="Sector Map">
        <div class="sector-map-layer" data-sector-map-layer>${sectorMapLayerHtml({ ...input, view: input.view ?? FIT_VIEW })}</div>
        ${zoomControlsHtml(input.rows)}
      </div>
      <div class="sector-map-card-slot">${input.cardHtml}</div>
    </div>`;

export type SectorMapBindDeps = {
  /** A marker was tapped: show that sector's card. */
  onSelect: (key: string) => void;
  /** What the map was drawn from, to redraw its markers when the player zooms or pans. */
  layer: Omit<SectorMapLayerInput, "view">;
  storage: StorageLike | undefined;
  now?: () => number;
};

const readTarget = (value: string | undefined): SectorMapView | undefined => {
  const [zoom, x, y] = (value ?? "").split(",").map(Number);
  return zoom !== undefined && x !== undefined && y !== undefined && [zoom, x, y].every(Number.isFinite) ? clampView({ zoom, x, y }) : undefined;
};

/** A press that moves this far (pixels) is a pan, and the tap it ends in selects nothing. */
const DRAG_THRESHOLD_PX = 5;
const WHEEL_ZOOM_STEP = 1.5;

/**
 * Markers, clusters, zoom buttons, wheel and drag, on one listener each on this render's map screen (a new
 * element every render, so listeners never pile up). Zooming redraws the marker layer alone.
 */
const bindSectorMapView = (host: HTMLElement, screen: HTMLElement, deps: SectorMapBindDeps): void => {
  const layer = screen.querySelector<HTMLElement>("[data-sector-map-layer]");
  const map = screen.querySelector<HTMLElement>(".sector-map");
  const setView = (view: SectorMapView): void => {
    views.set(host, clampView(view));
    if (layer) layer.innerHTML = sectorMapLayerHtml({ ...deps.layer, view: sectorMapViewFor(host) });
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
  map.addEventListener("wheel", (event) => {
    event.preventDefault();
    setView(zoomView(sectorMapViewFor(host), event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP));
  }, { passive: false });
  map.addEventListener("pointerdown", (event) => {
    if ((event.target as Element | null)?.closest?.("[data-sector-map-zoom]")) return;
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
};

/**
 * Binds the markers and Land here. Land here only writes the land intent: the
 * click goes on to the hosted panel's document listener, which enters the other
 * server (or leaves for the public one) exactly as its own buttons do.
 */
export const bindSectorMap = (rootEl: HTMLElement, deps: SectorMapBindDeps): void => {
  const screen = rootEl.querySelector<HTMLElement>("[data-sector-map]");
  if (screen) bindSectorMapView(rootEl, screen, deps);
  rootEl.querySelectorAll<HTMLButtonElement>("[data-sector-land]").forEach((button) => {
    button.onclick = () => {
      writeLandIntent(deps.storage, {
        target: button.dataset.sectorLand ?? "",
        seasonId: button.dataset.sectorSeason ?? "",
        createdAt: (deps.now ?? Date.now)()
      });
    };
  });
};
