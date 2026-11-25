#!/usr/bin/env python3
"""A persona's phone inbox: alert emails the game sent since their last session.

usage: playtest-inbox.py <pt-id>          -> prints new mail (marks it seen)
       playtest-inbox.py <pt-id> --peek   -> prints new mail, leaves it unseen

Mail to <name>@playtest.borderempires.com is received by Resend (MX on the
playtest subdomain) and read through its API. The key (full access) lives in
.local-data/resend-playtest.key (gitignored) or RESEND_PLAYTEST_API_KEY and
never goes into a persona prompt: the orchestrator prints the mail into the
brief. Without a key this prints nothing, so runs work without email.
Seen ids are kept in docs/playtest/runs/inbox-seen.json.
"""
import json, os, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CREDS = ROOT / ".local-data" / "staging-accounts.json"
KEY_FILE = ROOT / ".local-data" / "resend-playtest.key"
SEEN = ROOT / "docs" / "playtest" / "runs" / "inbox-seen.json"
API = "https://api.resend.com/emails/receiving"
MAX_BODY = 700


def api_key():
    key = os.environ.get("RESEND_PLAYTEST_API_KEY", "").strip()
    if not key and KEY_FILE.exists():
        key = KEY_FILE.read_text().strip()
    return key


def get(url, key):
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}", "User-Agent": "playtest-inbox"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def received_for(address, key):
    """Every received email addressed to `address`, oldest first (list has no bodies)."""
    items, after = [], None
    while True:
        url = f"{API}?limit=100&to={urllib.request.quote(address)}" + (f"&after={after}" if after else "")
        page = get(url, key)
        items += page.get("data", [])
        if not page.get("has_more") or not page.get("data"):
            break
        after = page["data"][-1]["id"]
    return sorted(items, key=lambda m: m.get("created_at", ""))


def plain(text):
    """Body as a phone preview: no links (personas only play through the fixed game URL)."""
    text = re.sub(r"https?://\S+", "[link]", text or "")
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text[:MAX_BODY] + (" …" if len(text) > MAX_BODY else "")


def inbox_text(pid, mark_seen=True):
    key = api_key()
    if not key:
        return ""
    address = json.loads(CREDS.read_text())[pid]["email"]
    seen = json.loads(SEEN.read_text()) if SEEN.exists() else {}
    mine = set(seen.get(pid, []))
    try:
        fresh = [m for m in received_for(address, key) if m["id"] not in mine]
    except Exception as exc:  # mail is a nice-to-have; never block a session on it
        return f"(Your phone's mail app didn't refresh this time: {type(exc).__name__}.)"
    if not fresh:
        return "No new emails from the game since your last session."
    lines = [f"{len(fresh)} new email(s) from the game since your last session (newest last):"]
    for m in fresh:
        full = get(f"{API}/{m['id']}", key)
        body = full.get("text") or re.sub(r"<[^>]+>", " ", full.get("html") or "")
        lines.append(f"\n--- {m.get('created_at', '')[:16].replace('T', ' ')} UTC — {m.get('subject', '')}\n{plain(body)}")
    if mark_seen:
        seen[pid] = sorted(mine | {m["id"] for m in fresh})
        SEEN.write_text(json.dumps(seen, indent=1))
    return "\n".join(lines)


if __name__ == "__main__":
    print(inbox_text(sys.argv[1], mark_seen="--peek" not in sys.argv))
