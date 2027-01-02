// Owner 2026-12-27: "It says 100 - 100 - 100 that is not a very [good] way to display the strength of each regiment".
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { flagHasNoRegiments } from "./client-regiments-empty-flag.js";
import { regimentsOnTheWayNote } from "./client-regiments-flag-actions.js";
import { flagRosterHtml, regimentBarsHtml, regimentHealthTone } from "./client-regiments-roster.js";
import { healingNote } from "./client-regiments-flag-text.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const regiment = (id: string, size: number) => ({ id, homeX: 1, homeY: 1, size });
const NOW = 1_000;

describe("a flag's regiment roster", () => {
  afterEach(() => resetClientRegiments());

  it("draws one tile per regiment and writes the number only on a hurt one", () => {
    const html = flagRosterHtml({ x: 5, y: 5, regiments: [regiment("a", 100), regiment("b", 64)] }, NOW);
    expect(html.match(/role="listitem"/g)).toHaveLength(2);
    expect(html).toContain("width:64%");
    expect(html.match(/regiment-tile-note/g)).toHaveLength(1);
    expect(html).toContain(">64</span>");
    expect(html).not.toContain(">100<");
  });

  it("adds the regiments marching to it or training for it, with their countdown", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [
      { ...regiment("m", 100), status: "MARCHING", targetX: 5, targetY: 5, departedAt: 0, arrivesAt: NOW + 7_000 },
      { ...regiment("t", 100), status: "TRAINING", readyAt: NOW + 50_000, forFlagX: 5, forFlagY: 5 },
      { ...regiment("elsewhere", 100), status: "MARCHING", targetX: 9, targetY: 9, departedAt: 0, arrivesAt: NOW + 7_000 }
    ] }, NOW);
    const html = flagRosterHtml({ x: 5, y: 5 }, NOW);
    expect(html.match(/regiment-tile-coming/g)).toHaveLength(2);
    expect(html).toContain("arrives in 7s");
    expect(html).toContain("ready in 50s");
  });

  it("shows a regiment the flag sent home to refill as coming back, and the flag as manned", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [
      { ...regiment("r", 30), status: "STATIONED", forFlagX: 5, forFlagY: 5 }
    ] }, NOW);
    expect(flagRosterHtml({ x: 5, y: 5 }, NOW)).toContain("Refilling");
    expect(regimentsOnTheWayNote({ x: 5, y: 5 }, NOW)).toBe("1 regiment refilling at home.");
    expect(flagHasNoRegiments({ x: 5, y: 5, amount: 0 })).toBe(false);
    // 70 missing take 42 s, then it walks back 4 tiles; without manpower nobody knows when (2027-01-05, pt-predator).
    expect(flagRosterHtml({ x: 5, y: 5 }, NOW, 500)).toContain("back in about 50s");
    expect(flagRosterHtml({ x: 5, y: 5 }, NOW, 20)).toContain("as manpower allows");
  });

  it("says which regiments heal on the flag, only inside reach and outside a fight", () => {
    const regiments = [regiment("a", 100), regiment("b", 64)];
    expect(healingNote({ regiments }, true, 500)).toBe("1 regiment healing: 36 MP from your pool.");
    expect(healingNote({ regiments }, true, 3)).toBe("1 regiment waiting for manpower to heal.");
    expect(healingNote({ regiments }, false, 500)).toBe("Out of supply: 1 regiment can't heal here. Send it home to heal.");
    expect(healingNote({ regiments, inFlight: true }, true, 500)).toBe("");
    expect(healingNote({ regiments: [regiment("a", 100)] }, true, 500)).toBe("");
  });

  it("colours the bar by how much is left, caps a long list, and is empty without regiments", () => {
    expect([100, 64, 20].map((size) => regimentHealthTone({ size }))).toEqual(["good", "worn", "low"]);
    expect(regimentBarsHtml(Array.from({ length: 15 }, () => ({ size: 100 })))).toContain("+3");
    expect(regimentBarsHtml([])).toBe("");
    expect(flagRosterHtml({ x: 5, y: 5 }, NOW)).toBe("");
  });

  // Six-player playtest 2026-12-29 (pt-explorer): "the flag spent manpower on a new regiment without asking".
  it("says how many regiments the flag keeps, and that replacements cost manpower, while it has orders", () => {
    const flag = { x: 5, y: 5, regiments: [regiment("a", 100)], keepRegiments: 3 };
    expect(flagRosterHtml(flag, NOW)).toContain("Keeps 3 · replaces losses for 100 MP each");
    expect(flagRosterHtml({ ...flag, awaitingOrders: { at: NOW } }, NOW)).not.toContain("Keeps");
    // Six-player playtest 2027-01-04 (pt-techtree): "Keeps 2" while four marched.
    expect(flagRosterHtml({ ...flag, keepRegiments: 1, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }, { id: "b", homeX: 1, homeY: 1, size: 100 }] }, NOW)).not.toContain("Keeps");
  });
});
