// Entering an open sector from the Sector Map or the sector list: its buttons
// carry the sector's id and address ([data-sector-enter-open], [data-sector-ws],
// openEntryAttrs). No ticket and no call to the hosting service: the address
// is checked again and stored, and the page reloads onto that server
// (enterOpenSector). A Land here button writes its note first, in its own
// click handler (client-sector-map-html.ts), before this listener runs.
import { enterOpenSector, type StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";

export type OpenSectorEntryDeps = {
  storage: StorageLike | undefined;
  pageIsLocal: boolean;
  navigate: (path: string) => void;
};

/** Handles one click; true when it entered (or tried to enter) an open sector. */
export const handleOpenSectorEntryClick = (target: EventTarget | null, deps: OpenSectorEntryDeps): boolean => {
  if (!(target instanceof Element)) return false;
  const button = target.closest<HTMLElement>("[data-sector-enter-open]");
  if (!button) return false;
  const sectorId = button.dataset.sectorEnterOpen ?? "";
  const wsUrl = button.dataset.sectorWs ?? "";
  return enterOpenSector({ sectorId, wsUrl }, deps);
};

export const mountOpenSectorEntry = (deps: OpenSectorEntryDeps): void => {
  document.addEventListener("click", (event) => {
    handleOpenSectorEntryClick(event.target, deps);
  });
};
