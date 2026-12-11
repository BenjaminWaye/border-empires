# Choosing and switching Sector Contests from a galaxy map — design for approval

Status: accepted 2026-11-28; phases 0–2 built 2026-11-29 (behind `VITE_HOSTED_SECTORS`), phases 3–4 to come; open sectors and the galaxy map are launch scope (owner, 2026-12-04)
Owner: Benjamin Waye (every question in [§10](#10-questions-for-the-owner) is his to answer)
Last verified: 2026-11-28, against `develop` at `5cd2616e6` and PR 3055 (branch `agent/wait-contest-map-stall`)
Replaces: none. Builds on [`hosted-sectors-plan.md`](hosted-sectors-plan.md) and the join card and waiting screen in [`gdd.md`](gdd.md) §6.

**Owner answers, 2026-11-28:** the plan is accepted as recommended (Q1–Q7).
With only one Sector Contest running the player goes straight into it, with
no map. Hosted sectors are not a separate kind of campaign in the fiction
(Q8, §8).

## 1. What the owner asked for

When several Sector Contests are running, a player choosing where to play
picks from a map of the galaxy, sees each sector's state, lands there, and, if
they picked the wrong one, jumps out and picks another. The same map is how
they switch sectors once they are in the game.

What this plan does not reopen (all in [`gdd.md`](gdd.md) §6 and §8):

- One free public sector runs at all times; every new player starts there and
  never sees a payment screen first.
- The join screen states the contest day, the landing manpower and that
  difficulty is high, and is always shown, never skipped (decided 2026-11-27).
- A full sector (every House place taken, or no viable landing site) is greyed
  out; if none has room, or the player chose to wait, they can fund a new one.
- Waiting does not reserve a place. Hosted sectors are web only. A private
  one is unlisted, members only and closed to guests; an open one (the default
  since 2026-12-04, §8) is listed and anyone may land, guests included.
- Money never buys power.

## 2. What exists today

Checked in the code. "PR 3055" means the waiting-screen branch, not yet on
`develop` when this was written.

| Area | Today | Where |
|---|---|---|
| Sector list | Rows for the public sector (main gateway `GET /sector/board`), the hosted sector this page plays on (its own board) and the player's other open hosted sectors (hosting service, no board). A row shows Houses `n of m` and a full reason. No day, no standings. | `packages/client/src/client-sector-list/` |
| `/sector/board` | `seasonId`, `status`, human `houses`, `maxHouses`, `full`, `noLandingSite`, `waitingCount`. Nothing else. | `apps/realtime-gateway/src/http-routes/register-sector-board-route.ts` |
| Current Standings | Only over the socket: the leaderboard every INIT and GLOBAL_STATUS_UPDATE carries, drawn by `client-standings-html.ts` (PR 3055). There is **no HTTP route** for a running contest's standings, so a page cannot show another server's. | PR 3055 |
| Join card | Day, landing manpower, high difficulty; **Land now** and **Wait for the next contest** (**Not now** on a hosted sector); the sector list below. | `client-join-season-overlay.ts` |
| Waiting screen | No close button; email line, **Land now instead**, tabs **Sectors** and **Standings**. | `client-join-season-waiting/` (PR 3055) |
| Changing server | **Enter** fetches a short-lived ticket from the hosting service, puts it in `sessionStorage` and reloads the page with `?sector=<id>`; leaving reloads without it. The socket is created at page load, so there is no switch without a reload. | `client-hosted-sectors/client-hosted-sector-session.ts`, `client-hosted-sectors-panel.ts` |
| Feature flag | Hosted sectors appear only with `VITE_HOSTED_SECTORS=1`, never in the apps. | `hostedSectorsEnabled` |
| Map size | Compiled into the client. A Small hosted sector needs its own client build under its own path ([`hosted-sectors-plan.md`](hosted-sectors-plan.md) §8), so moving between sizes is a full navigation, not just a new socket. | `WORLD_WIDTH`, `WORLD_HEIGHT` |
| Galaxy maps | **Space View** (only for accounts holding a Planet): a 2D strategic map with the Core at the centre and won Sectors placed at stable positions hashed from their `seasonId`, plus a true-3D solar-system view. The **galaxy overlay** (`client-galaxy-view/`) is a list of the account's Planets, Outposts and Stipends, not a map. Neither shows running contests. | `client-space-view/client-strategic-map/`, `client-space-view/client-space-map-3d/` |
| Sector numbers | *Changed 2026-12-06 (owner):* every contest carries its "Sector #043" from the day it starts and keeps it when won, so running and won Sectors share one number. Stored by the main gateway; the numbers shown before were kept. Hosted sector servers do not receive theirs yet. | `sector-numbering/`, [`game-mechanics.md`](game-mechanics.md) "Sector numbers" |
| Leaving a contest | No way exists. A House stays on its map until the contest ends; `WITHDRAW_AND_REDEPLOY` moves it within the same contest only. Each server is separate, so one account can already hold a House in the public sector and in a hosted one at once. | — |

## 3. The Sector Map

### 3.1 One screen

A full-screen **Sector Map**: the frontier as the strategic map already draws
it, the Core in the centre, and each running Sector Contest the player can
play in as a frontier world with a marker. Tapping a world opens its **sector
card** (§4). It is a new screen, not the Space View, because most players
own no Planet and must still use it.

- **2D first** (superseded 2026-12-04, see §3.4: the map is now space, in
  3D). It reuses the strategic map's layout and gesture code
  (`client-strategic-map-layout.ts`, `-gestures.ts`), which already places a
  world at a stable spot from its id and works on a phone. A handful of
  markers do not need a 3D scene, and the map may be the first thing a new
  player sees. *New:* the renderer for contest markers and the screen around
  it.
- **Phone first.** On a phone the card slides up from the bottom over the
  map; on desktop it sits beside the map. With few sectors the map is mostly
  empty space, so it zooms to fit the markers.
- **Not a canvas overlay on the game map.** The AGENTS.md 2D/true-3D rule is
  about overlays on the game map. The Sector Map is its own screen; §7 phase
  4 adds the same markers to Space View's 3D view for Dukes.

### 3.2 What it shows

| Marker | Shown when | Notes |
|---|---|---|
| Imperial Sector | Always, while active or in its countdown | Gold. Labelled "Sector #043 · Imperial Sector" (renamed from "Public Sector Contest" 2026-12-06). |
| Each hosted sector the player belongs to | Web with the flag on, while open, and for the 3 days an ended one stays up (greyed, "Ended") | Title as the host named it. Private sectors the player is not a member of are never shown ([`hosted-sectors-plan.md`](hosted-sectors-plan.md) Q9). |
| **Fund a new sector** | Web with the flag on; prominent when every listed sector is full or the player is waiting, smaller otherwise (same rule as PR 3055) | An unclaimed frontier world with a dashed outline. Opens the existing hosting form. |
| "You are here" | On the sector this page is connected to | A ring on that world. |
| Your House | On every sector where the account has a House | A small banner in the House colour. |
| Won Sectors (Duke worlds) | Optional, faint, as background | Gives the map a sense of history. See Q7. |

A sector that is full is drawn dimmed with its reason ("Full: no landing
site left" / "Full: every House place is taken"), matching the list today.

### 3.3 Who sees it

| Player | What they get |
|---|---|
| Any player, only one sector available (public only: the apps, flag off, or no hosted sectors) | **No map.** The join card and waiting screen stay exactly as PR 3055 ships them. A map with one world adds a tap and nothing to choose. |
| Signed-in web player with two or more sectors available | The Sector Map in place of the sector list (§5). |
| Guest | The public sector and open hosted sectors (§8); private hosted sectors stay closed to guests (Q8). |
| The apps | Public sector only until native hosted support (Q15), so no map. When that ships, the map comes with it; funding stays off in the apps. |
| Duke (holds a Planet) | As above, plus, in phase 4, running contests drawn in Space View. |

Decided (Q1): show the map whenever the player can choose between two or
more sectors, and never otherwise. With one, the player goes straight into
that sector as today. **Changed 2026-12-07 (owner):** in a running game only
Dukes reach the map, by zooming out of Space View (§6.1), and there it opens
with one sector too, since the grey stars are then the choice. The join card
still follows Q1 as first written, and offers funding only once the public
sector is full, waiting or not; before that, a player without a Planet reaches
another sector only through an invite link from a backer.

### 3.4 Space and the galaxy's stars (owner direction, 2026-12-04)

After seeing the flat map the owner asked for this instead: "full screen
space, you are in space with stars everywhere like when you are in the space
part of the game", zooming out "turns the space map into a disk of stars",
the grey stars "can be clicked to open up a new sector", and the galaxy is
populated "with new stars if players start to use up all the grey ones". Owner
choices: a funded sector goes on the star that was clicked, and it is one 3D
scene throughout.

- **The galaxy's stars** (`packages/shared/src/hosted-sector/galaxy-stars.ts`).
  A star is an index; its place on a four-armed spiral disc comes from the
  index alone, so every client draws the same galaxy with nothing sent but
  which stars are taken. The galaxy starts at 1,200 stars and grows by 400
  whenever fewer than 300 are free.
- **Sectors hold stars** (`apps/sector-control`). Every hosted sector record
  carries `starIndex`, unique among sectors that are live or ended (an ended
  one keeps its star while it stays on the map). An order or funding bar may
  name a star; a taken or not-yet-existing one is refused with `STAR_TAKEN`
  (409). One that names none gets a free star picked for it, and sectors from
  before stars get one at boot. A funding bar holds its star unpaid until it
  fills or its 72-hour deadline passes (owner decision 2026-12-05,
  [`gdd.md`](gdd.md) §6). `GET /hosting/galaxy` gives the star count
  and the taken stars, nothing about who holds them. The listing's items carry
  `starIndex`.
- **The screen** (`packages/client/src/client-sector-map/`). Space View's
  starfield and nebula (`createStarfield`) fill the screen in a Three.js
  scene, with the galaxy's stars as point clouds on a flat disc: taken stars
  warm, unclaimed stars grey, faint dust for body. The camera looks straight
  down from the height that matches the DOM markers' scale, so each sector's
  marker sits on its star at every zoom; the markers stay DOM buttons for
  keyboard and screen readers. Drawn on demand, not in a loop. Where WebGL
  does not start, a 2D canvas draws the same stars.
- **Opening view.** Zoomed in (at most ×4) on the player's own sectors and
  the nearest open sector with room, all kept in view; "Galaxy" zooms out to
  the whole disc.
- **Funding on a star.** Where funding is offered, a tap on empty space picks
  the nearest unclaimed star within about a fingertip (18px). Its card offers
  "Fund a new sector here", which opens the existing hosting form with the
  star attached; the "Fund a new sector" marker still funds on a star picked
  for the host. Zoomed in (×2 or more), the six unclaimed stars nearest the
  centre that are clear of other markers and their labels are also buttons,
  so the arrow keys and screen readers can pick a star too.
- **Layout.** The card floats over the map on desktop and is a sheet along
  the bottom on a phone (≤900px). Under the sheet the map is lifted by half
  the sheet's height, so it centres in the space left above it, and the sheet
  folds down to its title and buttons ("Show less"). A key under the zoom
  buttons names the shapes; the selected sector is always labelled; on a
  narrow screen (<600px) the unclaimed stars' rings are smaller and fainter.
- **Look and motion** (owner, 2026-12-05: "make this AAA"). The sky has a
  warm glow at the core, faint haze along the arms (fading as the map zooms
  in), a soft halo round each taken star and round background stars, pushed
  out so none sits near the camera. Every marker is anchored by its middle,
  so rings are centred on their stars, and a lone sector is always drawn
  exactly on its own star; where two would sit closer than a marker's width
  they join one cluster instead of being nudged apart. Zooming by button, key or cluster
  glides for about a third of a second (`client-sector-map-glide.ts`): the
  markers are drawn for the end and carried there by one transform, with the
  sky drawn at each step, so they stay on their stars; none for players who
  ask for reduced motion. With the phone's sheet open the map box shrinks to
  the space above it, so "Galaxy" still shows the whole disc.
- **Not a game-map overlay**, so the AGENTS.md 2D/true-3D rule does not apply;
  the 2D canvas fallback covers devices without WebGL and players who chose
  the 2D renderer (`?renderer=2d`). WebGL support is probed once per page and
  the probe's context given back; closing the map releases its context
  (`forceContextLoss`), so opening it again and again never costs the game's
  own 3D map its context.

## 4. Selecting a sector, and landing

### 4.1 The sector card

The sector card **is the join card**, moved onto the map: the same honest
warning, so the GDD rule "the join screen is always shown" still holds.

- Title, and "You are here" or "Your House is here".
- **Day N** of the contest, and Houses `n of m`.
- **Landing manpower** (2,000 plus the late-join catch-up) and the
  high-difficulty line, as the join card says them today.
- **Current Standings**, top 5, with "See all" opening the full ledger PR
  3055 already draws.
- One button: **Land here**, **Return** (the player has a House there),
  **Full** (disabled), or **Ended** (greyed, opens the final standings).

*New system:* everything but the House count needs data the client cannot
get for another server today. Proposal: extend `GET /sector/board` with
`day`, `landingManpowerReserve` and `standings` (top 5: House name, colour,
crest, score; no player ids), cached for a minute on the gateway like the
landing-site probe. It is already public, so this adds no new exposure for
the public sector; for hosted sectors it matches Q9 ("standings are not
secret from someone who has the address"). The card for the sector the page
is on keeps using the live socket data.

*New:* the client needs each hosted sector's server address to read its
board before entering. Today the hosting service gives an address only with
a ticket, at Enter. Proposal: the "My sectors" list includes each open
sector's public board URL (no ticket needed to read a board).

### 4.2 Land here without a second click

Two cases.

1. **The sector this page is on.** Land here sends the existing JoinSeason.
   Nothing new.
2. **Another sector.** The page must reload onto that server (§2), and the
   join card on arrival would ask again. To avoid that second click:
   - The map writes a **land intent** to `sessionStorage` next to the hosted
     session: `{ target, seasonId, createdAt }`, valid for two minutes, then
     reloads (public: no `?sector=`; hosted: fetch the ticket first, as Enter
     does now; Small map: navigate to that size's build).
   - On boot the page reads and deletes the intent. If its target is this
     server, its `seasonId` is the running contest and the account has no
     House here, it sends JoinSeason at once and shows "Landing…" in place
     of the join card.
   - Anything else (expired, contest changed, refused as full or with no
     landing site, a reserved-place retry that fails) falls back to the
     normal join card with the reason, so the player is never left on fog.
   - The player read the warning on the sector card, so the GDD's "always
     shown" is met by the card, not skipped. This needs the owner's
     confirmation (Q2).

*New:* the land intent and its boot check. No server change: JoinSeason,
the reserved-place retry and the landing-site check all work as they do now.

A reload takes a few seconds and the target server's INIT payload is the
real cost. Switching without a reload (a socket swap) is not worth it: a
different map size needs a different build anyway, and the whole client
state would have to be reset by hand.

## 5. How it replaces the join card and waiting screen

When the map is shown (§3.3), the order of screens becomes:

1. A player with no House here opens the game → the **Sector Map**, centred
   on this page's sector with its card open. One tap lands; a tap elsewhere on
   the map picks another sector. The fog is hidden behind the map, so the
   "don't close to an all-fog map" rule from PR 3055 holds by construction.
2. **Wait for the next contest** stays on the card of the public sector. It
   switches the card to the waiting content (email line, Land now instead,
   Standings) without leaving the map. The waiting screen's **Sectors** tab
   is no longer needed: the map is the list.
3. No landing site anywhere → every world dimmed, the public card shows the
   reserved-place message as now, and Fund a new sector is prominent.

When the map is not shown, nothing changes. The join card and waiting screen
stay one component with two hosts (overlay or map card), so there is one
copy of the warning text and of the land logic.

## 6. Switching sector in game

### 6.1 Entry point

- **Space View zoomed out** (owner, 2026-12-07; replaces the settings hub's
  **Sectors** button). Space View is for Dukes. **One galaxy map** (owner,
  2026-12-11, replacing the two-step zoom of 2026-12-08): the strategic
  ("Court") map and the Sector Map put the Core in the middle and place worlds
  with the same hash, so they are one map. Zooming out of Space View's 3D view,
  or its **Galaxy Map** button, opens the Sector Map
  (`client-sector-map-entry.ts`) with the Core drawn as **The Court** (a
  button: the Court panel) and every Planet where the Court map drew it
  (`client-sector-map-court.ts`; pressing one flies the 3D view to it). It
  opens on the whole galaxy, as the Court map did, and still opens when the
  sector list could not be read. Closing it returns to Space View. The flat
  Court map is kept only for builds without the Sector Map (production until
  hosted sectors launch). Everything else the Court map drew is drawn too
  (`client-sector-map-court-layer.ts`): starlanes, territory patches (the
  Court map's pixel size at every zoom), raids in flight, Probe orbits, smoke
  and build arcs, read from Space View's status when the map opens. "My sectors"
  (invites, funding bars, entering) is reached from the map's header.
- **No "Fund a new sector" marker in game** (owner, 2026-12-11): it read as a
  spot already picked. The grey stars are the choice; the map key says so. The
  join card keeps its Fund marker for when the public sector is full.
- **Host a sector** in "My sectors" opens the Sector Map to pick a star
  (2026-12-11); the form opens directly only where the map cannot show. A star
  picked before subscribing is kept through Stripe and the host form reopens on
  it (`rememberPendingHost`).
- **The galaxy button** (owner, 2026-12-08), for a player without a Planet
  who is in a running hosted sector as well as the public one: it sits in
  Space View's launcher spot and opens the Sector Map, so they can switch
  between their sectors (`client-sector-map-launcher.ts`). Dukes never see it.
- Opened in game, the map starts centred on the player's current sector,
  zoomed out just enough to keep their other sectors and Fund in view, and
  that sector's card offers **Return**, which closes the map back into the
  game (owner, 2026-12-08).
- On the map, the current sector is marked; tapping another opens its card
  with **Land here** or **Return**.

No other buttons are added to the game HUD: switching is rare, and HUD space
is for the contest (GDD §3). The galaxy button is the one exception, and only
for players with a hosted sector to switch to.

### 6.2 What happens to the empire left behind

Recommendation for launch: **the House stays.** Leaving the page does nothing
to it, as closing the browser does nothing today. Its borders, Palisades and
queued work carry on; GDD §5 says time offline is not punished, and §4
"defending is cheaper than attacking" is what protects it. A House in another
sector is just a second, independent game, which the servers already allow.

What that leaves open (each needs the owner, §10):

- **Several Houses at once** (Q3). Already possible across servers. If the
  owner wants one House per account at a time, that is a *new rule* and needs
  a cross-server check in the hosting service at JoinSeason.
- **"I picked the wrong one"** (Q4). If the player just leaves, their House
  keeps a human place in a sector capped at 50 (or 40/12 hosted), and in the
  public sector it finishes with a low placement that counts toward the
  rating. Option: **Leave this sector** on the card of a sector where the
  player has a House, available only in the first 24 hours after landing.
  It removes the House, frees its place and does not count the contest
  toward the rating. *New system and rule change:* no way to remove a House
  exists (§2); its land would have to go somewhere (back to neutral is the
  simplest; to Insurgents is a game-balance question), and the 24-hour
  window would need to block abuse (land, scout, leave, land again). Not
  recommended for the first version; a player who wants out just plays
  elsewhere.
- **Reserved place and waitlist.** Unchanged: a reserved place is per
  contest and is used only when the player lands there.

## 7. Phasing

Hosted sectors are not launched, and the public sector is the only one most
players will ever have. Each phase stays invisible until a player can choose
between two sectors.

| Phase | What | Visible to |
|---|---|---|
| 0 | `/sector/board` gains `day`, `landingManpowerReserve`, top-5 `standings`; "My sectors" carries each sector's board URL. No client change. | Nobody |
| 1 | Sector Map screen and sector card (one shared join component), behind `VITE_HOSTED_SECTORS`. Replaces the sector list and the waiting screen's Sectors tab only when §3.3 shows the map. | Staging builds with the flag |
| 2 | Land intent across servers (§4.2), including Small-map builds. In-game **Sectors** entry replaces "My sectors". | Same |
| 3 | Ships when hosted sectors launch, with that flag. | Web players with a hosted sector |
| 4 | Running contests drawn in Space View (2D strategic map and true-3D), so a Duke sees them beside their worlds. | Dukes |
| Launch | Open funded campaigns and the clustered galaxy map (§8), moved from Later by the owner on 2026-12-04 (`gdd.md` §9). | Everyone on the web with the flag |
| Later | Leave this sector (Q4), a second free sector (Q6), native apps. | Needs owner decisions |

Each phase is a separate PR to `develop` with a changelog entry when it is
visible, and regression tests for the board fields and the land intent's
fallbacks.

**Built (2026-11-29).** Phase 0 shipped `startedAt` (the client derives the
day and landing manpower) rather than `day` and `landingManpowerReserve`, plus
top-5 `standings` and each hosted sector's `boardUrl`. Phases 1 and 2 shipped
together (`packages/client/src/client-sector-map/`,
`client-sector-land-intent/`):

- The map is a DOM screen of markers placed with the strategic map's hash and
  fitted to the box; with a handful of sectors it needs no pan or zoom
  gestures. It is shown only when one of the two or more rows is this page's
  own sector, so the join card always has a place on it.
- Ended hosted sectors are not drawn yet (the list skips them as before), and
  there is no **Return** label: a player with a House in the other sector
  presses **Land here**, and the page that loads finds the House and skips
  joining.
- Hosted sectors of another map size are still left out of the list
  (`hostedSectorFitsThisBuild`), so the Small-map navigation in phase 2 is
  not needed yet; it comes with Small-map builds.
- **Land here** lands on arrival only when its card showed the whole warning
  (board read, contest active, a landing site left); otherwise the button is
  **Go there** and the other server's join card asks as usual. The board
  gained `leaderTiles` so the card's difficulty matches the join card's.
- The land intent is taken off `sessionStorage` once per page load at boot,
  whatever happens next, so a note left behind (a failed Enter, a page where
  the player already had a House) never lands a later visit unasked.
- The in-game **Sectors** button opens **My sectors** when there are fewer
  than two sectors, and the map links to it, since invites, funding and
  withdrawals live there.

## 8. Lore

From [`lore/galactic-lore.md`](lore/galactic-lore.md) §2: the Court opens a
Sector, a frontier world, and lands rival Houses on it; Houses turned away
wait for the next one; the winner holds the world and becomes a Duke. The
map fits that directly: running contests are frontier worlds the Court has
opened, placed beyond the Core like the won Sectors Space View already draws.
When a contest is won, its world becomes a Sector with a number in the same
place (positions are hashed from the `seasonId`).

**Decided 2026-11-28 (owner):** there is one kind of Sector campaign. Most
are opened because Houses pay the cost of the expedition, which is how they
force the Court to open more contests than it would on its own; the free
public contest is simply the one the Court opens unasked. The map draws them
all alike. Recorded in the world bible's §2, "Sector campaigns".

**Open or private (owner direction, 2026-11-28, details to decide):** the
Houses paying for a campaign choose whether it is open or private.
**Decided 2026-11-30 (owner): open is the default**, and private is an
opt-in expected to be rare. That makes the open campaign below the normal
case and core launch work, not an extra; the other details are still to
decide.

- An **open** campaign is listed on every player's Sector Map like the
  public one, anyone may land, and its winner's world counts in the galaxy
  (a Planet, and Outposts and Stipends as usual). *New system:* hosted
  sectors are members-only today ([`hosted-sectors-plan.md`](hosted-sectors-plan.md)
  §7, Q9); an open one needs a public listing from the hosting service, no
  ticket check on that server, and its crowning sent to the main gateway's
  galaxy stores, which today only the public sector writes to.
- A **private** campaign is shown only to its members (as hosted sectors are
  now) and probably does not count in the galaxy: no Planet, Outpost or
  Stipend, matching the existing rule that it does not count toward rating
  (Q4 there). In the fiction it is a House's own affair the Court does not
  recognise as a Sector of the Imperium.

Until the open option exists, every hosted sector is private, so phases 1–3
need nothing from this.

**Details decided 2026-11-30 (owner, asked by the Sector Map session):**

- The host picks Open or Private on the order form, **Open preselected**,
  fixed once paid.
- Anyone may land in an open sector without an invite: signed-in web
  players **and guests on the web**. The apps still list only the public
  sector until native hosted support.
- An open sector's winner counts in the galaxy; a private one earns no
  Planet, Outpost or Stipend.
- The target is **1,000 open sectors at once**, and the map is a
  **zoomable galaxy that groups sectors into clusters** that split as the
  player zooms in (not a ring, not a list).

**Built (2026-11-30), hidden: the listing.** Every sector record has a
`visibility` (`open`, or absent for private); no order sets it yet, so every
sector is still private. The hosting service reads every open sector's
`/sector/board` once a minute (32 at a time, 5 s timeout, a board kept at
most 5 minutes after its last good read; `apps/sector-control/src/sector-boards/`)
and serves:

- `GET /hosting/listing?sort=open|day|newest&mapSize=&mapStyle=&hasRoom=1&offset=&limit=`
  (no sign-in, `limit` up to 1,000 so one request draws the whole map):
  each open sector's House counts, full flags, open places, start time and
  leader's tiles. Sorted lists are computed once per pass, so a request does
  no database read and no sort.
- `GET /hosting/listing/:sectorId`: one open sector with its top-5 standings,
  for its card.
- `GET /hosting/sectors` ("My sectors") now carries each open sector's
  `board`, so the client no longer fetches every member sector's board
  itself; it still fetches one the service has not read yet.
- `/hosting/health` reports the pass (`boards`: entries, pass time,
  failures, stale drops).

**Load test** (`pnpm --filter @border-empires/sector-control load-test:listing`,
2026-11-30, a MacBook, one process): 1,000 sectors, one in ten private,
boards answered after 20–200 ms over real HTTP.

| | Result |
|---|---|
| Board pass, 1,000 sectors | 3.6 s, 0 failures (well inside the 1-minute interval) |
| Listing, 2,000 mixed requests at 50 concurrent | 2,820 requests/s, p50 15 ms, p95 22 ms, p99 147 ms, 0 failures |
| Worst event-loop stall while serving | 13 ms |
| Whole map (900 listed) | 254 KB raw, 17 KB gzipped (Caddy already gzips), 3.5 ms to parse |
| A page of 100 | 28 KB raw, 2.3 KB gzipped |

**Built (2026-12-04): open landing.** A sector server started with
`HOSTED_SECTOR_VISIBILITY=open` (the hosting service writes it, with guest
seats equal to the House places, for a sector whose record is open) checks no
ticket: any signed-in account or guest may connect, and its signed-in HTTP
routes are open too. Any other value than `open` or `private` stops the boot.
Each listing item carries the sector's `wsUrl`, and the client's
`enterOpenSector` stores only that address (no ticket, no call to the hosting
service) and loads `/?sector=<id>`. Nothing shows it to players yet.

Deploy order: a new sector server runs production's release, not
sector-control's, so production must carry this gateway change before
sector-control lists any open sector. Otherwise the server ignores
`HOSTED_SECTOR_VISIBILITY`, still asks for a ticket, and every landing from
the map is refused. Guest seats equal the House places; the owner decided on
2026-12-04 not to limit them, since a hosted sector ends when a House wins
(`gdd.md` §6).

**Built (2026-12-04): the clustered galaxy map** (`client-sector-map-clusters.ts`,
`-layer.ts`, `client-sector-list/client-open-sector-listing.ts`). The Sector
Map reads `/hosting/listing?limit=1000` (no sign-in, so guests see it) and
draws every open sector at the spot hashed from its key. Open sectors group
on a grid fixed to the galaxy (so panning never regroups them) into clusters
with their count; a tap on a cluster zooms until it splits; at the deepest
zoom nothing is grouped. The player's own sectors and Fund keep the ring and
are never grouped. Zoom with +, −, the wheel or a cluster tap; drag to pan;
Fit returns to the whole galaxy; the zoom survives the card's redraws.
An open sector's card offers **Land here** (listing items now carry
`seasonId`), which stores its address and reloads onto it (open landing,
above). Client load test at 1,000 open sectors
(`client-sector-map-galaxy.test.ts`): one draw puts under 60 markers in the
page (57 measured; 27 on a phone); every zoom step redraws only the markers,
never more than the box's cells; every one of the 1,000 is reachable by
tapping clusters within 12 taps. Bounds, not stopwatch times, so the test
cannot flake on a loaded CI runner. UI review (2026-12-04): clusters group in
real pixels (a cell is at least 64px) and never overlap on a phone; the map
stays square (card below it up to 900px wide); the zoom bar sits above the
map; the map is one tab stop with arrow keys between markers; clusters say
how many sectors have room. The wheel zooms about the cursor in proportion to
its travel. Without the map, the list names at most 8 open sectors and
counts the rest.
Not yet: an open sector's card shows no Current Standings (they are on
`/hosting/listing/:sectorId`, not fetched yet), and the map has no filters
(the listing's `hasRoom`, `mapStyle` are unused).

Not built yet, in order:

1. ~~Open landing~~ (built above).
2. **The order-form choice** (Open preselected) and the server accepting it.
   **Built 2026-12-04:** the form's "Who can land" (Open preselected, "Fixed
   once paid"); `POST /hosting/orders` and `/hosting/funding-bars` take
   `visibility: "open" | "private"`, refuse anything else, and treat a request
   without one (a client from before the choice) as private, so a sector is
   never listed unless its buyer chose that. "My sectors" rows say Open or
   Private.
3. **Galaxy credit**: an open sector's crowning sent to the main gateway's
   galaxy stores.
   **Built 2026-12-04** (`apps/sector-control/src/galaxy-credit/`,
   `apps/realtime-gateway/src/hosted-galaxy-credit/`, `hosted-crowning/`):
   - The sector server answers `GET /admin/hosted/crowning` (sector admin
     token): the winner and every Outpost and Stipend, each with its account
     uid, once the contest has ended with a winner.
   - After each reconciler pass the hosting service reads it for every open
     sector that has ended, signs it with the ticket key (audience
     `galaxy-credit`, 10 minutes) and posts it to
     `HOSTING_GALAXY_CREDIT_URL` until the main gateway has it; the owner is
     told once when a credit starts failing (`galaxy_credit_failed`). A
     private sector is never sent. Before the crowning the route answers 404
     with `error: "not_crowned"`; a bare 404 (a server without the route)
     counts as a failure. A 200 without `ok: true` and a crowning is a
     failure too.
   - While an open sector's credit is outstanding its server is kept past the
     look-around, for up to `GALAXY_CREDIT_GRACE_MS` (3 days), also when the
     sector was refunded after it ended; after that it is deleted anyway and
     the owner told (`galaxy_credit_abandoned`). A server without the
     crowning route is given up at once with the same alert.
   - The main gateway, given `HOSTED_GALAXY_CREDIT_PUBLIC_KEY` (the public
     half of the ticket key), accepts `POST /galaxy/hosted-crownings`, keeps
     one row per sector (`hosted_galaxy_crownings`; a repeat is ignored) and
     adds each as a season `hosted-<sectorId>` to the archives every galaxy
     reader uses (holdings, Cycle tick, Senate, Dukes, routes). Credits
     already recorded count without the key; only the receiving route needs
     it. Accounts are mapped to this server's player ids on every read (a
     found account is reused for 30 seconds), so one that has never signed
     in here holds nothing until it does, and holds it on the login that
     binds it. A repeat credit whose stored row no longer parses is refused
     (500), so the hosting service keeps trying and alerts; skipped rows are
     counted on `/metrics` (`gateway_hosted_galaxy_credit_guard_total`). The galaxy routes show current House names
     on these rows as on public ones.
   - Sector numbers: a hosted Sector ranks after the last public contest that
     had ended when it was credited, and among hosted Sectors after the same
     contest in the order their credits arrived, so no number already given
     moves.
   - Deployment (the hosted-sectors launch session): set both settings, and
     route `/galaxy/hosted-crownings` on the main API like the other routes.
4. ~~**The clustered galaxy map**~~ (built above).
5. **Deployment**: the hosting service on staging (owned by the hosted
   sectors launch session), then `VITE_HOSTED_SECTORS=1` in the staging
   client build and the end-to-end check across two real servers.

Still open, and only if the owner builds the matching rule:

- **A House on two worlds at once.** The Mothership stays in orbit for a
  whole contest (§11 "Landings"). A House in two contests needs two
  expeditions; the simplest reading is that a House can send more than one.
- **Leaving a Sector.** If Q4 is built, the House's expedition is recalled
  and its ground is abandoned.

## 9. New systems and rule changes, labelled

| Item | Kind |
|---|---|
| Sector Map screen and contest markers | New client system |
| `/sector/board` day, landing manpower and standings | New server fields |
| Board URL in "My sectors" | New hosting-service field |
| Land intent across a reload | New client system |
| One House per account at a time (only if Q3 says so) | Rule change and new cross-server check |
| Leave this sector (only if Q4 says so) | Rule change and new simulation command |
| Sector card counts as the join screen (Q2) | Interpretation of a 2026-11-27 decision |
| Paid campaigns as the ordinary way Sectors open | Lore, accepted 2026-11-28 |
| Open funded campaigns: public listing, open landing, galaxy credit | New system (hosting service, sector server, gateway) |
| Private campaigns earn no galaxy holdings | Rule, owner direction 2026-11-28 |

## 10. Questions for the owner

All answered 2026-11-28: Q1–Q7 as recommended, Q8 as stated.

| # | Question | Recommendation |
|---|---|---|
| Q1 | Show the map only when a player can choose between two or more sectors? | Yes. With one sector, keep the join card and waiting screen as PR 3055 ships them. Amended 2026-12-07 (owner): in game only Dukes reach the map, from Space View zoomed out, where it shows with one sector too; the join card offers funding only once the public sector is full (§3.3, §6.1). |
| Q2 | Does the sector card on the map count as "the join screen is always shown", so landing on another server needs no second click? | Yes: it carries the same day, landing manpower and difficulty warning. |
| Q3 | May one account hold Houses in several sectors at once? | Yes, as the servers allow today. A one-House rule needs a new cross-server check and blocks friends playing a hosted sector alongside the public one. |
| Q4 | Build **Leave this sector** (remove the House in its first 24 hours, no rating hit)? | Not for the first version. Revisit if players complain about a wrong pick or abandoned Houses fill the public cap. |
| Q5 | Is showing the public and hosted sectors' top-5 standings to anyone who opens the map acceptable? | Yes. The public board is already public, and Q9 says hosted standings are not secret. |
| Q6 | If the owner pays for a second free sector, how is it listed? | Through the hosting service as a "public" sector row, so the map needs no special case. Decide when it happens. |
| Q7 | Draw won Sectors faintly behind the running contests? | Yes, as background only, no interaction; it shows new players there is a galaxy to win. |
| Q8 | Lore for hosted sectors? | **Decided 2026-11-28:** not a separate kind. Paying is how Houses force the Court to open more contests. |
