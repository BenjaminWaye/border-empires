#!/usr/bin/env python3
"""How the fast playtest's Houses stand, and what the AI Houses spent, from the local simulation. usage: world.py"""
import json, sqlite3, urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
clock = ROOT / ".local-data" / "fast-playtest-clock"
print(f"world is {int(clock.read_text() or 0) / 3_600_000:.0f} h ahead")
metrics = urllib.request.urlopen("http://127.0.0.1:50072/metrics", timeout=10).read().decode()
for name in ("sim_ai_command_total", "sim_ai_command_rejected_total"):
    rows = [line.split('type="')[1].split('"} ') for line in metrics.splitlines() if line.startswith(name + "{type=")]
    print(name, {kind: int(float(n)) for kind, n in rows if float(n) > 0})
db = sqlite3.connect(f"file:{ROOT}/.local-data/fast-playtest.db?mode=ro", uri=True)
summary = db.execute("select summary_json from world_status_current").fetchone()
houses = json.loads(summary[0])["leaderboard"]["overall"] if summary else []
for house in houses[:26]:
    print(f"{house['id']:<16}{house['tiles']:>5} tiles {house['incomePerMinute'] * 1440:>7.0f} coin/day {house['techs']:>3} manifests {house['manpowerCap']:>6} manpower cap")
print("AI turns ended:", dict(Counter(player for (player,) in db.execute(
    "select json_extract(event_payload,'$.playerId') from world_events where event_type='AI_TURN_ENDED'"))) or "see the server log")
