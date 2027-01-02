// Sightings that may bring a House's first-contact card (shared ai-envoy.ts).
// The client doesn't tell AI from human: the first tile of each rival House it
// sees this session goes to the gateway as AI_ENVOY_REQUEST, and the gateway
// answers AI_ENVOY (an AI's envoy or a human House's card) when that House's
// card is due, AI_ENVOY_NONE otherwise. One request is out at a time, so a
// login that shows many Houses at once asks about them one by one.
// A House that saw the player first (HOUSES_SAW_YOU) is asked about the same way, without a tile.
//
// No backfill (owner, 2026-11-29): nothing is asked until the first map load
// is in. Its Houses go first as one AI_ENVOY_SEED: a player the gateway has no
// record for (the first load after this shipped) has them recorded as met
// without a card. Requests follow once the seed is answered.

import { COMPASS_DIRECTIONS, type CompassDirection } from "@border-empires/shared";

/** `at`: the tile the player saw; absent when that House saw the player first. */
export type RivalSighting = { ownerId: string; at?: { x: number; y: number } };
export type AiEnvoyClientPayload =
  | { type: "AI_ENVOY_REQUEST"; targetPlayerId: string; x?: number; y?: number }
  | { type: "AI_ENVOY_SEED"; targetPlayerIds: string[] };
export type AiEnvoyRequestSender = (payload: AiEnvoyClientPayload) => boolean;

/** Houses asked about per session (and in the seed): above any sector's House count; a hard bound regardless. */
export const AI_ENVOY_MAX_ASKED = 256;
/** An unanswered request or seed stops blocking the next one after this long. */
export const AI_ENVOY_REPLY_TIMEOUT_MS = 20_000;
/** How soon a request that couldn't be sent (no socket yet) is tried again. */
export const AI_ENVOY_RETRY_MS = 5_000;

/** Cards per session from Houses that saw the player first: after days away they would stack up. The rest come next time. */
export const AI_ENVOY_MAX_UNPLACED_CARDS = 3;

/** "map": waiting for the first map load; "seed": its seed is due or out; "live": requests go. */
type Phase = "map" | "seed" | "live";

const asked = new Set<string>();
const seedIds: string[] = [];
const waiting: RivalSighting[] = [];
let phase: Phase = "map";
let unplacedCards = 0;
let send: AiEnvoyRequestSender | undefined;
/** A House id while its request is out, or SEED while the seed is. */
const SEED = "\u0000seed";
let inFlight: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const clearTimer = (): void => {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
};

const sendOrRetry = (payload: AiEnvoyClientPayload, awaiting: string): boolean => {
  if (!send?.(payload)) {
    timer = setTimeout(() => { timer = undefined; pump(); }, AI_ENVOY_RETRY_MS);
    return false;
  }
  inFlight = awaiting;
  timer = setTimeout(() => { timer = undefined; replyArrived(awaiting); }, AI_ENVOY_REPLY_TIMEOUT_MS);
  return true;
};

const pump = (): void => {
  if (!send || inFlight !== undefined || timer !== undefined || phase === "map") return;
  if (phase === "seed") {
    sendOrRetry({ type: "AI_ENVOY_SEED", targetPlayerIds: [...seedIds] }, SEED);
    return;
  }
  const index = waiting.findIndex((entry) => entry.at !== undefined || unplacedCards < AI_ENVOY_MAX_UNPLACED_CARDS);
  const next = waiting[index];
  if (next && sendOrRetry({ type: "AI_ENVOY_REQUEST", targetPlayerId: next.ownerId, ...next.at }, next.ownerId)) waiting.splice(index, 1);
};

const replyArrived = (awaiting: string): void => {
  if (inFlight !== awaiting) return;
  inFlight = undefined;
  clearTimer();
  if (awaiting === SEED) phase = "live";
  pump();
};

/** Another House not asked about yet this session: not the player, an ally or the Insurgents. */
const shouldAsk = (ownerId: string | undefined, me: string | undefined, allies: readonly string[]): ownerId is string =>
  Boolean(ownerId && me && ownerId !== me && !ownerId.startsWith("barbarian-") && !allies.includes(ownerId)) && !asked.has(ownerId!) && asked.size < AI_ENVOY_MAX_ASKED;

/**
 * A tile just seen, or seen changing hands. Queues its owner once per session
 * when it is another House: not the player, an ally or the Insurgents.
 * `initial`: it came with a full map load; before the first one is in, such
 * Houses also go into the no-backfill seed.
 */
export const noteRivalTileSeen = (
  tile: { ownerId?: string | undefined; x: number; y: number } | undefined,
  me: string | undefined,
  allies: readonly string[] = [],
  options: { initial?: boolean } = {}
): void => {
  if (!tile?.ownerId || tile.ownerId === me) return; // most tiles of a map load
  // It saw us first and now we see it too: the card can say where, and on the first map load it was already met.
  const saidSeen = waiting.find((entry) => entry.ownerId === tile.ownerId && !entry.at);
  if (saidSeen) {
    saidSeen.at = { x: tile.x, y: tile.y };
    if (options.initial && phase === "map") seedIds.push(saidSeen.ownerId);
    pump();
    return;
  }
  if (!shouldAsk(tile.ownerId, me, allies)) return;
  asked.add(tile.ownerId);
  if (options.initial && phase === "map") seedIds.push(tile.ownerId);
  waiting.push({ ownerId: tile.ownerId, at: { x: tile.x, y: tile.y } });
  pump();
};

/** Which way each such House lies, as the server last said (bounded by its House list). */
let directions: Readonly<Record<string, CompassDirection>> = {};

/** The `directions` of HOUSES_SAW_YOU; anything that isn't a compass direction is dropped. */
export const noteHouseDirections = (raw: unknown): void => {
  const known: readonly unknown[] = COMPASS_DIRECTIONS;
  directions = Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).filter((entry): entry is [string, CompassDirection] => known.includes(entry[1])));
};

export const houseDirection = (houseId: string): CompassDirection | undefined => directions[houseId];

/** Every House that said which way it lies, in the server's order. */
export const houseDirections = (): ReadonlyArray<readonly [houseId: string, direction: CompassDirection]> => Object.entries(directions);

/**
 * HOUSES_SAW_YOU: these Houses have seen the player's land. The ones not in sight yet are asked about with no
 * tile, after the seed, so their card says who they are and roughly which way, never where.
 */
export const noteSeenByHouses = (houseIds: readonly string[], me: string | undefined, allies: readonly string[] = []): void => {
  for (const ownerId of houseIds) {
    if (!shouldAsk(ownerId, me, allies)) continue;
    asked.add(ownerId);
    waiting.push({ ownerId });
  }
  pump();
};

/** A full map load (bootstrap snapshot) has been applied: the first one releases the seed. */
export const noteInitialMapLoaded = (): void => {
  if (phase !== "map") return;
  phase = "seed";
  pump();
};

/** Wired once the socket can send; sightings wait for it. */
export const setAiEnvoyRequestSender = (sender: AiEnvoyRequestSender | undefined): void => {
  send = sender;
  pump();
};

/** AI_ENVOY or AI_ENVOY_NONE arrived for `targetPlayerId`: the next sighting may go. `unplacedCard`: a card that names no place. */
export const aiEnvoyReplyReceived = (targetPlayerId: string, unplacedCard = false): void => {
  if (unplacedCard) unplacedCards += 1;
  replyArrived(targetPlayerId);
};

/** AI_ENVOY_SEED_DONE arrived: requests may go. */
export const aiEnvoySeedAnswered = (): void => replyArrived(SEED);

/** Test-only. */
export const resetAiEnvoyContactForTests = (): void => {
  asked.clear();
  seedIds.length = 0;
  waiting.length = 0;
  phase = "map";
  unplacedCards = 0;
  directions = {};
  send = undefined;
  inFlight = undefined;
  clearTimer();
};
