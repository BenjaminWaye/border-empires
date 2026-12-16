// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { waitButtonHtml } from "../client-join-season-late-join/client-join-season-late-join.js";
import { joinWaitingHtml } from "../client-join-season-waiting/client-join-season-waiting.js";
import { joinNowHtml } from "./client-join-now-html.js";

const render = (html: string): HTMLElement => {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
};
const card = (fullByCap: boolean): HTMLElement =>
  render(joinNowHtml({ joining: false, waitHintHtml: "", waitButtonHtml: (primary) => waitButtonHtml(false, primary), fullByCap }));
const primary = (host: HTMLElement): HTMLElement | null => host.querySelector(".season-lobby-lets-go-btn");

describe("the join card on a full Sector Contest", () => {
  // Regression (first-15 r4, pt-predator): every House place was taken, yet the card's big primary button was
  // "Land now", which always failed with "This Sector Contest is full".
  it("makes waiting the primary action and says why", () => {
    const host = card(true);
    expect(primary(host)?.id).toBe("join-season-wait");
    expect(host.querySelector("[data-join-full]")?.textContent).toContain("Every House place");
    const land = host.querySelector<HTMLButtonElement>("#join-season-confirm")!;
    expect(land.textContent).toBe("Land with a reserved place");
    expect(land.classList.contains("season-lobby-lets-go-btn")).toBe(false);
  });

  it("keeps Land now primary while there is room", () => {
    const host = card(false);
    expect(primary(host)?.id).toBe("join-season-confirm");
    expect(primary(host)?.textContent).toBe("Land now");
    expect(host.querySelector("[data-join-full]")).toBeNull();
  });

  it("labels the waiting view's land button the same way", () => {
    const host = render(joinWaitingHtml({ emailHtml: "", sectorListHtml: "", standingsHtml: "", landDisabled: false, fullByCap: true, tab: "sectors" }));
    expect(host.querySelector("#join-season-confirm")?.textContent).toBe("Land with a reserved place");
  });
});

describe("Which sector the card lands on (owner, 2026-12-11)", () => {
  it("names this page's sector above the title, escaped", () => {
    // Regression: a player from an invite link saw only "Sector open" and landed on the Imperial Sector unaware.
    const host = render(joinNowHtml({ joining: false, waitHintHtml: "", sectorTitle: "Sector #004 · Imperial <Sector>" }));
    expect(host.querySelector("[data-join-sector-title]")?.textContent).toBe("Sector #004 · Imperial <Sector>");
  });

  it("falls back to Sector Contest when the sector is not known", () => {
    const host = render(joinNowHtml({ joining: false, waitHintHtml: "" }));
    expect(host.querySelector("[data-join-sector-title]")?.textContent).toBe("Sector Contest");
  });
});
