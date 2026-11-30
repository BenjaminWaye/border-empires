// @vitest-environment happy-dom
// UI review 2026-11-30: a player with no colour from INIT started on the fixed #38b000. Once one House held a green,
// the colour step opened on a colour the gateway refuses, with an error before they chose anything. (Provisional INIT
// colours are made free by the gateway: init-color-fields.ts.)
import { afterEach, describe, expect, it } from "vitest";
import { applyServerColorsInUse, colorClashReason, colorsInUseFor } from "../client-color-clash/client-color-clash.js";
import { syncAuthPanelState } from "./client-auth-ui.js";

const GREEN_HOUSE = { playerId: "kettleford", name: "House Kettleford", color: "#38b000" };

const setup = (suggestedColors: string[] = ["#3aa50a", "#1e40af", "#b45309"]) => {
  applyServerColorsInUse({ colorsInUse: { exact: [GREEN_HOUSE.color], empires: [GREEN_HOUSE] } }, true);
  const state = {
    profileSetupRequired: true, suggestedColors, me: "me", playerColors: new Map<string, string>(), playerNames: new Map<string, string>(), authError: ""
  };
  const authProfileColorEl = document.createElement("input");
  authProfileColorEl.value = "#38b000";
  const deps = {
    authEmailLinkSentTo: "", authPanelEl: document.createElement("div"), authEmailSentAddressEl: document.createElement("div"),
    authProfileColorEl, authColorPresetButtons: [] as HTMLButtonElement[], authColorClashEl: document.createElement("div")
  };
  return { state, deps, authProfileColorEl };
};

afterEach(() => applyServerColorsInUse({}, true));

describe("the setup screen's starting colour", () => {
  it("opens on a free colour instead of the shared default when that default is taken", () => {
    const { state, deps, authProfileColorEl } = setup();
    syncAuthPanelState(state, deps);
    expect(authProfileColorEl.value).not.toBe("#38b000");
    expect(colorClashReason(authProfileColorEl.value, colorsInUseFor(state))).toBeUndefined();
    expect(deps.authColorClashEl.hidden).toBe(true);
  });

  it("skips suggested swatches that are themselves too close", () => {
    const { state, deps, authProfileColorEl } = setup(["#3aa50a", "#1e40af"]);
    syncAuthPanelState(state, deps);
    expect(authProfileColorEl.value).toBe("#1e40af");
  });

  it("falls back to the gateway's nearest free colour when no swatch is free", () => {
    const { state, deps, authProfileColorEl } = setup([]);
    syncAuthPanelState(state, deps);
    expect(authProfileColorEl.value).not.toBe("#38b000");
    expect(colorClashReason(authProfileColorEl.value, colorsInUseFor(state))).toBeUndefined();
  });

  it("never overrides a colour the player picked", () => {
    const { state, deps, authProfileColorEl } = setup();
    authProfileColorEl.dataset.picked = "true";
    syncAuthPanelState(state, deps);
    expect(authProfileColorEl.value).toBe("#38b000");
    expect(deps.authColorClashEl.hidden).toBe(false);
  });

  it("keeps the colour INIT gave the player (stored, or made free by the gateway)", () => {
    const { state, deps, authProfileColorEl } = setup();
    state.playerColors.set("me", "#38b000");
    syncAuthPanelState(state, deps);
    expect(authProfileColorEl.value).toBe("#38b000");
    expect(deps.authColorClashEl.hidden).toBe(true);
  });
});
