// Switching sector in game (docs/sector-map-plan.md §6): zooming out of Space
// View opens the Sector Map over the game (client-sector-map-entry.ts; Dukes
// only, owner 2026-12-07). It is Space View's galaxy map too (owner,
// 2026-12-11): opened from there it draws the Court and every Planet, and
// pressing either closes it onto Space View's Court panel or that system. The
// sector this page is on is marked "You are here";
// any other sector's card offers Land here, which reloads onto that server (the
// House left behind stays, §6.2). It opens with this page's sector alone too:
// the grey stars are the choice. Without this page's sector (its board did not
// load) there is nothing to centre on, so "My sectors" opens instead, unless
// Space View opened it: its Court and Planets are still a map. The map links
// to "My sectors" too.
import { safeSessionStorage, type StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { sectorCardHtml, unclaimedStarCardHtml } from "./client-sector-map-card.js";
import { bindSectorMap, resetSectorMapView, sectorMapHtml, sectorMapBoxPxFor, sectorMapMarginFor, sectorMapViewFor } from "./client-sector-map-html.js";
import { sectorMapShown, selectedSectorRow } from "./client-sector-map-model.js";
import { starOfKey } from "./client-sector-map-stars.js";
import { registerSectorMapOpener } from "./client-sector-map-entry.js";
import type { SectorMapCourt } from "./client-sector-map-court.js";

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
  // Given when Space View opened the map: its Court and Planets.
  let court: SectorMapCourt | undefined;
  // What to show when the map cannot: "My sectors", unless the opener says otherwise.
  let unavailable: (() => void) | undefined;

  // Told when the map closes, whichever way (Space View re-arms its zoom out on it).
  let onClosed: (() => void) | undefined;
  // Drawn (not loading), and whether a press is down: a status redraw waits for the press to end.
  let drawn = false;
  let pressed = false;
  let redrawOnRelease = false;
  const close = (): void => {
    openSeq += 1;
    drawn = false;
    if (el) resetSectorMapView(el);
    el?.remove();
    el = undefined;
    const closed = onClosed;
    onClosed = undefined;
    closed?.();
  };

  const mountEl = (): HTMLDivElement => {
    if (el) return el;
    const created = document.createElement("div");
    created.id = SECTOR_MAP_OVERLAY_ID;
    created.className = "sector-map-overlay";
    created.setAttribute("role", "dialog");
    created.setAttribute("aria-modal", "true");
    created.setAttribute("aria-label", "Sector Map");
    created.addEventListener("pointerdown", () => { pressed = true; }, true);
    created.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const opener = court;
      const planet = event.target.closest<HTMLElement>("[data-sector-map-planet]")?.dataset.sectorMapPlanet;
      if (opener && (planet !== undefined || event.target.closest("[data-sector-map-court]"))) {
        close();
        if (planet !== undefined) opener.onSelectPlanet(planet);
        else opener.onSelectCourt();
        return;
      }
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
    // From Space View it opens on the whole galaxy, as the Court map did; otherwise on this page's sector.
    // No "Fund a new sector" marker in game: the grey stars are the choice (owner, 2026-12-11).
    const layer = {
      rows,
      selectedKey: star !== undefined ? selectedKey : selected?.key ?? "",
      canFund,
      fundProminent: false,
      fundMarker: false,
      court: court !== undefined,
      planets: court?.planets() ?? [],
      ...(court?.status ? { courtStatus: court.status() } : {})
    };
    const hereKey = rows.find((row) => row.here)?.key ?? "";
    const cardHtml = star !== undefined ? unclaimedStarCardHtml(star, hereKey) : selected ? sectorCardHtml(selected, now()) : "";
    el.innerHTML = `${headerHtml()}${sectorMapHtml({ ...layer, cardHtml, view: court ? sectorMapViewFor(el) : sectorMapViewFor(el, rows, false, true), boxPx: sectorMapBoxPxFor(el), marginPercent: sectorMapMarginFor(el) })}`;
    bindSectorMap(el, { layer, onSelect: (key) => { selectedKey = key; render(); }, storage: deps.storage ?? safeSessionStorage(), now });
  };

  const open = async (): Promise<void> => {
    const seq = ++openSeq;
    mountEl().innerHTML = `${headerHtml()}<p class="respawn-summary sector-map-loading" role="status">Loading sectors…</p>`;
    const loaded = await deps.loadRows().catch(() => [] as SectorListRow[]);
    if (seq !== openSeq) return;
    if (!sectorMapShown(loaded, true) && !court) {
      close();
      (unavailable ?? deps.openHostedList)();
      return;
    }
    rows = loaded;
    selectedKey = "";
    if (el) resetSectorMapView(el);
    drawn = true;
    render();
  };

  // Space View's status changed: redraw its Court layer, but never under a drag or before the map has loaded.
  const refresh = (): void => {
    if (!court || !drawn) return;
    if (pressed) redrawOnRelease = true;
    else render();
  };
  const release = (): void => {
    pressed = false;
    if (!redrawOnRelease) return;
    redrawOnRelease = false;
    refresh();
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  return {
    open: (onClose?: () => void, fromSpaceView?: SectorMapCourt, onUnavailable?: () => void): Promise<void> => {
      onClosed = onClose;
      court = fromSpaceView;
      unavailable = onUnavailable;
      return open();
    },
    close,
    refresh,
    isOpen: (): boolean => el !== undefined
  };
};

/** Makes the Sector Map openable from Space View (client-sector-map-entry.ts). Web with hosted sectors only. */
export const mountSectorMapOverlay = (deps: SectorMapOverlayDeps): void => {
  const overlay = createSectorMapOverlay(deps);
  registerSectorMapOpener((onClose, court, onUnavailable) => {
    if (overlay.isOpen()) return true;
    // Not over "My sectors": the map falls back to it, and a scroll over it must not loop back here. The
    // caller is told, so Space View shows its own map instead of waiting for one that never opens.
    if (document.querySelector("[data-hosted-sectors-close]")) return false;
    void overlay.open(onClose, court, onUnavailable);
    return true;
  }, () => overlay.close(), () => overlay.refresh());
  // Captured first, so Escape closes only the map, not a Space View panel under it.
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !overlay.isOpen()) return;
    event.stopImmediatePropagation();
    overlay.close();
  }, true);
};
