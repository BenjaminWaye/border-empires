// When the player last came to the game: page load, or a return after being away with the page still open. What the
// Chronicle lists after it happened while they were playing; before it, while they were away.
//
// Page load alone missed the overnight case (PR 11 review): a phone app or tab left open reconnects in place, so a
// truce that ended at 03:00 was "later than page load" and nothing said it had ended.

/** Hidden, or the page stopped (a sleeping laptop, a frozen tab), for this long counts as away. */
export const CHRONICLE_AWAY_AFTER_MS = 60_000;
/** "This visit" on the goodbye card survives a break this long: a phone put down mid-battle is still the same sitting. */
export const VISIT_AWAY_AFTER_MS = 30 * 60_000;
const HEARTBEAT_MS = 15_000;

type PresenceDocument = Pick<Document, "visibilityState" | "addEventListener">;

export type ChronicleSession = { startedAt: () => number };

export const createChronicleSession = (deps: {
  document?: PresenceDocument | undefined;
  now?: () => number;
  awayAfterMs?: number;
  every?: (task: () => void, ms: number) => unknown;
} = {}): ChronicleSession => {
  const now = deps.now ?? Date.now;
  const doc = deps.document;
  let startedAt = now();
  /** Last time the player was known to be here: the page visible and running. */
  let presentAt = startedAt;
  const beat = (): void => {
    if (doc && doc.visibilityState !== "visible") return;
    const at = now();
    if (at - presentAt >= (deps.awayAfterMs ?? CHRONICLE_AWAY_AFTER_MS)) startedAt = at;
    presentAt = at;
  };
  if (doc) {
    doc.addEventListener("visibilitychange", () => {
      // Going hidden: they were here until now.
      if (doc.visibilityState === "visible") beat();
      else presentAt = now();
    });
    (deps.every ?? ((task, ms) => setInterval(task, ms)))(beat, HEARTBEAT_MS);
  }
  return { startedAt: () => (beat(), startedAt) };
};
