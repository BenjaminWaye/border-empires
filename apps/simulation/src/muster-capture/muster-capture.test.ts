import type { DomainPlayer } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { readAwayLedger } from "../welcome-back/welcome-back-ledger.js";
import { reportFlagCutOff, applyMusterFlagCapture, type MusterCaptureContext } from "./muster-capture.js";

const player = (id: string, manpower: number, isAi = false): DomainPlayer => ({ id, isAi, points: 0, manpower, techIds: new Set(), allies: new Set() });

const harness = (players: DomainPlayer[], cap = 1_000) => {
  const messages: Array<{ playerId: string; messageType: string }> = [];
  const impacts: Array<{ kind: string; playerId: string }> = [];
  const context: MusterCaptureContext = {
    players: new Map(players.map((p) => [p.id, p])),
    playerManpowerCap: () => cap,
    now: () => 1_000,
    emitEvent: (event) => { messages.push({ playerId: event.playerId, messageType: event.messageType }); },
    recordPersonalImpact: (event) => { impacts.push(event); }
  };
  return { context, messages, impacts };
};

const flag = (ownerId: string, amount: number) => ({ ownerId, amount, mode: "HOLD" as const, updatedAt: 0 });

describe("applyMusterFlagCapture", () => {
  it("destroys a flag barbarians take: nobody gains, the owner still learns what they lost", () => {
    const owner = player("p1", 0);
    const { context, messages, impacts } = harness([owner]);
    const result = applyMusterFlagCapture(context, { commandId: "c", captorId: "barbarian-1", x: 1, y: 2, muster: flag("p1", 40) });
    expect(result).toEqual({ amount: 40, gained: 0, flagOwnerId: "p1" });
    expect(messages).toEqual([{ playerId: "p1", messageType: "MUSTER_LOST" }]);
    expect(impacts.map((i) => i.kind)).toEqual(["MUSTER_LOST"]);
  });

  it("tells the owner how many regiments fell with the flag", () => {
    const { context } = harness([player("p1", 0), player("ai-1", 0, true)]);
    const payloads: string[] = [];
    const regiments = ["a", "b"].map((id) => ({ id, homeX: 1, homeY: 1, size: 100 }));
    applyMusterFlagCapture({ ...context, emitEvent: (event) => { payloads.push(event.payloadJson); } }, { commandId: "c", captorId: "ai-1", x: 1, y: 2, fought: ["a", "b"], muster: { ...flag("p1", 10), regiments: regiments.map((r) => ({ ...r, size: 5 })) } });
    expect(JSON.parse(payloads[0]!)).toMatchObject({ type: "MUSTER_LOST", amount: 10, regiments: 2 });
    expect(context.players.get("p1")?.regiments).toBeUndefined();
  });

  // Six-player playtest 2027-01-04 (pt-explorer): one Insurgent strike took three whole regiments.
  it("an army overrun with its flag falls back home at half strength", () => {
    const owner = player("p1", 0);
    const { context, impacts } = harness([owner]);
    const payloads: string[] = [];
    const regiments = ["a", "b", "c"].map((id) => ({ id, homeX: 9, homeY: 2, size: id === "c" ? 15 : 100, wins: 3, no: 7, resting: true as const }));
    applyMusterFlagCapture({ ...context, emitEvent: (event) => { payloads.push(event.payloadJson); } }, { commandId: "c", captorId: "barbarian-1", x: 1, y: 2, muster: { ...flag("p1", 215), regiments } });
    expect(owner.regiments?.map((r) => [r.id, r.size, r.status, r.returning, r.targetX, r.fromX, r.wins, r.no])).toEqual([["a", 50, "MARCHING", true, 9, 1, 3, 7], ["b", 50, "MARCHING", true, 9, 1, 3, 7]]);
    expect(JSON.parse(payloads[0]!)).toMatchObject({ type: "MUSTER_LOST", amount: 115, regiments: 1, fellBack: 2 });
    expect(impacts).toEqual([expect.objectContaining({ kind: "MUSTER_LOST", regiments: 1, fellBack: 2 })]);
    expect(readAwayLedger(owner)?.regimentsLost).toBe(1);
  });

  it("regiments that fought for the tile keep what the battle left them", () => {
    const owner = player("p1", 0);
    const { context } = harness([owner, player("p2", 0)]);
    const regiments = [{ id: "a", homeX: 9, homeY: 2, size: 62 }, { id: "b", homeX: 9, homeY: 2, size: 80 }];
    applyMusterFlagCapture(context, { commandId: "c", captorId: "p2", x: 1, y: 2, fought: ["a"], muster: { ...flag("p1", 142), regiments } });
    expect(owner.regiments?.map((r) => r.size)).toEqual([62, 40]);
    expect(context.players.get("p2")?.manpower).toBe(0);
  });

  it("regiments fall back even when the flag's own fights had reserved all it held", () => {
    const owner = player("p1", 0);
    const { context } = harness([owner]);
    applyMusterFlagCapture(context, { commandId: "c", captorId: "barbarian-1", x: 1, y: 2, muster: { ...flag("p1", 0), regiments: [{ id: "a", homeX: 9, homeY: 2, size: 100 }] } });
    expect(owner.regiments?.map((r) => r.size)).toEqual([50]);
  });

  it("tells the owner about regiments lost on cut-off land, and counts them for the absence report", () => {
    const owner = player("p1", 0);
    const { context, messages, impacts } = harness([owner]);
    const regiments = ["a", "b"].map((id) => ({ id, homeX: 1, homeY: 1, size: 100 }));
    reportFlagCutOff(context, { commandId: "c", x: 1, y: 2, muster: { ...flag("p1", 200)!, regiments } });
    expect(messages).toEqual([{ playerId: "p1", messageType: "MUSTER_LOST" }]);
    expect(impacts).toEqual([expect.objectContaining({ kind: "MUSTER_LOST", cutOff: true, regiments: 2 })]);
    expect(readAwayLedger(owner)?.regimentsLost).toBe(2);
    expect(owner.manpower).toBe(0);
  });

  // 2026-12-27, left to us by the owner: destroyed regiments are gone, they don't fill the captor's pool.
  it("gives the captor only the manpower that was in no regiment, and says how many regiments fell", () => {
    const captor = player("p1", 0);
    const { context } = harness([captor, player("p2", 0)]);
    const payloads: string[] = [];
    const regiments = ["a", "b"].map((id) => ({ id, homeX: 1, homeY: 1, size: 100 }));
    const result = applyMusterFlagCapture({ ...context, emitEvent: (event) => { payloads.push(event.payloadJson); } }, { commandId: "c", captorId: "p1", x: 1, y: 2, fought: ["a", "b"], muster: { ...flag("p2", 40), regiments: regiments.map((r) => ({ ...r, size: 5 })) } });
    expect(result?.gained).toBe(30);
    expect(captor.manpower).toBe(30);
    expect(JSON.parse(payloads[0]!)).toMatchObject({ type: "MUSTER_CAPTURED", amount: 30, gained: 30, regiments: 2 });
  });

  it("credits an AI captor but sends AI empires no message or Chronicle entry", () => {
    const captor = player("ai-1", 0, true);
    const owner = player("ai-2", 0, true);
    const { context, messages, impacts } = harness([captor, owner]);
    applyMusterFlagCapture(context, { commandId: "c", captorId: "ai-1", x: 1, y: 2, muster: flag("ai-2", 25) });
    expect(captor.manpower).toBe(25);
    expect(messages).toEqual([]);
    expect(impacts).toEqual([]);
  });

  it("never pushes down a captor already above their ceiling", () => {
    const captor = player("p1", 180);
    const { context } = harness([captor, player("p2", 0)], 100);
    const result = applyMusterFlagCapture(context, { commandId: "c", captorId: "p1", x: 0, y: 0, muster: flag("p2", 30) });
    expect(captor.manpower).toBe(180);
    expect(result?.gained).toBe(0);
  });

  it("ignores an empty flag and the captor's own flag", () => {
    const captor = player("p1", 5);
    const { context, messages } = harness([captor, player("p2", 0)]);
    expect(applyMusterFlagCapture(context, { commandId: "c", captorId: "p1", x: 0, y: 0, muster: flag("p2", 0) })).toBeUndefined();
    expect(applyMusterFlagCapture(context, { commandId: "c", captorId: "p1", x: 0, y: 0, muster: flag("p1", 30) })).toBeUndefined();
    expect(captor.manpower).toBe(5);
    expect(messages).toEqual([]);
  });

  it("keeps a captor's reserve overflow: the gain clamps to cap plus overflow, not the bare cap", () => {
    const captor = { ...player("p1", 150), waystationManpowerOverflow: 50 };
    const { context } = harness([captor, player("p2", 0)], 100);
    const result = applyMusterFlagCapture(context, { commandId: "c", captorId: "p1", x: 0, y: 0, muster: flag("p2", 30) });
    expect(captor.manpower).toBe(150);
    expect(captor.waystationManpowerOverflow).toBe(50);
    expect(result?.gained).toBe(0);
  });

  // PR #3225 review: a flag on an ally's land fell to the owner's other ally, who pocketed its troops.
  it("sends the troops home when the captor is the flag owner's ally", () => {
    const owner = player("p1", 100);
    const captor = { ...player("p3", 0), allies: new Set(["p1"]) };
    const { context, messages } = harness([owner, captor]);
    expect(applyMusterFlagCapture(context, { commandId: "c", captorId: "p3", x: 1, y: 2, muster: flag("p1", 40) })).toBeUndefined();
    expect(owner.manpower).toBe(140);
    expect(captor.manpower).toBe(0);
    expect(messages).toEqual([]);
    // Its regiments go home whole; only what is in none goes to the pool.
    applyMusterFlagCapture(context, { commandId: "d", captorId: "p3", x: 1, y: 2, muster: { ...flag("p1", 110), regiments: [{ id: "a", homeX: 9, homeY: 2, size: 100 }] } });
    expect(owner.manpower).toBe(150);
    expect(owner.regiments?.map((r) => [r.size, r.returning])).toEqual([[100, true]]);
  });

  it("counts the regiments that fell with a flag for the owner's welcome-back summary", () => {
    const owner = player("p1", 0);
    const { context } = harness([owner]);
    const regiments = ["a", "b"].map((id) => ({ id, homeX: 1, homeY: 1, size: 100 }));
    applyMusterFlagCapture(context, { commandId: "c", captorId: "barbarian-1", x: 1, y: 2, fought: ["a", "b"], muster: { ...flag("p1", 10), regiments: regiments.map((r) => ({ ...r, size: 5 })) } });
    expect(readAwayLedger(owner)?.regimentsLost).toBe(2);
  });
});
