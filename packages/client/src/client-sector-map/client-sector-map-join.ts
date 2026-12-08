// The join card's host when the Sector Map is shown (docs/sector-map-plan.md
// §5): the map, with the selected sector's card beside it. The card for this
// page's own sector is the join card exactly as client-join-season-overlay.ts
// builds it (or its waiting view, or the no-landing-site card), so there is one
// copy of the warning and of the land logic; the overlay binds its buttons
// after this paints. Any other sector gets its own card from its board.
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { anySectorOpen, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { sectorCardHtml, unclaimedStarCardHtml } from "./client-sector-map-card.js";
import { bindSectorMap, sectorMapHtml, sectorMapBoxPxFor, sectorMapMarginFor, sectorMapViewFor } from "./client-sector-map-html.js";
import { selectedSectorRow } from "./client-sector-map-model.js";
import { starOfKey } from "./client-sector-map-stars.js";

export type SectorMapJoinInput = {
  overlayEl: HTMLElement;
  rows: readonly SectorListRow[];
  state: { sectorMapSelectedKey: string; joinSeasonWaiting: boolean };
  /** The join card (or waiting view) for this page's sector, as the overlay would draw it alone. */
  hereCardHtml: string;
  canFund: boolean;
  renderHud: () => void;
  storage: StorageLike | undefined;
  now?: () => number;
};

// The overlay's own backdrop is drawn once, behind the whole map.
const BACKDROP_HTML = '<div class="respawn-backdrop" id="join-season-backdrop"></div>';
const withoutBackdrop = (html: string): string => html.replace(/<div class="respawn-backdrop" id="join-season-backdrop"><\/div>/, "");

export const renderSectorMapJoin = (input: SectorMapJoinInput): void => {
  const { overlayEl, rows, state, renderHud } = input;
  const now = input.now ?? Date.now;
  // An unclaimed star stays selected only where funding is offered (the star card's one button funds).
  const star = input.canFund ? starOfKey(state.sectorMapSelectedKey) : undefined;
  const selected = selectedSectorRow(rows, state.sectorMapSelectedKey);
  const hereKey = rows.find((row) => row.here)?.key ?? "";
  const cardHtml = star !== undefined ? unclaimedStarCardHtml(star, hereKey)
    : !selected || selected.here ? withoutBackdrop(input.hereCardHtml) : sectorCardHtml(selected, now(), hereKey);
  const layer = {
    rows,
    selectedKey: star !== undefined ? state.sectorMapSelectedKey : selected?.key ?? "",
    canFund: input.canFund,
    fundProminent: !anySectorOpen(rows) || state.joinSeasonWaiting
  };
  overlayEl.innerHTML = `${BACKDROP_HTML}${sectorMapHtml({ ...layer, cardHtml, view: sectorMapViewFor(overlayEl, rows, input.canFund), boxPx: sectorMapBoxPxFor(overlayEl), marginPercent: sectorMapMarginFor(overlayEl) })}`;
  bindSectorMap(overlayEl, {
    layer,
    onSelect: (key) => {
      state.sectorMapSelectedKey = key;
      renderHud();
    },
    storage: input.storage,
    now
  });
};
