// Taps on the HUD's "go fix it" pointers, wherever they are drawn (tile bar, town screen, Build lists):
//   - short of coin, "Manufactory +10 each" goes to the map and opens the town that can take one
//     (client-hud-v2-manufactory-pointer.ts);
//   - short of a FOOD slot, "Farm Plot in <town> ›" opens the nearest town that can take one, with Farm Plot
//     picked (client-hud-v2-farm-plot-pointer.ts).
// Both close an open screen first, so the map is what the player lands on.
import { type HudV2Deps, screen } from "./client-hud-v2-context.js";
import { FARM_PLOT_POINTER_ACTION, farmPlotPointerClick } from "./client-hud-v2-farm-plot-pointer.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";
import { manufactoryPointerClick } from "./client-hud-v2-manufactory-pointer.js";
import { closeScreen } from "./client-hud-v2-screens.js";
import { openTownAt } from "./client-hud-v2-town-runtime.js";

/** Handles a pointer tap; true when `target` was one. */
export const hudPointerClick = (deps: HudV2Deps, target: Element): boolean => {
  const toMap = (): void => {
    if (screen.id) closeScreen(deps, { toMap: true });
  };
  return manufactoryPointerClick(target, (x, y) => { toMap(); focusTileAndOpenMenu(deps, x, y); deps.renderHud(); }) ||
    farmPlotPointerClick(target, (x, y) => { toMap(); openTownAt(deps, x, y, FARM_PLOT_POINTER_ACTION); deps.renderHud(); });
};
