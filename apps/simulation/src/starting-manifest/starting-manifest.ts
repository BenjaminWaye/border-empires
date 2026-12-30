import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { buildTechUpdatePayload } from "../tech-domain-bridge/tech-domain-bridge.js";

type StartingManifestContext = {
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  readonly emitEvent: (event: SimulationEvent) => void;
  readonly incomePerMinuteForPlayer: (playerId: string) => number;
};

/**
 * Tells a House that just landed which Manifests it already holds. PLAYER_UPDATE carries no techIds, so without this
 * the client kept offering the starting module, and buying it failed (fast playtest run 16: three of three players).
 */
export const emitStartingManifest = (ctx: StartingManifestContext, player: DomainPlayer, commandId: string): void => {
  if (player.isAi || player.techIds.size === 0) return;
  ctx.emitEvent({
    eventType: "TECH_UPDATE",
    commandId,
    playerId: player.id,
    payloadJson: JSON.stringify(buildTechUpdatePayload(player, ctx.tiles.values(), { incomePerMinute: ctx.incomePerMinuteForPlayer(player.id) }))
  });
};
