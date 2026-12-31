// Taps on the HUD's "go fix it" pointers, wherever they are drawn (tile bar, town screen, Build lists):
//   - short of coin, "Manufactory +10 each" goes to the map and opens the town that can take one
//     (client-hud-v2-manufactory-pointer.ts);
//   - short of a FOOD slot, "Farm Plot in <town> ›" opens the nearest town that can take one, with Farm Plot
//     picked (client-hud-v2-farm-plot-pointer.ts);
//   - short of a CRYSTAL, TITANIUM or UMBRITE slot, "Aether Condenser in <town> ›" does the same with the building
//     that supplies it (client-hud-v2-slot-supplier-pointer.ts).
//   - a commissioned Survey Sweep opens your Aether Tower's Aether list (client-hud-v2-sweep-pointer.ts).
// All close an open screen first, so the map is what the player lands on.
import { type HudV2Deps, screen } from "./client-hud-v2-context.js";
import { FARM_PLOT_POINTER_ACTION, farmPlotPointerClick } from "./client-hud-v2-farm-plot-pointer.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";
import { manufactoryPointerClick } from "./client-hud-v2-manufactory-pointer.js";
import { closeScreen } from "./client-hud-v2-screens.js";
import { sweepPointerClick } from "./client-hud-v2-sweep-pointer.js";
import { showDockPanel } from "./client-hud-v2-tile-dock.js";
import { slotSupplierPointerClick } from "./client-hud-v2-slot-supplier-pointer.js";
import { openTownAt } from "./client-hud-v2-town-runtime.js";

/**
 * The alert card floats over an open screen, and its Center moved the map underneath unseen (fast playtest run 3,
 * pt-predator, on Ranks). Centring closes the screen; an alert that opens a panel instead keeps its own way.
 */
export const installAlertCenterToMap = (deps: HudV2Deps, button: HTMLElement | null = document.getElementById("capture-goto")): void => {
  button?.addEventListener("click", () => {
    if (button.dataset.feedFocusX !== undefined && screen.id) closeScreen(deps, { toMap: true });
  }, { capture: true }); // before the centring handler, which may clear the button's tile
};

/** Handles a pointer tap; true when `target` was one. */
export const hudPointerClick = (deps: HudV2Deps, target: Element): boolean => {
  const toMap = (): void => {
    if (screen.id) closeScreen(deps, { toMap: true });
  };
  return sweepPointerClick(target, (x, y) => { toMap(); focusTileAndOpenMenu(deps, x, y); showDockPanel("aether"); deps.renderHud(); }) ||
    manufactoryPointerClick(target, (x, y) => { toMap(); focusTileAndOpenMenu(deps, x, y); deps.renderHud(); }) ||
    farmPlotPointerClick(target, (x, y) => { toMap(); openTownAt(deps, x, y, FARM_PLOT_POINTER_ACTION); deps.renderHud(); }) ||
    slotSupplierPointerClick(target, (x, y, actionId) => { toMap(); openTownAt(deps, x, y, actionId); deps.renderHud(); });
};
