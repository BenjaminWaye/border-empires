// What a HUD screen leaves behind in the state, undone as it closes (client-hud-v2-screens.ts, closeScreen).
import type { ClientState } from "../client-state/client-state.js";
import { setMarchRival } from "../client-regiments/client-regiments-rival.js";
import { backToChronicle } from "./client-hud-v2-chronicle-show.js";

export const leaveScreen = (state: Pick<ClientState, "activePanel"> & Parameters<typeof backToChronicle>[0], id: string): void => {
  if (id === "afc" && state.activePanel === "domains") state.activePanel = null;
  // A row shown from the Chronicle: its ring goes with it.
  if (id === "chronicle") backToChronicle(state);
  // The next visit is about the whole army again, not the House whose page led there.
  if (id === "regiments") setMarchRival(undefined);
};
