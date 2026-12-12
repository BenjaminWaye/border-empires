// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { dukeCourtHtml } from "./client-duke-court-html.js";
import { clampWager, wagerFillPercent } from "./client-duke-court-wager-html.js";
import { H, NOW, dukeStatus } from "./client-duke-fixtures.js";
import { courtWagerPreview } from "./client-duke-format.js";
import { dukeStyle } from "./client-duke-style.js";

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

// The real global stylesheet: its "#hud input, #hud select" rule used to paint Duke fields white.
const GLOBAL_CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../style.css"), "utf8");

const mountInHud = (html: string): void => {
  for (const css of [GLOBAL_CSS, dukeStyle]) {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
  }
  document.body.innerHTML = `<div id="hud"><div class="dk-card">${html}<select data-probe></select></div></div>`;
};

describe("Court wager", () => {
  it("keeps the Duke panel's own field styles under the real #hud rules", () => {
    mountInHud(dukeCourtHtml(dukeStatus(), NOW, 5));
    expect(getComputedStyle(document.querySelector("[data-duke-court-wager]")!).backgroundColor).toBe("transparent");
    const select = getComputedStyle(document.querySelector("[data-probe]")!);
    expect(select.backgroundColor).toMatch(/^rgba\(0, 0, 0, 0?\.35\)$/);
    expect(select.borderRadius).toBe("6px");
  });
  it("shows only a button until you choose to wager", () => {
    const html = dukeCourtHtml(dukeStatus(), NOW);
    expect(html).toContain("data-duke-court-open");
    expect(html).not.toContain("data-duke-court-wager");
  });
  it("opens a slider from your minimum to your Influence, at the amount you chose", () => {
    const status = dukeStatus();
    mountInHud(dukeCourtHtml(status, NOW, 10));
    const slider = document.querySelector<HTMLInputElement>("[data-duke-court-wager]")!;
    expect(slider.type).toBe("range");
    expect(slider.min).toBe(String(status.court.minWager));
    expect(slider.max).toBe(String(status.influence));
    expect(slider.value).toBe("10");
    expect(document.querySelector("[data-duke-court-move]")!.textContent).toBe("Wager 10 Influence");
    expect(document.querySelector("[data-duke-court-cancel]")).not.toBeNull();
    expect(document.querySelector("[data-duke-court-wager-preview]")!.textContent).toBe("Domain Weight +2 · Court Strength −2");
  });
  it("clamps a remembered amount into today's range and fills a single-value track", () => {
    const status = dukeStatus({ influence: 5 });
    expect(clampWager(40, status)).toBe(5);
    expect(clampWager(Number.NaN, status)).toBe(5);
    mountInHud(dukeCourtHtml(status, NOW, 40));
    expect(document.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.getAttribute("style")).toContain("--fill:100%");
  });
  it("shows nothing to edit, only the reason, when you can't wager", () => {
    const html = dukeCourtHtml(dukeStatus({ decree: { ready: false, readyAt: NOW + 3 * H } }), NOW, 10);
    expect(html).toContain("Next in 3h.");
    expect(html).not.toContain("data-duke-court-wager");
    expect(html).not.toContain("data-duke-court-open");
    expect(html).not.toContain("data-duke-court-move");
  });
  it("does not repeat the card title in its description", () => {
    expect(dukeCourtHtml(dukeStatus(), NOW)).not.toContain("Move Against the Court: wager");
  });
});

describe("wager helpers", () => {
  it("previews whole Court Strength points as the server floors them, and when the Court falls", () => {
    expect(courtWagerPreview(12, 36, 5, 280)).toEqual({ text: "Domain Weight +2.4 · Court Strength −2 or −3", valid: true });
    expect(courtWagerPreview(15, 36, 5, 280)).toEqual({ text: "Domain Weight +3 · Court Strength −3", valid: true });
    expect(courtWagerPreview(14, 36, 5, 3)).toEqual({ text: "Domain Weight +2.8 · Court Strength −2 or −3", valid: true });
    expect(courtWagerPreview(200, 200, 5, 3)).toEqual({ text: "Domain Weight +40 · the Court falls", valid: true });
  });
  it("marks out-of-range amounts invalid", () => {
    expect(courtWagerPreview(3, 36, 5, 280)).toEqual({ text: "Wager at least 5 Influence.", valid: false });
    expect(courtWagerPreview(Number.NaN, 36, 5, 280).valid).toBe(false);
    expect(courtWagerPreview(40, 36, 5, 280)).toEqual({ text: "You only have 36 Influence.", valid: false });
  });
  it("fills the slider track in proportion", () => {
    expect(wagerFillPercent(5, 5, 36)).toBe(0);
    expect(wagerFillPercent(36, 5, 36)).toBe(100);
    expect(wagerFillPercent(5, 5, 5)).toBe(100);
  });
});
