/** What a human held at their last command, and the tiles each House has taken from them since (apps/simulation welcome-back/away-land.ts). */
export type AwayLand = { tiles: number; towns: number; takenBy: Record<string, number> };

export type PlayerVisitState = {
  /** A human's last command or subscribe (Unix ms): the 24h passive-income inactivity window counts from it, across restarts (runtime-passive-income.ts). */
  lastActiveAt?: number;
  awayLand?: AwayLand;
  /** Houses that have seen this player's land; each may owe a first-contact card (apps/simulation scout-drone/house-sightings.ts). */
  seenByHouseIds?: string[];
  /** Manifests a waystation gave this House; they do not raise the next one's price (pricedManifestCount). */
  manifestsGifted?: number;
};
