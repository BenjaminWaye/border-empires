// Plain "your empire fell" copy for an elimination respawn notice. Playtest:
// three players were wiped out while offline and respawned with only the
// recovery-diagnostics overlay (written for sign-in/startup repair bugs), so
// they could not tell what had happened. Recovery reasons keep that overlay.
import type { PlayerRespawnNotice } from "../client-types.js";
import { formatDuration } from "../client-duke-panel/client-duke-format.js";

/** "5h ago", "just now" under a minute; undefined for a missing or future time. Playtest Run 7: the card said who, never when. */
export const fellAgoText = (at: number | undefined, now: number): string | undefined => {
  if (typeof at !== "number" || !Number.isFinite(at) || at > now) return undefined;
  return now - at < 60_000 ? "just now" : `${formatDuration(now - at)} ago`;
};

/** "(12, 34)" from the notice's "12,34" spawn tile key. */
const spawnCoordsLabel = (spawnTileKey: string | undefined): string | undefined => {
  const [x, y] = (spawnTileKey ?? "").split(",").map((part) => Number(part.trim()));
  return spawnTileKey && Number.isFinite(x) && Number.isFinite(y) ? `(${x}, ${y})` : undefined;
};

export const isEmpireFellNotice = (notice: PlayerRespawnNotice): boolean => notice.reasonCode === "eliminated";

/** Barbarians have no player name; anyone else unknown to the client stays unnamed. */
const captorLabel = (captorId: string, nameOf: (playerId: string) => string | undefined): string | undefined =>
  captorId.startsWith("barbarian") ? "the Insurgents" : nameOf(captorId);

/** `now`, when given, adds how long ago it fell (the overlay); the Chronicle entry carries its own time, so it passes none. */
export const empireFellMessage = (notice: PlayerRespawnNotice, nameOf: (playerId: string) => string | undefined, now?: number): string => {
  const coords = spawnCoordsLabel(notice.spawnTileKey);
  const newStart = coords ? `You've been given a new start at ${coords}.` : "You've been given a new start.";
  if (notice.withdrawn) return `You withdrew your House. ${newStart}`;
  const captor = notice.fellToPlayerId ? captorLabel(notice.fellToPlayerId, nameOf) : undefined;
  // The notice's `at` is the knock-out itself (runtime-respawn-helpers.ts preparePlayerRespawnNotice), not the landing.
  const ago = now === undefined ? undefined : fellAgoText(notice.at, now);
  const fell = `Your empire fell${captor ? ` to ${captor}` : ""}${ago ? ` ${ago}` : ""}.`;
  return `${fell} ${newStart}`;
};

/**
 * Cause line for the "Your empire fell" + Redeploy card while the House waits, landless. `fellToPlayerId` is who took
 * the most of the empire's land in the last 24h, not who took the last tile, hence "fell to"; `fellAt` is when the
 * knock-out happened. Nothing for a withdrawal; only the time for a captor the client cannot name.
 */
export const landlessCauseText = (
  cause: { fellToPlayerId?: string; fellAt?: number; withdrawn?: boolean } | undefined,
  nameOf: (playerId: string) => string | undefined,
  now: number = Date.now()
): string | undefined => {
  if (!cause || cause.withdrawn) return undefined;
  const captor = cause.fellToPlayerId ? captorLabel(cause.fellToPlayerId, nameOf) : undefined;
  const ago = fellAgoText(cause.fellAt, now);
  if (captor) return `Your empire fell to ${captor}${ago ? ` ${ago}` : ""}.`;
  return ago ? `Fell ${ago}.` : undefined;
};
