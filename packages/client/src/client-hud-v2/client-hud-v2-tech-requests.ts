// Tech requests the new HUD acts on each render: a tech detail asked for from elsewhere opens in the Manifest, and an
// AFC Module that just docked closes the Manifest so its landing plays on the map. The camera already moved to the
// AFC (client-afc-locate.ts), but the full-screen Manifest stayed open over it, so the landing was rarely seen
// (owner report 2026-12-06).
import { screen } from "./client-hud-v2-context.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openRequestedTechDetail } from "./client-hud-v2-screens.js";

export const showModuleLanding = (deps: HudV2Deps): void => {
  if (!deps.state.afcModuleLandingFocus) return;
  deps.state.afcModuleLandingFocus = false;
  if (screen.id === "manifest") closeScreen(deps, { toMap: true });
};

export const syncTechRequests = (deps: HudV2Deps): void => {
  showModuleLanding(deps);
  openRequestedTechDetail(deps);
};
