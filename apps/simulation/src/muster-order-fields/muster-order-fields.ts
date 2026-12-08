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
  actorId: string
): MusterOrderFieldsResult => {
  const keepPrevious = payload.focus === undefined && previous !== undefined && previous.mode === payload.mode;
  const focus: MusterFocus | undefined =
    payload.focus === undefined ? (keepPrevious ? previous?.focus : undefined) : payload.focus === "NONE" ? undefined : payload.focus;
  if (focus && !musterFocusFitsMode(payload.mode, focus)) return { ok: false, reason: `${focus.toLowerCase()} orders don't go with ${payload.mode}` };
  const focusOwnerId = focus === "LOSSES" ? (payload.focus === undefined ? previous?.focusOwnerId : payload.focusOwnerId) : undefined;
  if (focus === "LOSSES" && !focusOwnerId) return { ok: false, reason: "name the House to inflict losses on" };
  if (focusOwnerId === actorId) return { ok: false, reason: "a flag can't target your own House" };
  // spendCap: 0 clears, absent keeps (whatever the mode), a value sets.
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
