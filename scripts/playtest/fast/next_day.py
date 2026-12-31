#!/usr/bin/env python3
"""Ends a round of the fast playtest: moves the private world to the next day (docs/playtest-fast.md).

usage: next_day.py [--steps N]     default: every step of the day

The day goes in refill windows of 4 hours, the last one short. Before each jump, and after the last, every AI
House must have ended its turn: a jump mid-turn runs out its two hour turn limit and costs it that refill. If
they don't finish in time nothing jumps, and the exit code is 1; one or two still at war are left behind after 8
minutes, by name.
"""
import argparse, os, re, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HOUR_MS = 3_600_000
# 22 h, not 24: a player away for over 24 h stops earning coin, and the sessions and AI turns take real time too.
STEPS_H = (4, 4, 4, 4, 4, 2)
# One long war can keep a House busy for hours. Going on without it costs that House the rest of its turn.
STRAGGLERS, STRAGGLER_MIN = 2, 8
TURN_ENDED = re.compile(r"playerId: '(ai-\d+)',\s+reason: '\w+',\s+turnMs: \d+,\s+commandCount: \d+,\s+sleepUntilMs: (\d+)")


def awake(log_text, houses, now_ms):
    """The AI Houses still playing: no turn ended yet, or their sleep is over."""
    asleep_until = {player: int(until) for player, until in TURN_ENDED.findall(log_text)}
    return [house for house in houses if asleep_until.get(house, 0) <= now_ms]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--steps", type=int, default=len(STEPS_H), help="run only the last N steps, to finish a day that stopped")
    parser.add_argument("--wait-min", type=float, default=30, help="longest wait for the AI Houses, per step")
    args = parser.parse_args()
    clock = Path(os.environ.get("PLAYTEST_CLOCK_FILE", ROOT / ".local-data" / "fast-playtest-clock"))
    log = Path(os.environ.get("PLAYTEST_LOG_FILE", ROOT / ".local-data" / "fast-playtest.log"))
    count = int(re.search(r"^SIMULATION_AI_PLAYER_COUNT=(\d+)", (ROOT / "deploy/env/staging.env").read_text(), re.M).group(1))
    houses = [f"ai-{number}" for number in range(1, count + 1)]
    offset = lambda: int(clock.read_text().strip() or 0)

    def wait_for_turns(left):
        started = time.time()
        while still := awake(log.read_text(errors="replace"), houses, time.time() * 1000 + offset()):
            if len(still) <= STRAGGLERS and time.time() - started > STRAGGLER_MIN * 60:
                print(f"  going on without {', '.join(still)}: still playing after {STRAGGLER_MIN} min", flush=True)
                return
            if time.time() - started > args.wait_min * 60:
                sys.exit(f"Stopped: {len(still)} AI Houses are still playing ({', '.join(still)}). Finish the day later with --steps {left}")
            time.sleep(3)
        print(f"  all {count} AI Houses have ended their turn ({time.time() - started:.0f} s)", flush=True)

    steps = STEPS_H[len(STEPS_H) - args.steps:]
    for index, hours in enumerate(steps):
        left = len(steps) - index
        wait_for_turns(left)
        try:
            urllib.request.urlopen("http://127.0.0.1:3121/health", timeout=10).read()
        except OSError as error:
            sys.exit(f"Stopped: the gateway doesn't answer ({error}). Finish the day later with --steps {left}")
        following = clock.with_suffix(".next")
        following.write_text(str(offset() + hours * HOUR_MS))
        following.replace(clock)
        print(f"Step {index + 1}/{len(steps)}: world is {offset() / HOUR_MS:.0f} h ahead", flush=True)
        time.sleep(2)  # the servers read the clock twice a second
    wait_for_turns(0)


if __name__ == "__main__":
    main()
