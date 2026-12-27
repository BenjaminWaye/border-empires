// Tech requests the new HUD acts on each render: a tech detail asked for from elsewhere opens in the Manifest, and an
// AFC Module that just docked closes the Manifest so its landing plays on the map. The camera already moved to the
// AFC (client-afc-locate.ts), but the full-screen Manifest stayed open over it, so the landing was rarely seen
// (owner report 2026-12-06). It then zooms in on the AFC, so the module is watched all the way down.
import "./client-hud-v2-module-landing.css";
import { isAfcModuleLandingPlaying } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { zoomInOnLanding } from "./client-hud-v2-camera.js";
import { screen } from "./client-hud-v2-context.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openRequestedTechDetail } from "./client-hud-v2-screens.js";

/** On <body> while an unlocked module comes down: the cards floating over the map fade out (client-hud-v2-module-landing.css). */
export const MODULE_LANDING_CLASS = "hud-v2-module-landing";

export const showModuleLanding = (deps: HudV2Deps): void => {
  if (!deps.state.afcModuleLandingFocus) return;
  deps.state.afcModuleLandingFocus = false;
  if (screen.id === "manifest") closeScreen(deps, { toMap: true });
  // Any other screen was opened since: leave it, and the map under it, alone.
  // A duplicate of a captured module docks unseen, and a HUD that was hidden can be late: with nothing to watch, no zoom.
  if (screen.id !== null || !isAfcModuleLandingPlaying(deps.state.afcModuleLandings)) return;
  deps.actionFlow.hideTileActionMenu(); // its sheet would cover the landing on a phone
  document.body.classList.add(MODULE_LANDING_CLASS);
  zoomInOnLanding(deps);
};

export const syncTechRequests = (deps: HudV2Deps): void => {
  showModuleLanding(deps);
  if (document.body.classList.contains(MODULE_LANDING_CLASS) && !isAfcModuleLandingPlaying(deps.state.afcModuleLandings)) document.body.classList.remove(MODULE_LANDING_CLASS);
  openRequestedTechDetail(deps);
};
