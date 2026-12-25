import { isForestTileWithAfcLandingHold, type AfcJoinDropState } from "./client-afc-join-drop/client-afc-join-drop-state.js";
import { isTropicalForestLatitude } from "./client-constants.js";
import { craterClearsForestAt, type CraterForestState } from "./client-scorch-marks/crater-forest.js";
import type { PostNeighborhood } from "./client-garrison-post/post-neighborhood.js";
import { postFor, type SummitAt } from "./client-garrison-post/post.js";
import { LAYOUTS, tileHash } from "./client-map-3d-forest.js";
import { isNetworkResource, type ResourceType } from "@border-empires/shared";
import { standingTreeFilter } from "./client-forest-war/forest-war.js";
import { umbriteDepositDrawnOnTile } from "./client-map-3d-raw-resource-dispatch/client-map-3d-raw-resource-dispatch.js";
import { umbriteDepositForestKeepSlot } from "./client-map-3d-umbrite-deposit.js";
// A built economic structure replaces a forest tile's trees, both in the
// true-3D renderer (this gate) and the 2D canvas renderer (the structure
// sprite simply paints over the tile). Pulled out as a pure function so the
// rule is unit-testable without spinning up the full 3D render loop.
import type { Tile } from "./client-types.js";

export const shouldDrawForestInstance = (forestTile: boolean, tile: Tile | undefined): boolean =>
  forestTile && !tile?.economicStructure && !isNetworkResource(tile?.resource);

// War in a forest thins a tile's trees as well (see client-forest-war/forest-war.ts).
export { standingTreeFilter } from "./client-forest-war/forest-war.js";

// Which of a drawn forest tile's tree slots stand: war thinning, plus the
// clearing an Umbrite deposit on the tile needs (client-map-3d-umbrite-deposit.ts).
export const forestTreeKeepSlot = (
  tile: Tile | undefined, resource: ResourceType | undefined, worldX: number, worldZ: number, summitAt?: SummitAt, neighborhood?: PostNeighborhood
): ((slot: number) => boolean) | undefined => {
  const keep = standingTreeFilter(tile, worldX, worldZ);
  const standing = umbriteDepositDrawnOnTile(resource, tile, worldX, worldZ) ? umbriteDepositForestKeepSlot(worldX, worldZ, keep) : keep;
  const post = neighborhood && postFor(tile, neighborhood, summitAt);
  if (!post) return standing;
  const layout = LAYOUTS[tileHash(worldX, worldZ, 7, LAYOUTS.length)]!;
  return (slot) => {
    const tree = layout[slot];
    if (!tree || standing?.(slot) === false) return false;
    return Math.hypot(tree.ox - post.localX, tree.oz - post.localZ) > 0.19;
  };
};

/** The forest on a tile: whether its terrain is forest, whether those trees still stand (a crater swallows them), and their species. */
export const forestOnTile = (
  state: CraterForestState & { readonly afcJoinDrop: AfcJoinDropState },
  wx: number,
  wy: number
): { readonly forestTile: boolean; readonly standingForest: boolean; readonly tropicalForestTile: boolean } => {
  const forestTile = isForestTileWithAfcLandingHold(state.afcJoinDrop, wx, wy);
  return {
    forestTile,
    standingForest: forestTile && !craterClearsForestAt(state, wx, wy),
    tropicalForestTile: forestTile && isTropicalForestLatitude(wy)
  };
};
