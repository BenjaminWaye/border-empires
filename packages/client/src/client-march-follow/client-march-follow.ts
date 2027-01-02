// A marching army takes its flag with it onto each tile it wins (owner 2026-12-31; the sim's regiment-march-move.ts):
// MusterState.movedFrom names the tile it left. Everything this client keeps by the flag's tile goes along: the march's
// tally and the strikes still on their way, attacks waiting on the flag, its battle reports and the open flag window.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { talliesFor } from "../client-march-summary/client-march-tally.js";
import { moveMarchStrikeStarts } from "../client-march-summary/client-march-strike-flags.js";
import type { MarchingFlag } from "../client-march-summary/client-march-summary.js";
import { moveMusterReports } from "../client-muster-combat-reports/client-muster-combat-reports.js";

type Update = { x: number; y: number; musterJson?: string | undefined };

/**
 * The server tells everyone "a flag stands here" without what it holds (`glimpse`), and that reaches the flag's own
 * House too: taken at its word it emptied the player's flag until the next full update. Drops it for our own flags.
 */
export const withoutOwnFlagGlimpses = <T extends object>(updates: readonly T[], me: string): T[] =>
  updates.map((update) => {
    const json = (update as { musterJson?: unknown }).musterJson;
    if (typeof json !== "string" || !json.includes('"glimpse":true')) return update;
    const flag = JSON.parse(json) as { ownerId?: string };
    if (flag.ownerId !== me) return update;
    const { musterJson: _glimpse, ...rest } = update as T & { musterJson?: string };
    return rest as T;
  });

type FollowState = Parameters<typeof moveMusterReports>[0] & Pick<ClientState, "me" | "tiles" | "pendingMusterAttacks" | "selected"> & { tileActionMenu: Pick<ClientState["tileActionMenu"], "visible" | "currentTileKey"> };

/**
 * After a tile update: carries what is kept by the old tile to the new one. `marchingBefore` (marchingFlagsAmong, read
 * before the update) gets the flag at its new tile, so its march isn't reported as over.
 */
export const followMovedFlags = (state: FollowState, updates: readonly Update[], marchingBefore: Map<string, MarchingFlag>, keyFor: (x: number, y: number) => string): void => {
  for (const update of updates) {
    const toKey = keyFor(update.x, update.y);
    const tile: Tile | undefined = state.tiles.get(toKey);
    const movedFrom = tile?.muster?.movedFrom;
    if (!tile || !movedFrom || tile.muster?.ownerId !== state.me) continue;
    const fromKey = keyFor(movedFrom.x, movedFrom.y);
    const flag = marchingBefore.get(fromKey);
    // Seen moving in this update: a later one still names the tile it left.
    if (!flag || fromKey === toKey || state.tiles.get(fromKey)?.muster?.ownerId === state.me) continue;
    marchingBefore.delete(fromKey);
    marchingBefore.set(toKey, { ...flag, x: tile.x, y: tile.y, tileOwnerBefore: tile.ownerId });
    const tallies = talliesFor(state);
    const tally = tallies.get(fromKey);
    if (tally) {
      tallies.delete(fromKey);
      tallies.set(toKey, tally);
    }
    moveMarchStrikeStarts(state, fromKey, toKey);
    moveMusterReports(state, fromKey, toKey);
    for (const entry of state.pendingMusterAttacks) if (entry.musterTileKey === fromKey) entry.musterTileKey = toKey;
    if (state.tileActionMenu.visible && state.tileActionMenu.currentTileKey === fromKey) {
      state.tileActionMenu.currentTileKey = toKey;
      state.selected = { x: tile.x, y: tile.y };
    }
  }
};
