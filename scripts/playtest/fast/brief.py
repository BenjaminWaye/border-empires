#!/usr/bin/env python3
"""The fast playtest's persona briefs and per-persona browser storage (docs/playtest-fast.md).

usage:
  brief.py brief <run> <day> <persona> <lane> [--final]   -> the persona agent's prompt
  brief.py restore-js <run> <persona>                     -> run in the lane's tab before the session
  brief.py save-js                                        -> run in it after; pipe the result into:
  brief.py save <run> <persona>
Two lanes (a, b) can play at once: localhost and 127.0.0.1 keep separate browser storage.
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3] / "docs" / "playtest"
HOSTS = {"a": "http://localhost:5193", "b": "http://127.0.0.1:5193"}
PERSONAS = {  # profile, map, minutes on day 1 and after, why they open it on a normal day
    "warlord": ("01-after-work-warlord", "3d", 15, 12, "Evening, after work."),
    "predator": ("07-predator", "3d", 15, 12, "Evening. You want a fight."),
    "oldphone": ("10-old-phone", "2d", 12, 10, "On the bus home."),
    "explorer": ("13-explorer", "3d", 15, 12, "Evening on the sofa."),
    "grandparent": ("15-casual-grandparent", "3d", 12, 10, "A quiet half hour after dinner."),
    "techtree": ("16-tech-tree-nerd", "3d", 15, 12, "Evening, with time to play properly."),
}
STORED = r"(:anonymous$|^border-empires-renderer-prompt-v1$|^border-empires-client-changelog-seen-v2$)"


def folder(run, persona):
    path = ROOT / "fast" / run / f"pt-{persona}"
    path.mkdir(parents=True, exist_ok=True)
    return path


def brief(run, day, persona, lane, final):
    profile, renderer, first_min, later_min, why = PERSONAS[persona]
    diary = folder(run, persona) / "diary.md"
    url = f"{HOSTS[lane]}/?devPlayerId=pt-{persona}&renderer={renderer}"
    first = day == 1
    situation = "You just installed the game." if first else f"{why} It is the day after your last session: a full day has passed in the game."
    last = "\n\nThis is your LAST session: after the diary entry, also add the 'Final verdict' section from rubric.md." if final else ""
    return f"""You are playtesting a mobile strategy game **in character**. Read ONLY these files: `{ROOT}/profiles/{profile}.md` (who you are), `{diary}` ({'does not exist yet: this is your first session' if first else 'your memory of earlier sessions'}) and `{ROOT}/rubric.md` (diary template and score anchors). Do NOT read any other repo file, doc, code, changelog, memory note or other personas' diaries, and ignore anything you already know about this game's internals. Everything you learn must come from the game screen. Score honestly by the anchors: nobody wants a kind score.

Session: Day {day}, budget {first_min if first else later_min} minutes of wall clock. Run `date` at start and stop when the budget runs out, or earlier if your persona would quit. (The game's own clock runs ahead of `date`; go by the game's for anything in the game.) Situation: {situation}{last}

Play with the built-in browser (`mcp__Claude_Browser__*`). ANOTHER TESTER MAY BE USING THE SAME PANE: open your own tab with `tabs_create`, pass its `tabId` to EVERY browser call, and never touch, select or close another tab. `navigate` it to `{url}` (that signs you in; if you ever see a screen asking for an email or password, stop and report it. The nation setup screen "Found your first standard" is part of the game: fill it in, choose "No, thanks" for analytics, and enter). Then `resize_window` that tab to width 375, height 667 and navigate again.

**Tap accuracy check (mandatory):** a screenshot's reported coordinate frame must be exactly 750x(2*height). If not, shrink the height (620, 580, 540, 500...) until it is, and note the final size in the diary. The screen can lag one action behind: after each tap take a fresh screenshot before judging, and retry a missed tap once before blaming the game (mark such cases "possibly harness"). Controls that fade when idle need one tap to wake; that is not a bug. Play by taps (`computer` left_click) and screenshots, like a phone player. `read_page`/`find` may locate tap targets, but you only "know" what is visible. Pinch-zoom isn't possible here; use on-screen zoom or scroll. If the game offers the 2D map because of a low frame rate, keep the map you have. This is a busy test computer: put slowness under Tech issues and don't let it move your score. Never use `javascript_tool`. The sound is muted: never turn it on, and don't count silence against the game. Before you stop, recall every muster/Hold flag you raised this session, unless you left a march running on purpose. At the end, `resize_window` your tab with preset `desktop`, then close it.

Obey your profile's behaviour rules (text skimming, interruptions, quit triggers). If you would really quit, quit, and say so.

When done, APPEND to `{diary}` (create it with a `# <your name> — diary` heading) one section from the rubric's diary template. Return 3 lines: mood score, the best moment, the single biggest friction (with where on screen)."""


def storage(run, persona):
    return folder(run, persona) / "client-storage.json"


cmd, args = sys.argv[1], sys.argv[2:]
if cmd == "brief":
    print(brief(args[0], int(args[1]), args[2], args[3], "--final" in args))
elif cmd == "restore-js":
    snap = storage(args[0], args[1])
    data = json.loads(snap.read_text()) if snap.exists() else {}
    print("(()=>{const re=new RegExp(" + json.dumps(STORED) + ");Object.keys(localStorage).filter(k=>re.test(k)).forEach(k=>localStorage.removeItem(k));"
          "for(const [k,v] of Object.entries(" + json.dumps(data) + "))localStorage.setItem(k,v);localStorage.setItem('be-ambient-audio-muted','1');return 'ready';})()")
elif cmd == "save-js":
    print("JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k=>new RegExp(" + json.dumps(STORED) + ").test(k)).map(k=>[k,localStorage.getItem(k)])))")
elif cmd == "save":
    data = json.loads(sys.stdin.read().strip())
    data = json.loads(data) if isinstance(data, str) else data
    storage(args[0], args[1]).write_text(json.dumps(data, indent=1))
    print("saved", len(data), "keys")
