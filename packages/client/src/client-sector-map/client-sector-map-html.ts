// The Sector Map screen (docs/sector-map-plan.md §3–§5): the frontier around
// the Core with one marker per sector, plus "Fund a new sector" as an
// unclaimed world, and the selected sector's card beside the map (below it
// on a phone). Used by the join card (client-sector-map-join.ts) and by the
// in-game Sectors entry (client-sector-map-overlay.ts).
import "./client-sector-map.css";
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { writeLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { FUND_MARKER_KEY, placeSectorMarkers } from "./client-sector-map-model.js";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type SectorMapHtmlInput = {
  rows: readonly SectorListRow[];
  selectedKey: string;
  /** The selected sector's card (client-sector-map-card.ts, or the join card for this page's sector). */
  cardHtml: string;
  /** "Fund a new sector" is offered here (web, hosted sectors on). */
  canFund: boolean;
  /** Drawn larger when every sector is full or the player is waiting for the next contest. */
  fundProminent: boolean;
};

const markerClass = (row: SectorListRow, selected: boolean): string =>
  ["sector-map-marker", row.key === "public" ? "is-public" : "is-hosted", row.full ? "is-full" : "", row.here ? "is-here" : "", selected ? "is-selected" : ""]
    .filter(Boolean)
    .join(" ");

export const sectorMapHtml = ({ rows, selectedKey, cardHtml, canFund, fundProminent }: SectorMapHtmlInput): string => {
  const keys = [...rows.map((row) => row.key), ...(canFund ? [FUND_MARKER_KEY] : [])];
  const placements = new Map(placeSectorMarkers(keys).map((place) => [place.key, place]));
  const at = (key: string): string => {
    const place = placements.get(key);
    return place ? `left:${place.left}%;top:${place.top}%` : "";
  };
  const markers = rows.map((row) => {
    const selected = row.key === selectedKey;
    const label = row.full ? `${row.title} (${row.fullReason})` : row.title;
    return `<button type="button" class="${markerClass(row, selected)}" style="${at(row.key)}" data-sector-map-select="${escapeHtml(row.key)}" aria-pressed="${selected}" aria-label="${escapeHtml(label)}">
        <span class="sector-map-world" aria-hidden="true"></span>${row.here ? '<span class="sector-map-ring" aria-hidden="true"></span>' : ""}
        <span class="sector-map-label">${escapeHtml(row.title)}${row.here ? '<span class="sector-map-sub">You are here</span>' : row.full ? '<span class="sector-map-sub">Full</span>' : ""}</span>
      </button>`;
  }).join("");
  const fund = canFund
    ? `<button type="button" class="sector-map-marker is-fund${fundProminent ? " is-prominent" : ""}" style="${at(FUND_MARKER_KEY)}" data-hosted-sectors-open="host">
        <span class="sector-map-world" aria-hidden="true"></span><span class="sector-map-label">Fund a new sector</span>
      </button>`
    : "";
  return `
    <div class="sector-map-screen" data-sector-map>
      <div class="sector-map" role="group" aria-label="Sector Map">
        <div class="sector-map-core" aria-hidden="true"><span>The Core</span></div>
        ${markers}${fund}
      </div>
      <div class="sector-map-card-slot">${cardHtml}</div>
    </div>`;
};

export type SectorMapBindDeps = {
  /** A marker was tapped: show that sector's card. */
  onSelect: (key: string) => void;
  storage: StorageLike | undefined;
  now?: () => number;
};

/**
 * Binds the markers and Land here. Land here only writes the land intent: the
 * click goes on to the hosted panel's document listener, which enters the other
 * server (or leaves for the public one) exactly as its own buttons do.
 */
export const bindSectorMap = (rootEl: HTMLElement, deps: SectorMapBindDeps): void => {
  rootEl.querySelectorAll<HTMLButtonElement>("[data-sector-map-select]").forEach((button) => {
    button.onclick = () => deps.onSelect(button.dataset.sectorMapSelect ?? "");
  });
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
