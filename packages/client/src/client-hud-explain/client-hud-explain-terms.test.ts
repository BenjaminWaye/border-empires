// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { HUD_EXPLAIN_LINES } from "./client-hud-explain.js";
import { firstSightCostKey, firstSightLabelKey } from "./client-hud-explain-terms.js";
import { actionBarHtml } from "../client-hud-v2/client-hud-v2-action-bar.js";
import { tileActionButtonHtml } from "../client-tile-menu-html.js";
import { createTapConfirmButton } from "../client-tap-confirm-button/client-tap-confirm-button.js";
import type { TileActionDef, TileMenuView } from "../client-types.js";

// First-15 rounds 1-4: newcomers tripped on garrison, manpower ("m.p."), reach, Expand To and Domain on tile
// menus, prompts and cards. Each place marks the word so it is explained the first time it shows.
describe("first-sight terms", () => {
  it("reads the word from labels and costs", () => {
    expect(firstSightLabelKey("Expand To")).toBe("expand");
    expect(firstSightLabelKey("Garrison")).toBe("garrison");
    expect(firstSightLabelKey("Garrison Many…")).toBe("garrison");
    expect(firstSightLabelKey("Build Relay Beacon")).toBeUndefined();
    expect(firstSightCostKey("1 expand — 11 manpower")).toBe("manpower");
    expect(firstSightCostKey("70 m.p. (20 now)")).toBe("manpower");
    expect(firstSightCostKey("+85 tiles into reach")).toBe("reach");
    expect(firstSightCostKey("no new reach")).toBeUndefined();
  });

  it("has a one-line explanation for every term", () => {
    for (const key of ["garrison", "expand", "reach", "domain", "manpower"] as const) {
      expect(HUD_EXPLAIN_LINES[key].length).toBeLessThanOrEqual(100);
    }
  });

  it("marks the tile bar's and the tile menu's Expand To and its manpower cost", () => {
    const expand: TileActionDef = { id: "expand_here", label: "Expand To", cost: "1 expand — 11 manpower" };
    const view = { title: "Plains", subtitle: "Unclaimed", tabs: ["actions"], overviewLines: [], actions: [expand], buildings: [], crystal: [] } as unknown as TileMenuView;
    const bar = actionBarHtml(view);
    expect(bar).toContain('data-first-sight="expand"');
    expect(bar).toContain('data-first-sight="manpower"');
    const menu = tileActionButtonHtml(expand);
    expect(menu).toContain('data-first-sight="expand"');
    expect(menu).toContain('data-first-sight="manpower"');
  });

  it("marks the confirm prompt's words", () => {
    const prompt = createTapConfirmButton(document);
    prompt.notePoint(100, 400);
    prompt.offer({ label: "Build Relay Beacon", cost: "70 m.p. · +85 tiles into reach" }, vi.fn());
    expect(document.querySelector(".tap-confirm-cost")?.getAttribute("data-first-sight")).toBe("manpower");
    prompt.offer({ label: "Garrison", cost: "Instant" }, vi.fn());
    expect(document.querySelector(".tap-confirm-label")?.getAttribute("data-first-sight")).toBe("garrison");
  });
});
