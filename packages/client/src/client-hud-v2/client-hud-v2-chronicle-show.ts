// "Show" on a Chronicle row: look at where it happened. The camera centres on the place and rings it (the map guide's
// ring markers, drawn by both renderers: client-map-guide-overlays-2d.ts and client-map-3d-map-guide-overlay.ts).
// On a phone the Chronicle sheet steps aside for a one-line bar naming the event, with a way back
// (client-hud-v2-compact-screens.css).
//
// It used to open the tile's action sheet instead (playtest 2026-11-28). On a phone that was a list of every order the
// tile takes, not the event, and where the tile was not loaded (fog), nothing visible happened at all.
import type { ScoutFindingTile } from "@border-empires/shared";
import { showScoutFindingHighlight } from "../client-scout-drone/client-scout-finding-highlight.js";
import { focusCamera, screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { CHRONICLE_VIEWER_BAR_HTML, forgetChronicleStop } from "./client-hud-v2-chronicle-viewer.js";

/** Body class while a row is being shown. Its hud-v2-screen- prefix clears it when the screen changes. */
export const CHRONICLE_SHOWING_CLASS = "hud-v2-screen-chronicle-showing";

/** On a phone the ring stays while the player looks (the bar is up); going back or closing the Chronicle clears it. */
export const CHRONICLE_SHOW_RING_MS = 10 * 60_000;

/** The bar standing in for the phone Chronicle while a row is shown, with its arrows (client-hud-v2-chronicle-viewer.ts). */
export const CHRONICLE_SHOWING_BAR_HTML = CHRONICLE_VIEWER_BAR_HTML;

/** The event's own words from its row (a timeline or an Ahead row), for the bar. */
export const chronicleRowLabel = (from: Element): string => {
  const ahead = from.closest(".v2c-ahead-row")?.querySelector(".v2c-ahead-text")?.textContent?.trim();
  if (ahead) return ahead;
  const row = from.closest(".v2c-row");
  const what = row?.querySelector(".v2c-what")?.textContent?.trim() ?? "";
  const where = row?.querySelector(".v2c-where")?.textContent?.trim() ?? "";
  return [what, where].filter(Boolean).join(" ") || "On the map";
};

/**
 * Centres and rings `tiles` (the first is the focus) and, on a phone, swaps the Chronicle for the bar.
 * `ring: false` is for a rough area (a survey clue), where ringing one tile would point at the wrong place.
 */
export const showChronicleOnMap = (
  deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY" | "requestViewRefresh">,
  tiles: readonly ScoutFindingTile[],
  label: string,
  doc: Document = document,
  ring = true
): void => {
  const first = tiles[0];
  if (!first) return;
  // On a phone the Chronicle steps aside for the bar (set first, so the camera measures the bar, not the sheet, and
  // frames the tile between the top bar and the bar: no tile sheet opens). The desktop drawer sits beside the map.
  const phone = doc.body.classList.contains("hud-v2-compact");
  const what = doc.querySelector("#v2c-showing .v2c-showing-what");
  if (what) what.textContent = label;
  if (phone) doc.body.classList.add(CHRONICLE_SHOWING_CLASS);
  focusCamera(deps, first.x, first.y, phone ? { noTileSheet: true } : undefined);
  // Desktop has no bar to go back from: the usual short ring.
  if (ring) showScoutFindingHighlight(deps.state, tiles, Date.now(), phone ? CHRONICLE_SHOW_RING_MS : undefined);
  else deps.state.scoutFindingHighlight = undefined;
  if (phone) doc.querySelector<HTMLElement>("#v2c-showing [data-v2-chronicle-back]")?.focus({ preventScroll: true });
};

/** True while a row is shown on a phone. */
export const isShowingChronicleRow = (doc: Document = document): boolean => doc.body.classList.contains(CHRONICLE_SHOWING_CLASS);

/** Back to the list: the Chronicle returns where it was scrolled, and the ring goes. True when a row was being shown. */
export const backToChronicle = (state: Pick<HudV2Deps["state"], "scoutFindingHighlight">, doc: Document = document): boolean => {
  if (!doc.body.classList.contains(CHRONICLE_SHOWING_CLASS)) return false;
  forgetChronicleStop();
  doc.body.classList.remove(CHRONICLE_SHOWING_CLASS);
  state.scoutFindingHighlight = undefined;
  return true;
};

/** Show on a timeline row: the place, not the tile's orders (tapping the ringed tile still opens those). True when handled. */
export const chronicleRowShowClick = (
  deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY" | "requestViewRefresh" | "renderHud">,
  target: Element,
  rerender: () => void
): boolean => {
  const show = target.closest<HTMLElement>("[data-v2-chronicle-show]");
  if (!show) return false;
  const x = Number(show.dataset.x);
  const y = Number(show.dataset.y);
  screen.chronicleSelectedId = show.dataset.v2ChronicleShow;
  if (Number.isFinite(x) && Number.isFinite(y)) showChronicleOnMap(deps, [{ x, y }], chronicleRowLabel(show));
  rerender();
  deps.renderHud();
  return true;
};
