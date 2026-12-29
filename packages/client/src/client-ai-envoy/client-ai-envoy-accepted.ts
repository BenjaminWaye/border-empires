// An envoy card's "Accept truce" goes to the server as an offer of the House's own terms, which it then takes.
// The confirmation read "Truce offered to X" to a player who had just accepted theirs (fast playtest run 3).
// Remembers whose terms were accepted until the server confirms the request.

/** An acknowledgement takes a moment; after this the note is a leftover (a refused send), not this request. */
const ACCEPT_NOTE_MS = 30_000;
const acceptedAt = new Map<string, number>();

export const noteEnvoyTruceAccepted = (playerId: string, nowMs = Date.now()): void => {
  acceptedAt.clear(); // one card at a time
  acceptedAt.set(playerId, nowMs);
};

/** True once, when the confirmed truce request to `playerId` is an envoy's terms just accepted. */
export const takeEnvoyTruceAccepted = (playerId: string | undefined, nowMs = Date.now()): boolean => {
  const at = playerId === undefined ? undefined : acceptedAt.get(playerId);
  if (playerId !== undefined) acceptedAt.delete(playerId);
  return at !== undefined && nowMs - at < ACCEPT_NOTE_MS;
};
