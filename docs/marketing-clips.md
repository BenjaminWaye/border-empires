# Marketing clips: daily short videos from the live game

Status: stage 1 built (2026-12-06): recording and building a clip are
automatic; posting is by hand. Stage 2 (posting through the TikTok, Meta and
YouTube APIs) is not started.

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
   `apps/realtime-gateway/src/activity-api/daily-story.ts`). Two events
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
the reveal on every sign-in, so the recorder clicks Settings' "Reveal Full
Map" after each page load and waits up to 20 seconds for the server to
confirm (the card's "Map reveal is on" line). A throttled or refused reveal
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

**Not yet verified:** the reveal click has only been run with an account
that is not the fog admin (locally the dev bypass carries no email). The
first run against staging with the admin profile should check the log for
`map reveal: on`.

## Posting (stage 1: by hand)

Upload `clip.mp4` with `caption.txt`. Meta Business Suite can schedule one
Reel to Facebook and Instagram together. Run this for 2–3 weeks and note which
clips get views before automating anything.

## Stage 2: automatic posting (not built)

From memory, to be checked against each platform's current documentation
before building: TikTok's Content Posting API posts only privately until
TikTok audits the app, but can put the video in the account's drafts;
Facebook Reels need a Meta app with Page publishing permission; YouTube
Shorts is a normal YouTube upload through the Data API.
