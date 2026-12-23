import { createHash } from "node:crypto";

import {
  WAYSTATION_COSMETIC_DROP_CHANCE,
  WAYSTATION_COSMETIC_DROPS_PER_CONTEST,
  WAYSTATION_DROP_COSMETIC_IDS,
  type CosmeticId
} from "@border-empires/shared";

import type { CosmeticGrantRecord } from "../account-cosmetics/account-cosmetics-store.js";

// Waystation cosmetic drops (owner decisions 2026-12-21, docs/cosmetics.md
// "Found in waystations"). When a human House opens a waystation it keeps the
// waystation's own reward and may also be given one waystation cosmetic it
// does not own, for good:
// - never to AI Houses;
// - guaranteed on the account's first waystation drop ever, else
//   WAYSTATION_COSMETIC_DROP_CHANCE;
// - at most WAYSTATION_COSMETIC_DROPS_PER_CONTEST per Sector Contest.
//
// Idempotent: the roll and the pick are a hash of the activation (contest,
// player, tile, activatedAt), and the grant is stored under
// `waystation:<seasonId>:<x>,<y>`. Seeing the same activation again (the
// per-viewer TILE_DELTA_BATCH copies, a replay, a later delta of the same
// tile) finds that reference, or rolls the same number, and grants nothing.

export const WAYSTATION_DROP_GRANT_REF_PREFIX = "waystation:";

/** An activation older than this when the gateway sees it is not a fresh open (a replay or a later delta of the tile). */
export const WAYSTATION_DROP_MAX_ACTIVATION_AGE_MS = 10 * 60_000;

export const waystationDropGrantRef = (seasonId: string, x: number, y: number): string =>
  `${WAYSTATION_DROP_GRANT_REF_PREFIX}${seasonId}:${x},${y}`;

export type WaystationActivation = { x: number; y: number; activatedAt: number };

export type WaystationDropInput = WaystationActivation & {
  seasonId: string;
  playerId: string;
  grants: readonly CosmeticGrantRecord[];
  pool?: readonly CosmeticId[];
  chance?: number;
  perContest?: number;
};

export type WaystationDropDecision =
  | { kind: "drop"; cosmeticId: CosmeticId; grantRef: string; guaranteed: boolean }
  | { kind: "skip"; reason: "already_dropped_here" | "contest_cap" | "pool_owned" | "unlucky" };

/** Two numbers from the activation: the roll in [0, 1) and an index seed for the pick. */
export const waystationDropRoll = (seasonId: string, playerId: string, activation: WaystationActivation): { roll: number; pickSeed: number } => {
  const digest = createHash("sha256")
    .update(`${seasonId}\u0000${playerId}\u0000${activation.x},${activation.y}\u0000${activation.activatedAt}`)
    .digest();
  return { roll: digest.readUInt32BE(0) / 0x1_0000_0000, pickSeed: digest.readUInt32BE(4) };
};

/** The pure rule: whether this activation drops a cosmetic, and which one. */
export const decideWaystationDrop = (input: WaystationDropInput): WaystationDropDecision => {
  const pool = input.pool ?? WAYSTATION_DROP_COSMETIC_IDS;
  const grantRef = waystationDropGrantRef(input.seasonId, input.x, input.y);
  if (input.grants.some((grant) => grant.grantRef === grantRef)) return { kind: "skip", reason: "already_dropped_here" };
  const contestPrefix = `${WAYSTATION_DROP_GRANT_REF_PREFIX}${input.seasonId}:`;
  const dropsThisContest = input.grants.filter((grant) => grant.grantRef.startsWith(contestPrefix)).length;
  if (dropsThisContest >= (input.perContest ?? WAYSTATION_COSMETIC_DROPS_PER_CONTEST)) return { kind: "skip", reason: "contest_cap" };
  const owned = new Set(input.grants.map((grant) => grant.cosmeticId));
  const candidates = pool.filter((id) => !owned.has(id));
  if (candidates.length === 0) return { kind: "skip", reason: "pool_owned" };
  const guaranteed = !input.grants.some((grant) => grant.grantRef.startsWith(WAYSTATION_DROP_GRANT_REF_PREFIX));
  const { roll, pickSeed } = waystationDropRoll(input.seasonId, input.playerId, input);
  if (!guaranteed && roll >= (input.chance ?? WAYSTATION_COSMETIC_DROP_CHANCE)) return { kind: "skip", reason: "unlucky" };
  const cosmeticId = candidates[pickSeed % candidates.length] as CosmeticId;
  return { kind: "drop", cosmeticId, grantRef, guaranteed };
};

type TileDeltaLike = { x: number; y: number; waystationJson?: string | undefined };

/** The waystations in a tile-delta batch that `playerId` opened (other viewers get the same tile). */
export const waystationsActivatedBy = (playerId: string, tileDeltas: readonly TileDeltaLike[]): WaystationActivation[] => {
  const found: WaystationActivation[] = [];
  for (const delta of tileDeltas) {
    if (typeof delta.waystationJson !== "string" || !delta.waystationJson.includes("activatedByPlayerId")) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(delta.waystationJson);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object") continue;
    const record = parsed as { activated?: unknown; activatedByPlayerId?: unknown; activatedAt?: unknown };
    if (record.activated !== true || record.activatedByPlayerId !== playerId || typeof record.activatedAt !== "number") continue;
    if (!Number.isInteger(delta.x) || !Number.isInteger(delta.y)) continue;
    found.push({ x: delta.x, y: delta.y, activatedAt: record.activatedAt });
  }
  return found;
};

export type WaystationCosmeticFoundMessage = { type: "COSMETIC_FOUND"; cosmeticId: CosmeticId; x: number; y: number };

export type WaystationCosmeticDropDeps = {
  listGrants: (playerId: string) => Promise<CosmeticGrantRecord[]>;
  /** AccountCosmeticsService.grant: stores it and pushes COSMETICS_STATE to the player. */
  grant: (playerId: string, cosmeticId: CosmeticId, grantRef: string) => Promise<{ ok: boolean; newlyGranted?: boolean }>;
  getCurrentSeasonId: () => Promise<string | undefined>;
  isAiPlayer: (playerId: string) => boolean;
  sendToPlayer: (playerId: string, payload: WaystationCosmeticFoundMessage) => void;
  now?: () => number;
  log?: (message: string, detail: Record<string, unknown>) => void;
};

export type WaystationCosmeticDropper = {
  /** Fire-and-forget hook for one player's TILE_DELTA_BATCH. Never throws. */
  onTileDeltas: (playerId: string, tileDeltas: readonly TileDeltaLike[]) => void;
  /** Evaluates one activation; resolves to the decision (undefined when skipped before deciding). */
  handleActivation: (playerId: string, activation: WaystationActivation) => Promise<WaystationDropDecision | undefined>;
  /** Resolves once every queued evaluation has finished (tests). */
  idle: () => Promise<void>;
};

/** Bound on activations remembered as already seen; the stored grant reference is the real guard. */
const MAX_SEEN_ACTIVATIONS = 2_000;

export const createWaystationCosmeticDropper = (deps: WaystationCosmeticDropDeps): WaystationCosmeticDropper => {
  const now = deps.now ?? (() => Date.now());
  const seen = new Set<string>();
  // One evaluation at a time per player, so duplicate events and two quick
  // opens never both pass the cap or both miss the stored reference.
  const chains = new Map<string, Promise<unknown>>();

  const remember = (key: string): boolean => {
    if (seen.has(key)) return false;
    seen.add(key);
    if (seen.size > MAX_SEEN_ACTIVATIONS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    return true;
  };

  const evaluate = async (playerId: string, activation: WaystationActivation): Promise<WaystationDropDecision | undefined> => {
    const seasonId = await deps.getCurrentSeasonId();
    // No contest known (a passing simulation RPC failure): the cap cannot be
    // counted, so nothing drops now -- but throw, so this activation is not
    // remembered as handled and the next copy of the event can drop.
    if (!seasonId) throw new Error("current contest unknown");
    const decision = decideWaystationDrop({ seasonId, playerId, ...activation, grants: await deps.listGrants(playerId) });
    if (decision.kind !== "drop") return decision;
    const outcome = await deps.grant(playerId, decision.cosmeticId, decision.grantRef);
    if (!outcome.ok) throw new Error("grant refused");
    if (outcome.ok && outcome.newlyGranted) deps.sendToPlayer(playerId, { type: "COSMETIC_FOUND", cosmeticId: decision.cosmeticId, x: activation.x, y: activation.y });
    return decision;
  };

  const dropper: WaystationCosmeticDropper = {
    handleActivation(playerId, activation) {
      if (deps.isAiPlayer(playerId)) return Promise.resolve(undefined);
      if (now() - activation.activatedAt > WAYSTATION_DROP_MAX_ACTIVATION_AGE_MS) return Promise.resolve(undefined);
      const key = `${playerId}\u0000${activation.x},${activation.y}\u0000${activation.activatedAt}`;
      if (!remember(key)) return Promise.resolve(undefined);
      const previous = chains.get(playerId) ?? Promise.resolve();
      const run = previous.then(() => evaluate(playerId, activation)).catch((error: unknown) => {
        seen.delete(key); // a failed store read may be tried again on the next copy of the event
        deps.log?.("waystation cosmetic drop failed", { playerId, x: activation.x, y: activation.y, error: error instanceof Error ? error.message : String(error) });
        return undefined;
      });
      chains.set(playerId, run);
      void run.finally(() => { if (chains.get(playerId) === run) chains.delete(playerId); });
      return run;
    },
    onTileDeltas(playerId, tileDeltas) {
      if (deps.isAiPlayer(playerId)) return;
      for (const activation of waystationsActivatedBy(playerId, tileDeltas)) void dropper.handleActivation(playerId, activation);
    },
    async idle() {
      while (chains.size > 0) await Promise.all([...chains.values()]);
    }
  };
  return dropper;
};
