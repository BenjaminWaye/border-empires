import { NEW_PLAYER_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { loadedAutoSettleState } from "../client-auto-settle-prompt/client-auto-settle-prefs.js";
import { settingsGameplayPageHtml, settingsHubHtml } from "./client-hud-settings-panel.js";

const gameplayState = {
  authSessionReady: true,
  authEmail: "ada@example.com",
  autoSettle: loadedAutoSettleState({ ...NEW_PLAYER_AUTO_SETTLE_PREFS, answered: true, towns: true }),
  photoModeActive: false
};

describe("Settings > Gameplay", () => {
  it("no longer offers the Siege Tower Aim dropdown", () => {
    const html = settingsGameplayPageHtml(gameplayState);
    expect(html).not.toContain("data-siege-tower-rotation-mode");
    expect(html).not.toContain("Siege Tower Aim");
    expect(html).not.toContain("<select");
  });

  it("leaves invites and sector switching to the hub", () => {
    expect(settingsGameplayPageHtml(gameplayState)).not.toContain("data-sector-map-open");
    expect(settingsGameplayPageHtml(gameplayState)).not.toContain("data-rally-link-open");
  });

  it("has no Sectors button in the hub: the Sector Map is Space View zoomed out, Dukes only (owner, 2026-12-07)", () => {
    const hub = settingsHubHtml({ meName: "Ada", authUserLabel: "", authReady: true, mapRevealEligible: false, authSessionReady: true, authIsGuest: false });
    expect(hub).not.toContain("data-sector-map-open");
    expect(hub).not.toContain(">Sectors<");
  });

  it("uses the custom toggle and slider for every checkbox and range", () => {
    const html = settingsGameplayPageHtml(gameplayState);
    const checkboxes = html.match(/<input type="checkbox"[^>]*>/g) ?? [];
    const ranges = html.match(/<input type="range"[^>]*>/g) ?? [];
    expect(checkboxes.length).toBeGreaterThanOrEqual(5); // music, hints, 3 auto-garrison categories
    for (const box of checkboxes) expect(box).toContain('class="settings-toggle-input"');
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toContain('class="settings-slider"');
    expect(html).toContain('data-settings-auto-settle="towns" checked');
  });

  it("offers Enter Photo Mode with the Ctrl+P shortcut, and Exit once active", () => {
    expect(settingsGameplayPageHtml(gameplayState)).toContain("data-photo-mode-toggle>Enter Photo Mode");
    expect(settingsGameplayPageHtml(gameplayState)).toContain("<kbd>Ctrl</kbd>+<kbd>P</kbd>");
    expect(settingsGameplayPageHtml({ ...gameplayState, photoModeActive: true })).toContain("Exit Photo Mode");
  });
});
