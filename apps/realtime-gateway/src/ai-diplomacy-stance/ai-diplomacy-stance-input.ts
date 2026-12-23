import { MANPOWER_BASE_CAP, WORLD_HEIGHT, WORLD_WIDTH, manpowerPerBatch, nextManpowerRefillAtMs, wrapX, wrapY } from "@border-empires/shared";
import { requesterLandWorthTaking } from "./ai-conquest-worth.js";
import { aiFrontState } from "./ai-last-front.js";
import { canOpenAnotherFront, warFrontsInView } from "./ai-war-fronts.js";
// Reads AiDiplomacyStanceInput off subscription snapshots. Kept apart from
// the pure decision in ai-diplomacy-stance.ts so the rules can be tested
// without building snapshots.
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import type { AiDiplomacyStanceInput } from "./ai-diplomacy-stance.js";

type SnapshotPlayer = NonNullable<PlayerSubscriptionSnapshot["player"]>;
type SnapshotTile = Pick<PlayerSubscriptionSnapshot["tiles"][number], "x" | "y" | "ownerId" | "musterJson"> &
  Partial<Pick<PlayerSubscriptionSnapshot["tiles"][number], "terrain" | "reachOwnerId" | "townJson" | "fortJson" | "resource" | "dockId">>;
export type AiDiplomacySnapshot = {
  playerId: string;
  tiles: readonly SnapshotTile[];
  player?: Pick<SnapshotPlayer, "manpower" | "manpowerCap"> & Partial<Pick<SnapshotPlayer,
    "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "resourceTradeHoldings" | "domainIds" | "gold" | "incomePerMinute" | "name" | "strategicResources" | "strategicProductionPerMinute" | "upkeepPerMinute" | "resourceSlots" | "resourceTradeAgreements">>;
  worldStatus?: { leaderboard: {
    overall?: readonly { id: string; tiles: number }[];
    selfOverall?: { id: string; tiles: number; score?: number } | undefined;
  } } | undefined;
};

const tileKey = (x: number, y: number): string => `${x},${y}`;

/** Sum of manpower in the AI's own muster flags among its visible tiles. */
export const musterManpowerFromTiles = (tiles: readonly SnapshotTile[], ownerId: string): number => {
  let total = 0;
  for (const tile of tiles) {
    if (!tile.musterJson) continue;
    try {
      const muster = JSON.parse(tile.musterJson) as { ownerId?: unknown; amount?: unknown };
      if (muster.ownerId === ownerId && typeof muster.amount === "number" && Number.isFinite(muster.amount) && muster.amount > 0) {
        total += muster.amount;
      }
    } catch {
      // A malformed flag just doesn't count toward strength.
    }
  }
  return total;
};

/** True when any requester-owned tile is orthogonally adjacent to an AI-owned tile. */
export const bordersTouchInTiles = (tiles: readonly SnapshotTile[], aiPlayerId: string, requesterId: string): boolean =>
  bordersAnyInTiles(tiles, aiPlayerId, new Set([requesterId]));

/** True when a tile owned by any of `ownerIds` is orthogonally adjacent to an AI-owned tile. */
export const bordersAnyInTiles = (tiles: readonly SnapshotTile[], aiPlayerId: string, ownerIds: ReadonlySet<string>): boolean => {
  const aiTileKeys = new Set<string>();
  for (const tile of tiles) {
    if (tile.ownerId === aiPlayerId) aiTileKeys.add(tileKey(tile.x, tile.y));
  }
  if (aiTileKeys.size === 0) return false;
  for (const tile of tiles) {
    if (tile.ownerId === undefined || tile.ownerId === null || tile.ownerId === aiPlayerId || !ownerIds.has(tile.ownerId)) continue;
    if (
      aiTileKeys.has(tileKey(wrapX(tile.x + 1, WORLD_WIDTH), tile.y)) ||
      aiTileKeys.has(tileKey(wrapX(tile.x - 1, WORLD_WIDTH), tile.y)) ||
      aiTileKeys.has(tileKey(tile.x, wrapY(tile.y + 1, WORLD_HEIGHT))) ||
      aiTileKeys.has(tileKey(tile.x, wrapY(tile.y - 1, WORLD_HEIGHT)))
    ) {
      return true;
    }
  }
  return false;
};

/** Plain and barbarian tiles the AI can get to that together count as room to grow. A first guess. */
export const GROWTH_ROOM_TILES = 8;

/**
 * True when the AI could still grow without fighting another empire: from its
 * own land it can step (8-neighbour, as the frontier planner does), over free
 * LAND inside its own reach border and barbarian ground, to one free town,
 * resource or dock, or over GROWTH_ROOM_TILES of plain ground. Following the
 * ground outward keeps a narrow neck with a plain behind it from reading as
 * boxed in, while a stray tile or two still does. False means every way to
 * grow runs through a rival. undefined when no tile carries terrain, or a
 * neutral neighbour has none, so the snapshot can't vouch either way.
 */
export const hasOtherExpansionInTiles = (tiles: readonly SnapshotTile[], aiPlayerId: string): boolean | undefined => {
  const byKey = new Map<string, SnapshotTile>();
  let sawTerrain = false;
  for (const tile of tiles) {
    byKey.set(tileKey(tile.x, tile.y), tile);
    if (tile.terrain) sawTerrain = true;
  }
  if (!sawTerrain) return undefined;
  let sawUnknownNeutral = false;
  const room = new Set<SnapshotTile>();
  /** Adds the free ground around a tile to `room`; true once there is enough. */
  const spreadFrom = (tile: SnapshotTile): boolean => {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (dx === 0 && dy === 0) continue;
        const neighbor = byKey.get(tileKey(wrapX(tile.x + dx, WORLD_WIDTH), wrapY(tile.y + dy, WORLD_HEIGHT)));
        if (!neighbor || room.has(neighbor)) continue;
        const barbarian = neighbor.ownerId?.startsWith("barbarian-") === true;
        if (neighbor.ownerId && !barbarian) continue;
        // A neutral neighbour with no terrain (e.g. a tile first inserted by
        // a delta) can't be judged, so the answer becomes "unknown", never
        // a false "boxed in".
        if (!barbarian && !neighbor.terrain) sawUnknownNeutral = true;
        else if (barbarian || (neighbor.terrain === "LAND" && neighbor.reachOwnerId === aiPlayerId)) {
          if (!barbarian && (neighbor.townJson || neighbor.resource || neighbor.dockId)) return true;
          room.add(neighbor);
          if (room.size >= GROWTH_ROOM_TILES) return true;
        }
      }
    }
    return false;
  };
  for (const tile of tiles) if (tile.ownerId === aiPlayerId && spreadFrom(tile)) return true;
  // A Set visits what is added while looping, so this walks the ground outward (at most GROWTH_ROOM_TILES tiles).
  for (const tile of room) if (spreadFrom(tile)) return true;
  return sawUnknownNeutral ? undefined : false;
};

/**
 * Manpower a player's next payout adds. Prefers the simulation's own figure:
 * it stops accruing while at cap and settles the bank at the current rate.
 * Without it, assume a full window of regen, capped by room under the cap
 * (an overestimate after time at cap).
 */
const nextRefillOf = (player: NonNullable<AiDiplomacySnapshot["player"]>, manpowerCap: number): number | undefined =>
  player.nextManpowerBatchAmount ??
  (player.manpowerRegenPerMinute !== undefined
    ? Math.max(0, Math.min(manpowerCap - player.manpower, manpowerPerBatch(player.manpowerRegenPerMinute)))
    : undefined);

/**
 * undefined when the AI snapshot carries no player block: with no manpower
 * reading at all there is nothing to judge, and the caller declines rather
 * than inventing numbers.
 */
export const buildAiDiplomacyStanceInput = (input: {
  aiPlayerId: string;
  aiName: string;
  aiSnapshot: AiDiplomacySnapshot | undefined;
  requesterId: string;
  requesterSnapshot: AiDiplomacySnapshot | undefined;
  requesterBrokeTruceWithAi: boolean;
  /** Wall-clock for the refill schedule; omitted = refill timing unknown. */
  now?: number;
  /** Whether the AI is at war with a player; omitted = fronts unknown. */
  aiAtWarWith?: (playerId: string) => boolean;
  /** Whether the AI is allied or truced with a player; omitted = unknown. */
  aiAtPeaceWith?: (playerId: string) => boolean;
}): AiDiplomacyStanceInput | undefined => {
  const aiPlayer = input.aiSnapshot?.player;
  if (!input.aiSnapshot || !aiPlayer) return undefined;
  const tiles = input.aiSnapshot.tiles;
  const manpowerCap = aiPlayer.manpowerCap > 0 ? aiPlayer.manpowerCap : MANPOWER_BASE_CAP;
  const hasOtherExpansion = hasOtherExpansionInTiles(tiles, input.aiPlayerId);
  const requesterPlayer = input.requesterSnapshot?.player;
  const nextRefillManpower = nextRefillOf(aiPlayer, manpowerCap);
  const musterManpower = musterManpowerFromTiles(tiles, input.aiPlayerId);
  const fronts = input.aiAtWarWith ? warFrontsInView(tiles, input.aiPlayerId, input.aiAtWarWith, input.requesterId) : undefined;
  const requesterRefill = requesterPlayer ? nextRefillOf(requesterPlayer, requesterPlayer.manpowerCap > 0 ? requesterPlayer.manpowerCap : MANPOWER_BASE_CAP) : undefined;
  return {
    aiName: input.aiName,
    ai: {
      manpower: aiPlayer.manpower,
      manpowerCap,
      musterManpower,
      ...(input.now !== undefined && nextRefillManpower !== undefined
        ? { nextRefillInMs: nextManpowerRefillAtMs(input.aiPlayerId, input.now) - input.now, nextRefillManpower }
        : {}),
      ...(hasOtherExpansion !== undefined ? { hasOtherExpansion } : {}),
      score: input.aiSnapshot.worldStatus?.leaderboard.selfOverall?.score
    },
    requester: {
      score: input.requesterSnapshot?.worldStatus?.leaderboard.selfOverall?.score,
      manpowerCap: requesterPlayer?.manpowerCap,
      ...(requesterPlayer && input.requesterSnapshot
        ? { fightingStrength: requesterPlayer.manpower + musterManpowerFromTiles(input.requesterSnapshot.tiles, input.requesterId) }
        : {}),
      // Refill offsets are a pure function of the player id, so the AI knows when its rival reloads too.
      ...(input.now !== undefined && requesterRefill !== undefined
        ? { nextRefillInMs: nextManpowerRefillAtMs(input.requesterId, input.now) - input.now, nextRefillManpower: requesterRefill }
        : {})
    },
    bordersTouch: bordersTouchInTiles(tiles, input.aiPlayerId, input.requesterId),
    front: aiFrontState({ tiles, aiPlayerId: input.aiPlayerId, requesterId: input.requesterId, hasOtherExpansion, atPeaceWith: input.aiAtPeaceWith }),
    requesterLandWorthTaking: requesterLandWorthTaking(tiles, input.aiPlayerId, input.requesterId),
    ...(fronts !== undefined ? { aiCanOpenFront: canOpenAnotherFront(aiPlayer.manpower + musterManpower, manpowerCap, fronts) } : {}),
    requesterBrokeTruceWithAi: input.requesterBrokeTruceWithAi
  };
};
