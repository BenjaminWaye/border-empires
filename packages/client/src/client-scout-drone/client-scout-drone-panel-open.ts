// One rule for "a panel is over the map", shared by the scout drone's dock, pill and report card. They live on
// <body> while panels sit inside #hud's own stacking context, so no z-index can put a panel over them: they step
// aside instead. Read from state, not the DOM: the HUD draws the drone before it shows or hides #side-panel.
import type { ClientState } from "../client-state/client-state.js";
import { screen as hudV2Screen } from "../client-hud-v2/client-hud-v2-context.js";
import { openSheetCount } from "../client-hud-v2/client-hud-v2-sheet.js";

/** A HUD screen, side panel or sheet is open: the drone's dock, pill and report card stay off it. */
export const hudPanelOpen = (state: Pick<ClientState, "activePanel">): boolean =>
  hudV2Screen.id !== null || state.activePanel !== null || openSheetCount() > 0;
