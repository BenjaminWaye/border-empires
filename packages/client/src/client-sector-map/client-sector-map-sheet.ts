// The card as a sheet on phones and tablets (UI review 2026-12-05). The sheet
// covers the bottom of the screen, so the map is lifted to centre in the space
// above it (--sector-map-lift, half the sheet's height), and the sheet folds
// down to its title and main button so the map behind it can be used. Whether
// it is folded is kept per host, so a redraw (a new marker picked) keeps it.

/** The width at and below which the card is a bottom sheet (client-sector-map.css). */
export const SECTOR_MAP_SHEET_MEDIA = "(max-width: 900px)";

const folded = new WeakMap<HTMLElement, boolean>();
const lifts = new WeakMap<HTMLElement, number>();

export const isSectorMapSheetFolded = (host: HTMLElement): boolean => folded.get(host) ?? false;

const isSheet = (): boolean => typeof window.matchMedia === "function" && window.matchMedia(SECTOR_MAP_SHEET_MEDIA).matches;

/** How far (pixels) to lift the map so it centres above a sheet `sheetPx` tall; nothing when the card is not a sheet. */
export const sectorMapLiftPx = (sheetPx: number, sheet: boolean): number => (sheet ? Math.max(0, Math.round(sheetPx / 2)) : 0);

/** The fold button, above the card; shown only where the card is a sheet. bindSectorMapSheet sets its state. */
export const SHEET_TOGGLE_HTML = '<button type="button" class="sector-map-sheet-toggle" data-sector-map-sheet-toggle aria-expanded="true">Show less</button>';

/**
 * Binds one render's sheet: applies the last lift before the first paint (so the map does not jump on every
 * redraw), keeps it in step with the sheet's height, and folds or unfolds it. `onLift` redraws the sky.
 */
export const bindSectorMapSheet = (host: HTMLElement, screen: HTMLElement, onLift: () => void): void => {
  const slot = screen.querySelector<HTMLElement>(".sector-map-card-slot");
  if (!slot) return;
  const apply = (lift: number): void => screen.style.setProperty("--sector-map-lift", `${lift}px`);
  apply(lifts.get(host) ?? 0);
  const measure = (): void => {
    const lift = slot.childElementCount > 0 ? sectorMapLiftPx(slot.offsetHeight, isSheet()) : 0;
    if (lift === lifts.get(host)) return;
    lifts.set(host, lift);
    apply(lift);
    onLift();
  };
  const button = slot.querySelector<HTMLElement>("[data-sector-map-sheet-toggle]");
  const show = (isFolded: boolean): void => {
    slot.classList.toggle("is-folded", isFolded);
    button?.setAttribute("aria-expanded", String(!isFolded));
    if (button) button.textContent = isFolded ? "Show more" : "Show less";
  };
  show(isSectorMapSheetFolded(host));
  button?.addEventListener("click", (event) => {
    event.stopPropagation();
    const next = !isSectorMapSheetFolded(host);
    folded.set(host, next);
    show(next);
    measure();
  });
  measure();
  if (typeof ResizeObserver === "undefined") return;
  const observer = new ResizeObserver(() => {
    if (!slot.isConnected) observer.disconnect();
    else measure();
  });
  observer.observe(slot);
};

/** Forgets the host's fold and lift when its map closes. */
export const resetSectorMapSheet = (host: HTMLElement): void => {
  folded.delete(host);
  lifts.delete(host);
};
