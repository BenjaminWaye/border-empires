// Announces the player's own fights as the server starts them, a flag's and one they ordered themselves alike: an attack
// from a standing flag showed nothing until its result.
import type { ClientState } from "../client-state/client-state.js";
import { trackMusterReportStart } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { noteFightStart } from "./client-battle-banner.js";
import { battleCourseFrom, type WatchedFight } from "./client-battle-course.js";
import { battlePlace } from "./client-battle-place.js";

const finite = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** The player's own fights under way, by target tile, for the tile panel and the battle screen. The oldest go first. */
const WATCHED_KEPT = 64;
const watched = new Map<string, WatchedFight>();

/** The player's own fight at a tile while it lasts. */
export const ownFightWatchedAt = (x: number, y: number, nowMs = Date.now()): WatchedFight | undefined => {
  const fight = watched.get(`${x},${y}`);
  return fight && nowMs < fight.endsAt ? fight : undefined;
};

const watch = (fight: WatchedFight): void => {
  const key = `${fight.x},${fight.y}`;
  watched.delete(key);
  watched.set(key, fight);
  if (watched.size > WATCHED_KEPT) watched.delete(watched.keys().next().value as string);
};

/** How the server names the attacks a flag makes by itself. */
const AUTO_PREFIX = "territory-auto:";

export const noteOwnFight = (state: Pick<ClientState, "tiles">, msg: Record<string, unknown>): void => {
  const target = msg.target as { x: number; y: number } | undefined;
  const endsAt = finite(msg.resolvesAt);
  if (!target || endsAt === undefined || !flagsFillFromRegimentsOnly()) return;
  const ground = state.tiles.get(`${target.x},${target.y}`);
  const result = msg.result as { winChance?: unknown; attackerWon?: unknown; battleCourse?: unknown } | undefined;
  const course = battleCourseFrom(result?.battleCourse);
  const odds = finite(result?.winChance);
  const won = typeof result?.attackerWon === "boolean" ? result.attackerWon : undefined;
  // 0 is "no march" from a server that sends the unset field: read as a start, every fight was over as it began.
  const fight: WatchedFight = { x: target.x, y: target.y, odds, startsAt: finite(msg.transitEndsAt) || undefined, endsAt, course, won };
  // Certain odds without rounds are empty ground walked onto, not a fight.
  if (course || (odds !== undefined && odds < 1)) watch(fight);
  if (!ground?.ownerId || (ground.ownershipState !== "SETTLED" && !course)) return;
  noteFightStart({ ...fight, place: battlePlace(ground), ordered: !String(msg.commandId ?? AUTO_PREFIX).startsWith(AUTO_PREFIX) });
};

/** A COMBAT_START: the fight goes on the banner, and its flag's report begins. */
export const trackOwnFightStart = (state: ClientState, msg: Record<string, unknown>): void => {
  trackMusterReportStart(state, msg);
  noteOwnFight(state, msg);
};
