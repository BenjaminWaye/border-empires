import { isAfcFootprintClear } from "@border-empires/shared";
import { STARTING_MODULE_TECH_ID, type DomainTileState } from "@border-empires/game-domain";
import { prepareAfcLandingFootprint } from "../afc-landing-footprint/afc-landing-footprint.js";
import { clearBarbariansAroundAfcLanding } from "../afc-landing-footprint/afc-landing-barbarian-clear.js";
import { liveTile } from "../afc-landing-footprint/afc-landing-live-tile.js";
import { clearWaystationsAroundAfcLanding, withoutLandingWaystation } from "../afc-landing-footprint/afc-landing-waystation-clear.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAiControlledActor } from "../runtime-player-factory.js";
import type { RuntimeRespawnContext } from "../runtime-respawn-helpers.js";

/** Command id prefix of a founding landing; the town lost alert skips these (ownership-change-alert.ts). */
export const FOUNDING_AFC_COMMAND_PREFIX = "founding-afc:";

/**
 * Worldgen seeds an AI House as one tile with a SETTLEMENT town and no AFC, while a player's House opens
 * the contest on an AFC. This lands the AI House's opening AFC on that tile, the way a player's lands, so
 * every House starts by the same rule. Without it a House opens with 10 coin against a 20 coin
 * replacement and can build nothing for its first day or two.
 *
 * Only a House still exactly as seeded qualifies: that one tile, no AFC lost, awaited or on order
 * (`afcRecovery`). A House that lost its AFC still pays for the next one. It is done here and not in
 * worldgen because a snapshot leaves out tiles equal to the regenerated world.
 */
export const landFoundingAiAfc = (ctx: RuntimeRespawnContext, playerId: string): boolean => {
  const player = ctx.players.get(playerId);
  if (!player || !isAiControlledActor(playerId, player.isAi) || playerId.startsWith("barbarian-")) return false;
  const recovery = player.afcRecovery;
  if (recovery?.requiredSince !== undefined || recovery?.lostAt !== undefined || recovery?.pending) return false;
  const summary = ctx.summaryForPlayer(playerId);
  if (summary.controlledAfcCount > 0 || summary.ownedAfcTileKeys.size > 0 || summary.territoryTileKeys.size !== 1) return false;
  const [tileKey] = summary.territoryTileKeys;
  const tile = tileKey ? ctx.tiles.get(tileKey) : undefined;
  if (!tileKey || !tile || tile.terrain !== "LAND" || tile.town?.populationTier !== "SETTLEMENT") return false;
  const { town: _seededTown, ...site } = withoutLandingWaystation(tile);
  if (!isAfcFootprintClear((x, y) => (x === tile.x && y === tile.y ? site : ctx.tiles.get(simulationTileKey(x, y))), tile.x, tile.y)) {
    ctx.runtimeLogInfo({ type: "ai_house_founding_blocked", playerId, tileKey }, "no room for an AI House's opening AFC; it has to buy one");
    return false;
  }
  const commandId = `${FOUNDING_AFC_COMMAND_PREFIX}${playerId}:${ctx.now()}`;
  // The town goes first, in its own write: swapped straight for the AFC, the tile would never count as a
  // newly gained base, and the House would miss the land around it that every other landing claims.
  ctx.replaceTileState(tileKey, site, commandId);
  const flattened = prepareAfcLandingFootprint(ctx, tile.x, tile.y, commandId);
  const clearedBarbarians = clearBarbariansAroundAfcLanding(ctx, tile.x, tile.y, commandId);
  const clearedWaystations = clearWaystationsAroundAfcLanding(ctx, playerId, tile.x, tile.y, commandId);
  const now = ctx.now();
  const afcTile: DomainTileState = { ...site, ownershipState: "SETTLED", afc: { ownerId: playerId, status: "active", activatedAt: now, landedAt: now, modules: [STARTING_MODULE_TECH_ID], houseModules: [STARTING_MODULE_TECH_ID] } };
  ctx.replaceTileState(tileKey, afcTile, commandId);
  const [landed, ...others] = [afcTile, ...flattened, ...clearedBarbarians, ...clearedWaystations].map((entry) => ctx.tileDeltaFromState(liveTile(ctx, entry)));
  // A tile's first delta leaves out fields it lacks, and a replay reads that as unchanged: say the town is gone.
  ctx.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [{ ...landed!, townJson: "" }, ...others] });
  ctx.emitPlayerStateUpdate({ commandId, playerId });
  ctx.runtimeLogInfo({ type: "ai_house_founded", playerId, tileKey }, "landed an AI House's opening AFC");
  return true;
};
