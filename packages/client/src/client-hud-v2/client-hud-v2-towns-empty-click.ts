// Taps on the Towns screen's no-town step (client-town-list/client-town-empty-step.ts). A town opens its own tile
// menu, which does Expand To and Garrison. Explore points at unexplored ground, which is not in state.tiles, so
// the tile-menu path would do nothing: it goes through the map tap itself (handleTileSelection), which starts a
// scout flight plan there with an active AFC, or opens the unexplored ground's menu (client-unexplored-tile-menu.ts).
import { focusCamera, screenCentre, type HudV2Deps } from "./client-hud-v2-context.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";

const coords = (value: string | undefined): { x: number; y: number } | undefined => {
  const [x, y] = (value ?? "").split(",").map(Number);
  return x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) ? undefined : { x, y };
};

/** True when `target` was the no-town step's button. `closeList` closes the Towns screen to the map. */
export const emptyTownsClick = (
  deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY" | "requestViewRefresh" | "actionFlow">,
  target: Element,
  closeList: () => void
): boolean => {
  const town = target.closest<HTMLElement>("[data-v2-towns-next]");
  if (town) {
    const at = coords(town.dataset.v2TownsNext);
    if (!at) return true;
    closeList();
    focusTileAndOpenMenu(deps, at.x, at.y);
    return true;
  }
  const explore = target.closest<HTMLElement>("[data-v2-towns-explore]");
  if (!explore) return false;
  const at = coords(explore.dataset.v2TownsExplore);
  if (!at) return true;
  closeList();
  focusCamera(deps, at.x, at.y);
  const centre = screenCentre();
  deps.actionFlow.handleTileSelection?.(deps.wrapX(at.x), deps.wrapY(at.y), centre.x, centre.y);
  return true;
};
