// One rule for "a panel is over the map", shared by the scout drone's dock, pill and report card. They live on
// <body> while panels sit inside #hud's own stacking context, so no z-index can put a panel over them: they step
// aside instead. Read from state, not the DOM: the HUD draws the drone before it shows or hides #side-panel.
import type { ClientState } from "../client-state/client-state.js";
import { screen as hudV2Screen } from "../client-hud-v2/client-hud-v2-context.js";
import { overMapCardOpen } from "../client-hud-v2/client-hud-v2-over-map.js";
import { isProfileEditOpen } from "../client-profile-edit-open/client-profile-edit-open.js";
import { openSheetCount } from "../client-hud-v2/client-hud-v2-sheet.js";

/**
 * A HUD screen, side panel, sheet, goodbye card, deal screen or the name, colour and crest dialog is open, or Space View has replaced the season map: the drone's dock,
 * pill and report card stay off it. The Explore pill sat over Space View's welcome letter and decree cards
 * (player report 2026-12-11).
 */
export const hudPanelOpen = (state: Pick<ClientState, "activePanel" | "activeScreen">): boolean =>
  state.activeScreen === "space" ||
  hudV2Screen.id !== null || state.activePanel !== null || openSheetCount() > 0 || overMapCardOpen() || isProfileEditOpen();
