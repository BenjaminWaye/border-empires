import { describe, expect, it, vi } from "vitest";
import type { EffortConfirmSheetOptions } from "./client-effort-confirm-sheet/client-effort-confirm-sheet.js";

const sheets: EffortConfirmSheetOptions[] = [];
vi.mock("./client-effort-confirm-sheet/client-effort-confirm-sheet.js", () => ({
  showEffortConfirmSheet: (options: EffortConfirmSheetOptions) => {
    sheets.push(options);
    return { close: vi.fn() };
  }
}));

import { showArrowGestureConfirmSheet } from "./client-arrow-gesture-confirm-sheet.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "./client-regiments/client-regiments-battle-odds.js";
import { applyRegimentsMessage } from "./client-regiments/client-regiments-state.js";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { createInitialState, type ClientState } from "./client-state/client-state.js";
import { NO_LAND_ROUTE_REASON, SEND_ANYWAY_LABEL } from "./client-march-sheet-truth/client-march-sheet-truth.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const open = (setup: (state: ClientState) => void, origin = { x: 1, y: 1 }, target = { x: 6, y: 1 }) => {
  sheets.length = 0;
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 5_000;
  state.tiles.set(keyFor(origin.x, origin.y), { x: origin.x, y: origin.y, terrain: "LAND", ownerId: "me" });
  setup(state);
  const sendGameMessage = vi.fn(() => true);
  showArrowGestureConfirmSheet(state, origin, target, keyFor, { sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn() });
  return { sheet: sheets[0]!, sendGameMessage };
};

// Playtest Run 7 (pt-oldphone, Day 15; pt-predator, Day 12): the march sheet quoted "Win chance 100%" and a cost for a
// target across water, and Go was live; the march stopped with "No land route" once the flag had filled.
describe("March sheet: target across water", () => {
  it("says there is no land route, quotes no odds and holds Go", () => {
    const { sheet, sendGameMessage } = open((state) => {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) state.tiles.set(keyFor(20 + dx, 20 + dy), { x: 20 + dx, y: 20 + dy, terrain: "SEA" });
        }
      }
      state.tiles.set(keyFor(20, 20), { x: 20, y: 20, terrain: "LAND", ownerId: "rival" });
    }, { x: 14, y: 20 }, { x: 20, y: 20 });
    expect(sheet.describe!(60, "normal")).toBe("Odds unknown without a route");
    // Held until the player presses Send anyway (seeded terrain can differ from the live map; the sim decides).
    expect(sheet.goGate!(60, "normal")).toEqual({ reason: NO_LAND_ROUTE_REASON, overrideLabel: SEND_ANYWAY_LABEL });
    // No server odds asked for a march that can't happen.
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("lets Go through over land within the pool", () => {
    const { sheet } = open((state) => {
      state.manpower = 1_000;
    });
    expect(sheet.goGate!(60, "normal")).toBeUndefined();
    expect(sheet.note!(60, "normal")).toContain("Needs ~");
  });
});

// Playtest Run 7 (pt-achiever, Day 15): an order needing more than the pool spent all of it and stopped short.
// Review of #3361: a commitment above the pool is a normal "fill over time" order, so it warns rather than gates.
describe("March sheet: total over the pool", () => {
  it("says it may stop short once commit plus claims pass the pool, without holding Go", () => {
    const { sheet } = open((state) => {
      state.manpower = 150;
    });
    // 5 claims (one a step, the empty target included) at 10 each, plus a 120 commit: 170 against a pool of 150.
    expect(sheet.note!(120, undefined)).toContain("Needs ~170 MP · pool 150 · may stop short");
    expect(sheet.goGate!(120, undefined)).toBeUndefined();
    expect(sheet.note!(60, "normal")).not.toContain("may stop short");
  });
});

// Six-player playtest 2026-12-29 (pt-warlord, pt-predator): the sheet's only time was the regiments' walk to the flag,
// read as the time to the fight.
describe("March sheet: when the regiments get there", () => {
  it("says when the march reaches its target, apart from when they reach the flag", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const { sheet } = open((state) => {
        for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND" });
      });
      expect(sheet.note!(100, "normal")).toMatch(/Reaches \(6, 1\) in ~\d+(s| min)/);
    } finally {
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });

  // Six-player playtest 2026-12-30 (pt-grandparent): the guide's march took Integrity from 100% to 90% unannounced.
  // Behind Details since round 19: nine lines of it stood over the first battle, and only the win chance was read (pt-grandparent).
  it("warns behind Details when the march would thin your land, and keeps the card to who, when and how much", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const { sheet } = open((state) => {
        for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND", ...(x === 6 ? { ownerId: "foe", ownershipState: "SETTLED" } : {}) } as never);
        Object.assign(state, { ownedT: 9, settledT: 9, settledE: 12, defensibilityPct: 100 });
      });
      expect(sheet.details!(100, "normal")).toMatch(/⚠ Integrity 100% → \d+%/);
      expect(sheet.note!(100, "normal")).not.toContain("Integrity");
      expect(sheet.note!(100, "normal").split("\n").length).toBeLessThanOrEqual(4);
    } finally {
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });

  // Round 22 (pt-predator): "Win chance 100%" for a town last seen the day before, ordered at Double. The order said 30,
  // twice a frontier tile's price, which is 1:1 at the garrison that stood there by then.
  it("sends the effort itself, and says what the odds can't know", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    rememberRegimentBattleOdds("5,1", { units: 1, odds: [{ ratio: 2, regiments: 2, winChance: 0.4 }, { ratio: 4, regiments: 4, winChance: 0.72 }] });
    try {
      const { sheet, sendGameMessage } = open((state) => {
        for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND", ...(x === 6 ? { ownerId: "foe", ownershipState: "FRONTIER", fogged: true } : x === 5 ? { ownerId: "foe", ownershipState: "SETTLED" } : {}) } as never);
      });
      expect(sheet.note!(60, "double")).toContain("Out of sight: may be better guarded by now");
      expect(sheet.note!(30, "double")).toContain("Hardest fight on the way: 72% at (5, 1)");
      sheet.onConfirm(30, "double");
      expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", commitManpower: 120 }));
    } finally {
      resetRegimentBattleOdds();
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });

  // Round 22 (pt-techtree): 76% on the card, 250 of 400 left at the walls, and the wear only under Details.
  it("says on the card that the way there wears an army down, once it is half a regiment", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const noteWith = (frontierFrom: number): [string, string] => {
        const { sheet } = open((state) => {
          for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND", ...(x === 6 ? { ownerId: "foe", ownershipState: "SETTLED" } : x >= frontierFrom ? { ownerId: "foe", ownershipState: "FRONTIER" } : {}) } as never);
        });
        return [sheet.note!(60, "normal"), sheet.details!(60, "normal")];
      };
      expect(noteWith(2)[0]).toContain("The way there wears your regiments by up to 60: lower odds");
      expect(noteWith(5)[0]).not.toContain("wears your regiments");
      expect(noteWith(5)[1]).toContain("wears your regiments by up to 15");
    } finally {
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });

  // Round 22 (pt-grandparent): a march towards an unseen rival, with the drop only under Details.
  it("says it on the card when there is nobody to fight", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const { sheet } = open((state) => {
        for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND" });
        Object.assign(state, { ownedT: 9, settledT: 9, settledE: 12, defensibilityPct: 100 });
      });
      expect(sheet.note!(100, "normal")).toMatch(/Integrity 100% → \d+%/);
      expect(sheet.details!(100, "normal")).not.toContain("Integrity");
    } finally {
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });

  // Round 20 (pt-oldphone): for a town nobody holds there is no fight to weigh, and the drop was found out afterwards.
  it("says it on the card for a town nobody holds", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const { sheet } = open((state) => {
        for (let x = 2; x <= 6; x += 1) state.tiles.set(keyFor(x, 1), { x, y: 1, terrain: "LAND", ...(x === 6 ? { town: { name: "Aetherwick", type: "MARKET", populationTier: "TOWN" } } : {}) } as never);
        Object.assign(state, { ownedT: 9, settledT: 9, settledE: 12, defensibilityPct: 100 });
      });
      expect(sheet.note!(100, "normal")).toMatch(/Integrity 100% → \d+%/);
      expect(sheet.details!(100, "normal")).not.toContain("Integrity");
    } finally {
      applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: false, serverNow: 0, regiments: [] }, 0);
    }
  });
});
