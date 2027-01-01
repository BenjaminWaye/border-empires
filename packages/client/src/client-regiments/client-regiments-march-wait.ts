// What a march that stands at a defended tile says while the rest of its regiments come. "Needs 12–16 regiments, 6 here,
// 2 coming — call more or lower the effort" read as a failed order, when it goes in with all it has once they arrive
// (sim pressOnCommit; six-player playtest 2027-01-02, pt-predator and pt-warlord).
import { regimentMarchMs, type RegimentWait } from "@border-empires/shared";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { onTheWayTo, trainingFor } from "./client-regiments-flag-actions.js";
import { regimentTimeLeft } from "./client-regiments-time.js";

type MarchFlag = { x: number; y: number; mode?: string | undefined; regimentWait?: RegimentWait | undefined; regiments?: readonly unknown[] | undefined };

/** The most units a rough size can stand for: a march with more regiments than that goes in, whatever its effort asked. */
const MOST_UNITS = { LIGHT: 2, DEFENDED: 4 } as const;

const goesInWith = (wait: RegimentWait, count: number): boolean =>
  count >= wait.regiments || ((wait.defence === "LIGHT" || wait.defence === "DEFENDED") && count > MOST_UNITS[wait.defence]);

/** How many are still coming to a march that attacks once they are there, and until the last one is; undefined when nobody is, or they are too few. */
export const marchWaitsFor = (flag: MarchFlag, now = Date.now() + serverClock.offsetMs()): { here: number; coming: number; lastInMs: number } | undefined => {
  if (flag.mode !== "MARCH" || !flag.regimentWait) return undefined;
  const etas = [
    ...onTheWayTo(flag).map((r) => (r.arrivesAt ?? now) - now),
    ...trainingFor(flag).map((r) => (r.readyAt ?? now) - now + regimentMarchMs(r.homeX, r.homeY, flag.x, flag.y))
  ];
  const here = flag.regiments?.length ?? 0;
  if (etas.length === 0 || !goesInWith(flag.regimentWait, here + etas.length)) return undefined;
  return { here, coming: etas.length, lastInMs: Math.max(0, ...etas) };
};

/** "4 here, 2 more coming. Attacks (376, 35) in about 1m 10s."; undefined when the march waits for its player. */
export const marchWaitText = (flag: MarchFlag, now?: number): string | undefined => {
  const waits = marchWaitsFor(flag, now);
  return waits && flag.regimentWait ? `${waits.here} here, ${waits.coming} more coming. Attacks (${flag.regimentWait.x}, ${flag.regimentWait.y}) in about ${regimentTimeLeft(waits.lastInMs)}.` : undefined;
};
