import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { renderManpowerPanelHtml } from "./client-side-panel-html.js";

const args = {
  manpower: 100,
  manpowerCap: 200,
  manpowerRegenPerMinute: 1,
  manpowerBreakdown: { cap: [], regen: [] },
  formatManpowerAmount: (value: number) => `${value}`,
  rateToneClass: () => "",
  musterFlags: [{ x: 368, y: 163, amount: 200, mode: "HOLD" as const, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }, { id: "b", homeX: 1, homeY: 1, size: 100 }] }]
};

describe("the Manpower panel's flag rows with regiments on", () => {
  afterEach(() => resetClientRegiments());

  // Playtest 2026-12-26: it still read "Holding 200 manpower at (368, 163). Drew 100 in 10m · fills to ∞ 200".
  it("lists a flag by its regiments, not as manpower drawn from the pool", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
    const html = renderManpowerPanelHtml(args);
    expect(html).toContain("2 regiments");
    expect(html.match(/class="regiment-bar /g)).toHaveLength(2);
    expect(html).not.toContain("Strength 100");
    expect(html).not.toContain("Holding 200 manpower");
    expect(html).not.toContain("fills to");
    expect(html).not.toContain("Drew ");
  });
});
