// Sightings that may bring an AI House's envoy (shared ai-envoy.ts). The
// client can't tell an AI House from a human one, so the first tile of each
// rival House it sees this session goes to the gateway as AI_ENVOY_REQUEST;
// the gateway answers AI_ENVOY for an AI House whose envoy is due, and
// AI_ENVOY_NONE otherwise. One request is out at a time, so a login that
// shows many Houses at once asks about them one by one.

export type RivalSighting = { ownerId: string; x: number; y: number };
export type AiEnvoyRequestSender = (payload: { type: "AI_ENVOY_REQUEST"; targetPlayerId: string; x: number; y: number }) => boolean;

/** Houses asked about per session: above any sector's House count; a hard bound regardless. */
export const AI_ENVOY_MAX_ASKED = 512;
/** An unanswered request stops blocking the next one after this long. */
export const AI_ENVOY_REPLY_TIMEOUT_MS = 20_000;
/** How soon a request that couldn't be sent (no socket yet) is tried again. */
export const AI_ENVOY_RETRY_MS = 5_000;

const asked = new Set<string>();
const waiting: RivalSighting[] = [];
let send: AiEnvoyRequestSender | undefined;
let inFlight: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const clearTimer = (): void => {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
};

const pump = (): void => {
  if (!send || inFlight !== undefined || timer !== undefined) return;
  const next = waiting[0];
  if (!next) return;
  if (!send({ type: "AI_ENVOY_REQUEST", targetPlayerId: next.ownerId, x: next.x, y: next.y })) {
    timer = setTimeout(() => { timer = undefined; pump(); }, AI_ENVOY_RETRY_MS);
    return;
  }
  waiting.shift();
  inFlight = next.ownerId;
  timer = setTimeout(() => { timer = undefined; inFlight = undefined; pump(); }, AI_ENVOY_REPLY_TIMEOUT_MS);
};

/**
 * A tile just seen, or seen changing hands. Queues its owner once per session
 * when it is another House: not the player, an ally or the Insurgents.
 */
export const noteRivalTileSeen = (
  tile: { ownerId?: string | undefined; x: number; y: number } | undefined,
  me: string | undefined,
  allies: readonly string[] = []
): void => {
  const ownerId = tile?.ownerId;
  if (!ownerId || !me || ownerId === me || ownerId.startsWith("barbarian-") || allies.includes(ownerId)) return;
  if (asked.has(ownerId) || asked.size >= AI_ENVOY_MAX_ASKED) return;
  asked.add(ownerId);
  waiting.push({ ownerId, x: tile.x, y: tile.y });
  pump();
};

/** Wired once the socket can send; sightings from the initial map load wait for it. */
export const setAiEnvoyRequestSender = (sender: AiEnvoyRequestSender | undefined): void => {
  send = sender;
  pump();
};

/** AI_ENVOY or AI_ENVOY_NONE arrived for `targetPlayerId`: the next sighting may go. */
export const aiEnvoyReplyReceived = (targetPlayerId: string): void => {
  if (inFlight !== targetPlayerId) return;
  inFlight = undefined;
  clearTimer();
  pump();
};

/** Test-only. */
export const resetAiEnvoyContactForTests = (): void => {
  asked.clear();
  waiting.length = 0;
  send = undefined;
  inFlight = undefined;
  clearTimer();
};
