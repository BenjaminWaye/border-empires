// With standing regiments on (owner 2026-12-23, "Regiments only"), a human's muster flag never refills from the
// pool: it holds what regiments bring it (runtime-muster-tick.ts, muster-fill-pause.ts). The lines that quoted a
// pool refill time ("Flag fills in ~6m") say so instead. On by the same signal as the Regiments card: the server
// has sent a REGIMENTS push (client-regiments-state.ts).
import { clientRegiments } from "./client-regiments-state.js";

export const REGIMENTS_FLAG_FILL_NOTE = "Flag fills only from regiments: send one from a town or AFC";

/** True when the server runs standing regiments, so flags don't fill from the pool. */
export const flagsFillFromRegimentsOnly = (): boolean => clientRegiments() !== undefined;
