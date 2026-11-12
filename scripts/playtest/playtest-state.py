#!/usr/bin/env python3
"""State helper for the persona playtest orchestrator (docs/playtest/README.md).

usage:
  playtest-state.py status            -> lock age + due slots (json)
  playtest-state.py lock | unlock
  playtest-state.py done <slot-id> <summary...>
"""
import json, sys, time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "docs" / "playtest"
STATE = ROOT / "runs" / "state.json"
SCHED = ROOT / "schedule.json"
LOG = ROOT / "runs" / "log.md"


def load():
    return json.loads(STATE.read_text())


def save(s):
    STATE.write_text(json.dumps(s, indent=1))


def due(s):
    now = datetime.now(timezone.utc)
    out = []
    for slot in json.loads(SCHED.read_text())["slots"]:
        at = datetime.fromisoformat(slot["at"])
        if at <= now and slot["id"] not in s["done"]:
            slot["lateMin"] = int((now - at).total_seconds() // 60)
            out.append(slot)
    return sorted(out, key=lambda x: x["at"])


cmd = sys.argv[1]
s = load()
if cmd == "status":
    age = None if not s["lock"] else round((time.time() - s["lock"]) / 60)
    print(json.dumps({"lockAgeMin": age, "due": due(s)}, indent=1))
elif cmd == "lock":
    s["lock"] = time.time(); save(s)
elif cmd == "unlock":
    s["lock"] = None; save(s)
elif cmd == "done":
    sid, summary = sys.argv[2], " ".join(sys.argv[3:])
    slot = next(x for x in json.loads(SCHED.read_text())["slots"] if x["id"] == sid)
    now = datetime.now(timezone.utc)
    late = int((now - datetime.fromisoformat(slot["at"])).total_seconds() // 60)
    s["done"][sid] = {"finishedAt": now.isoformat(), "summary": summary}
    save(s)
    with LOG.open("a") as f:
        f.write(f"- {sid} (finished {now.astimezone().strftime('%a %H:%M')}, {late} min after slot start): {summary}\n")
    print("recorded")
