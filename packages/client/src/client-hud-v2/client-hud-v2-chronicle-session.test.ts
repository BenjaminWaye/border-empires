import { describe, expect, it } from "vitest";

import { createChronicleSession, VISIT_AWAY_AFTER_MS } from "./client-hud-v2-chronicle-session.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const setup = (awayAfterMs?: number) => {
  const clock = { now: 1_000 };
  let onVisibility = (): void => undefined;
  let beat = (): void => undefined;
  const doc = { visibilityState: "visible" as DocumentVisibilityState, addEventListener: (_type: string, listener: () => void) => { onVisibility = listener; } };
  const session = createChronicleSession({ document: doc as never, now: () => clock.now, ...(awayAfterMs ? { awayAfterMs } : {}), every: (task) => { beat = task; } });
  const show = (visibilityState: DocumentVisibilityState): void => { doc.visibilityState = visibilityState; onVisibility(); };
  /** Plays on, with the page running, for `ms`. */
  const play = (ms: number): void => { for (let left = ms; left > 0; left -= 15_000) { clock.now += 15_000; beat(); } };
  return { clock, session, show, play, beat: () => beat() };
};

describe("when the player last came to the game", () => {
  it("moves to the return when the page was left open overnight in the background", () => {
    const { clock, session, show, beat } = setup();
    show("hidden");
    clock.now += 5 * HOUR;
    // A background tab may still run its timers; that is not the player being here.
    beat();
    clock.now += 5 * HOUR;
    show("visible");
    expect(session.startedAt()).toBe(clock.now);
  });

  it("moves to the wake when the page stopped while still visible (a sleeping laptop)", () => {
    const { clock, session } = setup();
    clock.now += 8 * HOUR;
    expect(session.startedAt()).toBe(clock.now);
  });

  it("stays put while playing and through a short look away", () => {
    const { clock, session, show, play } = setup();
    play(3 * HOUR);
    show("hidden");
    clock.now += 30_000;
    show("visible");
    play(MINUTE);
    expect(session.startedAt()).toBe(1_000);
  });

  // Fast playtest run 3, pt-warlord: two minutes away and the goodbye card forgot the beacon he had destroyed.
  it("keeps one visit through minutes away, for the goodbye card", () => {
    const { clock, session, show } = setup(VISIT_AWAY_AFTER_MS);
    show("hidden");
    clock.now += 5 * MINUTE;
    show("visible");
    expect(session.startedAt()).toBe(1_000);
    show("hidden");
    clock.now += 5 * HOUR;
    show("visible");
    expect(session.startedAt()).toBe(clock.now);
  });
});
