// Which flags and regiments are in a fight right now, from the combat locks (regiments-runtime.ts asks before it lets a
// regiment heal or leave: a battle is rolled at launch and its losses are paid when it ends).
import type { DomainTileState } from "@border-empires/game-domain";
import type { RuntimeState } from "../runtime/runtime-state.js";
import { locksSourcedFromMusterTile } from "../runtime-muster-tick/muster-auto-fire-shared.js";

type FightState = Pick<RuntimeState, "locksByTile"> & { readonly tiles: ReadonlyMap<string, DomainTileState> };

export const regimentFightQueries = (state: () => FightState) => ({
  /** An attack from this tile, or one its flag pays for: a flag launches most of its attacks from tiles further on. */
  flagAttacking: (tileKey: string): boolean =>
    state().locksByTile.originLocksAt(tileKey).length > 0 || locksSourcedFromMusterTile(state().locksByTile, tileKey).length > 0,
  defendingRegiments: (playerId: string): ReadonlySet<string> => {
    const ids = new Set<string>();
    for (const lock of state().locksByTile.values()) {
      const battle = lock.combatResolution?.regimentBattle;
      if (battle && state().tiles.get(lock.targetKey)?.ownerId === playerId) for (const id of battle.regimentIds) ids.add(id);
    }
    return ids;
  }
});
