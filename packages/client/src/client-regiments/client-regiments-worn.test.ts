// One regiment fought a whole war down to 10 of 100 with nothing on screen saying so, while six stood ready at home
// (six-player playtest 2027-01-01, pt-warlord).
import { REGIMENTS_MESSAGE_TYPE, type FlagRegiment, type RegimentState } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentMarchCall } from "./client-regiments-attack-need.js";
import { regimentCallLine } from "./client-regiments-call-plan.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { createWornArmyAnnouncer, wornWithFresh } from "./client-regiments-worn.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const onFlag = (...sizes: number[]): FlagRegiment[] => sizes.map((size, i) => ({ id: `f${i}`, homeX: 0, homeY: 0, size }));
const ready = (count: number, size = 100): RegimentState[] => Array.from({ length: count }, (_, i) => ({ id: `h${i}`, homeX: 0, homeY: 0, size, status: "STATIONED" }));
const home = (regiments: RegimentState[]): void => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments });

const world = (sizes: number[]) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_000;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } } as Tile);
  state.tiles.set("3,0", { x: 3, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: sizes.reduce((a, b) => a + b, 0), mode: "HOLD", updatedAt: 0, regiments: onFlag(...sizes) } } as Tile);
  state.tiles.set("4,0", { x: 4, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState: "FRONTIER" } as Tile);
  return state;
};

beforeEach(() => home([]));
afterEach(() => resetClientRegiments());

describe("a march on a rival's open land", () => {
  const line = (sizes: number[], ratio: number): string => {
    const plan = regimentMarchCall(world(sizes), { x: 3, y: 0 }, { x: 4, y: 0 }, ratio, 15, keyFor);
    return plan ? regimentCallLine(plan) : "";
  };

  it("brings as many of the ready regiments as its effort says", () => {
    home(ready(6));
    expect(line([10], 1)).toBe("1 regiment marches");
    expect(line([10], 2)).toMatch(/^1 regiment on the flag, calls 1 · the rest join in /);
    expect(line([10], 4)).toMatch(/^1 regiment on the flag, calls 3 · the rest join in /);
  });

  // Six-player playtest round 18 (pt-warlord): the card for "March that way" named nobody, and nobody went.
  it("onto nobody's land, seen or not, brings the ready ones and trains none", () => {
    const empty = (x: number, ratio: number): string => {
      const plan = regimentMarchCall(world([]), { x: 3, y: 0 }, { x, y: 0 }, ratio, 60, keyFor);
      return plan ? regimentCallLine(plan) : "";
    };
    expect(empty(9, 2)).toBe("");
    home(ready(3));
    expect(empty(9, 2)).toMatch(/^Calls 2 regiments · at the flag in /);
    expect(empty(9, 4)).toMatch(/^Calls 3 regiments · /);
    expect(empty(0, 2)).toBe("");
  });

  it("promises no more than stand ready, and trains none for it", () => {
    expect(line([100], 4)).toBe("1 regiment marches");
    home(ready(1));
    expect(line([100], 4)).toMatch(/^1 regiment on the flag, calls 1 · /);
    home(ready(2, 50));
    expect(line([100], 4)).toBe("1 regiment marches");
  });
});

describe("the worn army toast", () => {
  const flags = (...sizes: number[]) => [{ x: 3, y: 0, regiments: onFlag(...sizes) }];

  it("says it once, with who stands fresh at home, and again only after the army has healed", () => {
    home(ready(6));
    const state = world([10]);
    const announce = createWornArmyAnnouncer();
    expect(announce(state, flags(60), true)).toBeUndefined();
    expect(announce(state, flags(10), false)).toBeUndefined();
    expect(announce(state, flags(10), true)).toMatchObject({ title: "Your regiment is worn down", detail: "10 of 100 strong at (3, 0). 6 fresh at home: tap the flag, Call Regiment." });
    expect(announce(state, [{ x: 4, y: 0, regiments: onFlag(8) }], true)).toBeUndefined();
    expect(announce(state, flags(50), true)).toBeUndefined();
    expect(announce(state, flags(20), true)).toBeUndefined();
    expect(announce(state, flags(90), true)).toBeUndefined();
    expect(announce(state, flags(20), true)).toBeDefined();
  });

  it("keeps quiet about a strong army and an empty flag", () => {
    const announce = createWornArmyAnnouncer();
    expect(announce(world([100]), [...flags(100, 10), { x: 9, y: 9 }, { x: 8, y: 8, regiments: [] }], true)).toBeUndefined();
  });
});

it("the March card names the fresh ones beside a worn army only", () => {
  expect(wornWithFresh("Worn: 10 of 100 strong", 6)).toBe("Worn: 10 of 100 strong · 6 fresh at home");
  expect(wornWithFresh("Worn: 10 of 100 strong", 0)).toBe("Worn: 10 of 100 strong");
  expect(wornWithFresh("", 6)).toBe("");
});
