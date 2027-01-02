import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { blockedAttackFillNote } from "../client-muster-blocked-fill/client-muster-blocked-fill.js";
import { musterFillNote } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { musterFlagStatus } from "../client-muster-tile-actions.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { REGIMENTS_FLAG_FILL_NOTE, ownFlagCap } from "./client-regiments-flag-note.js";
import { musterFactsFor } from "../client-hud-v2/client-hud-v2-muster-facts.js";
import { buildMusterActions } from "../client-muster-tile-actions.js";
import { musterBadgeForFlag } from "../client-muster-flag-badge/client-muster-flag-badge.js";

// Owner 2026-12-23, "Regiments only": with regiments on, flags never refill from the pool, so the lines that quoted a
// pool refill time say the flag fills only from regiments.
const regimentsOn = (): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
};

const flagState = () => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 5_000;
  const flag: Tile = { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 20, mode: "HOLD", updatedAt: 0, ratePerMin: 0 } };
  state.tiles.set("5,5", flag);
  state.actionCurrent = { x: 6, y: 5 } as typeof state.actionCurrent;
  return { state, flag };
};

describe("flag lines with regiments on", () => {
  afterEach(() => resetClientRegiments());

  it("the attack sheet says the flag fills only from regiments", () => {
    expect(musterFillNote(180, 30, 1_000)).toBe("Flag fills in ~6m · can be attacked while filling");
    regimentsOn();
    expect(musterFillNote(180, 30, 1_000)).toBe(`${REGIMENTS_FLAG_FILL_NOTE} · can be attacked while filling`);
    expect(musterFillNote(0, 30, 1_000)).toBe("");
  });

  it("a refused attack says the same", () => {
    const { state } = flagState();
    regimentsOn();
    expect(blockedAttackFillNote(state, 120)).toBe(REGIMENTS_FLAG_FILL_NOTE);
  });

  // Owner 2026-12-25: "talk about regiments instead of manpower"; the status repeated the tile's coordinates.
  it("the flag's status talks about regiments, not manpower", () => {
    const { state, flag } = flagState();
    expect(musterFlagStatus(flag, state, 20)).toBe("Holding 20 manpower at (5, 5).");
    regimentsOn();
    expect(musterFlagStatus(flag, state, 20)).not.toMatch(/manpower|Fills only/);
  });

  // Owner 2026-12-23: "Remove the flag capacity it doesn't make sense there is no capacity to a flag when we have
  // regiments."
  it("counts a flag's regiments with no cap, and offers no Grow Flag", () => {
    const { state, flag } = flagState();
    state.manpowerCap = 1_170;
    regimentsOn();
    expect(ownFlagCap(1_170, 0)).toBe(Number.POSITIVE_INFINITY);
    const big: Tile = { ...flag, muster: { ...flag.muster!, amount: 1_300, unfundableTarget: { x: 6, y: 5, required: 900 } } };
    state.tiles.set("5,5", big);
    expect(musterFactsFor(big, state)[0]).toMatchObject({ label: "Flag", value: "No regiments", tone: "warn" });
    expect(buildMusterActions(big, state).map((action) => action.id)).not.toContain("muster_expand_cap");
    expect(musterFlagStatus(big, state, 20)).toContain("Skipping (6, 5): your towns and AFCs hold too few regiments for it.");
    expect(musterFlagStatus(big, state, 20)).not.toContain("Grow Flag");
    // No capacity ring on the map (2D and 3D share this badge): there is nothing to fill toward.
    expect(musterBadgeForFlag(state, "5,5", big, undefined)).toBeUndefined();
    resetClientRegiments();
    expect(musterFactsFor(big, state)[0]?.value).toMatch(/ \/ \d+ manpower$/);
  });
});

