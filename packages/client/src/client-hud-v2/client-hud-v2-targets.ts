// What a `data-hud-v2-open` value opens, and which nav bubble each screen lights.

import type { HudV2Deps, HudV2ScreenId } from "./client-hud-v2-context.js";

/** HUD targets that open a screen; the same names light the nav bubble while it is open. */
export const SCREEN_TARGETS: Readonly<Record<string, HudV2ScreenId>> = {
  manifest: "manifest",
  afc: "afc",
  diplomacy: "diplomacy",
  ranks: "ranks",
  towns: "towns",
  regiments: "regiments",
  chronicle: "chronicle"
};

/** HUD targets that open a side panel rather than a screen. */
export const SIDE_PANEL_TARGETS: Readonly<Record<string, NonNullable<HudV2Deps["state"]["activePanel"]>>> = { manpower: "manpower", settings: "settings" };
