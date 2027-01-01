// Capturing a tile that holds another empire's muster flag takes the troops
// staged on it: the captor gains the flag's manpower (up to their manpower
// ceiling) and the flag's owner loses it. These are the per-player messages
// the simulation sends both sides so the map can show what changed hands
// (apps/simulation/src/muster-capture/muster-capture.ts).

export const MUSTER_CAPTURED_MESSAGE_TYPE = "MUSTER_CAPTURED";
export const MUSTER_LOST_MESSAGE_TYPE = "MUSTER_LOST";

/**
 * Sent to the captor. `amount` was staged on the flag outside its regiments; `gained` is what fit under their
 * ceiling. The flag's regiments fall back or are destroyed; they bring the captor nothing.
 */
export type MusterCapturedPayload = {
  type: typeof MUSTER_CAPTURED_MESSAGE_TYPE;
  x: number;
  y: number;
  amount: number;
  gained: number;
  fromPlayerId: string;
  /** Standing regiments destroyed with the flag; absent when none were. */
  regiments?: number;
  /** Regiments that survived and are marching home. */
  fellBack?: number;
};

/** Sent to the flag's owner. */
export type MusterLostPayload = {
  type: typeof MUSTER_LOST_MESSAGE_TYPE;
  x: number;
  y: number;
  amount: number;
  /** Absent when nobody took the tile: the land under the flag was cut off and let go. */
  byPlayerId?: string;
  /** The flag fell because its land was cut off from supply, not to an attack on it. */
  cutOff?: true;
  /** An Aether Purge struck the tile: no fight, and nobody took the land. */
  purged?: true;
  /** Standing regiments destroyed with the flag; absent when none were. */
  regiments?: number;
  /** Regiments that survived and are marching home. */
  fellBack?: number;
};
