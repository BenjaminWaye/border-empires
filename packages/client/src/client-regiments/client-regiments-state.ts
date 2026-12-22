// The House's standing regiments, from the simulation's REGIMENTS push (shared
// regiments/regiments.ts; staging only). Held here, not on ClientState (at its
// 500-line budget): one module-level value, replaced whole by every push. No
// push has arrived on a server without the feature, so the town screen shows
// no Regiments card there.
import { parseRegimentsPayload, type RegimentState } from "@border-empires/shared";

export type ClientRegiments = {
  regiments: RegimentState[];
  /** Server clock minus local clock when the push arrived, to count down ETAs. */
  clockOffsetMs: number;
};

let current: ClientRegiments | undefined;

/** Applies a REGIMENTS push; false when `msg` is not one (or is malformed). */
export const applyRegimentsMessage = (msg: Record<string, unknown>, localNowMs = Date.now()): boolean => {
  const payload = parseRegimentsPayload(msg);
  if (!payload) return false;
  current = payload.enabled ? { regiments: payload.regiments, clockOffsetMs: payload.serverNow - localNowMs } : undefined;
  return true;
};

export const clientRegiments = (): ClientRegiments | undefined => current;

/** Test seam. */
export const resetClientRegiments = (): void => {
  current = undefined;
};
