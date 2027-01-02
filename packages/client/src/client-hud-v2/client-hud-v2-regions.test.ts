// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdRegionDuringPress, writeRegion } from "./client-hud-v2-regions.js";

describe("a HUD region that repaints every second", () => {
  afterEach(() => vi.useRealTimers());

  // Playtest 2026-12-26: the Flags row re-rendered under the press, so the tap never reached it.
  it("waits for a press inside it to end, so the button under it gets its click", () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<aside id="hud-v2-tracker"></aside>`;
    holdRegionDuringPress("tracker");
    writeRegion("tracker", `<button id="row">Flags · 1 · 58s</button>`);
    const row = document.getElementById("row")!;
    let clicked = false;
    row.addEventListener("click", () => { clicked = true; });
    row.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    writeRegion("tracker", `<button id="row">Flags · 1 · 57s</button>`);
    expect(document.getElementById("row")).toBe(row);
    window.dispatchEvent(new Event("pointerup"));
    row.click();
    expect(clicked).toBe(true);
    vi.runAllTimers();
    expect(document.getElementById("row")?.textContent).toBe("Flags · 1 · 57s");
  });
});
