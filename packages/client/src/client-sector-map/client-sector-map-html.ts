// The Sector Map screen (docs/sector-map-plan.md §3–§5, §8): the galaxy
// around the Core with the player's own sectors, every open sector (grouped
// into clusters until the player zooms in), "Fund a new sector" as an
// unclaimed world, and the selected sector's card beside the map (below it
// on a phone). Used by the join card (client-sector-map-join.ts) and by the
// in-game Sectors entry (client-sector-map-overlay.ts).
import "./client-sector-map.css";
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { writeLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { FIT_VIEW, type SectorMapView } from "./client-sector-map-clusters.js";
import { hasOpenSectors, sectorMapLayerHtml, type SectorMapLayerInput } from "./client-sector-map-layer.js";
import { bindSectorMapView } from "./client-sector-map-view.js";

export { resetSectorMapView, sectorMapBoxPxFor, sectorMapViewFor } from "./client-sector-map-view.js";

export type SectorMapHtmlInput = Omit<SectorMapLayerInput, "view" | "boxPx"> & {
  /** The selected sector's card (client-sector-map-card.ts, or the join card for this page's sector). */
  cardHtml: string;
  /** Where the map is zoomed and panned to; the whole galaxy when absent. */
  view?: SectorMapView;
  /** The map's measured width (sectorMapBoxPxFor), so a full redraw groups as the last one did. */
  boxPx?: number;
};

// Above the map, not on it: on a phone the buttons covered "Fund a new sector" (UI review 2026-12-04).
const zoomBarHtml = (rows: SectorMapHtmlInput["rows"]): string => {
  if (!hasOpenSectors(rows)) return "";
  return `<div class="sector-map-bar">
          <button type="button" class="panel-btn" data-sector-map-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="out" aria-label="Zoom out">−</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="fit">Fit</button>
        </div>`;
};

// The map stays square (the stage is a size container), so the galaxy is a circle at every width.
// With no open sectors there is no zoom bar, so the map is drawn whole and lets a phone scroll the page.
export const sectorMapHtml = (input: SectorMapHtmlInput): string => {
  const zoomable = hasOpenSectors(input.rows);
  return `
    <div class="sector-map-screen" data-sector-map>
      <div class="sector-map-pane">
        ${zoomBarHtml(input.rows)}
        <div class="sector-map-stage">
          <div class="sector-map${zoomable ? "" : " is-static"}" role="group" aria-label="Sector Map" aria-describedby="sector-map-hint">
            <span id="sector-map-hint" class="sector-map-hint">Arrow keys move between sectors.${zoomable ? " Plus and minus zoom." : ""}</span>
            <div class="sector-map-layer" data-sector-map-layer>${sectorMapLayerHtml({ ...input, view: zoomable ? input.view ?? FIT_VIEW : FIT_VIEW, boxPx: input.boxPx ?? 0 })}</div>
          </div>
        </div>
      </div>
      <div class="sector-map-card-slot">${input.cardHtml}</div>
    </div>`;
};

export type SectorMapBindDeps = {
  /** A marker was tapped: show that sector's card. */
  onSelect: (key: string) => void;
  /** What the map was drawn from, to redraw its markers when the player zooms or pans. */
  layer: Omit<SectorMapLayerInput, "view" | "boxPx">;
  storage: StorageLike | undefined;
  now?: () => number;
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
