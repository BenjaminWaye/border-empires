// With standing regiments on (owner 2026-12-23, "Regiments only"), a human's muster flag never refills from the
// pool: it holds what regiments bring it (runtime-muster-tick.ts, muster-fill-pause.ts). The lines that quoted a
// pool refill time ("Flag fills in ~6m") say so instead. On by the same signal as the Regiments card: the server
// has sent a REGIMENTS push (client-regiments-state.ts).
import { musterFlagCap } from "@border-empires/shared";
import { clientRegiments } from "./client-regiments-state.js";

export const REGIMENTS_FLAG_FILL_NOTE = "Flag fills only from regiments: send one from a town or AFC";

/** True when the server runs standing regiments, so flags don't fill from the pool. */
export const flagsFillFromRegimentsOnly = (): boolean => clientRegiments() !== undefined;

/** One name for one thing: the town screen says "Raise flag", so the tile and the guide do too with regiments on. */
export const raiseFlagLabel = (): string => (flagsFillFromRegimentsOnly() ? "Raise flag" : "Stage Muster");

/**
 * How much your flag can hold. With regiments on there is no cap (owner 2026-12-23: "there is no capacity to a
 * flag when we have regiments"): it holds whatever regiments bring it, so this is Infinity; screens show the
 * amount alone. Otherwise the flag's own cap (musterFlagCap). Server side: musterFlagCapFor in muster-fill-pause.ts.
 */
export const ownFlagCap = (manpowerCap: number, capLevel: number | undefined): number =>
  flagsFillFromRegimentsOnly() ? Number.POSITIVE_INFINITY : musterFlagCap(manpowerCap, capLevel);
