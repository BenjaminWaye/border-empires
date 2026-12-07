import type { DomainTileState } from "@border-empires/game-domain";
import { isMusterGround, type MusterGroundLookup } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

/**
 * Simulation-side view of the shared muster-ground rule
 * (packages/shared/src/muster-allied-ground): a flag may stand on the
 * player's own land, or on an ally's land connected to the player's own.
 */
export const simulationMusterGroundLookup = (
  tiles: ReadonlyMap<string, DomainTileState>,
  actor: { id: string; allies: ReadonlySet<string> }
): MusterGroundLookup => ({
  playerId: actor.id,
  allies: actor.allies,
  landOwnerAt: (x, y) => {
    const tile = tiles.get(simulationTileKey(x, y));
    if (!tile || tile.terrain !== "LAND") return null;
    return tile.ownerId;
  }
});

/** True when `actor` may raise or keep a muster flag on `tile`. */
export const isSimulationMusterGround = (
  tiles: ReadonlyMap<string, DomainTileState>,
  actor: { id: string; allies: ReadonlySet<string> },
  tile: DomainTileState
): boolean => tile.terrain === "LAND" && isMusterGround(tile.x, tile.y, simulationMusterGroundLookup(tiles, actor));
