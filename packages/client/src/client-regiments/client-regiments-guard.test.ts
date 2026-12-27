import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { guardFacts, guardingRegiments } from "./client-regiments-guard.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

// Playtest 2026-12-27: nothing said what defends a tile. Owner 2026-12-27: regiments on a flag defend it too.
const NOW = 5_000_000;
const push = (regiments: RegimentState[]) => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments }, NOW);
const plot = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra });
const city = plot(10, 10, { town: { populationTier: "CITY" } as NonNullable<Tile["town"]> });
const state = { me: "me", tiles: new Map([["10,10", city]]) };
const waiting = (id: string, extra: Partial<RegimentState> = {}): RegimentState => ({ id, homeX: 10, homeY: 10, size: 100, status: "STATIONED", ...extra });
const flag = (count: number, ownerId = "me") => ({ muster: { ownerId, amount: count * 100, mode: "HOLD", updatedAt: 0, regiments: Array.from({ length: count }, (_, i) => ({ id: `f${i}`, homeX: 10, homeY: 10, size: 100 })) } }) as Partial<Tile>;

afterEach(() => resetClientRegiments());

describe("what defends your land", () => {
  it("counts regiments waiting within 3 tiles, not those training, marching or without a home", () => {
    push([waiting("a"), waiting("b", { status: "TRAINING", readyAt: NOW + 1 }), waiting("c", { status: "MARCHING", arrivesAt: NOW + 1 }), waiting("d", { homeX: 12 })]);
    expect(guardingRegiments(plot(13, 10), state)).toBe(1);
    expect(guardingRegiments(plot(14, 10), state)).toBe(0);
    expect(guardFacts(plot(13, 10), state)).toEqual([{ label: "Defended by", value: "Militia + 1 regiment" }]);
    expect(guardFacts(plot(14, 10), state)).toEqual([{ label: "Defended by", value: "Militia only · no regiment within 3 tiles" }]);
  });

  it("says nothing on a rival's land, plain frontier land, or while regiments are off", () => {
    expect(guardFacts(plot(13, 10), state)).toEqual([]);
    push([waiting("a")]);
    expect(guardFacts(plot(13, 10, { ownerId: "rival" }), state)).toEqual([]);
    expect(guardFacts(plot(13, 10, { ownershipState: "FRONTIER" }), state)).toEqual([]);
  });

  it("counts regiments on your flags within 3 tiles, and the flag's own frontier tile as defended", () => {
    push([waiting("a")]);
    const withFlag = plot(15, 10, flag(2));
    const near = { me: "me", tiles: new Map([...state.tiles, ["15,10", withFlag]]) };
    expect(guardingRegiments(plot(13, 10), near)).toBe(3);
    expect(guardingRegiments(plot(18, 10), near)).toBe(2);
    expect(guardingRegiments(plot(19, 10), near)).toBe(0);
    const frontier = plot(15, 10, { ownershipState: "FRONTIER", ...flag(2) });
    expect(guardFacts(frontier, { me: "me", tiles: new Map([["15,10", frontier]]) })).toEqual([{ label: "Defended by", value: "Militia + 2 regiments" }]);
    const rivals = plot(15, 10, flag(2, "rival"));
    expect(guardingRegiments(plot(14, 10), { me: "me", tiles: new Map([["15,10", rivals]]) })).toBe(0);
  });

  it("says where a flag's regiments go when their home has fallen", () => {
    push([]);
    const onFlag = plot(15, 10, flag(2));
    const fallen = { me: "me", tiles: new Map([["10,10", { ...city, ownerId: "rival" }], ["15,10", onFlag]]) };
    expect(guardFacts(onFlag, fallen)[0]).toEqual({ label: "Home lost", value: "2 regiments will walk to a town with room", tone: "warn" });
    expect(guardFacts(onFlag, state).map((fact) => fact.label)).toEqual(["Defended by"]);
  });
});
