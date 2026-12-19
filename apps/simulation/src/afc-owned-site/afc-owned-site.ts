import type { DomainTileState } from "@border-empires/game-domain";

/** A tile with no town, dock, AFC or other structure -- the shared "empty" rule for placing an AFC.
 * The builder's own fort is allowed: forts coexist with AFCs and stay put (owner request 2026-12-19). */
export const isEmptyAfcSite = (tile: DomainTileState, builderId?: string): boolean =>
  !tile.town && !tile.dockId && !tile.afc && (!tile.fort || (builderId !== undefined && tile.fort.ownerId === builderId)) && !tile.siegeBattery && !tile.observatory && !tile.economicStructure;
