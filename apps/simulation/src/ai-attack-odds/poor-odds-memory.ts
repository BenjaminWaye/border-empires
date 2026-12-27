// What an AI House learned from a flag struck for poor odds: the rival tiles it
// had in reach, none a fight worth taking. The flag weighs the real roll
// (hills, rivers, shields, AFC sites); the planner's worker can't see all of
// that, so without this it would raise the same flag again at once.
//
// In memory only: after a restart the House may raise one such flag again.
import type { DomainTileState } from "@border-empires/game-domain";
import { isUndefendedFrontierTile } from "@border-empires/shared";

/** How long the planner leaves those tiles alone. Short enough to look again once the House has armed or the shield is gone. */
export const POOR_ODDS_MEMORY_MS = 60 * 60_000;
/** Tiles remembered per AI House; the oldest go first, and evictions are counted. */
export const POOR_ODDS_MEMORY_MAX_TILES = 256;

type Remembered = { ownerId: string | undefined; expiresAt: number };
type World = ReadonlyMap<string, DomainTileState>;

// Keyed by the runtime's tiles map, so each runtime (and test world) has its
// own. One entry per AI House that lost heart, each at most the cap above.
const memoryByWorld = new WeakMap<World, Map<string, Map<string, Remembered>>>();
let evicted = 0;
let rememberedTiles = 0;

export const rememberPoorOddsTargets = (tiles: World, playerId: string, targetKeys: Iterable<string>, nowMs: number): void => {
  let byPlayer = memoryByWorld.get(tiles);
  if (!byPlayer) memoryByWorld.set(tiles, (byPlayer = new Map()));
  let remembered = byPlayer.get(playerId);
  if (!remembered) byPlayer.set(playerId, (remembered = new Map()));
  for (const key of targetKeys) {
    // Re-inserted, so the newest verdicts are the last to be evicted.
    remembered.delete(key);
    remembered.set(key, { ownerId: tiles.get(key)?.ownerId, expiresAt: nowMs + POOR_ODDS_MEMORY_MS });
    rememberedTiles += 1;
    if (remembered.size > POOR_ODDS_MEMORY_MAX_TILES) {
      remembered.delete(remembered.keys().next().value!);
      evicted += 1;
    }
  }
};

/**
 * The remembered tiles still held by the House they were weighed against. Drops what has expired, changed hands or
 * lost its defenders (that always falls); only this thread sees the flags that hold frontier land.
 */
export const poorOddsTargetKeysFor = (tiles: World, playerId: string, nowMs: number): string[] => {
  const byPlayer = memoryByWorld.get(tiles);
  const remembered = byPlayer?.get(playerId);
  if (!byPlayer || !remembered) return [];
  for (const [key, entry] of remembered) {
    if (entry.expiresAt <= nowMs || tiles.get(key)?.ownerId !== entry.ownerId || isUndefendedFrontierTile(tiles.get(key), nowMs)) remembered.delete(key);
  }
  if (remembered.size === 0) byPlayer.delete(playerId);
  return [...remembered.keys()];
};

export const renderPoorOddsMemoryPrometheusLines = (): string[] => [
  "# TYPE sim_ai_poor_odds_remembered_total counter",
  `sim_ai_poor_odds_remembered_total ${rememberedTiles}`,
  "# TYPE sim_ai_poor_odds_memory_evicted_total counter",
  `sim_ai_poor_odds_memory_evicted_total ${evicted}`
];
