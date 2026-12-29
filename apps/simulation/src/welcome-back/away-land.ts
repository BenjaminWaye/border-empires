// A returning player's whole absence in two figures and a few names: the land and towns they held at their last
// command, and who has taken tiles from them since. The activity log only reaches back so far, so a player gone for
// three days came back to a report about the last one (playtest Run 7b: three players asked for the rest).
//
// Bounds (docs/agents/state-and-persistence-discipline.md): one small record per human player, replaced by every
// command, naming at most AWAY_LAND_MAX_TAKERS Houses. Saved with the player, so a restart mid-absence keeps it.
// A crash can lose the takers counted since the last snapshot; the land figures compare with what is held now.
import { PERSONAL_ACTIVITY_WINDOW_MS, type AwayLand } from "@border-empires/game-domain";

export const AWAY_LAND_MAX_TAKERS = 8;
/** Below this the activity report already covers the whole absence. */
export const AWAY_LAND_REPORT_AFTER_MS = PERSONAL_ACTIVITY_WINDOW_MS;

type AwayLandOwner = { isAi?: boolean | undefined; awayLand?: AwayLand };
/** The part of a player's runtime summary read here (player-runtime-summary.ts). */
export type LandSummary = { territoryTileKeys: { readonly size: number }; ownedTownTierByTile: { readonly size: number } };

let takersDropped = 0;

export const stampAwayLand = (player: AwayLandOwner, held: LandSummary): void => {
  if (player.isAi === true) return;
  player.awayLand = { tiles: held.territoryTileKeys.size, towns: held.ownedTownTierByTile.size, takenBy: {} };
};

/** One tile changed owner. AI Houses keep no record: they never come back to a summary. */
export const noteAwayTileFlip = (players: ReadonlyMap<string, AwayLandOwner>, flip: { fromOwner: string | undefined; toOwner: string | undefined }): void => {
  if (!flip.fromOwner || !flip.toOwner || flip.fromOwner === flip.toOwner) return;
  const takenBy = players.get(flip.fromOwner)?.awayLand?.takenBy;
  if (!takenBy) return;
  if (takenBy[flip.toOwner] === undefined && Object.keys(takenBy).length >= AWAY_LAND_MAX_TAKERS) {
    // Room for the newcomer, who may be the one taking the most: the smallest taker so far goes.
    const smallest = Object.keys(takenBy).reduce((low, id) => ((takenBy[id] ?? 0) < (takenBy[low] ?? 0) ? id : low));
    takersDropped += takenBy[smallest] ?? 0;
    delete takenBy[smallest];
  }
  takenBy[flip.toOwner] = (takenBy[flip.toOwner] ?? 0) + 1;
};

export type AwayLandReport = { tilesBefore: number; tilesNow: number; townsBefore: number; townsNow: number; takenBy: Array<{ playerId: string; tiles: number }> };

export const awayLandReport = (player: AwayLandOwner, held: LandSummary, elapsedMs: number): AwayLandReport | undefined => {
  const before = player.awayLand;
  if (!before || elapsedMs <= AWAY_LAND_REPORT_AFTER_MS) return undefined;
  const takenBy = Object.entries(before.takenBy)
    .map(([playerId, tiles]) => ({ playerId, tiles }))
    .sort((a, b) => b.tiles - a.tiles || a.playerId.localeCompare(b.playerId))
    .slice(0, 3);
  return { tilesBefore: before.tiles, tilesNow: held.territoryTileKeys.size, townsBefore: before.towns, townsNow: held.ownedTownTierByTile.size, takenBy };
};

export const cloneAwayLand = (land: AwayLand): AwayLand => ({ ...land, takenBy: { ...land.takenBy } });

export const renderAwayLandPrometheusLines = (): string[] => [
  "# HELP sim_away_land_takers_dropped_total Tiles lost to a House beyond the per-player cap on named takers.",
  "# TYPE sim_away_land_takers_dropped_total counter",
  `sim_away_land_takers_dropped_total ${takersDropped}`
];
