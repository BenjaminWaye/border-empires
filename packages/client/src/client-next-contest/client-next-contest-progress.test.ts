// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONTEST_BUILD_SLOW_MS,
  applyContestRolloverReady,
  contestProgressText,
  ensureContestProgressTicker,
  resetContestProgressForTests
} from "./client-next-contest-progress.js";
import { applyNextContestMessage } from "./client-next-contest.js";

const committed = () => ({ seasonEndStarting: true, seasonStartVoted: true });

describe("contest start progress", () => {
  beforeEach(() => resetContestProgressForTests());

  it("shows nothing until a start is under way for a committed House", () => {
    expect(contestProgressText({ seasonEndStarting: false, seasonStartVoted: true }, 0)).toBeUndefined();
    expect(contestProgressText({ seasonEndStarting: true, seasonStartVoted: false }, 0)).toBeUndefined();
  });

  it("counts up while the next world is built, and says when it is slow", () => {
    const state = committed();
    expect(contestProgressText(state, 1_000)).toBe("Building the next world · 0:00");
    expect(contestProgressText(state, 24_000)).toBe("Building the next world · 0:23");
    expect(contestProgressText(state, 1_000 + CONTEST_BUILD_SLOW_MS + 2_000)).toBe(
      "Still building the next world · 1:32 · taking longer than usual"
    );
  });

  it("switches to a reconnect countdown once the gateway says the world is ready", () => {
    const state = committed();
    contestProgressText(state, 0);
    applyContestRolloverReady(state, { reconnectInMs: 12_400 }, 30_000);
    expect(contestProgressText(state, 30_000)).toBe("World ready · joining in 13s");
    expect(contestProgressText(state, 42_500)).toBe("World ready · joining…");
  });

  it("forgets the clock when the start is cancelled, so a later start counts from zero", () => {
    const state = committed();
    contestProgressText(state, 0);
    state.seasonEndStarting = false;
    expect(contestProgressText(state, 50_000)).toBeUndefined();
    state.seasonEndStarting = true;
    expect(contestProgressText(state, 60_000)).toBe("Building the next world · 0:00");
  });

  it("ignores a ready notice when no start was announced", () => {
    const state = { seasonEndStarting: false, seasonStartVoted: true };
    applyContestRolloverReady(state, { reconnectInMs: 5_000 }, 0);
    expect(state.seasonEndStarting).toBe(false);
    expect(contestProgressText(state, 0)).toBeUndefined();
  });
});

describe("ensureContestProgressTicker", () => {
  beforeEach(() => {
    resetContestProgressForTests();
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("updates the progress line every second while it is on screen", () => {
    const root = document.createElement("div");
    root.innerHTML = `<p data-se-progress></p>`;
    const state = committed();
    ensureContestProgressTicker(root, state);
    const line = root.querySelector("[data-se-progress]");
    expect(line?.textContent).toBe("Building the next world · 0:00");
    vi.advanceTimersByTime(5_000);
    expect(line?.textContent).toBe("Building the next world · 0:05");
    state.seasonEndStarting = false;
    vi.advanceTimersByTime(1_000);
    expect(line?.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });
});

// Regression (review of #3075): the clock was only reset when the progress line
// was painted, so a start cancelled while the line was off screen left a stale
// clock, and the next start opened on "Still building … 10:00".
describe("cancelled start", () => {
  beforeEach(() => {
    resetContestProgressForTests();
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  it("restarts the clock from zero after the gateway cancels a start", () => {
    const state = { me: "p1", seasonStartVoteCount: 10, seasonStartVoteThreshold: 10, seasonStartError: undefined, ...committed() };
    expect(contestProgressText(state)).toBe("Building the next world · 0:00");
    vi.setSystemTime(10_000);
    expect(applyNextContestMessage(state, { type: "SEASON_START_VOTE_UPDATE", starting: false })).toBe(true);
    vi.setSystemTime(600_000);
    applyNextContestMessage(state, { type: "SEASON_START_VOTE_UPDATE", starting: true });
    expect(contestProgressText(state)).toBe("Building the next world · 0:00");
  });

  it("routes the ready notice and ignores unrelated messages", () => {
    const state = { me: "p1", seasonStartVoteCount: 10, seasonStartVoteThreshold: 10, seasonStartError: undefined, ...committed() };
    expect(applyNextContestMessage(state, { type: "SEASON_ROLLOVER_READY", reconnectInMs: 4_000 })).toBe(true);
    expect(contestProgressText(state)).toBe("World ready · joining in 4s");
    expect(applyNextContestMessage(state, { type: "TILE_DELTA_BATCH" })).toBe(false);
  });
});
