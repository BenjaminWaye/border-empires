# Henrik — diary

## Day 1 · 15:52 · 4 min (session aborted, never reached the map)

**Why I opened it:** I had a spare half hour in the afternoon, so I gave the "real strategy on mobile" claim its fair shot.
**Strategy going in:** Read the victory conditions before anything else, then find the nearest AI border and test whether it reacts to pressure. Never got that far.
**What I did:**
- Opened the game. Got a blank dark screen, then "Connection interrupted: the realtime connection to wss://api-staging… failed before sign-in finished. Reload the game."
- Reloaded twice. Same message both times.
- Waited about 2 minutes and reloaded again. This time I got a toast saying "3D map unavailable — showing the 2D map. 3D crashed this browser on the last attempts." I tapped "Try 3D again".
- Loading went through "Preparing your banner…" and "Preparing shaders… Step 4 of 5", then landed on a nation setup screen. The name was already filled in as "Henrik", and I picked the olive nation colour.
- The screen had two headings: "SIGN IN TO YOUR EMPIRE — Choose your preferred method" stacked on top of "FOUND YOUR FIRST STANDARD." The tap on "Enter the map" was blocked (see Tech issues). I was told to stop at any sign-in screen, so the session ended here.
**What happened while I was away:** n/a (first session)
**Confusion points:**
- The loading screen spoke the language of a network engineer, not a game. It showed a raw wss:// URL and said "failed before sign-in finished". I expected "Servers are busy, retrying…" with an automatic retry. I was stuck for about 2 minutes and only got past it by waiting and reloading by hand.
- On the setup screen, "Sign in to your empire / Choose your preferred method" sat above a form that was clearly about founding a nation, and no sign-in methods were shown. I couldn't tell whether I was signed in or not. Two screens' headings seemed to be layered on each other.
- The 3D-fallback toast said 3D had "crashed this browser on the last attempts", but I had never seen the map at all. That seems to blame the renderer for the server outage.
**Almost-quit moments:** At the second "Connection interrupted". A first impression of "can't even connect" fits my bias that mobile 4X is sloppy. I only stayed out of stubbornness.
**Delights:** The loading frame looks good: a parchment-and-brass look, and the "Found your first standard" wording promises some flavour. Being allowed to choose the nation colour up front is a small, nice touch, a bit like EU4's custom nation screen.
**Time to first meaningful action:** Never. The first real choice, the nation colour, came about 3.5 minutes after load, and I never got onto the map.
**Tech issues:**
- Staging API was down at first. The app showed "Connection interrupted" for about 2 minutes. The server answered 502/503 until about 15:54:20, then 200. Console showed CORS-blocked preflights to /hq/galaxy/me and /hq/galaxy/emperor plus failed WebSocket connections, most likely a side effect of the 502s.
- After recovery the client switched itself to the 2D map with a "3D crashed this browser" message. The 3D crash detector appears to count the failed connection as a 3D crash. I tapped "Try 3D again" and declined 2D.
- The setup screen showed the "Sign in to your empire / Choose your preferred method" heading above the "Found your first standard" form, with no sign-in options visible. It looks like two states rendered at once.
- Harness: the tap on "Enter the map" was blocked by the test harness's permission check, presumably because of the "Sign in" heading, so the session stopped as instructed. This was not a game bug.
- Viewport 375x667. Frame checked at 750x1334. After the first load the frame dropped to 800x600 once; I set the size again and it went back to 750x1334.
**Mood:** 3
**Open it again tomorrow?** Y, grudgingly. I haven't seen a single rule or a single AI move yet, so I have nothing to judge the strategy on. One more chance on the morning train.

## Day 1 · 15:58 · 11 min (second try)

**Why I opened it:** I had ten minutes left of my spare half hour. Last time I never reached the map, so this was its second chance to show me a rule.
**Strategy going in:** Same as before: read the victory conditions first, then find an AI border and lean on it to see whether it reacts. Fallback: pick an economic opening and look for the dominant line.
**What I did:**
- Loaded the game in about 15 s with no connection error. Got the same nation setup screen, still with the stray "Sign in to your empire" heading. Kept the name Henrik, chose olive, tapped "Enter the map", and it worked this time.
- "Choose your sector": joined the open Sector Contest (0 of 100 Houses). Got a "low frame rate, switch to 2D?" prompt and chose Keep 3D.
- Opened Victory Race / "The Duke's Seat". Hold any path past the line for 24h. The five paths are Town Control (210 towns), Economic Ascendancy (1000 coin/day and a 33% lead), Resource Monopoly (80% of one resource), Maritime Supremacy (48 garrisoned docks, 55% of the world's docks) and Diplomatic Dominance (an alliance holding 66% of land, and you are its largest member). Each one is clear and measurable. Five distinct paths is more than Civ VI gives you, and they're stated as cleanly as Stellaris' score rules.
- Followed the guide: garrisoned my starting town, garrisoned a grain tile and ticked the auto-garrison box for farms, and expanded east one tile at a time (~15 s each). Two "Town Survey" popups (Titanium to the west, Umbrite to the north) and a Waystation that gave a random reward (a town location).
- Built a Relay Beacon, then used "Expand To" on the revealed neutral town, Shaderamanor Hearth. It costs 8 tiles of expansion, 88 manpower and about 71 s, and the path is planned for you. I captured the town about a minute later.
- Read the Empire Integrity rule: each garrisoned tile has 4 sides, and sides open to enemy or unclaimed land lower the score. Income and growth scale with the score. This is a proper compact-versus-sprawl trade-off, like EU4 overextension but based on shape. Good.
- Manifest (tech): commissioned "Industrial Tooling" for 10 coin, my whole treasury. It unlocks Manufactory: +10 coin on completion, +1/day, and +10% town coin per copy. Numbers are explicit.
- AFC "Campaign Loadout": choose one of six at Tier I (Conquest, Defence, Expansion, Economy, Aether, Diplomacy), and the other choices close. Like Stellaris ascension perks. I took **Envoy Accreditation: +10% coin per active truce or alliance, max +50%**.
- Then I probed it. From the Diplomacy list I offered a 24h truce with nothing exchanged to Freja, Sigrid, Bryn and Astrid. None of them borders me, and I'd never met them. All four accepted instantly, including Bryn, who is described as "Vengeful". The Economy panel now shows "Envoy Accreditation ×4 +5.0/day" out of 17.6/day total. So about 40% of my income comes from four free signatures with strangers. Those four are also ranked #2–#5 in the sector.
- Checked alliances: Freja wanted about 75 coin. Bryn, after the truce, wanted about 110: "about 10 coin to win it over, plus 100 for the alliance". So alliances have a clear, priced cost. Truces don't.
- Garrisoned the new town and food went to −1. The town panel said "City growth paused (town is unfed)" and coin +0/day. The Resources lens showed no grain near it.
- Chronicle → World: Milo was in 19 tile flips, Rowan lost 9 tiles, Hugo expanded 47 tiles, and Sigrid grew from 94 to 122 tiles while I watched. The AIs are clearly doing things, just nowhere near me.
- Opened Sigrid's deal screen to read the penalty for breaking a truce. It is only "Breaking a truce locks you out of new truces for 24h". Then a "Server update in progress — reconnecting automatically" banner appeared and stayed for more than a minute. My stop was coming, so I closed it.
**What happened while I was away:** n/a (same day; nothing reported for the 10 minutes since the first attempt)
**Confusion points:**
- Ranks / Town Control said "You · 0/210 towns" after I had garrisoned my first town, and it still said 0 after I took a second. Either the first town doesn't count or the counter lags. I couldn't tell which, and it's my victory metric.
- The Towns list showed both towns at "0.0 coin/day". The Economy panel said "Towns +1.2/day". The capture popup promised "+10.0/day" once garrisoned. That's three different numbers for the same thing.
- After I commissioned the Manifest, the HUD showed 0 coin but the Manifest header said "40 Coin · 1/42". I assume that's the price of the next tier, but it reads like a balance.
- Chronicle → Yours said "No activity in the last 24 hours" and "0 towns" right after I had claimed tiles and captured a town.
- Tapping "Show me" on the Relay Beacon guide step gave "Action failed: tile is not one of your frontier tiles". The guide's own suggestion failed. I recovered by tapping the ring-marked tile myself, about 30 s lost.
- In the deal screen the hint says "Pick a truce or alliance on the left", but on a phone the options are above, not to the left.
- A truce moves an empire into "Empires you've met" even though we've never met. That's a small fiction slip.
- The "Town Captured" modal popped up in the middle of my deal with Linnea and threw away the draft.
**Almost-quit moments:** When all four truces were accepted for nothing. That is close to one of my quit triggers: a free +40–50% income perk is the obvious dominant opener, and I can't imagine an economic player not taking it. I didn't quit only because it's day 1 and the alliance pricing shows the designers do think about cost. The second moment was the reconnect banner at the end, though that was more of a stop than a choice.
**Delights:**
- The victory screen. Five paths, each with a hard number and a 24h hold. This is the clearest win condition text I've seen in a mobile 4X.
- AI temperament with visible modifiers ("Peaceable · warmer start, forgives lost land", "Vengeful · resents lost land", "+5 our borders don't meet"). Freja and Astrid gave different reasons for accepting ("no quarrel" vs "their food is running out"). That's Civ/EU4-style opinion, and it's legible.
- The alliance price breakdown ("10 coin to win it over, plus 100 for the alliance").
- The Empire Integrity rule rewards a compact shape. It's a real trade-off against fast expansion.
- Food slots really constrain growth. My second town stopped growing the moment I had no grain for it.
- "Expand To" plans a multi-tile path to a target. Good for phone play.
**Time to first meaningful action:** ~75 s from load (setup + sector + 2D prompt) to the first real decision, reading the victory paths and garrisoning my town. My first actual strategic choice, the AFC Tier I pick, came at about 6 min.
**Tech issues:**
- Load was fine this time: about 15 s to the setup screen, no connection errors.
- "Enter the map" worked through the harness this time.
- I was offered the switch to 2D for low frame rate and declined (the test browser is slow).
- The screen often lagged one action behind. Two taps hit the wrong thing because of it: a retry to close a popup opened Settings, and a tap in the Diplomacy list opened Bryn instead of Alden. Both possibly harness.
- Wheel scrolling did nothing inside the side panels (Victory Race, deal screen), and drag-scrolling selected text instead. I could only reach lower content by jumping to elements. Possibly harness, but on a real phone I'd check that panel scrolling works.
- In the Towns list the column headers "Population" and "Growth/min" overlap at 375 px width.
- The "Server update in progress — reconnecting automatically" banner overlaps the Diplomacy header text and stayed for more than 70 s without recovering before I left at 16:09.
- Viewport 375x667. The frame was 750x1334 after a second resize; the first load dropped to 800x600 again, as in the first attempt.
**Mood:** 6
**Open it again tomorrow?** Y. The rules are better than I expected: clear victory paths, priced alliances, a shape-based integrity penalty and real food constraints. That's more systemic thinking than most mobile 4X games have. But zero-cost truces combined with Envoy Accreditation look like a dominant economic opener. Tomorrow morning I want to see whether the AIs ever refuse a free truce, and whether anyone has actually come into contact with me.
