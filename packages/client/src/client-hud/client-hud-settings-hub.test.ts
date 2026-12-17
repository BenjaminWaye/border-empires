import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));

import { settingsAccountPageHtml, settingsHubHtml } from "./client-hud-settings-panel.js";

const hubState = { meName: "Ada", authUserLabel: "ada", authReady: true, authSessionReady: true, mapRevealEligible: false, authIsGuest: false };

describe("Settings hub", () => {
  // Regression: a guest read "Signed in as House Noname 40" with nothing saying Log Out would lose the empire.
  it("tells a guest their progress isn't saved and offers to save it", () => {
    const html = settingsHubHtml({ ...hubState, authIsGuest: true });
    expect(html).toContain("<strong>Guest</strong> · lost if you log out");
    expect(html).toContain("data-settings-guest-save");
    expect(html).not.toContain("Signed in as");
  });

  it("waits for a live session before offering a guest the save button", () => {
    expect(settingsHubHtml({ ...hubState, authIsGuest: true, authSessionReady: false })).not.toContain("data-settings-guest-save");
  });

  it("keeps the plain signed-in line for a saved account", () => {
    const html = settingsHubHtml(hubState);
    expect(html).toContain("Signed in as Ada.");
    expect(html).not.toContain("data-settings-guest-save");
  });

  // Regression: invites were buried on the Gameplay page between sound and the renderer.
  it("offers Invite friends on the hub once a session exists", () => {
    expect(settingsHubHtml(hubState)).toContain("data-rally-link-open");
    expect(settingsHubHtml({ ...hubState, authSessionReady: false })).not.toContain("data-rally-link-open");
  });

  it("keeps Log Out last, in its own footer", () => {
    const html = settingsHubHtml(hubState);
    const footer = html.indexOf("settings-hub-footer");
    for (const marker of ['data-settings-nav="credits"', "data-photo-mode-toggle", "data-rally-link-open", "discord-join-btn"]) {
      expect(html.indexOf(marker)).toBeGreaterThan(-1);
      expect(footer).toBeGreaterThan(html.lastIndexOf(marker));
    }
    expect(html.indexOf("data-auth-logout")).toBeGreaterThan(footer);
  });

  // Regression: new hub buttons pushed Log Out below the fold of the fixed-height dialog.
  it("pins the Log Out footer to the bottom of the scrolling panel", () => {
    const css = readFileSync(fileURLToPath(new URL("./client-settings-hub-style.css", import.meta.url)), "utf8");
    const rule = /\.settings-hub-footer\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/bottom:\s*0;/); // a negative offset clips the footer below the visible edge
    expect(rule).toMatch(/background:/);
  });
});

describe("Settings > Account", () => {
  // Regression: Delete account sat directly under Edit Name with the same styling.
  it("puts Delete account in a separate danger card after everything else", () => {
    const html = settingsAccountPageHtml({
      meName: "Ada", authUserLabel: "", me: "p1", playerColors: new Map(), authSessionReady: true, playerCosmetics: new Map(), ownedCosmetics: []
    } as unknown as Parameters<typeof settingsAccountPageHtml>[0]);
    const danger = html.indexOf("settings-danger-zone");
    expect(danger).toBeGreaterThan(html.indexOf("data-settings-edit-profile"));
    expect(html.indexOf("data-account-delete")).toBeGreaterThan(danger);
    expect(html).toContain("settings-danger-btn");
  });
});
