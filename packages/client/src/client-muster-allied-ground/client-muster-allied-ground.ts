import { isMusterGround } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type MusterGroundState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "allies">>;

/**
 * True when the player may raise a muster flag on this tile: their own land,
 * or an ally's land connected to their own (the server's rule, shared from
 * packages/shared/src/muster-allied-ground; owner decision 2026-12-07).
 */
export const canRaiseMusterFlagOn = (state: MusterGroundState, tile: Tile): boolean =>
  Boolean(state.me) &&
  tile.terrain === "LAND" &&
  (tile.ownerId === state.me ||
  isMusterGround(tile.x, tile.y, {
    playerId: state.me,
    allies: state.allies ?? [],
    landOwnerAt: (x, y) => {
      const candidate = x === tile.x && y === tile.y ? tile : state.tiles.get(`${x},${y}`);
      if (!candidate || candidate.terrain !== "LAND") return null;
      return candidate.ownerId;
    },
    isAnchorAt: (x, y) => {
      const candidate = state.tiles.get(`${x},${y}`);
      return candidate?.ownershipState === "SETTLED" || (candidate?.ownershipState === "FRONTIER" && Boolean(candidate.dockId));
    }
  }));

/** True when this tile carries the player's own flag on ground it can stand on (their land or an ally's). */
export const isOwnFlagOnFriendlyGround = (state: Pick<ClientState, "me"> & Partial<Pick<ClientState, "allies">>, tile: Tile | undefined): boolean =>
  Boolean(state.me && tile?.muster?.ownerId === state.me && tile.ownerId && (tile.ownerId === state.me || Boolean(state.allies?.includes(tile.ownerId))));

/**
 * True when this tile is an ally's land carrying the player's own flag: it
 * launches the player's attacks and claims, and supplies the frontier they
 * take next to it (owner decision 2026-12-08).
 */
export const isOwnFlagOnAlliedLand = (state: Pick<ClientState, "me"> & Partial<Pick<ClientState, "allies">>, tile: Tile | undefined): boolean =>
  Boolean(tile && tile.terrain === "LAND" && tile.ownerId !== state.me && isOwnFlagOnFriendlyGround(state, tile));
