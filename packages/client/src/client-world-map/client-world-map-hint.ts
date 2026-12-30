// A nudge to the world map when the player tries to zoom out past the limit. First-15 r4 (pt-explorer): he
// zoomed out as far as it goes looking for the whole world, saw "a thin island of colour in a sea of fog", and
// never found the world map (a touch tap on the corner minimap, or World inside the phone's map overview). The hint
// appears only at that moment, so it costs the HUD nothing the rest of the time: a short line with a button,
// gone after a few seconds, and not again for a while. It is a DOM element over the map, so the 2D and true-3D
// renderers get the same hint.
import { noticeModalOpen } from "../client-notice-gate/client-notice-gate.js";
import { openWorldMap } from "./client-world-map.js";

export const WORLD_MAP_HINT_ID = "world-map-hint";
/** How long the hint stays up: at 6 s it went as the player reached for it, twice, and the tap hit the map (fast playtest run 7, pt-explorer). */
export const WORLD_MAP_HINT_MS = 15_000;
/** After showing, further zoom-outs at the limit stay quiet this long. */
export const WORLD_MAP_HINT_COOLDOWN_MS = 90_000;

/** Counters for the hint's paths, so a hint that never fires shows up in the debug bundle. */
export const worldMapHintDiagnostics = { shown: 0, cooledDown: 0, coveredCard: 0 };

let lastShownAt = -Infinity;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** A zoom-out was asked for while the map was already at `minZoom`: whether that should bring up the hint. */
export const zoomOutHitsLimit = (zoomBefore: number, wantsOut: boolean, minZoom: number): boolean => wantsOut && zoomBefore <= minZoom;

const hide = (): void => {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = undefined;
  document.getElementById(WORLD_MAP_HINT_ID)?.remove();
};

/** Cards the hint would lie on top of (fast playtest run 13: up to four boxes at once, partly over each other). */
const COVERED_CARD_IDS = ["scout-report-card", "placement-overlay"] as const;
const wouldCoverCard = (): boolean =>
  noticeModalOpen(document) || COVERED_CARD_IDS.some((id) => {
    const el = document.getElementById(id);
    return el !== null && el.style.display !== "none";
  });

/** Shows the hint unless it was shown within the cooldown, or another card is up (it then waits for the next zoom-out). */
export const showWorldMapHint = (nowMs = Date.now()): void => {
  if (typeof document === "undefined") return;
  if (nowMs - lastShownAt < WORLD_MAP_HINT_COOLDOWN_MS) {
    worldMapHintDiagnostics.cooledDown += 1;
    return;
  }
  if (wouldCoverCard()) {
    worldMapHintDiagnostics.coveredCard += 1;
    return;
  }
  lastShownAt = nowMs;
  worldMapHintDiagnostics.shown += 1;
  hide();
  const el = document.createElement("div");
  el.id = WORLD_MAP_HINT_ID;
  el.className = "world-map-nudge";
  el.setAttribute("role", "status");
  el.innerHTML = `<span>Zoomed out all the way</span><button type="button" class="world-map-nudge-btn" data-world-map-hint-open>See the whole world</button>`;
  // Anywhere on the pill, not only its button.
  el.addEventListener("click", () => {
    hide();
    openWorldMap();
  });
  document.body.appendChild(el);
  hideTimer = setTimeout(hide, WORLD_MAP_HINT_MS);
};

/** Call on a zoom gesture: shows the hint when it pushed against the zoom-out limit, and puts it away on zooming back in. */
export const noteZoomOutAttempt = (zoomBefore: number, wantsOut: boolean, minZoom: number, nowMs = Date.now()): void => {
  if (zoomOutHitsLimit(zoomBefore, wantsOut, minZoom)) showWorldMapHint(nowMs);
  else if (zoomBefore > minZoom && !wantsOut && typeof document !== "undefined") hide();
};

/** Test helper. */
export const resetWorldMapHintForTests = (): void => {
  hide();
  lastShownAt = -Infinity;
  worldMapHintDiagnostics.shown = 0;
  worldMapHintDiagnostics.cooledDown = 0;
  worldMapHintDiagnostics.coveredCard = 0;
};
