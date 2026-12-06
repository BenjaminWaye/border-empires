import { afcFortSiteAt, isTownSupportPlacementStructure, landmarkConstructionBlocker, STACKING_SAME_TILE_SUPPORT_STRUCTURE_TYPES, type AfcRecoveryState } from "@border-empires/shared";
import { structureTypeForTileAction } from "../client-tile-action-support/client-build-action-dispatch.js";
import type { Tile, TileActionDef } from "../client-types.js";

/** Keep fabrication actions visible with the same explanation as the recovery popup. */
export function gateAfcConstructionActions(actions: TileActionDef[], recovery: AfcRecoveryState | undefined): TileActionDef[] {
  if (recovery?.requiredSince === undefined) return actions;
  return actions.map(action => action.id.startsWith("build_") && action.id !== "build_afc"
    ? { ...action, disabled: true, disabledReason: "Call down a new AFC to continue construction" }
    : action);
}

/**
 * Forts are the one build an AFC site takes, and the simulation puts them on
 * the AFC centre. On a footprint tile the Fortify row is the centre's, so its
 * tiers match the fort that is (or will be) standing there.
 */
function withAfcSiteFortAction(actions: TileActionDef[], tile: Tile, centre: Tile, actionsForTile: ((tile: Tile) => TileActionDef[]) | undefined): TileActionDef[] {
  if (centre === tile || !actionsForTile) return actions;
  const centreFort = actionsForTile(centre).find(action => action.id === "build_fortification");
  const rest = actions.filter(action => action.id !== "build_fortification");
  return centreFort ? [...rest, centreFort] : rest;
}

/** Shared tile menu rule for both map renderers. AFC commissioning opens a separate placement flow. */
export function gateTileConstructionActions(
  actions: TileActionDef[],
  state: { afcRecovery?: AfcRecoveryState | undefined; tiles?: ReadonlyMap<string, Tile> | undefined },
  tile: Tile,
  actionsForTile?: (tile: Tile) => TileActionDef[]
): TileActionDef[] {
  const blocker = state.tiles && landmarkConstructionBlocker(state.tiles, tile.x, tile.y);
  const fortSite = blocker === "AFC" && state.tiles ? afcFortSiteAt(state.tiles, tile.x, tile.y) : undefined;
  const siteActions = fortSite ? withAfcSiteFortAction(actions, tile, fortSite, actionsForTile) : actions;
  const gatedActions = gateAfcConstructionActions(siteActions, state.afcRecovery);
  if (!blocker) return gatedActions;
  const disabledReason = blocker === "AFC" ? "This tile is reserved by an AFC" : "This tile is reserved by a relic";
  return gatedActions.map(action => {
    if (!action.id.startsWith("build_") || action.id === "build_afc") return action;
    if (fortSite && action.id === "build_fortification") return action;
    if (tile.town) {
      const type = structureTypeForTileAction(action.id);
      if (type && (isTownSupportPlacementStructure(type) || STACKING_SAME_TILE_SUPPORT_STRUCTURE_TYPES.has(type))) return action;
    }
    return { ...action, disabled: true, disabledReason };
  });
}
