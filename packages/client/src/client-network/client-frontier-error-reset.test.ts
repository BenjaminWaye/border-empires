import { describe, expect, it } from "vitest";
import { resetFrontierActionStateAfterError } from "./client-frontier-error-reset.js";
import type { ClientState } from "../client-state/client-state.js";

const stateWithFiredMusterAttack = (): ClientState =>
  ({
    capture: { startAt: 0, resolvesAt: 1, target: { x: 156, y: 12 } },
    pendingCombatReveal: undefined,
    actionInFlight: true,
    actionAcceptedAck: false,
    combatStartAck: false,
    actionAcceptTimeoutHandledAt: 0,
    actionStartedAt: 1,
    actionTargetKey: "156,12",
    actionCurrent: { x: 156, y: 12, retries: 0, actionType: "ATTACK", commandId: "c-1", clientSeq: 2 },
    // Fired ("locked" phase): transit entry with no deferred send left.
    musterTransitByCommand: new Map([
      ["c-1", { musterX: 156, musterY: 11, marchToX: 156, marchToY: 11, targetX: 156, targetY: 12, transitStartAt: 0, transitEndsAt: 2_000, manpower: 30 }],
      // An earlier attack on the same tile, already locked: the rejection of
      // c-1 (LOCKED, the tile is taken) must not free its reservation.
      ["c-0", { musterX: 150, musterY: 11, marchToX: 156, marchToY: 11, targetX: 156, targetY: 12, transitStartAt: 0, transitEndsAt: 2_000, manpower: 30 }]
    ]),
    deferredAttackByCommand: new Map(),
    frontierSyncWaitUntilByTarget: new Map()
  }) as unknown as ClientState;

describe("resetFrontierActionStateAfterError", () => {
  // Regression: a LOCKED rejection of a muster-funded attack left the flag's
  // transit entry behind, so the flag read as busy for 30s and the next
  // attack parked as "mustering" while the flag over-filled (60 -> 150).
  it("frees the funding flag's transit entry when the server rejects the attack", () => {
    const state = stateWithFiredMusterAttack();
    resetFrontierActionStateAfterError(state, {
      errorCode: "LOCKED",
      cooldownRemainingMs: undefined,
      failedCurrentKey: "156,12",
      failedTargetKey: "156,12",
      clearLateFrontierAck: () => {}
    });
    expect(state.musterTransitByCommand.has("c-1")).toBe(false);
    expect(state.musterTransitByCommand.has("c-0")).toBe(true);
    expect(state.actionInFlight).toBe(false);
    expect(state.actionCurrent).toBeUndefined();
    expect(state.frontierSyncWaitUntilByTarget.has("156,12")).toBe(true);
  });
});

// First-15 playtest round 3 (pt-strategist): Expand To took 10 manpower off the gauge at send, the server refused
// it, and the gauge stayed 10 short. The server charges only an accepted EXPAND, so the client gives it back.
describe("resetFrontierActionStateAfterError: a refused Expand To", () => {
  const stateWithSentExpand = (accepted: boolean): ClientState =>
    ({
      capture: { startAt: 0, resolvesAt: 1, target: { x: 4, y: 5 }, actionType: "EXPAND" },
      pendingCombatReveal: undefined,
      actionInFlight: true,
      actionAcceptedAck: accepted,
      combatStartAck: false,
      actionAcceptTimeoutHandledAt: 0,
      actionStartedAt: 1,
      actionTargetKey: "4,5",
      actionCurrent: { x: 4, y: 5, retries: 0, actionType: "EXPAND", commandId: "c-9", clientSeq: 3, expandManpowerCharged: 35 },
      musterTransitByCommand: new Map(),
      deferredAttackByCommand: new Map(),
      frontierSyncWaitUntilByTarget: new Map(),
      manpower: 3_224,
      expandManpowerCost: 10
    }) as unknown as ClientState;
  const reject = (state: ClientState): void =>
    resetFrontierActionStateAfterError(state, { errorCode: "NOT_ADJACENT", cooldownRemainingMs: undefined, failedCurrentKey: "4,5", failedTargetKey: "4,5", clearLateFrontierAck: () => {} });

  it("gives back exactly the manpower taken at send (that tile's distance price, not the base price)", () => {
    const state = stateWithSentExpand(false);
    reject(state);
    expect(state.manpower).toBe(3_259);
  });

  it("gives nothing back for an order the server had already accepted (and charged)", () => {
    const state = stateWithSentExpand(true);
    reject(state);
    expect(state.manpower).toBe(3_224);
  });
});
