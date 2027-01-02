// Owner 2026-12-23: "I'd like to be able to see the damage that each regiment has taken and I'd like to see a timer
// for regiments are training when I press train regiments from the flag", and "a flag with no regiments attached
// needs a clear toast or warning so the player can see that".
import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townRegimentsCardHtml } from "../client-hud-v2/client-hud-v2-town-regiments.js";
import { persistentAlertsForState } from "../client-persistent-alerts/client-persistent-alerts.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { regimentFlagActions } from "./client-regiments-flag-actions.js";
import { createEmptyFlagAnnouncer, emptyFlagNote } from "./client-regiments-empty-flag.js";
import { regimentStrengthText } from "./client-regiments-strength.js";

const NOW = 1_000;
const push = (regiments: RegimentState[]): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments }, NOW);
};
const stationed = (id: string, size: number): RegimentState => ({ id, homeX: 2, homeY: 0, size, status: "STATIONED" });

const setup = (flagAmount = 0) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_000;
  const flag: Tile = { x: 10, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: flagAmount, mode: "HOLD", updatedAt: 0 } };
  const town = { x: 2, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } } as Tile;
  state.tiles.set("10,0", flag);
  state.tiles.set("2,0", town);
  return { state, flag, town };
};

describe("each regiment's damage", () => {
  afterEach(() => resetClientRegiments());

  it("reads full or hurt", () => {
    expect(regimentStrengthText({ size: 100 })).toBe("100 strength");
    expect(regimentStrengthText({ size: 64 })).toBe("64 of 100 · lost 36");
  });

  it("shows on the town's Regiments card and on Call Regiment", () => {
    const { state, flag, town } = setup();
    push([stationed("hurt", 64), stationed("whole", 100)]);
    const card = townRegimentsCardHtml(state, town, NOW);
    expect(card).toContain("Ready · 64 of 100");
    // Strength is a bar (client-regiments-roster.ts); a whole regiment needs no number.
    expect(card).toContain('aria-label="Full strength"');
    expect(card).not.toContain("Ready · 100");
    const call = regimentFlagActions(flag, state, NOW).find((action) => action.id === "muster_call_regiment");
    expect(call?.detail).toMatch(/64 of 100 · lost 36|100 strength/);
  });
});

describe("the flag's Train Regiment row", () => {
  afterEach(() => resetClientRegiments());

  const trainRow = (state: ReturnType<typeof setup>["state"], flag: Tile) =>
    regimentFlagActions(flag, state, NOW).find((action) => action.id === "muster_train_regiment");

  it("shows its cost and town while nothing trains", () => {
    const { state, flag } = setup();
    push([]);
    expect(trainRow(state, flag)?.cost).toBe("100 MP · at town");
  });

  it("counts down on the row itself once a regiment trains", () => {
    const { state, flag } = setup();
    push([{ id: "t1", homeX: 2, homeY: 0, size: 100, status: "TRAINING", readyAt: NOW + 45_000 }]);
    expect(trainRow(state, flag)?.cost).toBe("Ready in 45s");
    push([
      { id: "t1", homeX: 2, homeY: 0, size: 100, status: "TRAINING", readyAt: NOW + 45_000 },
      { id: "t2", homeX: 2, homeY: 0, size: 100, status: "TRAINING", readyAt: NOW + 105_000 }
    ]);
    expect(trainRow(state, flag)?.cost).toBe("2 training · next in 45s");
  });
});

describe("a flag with no regiments", () => {
  afterEach(() => resetClientRegiments());

  it("warns while it holds none and none is marching to it", () => {
    push([]);
    expect(emptyFlagNote({ x: 10, y: 0, amount: 0 })).toBe("No regiments: this flag can't attack. Call or train one.");
    expect(emptyFlagNote({ x: 10, y: 0, amount: 100 })).toBe("");
    push([{ id: "m", homeX: 2, homeY: 0, size: 100, status: "MARCHING", targetX: 10, targetY: 0, arrivesAt: NOW + 6_000 }]);
    expect(emptyFlagNote({ x: 10, y: 0, amount: 0 })).toBe("");
  });

  it("does not warn while regiments are off", () => {
    expect(emptyFlagNote({ x: 10, y: 0, amount: 0 })).toBe("");
  });

  it("is a red map alert", () => {
    const { state } = setup();
    push([]);
    const alert = persistentAlertsForState(state).find((entry) => entry.kind === "muster_active");
    expect(alert).toMatchObject({ title: "Flag has no regiments", severity: "error" });
  });

  it("toasts once as it runs out, and again only after it has held regiments", () => {
    push([]);
    const announce = createEmptyFlagAnnouncer();
    const empty = [{ x: 10, y: 0, amount: 0 }];
    announce([{ x: 10, y: 0, amount: 100 }], true, 0);
    expect(announce(empty, false, 1_000)).toBeUndefined();
    expect(announce(empty, true, 5_000)).toMatchObject({ title: "Flag has no regiments", focus: { x: 10, y: 0 } });
    expect(announce(empty, true, 6_000)).toBeUndefined();
    announce([{ x: 10, y: 0, amount: 200 }], true, 7_000);
    announce(empty, true, 8_000);
    expect(announce(empty, true, 12_000)?.title).toBe("Flag has no regiments");
  });

  // Six-player playtest 2026-12-30 (pt-predator): the toast came up over a flag its four regiments had just reached.
  it("stays quiet between a regiment's arrival and the flag's own update", () => {
    const announce = createEmptyFlagAnnouncer();
    push([{ id: "a", homeX: 2, homeY: 0, size: 100, status: "MARCHING", targetX: 10, targetY: 0, arrivesAt: NOW }]);
    announce([{ x: 10, y: 0, amount: 0 }], true, 0);
    push([]);
    expect(announce([{ x: 10, y: 0, amount: 0 }], true, 220)).toBeUndefined();
    expect(announce([{ x: 10, y: 0, amount: 100 }], true, 440)).toBeUndefined();
    expect(announce([{ x: 10, y: 0, amount: 0 }], true, 5_000)).toBeUndefined();
  });
});
