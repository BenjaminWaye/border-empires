#!/usr/bin/env python3
"""First-15-minutes optimisation loop (docs/playtest/first15/README.md).

Each round, all 15 personas join staging as brand-new accounts and play their
first 15 minutes. Sessions run one at a time (the test browser shares one
storage, so only one persona can be signed in).

usage:
  first15.py new-round              -> creates round N+1: accounts + state
  first15.py status                 -> current round, next persona, scores so far
  first15.py signin-js <pt-id>      -> JS that registers/logs in this round's account
  first15.py mark-registered <pt-id>
  first15.py brief <pt-id>          -> persona agent prompt for this round
  first15.py done <pt-id> <score> <summary...>
  first15.py summary                -> round table (scores, mean, min)
"""
import json, secrets, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PT = ROOT / "docs" / "playtest"
F15 = PT / "first15"
STATE = F15 / "state.json"
CREDS = ROOT / ".local-data" / "first15-accounts.json"
BASE_URL = "https://staging.borderempires.com"
PERSONAS = [  # (pt-id, profile file, display name)
    ("pt-warlord", "01-after-work-warlord.md", "Mark"), ("pt-optimiser", "02-optimiser.md", "Priya"),
    ("pt-achiever", "03-achiever.md", "Tom"), ("pt-strategist", "04-grand-strategist.md", "Henrik"),
    ("pt-snacker", "05-commuter-snacker.md", "Aisha"), ("pt-diplomat", "06-diplomat.md", "Lena"),
    ("pt-predator", "07-predator.md", "Jay"), ("pt-newcomer", "08-curious-newcomer.md", "Sam"),
    ("pt-worldbuilder", "09-worldbuilder.md", "Noor"), ("pt-oldphone", "10-old-phone.md", "Gerald"),
    ("pt-craftseeker", "11-craft-seeker.md", "Ines"), ("pt-citybuilder", "12-city-builder.md", "Dev"),
    ("pt-explorer", "13-explorer.md", "Mateo"), ("pt-spender", "14-spender.md", "Claire"),
    ("pt-grandparent", "15-casual-grandparent.md", "Rosa"),
]
RENDERER = {"pt-oldphone": "2d"}


def load(p, default):
    return json.loads(p.read_text()) if p.exists() else default


def save(p, data):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=1))


def round_dir(n):
    return F15 / f"r{n}"


cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
st = load(STATE, {"round": 0, "done": {}})
creds = load(CREDS, {})

if cmd == "new-round":
    n = st["round"] + 1
    st = {"round": n, "startedAt": time.strftime("%Y-%m-%d %H:%M"), "done": {}}
    creds = {pid: {"email": f"{name.lower()}-f{n}@playtest.borderempires.com",
                   "password": secrets.token_urlsafe(18), "displayName": name, "registered": False}
             for pid, _, name in PERSONAS}
    save(STATE, st); save(CREDS, creds); round_dir(n).mkdir(parents=True, exist_ok=True)
    print(f"round {n} created ({len(creds)} accounts)")
elif cmd == "status":
    left = [pid for pid, _, _ in PERSONAS if pid not in st["done"]]
    print(json.dumps({"round": st["round"], "next": left[:1], "left": len(left),
                      "scores": {k: v["score"] for k, v in st["done"].items()}}, indent=1))
elif cmd == "signin-js":
    c = creds[sys.argv[2]]
    btn = "#auth-register" if not c.get("registered") else "#auth-login"
    print("(()=>{const box=document.querySelector('.auth-legacy-controls');if(!box)return 'no-box';box.hidden=false;"
          "const set=(sel,v)=>{const el=document.querySelector(sel);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};"
          f"set('#auth-email',{json.dumps(c['email'])});set('#auth-password',{json.dumps(c['password'])});"
          f"set('#auth-display-name',{json.dumps(c['displayName'])});"
          f"document.querySelector({json.dumps(btn)}).click();box.hidden=true;return {json.dumps(btn)};}})()")
elif cmd == "email":
    print(creds[sys.argv[2]]["email"])
elif cmd == "mark-registered":
    creds[sys.argv[2]]["registered"] = True; save(CREDS, creds); print("ok")
elif cmd == "brief":
    pid = sys.argv[2]
    prof = next(f for p, f, _ in PERSONAS if p == pid)
    n = st["round"]
    diary = round_dir(n) / f"{pid}.md"
    renderer = RENDERER.get(pid, "3d")
    print(f"""You are playtesting a mobile strategy game **in character**. Read ONLY these files: `{PT}/profiles/{prof}` (who you are) and `{PT}/first15/rubric.md` (what to write). Do NOT read any other repo file, doc, code, changelog, memory note, earlier diaries or other personas' notes, and ignore anything you already know about this game's internals. Everything you learn must come from the game screen.

This is your FIRST EVER session of this game: you just installed it and have never seen it before. Budget: 15 minutes of wall clock — run `date` at start and stop at 15 minutes (or earlier if your persona would quit).

Play with the built-in browser (`mcp__Claude_Browser__*`): open a NEW tab (if `tabs_create` says the pane isn't open, a plain `navigate` opens it), `navigate` to `{BASE_URL}/?renderer={renderer}` (you are already signed in to a brand-new account; if you ever see a screen asking for an email, password or sign-in link, stop and report it instead of signing in. The in-game nation setup screen "Found your first standard" (name + colour + "Enter the map") is NOT a sign-in screen: fill it in as your persona would and tap "Enter the map"), then `resize_window` to a custom phone size, width 375, height 667, on that tab and reload (navigate again). **Tap accuracy check (mandatory):** take a screenshot; its reported coordinate frame must be exactly 750x(2*height). If it isn't, shrink the height (620, 580, 540, 500...) and repeat until it is; re-check whenever the frame changes. The test browser runs in the background, so the screen can lag one action behind: after each tap, take a fresh screenshot before judging what happened, and if a tap seems to land on the wrong thing, retry once before blaming the game; mark such cases "possibly harness". Act through taps (`computer` left_click) and screenshots like a phone player; you may use `read_page`/`find` to locate tap targets, but your persona only "knows" what is visible on screen. Pinch-zoom isn't possible here; don't count it against the game. If the game offers to switch to the 2D map because of a low frame rate, decline unless your profile says you play on 2D. Never use `javascript_tool` to change the game. At the end reset the size with preset `desktop`, then close your tab.

Obey your profile's behaviour rules (text skimming, interruptions, quit triggers). If you would really quit, quit, and say so.

When done, WRITE `{diary}` using the template in rubric.md. Return exactly three lines: `SCORE: <1-10>` (how likely you are to come back for a second session, per the rubric), `TEN: <what this first session would need for you to score it 10>` and `TOP: <the single change that would most raise your score>`.""")
elif cmd == "done":
    pid, score, summary = sys.argv[2], float(sys.argv[3]), " ".join(sys.argv[4:])
    st["done"][pid] = {"score": score, "summary": summary, "at": time.strftime("%H:%M")}
    save(STATE, st); print("recorded")
elif cmd == "summary":
    rows = [(pid, st["done"].get(pid)) for pid, _, _ in PERSONAS]
    scores = [d["score"] for _, d in rows if d]
    for pid, d in rows:
        print(f"{pid:16} {d['score'] if d else '-':>4}  {d['summary'] if d else ''}")
    if scores:
        print(f"round {st['round']}: n={len(scores)} mean={sum(scores)/len(scores):.2f} min={min(scores)}")
