// The standing-order fields (focus, focusOwnerId, spendCap) a SET_MUSTER writes onto a flag,
// split out of runtime-structure-lifecycle-command-handlers.ts. A SET_MUSTER that keeps the flag's
// mode and sends no focus keeps the flag's orders (the commit card and March re-sends don't know
// them); a new mode without a focus drops them, and focus NONE clears them. See
// packages/shared/src/muster-orders/muster-orders.ts for what each focus does.
import { musterFocusFitsMode, type MusterFocus, type MusterState } from "@border-empires/shared";
import type { SetMusterPayload } from "../runtime-command-parsers.js";

type OrderFields = Pick<MusterState, "focus" | "focusOwnerId" | "spendCap">;

export type MusterOrderFieldsResult = { ok: true; fields: OrderFields } | { ok: false; reason: string };

export const musterOrderFields = (
  payload: SetMusterPayload,
  previous: MusterState | undefined,
  actorId: string,
  /** A House an Inflict losses order may name: one that exists and is no ally of the actor. */
  isTargetableHouse: (playerId: string) => boolean = () => true
): MusterOrderFieldsResult => {
  const keepPrevious = payload.focus === undefined && previous !== undefined && previous.mode === payload.mode;
  const keptFocus = keepPrevious ? previous?.focus : undefined;
  // A kept Inflict losses order whose House has since become an ally (or is gone) is dropped.
  const keptStale = keptFocus === "LOSSES" && previous?.focusOwnerId !== undefined && !isTargetableHouse(previous.focusOwnerId);
  const focus: MusterFocus | undefined =
    payload.focus === undefined ? (keptStale ? undefined : keptFocus) : payload.focus === "NONE" ? undefined : payload.focus;
  if (focus && !musterFocusFitsMode(payload.mode, focus)) return { ok: false, reason: `${focus.toLowerCase()} orders don't go with ${payload.mode}` };
  // Take towns keeps the House it is digging into (pinned by the tick, muster-order-targets.ts) while it
  // stays on Take towns, whether kept or sent again, so an effort change doesn't open a second war.
  const townsPin = focus === "TOWNS" && previous?.focus === "TOWNS" ? previous.focusOwnerId : undefined;
  const focusOwnerId = focus === "LOSSES" ? (payload.focus === undefined ? previous?.focusOwnerId : payload.focusOwnerId) : townsPin;
  if (focus === "LOSSES" && !focusOwnerId) return { ok: false, reason: "name the House to inflict losses on" };
  if (focusOwnerId === actorId) return { ok: false, reason: "a flag can't target your own House" };
  if (focusOwnerId && payload.focus === "LOSSES" && !isTargetableHouse(focusOwnerId)) return { ok: false, reason: "that House can't be targeted" };
  // spendCap: 0 clears, absent keeps (also through a MARCH, which ignores it while it marches so a
  // march saving up for its target isn't starved; runtime-muster-tick.ts), a value sets.
  const spendCap = payload.spendCap === undefined ? previous?.spendCap : payload.spendCap > 0 ? payload.spendCap : undefined;
  return {
    ok: true,
    fields: {
      ...(focus ? { focus } : {}),
      ...(focusOwnerId ? { focusOwnerId } : {}),
      ...(spendCap !== undefined ? { spendCap } : {})
    }
  };
};

/**
 * A flag awaiting orders (MusterState.awaitingOrders) keeps the mark through a SET_MUSTER that gives it none: one
 * that stays on HOLD and names no focus (the commit card's Save, re-staging). Orders sheet's Stay sends focus NONE,
 * which counts as orders and drops it, as does any other mode or focus. Raising the commitment above both the old
 * commitment and what the flag holds drops it too: the mark pauses the flag's refill (runtime-muster-tick.ts), and
 * "stage more" is a request to fill (review of #3362).
 */
export const keptAwaitingOrders = (payload: SetMusterPayload, previous: MusterState | undefined): Pick<MusterState, "awaitingOrders"> => {
  if (!previous?.awaitingOrders || previous.mode !== "HOLD" || payload.mode !== "HOLD" || payload.focus !== undefined) return {};
  const raised = typeof payload.commitManpower === "number" && payload.commitManpower > Math.max(previous.commitManpower ?? 0, previous.amount);
  return raised ? {} : { awaitingOrders: previous.awaitingOrders };
};
