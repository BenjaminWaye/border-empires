// Restart safety for regiments (review 2026-12-25). A House's regiments are a snapshot value on the player, but
// its flags come back with their tiles, which replay forward from the checkpoint. A regiment that reached a flag
// after the last checkpoint would then exist twice: on the flag, and still marching on the player. On hydrate the
// flag wins: any player regiment whose id is on one of that House's flags is dropped.
import type { RegimentState } from "@border-empires/shared";

type RecoveredTile = { muster?: { ownerId: string; regiments?: readonly { id: string }[] | undefined } | undefined };

/** `${ownerId}:${regimentId}` for every regiment standing on a recovered flag. */
export const flagRegimentKeys = (tiles: Iterable<RecoveredTile>): Set<string> => {
  const keys = new Set<string>();
  for (const tile of tiles) for (const regiment of tile.muster?.regiments ?? []) keys.add(`${tile.muster!.ownerId}:${regiment.id}`);
  return keys;
};

/** The player's regiments minus those already on one of its flags. */
export const regimentsOffFlags = (playerId: string, regiments: readonly RegimentState[] | undefined, onFlags: ReadonlySet<string>): RegimentState[] =>
  (regiments ?? []).filter((regiment) => !onFlags.has(`${playerId}:${regiment.id}`));
