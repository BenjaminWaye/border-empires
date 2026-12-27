// The respawn notice a redeploy's own PLAYER_UPDATE carries, once. The clients move the camera to its
// spawnTileKey, so no other update may carry it: before, the notice only came with the next sign-in and a
// player who pressed Redeploy stayed looking at the old, now unexplored, spot. Marked on the notice itself
// because PLAYER_UPDATEs are coalesced (runtime-player-update-emitter.ts): whichever one goes out next takes it.
import type { PlayerRespawnNotice } from "@border-empires/shared";

const unsent = new WeakSet<PlayerRespawnNotice>();

export const queueLandingNotice = (notice: PlayerRespawnNotice | undefined): void => {
  if (notice) unsent.add(notice);
};

export const takeLandingNotice = (notice: PlayerRespawnNotice | undefined): { respawnNotice?: PlayerRespawnNotice } =>
  notice && unsent.delete(notice) ? { respawnNotice: notice } : {};
