// "Your empire fell to X, 3d ago" has to survive a restart. The knock-out notice lives in memory, and the only other
// source, the territory-flip log, holds 24h: a player back after a few days (and a deploy) read "Your empire fell"
// with no who or when (fix check 2026-12-24, pt-oldphone). So the knock-out is also kept on the player: saved in
// snapshots, replayed from its PLAYER_RESPAWNED message since the last one, and turned back into the notice at boot.
// One small record per landless House, removed when it lands again.
import type { PlayerKnockOut } from "@border-empires/game-domain";
import type { PendingRespawnNoticeContext } from "../player-respawn-notice.js";

export const knockOutRecord = (at: number, fellToPlayerId: string | undefined, withdrawn: boolean | undefined): PlayerKnockOut => ({
  at,
  ...(fellToPlayerId ? { fellToPlayerId } : {}),
  ...(withdrawn ? { withdrawn: true } : {})
});

/** Event replay: the knock-out's own announcement (`awaitingRedeploy`) sets the record, any landing clears it. */
export const applyRecoveredKnockOut = (
  players: ReadonlyArray<{ id: string; knockOut?: PlayerKnockOut }>,
  playerId: string,
  payloadJson: string
): void => {
  const player = players.find((entry) => entry.id === playerId);
  if (!player) return;
  const payload = JSON.parse(payloadJson) as { awaitingRedeploy?: unknown; fellAt?: unknown; fellToPlayerId?: unknown };
  if (payload.awaitingRedeploy !== true) {
    delete player.knockOut;
    return;
  }
  // Announcements stored before the record existed carry no time.
  if (typeof payload.fellAt !== "number") return;
  player.knockOut = knockOutRecord(payload.fellAt, typeof payload.fellToPlayerId === "string" ? payload.fellToPlayerId : undefined, undefined);
};

/**
 * Boot: the pending notices of Houses knocked out before the restart and still landless. A House that holds land again
 * drops its record, or its next fall would be announced with the old captor and time.
 */
export const pendingNoticesFromKnockOuts = (
  players: Iterable<{ id: string; knockOut?: PlayerKnockOut }>,
  tiles: Iterable<{ ownerId?: string | undefined }>
): Map<string, PendingRespawnNoticeContext> => {
  const pending = new Map<string, PendingRespawnNoticeContext>();
  const fallen = [...players].filter((player) => player.knockOut);
  if (fallen.length === 0) return pending;
  const landed = new Set<string>();
  for (const { ownerId } of tiles) if (ownerId) landed.add(ownerId);
  for (const player of fallen) {
    const { id, knockOut } = player;
    if (!knockOut) continue;
    if (landed.has(id)) {
      delete player.knockOut;
      continue;
    }
    pending.set(id, {
      ...knockOut,
      reasonCode: "eliminated",
      triggerEvent: "restart",
      previousTerritoryTiles: 0,
      previousTerritoryStrength: 0,
      previousExposure: 0,
      wasEliminated: false,
      respawnPending: true
    });
  }
  return pending;
};
