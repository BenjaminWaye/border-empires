// Which shores an Aether Bridge can really reach, by the simulation's own rule (aether-bridge-path.ts). The map used
// to highlight every coast in sight and the server then refused the cast (fast playtest run 3, pt-techtree: "it told
// me 85 places were valid and refused the two I tried").
import { AETHER_BRIDGE_MAX_SEA_TILES, aetherBridgeOrigin } from "@border-empires/game-domain";
import { isSeaTerrain } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { hasAdjacentSeaEightWay } from "../client-tile-action-support/client-tile-action-support.js";
import { tileActionAvailability } from "../client-tile-action-logic/client-tile-action-availability.js";
import type { Tile, TileActionDef } from "../client-types.js";

export const NO_BRIDGE_ORIGIN = `No garrisoned coast of yours 1 to ${AETHER_BRIDGE_MAX_SEA_TILES} sea tiles away, straight across`;
/** On your own coast: the cast is aimed at the other side (six-player playtest 2027-01-06, pt-predator). */
export const BRIDGE_FROM_HERE = "Pick the far shore instead, while a drone sees it";
/** Aiming found no shore at all, for whichever reason. */
export const NO_BRIDGE_SHORE = `No shore to bridge to. It must be in Aether Tower range and 1 to ${AETHER_BRIDGE_MAX_SEA_TILES} sea tiles from your garrisoned coast, straight across.`;

type TerrainAt = (x: number, y: number) => Tile["terrain"];

/** Looks up the shore a bridge to `target` would start from. Your garrisoned shores are gathered once, for many targets. */
export const bridgeOriginFinder = (state: Pick<ClientState, "tiles" | "me">, knownTerrain: TerrainAt): ((target: Pick<Tile, "x" | "y">) => { x: number; y: number } | undefined) => {
  const coasts: Tile[] = [];
  for (const tile of state.tiles.values()) {
    if (tile.ownerId === state.me && tile.ownershipState === "SETTLED" && tile.terrain === "LAND" && hasAdjacentSeaEightWay(tile.x, tile.y, knownTerrain)) coasts.push(tile);
  }
  const isSea = (x: number, y: number): boolean => isSeaTerrain(knownTerrain(x, y));
  return (target) => {
    const origin = aetherBridgeOrigin(coasts, isSea, target.x, target.y);
    // Next to your own shore there is nothing to cross: a cast there would only waste the shot.
    return origin && origin.seaTiles > 0 ? { x: origin.x, y: origin.y } : undefined;
  };
};

/** The tile menu's Aether Bridge row, with the first thing that stands in the way. */
export const aetherBridgeAction = (
  state: Pick<ClientState, "tiles" | "me">,
  tile: Tile,
  input: { towerInRange: boolean; cooldownMs: number; shielded: boolean; knownTerrain: TerrainAt; formatCooldownShort: (ms: number) => string }
): TileActionDef => {
  const reason = !input.towerInRange
    ? "Need active Aether Tower in range"
    : tile.terrain !== "LAND" || !hasAdjacentSeaEightWay(tile.x, tile.y, input.knownTerrain)
      ? "Target must be coastal land"
      : input.shielded
        ? "Landing blocked by enemy Aether Tower"
        : !bridgeOriginFinder(state, input.knownTerrain)(tile)
          ? tile.ownerId === state.me ? BRIDGE_FROM_HERE : NO_BRIDGE_ORIGIN
          : input.cooldownMs > 0
            ? `Tower out of shots · next in ${input.formatCooldownShort(input.cooldownMs)}`
            : "";
  return {
    id: "aether_bridge",
    label: "Aether Bridge",
    ...tileActionAvailability(reason === "", reason, `Free • crosses up to ${AETHER_BRIDGE_MAX_SEA_TILES} sea tiles • 1 tower shot`)
  };
};
