// An envoy card's Accept goes to the server as an offer of the House's own terms, which the House then takes.
// The confirmation read "Truce offered to X" to a player who had just accepted theirs (fast playtest run 3).
// Remembers whose terms were accepted until the server confirms the request.
//
// Every diplomacy message arrives twice: the game keeps two sockets (control and bulk) and the gateway writes to
// both. So the note is tied to the first confirmed request instead of being spent on it; spent, the second copy
// put "Truce offered" over "Truce answer sent" (fast playtest runs 7 to 11, pt-oldphone).

export type EnvoyTreaty = "truce" | "fealty";

/** An acknowledgement takes a moment; after this the note is a leftover (a refused send), not this request. */
const ACCEPT_NOTE_MS = 30_000;
type AcceptNote = { treaty: EnvoyTreaty; playerId: string; at: number; requestId?: string };
let note: AcceptNote | undefined; // one card at a time

export const noteEnvoyAccepted = (treaty: EnvoyTreaty, playerId: string, nowMs = Date.now()): void => {
  note = { treaty, playerId, at: nowMs };
};

/** True when this confirmed request is an envoy's terms just accepted, however often the server repeats it. */
export const isEnvoyAcceptedRequest = (
  treaty: EnvoyTreaty,
  request: { id: string; toPlayerId: string } | undefined,
  nowMs = Date.now()
): boolean => {
  if (!note || !request || note.treaty !== treaty || note.playerId !== request.toPlayerId) return false;
  if (note.requestId !== undefined) return note.requestId === request.id;
  if (nowMs - note.at >= ACCEPT_NOTE_MS) return false;
  note.requestId = request.id;
  return true;
};

/** Test seam. */
export const resetEnvoyAccepted = (): void => { note = undefined; };
