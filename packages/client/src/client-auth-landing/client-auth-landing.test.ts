// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { hudMarkup } from "../client-dom-markup/client-dom-markup.js";
import { AUTH_LANDING_STEP_KEY, AUTH_TITLE_SHOWING_ATTR, initialAuthLandingStep, mountAuthLanding } from "./client-auth-landing.js";

const mount = (): HTMLElement => {
  document.body.innerHTML = `<div id="hud">${hudMarkup}</div>`;
  const overlayEl = document.querySelector<HTMLElement>("#auth-overlay")!;
  const panelEl = document.querySelector<HTMLElement>(".auth-panel")!;
  mountAuthLanding({ overlayEl, panelEl, animateBackdrop: false });
  return panelEl;
};

describe("auth landing", () => {
  beforeEach(() => localStorage.clear());

  it("opens on the title step with Play now and the pitch", () => {
    const panel = mount();
    expect(panel.dataset.step).toBe("title");
    expect(panel.querySelector(".auth-landing-title")?.textContent).toBe("Border Empires");
    expect(panel.querySelector("#auth-play-now")).not.toBeNull();
    expect(panel.querySelector("#auth-show-signin")).not.toBeNull();
  });

  it("switches to the provider list and back, remembering the choice", () => {
    const panel = mount();
    panel.querySelector<HTMLButtonElement>("#auth-show-signin")!.click();
    expect(panel.dataset.step).toBe("signin");
    expect(localStorage.getItem(AUTH_LANDING_STEP_KEY)).toBe("signin");
    expect(document.activeElement?.id).toBe("auth-landing-back");

    panel.querySelector<HTMLButtonElement>("#auth-landing-back")!.click();
    expect(panel.dataset.step).toBe("title");
    expect(localStorage.getItem(AUTH_LANDING_STEP_KEY)).toBe("title");
  });

  it("opens on sign-in for someone who chose it before", () => {
    localStorage.setItem(AUTH_LANDING_STEP_KEY, "signin");
    expect(mount().dataset.step).toBe("signin");
  });

  it("treats unknown stored values as the title step", () => {
    expect(initialAuthLandingStep(null)).toBe("title");
    expect(initialAuthLandingStep("bogus")).toBe("title");
    expect(initialAuthLandingStep("signin")).toBe("signin");
  });

  it("opens on sign-in where a real account signed in before, unless the player went back to the title", () => {
    expect(initialAuthLandingStep(null, true)).toBe("signin");
    expect(initialAuthLandingStep("title", true)).toBe("title");
    localStorage.setItem("be_returning_account", "1");
    expect(mount().dataset.step).toBe("signin");
  });

  it("marks <html> only while the title step is on screen", async () => {
    const panel = mount();
    const overlay = document.querySelector<HTMLElement>("#auth-overlay")!;
    const flush = () => new Promise((r) => setTimeout(r, 0));
    overlay.style.display = "grid";
    await flush();
    expect(document.documentElement.hasAttribute(AUTH_TITLE_SHOWING_ATTR)).toBe(true);
    panel.querySelector<HTMLButtonElement>("#auth-show-signin")!.click();
    await flush();
    expect(document.documentElement.hasAttribute(AUTH_TITLE_SHOWING_ATTR)).toBe(false);
    panel.querySelector<HTMLButtonElement>("#auth-landing-back")!.click();
    overlay.style.display = "none";
    await flush();
    expect(document.documentElement.hasAttribute(AUTH_TITLE_SHOWING_ATTR)).toBe(false);
  });

  it("keeps the provider buttons in the markup", () => {
    mount();
    for (const id of ["auth-google", "auth-twitch", "auth-discord", "auth-apple", "auth-email-link"]) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });
});
