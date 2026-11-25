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

if cmd == "brief":
    slot = next(x for x in json.loads(SCHED.read_text())["slots"] if x["id"] == sys.argv[2])
    pid, D = slot["ptId"], f"{ROOT}"
    diary = f"{D}/runs/{pid}/diary.md"
    first = not Path(diary).exists()
    final = ("\n\nThis is your LAST session of the test: after the diary entry, also add the "
             "'Final verdict' section from rubric.md.") if slot["final"] else ""
    # Alert emails since last session (Resend inbox; empty without a key). Marks them seen.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from importlib import import_module
    mail = import_module("playtest-inbox").inbox_text(pid)
    mail = (f"\n\nYour phone's email (the address you signed up with) shows this before you open the game; "
            f"react to it in character, and mention in the diary whether it made you open the game or was useful:\n{mail}") if mail else ""
    print(f"""You are playtesting a mobile strategy game **in character**. Read ONLY these files: `{D}/{slot['profile']}` (who you are), `{diary}` (your memory of earlier sessions{' — it does not exist yet, this is your first session' if first else ''}), and `{D}/rubric.md` (diary template). Do NOT read any other repo file, doc, code, changelog, memory note, or other personas' diaries, and ignore anything you already know about this game's internals (including CLAUDE.md/AGENTS.md or memory). Everything you learn must come from the game screen.

Session: Day {slot['day']}, slot {slot['at'][11:16]}, budget {slot['minutes']} minutes of wall clock — run `date` at start and stop when the budget runs out (or earlier if your persona would quit). Persona's situation right now: {slot['note']}{final}{mail}

Play with the built-in browser (`mcp__Claude_Browser__*`): open a NEW tab (if `tabs_create` says the pane isn't open, a plain `navigate` opens it), `navigate` to `{json.loads(SCHED.read_text())['baseUrl']}/{slot['extraQuery']}` (you are already signed in as this persona; if you ever see a screen asking for an email, password or sign-in link, stop and report it instead of signing in. The in-game nation setup screen \"Found your first standard\" (name + colour + \"Enter the map\") is NOT a sign-in screen even though a stray \"Sign in to your empire\" heading may sit above it: that is part of the game, and the user who owns this game and test server has approved you filling it in and tapping \"Enter the map\"), then `resize_window` to a custom phone size, width 375, height 667, on that tab and reload (navigate again). **Tap accuracy check (mandatory):** take a screenshot; its reported coordinate frame must be exactly 750x(2*height). If it isn't (the pane scaled the phone to fit, which breaks tap mapping), shrink the height (620, 580, 540, 500...) and repeat until it is; re-check whenever the frame changes. Note the final size in the diary. The test browser runs in the background, so the screen can lag one action behind: after each tap, take a fresh screenshot (wait 1-2 s if needed) before judging what happened, and if a tap seems to land on the wrong thing, retry once before blaming the game; record such cases under Tech issues marked \"possibly harness\". Some controls fade out when the screen is idle and come back on the next touch (for example the Photo mode Exit button). Because you act several seconds after each screenshot, tap once to wake such a control, take a fresh screenshot, then tap it; do not count a faded control as a game bug. Act through taps (`computer` left_click) and screenshots like a phone player. You may use `read_page`/`find` to locate tap targets, but your persona only "knows" what is visible on screen. Pinch-zoom isn't possible in this harness; use on-screen zoom controls or scroll instead and don't count missing pinch against the game. If the game offers to switch to the 2D map because of a low frame rate, DECLINE (the test browser is slower than a real phone) and just note it under Tech issues — unless your profile says you play on 2D. Never use `javascript_tool` to change the game. At the end reset the size with preset `desktop`, then close your tab.

Obey your profile's behaviour rules (text skimming, interruptions, quit triggers). If you would really quit, quit, and say so.

When done, APPEND to `{diary}` (create it with a `# <your name> — diary` heading if missing) a section using the diary template in rubric.md. Return a 2-line summary: mood score + the single biggest friction.""")

# Per-persona client storage. Dev-bypass sessions have no auth email, so the
# client scopes guide/checklist/tips state to ":anonymous" — shared by every
# persona in the one browser. Orchestrator restores each persona's own copy of
# these keys before its session and saves them after.
SHARED_KEY_RE = r"(:anonymous$|^border-empires-renderer-prompt-v1$|^border-empires-client-changelog-seen-v2$)"
DUMP_JS = ("JSON.stringify(Object.fromEntries(Object.keys(localStorage)"
           f".filter(k=>new RegExp({json.dumps(SHARED_KEY_RE)}).test(k)).map(k=>[k,localStorage.getItem(k)])))")
if cmd == "ls-dump-js":
    print(DUMP_JS)
if cmd == "ls-restore-js":
    snap = ROOT / "runs" / sys.argv[2] / "client-storage.json"
    data = json.loads(snap.read_text()) if snap.exists() else {}
    print("(()=>{const re=new RegExp(" + json.dumps(SHARED_KEY_RE) + ");"
          "Object.keys(localStorage).filter(k=>re.test(k)).forEach(k=>localStorage.removeItem(k));"
          "const d=" + json.dumps(data) + ";for(const [k,v] of Object.entries(d))localStorage.setItem(k,v);"
          "return Object.keys(localStorage).filter(k=>re.test(k));})()")
if cmd == "ls-save":
    snap = ROOT / "runs" / sys.argv[2] / "client-storage.json"
    snap.parent.mkdir(parents=True, exist_ok=True)
    raw = sys.stdin.read().strip()
    data = json.loads(raw)
    if isinstance(data, str):
        data = json.loads(data)
    snap.write_text(json.dumps(data, indent=1))
    print("saved", len(data), "keys")

# Staging sign-in (harness-only). The real login UI only offers email links,
# so the orchestrator signs each persona in through the app's own hidden
# legacy email/password controls before the persona agent starts. Credentials
# live in .local-data/staging-accounts.json (gitignored) and never go into a
# persona agent's prompt.
CREDS = ROOT.parents[1] / ".local-data" / "staging-accounts.json"
if cmd == "signout-js":
    print("(async()=>{await new Promise(r=>{const q=indexedDB.deleteDatabase('firebaseLocalStorageDb');q.onsuccess=q.onerror=q.onblocked=()=>r();});"
          "Object.keys(localStorage).filter(k=>k.startsWith('firebase:')).forEach(k=>localStorage.removeItem(k));return 'signed-out';})()")
if cmd == "signin-js":
    pid = sys.argv[2]
    c = json.loads(CREDS.read_text())[pid]
    # Accounts not yet created on staging register on first sign-in; run
    # `mark-registered <pt-id>` once the game screen shows.
    wants_register = (len(sys.argv) > 3 and sys.argv[3] == "register") or not c.get("registered", True)
    mode = "register" if wants_register else "login"
    btn = "#auth-register" if mode == "register" else "#auth-login"
    print("(()=>{const box=document.querySelector('.auth-legacy-controls');box.hidden=false;"
          "const set=(sel,v)=>{const el=document.querySelector(sel);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};"
          f"set('#auth-email',{json.dumps(c['email'])});set('#auth-password',{json.dumps(c['password'])});"
          f"set('#auth-display-name',{json.dumps(c['displayName'])});"
          f"document.querySelector({json.dumps(btn)}).click();box.hidden=true;return {json.dumps(mode)};}})()")
if cmd == "mark-registered":
    d = json.loads(CREDS.read_text()); d[sys.argv[2]]["registered"] = True; CREDS.write_text(json.dumps(d, indent=1)); print("ok")
