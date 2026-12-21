// The "digest day": 07:00 to 07:00 Europe/Stockholm, the span between two
// daily digest posts (daily-activity-digest-poll.ts fires at 07:00 Stockholm
// and re-anchors to the wall clock, so posts are 23h or 25h apart across a DST
// change). A once-a-day event, the Worldbreaker Shot, is told in exactly one
// digest only if every digest reads the same aligned day: a rolling 24h
// window drops a shot in the autumn and tells one twice in the spring.
const DIGEST_TIME_ZONE = "Europe/Stockholm";
const DIGEST_HOUR = 7;
const DAY_S = 24 * 60 * 60;
const HALF_DAY_S = DAY_S / 2;

const wallSecondsOfDay = (ms: number): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DIGEST_TIME_ZONE,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(new Date(ms));
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return get("hour") * 3600 + get("minute") * 60 + get("second");
};

/** Seconds from 07:00 to the wall time of `ms`, in [-12h, 12h). */
const offsetFromDigestHour = (ms: number): number => {
  const raw = wallSecondsOfDay(ms) - DIGEST_HOUR * 3600;
  return ((raw + HALF_DAY_S) % DAY_S + DAY_S) % DAY_S - HALF_DAY_S;
};

/** The most recent 07:00 Stockholm at or before `ms`. */
export const latestDigestBoundary = (ms: number): number => {
  const wholeSecond = ms - (((ms % 1000) + 1000) % 1000);
  const sinceSeven = (((wallSecondsOfDay(ms) - DIGEST_HOUR * 3600) % DAY_S) + DAY_S) % DAY_S;
  // Wall-clock time since 07:00 is off by the hour a DST change in between
  // added or removed: snap the guess back onto 07:00 wall time.
  let boundary = wholeSecond - sinceSeven * 1000;
  boundary -= offsetFromDigestHour(boundary) * 1000;
  return boundary > ms ? latestDigestBoundary(boundary - 1) : boundary;
};

/** The last complete digest day before `now`: [start, end). */
export const lastDigestDay = (now: number): { start: number; end: number } => {
  const end = latestDigestBoundary(now);
  return { start: latestDigestBoundary(end - 1), end };
};
