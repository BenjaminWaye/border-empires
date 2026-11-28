// "Show" on a Chronicle row: look at where it happened. The camera centres on the place and rings it (the map guide's
// ring markers, drawn by both renderers: client-map-guide-overlays-2d.ts and client-map-3d-map-guide-overlay.ts).
// On a phone the Chronicle sheet steps aside for a one-line bar naming the event, with a way back
// (client-hud-v2-compact-screens.css).
//
// It used to open the tile's action sheet instead (playtest 2026-11-28). On a phone that was a list of every order the
// tile takes, not the event, and where the tile was not loaded (fog), nothing visible happened at all.
import type { ScoutFindingTile } from "@border-empires/shared";
import { showScoutFindingHighlight } from "../client-scout-drone/client-scout-finding-highlight.js";
import { CHRONICLE_DRAWER_SELECTOR, focusCamera, type HudV2Deps } from "./client-hud-v2-context.js";

/** Body class while a row is being shown. Its hud-v2-screen- prefix clears it when the screen changes. */
export const CHRONICLE_SHOWING_CLASS = "hud-v2-screen-chronicle-showing";

/** The ring stays while the player looks; it is cleared on the way back to the list. */
export const CHRONICLE_SHOW_RING_MS = 60_000;

/** The bar standing in for the phone Chronicle while a row is shown. Part of the Chronicle's screen skeleton. */
export const CHRONICLE_SHOWING_BAR_HTML =
  `<div class="v2c-showing" id="v2c-showing" role="status"><span class="v2c-showing-what"></span>` +
  `<button type="button" class="v2c-showing-back" data-v2-chronicle-back>◂ Chronicle</button></div>`;

/** The event's own words from its row, for the bar. */
export const chronicleRowLabel = (from: Element): string => {
  const row = from.closest(".v2c-row");
  const what = row?.querySelector(".v2c-what")?.textContent?.trim() ?? "";
  const where = row?.querySelector(".v2c-where")?.textContent?.trim() ?? "";
  return [what, where].filter(Boolean).join(" ") || "On the map";
};

/** Centres and rings `tiles` (the first is the focus) and, on a phone, swaps the Chronicle for the bar. */
export const showChronicleOnMap = (
  deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY" | "requestViewRefresh">,
  tiles: readonly ScoutFindingTile[],
  label: string,
  doc: Document = document
): void => {
  const first = tiles[0];
  if (!first) return;
  // On a phone the Chronicle steps aside: frame for the map above the bar, not above the sheet. The desktop drawer
  // sits beside the map, so it stays.
  const phone = doc.body.classList.contains("hud-v2-compact");
  if (phone) doc.body.classList.add(CHRONICLE_SHOWING_CLASS);
  focusCamera(deps, first.x, first.y, phone ? { ignoreBottomCovers: [CHRONICLE_DRAWER_SELECTOR] } : undefined);
  showScoutFindingHighlight(deps.state, tiles, Date.now(), CHRONICLE_SHOW_RING_MS);
  const what = doc.querySelector("#v2c-showing .v2c-showing-what");
  if (what) what.textContent = label;
};

/** Back to the list: the Chronicle returns where it was scrolled, and the ring goes. True when a row was being shown. */
export const backToChronicle = (state: Pick<HudV2Deps["state"], "scoutFindingHighlight">, doc: Document = document): boolean => {
  if (!doc.body.classList.contains(CHRONICLE_SHOWING_CLASS)) return false;
  doc.body.classList.remove(CHRONICLE_SHOWING_CLASS);
  state.scoutFindingHighlight = undefined;
  return true;
};
