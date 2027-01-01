// Announces the player's own fights as the server starts them, a flag's and one they ordered themselves alike: an attack
// from a standing flag showed nothing until its result.
import type { ClientState } from "../client-state/client-state.js";
import { trackMusterReportStart } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { noteFightStart } from "./client-battle-banner.js";
import { battleCourseFrom } from "./client-battle-course.js";
import { battlePlace } from "./client-battle-place.js";

const finite = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

export const noteOwnFight = (state: Pick<ClientState, "tiles">, msg: Record<string, unknown>): void => {
  const target = msg.target as { x: number; y: number } | undefined;
  const endsAt = finite(msg.resolvesAt);
  if (!target || endsAt === undefined || !flagsFillFromRegimentsOnly()) return;
  const ground = state.tiles.get(`${target.x},${target.y}`);
  const result = msg.result as { winChance?: unknown; attackerWon?: unknown; battleCourse?: unknown } | undefined;
  const course = battleCourseFrom(result?.battleCourse);
  if (!ground?.ownerId || (ground.ownershipState !== "SETTLED" && !course)) return;
  noteFightStart({
    x: target.x, y: target.y, place: battlePlace(ground), odds: finite(result?.winChance), startsAt: finite(msg.transitEndsAt), endsAt, course,
    won: typeof result?.attackerWon === "boolean" ? result.attackerWon : undefined
  });
};

/** A COMBAT_START: the fight goes on the banner, and its flag's report begins. */
export const trackOwnFightStart = (state: ClientState, msg: Record<string, unknown>): void => {
  trackMusterReportStart(state, msg);
  noteOwnFight(state, msg);
};
