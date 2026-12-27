import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { persistentAlertsForState } from "../client-persistent-alerts/client-persistent-alerts.js";
import type { Tile } from "../client-types.js";
import { exposedFlagNote, guardFacts, guardingRegiments } from "./client-regiments-guard.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

// Playtest 2026-12-27: nothing said what defends a tile, or that a flag on frontier land falls with its regiments.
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

  it("warns about regiments on a frontier flag, and only there", () => {
    const frontier = plot(13, 10, { ownershipState: "FRONTIER", ...flag(2) });
    expect(exposedFlagNote(frontier, state)).toBe("");
    push([]);
    expect(exposedFlagNote(frontier, state)).toBe("One attack on this frontier tile destroys 2 regiments. Garrison it or send them home.");
    expect(guardFacts(frontier, state)).toEqual([{ label: "At risk", value: "One attack destroys 2 regiments", tone: "warn" }]);
    expect(exposedFlagNote(plot(13, 10, flag(2)), state)).toBe("");
    expect(exposedFlagNote({ ...frontier, ...flag(0) }, state)).toBe("");
    expect(exposedFlagNote({ ...frontier, ...flag(2, "rival") }, state)).toBe("");
  });

  it("warns when a flag's regiment has lost its home, and stops advising to send it there", () => {
    push([]);
    const fallen = { me: "me", tiles: new Map([["10,10", { ...city, ownerId: "rival" }]]) };
    const lost = { label: "Home lost", value: "2 regiments are lost if sent home", tone: "warn" };
    expect(guardFacts(plot(13, 10, flag(2)), fallen)).toEqual([lost, { label: "Defended by", value: "Militia only · no regiment within 3 tiles" }]);
    const frontier = plot(13, 10, { ownershipState: "FRONTIER", ...flag(2) });
    expect(guardFacts(frontier, fallen)[0]).toEqual(lost);
    expect(exposedFlagNote(frontier, fallen)).toBe("One attack on this frontier tile destroys 2 regiments. Garrison it.");
    expect(guardFacts(plot(13, 10, flag(2)), state)).toHaveLength(1);
  });

  it("turns the flag's map alert red", () => {
    push([]);
    const alerts = persistentAlertsForState({ me: "me", waypoint: [], tiles: new Map([["13,10", plot(13, 10, { ownershipState: "FRONTIER", ...flag(2) })]]) });
    expect(alerts).toMatchObject([{ id: "muster_active:13,10", title: "Flag at risk", severity: "error" }]);
  });
});
