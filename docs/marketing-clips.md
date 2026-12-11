# Marketing clips: daily short videos from the live game

Status: stage 1 built (2026-12-06): recording and building a clip are
automatic. Stage 2 built (2026-12-07): the clip posts itself to the Facebook
Page and Instagram every day, and goes to the TikTok account's drafts for the
owner to post. Not yet run against the live accounts. YouTube Shorts is not
started.

Short vertical videos for TikTok, Facebook/Instagram Reels and YouTube Shorts,
made from the game server that already runs all day. Nothing on the server
changes: the clips use a normal game client and the public activity feed.

## What a clip is

One clip per day, about 15–30 seconds, 1080×1920, silent (add a trending
sound in the app when posting):

1. **Timelapse.** A wide frame of the map every 10 minutes, played back in
   about 12 seconds, titled "24 hours of war" (the real span when the
   recording was shorter). Each frame blends into the next, so borders grow
   rather than snap.
2. **Battles.** Up to three zoomed-in push-ins on the day's top events, each
   captioned with the activity feed's own headline. The events and their
   tiles come from `GET /api/activity` (the daily story, the biggest battle
   and the frontline hotspots; see
   `apps/realtime-gateway/src/activity-api/daily-story.ts`). A story is
   filmed only if it has `x`/`y`. Fiercest Fighting uses its own tile. Open
   War and Oath Broken use the busiest hotspot both sides contest, and have
   no place when there is none (a front with a third House would caption the
   wrong war). Heaviest Defeat, Fiercest Attacker and Under Siege use the
   busiest hotspot that empire contests; Held the Line has no place, since a
   tile that changed hands would contradict it. Fealty Sworn, Fastest Expansion,
   Economy Boom, Manpower Surge, Military Buildup and Standing have no place
   in the data the API assembles, so they are never filmed
   (`daily-story-location.ts`). Two events
   within 12 tiles of each other get one shot, and a place is filmed once
   (the feed covers the trailing 24 hours, so places filmed the previous UTC
   day are skipped too). The push-in is filmed when the battle first shows up in the feed, so
   it shows the front shortly after the fighting. The recorder takes six
   stills at increasing camera zoom; the builder plays them as one continuous
   zoom (each still zoomed digitally to the next one's framing, then
   crossfaded), easing to a stop on the battle. The game's camera scales by
   the zoom ratio to within about 2%, so the stills line up.
3. **Closing card.** The game's name and `play.borderempires.com`.

`build-clip.mjs` also writes `caption.txt`: the lead story, the other
battles, the play link and hashtags, ready to paste under the video.

## Running it

Needs Google Chrome installed (the 3D map needs a GPU; headless Chromium's
software renderer never finished drawing a 20-empire world) and ffmpeg on
`PATH`. Run the recorder on the owner's machine or another box, **never on
the game server**.

```bash
# Once: sign in to a browser profile with the fog-admin account (ADMIN_EMAIL).
# Opens plain Chrome; sign in, wait for the map, then quit that Chrome (Cmd+Q).
pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile --login

# All day (leave running; restart-safe):
pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile --out ~/be-clips

# Each morning, build yesterday's clip:
pnpm clips:build --day ~/be-clips/2026-12-06
```

`--login` starts Google Chrome directly rather than through Playwright,
because Google refuses to sign in to a browser under automation ("This
browser or app may not be secure"). The game keeps its session in the page's
own storage, so the recorder's automated Chrome on the same profile is signed
in. Chrome lets one process own a profile folder, so `--login` and the
recorder both refuse to start while another Chrome has it open (a recorder
still running in another terminal, or a sign-in window not yet quit). Set
`CHROME_PATH` if Chrome is not in its standard place.

Output per UTC day: `wide/` frames and `wide.jsonl`, `shots/<event>/` push-in
frames and `shot.json`, then `clip.mp4` and `caption.txt` after the build.

Useful options: `--interval-min` (frame spacing), `--wide-x/--wide-y/--wide-zoom`
(timelapse framing; by default it centres on the top battle in the feed when
the day's first frame is taken, just after UTC midnight, and stays there all
day), `--max-shots-per-day`, `--once` (one frame and one battle
check, for testing). `--help` lists the rest.

Locally, against `pnpm dev` with the `season-20ai` seed (README "Login
experience probe"), use `--player ai-1` instead of a profile. A fresh local
world has no battles yet; `--activity-file <json>` replays a saved activity
response to test the push-ins.

## Map reveal and server load

Only the fog-admin account can reveal the whole map, and the client clears
the reveal on every sign-in, so after each page load the recorder opens
Settings > Admin (the button exists only while that page is open; the panel
itself stays hidden), clicks "Reveal Full Map", waits up to 20 seconds for the
server to confirm (the card's "Map reveal is on" line) and returns Settings to
its hub page. No Admin entry within 15 seconds means the account is not the
fog admin, logged as `map reveal: unavailable`. A throttled or refused reveal
logs `map reveal: off`. With any other account the frames show only what
that account can see; the recorder logs this and `build-clip.mjs` says so.

**The profile holds a signed-in admin account.** Whoever has the profile
folder or the machine has the fog-admin account, with all its admin powers,
not only the reveal. Keep the profile on a machine only the owner uses, or
the recorder on an ordinary account with fogged frames. A reveal-only
spectator role would remove this; it does not exist yet.

A reveal makes the server send the whole world once. The page then stays
open and receives only changes, and is reloaded every 12 hours
(`--reload-hours`) or after two failed captures in a row, at most once an
hour, so a lasting fault cannot turn into a reveal every 10 minutes. Whether one server
holds a fully revealed map at launch size is still an open GDD item
(`docs/gdd.md` §11), so keep the recorder to one instance.

Verified against production with the admin profile on 2026-12-09: the log
reads `map reveal: on` and the wide frame shows the unfogged map.

## Posting (stage 1: by hand)

Upload `clip.mp4` with `caption.txt`. Meta Business Suite can schedule one
Reel to Facebook and Instagram together. Stage 2 below does this
automatically.

## Stage 2: automatic posting

`pnpm clips:daily` builds yesterday's clip (UTC day, like the recorder's
folders) and posts it:

- **Facebook Page:** a published Reel, through the Reels Publishing API.
- **Instagram:** a Reel on the professional account linked to the Page
  (resumable upload, so no public file host is needed).
- **TikTok:** the clip goes to the account's inbox as a draft. Open TikTok,
  tap the notification, paste the caption the script prints and post. TikTok
  only lets an app post publicly after an audit, and its guidelines rule out
  "a utility tool to help upload contents to the account(s) you or your team
  manages", so the last tap stays manual. At most 5 drafts can wait at once.

Each result goes in the day's `posted.json`. A rerun skips platforms that
succeeded and retries the rest; with `--at`, a failed platform is retried
hourly, up to 4 runs a day. Nothing is posted twice:

- A Facebook Reel or TikTok draft that is still processing (or whose status
  checks fail) when the script stops waiting is logged as `pending`.
- If the final publish request gets no answer at all, the post may have gone
  out, so the platform is logged as `uncertain` and not retried. Check the
  account; delete that platform's entry in `posted.json` to retry it.
- A `posting.lock` in the day folder stops a second run (for example a manual
  `--day` run beside the `--at` loop) from posting the same day.

The day is the UTC day, like the recorder's folders, and `--at` is local
time: pick an `--at` after UTC midnight has passed where you are (any time
from 01:00 in Europe; from about 09:00 on the US west coast).

Run it beside the recorder, on the same machine (the Mac must stay awake):

```
caffeinate -i pnpm clips:daily --out ~/be-clips --at 09:00
pnpm clips:daily --out ~/be-clips --dry-run           # build and show, post nothing
pnpm clips:daily --out ~/be-clips --day 2026-12-06 --platforms facebook
```

### One-time setup

Tokens live in `~/.be-clips-secrets.json` (owner-readable only; `--secrets`
to move it), never in the repo. `pnpm clips:auth` asks for anything not given
as a flag, so secrets stay out of shell history.

**Meta (Facebook and Instagram).** Request shapes were read from Meta's docs
on 2026-12-07 (Graph API v27.0). Not confirmed: whether a development-mode app
can post to its admin's own Page without App Review. If the first post fails
with a permission error, submit the permissions below for review.

1. On developers.facebook.com create an app of type Business, owned by the
   account that administers the Page.
2. In Graph API Explorer pick that app, choose "Get User Access Token" and
   tick `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
   `instagram_basic` and `instagram_content_publish` (and `business_management`
   if the Page sits in a business portfolio). Generate the token.
3. Run `pnpm clips:auth meta` and paste the app ID, the app secret (App
   settings → Basic) and that token. It swaps the token for a Page token that
   does not expire, finds the linked Instagram account and saves both. If you
   run more than one Page, add `--page "<name or id>"`.

**TikTok.**

1. On developers.tiktok.com create an app and add Login Kit and the Content
   Posting API (leave Direct Post off; only Upload is used). Scopes:
   `user.info.basic` and `video.upload`.
2. Register a redirect URI. It must be https; any page on a domain you own
   works, for example `https://borderempires.com/`, because you only copy the
   address the browser lands on.
3. Run `pnpm clips:auth tiktok`, open the address it prints, sign in with the
   Border Empires account, allow access, and paste back the address the
   browser ends on. The sign-in lasts 180 days; each run stores the refreshed
   token and warns when fewer than 30 days are left.
   If the app is still in sandbox, add the account as a target user first;
   whether sandbox allows uploads is not confirmed.

YouTube Shorts (a normal Data API upload) is not built.
