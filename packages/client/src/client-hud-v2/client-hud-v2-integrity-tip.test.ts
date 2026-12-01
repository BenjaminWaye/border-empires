import { describe, expect, it } from "vitest";
import { integrityDropNotice, type IntegritySnapshot } from "../client-integrity-drop/client-integrity-drop-cause.js";
import { resourceBarHtml } from "./client-hud-v2-resource-bar.js";
import { INTEGRITY_TIP_MS, integrityDropTipHtml } from "./client-hud-v2-integrity-tip.js";

const snap = (pct: number, owned: number, garrisoned: number, openSides: number): IntegritySnapshot => ({ pct, owned, garrisoned, openSides });
const AT = 1_000_000;
const hole = integrityDropNotice(snap(100, 25, 25, 20), snap(89, 24, 24, 24), { holes: [{ key: "2,2", x: 2, y: 2, coastal: false }], thinLines: [], centre: undefined }, new Set(), AT);

// Owner 2026-12-02: the drop alert card over the map looked ugly; the drop shows as a tip under the ribbon's Integrity chip.
describe("Integrity drop ribbon tip", () => {
  it("drops down under the Integrity chip with the fall and the cause, and opens the Integrity panel", () => {
    const html = integrityDropTipHtml(hole, AT + 1_000, undefined);
    expect(html).toContain("hud-v2-integrity-tip");
    expect(html).toContain("Integrity 100% → 89%");
    expect(html).toContain(hole.cause);
    expect(html).toContain('data-hud-v2-chip="integrity"');
  });

  it("hides after a few seconds, once opened, and when there is no drop", () => {
    expect(integrityDropTipHtml(hole, AT + INTEGRITY_TIP_MS, undefined)).toBe("");
    expect(integrityDropTipHtml(hole, AT + 1_000, AT)).toBe("");
    expect(integrityDropTipHtml(undefined, AT, undefined)).toBe("");
  });

  it("is not part of the chip row itself (the phone Treasury copies that row)", () => {
    const bar = resourceBarHtml({ gold: 0, netPerMinute: 0, slotSupply: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, slotDemand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, integrityPct: 89 });
    expect(bar).not.toContain("hud-v2-integrity-tip");
  });
});
