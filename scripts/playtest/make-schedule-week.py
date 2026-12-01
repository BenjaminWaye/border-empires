#!/usr/bin/env python3
"""Generate docs/playtest/schedule.json for a 7-day persona run, two sessions a day.

usage: make-schedule-week.py <day1 YYYY-MM-DD> <utc-offset e.g. +01:00> <baseUrl> [days=7]

Every persona plays a morning and an evening session each day, matching the
GDD audience ("a couple of times a day, 15-30 minutes a visit"). Start times are
staggered about 22 minutes apart so the one browser pane runs them in turn.
The first session is each persona's first ever; the last is marked final.
"""
import json, sys
from datetime import date, timedelta
from pathlib import Path

# persona: (profile, morning minutes, evening minutes, morning note, evening note)
PERSONAS = [
    ("strategist", "04-grand-strategist.md", 20, 25, "On the train to work.", "On the train home."),
    ("oldphone", "10-old-phone.md", 20, 20, "Morning coffee before heading to site.", "After dinner."),
    ("optimiser", "02-optimiser.md", 10, 30, "Between two morning meetings.", "Evening planning session."),
    ("snacker", "05-commuter-snacker.md", 5, 15, "Quick check-in on a break.", "Your one longer sit-down today."),
    ("predator", "07-predator.md", 10, 30, "A look before work.", "Your proper session tonight."),
    ("citybuilder", "12-city-builder.md", 15, 30, "Before work.", "Evening, nothing else planned."),
    ("grandparent", "15-casual-grandparent.md", 20, 20, "Mid-morning tea.", "Evening, the house is quiet."),
    ("explorer", "13-explorer.md", 20, 25, "Lunch break in the van.", "Late evening at home."),
    ("achiever", "03-achiever.md", 10, 30, "Quick check at lunch.", "Evening session."),
    ("worldbuilder", "09-worldbuilder.md", 10, 30, "A short look at lunch.", "Evening session."),
    ("spender", "14-spender.md", 15, 20, "Lunch break.", "Evening."),
    ("diplomat", "06-diplomat.md", 10, 30, "Checking notifications at lunch.", "Evening session."),
    ("craftseeker", "11-craft-seeker.md", 10, 30, "Over breakfast.", "After the workshop is swept."),
    ("warlord", "01-after-work-warlord.md", 10, 15, "On the sofa while the kids watch TV.", "In bed before lights out."),
    ("newcomer", "08-curious-newcomer.md", 10, 20, "A quick look in the morning.", "After dinner."),
]
MORNING_START = 7 * 60  # 07:00
EVENING_START = 17 * 60  # 17:00
STAGGER = 22


def hhmm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


day1, offset, base = date.fromisoformat(sys.argv[1]), sys.argv[2], sys.argv[3].rstrip("/")
days = int(sys.argv[4]) if len(sys.argv) > 4 else 7
slots = []
for d in range(1, days + 1):
    for part, start in (("am", MORNING_START), ("pm", EVENING_START)):
        for i, (p, profile, m_am, m_pm, n_am, n_pm) in enumerate(PERSONAS):
            t = hhmm(start + i * STAGGER)
            first = d == 1 and part == "am"
            final = d == days and part == "pm"
            minutes = 20 if first else (m_am if part == "am" else m_pm)
            note = (n_am if part == "am" else n_pm) + (" First time opening the game." if first else "")
            note += " Last session of the test." if final else ""
            day = day1 + timedelta(days=d - 1)
            slots.append({"id": f"d{d}-{t.replace(':', '')}-{p}", "day": d, "at": f"{day.isoformat()}T{t}:00{offset}",
                          "persona": p, "ptId": f"pt-{p}", "profile": "profiles/" + profile, "minutes": minutes,
                          "note": note, "final": final,
                          "extraQuery": "?renderer=2d" if p == "oldphone" else "?renderer=3d"})
slots.sort(key=lambda s: s["at"])
out = Path(__file__).resolve().parents[2] / "docs" / "playtest" / "schedule.json"
out.write_text(json.dumps({"baseUrl": base, "timezone": offset, "days": days, "slots": slots}, indent=1))
print(len(slots), "slots from", slots[0]["at"], "to", slots[-1]["at"])
