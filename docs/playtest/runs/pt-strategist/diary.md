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

## Day 2 · 07:40 · 15 min (morning train)

**Why I opened it:** Morning train. I wanted to know whether anyone had reached my borders overnight and whether the free-truce economy really has no ceiling.
**Strategy going in:** (1) Read the overnight report. (2) Test whether truces have teeth: break one I don't need and watch the penalty and the AI's reaction. (3) Burn the over-cap manpower on exploration until I find a town or an AI border. (4) Fix food so a new town actually pays. Afterwards I'd judge whether the game let me do each of these.
**What I did:**
- Loaded in about 25 s. Chronicle → Yours: last event 18:10 yesterday, "−0 lost". Nothing happened to me overnight. Chronicle → World: Rasmus spent 2370 manpower attacking Hugo, Solveig and Lena's Concord formed an alliance, and I dropped from #18 to #20 while idle.
- Free truce to Alden (#3, "Cautious"; preview "would accept"). Accepted, with "Alden is looking for peace: their armies are spent." That's 7 of 8 free truces accepted. Then I read the AFC card properly: Envoy Accreditation is capped at **+50%**, so truces 6 and 7 add nothing. That is a ceiling, but the cost to reach it is still zero.
- Tried to break a truce to test the penalty. I picked Bryn ("Vengeful"); with 7 truces against a cap of 5, I lose nothing by breaking one. The deal screen has only Extend 12h/24h, Alliance and goods. The "Break Truce" control exists (the rule text "Breaking a truce locks you out of new truces for 24h" is there), but only in an options menu that is never shown on a phone. I couldn't break a truce at all, so the probe failed. About 3 min lost.
- Manpower panel: 2554/1770, "+784 over cap · no regen". Cap sources are capital +720, 3 towns +900 and AFC +150, so towns are the lever.
- Manifest: the next item, Hyperfeed Seedstock (Hydrogarden, i.e. food), costs 40 coin; I had 23. The gold "Commission · 40 Coin" button looks fully enabled but does nothing, with no "not enough coin" message.
- Explored: one tap on a neighbouring tile starts an expansion at once (18 manpower, about 15 s). The south ended in mountains after 4 tiles. To the west, "Expand To" on fog tiles queues a waypoint path (3 tiles for 54 manpower, 4 for 72), and there's a "Cancel All Waypoints" option. After about 10 tiles of desert coast a neutral town appeared: **Sableythbastion Hearth**. I tapped it and captured it about 12 s later, again with no confirm step.
- Capture card: "Trade Town · Coastal Town: +92% coin, −28% manpower capacity, −28% manpower regeneration", +19.2 coin/day, +216 cap. That's a real coin-versus-manpower choice, like EU4 province traits. Garrisoned it for 120 manpower (town + 5 around). Food went to −2.
- Fixed the food by trade, not by waiting: Hugo had 67 spare food slots. I offered 8 coin for 2 food supply slots, and the preview said "would accept". Rule text: "Supply runs until either House cancels. Coin is paid once when accepted." It was accepted. Food 17/17 "Full".
- Result: income went from **23.1 to 55.4 coin/day** (Towns ×2 +22.9, AFC +10, Envoy ×7 +18.5). The Envoy bonus is a percentage, so it scaled up with the new town. The new town flipped from "unfed, +0/day" to "Fed, +19/day" about a minute after the trade.
- Stopped at 07:59 with about 10 minutes of ride left. My four goals were done or blocked, coin is 15/40 for the next Manifest item, and manpower was still over cap.
**What happened while I was away:** Nothing happened to me: no attack, no contact, no event since 18:10. The game didn't summarise the night. I learned what happened only from Chronicle → World (Rasmus vs Hugo, the new alliance, my rank sliding from #18 to #20). Coin rose from 11 to 23 (about right for 23/day). Manpower sat over the cap all night, so the regen was wasted again.
**Confusion points:**
- Break Truce is unreachable on a phone. The deal screen offers only Extend/Alliance/goods. The menu that contains "Break Truce" isn't rendered at 375 px. I spent ~3 min, didn't recover, and abandoned the probe. For a diplomacy system whose only stick is "24h lockout on breaking", not being able to break anything makes the system untestable.
- The Manifest "Commission · 40 Coin" button looks identical whether or not you can afford it, and fails silently. It's the same silent-failure pattern as yesterday's Manufactory "Place". ~30 s.
- One tap on a tile adjacent to my border, including a *town*, commits manpower instantly with no preview. Fog tiles further out get an "Expand To" card with cost first. The two behaviours are inconsistent. I captured a town I'd only meant to inspect (it worked out, but EU4 always shows the war score before you press).
- Town Control still reads "You · 3/210 towns" after my 4th town, and my marker still sits *above* Hugo's (13 towns) on the chart. Economy says "Towns ×2". Shaderamanor Hearth is Fed and growing ("City in ~4d") but earns "+0/day" with no reason given. I can't tell which of my towns count for anything.
- The new town's panel said "Build plots: None · 0 built" right after capture, and "5 open" a few minutes later.
- Manpower went *up* by about 116 (2295 → 2411) while I was over the cap with "no regen". Possibly the new town's cap/batch, but nothing said so.
- A "!" marker appeared at the screen edge. My first tap flew the camera into empty fog. The second opened the new town panel ("unfed"). It's an off-screen pointer, but the first tap felt broken. ~20 s.
- Hugo shows "332 tiles" in Diplomacy and "Hugo 496" in the Chronicle table, with no unit label (same as yesterday).
- The deal toast still said "Resource trade offered · Waiting for Hugo" after he had accepted and coin had already left my account.
**Almost-quit moments:** At about 07:50, after failing to break a truce, with no AI anywhere on my explored map after three sessions, and the only next upgrade 17 coin away. Every one of my diplomatic levers is either free (truces) or unavailable (breaking). That's close to "fiction or rules that contradict themselves": a 24h lockout penalty I'm not allowed to trigger. Finding the coastal trade town ten minutes later saved the session.
**Delights:**
- Civic character on towns (Trade/Coastal: +92% coin, −28% manpower). It's a genuine trade-off at the moment of capture, and the AFC/Envoy percentage stacking means *which* town I take matters.
- Resource supply trading is the best system I've touched. A one-off coin price for an ongoing supply, cancellable by either House, priced sensibly (8 coin for 2 food when he has 67 spare). It's how EU4 *should* do trade agreements. It turned a −2 food crisis into a doubled economy in one minute.
- Waypoint "Expand To" across fog, with cost and time shown, plus "Garrison Many…" multi-select (20 manpower/tile). Real phone-friendly bulk orders, finally.
- Relay Beacon pricing is now explained ("70 m.p. = 20 garrison + 50 build"), which resolves yesterday's 50-vs-70 confusion.
- The world is alive without me: AI-vs-AI campaigns (Rasmus vs Hugo, 2370 manpower) and AI alliances forming.
**Time to first meaningful action:** ~25 s load, then ~60 s reading Chronicle; the Alden truce probe came at about 2 min. First action that changed my position (the town capture): about 11 min.
**Tech issues:**
- Viewport 375x667. The frame was 800x600 after the first load (third session in a row). Re-setting the size restored 750x1334, and it stayed correct after that.
- Load ~25 s, no connection errors. No 2D-switch prompt.
- The screen often lagged one action behind. Layout shifts in the deal screen (the header text loads late) made three taps land on the wrong row: Titanium instead of Food, Umbrite instead of the ×, and a delayed × that removed Food. I fell back to the exact-amount inputs. Possibly harness for the lag, but the deal panel does visibly reflow 1–2 s after opening.
- Wheel scroll in the Diplomacy grid and deal panel did nothing. A drag scrolled the grid once, then stopped working, and in the deal panel it selected text. Possibly harness (same as Day 1).
- A tap on the "Territory Claimed" toast's × fell through to the map and selected a grain tile behind it (possibly harness).
- Toast: "Waypoint cancelled at (220, 285) — turned out to be impassable. Got as close as possible." That's fine, but it arrived silently behind a panel.
- The Towns list headers ("Population" / "Growth/min") still overlap at 375 px.
**Mood:** 6
**Open it again tomorrow?** Y. This morning showed the game has an economic engine with real choices: town traits, supply trading, and percentage stacking that rewards *which* town you take. In 15 minutes I made one decision that more than doubled my income, and that's 4X. But three sessions in, I still haven't seen a single AI unit near me. Free truces remain the dominant opener, and the one stick in diplomacy (breaking a truce) can't be reached on a phone. Tonight I want to see the Manifest food tech, and I want to push north until I hit *someone*. If the AI still hasn't touched me by Day 3, the "AI quality" score has nothing to stand on.

## Day 2 · 17:58 · 10 min (evening train)

**Why I opened it:** Evening train. I wanted to see whether anyone had finally reached my border, and whether my economy had held up since the morning.
**Strategy going in:** (1) Read what changed while I was away. (2) Commission the Manifest food tech if I can afford it. (3) Push out until I hit an AI, then lean on it: stage troops on its border and see if it reacts. (4) Keep the Envoy bonus topped up. Afterwards I'd judge whether the game let me do each of these.
**What I did:**
- Loaded in about 25 s. HUD showed 27 coin and food **−2**. Diplomacy showed a request badge.
- Diplomacy: my four Day 1 truces (Freja, Sigrid, Bryn, Astrid) had expired at 16:04–16:05, and those Houses moved back to "Not met yet". Hugo and Linnea had 2 minutes left.
- Linnea had sent a resource offer: 3 food supply slots for 12 coin. I accepted, and food went from −2 to +1. Her deal screen now said "Annoyed", "Warlike · Dearer truces, slow to seek peace", "−10 Our borders are contested". That's my first neighbour after four sessions.
- Extended Linnea's truce by 24h: preview "would accept", price **nothing**, and she accepted. Hugo's truce lapsed while I was tapping, so I signed a fresh 24h one, again free.
- Economy: income 48/day (towns +22.9, AFC +10, Envoy ×3 +11.1). Food "Trade imports +3", which is Linnea's. **Hugo's 2-food supply from this morning had gone**, and nothing in Chronicle, Diplomacy or anywhere else said when or why.
- Re-signed lapsed or new truces with Astrid and Kara, both free and both accepted inside a minute. Envoy is back to 5, the +50% cap.
- Tile on my southern frontier: "Your frontier · Inside Linnea Reach". I staged a **muster** there. A clear confirm dialog explained the rules ("moves up to 198 manpower… Advance or March To from the flag to attack"), and the tooltip added "Cracking a garrisoned tile takes 60 manpower; a fort takes far more." The flag filled to 198/198.
- Built a Manufactory in Sableythbastion Hearth (150 manpower, 1 min, 1 food upkeep). It worked first time this time. +10 coin on completion, so coin is now 25.
- Explored east (Expand To, 4 tiles, 76 manpower) and north. Both ended at the coast, and the south is mountains. Manpower is finally under the cap (1967/1986), so regen should resume.
- Went back to Linnea after about 6 minutes with the muster on her reach line. She had no new modifier, the same "Annoyed" text, and nothing happened. Alliance price: **~399 coin** ("59 to win it over, plus 340"), about 8 days of income.
- Got off at 18:08 with about 15 minutes of ride left.
**What happened while I was away:** The game told me nothing up front. What I pieced together: the four free truces from Day 1 expired at 16:05, and that is listed in Chronicle → Yours. Hugo's food supply stopped at some point with no entry anywhere, so my newest town went unfed and food sat at −2. My coin was ~11 lower than income × time suggests (15 + ~23 expected → 38; the deal-screen header actually said "you have 38" while the HUD said 27). Linnea grew to #1 (637) and reached my border, and the game says that only via a −10 modifier in her deal screen. Chronicle → World: Rasmus again spent 2610 manpower on Hugo, and I'm #20.
**Confusion points:**
- The Hugo supply vanished silently. The rule text this morning said "Supply runs until either House cancels". If Hugo cancelled, I expected a toast or a Chronicle line, "Hugo ended your food supply". Nothing. I found it only by comparing Economy numbers to my notes. ~2 min. That's the most consequential event of my day, and it was invisible.
- Three different coin figures at once: HUD 27 (later 15), the deal-screen header "you have 38", and the Coin goods row "You have 26/14". I couldn't tell which is my treasury.
- "Our borders are contested" with Linnea, but neither the Diplomacy lens nor the 3D map shows a single Linnea tile. Her presence is only a label, "Inside Linnea Reach", on *my* frontier tile. Tapping that badge does nothing, and Details doesn't explain it. ~3 min looking, not recovered.
- Linnea is "Warlike · Dearer truces", and her truce cost exactly what everyone else's does: zero. The trait text contradicts the price.
- A truce that expires turns a House back into "Not met yet". Astrid, a 24h treaty partner, became a stranger at 16:05.
- Towns list still shows all four towns at "0.0 coin/day", while the town panel says "+19/day" and Economy says towns earn +22.9/day. (The column header overlap is fixed now.)
- After I queued the Manufactory, that town's Coin box changed from "+19/day" to "–".
- The Tracker panel kept re-expanding over the top third of the map whenever I opened the overview. ~30 s.
**Almost-quit moments:** Two. First, re-signing Astrid and Kara: two free signatures, two minutes, back to +50% income. The dominant opener is now also a **daily chore**: every 24h I re-tap the same five truces, and even a "Warlike", "Annoyed" neighbour with contested borders signs for free. That's my "obvious dominant strategy" trigger, confirmed for the third session running. Second, at the end: my land is boxed in by sea and mountains, the only AI that touches me is invisible and indifferent to 198 troops on her border, and every upgrade (Manifest 40 coin, alliance 399) is days away. I got off with 15 minutes left. That's the "waiting is the main activity" trigger again.
**Delights:**
- An **AI-initiated trade**. Linnea offered me exactly the food I was short, at a sane price. That's the first time an AI has *noticed* me, and it's what Civ VI's AI never manages.
- The muster system is well explained: a confirm with clear bullet rules, then a tooltip with hard numbers (60 manpower per garrisoned tile). It's real military logistics, like HoI4's staging.
- Alliance pricing still scales with temperament and contest: Linnea 399 vs Bryn 110 on Day 1. Alliances, at least, have teeth.
- The Manufactory build went through cleanly with the food upkeep stated up front.
**Time to first meaningful action:** ~25 s load, then ~40 s to the Linnea trade decision (accepting food for coin). That fixed a real crisis at about 1 minute in.
**Tech issues:**
- Viewport 375x667. The frame was 800x600 after the first load (fifth session in a row). Re-setting the size restored 750x1334, and it stayed correct after that.
- Load ~25 s ("Syncing empire…"), no connection errors, no 2D prompt.
- Wheel scrolling inside the deal panel and Chronicle **worked** this session (it didn't on Day 1 or this morning).
- The screen lagged one action behind. One tap on Hugo opened Linnea (possibly harness). One "Offer 24h extension" tap missed because the panel scrolled late (possibly harness). A truce toast covered Hugo's card and had to be closed twice.
- The muster flag tooltip ("First Muster Flag Placed!") hid the map behind it until dismissed. Fine.
**Mood:** 5
**Open it again tomorrow?** Y, but only once more on trust. Tonight finally had contact. An AI offered *me* a trade, and the muster rules are proper wargame text. But that same AI ignored 198 troops on its border, its "Warlike · dearer truces" trait cost me nothing, and the free truce loop is now a daily chore that can't be avoided because it's +50% income. I'm walled in by sea and mountains with the only neighbour invisible on my map. Tomorrow morning I'll check whether anything happened at the flag, and whether docks offer a way off this island. If the AI still won't react to an army on its border, the AI score is a 3.

## Day 3 · 08:58 · 11 min (morning train)

**Why I opened it:** Morning train, same habit. Last night I gave the game one more chance to show me the AI reacting to an army on its border.
**Strategy going in:** (1) Check whether anything happened at the muster flag on Linnea's line. (2) Fix food. (3) If the AI still ignores me, use the "Break Truce" I couldn't reach on Day 2 and see whether diplomacy and the AI have any teeth. (4) Judge whether the game let me do each of these.
**What I did:**
- Loaded in about 25 s. HUD: 40 coin, food **−3**, and a new stat, "Integrity 90%". Chronicle → Yours: nothing overnight except "Truce with Alden ended". Nothing at the flag. World: I'm #23 (was #20). Kara, my truce partner, is "Fiercest Attacker" against Maren.
- Alliances & supply: no active supplies. **Linnea's 3-food supply had silently gone**, just like Hugo's yesterday. Bought 4 food supply from Hugo for 16 coin ("Suggest deal", accepted instantly, the same 4 coin/food rate as Day 2). Food went to +1.
- Opened "Break Truce" on Linnea and read the confirm in full: the truce ends now, **no new truces for 24h**, **−10 opinion with every other AI for 7 days per broken truce (up to −30)**, a permanent grudge from Linnea (−60, never allies), and it's shown on my profile. Cancelled, bought food first, then came back and **broke it**.
- Toast: "Henrik broke the truce with Linnea early and is locked out of new truces for 24h." Her tile switched to "Hostile". "March Attack from Flag (243, 304)" opened a commit dialog: 60 manpower, "Win chance 100%… extra manpower doesn't change the odds here". Sent it. Little soldiers marched, and tiles flipped.
- Then "Attack Connected Region (81)": "10 defended targets… About 600 manpower". Committed. I got "**Action failed · Error MUSTER_LIMIT: max 2 muster tiles per player**", but the attack ran anyway, and a second flag I never placed appeared at (223, 288).
- Linnea's deal screen after the attack: "**Furious · At war (they're losing). Linnea is losing ground fast and can't stop you before its armies reload, so it wants the war over.**" There's an itemised ledger (−60 broke truce, −24 then −40 took our tiles, −10 contested, −5 Warlike) and a War Tally.
- Chronicle: "Your assault on Linnea: 21 attacks, 19 tiles taken · they seized 2 launch tiles · −310 manpower". Linnea **did** hit back (2 tiles), and she has **garrisoned her Relay Beacon** at (236, 302) right in front of my salient.
- Checked the truce lockout: Hugo's "Extend 12h" preview said "Hugo would accept", but sending it gave "**Error TRUCE_LOCKED_OUT**". The penalty is enforced server-side, so there's no exploit, but the preview lied.
- Empire Integrity panel: compactness scoring on garrisoned tiles' open sides, with income scaling with it ("+4.3/day"). Economy: 52.2/day, Envoy down from ×5 to ×3 (+12.1).
- Tried to garrison my conquered tiles: "**Inside Linnea Reach: Can't garrison inside another empire's reach.**" The beacon is the keystone. The assault screen showed my effective 10 vs her 16 (garrison +30%, hills +20%) → **29%**. Normal / Extra / Double all showed 29%. Backed off.
- Final War Tally: **34 tiles** taken from Linnea, for ~400 manpower. Manpower 1986 → ~1590. Got off at 09:10 with the war still running.
**What happened while I was away:** Nothing told me anything. Linnea's food supply had ended with no notice (the second silent supply cancellation in two days). Food was −3. The Alden truce lapsed (that one *was* in Chronicle). The flag held 198/198 all night, and Linnea never reacted to it while the truce stood.
**Confusion points:**
- The silent supply cancellation again. My most important trade link vanished with no toast or Chronicle line. ~1 min to spot, because I knew to look this time.
- **Raw error codes** shown to the player: "Error MUSTER_LIMIT: max 2 muster tiles per player" (and the attack then went ahead anyway, creating a flag I never placed), and "Error TRUCE_LOCKED_OUT" after the preview said Hugo would accept and the button stayed enabled. ~1 min each, recovered.
- The hold-timer tooltip on a captured tile says "Garrison it to keep it defended", but Garrison is greyed out with "Inside Linnea Reach: Can't garrison inside another empire's reach". Two rules on the same tile contradict each other. ~1 min, understood after reading both.
- Extra/Double effort cost 90/120 MP and showed the same 29% odds as Normal. What does it buy? Nothing on screen says.
- Linnea says she "wants the war over" and also "is furious with you and won't talk peace". Those can both be true in CK, but here they sit two lines apart with no reconciling text.
- Linnea's Diplomacy card says "MET" (not "At war") after I broke the truce and took 34 tiles. Her header stays at "441 tiles" throughout. War Tally says "0 tiles Linnea took from you", but Chronicle says she took 2.
- Coin shows three figures again: HUD 24, deal header "you have 38", goods row "You have 23".
- Empire Integrity panel content is clipped at mid-screen ("Tile-to-tile borders" cut off, lower half empty).
- "Attack Connected Region" was 85, then 81, then 82, then 85 on different tiles. Its count isn't explained.
**Almost-quit moments:** None. For the first time I was the one with momentum.
**Delights:**
- **Breaking a truce is a real decision.** The confirm dialog is the best rules text in the game: concrete penalties, durations, caps, and a public reputation mark. The −10 really did show up on Hugo's ledger, and the 24h lockout really is enforced. That's EU4's truce-breaking stability hit, done well. It also fixes my Day 1–2 "free truces are dominant" complaint: truces are free to sign, but they now cost something to leave, and losing ×2 Envoy is a visible −8/day.
- **The AI noticed and reacted.** Within two minutes Linnea retook 2 launch tiles and garrisoned her beacon. Her mood text explains *why* she's passive ("armies reload"), which is better AI legibility than Civ VI ever managed.
- The assault breakdown screen (base strength, garrison +30%, hills +20%, effective 10 vs 16, win chance) is HoI4-grade transparency.
- Zone of control via Relay Beacon reach: my conquests are untenable until I crack the beacon, so there's a clear operational objective. That's real military geography.
- Empire Integrity: a geometric anti-sprawl rule that directly punishes the long thin salients I'd just carved. It's a real wide-vs-tall tension.
- Chronicle groups a whole assault into one live-updating line ("21 attacks, 19 tiles taken…"). Excellent.
- Town Control now counts my 4 towns correctly.
**Time to first meaningful action:** ~25 s load. The Hugo food deal at ~2.5 min was the first action that mattered. Breaking the truce came at ~5 min.
**Tech issues:**
- Viewport 375x667. The frame was 800x600 after load (sixth session running). Re-setting the size restored 750x1334, and it held.
- Load ~25 s, no connection errors, no 2D prompt.
- The screen often lagged one action behind. One tap on "Alliances & supply" fell through to the map and selected an unexplored tile, and the first Diplomacy/Chronicle tab taps needed a retry (possibly harness). The deal panel header reflowed after opening, which made my first Food tap miss. Same as Day 2.
- The Tracker panel re-expanded over the map by itself after I closed Chronicle.
- Victory toasts ("Sand (236, 297) was conquered… Lost 10 manpower") arrive every ~20 s during a region attack and sit over the top third of whatever panel is open. They need batching.
- The tile card opened on top of Chronicle (from "Show") instead of moving me to the map, so Garrison Many couldn't select anything.
- A three-line wrapped title, "SAND (236, / 297)", next to the "Holding captured ground" chip.
**Mood:** 7
**Open it again tomorrow?** Y, and for the first time I *want* to. This morning the game proved its diplomacy has a stick (an enforced lockout, a reputation hit that actually reached Hugo's ledger, a lifelong grudge), and the AI noticed me, struck back and fortified its keystone. The combat screen shows its maths. Empire Integrity and beacon reach turn a land grab into a geometry problem. My doubts: 34 tiles off the #1 empire for ~400 manpower is suspiciously cheap ("can't stop you before its armies reload" looks like a window you can farm). There are still raw error codes and three coin numbers, and supplies vanish silently. Tonight: does Linnea come back once her armies reload, can I crack the beacon at 29%, and what happens to my income when the last three truces lapse and I can't renew them?

## Day 3 · 17:58 · 7 min (evening train, last session)

**Why I opened it:** Last train of the test. This morning I left a war running against the #1 empire, and I wanted to know whether Linnea came back once her "armies reloaded".
**Strategy going in:** (1) See whether Linnea counter-attacked, and if so, whether my salient and her beacon held. (2) Try for a truce if the war had turned. (3) Check what my income looks like now that the last three truces have lapsed and I'm locked out of renewing them. (4) Decide whether the game rewards a calculated betrayal or only punishes it.
**What I did:**
- Loaded and saw a wholly different HUD: coin 19, food 0, Integrity 100%, "Dev 0/3", and manpower **4,626 / capacity 870** ("Over cap · no regen"). The camera sat on a single unfamiliar square of grass.
- Chronicle → Yours, last 24h: "+8 claimed · **−129 lost** · −1 town lost · Linnea took 129 of your tiles · you took 8 tiles". The lines read: "Linnea attacked 51 times… 50 tiles lost (incl. your Automated Fabrication Complex)", "39 times… 37 tiles lost (incl. your Manufactory)", "Lost 8 tiles (incl. your Relay Beacon)", "Shaderamanor Hearth / Sableythbastion Hearth was captured by Linnea", "A captured waystation revealed a nearby area". The three truces (Kara, Astrid, Hugo) all ended.
- Towns: "0 towns". Ranks: You · 0/210 towns, **11.5 gross coin/day** (52 this morning), 42 tiles. Profile: **#31**, with a red **"Oathbreaker ×1"** badge.
- Map overview: my old heartland at (244, 284) is now "Hostile · Linnea · Frontier territory". I have a brand-new AFC at **(357, 65)**, a 9-garrisoned-tile square on a coast at the far side of the world.
- Diplomacy: "Empires you've met · 1": only Linnea (556 tiles, up from 441). Hugo, Astrid and Kara, all of whom I signed with or traded with, are back to "Not met yet". Linnea's ledger: −60 broke truce, +5 "our borders don't meet", −5 Warlike, "Furious". Offered a 12h truce anyway. It went out cleanly (no raw error this time) and came back as "Linnea declined… furious with you and won't talk peace."
- AFC upgrades: Envoy Accreditation (+10% coin with an active truce/alliance) is still installed. It's useless now, because I know no one and can't sign truces anyway. Manifest progress kept (1/42).
- Tapped three tiles beyond my border. Each queued an expansion at 10 manpower and claimed within seconds, so it's Day 1 again, one tile at a time. Got off at 18:05.
**What happened while I was away:** Total defeat, and the game never said so in one sentence. Linnea counter-attacked in waves through the night and day (51, 39, 23, 11, 9 attacks), took my AFC, Manufactory, Relay Beacon, two Hearths and every town, and I was moved to a new AFC in a different corner of the world. I pieced this together from Chronicle lines and the minimap. No "your empire fell / you have been re-founded at (357, 65)" screen, no toast.
**Confusion points:**
- **No defeat or relocation message.** The single biggest event of the test, losing everything and respawning, had to be reconstructed from ~15 Chronicle entries, the Towns list and the minimap. ~3 min. I recovered, but only because I'm the type who reads ledgers.
- Chronicle numbers disagree: "−1 town lost", yet I went from 4 towns to 0. "You took 8 tiles" in the 24h box, while this morning's War Tally said 34.
- The Chronicle order and timestamps were hard to follow: Today 13:15… 09:15, then 05:20 and 01:24 (AFC lost) below them, then 21:18 and 18:14, then "Truce with Kara/Astrid ended 18:04". By my own clock I was playing with an intact AFC at 09:00 this morning, so I couldn't place the AFC loss or the truce expiries in time. ~1 min, not resolved.
- Manpower 4,626 against a cap of 870: a war chest from the old empire, I guess, but nothing says where it came from or whether it decays.
- Contacts reset to "Not met" for partners I had real history with (Hugo traded with me this morning). Did they forget me, or am I just out of range?
- The Manifest "Commission · 40 Coin" button had "Next after this: 70 Coin" printed over it.
**Almost-quit moments:** I did get off early, at 7 of 25 minutes. Not from anger at the AI. Losing to it was fair. I quit because what remains is a 9-tile restart with one hostile, peace-refusing neighbour, no contacts, 11.5 coin/day and single-tile claiming. That's my "waiting is the main activity" trigger in its purest form.
**Delights:**
- **The AI answered my question decisively.** This morning I wondered whether "can't stop you before its armies reload" was a farmable window. It wasn't. Linnea reloaded, then came back with ~130 attacks over the day, took my capital-equivalent and my economy buildings, and stayed furious. That's an EU4-grade grudge, not Civ VI's forgetful AI. I tried to exploit a timing window and got punished for it.
- Breaking the truce had consequences that compounded: the 24h lockout meant I couldn't truce my way out once the counter-offensive started. That's a real, consistent rule system. The "Oathbreaker ×1" badge on my profile is a lovely touch.
- The truce offer/decline flow now resolves cleanly with a reason ("furious… won't talk peace") instead of a raw error.
- Manifest progress and the AFC upgrade survived the defeat, so it's a soft reset, not a wipe.
**Time to first meaningful action:** ~20 s load. The first meaningful thing was reading the Chronicle at ~40 s and realising I'd lost. The first meaningful *action* was the truce offer at ~3.5 min.
**Tech issues:**
- Viewport 375x667. The first screenshot was correct (750x1334) during load, then the frame dropped to 800x600 after the game appeared (seventh session running). Re-setting the size restored 750x1334, and it held.
- Load ~20 s ("Securing session · Placing towns and structures… Step 3 of 5"), no connection errors, no 2D prompt.
- The screen lagged one action behind again. A Diplomacy tap after closing the AFC card opened the AFC's Build sheet instead, and the minimap/AFC panels opened one action late (possibly harness). Wheel scroll in the Chronicle worked but rendered one step late.
- A single tap on an empty tile beyond my border queued and claimed it immediately, with no confirm card. **Possibly harness (mouse click).**
- `get_page_text` returned only a Linnea diplomacy fragment instead of the open Chronicle (tooling, not visible to a player).
**Mood:** 4
**Open it again tomorrow?** N. Not out of spite. The game beat me fairly, and that's the best thing it did all week. But a re-found at 9 tiles on the far side of the map means three days of one-tile-at-a-time expansion before I'm back to where Monday morning had me. On a 25-minute commute that's a week of chores for a second shot.

## Final verdict

**Overall:** 6
**Sub-scores:**
- Strategic depth (35%): 6. Empire Integrity (compactness vs sprawl), relay-beacon zones of control, muster logistics and a transparent combat breakdown are genuinely good 4X ideas. They're undercut by a free-truce opener that was dominant for two days, and by an early game that is mostly tapping tiles.
- AI quality (25%): 7. Passive and exploitable for two days while truces held (it ignored 198 troops on its border). Once provoked, it retaliated proportionately, legibly ("armies reload") and relentlessly, held a grudge and refused peace. AIs also ally with each other and rank as "Fiercest Attacker". It's the best part of the game.
- Diplomacy (15%): 6. Breaking a truce is the best-designed decision in the game: enforced lockout, opinion hit across all AIs, a lifelong grudge, a public Oathbreaker badge. Signing truces, though, was free and identical for every temperament, supplies vanished silently, and alliances cost days of income with nothing in between.
- Coherence (15%): 4. Silent supply cancellations, a silent total defeat and relocation, three different coin figures, Chronicle counts that contradict the panels, raw error codes, "garrison it" next to "can't garrison here". The fiction (Hearths, AFCs, Manifests, beacons) is evocative but never explained in-world.
- UI (10%): 5. The rules text in confirm dialogs is excellent. Elsewhere there are overlapping labels, panels that re-expand on their own, toasts covering the top third, clipped panels, and a 3D camera that starts zoomed onto a single tile.
- Weighted average ≈ 5.9, so the overall 6 matches it.
**App-store review (2–3 sentences, in character):** "Three stars from a lapsed EU4 player. Under the mobile skin there's a real rules engine: break a truce and the AI remembers, locks you out of diplomacy and comes back for your capital, which is more than Civ's AI ever did to me. But the first two days are free truces and tapping tiles, the game hides its most important events (your supply was cancelled, your empire fell) in a log, and a defeat sends you back to a 9-tile start."
**The one change that would raise my score 2 points:** Tell me what happened. A "while you were away" report on login that leads with the big events in plain sentences: "Linnea took your AFC and all four towns; you have been re-founded at (357, 65) with your 4,626 manpower", "Hugo cancelled your food supply", "your truces with Kara, Astrid and Hugo expired". Every serious frustration I had this week was an important consequence the game computed correctly and then didn't tell me about.
**Where I'll be on Day 7:** uninstalled. I respect the design, and the AI earned my loss honestly, but rebuilding from 9 tiles with one hostile neighbour isn't something I can do 25 minutes at a time. I'd come back for a fresh season, starting with no free-truce opener and a proper away report.
