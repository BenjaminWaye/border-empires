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

## Day 1 · 17:58 · 13 min (evening train)

**Why I opened it:** Evening train. I wanted to see whether the free-truce opener really is free, and whether anyone has come into contact with me in the two hours I was away.
**Strategy going in:** (1) Probe diplomacy: offer free truces to the strongest AI I hadn't met and see whether anyone refuses. (2) Fix the food deficit that stalled my second town. (3) Spend my manpower, which was sitting over the cap, on land and towns. Then I'd judge whether the game let me do these things.
**What I did:**
- Loaded in about 20 s. A "Tap your manpower gauge" guide card popped up over the "Drawing your map…" loading screen before the map existed.
- Manpower panel: 2921/1470, "OVER CAP · NO REGEN". The rule text says regen is paid "as one batch every 4 hours" and nothing is paid while you're over the cap. I'd been wasting regen all afternoon without knowing it.
- Chronicle → Yours now lists my claims, the capture and the truces correctly, which it didn't last session. Nothing has happened to me since 16:05. Nobody touched my borders.
- Diplomacy probe 1: Hugo, #1 in the sector, "Cautious", "Merchant · cheaper truces", +5 "our borders don't meet". The preview said "Hugo would accept a 24h truce on these terms." I also tried asking for 2 of his 35 spare food slots: "Hugo wants about 8 coin for this". That's sensible pricing. I sent the truce alone and it was **declined**, with the reason "Hugo is looking for peace: their armies are spent." A second later a toast arrived: "Hugo offers a 24h truce". I accepted. So a decline followed by a counter-offer of the same thing.
- Probe 2: Linnea (#2) accepted a free truce, with the same reason text ("looking for peace: their armies are spent").
- That makes 6 free truces. Economy: Envoy Accreditation ×6 = +5.6/day of 16.9/day.
- Food: 8 needed, 7 produced ("Short 1"). The Build menu on my frontier only offered Fortify, "Need a free FOOD slot". I found an unexplored grain field on the north coast (about 8 farm tiles), expanded to it (3 tiles, 36 manpower, ~23 s), then learned the "Beyond your reach" rule: frontier outside reach is lost if its supply route is cut, and you need a Relay Beacon to extend reach. The first two beacon spots I tried were also "Outside your reach". The third, a forest tile just inside the line, worked: 70 manpower, 12 s. Auto-garrison then picked up the farms, and food went to +3.
- Manufactory on Shaderamanor Hearth: I tapped "Place" twice and nothing happened. No error, no build started. That town's build plots read "Full", so it seems I was never allowed to build there, but the button was offered anyway. The guide's "Show me" took me to my capital, where a marked support tile gave a "Build on (240, 301)" button that worked: 170 manpower, 1m12s, +10 coin on completion.
- A new neutral town, Noctraspire Quarter, appeared on the minimap after the beacon. Expand To cost 2 tiles and 30 manpower (the previous town cost 88). Captured, garrisoned (20 manpower), and food went straight back to −1 because a town needs 4 food slots.
- Second beacon beside the grain field: food went 0 → +2. Final economy: 23.1 coin/day (AFC 10, towns 3.7, Envoy ×6 7.7), food 13/13, 3 towns. Town Control now correctly says "You · 3/210", against Edvin's 11.
- Chronicle → World: Hugo was "Fiercest Attacker" (440 manpower on attacks against Rasmus), Sigrid lost 30 tiles, and "Red Reaper" expanded 99 tiles. The AIs are fighting each other, nowhere near me. I'm #18.
- Tried to extend Hugo's truce: "You recently made Hugo this kind of offer. Can offer again in 20m". So there's a cooldown on spamming offers. Hugo's alliance price: "about 176 coin… tribute", which is about 8 days of my income.
- Stopped at 18:12 with about 10 minutes of the ride left. I had 11 coin, every Manifest item costs 40, the next AFC tier needs Manifest progress, no AI was in reach to probe, and my manpower was still at the cap. There was nothing left to decide, only things to wait for.
**What happened while I was away:** The game told me nothing directly. No "while you were away" summary, and the Chronicle "Updates" badge (95) is the changelog, not my empire. What I found myself: manpower had sat over the cap for ~2 h with no regen. Coin went from 0 to 1 in two hours. All truces still ran with "23h left" (they began at 16:05, so 22h would be correct; it looks rounded up). No contact and no attacks.
**Confusion points:**
- Hugo declined my truce with "looking for peace: their armies are spent". That's a reason to *accept*, and Linnea accepted with the identical sentence. The pre-send preview had also said "Hugo would accept". Then Hugo immediately offered me the same truce. The decline reason contradicts the decision, and the preview was wrong. I was stuck ~20 s and recovered by accepting the counter. (My food-removal tap may have lagged and the offer may have gone out with the food still in it. Possibly harness, but then the preview still said "would accept".)
- "Place" for a Manufactory at a town whose build plots are "Full" does nothing at all. I tapped twice, waited, got no message, and the dev counter stayed 0/3. It cost me ~1.5 min. I recovered only through the guide's "Show me". Either hide the button or say "No free build plot".
- Tiles with farms plainly drawn on them read "Unexplored — terrain unknown" when tapped. In 3D I can see the wheat.
- The reach line is a thin glowing line on the map with no explanation in the tile Details. I tried three tiles before I found one inside reach (~1 min). EU4 colours out-of-supply provinces. Here I had to guess.
- The town panel said "City growth paused (town is unfed)", and then after I fed it, still "City growth paused" with no reason.
- "Guide complete ✓ You know the basics" was shown with a 13/15 progress bar. It also says "Diplomacy [is] explained when you first meet another House", but I've signed six treaties with Houses I've never met.
- Hugo shows 250 tiles in Diplomacy but "#1 Hugo 389" in the Chronicle sector table. Different units with no label.
- Town Control chart: my "HE" marker is drawn above Edvin's even though he has 11 towns and I have 3. I can't read that chart at all.
- The resources lens on the minimap was barely different from terrain, with no legend. I found grain by panning, not by using the lens.
**Almost-quit moments:** At the end. When I realised every next step (Manifest at 40 coin, AFC tier II, an alliance at 176 coin) was 1–8 days of income away while manpower overflowed, that's the "waiting is the main activity" trigger. I didn't uninstall, but I got off the game early with 10 minutes still to ride. A softer one: the free-truce dominance is confirmed (6/7 accepted, and the one decline came back as a counter-offer). The 20-minute offer cooldown is the first sign of friction, but it doesn't price anything.
**Delights:**
- Supply reach + Relay Beacons is a real logistics layer. Expand too far and you can't hold or farm it. That's HoI/Stellaris supply in miniature, and it interacted properly with food: I had to *plan* the beacon to feed the town.
- Food as a hard cap on garrisons, towns and buildings makes every decision cost something. The capture-a-town → food goes negative → beacon → farms loop was the most 4X-like ten minutes so far.
- AI-to-AI warfare is real and reported ("Fiercest Attacker", "Toughest Target", "Heaviest Defeat"). It's a living sector, like the EU4 ledger.
- Diplomacy pricing for goods is sane (8 coin for 2 food slots), and an offer cooldown exists.
- The town capture card spells out base outputs and says income only starts once the town is garrisoned. Clear.
**Time to first meaningful action:** ~45 s (load ~20 s, then reading the manpower over-cap rule, which changed my plan). First real decision, the Hugo truce probe: ~2.5 min.
**Tech issues:**
- Load ~20 s, no connection errors this time.
- The guide card appeared on top of the loading screen before the map was drawn.
- After the first load the frame dropped to 800x600 again. Re-setting the size restored 750x1334. Final viewport: 375x667, frame 750x1334.
- Wheel-scrolling inside side panels (Victory Race, deal screen, town-capture modal) still doesn't scroll, as last session. I reached lower content only by jumping to elements. Possibly harness.
- The screen often lagged one action behind. Two taps registered a beat late (the "How manpower works" toggle, Chronicle). Possibly harness.
- I wasn't offered the 2D switch this session.
- No console errors when the Manufactory "Place" silently failed.
**Mood:** 6
**Open it again tomorrow?** Y, but this is the session where I started to worry. The systems are more interlocked than I expected: food, reach and integrity all pull against expansion, and that's a genuine design. But my only real lever between sessions is manpower, and that's now capped and wasted. Coin is so scarce that tech and alliances are days away, and free truces remain the dominant opener. Tomorrow morning: does anyone ever reach my border, and does the truce lockout actually bite when someone breaks one?
