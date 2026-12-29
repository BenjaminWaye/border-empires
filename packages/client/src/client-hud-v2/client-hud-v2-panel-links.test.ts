// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { installPanelLinks } from "./client-hud-v2-panel-links.js";

// Regression (six-player playtest 2026-12-29): the Manpower panel's "Regiments 2 of 10 ›" row did nothing.
describe("rows of the Manpower panel that open a HUD screen", () => {
  it("open it, also after the panel was redrawn, and nothing else does", () => {
    document.body.innerHTML = `<section id="panel-manpower"></section><div id="hud-v2"></div>`;
    const open = vi.fn();
    installPanelLinks(document, open);
    const panel = document.getElementById("panel-manpower")!;
    panel.innerHTML = `<button data-hud-v2-open="regiments"><span>Regiments</span></button><p>Pool</p>`;
    panel.querySelector("p")!.click();
    expect(open).not.toHaveBeenCalled();
    panel.querySelector("span")!.click();
    expect(open.mock.calls).toEqual([["regiments"]]);
  });
});
