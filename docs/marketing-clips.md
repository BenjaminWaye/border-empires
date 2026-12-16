# Marketing clips: daily short videos from the live game

Status: stage 1 built (2026-12-06): recording and building a clip are
automatic. Stage 2 built (2026-12-07): the clip posts itself to the Facebook
Page and Instagram every day, and goes to the TikTok account's drafts for the
owner to post. Posting live on the owner's Mac since 2026-12-10 (Facebook and
Instagram; TikTok dropped). Since 2026-12-10 each clip follows the Sector's
daily update. YouTube Shorts is not started.

Short vertical videos for TikTok, Facebook/Instagram Reels and YouTube Shorts,
made from the game server that already runs all day. Nothing on the server
changes: the clips use a normal game client, the public activity feed and the
public Sector board.

## What a clip is

One clip per **story day**, about 20–40 seconds, 1080×1920, with music. It is the video of the Sector's
daily update: the Discord Sector summary posted at 07:00 Europe/Stockholm
(`apps/realtime-gateway/src/discord-sector-summary/`) tells the daily story
of `GET /api/activity` for the 24 hours before it, so a story day runs 07:00
to 07:00 Stockholm and is named by the date it starts (`story-plan.mjs`).

1. **Opening: the place that changed most.** The front timelapse whose
   first and last frames differ most (mean pixel difference of small
   renders, `frameChange`), titled like the update ("Sector #007 · Imperial
   Sector · Day 4", from the public `/sector/board`) over "24 hours of war"
   (the real span when the front was filmed for less). The push-in that
   names the place follows it. A day with no front timelapse opens instead
   on the wide frames: one fixed spot of the map every 10 minutes, about 12
   seconds, each frame blending into the next. (Until 2026-12-12 the wide
   frames always opened the clip; that spot barely moves, so it read as a
   still map under a title.)
2. **The other places, most changed first.** For each story with a tile, up
   to four: a push-in captioned with that story's headline and text, then,
   when the recorder filmed that place as a front all day, the place's own
   timelapse ("24 hours of war here"), at double speed when no town,
   building or resource in its frame changed hands and nothing was built.
   Places with no front timelapse follow, in the update's order. A front
   where something did change hands or go up ranks above every front where
   nothing did, so it can open the clip. A later story within 6 tiles of one
   already filmed is not filmed again. Raw hotspots and the biggest battle are
   filmed only on a quiet day when no story has a place. Which stories have a
   place (`apps/realtime-gateway/src/activity-api/daily-story-location.ts`):
   Fiercest Fighting uses its own tile. Open War and Oath Broken use the
   busiest hotspot both sides contest, and have no place when there is none
   (a front with a third House would caption the wrong war). Heaviest Defeat,
   Fiercest Attacker and Under Siege use the busiest hotspot that empire
   contests; Held the Line has no place, since a tile that changed hands would
   contradict it. Fealty Sworn, Fastest Expansion, Economy Boom, Manpower
   Surge, Military Buildup and Standing have no place in the data the API
   assembles.
3. **More fronts on a short day.** When the update names fewer than four
   places (12 December named one spot twice and the clip showed one front for
   14 seconds), the busiest other fronts filmed that day fill it up: first
   where a town, building or resource changed hands, then by how much the
   frame changed, each with at least 18 frames (3 hours at the default
   10-minute interval), never past `--max-battles` places in all. Each is a
   timelapse captioned "Elsewhere in the Sector · x, y"; when no place of the
   update has a front, the best of them opens the clip instead.
4. **"Also today".** The update's stories with no place on the map (an
   alliance, a war with no shared front), the first two, on one card.
5. **Closing card.** The Sector's top 5, the game's name and "Free on
   iPhone and Android · App Store · Google Play".

How the places are filmed:

- **What's at stake at a front.** With each front frame the recorder asks
  the game client (`borderEmpiresPhoto.valuables`,
  `packages/client/src/client-photo-mode/client-photo-mode-valuables.ts`)
  for the towns, docks, resources and buildings in frame (about 17 by 30
  tiles) and their owners, and saves them in `frames.jsonl`. A front is
  quiet when none of them changed owner between two frames and no town or
  building went up (a building torn down doesn't count). Frames from a client without the hook (before
  2026-12-12) save none, and their fronts play at normal speed.
- **Fronts.** Every tick the recorder also takes one JPEG at zoom 32 of the
  eight busiest places in the feed (stories, hotspots, biggest battle),
  starting at most three new ones a tick; a place that drops out of the top
  eight stops being filmed, so the morning's fighting can't hold every slot.
  A place within 6 tiles of a front is that front and keeps its first centre,
  so its timelapse doesn't jump and the place stays in frame. Near the top or
  bottom of the map that centre is moved away from the pole (up to where the
  place is 8 tiles inside the frame), so the polar mountains, which fill rows
  0-10 and 309-319 and meet across the wrap, stay out of the picture. These frames (about 0.5 GB a day) are deleted
  after 7 days (`--keep-front-days`); the clips and wide frames stay.
- **Closing the day.** On its first tick after 07:00 (after that tick's own
  frames, so a close that keeps failing can't cost the new day its footage)
  the recorder reads the
  feed (the update's own data) and the board, films a push-in at each place
  the update names into the day that just ended, then writes `story.json`
  there. The recorder takes six stills at increasing camera zoom; the builder
  plays them as one continuous zoom (each still zoomed digitally to the next
  one's framing, then crossfaded). A push-in into a front ends on that front's
  centre and zoom, so it cuts straight into the front's timelapse. The game's
  camera scales by the zoom ratio to within about 2%, so the stills line up.

`build-clip.mjs` also writes `caption.txt`: the update's title, its stories
in its order, the App Store and Google Play links and hashtags (the clips
point to the apps, not the browser game). A day the recorder never closed (it
was off from 07:00 until 19:00, when the feed has drifted too far from the
update) gets the timelapse alone.

### Music

Each day's clip plays the next track in turn (`music.mjs`): the game's two
battle themes and two calm themes, then any audio file in a `music/` folder
beside the day folders (`~/be-clips/music/`). Drop a track there to add it
to the rotation; `--music <dir>` names another folder and `--no-music` makes
a silent clip. `clip.json` in each day folder records the track, so the
tracks' views can be compared once each has had a few days. Only add tracks
we may use commercially (our own, or royalty-free with a commercial licence):
Facebook and Instagram mute or block clips with unlicensed music, and their
trending sounds can only be added in their apps, not through the API.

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

# After 07:00 Stockholm, build the day that just closed:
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

Output per story day (`day-folder.mjs` has the layout): `wide/` frames and
`wide.jsonl`, `fronts/<place>/`, then `story.json` and `story-shots/` when the
day closes, then `clip.mp4` and `caption.txt` after the build.

Useful options: `--interval-min` (frame spacing), `--wide-x/--wide-y/--wide-zoom` (a centre given this way is used as given, not moved off the poles)
(timelapse framing; by default it centres on the top battle in the feed when
the day's first frame is taken at 07:00, moved off the polar mountains as
far as keeps that battle 12 tiles inside the frame, and stays there all day),
`--front-zoom`, `--max-fronts`, `--max-story-shots`, `--once` (one tick, for
testing). `--help` lists the rest.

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

`pnpm clips:daily` builds the story day that closed at 07:00 Stockholm and
posts it:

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

`--at` is local time: pick one after 07:00 Stockholm has passed where you
are, with a little room for the recorder to film the update's places (07:30
in Sweden). With `--at`, the poster checks every 5 minutes for the recorder to
close the day, for up to 3 hours, and then builds without its story; the wait
doesn't use up the 4 posting attempts. A clip built before the day closed (a
`--dry-run` preview, say) is rebuilt once `story.json` exists.

Run it beside the recorder, on the same machine (the Mac must stay awake):

```
caffeinate -i pnpm clips:daily --out ~/be-clips --at 07:30
pnpm clips:daily --out ~/be-clips --dry-run           # build and show, post nothing
pnpm clips:daily --out ~/be-clips --day 2026-12-06 --platforms facebook
```

### One-time setup

Tokens live in `~/.be-clips-secrets.json` (owner-readable only; `--secrets`
to move it), never in the repo. `pnpm clips:auth` asks for anything not given
as a flag, so secrets stay out of shell history. The app secret, user access token
and TikTok client secret you paste are not shown on screen (the redirect
address is).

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
