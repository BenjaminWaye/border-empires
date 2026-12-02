import type { DomainTileState } from "@border-empires/game-domain";
import { ownedTownDeltasAfterDomainChange } from "./domain-town-resync/domain-town-resync.js";
import { countStructureBuilt } from "./achievements/achievement-counters.js";
import { MANUFACTORY_INSTANT_GOLD_BONUS } from "@border-empires/game-domain";
import { INCUBATION_ENGINE_INSTANT_POPULATION_BURST, STRUCTURE_REGISTRY, type MonumentalStructureType } from "@border-empires/shared";
import type { SimulationTileWireDelta } from "./runtime-types.js";
import type { RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { isMonumentBaseType, monumentClaimOwnerId, monumentPartTypesForBaseType } from "./monument-uniqueness.js";
import { incubationBurstAlreadyGranted } from "./incubation-burst-guard.js";
import { announceMonumentClaim, resolveLostMonumentAssemblyRace } from "./runtime-monument-claim.js";

// Extracted out of runtime-structure-command-handlers.ts so that file stays
// net-smaller (500-line budget, AGENTS.md). Build-completion helpers and the
// completion handler itself: the Incubation Engine instant population burst and
// completeStructureBuild.
//
// Converters used to start mode-locked on build completion (converterBuildModeLockFields,
// removed) so that "build in cheap mode, flip immediately" wasn't a cheaper path to the
// expensive mode. That lock isn't needed: a freshly built converter already defaults to
// SYNTHESIZE unlocked, and handleSetConverterStructureModeCommand
// (runtime-economic-structure-command-handlers.ts) re-locks on every successful flip
// regardless of direction — so at most one flip is ever free, same as before.

// Consumes (removes) every one of the owner's active components for the
// monument that just completed — a completed monument no longer needs the
// staging structures that assembled it, and its own CRYSTAL slot cost was
// raised by 3 (the total the 3 components occupied) specifically to account
// for this.
export function consumeMonumentParts(
  context: RuntimeStructureCommandContext,
  ownerId: string,
  baseType: MonumentalStructureType,
  commandId: string
): void {
  const partTypes = new Set(monumentPartTypesForBaseType(baseType));
  const matchingKeys: string[] = [];
  for (const [tileKey, tile] of context.tiles) {
    if (tile.economicStructure?.ownerId === ownerId && tile.economicStructure.status === "active" && partTypes.has(tile.economicStructure.type)) {
      matchingKeys.push(tileKey);
    }
  }
  if (matchingKeys.length === 0) return;
  const tileDeltas: SimulationTileWireDelta[] = [];
  for (const tileKey of matchingKeys) {
    const tile = context.tiles.get(tileKey);
    if (!tile) continue;
    const clearedTile = { ...tile, economicStructure: undefined } as DomainTileState;
    context.replaceTileState(tileKey, clearedTile, commandId);
    tileDeltas.push(context.tileDeltaFromState(clearedTile));
  }
  if (tileDeltas.length > 0) {
    context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: ownerId, tileDeltas });
    context.emitPlayerStateUpdate({ commandId, playerId: ownerId });
  }
}

export function grantIncubationEnginePopulationBurst(
  context: RuntimeStructureCommandContext,
  ownerId: string,
  x: number,
  y: number,
  commandId: string
): number | undefined {
  const townKey = context.assignedTownKeyForSupportTile(ownerId, x, y);
  if (!townKey) return undefined;
  const townTile = context.tiles.get(townKey);
  if (!townTile?.town || townTile.ownerId !== ownerId) return undefined;
  if (incubationBurstAlreadyGranted(townTile.town, ownerId)) return undefined;
  const updatedTownTile: DomainTileState = {
    ...townTile,
    town: {
      ...townTile.town,
      incubationBurstGrantedTo: ownerId,
      population: (townTile.town.population ?? 0) + INCUBATION_ENGINE_INSTANT_POPULATION_BURST,
      maxPopulation: (townTile.town.maxPopulation ?? 0) + INCUBATION_ENGINE_INSTANT_POPULATION_BURST
    }
  };
  context.replaceTileState(townKey, updatedTownTile, commandId);
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId,
    playerId: ownerId,
    tileDeltas: [context.tileDeltaFromState(updatedTownTile)]
  });
  return INCUBATION_ENGINE_INSTANT_POPULATION_BURST;
}

export function grantManufactoryInstantGoldBonus(
  context: RuntimeStructureCommandContext,
  ownerId: string
): void {
  const owner = context.players.get(ownerId);
  if (!owner) return;
  owner.points += MANUFACTORY_INSTANT_GOLD_BONUS;
}

/**
 * Towns re-sent when an economic structure finishes. A town's coin/day rides on its own tile (goldPerMinute),
 * so a Manufactory going active changed the server's numbers but no town delta went out: the town screen kept
 * "+18/day" until a focus change rewrote the town tile (playtest run 6, 2026-12-02, pt-citybuilder). Every
 * owned town, as domain-town-resync.ts does for domains: a network structure (Clearing House) moves towns it
 * doesn't sit beside. Without a runtime summary, the towns the tile supports. Forts and the like change no town.
 */
const townDeltasAfterCompletion = (context: RuntimeStructureCommandContext, ownerId: string, structureTile: DomainTileState, structureKey: string, economic: boolean) => {
  if (!economic) return [];
  if (context.summaryForPlayer) {
    return ownedTownDeltasAfterDomainChange({ tiles: context.tiles, summaryForPlayer: context.summaryForPlayer, tileDeltaFromState: context.tileDeltaFromState }, ownerId, new Set([structureKey]));
  }
  return context.supportedTownKeysForTile(ownerId, structureTile.x, structureTile.y).flatMap((townKey) => {
    const town = townKey === structureKey ? undefined : context.tiles.get(townKey);
    return town?.town && town.ownerId === ownerId ? [context.tileDeltaFromState(town)] : [];
  });
};

export function completeStructureBuild(context: RuntimeStructureCommandContext, targetKey: string, ownerId: string, structureType: string, commandId: string): void {
  const spec = STRUCTURE_REGISTRY[structureType];
  if (!spec) return;
  const latest = context.tiles.get(targetKey);
  if (!latest || latest.ownerId !== ownerId) return;
  const structure = latest[spec.tileField];
  if (!structure || structure.ownerId !== ownerId || structure.status !== "under_construction") return;
  // Held by an unresolved attack on the tile (attack-development-hold.ts); resuming re-arms completion.
  if (structure.pausedAt !== undefined) return;
  if (spec.tileField === "economicStructure" && latest.economicStructure?.type !== structureType) return;

  // §16: two players' assemblies can both be "under_construction" at once (the reject gate only sees an already-ACTIVE one) — the completion race's loser must not also go active.
  if (isMonumentBaseType(structureType)) {
    const claimedBy = monumentClaimOwnerId(context.tiles, structureType);
    if (claimedBy && claimedBy !== ownerId) {
      resolveLostMonumentAssemblyRace(context, targetKey, latest, ownerId, structureType, commandId);
      return;
    }
  }

  const { completesAt: _, startedAt: _startedAt, upgradingFrom: _replacedTier, ...activeStructure } = structure as typeof structure & { upgradingFrom?: unknown };

  const completedTile = {
    ...latest,
    [spec.tileField]: {
      ...activeStructure,
      status: "active",
      activatedAt: context.now()
    }
  } as DomainTileState;

  context.replaceTileState(targetKey, completedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: ownerId, tileDeltas: [context.tileDeltaFromState(completedTile), ...townDeltasAfterCompletion(context, ownerId, completedTile, targetKey, spec.tileField === "economicStructure")] });
  countStructureBuilt(context.players.get(ownerId));
  // Manufactory rebalance (structure-detail-screen task): instant one-time gold
  // grant on completion, on top of its ongoing flat/percentage gold bonuses.
  // Credited before the single emitPlayerStateUpdate call below so that
  // broadcast carries the post-bonus gold total rather than a stale value
  // followed by a second, redundant PLAYER_UPDATE.
  if (structureType === "MANUFACTORY") {
    grantManufactoryInstantGoldBonus(context, ownerId);
  }
  context.emitPlayerStateUpdate({ commandId, playerId: ownerId });
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId, playerId: ownerId });
  // Relay Beacon's vision bonus (and, once active, a Siege Battery's own)
  // is applied by reconcileOutpostVisionBonus via the replaceTileState call
  // above — runtime-outpost-vision.ts.
  if (isMonumentBaseType(structureType)) {
    announceMonumentClaim(context, structureType, ownerId, commandId, completedTile.x, completedTile.y);
    consumeMonumentParts(context, ownerId, structureType, commandId);
  }
  // Incubation Engine: instant population burst (once per owner per town,
  // incubation-burst-guard.ts) on build completion, applied to both the
  // town's current population AND its cap (a burst that gets silently
  // absorbed into existing headroom wouldn't read as a "burst" at all).
  const populationBurst = structureType === "INCUBATION_ENGINE"
    ? grantIncubationEnginePopulationBurst(context, ownerId, completedTile.x, completedTile.y, commandId)
    : undefined;
  context.recordPersonalImpact?.({
    id: `building:${commandId}`,
    kind: "BUILDING_COMPLETED",
    playerId: ownerId,
    occurredAt: context.now(),
    x: completedTile.x,
    y: completedTile.y,
    structureType,
    ...(structureType === "MANUFACTORY" ? { instantGold: MANUFACTORY_INSTANT_GOLD_BONUS } : {}),
    ...(populationBurst ? { populationBurst } : {})
  });
  // Relay Beacon (and other reach-anchor) activations happened synchronously
  // inside replaceTileState above, but this completion itself runs off a
  // scheduleAfter timer rather than queueCommandForProcessing, so the border
  // change must be flushed explicitly here or it sits dirty until some other
  // command happens to trigger a flush.
  context.flushReachUpdates(`reach-update:${commandId}`);
}
