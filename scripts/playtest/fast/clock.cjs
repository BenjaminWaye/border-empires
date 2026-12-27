// Preload for the local fast playtest (node --require): the game's clock runs a
// saved offset ahead of the real one. Raising the offset in PLAYTEST_CLOCK_FILE
// jumps every thread forward at once, and one-shot timers that are due by the
// new time fire. Repeating timers keep their real pace. Never load it on staging
// or production.
const { readFileSync } = require("node:fs");

const file = process.env.PLAYTEST_CLOCK_FILE;
const POLL_MS = 500;
const RealDate = Date;
const realNow = RealDate.now.bind(RealDate);
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;

const readOffset = (fallback) => {
  try {
    const value = Number(readFileSync(file, "utf8").trim());
    return Number.isFinite(value) && value >= fallback ? value : fallback; // the clock never goes back
  } catch {
    return fallback;
  }
};

if (file) {
  let offset = readOffset(0);
  const now = () => realNow() + offset;
  class PlaytestDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(now());
      else super(...args);
    }
    static now() {
      return now();
    }
  }
  Object.defineProperty(PlaytestDate, Symbol.hasInstance, { value: (value) => value instanceof RealDate }); // dates made by Node itself
  globalThis.Date = PlaytestDate;

  const pending = new Set();
  const arm = (entry) => {
    entry.timer = realSetTimeout(() => {
      pending.delete(entry);
      entry.callback(...entry.args);
    }, Math.max(0, entry.dueAt - now()));
    if (entry.unrefed) entry.timer.unref();
  };
  globalThis.setTimeout = Object.assign((callback, delay = 0, ...args) => {
    // Short waits (yields, retries, request timeouts) stay real-time; only game-length ones follow the clock.
    if (!(delay >= 60_000)) return realSetTimeout(callback, delay, ...args);
    const entry = { callback, args, dueAt: now() + delay, timer: undefined, unrefed: false };
    pending.add(entry);
    arm(entry);
    const handle = {
      ref: () => { entry.unrefed = false; entry.timer.ref(); return handle; },
      unref: () => { entry.unrefed = true; entry.timer.unref(); return handle; },
      hasRef: () => entry.timer.hasRef(),
      refresh: () => { realClearTimeout(entry.timer); entry.dueAt = now() + delay; pending.add(entry); arm(entry); return handle; },
      close: () => { globalThis.clearTimeout(handle); return handle; },
      [Symbol.toPrimitive]: () => entry.timer[Symbol.toPrimitive](),
      playtestEntry: entry
    };
    return handle;
  }, realSetTimeout);
  globalThis.clearTimeout = globalThis.clearInterval = (handle) => {
    const entry = handle?.playtestEntry ?? [...pending].find((candidate) => candidate.timer === handle || Number(candidate.timer) === handle);
    if (!entry) return realClearTimeout(handle);
    pending.delete(entry);
    realClearTimeout(entry.timer);
  };
  setInterval(() => {
    const next = readOffset(offset);
    if (next === offset) return;
    offset = next;
    for (const entry of [...pending].sort((left, right) => left.dueAt - right.dueAt)) {
      realClearTimeout(entry.timer);
      arm(entry);
    }
  }, POLL_MS).unref();
}
