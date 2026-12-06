// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { hudMarkup } from "../client-dom-markup/client-dom-markup.js";

const css = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
const style = (selector: string): CSSStyleDeclaration => getComputedStyle(document.querySelector(selector)!);

beforeEach(() => {
  document.head.innerHTML = `<style>${css("../style.css")}</style><style>${css("./client-auth-landing-style.css")}</style>`;
  document.body.innerHTML = `<div id="hud">${hudMarkup}</div>`;
});

const setStep = (step: "title" | "signin"): void => {
  document.querySelector<HTMLElement>(".auth-panel")!.dataset.step = step;
};

// UI review 2026-12-06 of the title screen (PR #3187).
describe("title screen styles", () => {
  it("never lets the sign-in grid grow past the card (buttons ran 19px off a 320px phone)", () => {
    setStep("signin");
    expect(style(".auth-panel").gridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(style(".auth-login-state").gridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(style("#auth-email").minWidth).toBe("0");
  });

  it("shows one heading on the sign-in step", () => {
    setStep("signin");
    expect(style(".auth-minimal-head").display).toBe("none");
    expect(style(".auth-panel-emblem").display).toBe("none");
    expect(style(".auth-panel-head").display).not.toBe("none");
  });

  it("keeps the legal line off the low-contrast grey", () => {
    setStep("title");
    const color = style(".auth-legal").color;
    expect(color).not.toBe("");
    expect(color).not.toBe("rgb(107, 114, 128)");
    expect(color).toContain("bda880");
  });

  it("puts a Play now error between the buttons and the legal line", () => {
    setStep("title");
    expect(Number(style("#auth-status").order)).toBeLessThan(Number(style(".auth-legal").order));
  });
});
