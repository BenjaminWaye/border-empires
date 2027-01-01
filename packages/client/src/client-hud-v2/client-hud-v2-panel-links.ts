// The side panels sit outside #hud-v2, so its click handler never sees a row in one that opens a HUD screen: the
// Manpower panel's Regiments row did nothing (six-player playtest 2026-12-29, pt-predator).

let openTarget: ((target: string) => void) | undefined;

/** Opens a HUD screen from the map's own layers (a town label's regiment count); false before the HUD is up. */
export const openHudTarget = (target: string): boolean => {
  openTarget?.(target);
  return openTarget !== undefined;
};

/** Makes data-hud-v2-open work inside the Manpower panel. Call once. */
export const installPanelLinks = (doc: Document, open: (target: string) => void): void => {
  openTarget = open;
  doc.getElementById("panel-manpower")?.addEventListener("click", (event) => {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-hud-v2-open]") : null;
    if (row?.dataset.hudV2Open) open(row.dataset.hudV2Open);
  });
};
