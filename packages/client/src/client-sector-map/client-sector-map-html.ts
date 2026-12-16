// The Sector Map screen (docs/sector-map-plan.md §3–§5, §8): the galaxy in
// space around the Core with the player's own sectors, every open sector
// (grouped into clusters until the player zooms in), the unclaimed stars a
// new sector can be funded on, and the selected sector's card over the map. Used by the join card (client-sector-map-join.ts) and by the
// in-game Sectors entry (client-sector-map-overlay.ts).
import "./client-sector-map.css";
import "./client-sector-map-court.css";
import "./client-sector-map-controls.css";
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { writeLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { FIT_VIEW, type SectorMapView } from "./client-sector-map-clusters.js";
import { sectorMapLayerHtml, type SectorMapLayerInput } from "./client-sector-map-layer.js";
import { SHEET_TOGGLE_HTML } from "./client-sector-map-sheet.js";
import { bindSectorMapView } from "./client-sector-map-view.js";

export { resetSectorMapView, sectorMapBoxPxFor, sectorMapMarginFor, sectorMapViewFor } from "./client-sector-map-view.js";

export type SectorMapHtmlInput = Omit<SectorMapLayerInput, "view" | "boxPx" | "marginPercent"> & {
  /** The selected sector's card (client-sector-map-card.ts, or the join card for this page's sector). */
  cardHtml: string;
  /** Where the map is zoomed and panned to; the whole galaxy when absent. */
  view?: SectorMapView;
  /** The map's measured width (sectorMapBoxPxFor), so a full redraw groups as the last one did. */
  boxPx?: number;
  /** sectorMapMarginFor: how far past the box markers are drawn, so a full redraw keeps the side ones. */
  marginPercent?: number | undefined;
};

// Above the map, not on it: on a phone the buttons covered "Fund a new sector" (UI review 2026-12-04).
// Always there: the map is the galaxy now, and there is always more of it to see.
const ZOOM_BAR_HTML = `<div class="sector-map-bar">
          <button type="button" class="panel-btn" data-sector-map-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="out" aria-label="Zoom out">−</button>
          <button type="button" class="panel-btn" data-sector-map-zoom="fit" aria-label="Whole galaxy">Galaxy</button>
        </div>`;

/** What the shapes mean (UI review 2026-12-05): a new player is never left to guess that grey rings fund. */
export const sectorMapKeyHtml = (canFund: boolean): string => `<ul class="sector-map-key" aria-label="Map key">
          <li><span class="sector-map-key-mark is-open" aria-hidden="true"></span>Open sector</li>
          <li><span class="sector-map-key-mark is-full" aria-hidden="true"></span>Full</li>
          <li><span class="sector-map-key-mark is-star" aria-hidden="true"></span>${canFund ? "Unclaimed star · tap to fund" : "Unclaimed star"}</li>
        </ul>`;

/**
 * The whole screen is space (owner direction 2026-12-04): the sky canvas fills it (client-sector-map-view.ts
 * puts it in [data-sector-map-sky]), and the markers sit in a centred square box above it, so the galaxy is a
 * circle at every width. The card floats over the map (a sheet at the bottom on a phone).
 */
export const sectorMapHtml = (input: SectorMapHtmlInput): string => {
  const { view, boxPx, marginPercent, ...rest } = input;
  const layer = { ...rest, view: view ?? FIT_VIEW, boxPx: boxPx ?? 0, ...(marginPercent === undefined ? {} : { marginPercent }) };
  return `
    <div class="sector-map-screen" data-sector-map>
      <div class="sector-map" role="group" aria-label="Sector Map" aria-describedby="sector-map-hint">
        <div class="sector-map-sky-slot" data-sector-map-sky aria-hidden="true"></div>
        <span id="sector-map-hint" class="sector-map-hint">Arrow keys move between sectors. Plus and minus zoom. Tap an unclaimed star to fund a sector there.</span>
        <div class="sector-map-layer" data-sector-map-layer><div class="sector-map-glide" data-sector-map-glide>${sectorMapLayerHtml(layer)}</div></div>
      </div>
      ${ZOOM_BAR_HTML}
      ${sectorMapKeyHtml(rest.canFund)}
      <div class="sector-map-card-slot">${input.cardHtml ? `${SHEET_TOGGLE_HTML}${input.cardHtml}` : ""}</div>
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
