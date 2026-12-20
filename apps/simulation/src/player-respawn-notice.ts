import type { PlayerRespawnNotice, PlayerRespawnReasonCode, TileKey } from "@border-empires/shared";

export type PendingRespawnNoticeContext = {
  at: number;
  reasonCode: PlayerRespawnReasonCode;
  triggerEvent: string;
  previousTerritoryTiles: number;
  previousTerritoryStrength: number;
  previousExposure: number;
  wasEliminated: boolean;
  respawnPending: boolean;
  wasOnline?: boolean;
  previousHomeTileKey?: TileKey;
  fellToPlayerId?: string;
  withdrawn?: boolean;
  /** `at` is when the notice was made, not the knock-out (a Redeploy after a restart lost the in-memory one). */
  fellAtUnknown?: boolean;
};

const reasonCopy = (
  playerName: string,
  context: PendingRespawnNoticeContext
): Pick<PlayerRespawnNotice, "title" | "summary" | "detail"> => {
  if (context.reasonCode === "eliminated") {
    return {
      title: "Your House has redeployed after elimination",
      summary: "The simulation detected that your empire no longer had a surviving foothold and moved you to a fresh AFC landing.",
      detail: `${playerName}'s previous empire state had ${context.previousTerritoryTiles} territory tiles when elimination recovery triggered.`
    };
  }
  if (context.reasonCode === "auth_recovery") {
    return {
      title: "Your empire was recovered during sign-in",
      summary: "Your account loaded into a non-playable empire state, so the simulation created a fresh AFC landing instead of leaving you stuck without a foothold.",
      detail: `${playerName}'s saved empire record did not contain a playable foothold at login time, so account recovery required redeployment.`
    };
  }
  return {
    title: "Your empire was recovered during simulation startup",
    summary: "The simulation found your empire in a non-playable state while rebuilding the world and required redeployment to keep the empire usable.",
    detail: `${playerName}'s saved empire record was repaired during startup because the world loaded without a playable foothold for this player.`
  };
};

export const buildRewritePlayerRespawnNotice = (args: {
  playerId: string;
  playerName: string;
  context: PendingRespawnNoticeContext;
  spawnTileKey: TileKey;
}): PlayerRespawnNotice => {
  const copy = reasonCopy(args.playerName, args.context);
  return {
    id: `${args.context.triggerEvent}:${args.playerId}:${args.context.at}`,
    at: args.context.at,
    reasonCode: args.context.reasonCode,
    triggerEvent: args.context.triggerEvent,
    playerId: args.playerId,
    playerName: args.playerName,
    previousTerritoryTiles: args.context.previousTerritoryTiles,
    previousTerritoryStrength: args.context.previousTerritoryStrength,
    previousExposure: args.context.previousExposure,
    wasEliminated: args.context.wasEliminated,
    respawnPending: args.context.respawnPending,
    ...(typeof args.context.wasOnline === "boolean" ? { wasOnline: args.context.wasOnline } : {}),
    ...(args.context.previousHomeTileKey ? { previousHomeTileKey: args.context.previousHomeTileKey } : {}),
    ...(args.context.fellToPlayerId ? { fellToPlayerId: args.context.fellToPlayerId } : {}),
    ...(args.context.withdrawn ? { withdrawn: true } : {}),
    ...(args.context.fellAtUnknown ? { fellAtUnknown: true } : {}),
    spawnTileKey: args.spawnTileKey,
    ...copy
  };
};
