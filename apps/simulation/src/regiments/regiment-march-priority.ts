// A march goes before automatic garrisons (six-player playtest 2026-12-30: pt-techtree's march stalled halfway and
// pt-warlord ended 11 short of an attack because garrisons nobody had ordered that minute took the manpower).
// While a player's flag marches and needs only manpower to go on, automatic garrisons and improvements wait. They
// go on as soon as it has arrived or stopped, or waits for something manpower can't buy: a regiment, a closed road,
// a target no pool of theirs can pay for. Garrisons ordered by hand are never held. With regiments off, and for AI
// Houses, nothing changes.
import type { DomainTileState } from "@border-empires/game-domain";
import { regimentsEnabled } from "@border-empires/shared";
import { incrementMusterMarchCounter } from "../runtime-muster-tick/muster-march-metrics.js";

export type MarchPriorityInput = {
  players: ReadonlyMap<string, { isAi?: boolean | undefined }>;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  tiles: ReadonlyMap<string, DomainTileState>;
};

export const marchHoldsAutoGarrisons = (input: MarchPriorityInput, playerId: string): boolean => {
  if (!regimentsEnabled() || input.players.get(playerId)?.isAi !== false) return false;
  for (const tileKey of input.musterTilesByOwner.get(playerId) ?? []) {
    const muster = input.tiles.get(tileKey)?.muster;
    if (muster?.ownerId !== playerId || muster.mode !== "MARCH") continue;
    if (muster.regimentWait || muster.routeBlockedBy || muster.unfundableTarget) continue;
    incrementMusterMarchCounter("garrisonsHeld");
    return true;
  }
  return false;
};
