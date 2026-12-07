// Switching sector in game (docs/sector-map-plan.md §6): the settings hub's
// Sectors button opens the Sector Map over the game. The sector this page is
// on is marked "You are here"; any other sector's card offers Land here, which
// reloads onto that server (the House left behind stays, §6.2). With fewer than
// two sectors and no funding there is nothing to choose, so the button opens
// "My sectors" (invites, funding, entering) as it always has; the map links
// there too. Where funding is offered the map opens even with one sector: its
// grey stars are where a new sector is funded (owner, 2026-12-07).
import { safeSessionStorage, type StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { sectorCardHtml, unclaimedStarCardHtml } from "./client-sector-map-card.js";
import { bindSectorMap, resetSectorMapView, sectorMapHtml, sectorMapBoxPxFor, sectorMapMarginFor, sectorMapViewFor } from "./client-sector-map-html.js";
import { sectorMapShown, selectedSectorRow } from "./client-sector-map-model.js";
import { starOfKey } from "./client-sector-map-stars.js";

export type SectorMapOverlayDeps = {
  /** Reads the running sectors (client-sector-list-loader.ts loadSectorList). */
  loadRows: () => Promise<SectorListRow[]>;
  /** Opens the "My sectors" panel (client-hosted-sectors-panel.ts). */
  openHostedList: () => void;
  canFund: () => boolean;
  storage?: StorageLike | undefined;
  now?: () => number;
};

export const SECTOR_MAP_OVERLAY_ID = "sector-map-overlay";

const headerHtml = (): string => `
  <div class="sector-map-overlay-bar">
    <button type="button" class="panel-btn" data-hosted-sectors-open>My sectors</button>
    <button type="button" class="panel-btn sector-map-overlay-close" data-sector-map-close aria-label="Close">Close</button>
  </div>`;

export const createSectorMapOverlay = (deps: SectorMapOverlayDeps) => {
  let el: HTMLDivElement | undefined;
  let rows: SectorListRow[] = [];
  let selectedKey = "";
  // Each open() gets a number; a load that finishes after a close or a newer open is dropped.
  let openSeq = 0;
  const now = deps.now ?? Date.now;

  const close = (): void => {
    openSeq += 1;
    if (el) resetSectorMapView(el);
    el?.remove();
    el = undefined;
  };

  const mountEl = (): HTMLDivElement => {
    if (el) return el;
    const created = document.createElement("div");
    created.id = SECTOR_MAP_OVERLAY_ID;
    created.className = "sector-map-overlay";
    created.setAttribute("role", "dialog");
    created.setAttribute("aria-modal", "true");
    created.setAttribute("aria-label", "Sector Map");
    created.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      // Leaving for another sector, funding or "My sectors": the map steps aside for what follows.
      // An open sector's button stays: entering reloads the page, and a failed entry shows its error on this card.
      const action = event.target.closest("[data-sector-map-close], [data-hosted-sectors-open], [data-sector-land], [data-hosted-sectors-enter], [data-hosted-sectors-leave]");
      if (action && !action.matches("[data-sector-enter-open]")) close();
    });
    document.body.appendChild(created);
    el = created;
    return created;
  };

  const render = (): void => {
    if (!el) return;
    const canFund = deps.canFund();
    const star = canFund ? starOfKey(selectedKey) : undefined;
    const selected = selectedSectorRow(rows, selectedKey);
    const layer = { rows, selectedKey: star !== undefined ? selectedKey : selected?.key ?? "", canFund, fundProminent: false };
    const hereKey = rows.find((row) => row.here)?.key ?? "";
    const cardHtml = star !== undefined ? unclaimedStarCardHtml(star, hereKey) : selected ? sectorCardHtml(selected, now()) : "";
    el.innerHTML = `${headerHtml()}${sectorMapHtml({ ...layer, cardHtml, view: sectorMapViewFor(el, rows), boxPx: sectorMapBoxPxFor(el), marginPercent: sectorMapMarginFor(el) })}`;
    bindSectorMap(el, { layer, onSelect: (key) => { selectedKey = key; render(); }, storage: deps.storage ?? safeSessionStorage(), now });
  };

  const open = async (): Promise<void> => {
    const seq = ++openSeq;
    mountEl().innerHTML = `${headerHtml()}<p class="respawn-summary sector-map-loading" role="status">Loading sectors…</p>`;
    const loaded = await deps.loadRows().catch(() => [] as SectorListRow[]);
    if (seq !== openSeq) return;
    if (!sectorMapShown(loaded, deps.canFund())) {
      close();
      deps.openHostedList();
      return;
    }
    rows = loaded;
    selectedKey = "";
    if (el) resetSectorMapView(el);
    render();
  };

  return { open, close, isOpen: (): boolean => el !== undefined };
};

/** Binds every Sectors button ([data-sector-map-open]) to the map. Web with hosted sectors only. */
export const mountSectorMapOverlay = (deps: SectorMapOverlayDeps): void => {
  const overlay = createSectorMapOverlay(deps);
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-sector-map-open]")) void overlay.open();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.isOpen()) overlay.close();
  });
};
