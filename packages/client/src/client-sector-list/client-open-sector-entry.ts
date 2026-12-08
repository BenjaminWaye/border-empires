// Entering an open sector from the Sector Map or the sector list: its buttons
// carry the sector's id and address ([data-sector-enter-open], [data-sector-ws],
// openEntryAttrs). Under hosting subscriptions (owner, 2026-12-08) entry goes
// through a ticket from the hosting service (enterWithTicket). Otherwise there is
// no ticket: the address is checked again and stored, and the page reloads onto
// that server (enterOpenSector). A Land here button writes its note first, in its own
// click handler (client-sector-map-html.ts), before this listener runs.
import { enterOpenSector, type StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { clearLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";

export const OPEN_SECTOR_ENTRY_ERROR = "Couldn't enter that sector. Try again.";

// Entry fails before any reload (a bad address, or this browser would not keep the session): the player stays
// where they are and is told, and the Land here note goes, so a later page does not land on it.
const showEntryError = (button: HTMLElement): void => {
  const next = button.nextElementSibling;
  if (next instanceof HTMLElement && next.matches("[data-sector-entry-error]")) return;
  const error = document.createElement("p");
  error.className = "sector-entry-error";
  error.setAttribute("role", "alert");
  error.dataset.sectorEntryError = "";
  error.textContent = OPEN_SECTOR_ENTRY_ERROR;
  button.insertAdjacentElement("afterend", error);
};

export type OpenSectorEntryDeps = {
  storage: StorageLike | undefined;
  pageIsLocal: boolean;
  navigate: (path: string) => void;
  /**
   * Under hosting subscriptions an open sector needs a ticket ("My sectors" asks for it). Resolves false when
   * the service still lets anyone land, and the page goes straight to the server as before.
   */
  enterWithTicket?: (sectorId: string) => Promise<boolean>;
};

/** Handles one click; true when it entered an open sector. A refused entry says so beside the button. */
export const handleOpenSectorEntryClick = (target: EventTarget | null, deps: OpenSectorEntryDeps): boolean => {
  if (!(target instanceof Element)) return false;
  const button = target.closest<HTMLElement>("[data-sector-enter-open]");
  if (!button) return false;
  const sectorId = button.dataset.sectorEnterOpen ?? "";
  const wsUrl = button.dataset.sectorWs ?? "";
  if (enterOpenSector({ sectorId, wsUrl }, deps)) return true;
  clearLandIntent(deps.storage);
  showEntryError(button);
  return false;
};

export const mountOpenSectorEntry = (deps: OpenSectorEntryDeps): void => {
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-sector-enter-open]") : null;
    if (button && deps.enterWithTicket) {
      void deps.enterWithTicket(button.dataset.sectorEnterOpen ?? "").then((entered) => {
        if (!entered) handleOpenSectorEntryClick(button, deps);
      });
      return;
    }
    handleOpenSectorEntryClick(event.target, deps);
  });
};
