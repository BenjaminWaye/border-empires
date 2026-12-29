import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import type { FrontierCommandResult } from "../runtime-frontier-command.js";
import { activeAetherBridgeNeighborKeysForPlayer } from "../runtime-encirclement-application.js";
import { neuralWorksPositionsForPlayer } from "../runtime/runtime-neural-works-positions.js";
import type { ActiveAetherBridgeView, RuntimePlayer } from "../runtime-types.js";
import type { MusterAdvanceCooldowns, MusterTickContext } from "./runtime-muster-tick.js";
import type { RuntimeState } from "../runtime/runtime-state.js";
import { isTileVisibleToPlayer } from "./muster-visibility.js";
import { regimentsEnabled } from "@border-empires/shared";
import { superTileActionTarget } from "../landmark-super-tile/landmark-super-tile.js";
import type { ExpandPriceAnchor } from "@border-empires/shared";
import { expandManpowerPriceAt } from "../expand-manpower-price/expand-manpower-price.js";
import { createAttackOdds } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import type { RuntimeCombatSupportContext } from "../runtime-combat-support.js";
import type { RuntimeFogMemoryStores } from "../runtime/runtime-snapshot-sidecars.js";

export type MusterTickContextDeps = {
  // Shared world state: players, tiles, combat locks, the dock network and
  // the visibility coverage cache are all read from here.
  state: Pick<RuntimeState, "players" | "tiles" | "locksByTile" | "dockLinksByDockTileKey" | "dockLanding" | "dockNetworkComponentByTileKey" | "visibilityCoverage">;
  activeSiegeBatteriesByOwner: ReadonlyMap<string, Set<string>>;
  activeRelayBeaconsByOwner: ReadonlyMap<string, Set<string>>;
  neuralWorksTilesByOwner: ReadonlyMap<string, Set<string>>;
  advanceCooldowns: MusterAdvanceCooldowns;
  activeAetherBridgesForPlayer: (playerId: string) => ActiveAetherBridgeView[];
  applyManpowerRegen: (player: RuntimePlayer, at?: number) => void;
  playerManpowerCap: (player: RuntimePlayer) => number;
  /** Tile writes, events and the combat terms an AI flag weighs, as the combat code uses them. */
  combat: RuntimeCombatSupportContext;
  requiredMusterForTarget: (target: DomainTileState, attackerId?: string) => number;
  nextTerritoryAutomationCommandId: (label: string, playerId: string, tileKey: string, at: number) => string;
  handleFrontierCommand: (command: CommandEnvelope, actionType: FrontierCommandType) => FrontierCommandResult;
  isStructureDormant: (playerId: string, tileKey: string, field: "siegeBattery" | "economicStructure") => boolean;
  isInReach: (playerId: string, x: number, y: number) => boolean;
  expandPriceAnchorsForPlayer: (playerId: string) => ExpandPriceAnchor[];
  /** The players' fog memory, for Take towns' towns remembered in the fog. */
  fog: Pick<RuntimeFogMemoryStores, "exploredTiles" | "rememberedTiles">;
  regimentsUnpaid?: (player: RuntimePlayer) => boolean;
};

/**
 * Builds the MusterTickContext consumed by tickMuster/tickWatchedMusterTiles
 * (runtime-muster-tick.ts). Extracted out of runtime.ts (an already-oversized
 * file — see AGENTS.md's file-line-limit rule) so wiring a new field here
 * doesn't grow that file further.
 */
export const buildMusterTickContext = (deps: MusterTickContextDeps): MusterTickContext => ({
  regimentsOnly: regimentsEnabled(),
  regimentsUnpaid: (playerId: string) => {
    const player = deps.state.players.get(playerId);
    return player !== undefined && deps.regimentsUnpaid?.(player) === true;
  },
  players: deps.state.players,
  tiles: deps.state.tiles,
  activeSiegeBatteriesByOwner: deps.activeSiegeBatteriesByOwner,
  activeRelayBeaconsByOwner: deps.activeRelayBeaconsByOwner,
  neuralWorksPositionsForPlayer: (playerId: string) =>
    neuralWorksPositionsForPlayer(deps.neuralWorksTilesByOwner, playerId, deps.state.tiles, (ownerId, tileKey, field) =>
      deps.isStructureDormant(ownerId, tileKey, field)
    ),
  applyManpowerRegen: (player: RuntimePlayer, at?: number) => deps.applyManpowerRegen(player, at),
  playerManpowerCap: (player: RuntimePlayer) => deps.playerManpowerCap(player),
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => deps.combat.replaceTileState(tileKey, tile, commandId),
  emitEvent: (event: SimulationEvent) => deps.combat.emitEvent(event),
  emitPlayerStateUpdate: (input: { commandId: string; playerId: string }) => deps.combat.emitPlayerStateUpdate(input),
  tileDeltaFromState: (tile: DomainTileState) => deps.combat.tileDeltaFromState(tile),
  // An attack on any tile of an AFC/relic site fights the centre (runtime-frontier-command.ts), so
  // price it there too: a fort on an AFC must count for a flag aimed at one of its footprint tiles.
  requiredMusterForTarget: (target: DomainTileState, attackerId?: string) =>
    deps.requiredMusterForTarget(superTileActionTarget(deps.state.tiles, target), attackerId),
  nextTerritoryAutomationCommandId: (label: string, playerId: string, tileKey: string, at: number) =>
    deps.nextTerritoryAutomationCommandId(label, playerId, tileKey, at),
  handleFrontierCommand: (command: CommandEnvelope, actionType: FrontierCommandType) => deps.handleFrontierCommand(command, actionType),
  locksByTile: deps.state.locksByTile,
  attackOddsForPlayer: (playerId: string) => createAttackOdds(deps.combat, playerId, deps.activeSiegeBatteriesByOwner.get(playerId) ?? []),
  advanceCooldowns: deps.advanceCooldowns,
  dockCrossingTargetsByDockTileKey: deps.state.dockLanding.landingTileKeysByOriginDockKey,
  aetherBridgeNeighborKeysForPlayer: (playerId: string) =>
    activeAetherBridgeNeighborKeysForPlayer({ activeAetherBridgesForPlayer: deps.activeAetherBridgesForPlayer }, playerId),
  isStructureDormant: (playerId: string, tileKey: string, field: "siegeBattery" | "economicStructure") =>
    deps.isStructureDormant(playerId, tileKey, field),
  isInReach: (playerId: string, x: number, y: number) => deps.isInReach(playerId, x, y),
  expandPriceAt: (playerId: string, x: number, y: number) => {
    const player = deps.state.players.get(playerId);
    return player === undefined ? Number.POSITIVE_INFINITY : expandManpowerPriceAt(player, deps.expandPriceAnchorsForPlayer(playerId), x, y);
  },
  isTileVisibleToPlayer: (playerId: string, x: number, y: number) => isTileVisibleToPlayer(deps.state, playerId, x, y),
  isTileExploredByPlayer: (playerId: string, x: number, y: number) => deps.fog.exploredTiles.isExplored(playerId, x, y),
  rememberedTownOwner: (playerId: string, x: number, y: number) => {
    const record = deps.fog.rememberedTiles.recall(playerId, `${x},${y}`);
    return record?.town ? record.ownerId : undefined;
  }
});
