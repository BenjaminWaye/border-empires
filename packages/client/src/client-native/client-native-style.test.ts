// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { hudMarkup } from "../client-dom-markup/client-dom-markup.js";

const css = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
const style = (selector: string): CSSStyleDeclaration => getComputedStyle(document.querySelector(selector)!);

// The app loads the web auth styles and the theme first, then its own stylesheet.
beforeEach(() => {
  document.head.innerHTML = ["../style.css", "../client-steampunk-theme-style.css", "../client-auth-sso-style.css", "./client-native-style.css"]
    .map((file) => `<style>${css(file)}</style>`)
    .join("");
  document.documentElement.dataset.nativeApp = "true";
  document.body.innerHTML = `<div id="hud">${hudMarkup}</div>`;
});

// iPhone report 2026-12-07: the password fields lost to `#hud input` (12px, which zooms iOS on focus).
describe("native sign-in form styles", () => {
  it("gives email, password and display name one 16px field style", () => {
    for (const selector of ["#auth-password", "#auth-display-name"]) {
      expect(style(selector).fontSize).toBe("16px");
      expect(style(selector).borderRadius).toBe("4px");
      expect(style(selector).minHeight).toBe("44px");
    }
    expect(style("#auth-email").fontSize).toBe("16px");
    expect(style(".auth-email-entry").borderRadius).toBe("4px");
    expect(style(".auth-email-entry").minHeight).toBe("44px");
  });
  it("lays Log In and Create Account out as two shrinkable full-width columns", () => {
    expect(style(".auth-legacy-controls .auth-actions").gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(style("#auth-login").fontSize).toBe("16px");
  });
});
