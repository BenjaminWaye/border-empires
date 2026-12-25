import type { DomainTileState } from "@border-empires/game-domain";
import type { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import type { RememberedTilesStore } from "../remembered-tiles/remembered-tiles-store.js";
import { rememberTileInSight } from "../remembered-tiles/remember-tile-in-sight.js";

type Tiles = ReadonlyMap<string, DomainTileState>;

/** The engine carries its own "has fired" mark: the cooldown its first shot stamped, saved with the tile. */
const hasFired = (tile: DomainTileState | undefined): boolean =>
  tile?.economicStructure?.type === "SOVEREIGN_SIEGE_ENGINE" && tile.economicStructure.bombardCooldownUntil !== undefined;

/**
 * Every Sovereign Siege Engine that has fired stays on every player's map in
 * fog for the rest of the game (owner ask 2026-12-23). The shot itself puts it
 * there (worldbreaker-reveal.ts); this puts it back whenever a player's fog
 * memory is sent without it: a player who joined after the shot, a crash that
 * replayed past the last checkpoint, a restart in the middle of a later look.
 * A player who already remembers the tile keeps what they last saw, and an
 * engine that no longer stands is not shown to anyone new.
 *
 * Bounded by the engines that ever fired (Great Projects are one per world).
 */
export class FiredSiegeEngines {
  // Built on first use from the tiles, so nothing extra is saved.
  private keys: Set<string> | undefined;

  /** The engine on `tileKey` landed a shot. */
  note(tileKey: string): void {
    this.keys?.add(tileKey);
  }

  rememberFor(
    viewerId: string,
    fog: { exploredTiles: Pick<ExploredTilesStore, "mark">; rememberedTiles: Pick<RememberedTilesStore, "recall" | "rememberInSight"> },
    state: { tiles: Tiles; players: ReadonlyMap<string, { isAi?: boolean | undefined }> }
  ): void {
    for (const tileKey of this.firedKeys(state.tiles)) {
      const tile = state.tiles.get(tileKey);
      if (!tile || !hasFired(tile) || !state.players.has(viewerId) || fog.rememberedTiles.recall(viewerId, tileKey)) continue;
      fog.exploredTiles.mark(viewerId, tile.x, tile.y);
      rememberTileInSight(fog.rememberedTiles, state, viewerId, tileKey);
    }
  }

  private firedKeys(tiles: Tiles): ReadonlySet<string> {
    if (!this.keys) {
      this.keys = new Set();
      for (const [tileKey, tile] of tiles) if (hasFired(tile)) this.keys.add(tileKey);
    }
    return this.keys;
  }
}
