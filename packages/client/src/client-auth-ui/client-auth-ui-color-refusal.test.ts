// @vitest-environment happy-dom
// First-15 playtest round 2 (pt-oldphone): "Enter the map" was refused with "Too close to House Gildmoor's colour.
// Try: #926d92", and that line stayed under the setup screen after the player had picked the suggested colour.
import { describe, expect, it } from "vitest";
import { applyProfileSaveRejection } from "../client-profile-edit-outcome/client-profile-edit-outcome.js";
import { syncAuthPanelState } from "./client-auth-ui.js";

const setup = () => {
  const state = {
    profileSetupRequired: true, suggestedColors: [] as string[], me: "me", playerColors: new Map<string, string>(), playerNames: new Map<string, string>(),
    authError: "", pendingDisplayNameChange: "", pendingColorChange: ""
  };
  const authStatusEl = document.createElement("div");
  const authProfileColorEl = document.createElement("input");
  authProfileColorEl.value = "#8a2be2";
  const deps = {
    authEmailLinkSentTo: "", authPanelEl: document.createElement("div"), authEmailSentAddressEl: document.createElement("div"),
    authProfileColorEl, authColorPresetButtons: [] as HTMLButtonElement[], authColorClashEl: document.createElement("div"), authStatusEl
  };
  const setAuthStatus = (message: string, tone: "normal" | "error" = "normal"): void => {
    state.authError = tone === "error" ? message : "";
    authStatusEl.textContent = message;
    authStatusEl.dataset.tone = tone;
  };
  applyProfileSaveRejection(
    { state, authProfileColorEl, setAuthStatus, syncAuthOverlay: () => undefined, pushFeed: () => undefined },
    "COLOR_TAKEN",
    { message: "Too close to House Gildmoor's colour.", suggestion: "#926d92" }
  );
  return { state, deps, authStatusEl, authProfileColorEl };
};

describe("a refused colour's status line on the setup screen", () => {
  it("stays while the refused colour is still picked", () => {
    const { state, deps, authStatusEl } = setup();
    syncAuthPanelState(state, deps);
    expect(authStatusEl.textContent).toBe("Too close to House Gildmoor's colour. Try: #926d92");
  });

  it("clears once the player picks another colour", () => {
    const { state, deps, authStatusEl, authProfileColorEl } = setup();
    authProfileColorEl.value = "#926d92";
    syncAuthPanelState(state, deps);
    expect(authStatusEl.textContent).toBe("");
    expect(state.authError).toBe("");
  });
});
