#!/usr/bin/env python3
"""Generate docs/playtest/schedule.json for a 3-day persona run.

usage: make-schedule.py <day1 YYYY-MM-DD> <utc-offset e.g. +01:00> <baseUrl>
Times are local wall-clock; slot list is the persona plan in docs/playtest/README.md.
"""
import json, sys
from datetime import date, timedelta
from pathlib import Path

PROFILES = {"warlord": "01-after-work-warlord.md", "optimiser": "02-optimiser.md", "achiever": "03-achiever.md",
            "strategist": "04-grand-strategist.md", "snacker": "05-commuter-snacker.md", "diplomat": "06-diplomat.md",
            "predator": "07-predator.md", "newcomer": "08-curious-newcomer.md", "worldbuilder": "09-worldbuilder.md",
            "oldphone": "10-old-phone.md", "craftseeker": "11-craft-seeker.md", "citybuilder": "12-city-builder.md",
            "explorer": "13-explorer.md", "spender": "14-spender.md", "grandparent": "15-casual-grandparent.md"}

# day, HH:MM, persona, minutes, note ("LAST" marks the persona's final session)
SLOTS = """
1 07:40 strategist 25 Morning train. First time opening the game; skeptical.
1 08:10 oldphone 30 Morning coffee. First time opening the game.
1 08:50 optimiser 5 Morning check before work. First open: just a peek before tonight's deep dive.
1 10:15 snacker 3 Coffee break on shift. Installed from a friend's recommendation, first open.
1 12:45 optimiser 5 Lunch check-in.
1 13:00 snacker 3 On the bus, bad 4G connection.
1 14:30 predator 30 Quiet afternoon at the office. First time opening the game; looking for prey.
1 16:30 optimiser 5 Afternoon check-in.
1 17:50 strategist 25 Evening train.
1 18:30 snacker 3 Waiting in a queue.
1 18:45 warlord 15 Just home from work, kids watching TV. First time opening the game.
1 19:10 newcomer 25 After dinner. Saw the ad, first time opening the game.
1 19:40 worldbuilder 30 Evening, sketchbook closed. First time opening the game.
1 20:20 achiever 60 Evening. First time opening the game; wants to see the goals.
1 21:25 diplomat 40 Evening on the sofa. First time opening the game.
1 22:10 optimiser 30 Deep evening planning session.
1 22:30 warlord 10 In bed, phone time before lights out.
1 22:45 predator 20 Checking if your attack resources have refilled.
2 03:00 predator 20 3 a.m. alarm raid while others sleep.
2 03:25 snacker 3 Night shift, quiet ward.
2 07:40 strategist 25 Morning train.
2 08:10 oldphone 30 Morning coffee.
2 08:50 optimiser 5 Morning check before work.
2 10:15 snacker 3 Coffee break.
2 12:30 diplomat 10 Lunch: checking notifications and messages only.
2 12:45 optimiser 5 Lunch check-in.
2 13:00 snacker 3 Bus, bad 4G connection.
2 14:30 predator 20 Afternoon tea break at work.
2 16:30 optimiser 5 Afternoon check-in.
2 17:50 strategist 25 Evening train.
2 18:30 snacker 3 Waiting in a queue.
2 19:00 newcomer 15 After dinner, day 2.
2 19:30 achiever 30 Evening.
2 20:10 diplomat 40 Evening on the sofa.
2 21:00 optimiser 30 Deep evening planning session.
2 22:30 warlord 10 In bed. You missed this evening (kid's football) - first look since last night.
2 22:45 predator 20 Night session.
3 08:10 oldphone 30 Morning coffee. LAST
3 08:50 strategist 25 Morning, same habit.
3 09:30 optimiser 5 Morning check.
3 10:00 snacker 3 Break.
3 11:00 predator 20 Late-morning raid.
3 12:30 diplomat 10 Lunch: checking notifications.
3 13:00 optimiser 5 Lunch check-in.
3 14:00 snacker 3 Break.
3 15:00 predator 20 Afternoon session. LAST
3 16:00 worldbuilder 30 Afternoon. You skipped yesterday entirely. LAST
3 17:50 strategist 25 Evening. LAST
3 18:45 warlord 15 Evening before dinner.
3 19:10 newcomer 20 Evening - decide in character whether you even open it. LAST
3 19:40 achiever 30 Evening. LAST
3 20:20 diplomat 40 Evening. LAST
3 21:10 optimiser 30 Deep evening session. LAST
3 21:45 snacker 3 Evening. LAST
3 22:30 warlord 10 In bed. LAST
1 09:15 citybuilder 45 Day off, morning coffee. First time opening the game.
1 10:40 grandparent 20 Mid-morning tea. Your grandson installed it for you; first time opening the game.
1 11:30 spender 15 Lunch break. First time opening the game.
1 15:40 explorer 30 Rained off site early. First time opening the game.
1 17:00 craftseeker 40 Workshop swept, early evening. A friend said it's made by a tiny team; first time opening the game.
1 23:10 spender 20 Evening on the sofa.
1 23:40 explorer 20 Late night in halls.
2 10:40 grandparent 20 Mid-morning tea.
2 17:00 citybuilder 30 Home early, late afternoon.
2 21:40 craftseeker 30 Evening after the workshop.
2 23:10 spender 20 Evening, the only session today.
2 23:40 explorer 20 Late night at home.
3 10:30 grandparent 20 Mid-morning tea. LAST
3 11:35 spender 15 Lunch break.
3 14:15 craftseeker 30 Workshop closed early this afternoon. LAST
3 15:40 explorer 30 Free afternoon. LAST
3 16:40 citybuilder 45 Late afternoon, nothing else planned. LAST
3 23:00 spender 20 Evening. LAST
"""

day1, offset, base = date.fromisoformat(sys.argv[1]), sys.argv[2], sys.argv[3].rstrip("/")
slots = []
for line in SLOTS.strip().splitlines():
    d, t, p, m, note = line.split(" ", 4)
    final = note.endswith(" LAST")
    note = note.removesuffix(" LAST") + (" Last session of the test." if final else "")
    day = day1 + timedelta(days=int(d) - 1)
    slots.append({"id": f"d{d}-{t.replace(':', '')}-{p}", "day": int(d), "at": f"{day.isoformat()}T{t}:00{offset}",
                  "persona": p, "ptId": f"pt-{p}", "profile": "profiles/" + PROFILES[p], "minutes": int(m),
                  "note": note, "final": final,
                  "extraQuery": "?renderer=2d" if p == "oldphone" else "?renderer=3d"})
out = Path(__file__).resolve().parents[2] / "docs" / "playtest" / "schedule.json"
out.write_text(json.dumps({"baseUrl": base, "timezone": offset, "slots": slots}, indent=1))
print(len(slots), "slots from", slots[0]["at"], "to", slots[-1]["at"])
