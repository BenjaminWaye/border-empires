// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { dukeCourtHtml } from "./client-duke-court-html.js";
import { wagerFillPercent } from "./client-duke-court-wager-html.js";
import { H, NOW, dukeStatus } from "./client-duke-fixtures.js";
import { courtWagerPreview } from "./client-duke-format.js";
import { dukeStyle } from "./client-duke-style.js";

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

// The rule in style.css that used to paint the wager field white over the Duke styles.
const HUD_INPUT_RULE = "#hud input, #hud select { background: rgba(255, 255, 255, 0.9); color: #081622; border-radius: 10px; }";

const mountInHud = (html: string): void => {
  const style = document.createElement("style");
  style.textContent = `${HUD_INPUT_RULE}\n${dukeStyle}`;
  document.head.append(style);
  document.body.innerHTML = `<div id="hud"><div class="dk-card">${html}<select data-probe></select></div></div>`;
};

describe("Court wager", () => {
  it("keeps the Duke panel's own field styles inside #hud", () => {
    mountInHud(dukeCourtHtml(dukeStatus(), NOW, true));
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
  it("opens a slider from your minimum to your Influence, with a confirm, cancel and preview", () => {
    const status = dukeStatus();
    mountInHud(dukeCourtHtml(status, NOW, true));
    const slider = document.querySelector<HTMLInputElement>("[data-duke-court-wager]")!;
    expect(slider.type).toBe("range");
    expect(slider.min).toBe(String(status.court.minWager));
    expect(slider.max).toBe(String(status.influence));
    expect(document.querySelector("[data-duke-court-move]")!.textContent).toBe(`Wager ${status.court.minWager} Influence`);
    expect(document.querySelector("[data-duke-court-cancel]")).not.toBeNull();
    expect(document.querySelector("[data-duke-court-wager-preview]")!.textContent).toBe("Domain Weight +1 · Court Strength about −1");
  });
  it("shows nothing to edit, only the reason, when you can't wager", () => {
    const html = dukeCourtHtml(dukeStatus({ decree: { ready: false, readyAt: NOW + 3 * H } }), NOW, true);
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
  it("previews the fractional Domain Weight gain and guards the limits", () => {
    expect(courtWagerPreview(12, 36, 5)).toBe("Domain Weight +2.4 · Court Strength about −2.4");
    expect(courtWagerPreview(3, 36, 5)).toBe("Wager at least 5 Influence.");
    expect(courtWagerPreview(Number.NaN, 36, 5)).toBe("Wager at least 5 Influence.");
    expect(courtWagerPreview(40, 36, 5)).toBe("You only have 36 Influence.");
  });
  it("fills the slider track in proportion", () => {
    expect(wagerFillPercent(5, 5, 36)).toBe(0);
    expect(wagerFillPercent(36, 5, 36)).toBe(100);
    expect(wagerFillPercent(5, 5, 5)).toBe(100);
  });
});
