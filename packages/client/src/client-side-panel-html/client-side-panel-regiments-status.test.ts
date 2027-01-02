import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { musterStatusText } from "./client-side-panel-html.js";

type Flag = Parameters<typeof musterStatusText>[0];
const regiment = (id: string) => ({ id, homeX: 1, homeY: 1, size: 90 });

describe("a flag's status with regiments on", () => {
  beforeEach(() => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0));
  afterEach(() => resetClientRegiments());

  it("counts regiments, not manpower", () => {
    const flag = { x: 5, y: 5, amount: 180, mode: "HOLD", regiments: [regiment("a"), regiment("b")] } as unknown as Flag;
    expect(musterStatusText(flag, 0)).toBe("Holding 2 regiments at (5, 5).");
    resetClientRegiments();
    expect(musterStatusText(flag, 0)).toBe("Holding 180 manpower at (5, 5).");
  });

  // Playtest 2026-12-29 (pt-warlord): "Fighting nearby" for the whole walk, then "Planning next move — 2s" over and over.
  it("says attacking while they walk, and what it lacks once they are gone", () => {
    const flag = { x: 5, y: 5, amount: 0, mode: "ADVANCE", regiments: [] } as unknown as Flag;
    expect(musterStatusText({ ...flag, inFlight: true, fightX: 8, fightY: 5 }, 0)).toBe("Attacking (8, 5).");
    expect(musterStatusText({ ...flag, nextActionAt: 2_000 }, 0)).toBe("No regiments: this flag can't attack. Call or train one.");
  });

  // Round 21 (pt-predator): an army crossing a friend's land pauses a moment on every tile.
  it("says an army between two tiles of its march is marching", () => {
    const flag = { x: 5, y: 5, amount: 200, mode: "MARCH", targetX: 12, targetY: 5, nextActionAt: 2_000, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }, { id: "b", homeX: 1, homeY: 1, size: 100 }] } as unknown as Flag;
    expect(musterStatusText(flag, 0)).toBe("Marching toward (12, 5).");
  });
});
