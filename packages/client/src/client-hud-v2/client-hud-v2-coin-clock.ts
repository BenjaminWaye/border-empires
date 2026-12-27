// When the player can pay, as a clock time: "about Sun 06:00". Local time, like the Charges screen's times.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A weekday names one day only this far ahead; later waits give the date. */
const WEEKDAY_MAX_MS = 6 * DAY_MS;
/** Past this the income of today says nothing useful, so no time is given. */
const CLOCK_MAX_MS = 90 * DAY_MS;

const two = (n: number): string => String(n).padStart(2, "0");

/**
 * "about Sun 06:00", or "about Jan 3" when more than about 6 days off. Undefined when affordable, when income is
 * zero, negative or unknown, and past CLOCK_MAX_MS. Counts the exact balance, not the whole coin shown: income of
 * a coin an hour moves the shown figure only hourly, and the time would slip later until it did. Rounded to the
 * hour, or up to 10 minutes when under 2 hours off, so small changes in the estimate do not show.
 */
export const coinReadyClock = (gold: number, cost: number, netPerMinute: number, nowMs: number): string | undefined => {
  const short = cost - gold;
  if (!(short > 0) || !(netPerMinute > 0)) return undefined;
  const waitMs = (short / netPerMinute) * MINUTE_MS;
  if (!(waitMs <= CLOCK_MAX_MS)) return undefined;
  const at = new Date(nowMs + waitMs);
  if (waitMs > WEEKDAY_MAX_MS) return `about ${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  if (waitMs < 2 * HOUR_MS) at.setMinutes(Math.ceil((at.getMinutes() + at.getSeconds() / 60) / 10) * 10, 0, 0);
  else at.setMinutes(at.getMinutes() >= 30 ? 60 : 0, 0, 0);
  return `about ${at.toLocaleDateString("en-US", { weekday: "short" })} ${two(at.getHours())}:${two(at.getMinutes())}`;
};
