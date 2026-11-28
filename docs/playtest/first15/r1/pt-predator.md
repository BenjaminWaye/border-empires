# Jay "The Predator": first 15 minutes (round 1)

**Score: 5/10.** Maybe. The game knows who's strong, who's bleeding and who's fighting, and it shows me. But in 10 minutes I met nobody, attacked nobody, and all my drones are gone for 4 hours.

**Minutes played:** ~10 (01:58 to 02:08). I quit early: I had scouted everything my drones could reach, crossed the sea once, and "Empires you've met · 0" was still 0. My drones were empty for ~4h, and I had no target to hit.
**Phone size used:** 375x667 (frame confirmed 750x1334)

## What I did, minute by minute
- 0:00 Loading screen ("Securing session", "Preparing shaders... Step 4 of 5"). Quick, fine.
- 0:30 "Found your first standard." Named my house **Blackfang**. Tapped orange: error "Too close to House Noname 47's colour. Try: #ff00ff". Tried green: "Too close to Priya's colour." Tried the suggested #ff00ff in Custom: "Too close to Edvin's colour." So the game's own suggestion is blocked. Cyan was blocked ("Rowan's"), and silver passed the inline check but the server rejected it. After each failure the picker **snapped back to the default blue**. A second server suggestion, #190800 (near-black), finally worked. About 1.5–2 min lost, on the very first screen.
- 2:00 "Sector open: day 1… **Difficulty: high.** The Houses already here have had time to dig in. You will have to fight tooth and nail." I landed with 2,037 extra manpower and tapped **Land now**. That line got me hyped.
- 2:30 Went straight to **Ranks**. The "Duke's Seat" victory race tracks (Town Control, Economic Ascendancy, Resource Monopoly, Maritime Supremacy) all say "Milo leads" or "Tove leads". Below that is the **Standings power score**: #1 Tove 337, Milo 321, Maren 315… and me at #26 with 16. Good. I know who I'm hunting.
- 3:00 **Explore**: "TAP FOG". I set 3 waypoints and hit **GO 52s**. The drone found +29 tiles, all mountains.
- 3:30 Tip: "Your First Dock… From here you can expand or **attack across** to those docks". Noted.
- 4:00 **Diplomacy**: 26 "Not met yet" cards, each showing "N garrisoned tiles". The weakest were Rowan and Sigrid (6 each) and Kara (9). That's the scouting info I want. I tapped Rowan: "Rowan has no quarrel with you: your borders don't meet." On the Profile: "#24 rank", "**NOT DISCOVERED YET**". I can see the weak guy but can't find him on the map.
- 5:00 Expanded to a tundra tile (10 manpower, ~11s), then took the town **Noctenwatch** (20 manpower). Got a "TOWN CAPTURED" card with stats, then tapped **Garrison now**. That felt good, but it's an empty town, not a fight.
- 6:00 Map overview was almost all black. Found a "Concordance relic · Alden · running" marker at (343,183). I'm at (247,17), miles away, and "Send scout" was greyed out.
- 6:30 Sent drones south: +45 tiles, 1 fish, open sea. **AFC** tab: "Scout drone · 1/8 · +1 in 3h 58m". So the scouting refill is roughly every 4 hours, and that's how I'll time sessions.
- 7:00 Fed the food guide (food went from "-4 short" to "10 free"). Ticked "Garrison fish tiles automatically from now on".
- 8:00 Garrisoned my home **Dock (243,11)** and got **Cross the sea · 93 tiles**. The camera jumped to an empty island dock at (177,38). Took it plus a plains tile for 10 manpower each. Sent my last drone: +129 tiles, nothing but grass, forest and mountains.
- 9:00 **Chronicle → World**: "OPEN WAR: Bryn and Hugo are locked in open war — 111 tiles changed hands today. Hugo is bleeding worst", "Ivar is raising an army", "Bloodiest Battle: Hugo lost 60 manpower in a single assault on Bryn". I'm already "You #23". This was the best screen in the game for me.
- 10:00 Diplomacy still said "Empires you've met · 0". No drones left. Quit.

## The moment I was most hooked
Chronicle → World. "Hugo is bleeding worst: 110 tiles lost" is exactly the line a predator wants to read: a wounded target, named, on day 1. Second place: the Diplomacy grid showing "6 garrisoned tiles" under Rowan. Both screens told me who to hunt.

## Where I got confused or stuck (with time lost)
- Nation colour picker (~2 min). Presets that look available are rejected, the suggested colour is rejected too, and the picker resets to blue after every failure.
- Knowing who's weak but not where they are (~3 min). "Not discovered yet" gives no direction or distance, and the map overview is 95% black. My drones can't reach far ("Stop moved · range limit").
- I didn't know if the forest tile I expanded into actually got claimed. Manpower dropped, but the tile still looked outlined, not owned.
- The House Charges card button sits over the map, and I hit it by accident when tapping a tile.

## What nearly made me quit
- Ten minutes in, I haven't seen a single enemy tile, and the only "attack" button I found crosses to an empty island. The intro promised "fight tooth and nail", but there was nobody to fight.
- All 8 drones spent in my first session, with the next one in ~4 hours. My scouting is done for the day.

## Bugs I hit
- Colour picker: tapping orange or green, then **Enter the map**, returned "Too close to …" and reset the swatch to the default blue (#3551de). The suggested fix "#ff00ff" is itself flagged "Too close to Edvin's colour." Silver (#c0c0c0) passed the inline check, then failed on submit. I set Custom via the colour input, so that part is possibly harness; the preset taps were real taps.
- After ticking "Garrison fish tiles automatically" and tapping **Garrison**: "Action failed · tile is not one of your frontier tiles". It looks like the auto-garrison took the tile first and my manual tap then failed. It's harmless, but the error is confusing.
- A tap meant for a map tile opened House Charges, because the button overlaps the map (possibly harness, but it's a large button).

## The ONE change that would most raise my score
On day 1, point me at a reachable enemy. Have Diplomacy and the Chronicle "Hugo is bleeding" story include a direction and distance, or a "Show on map" / "Send scout" button. Or land new players within striking range of at least one weak House, so the first 10 minutes end in an actual attack with a result screen.

## Other changes that would raise it
- Fix the colour picker. Only offer presets that are actually free, make the suggested colour valid, and don't reset my pick on error.
- A "nearest enemy border" marker or arrow on the map edge.
- Show the drone refill timer on the Explore button itself ("0/8 · next in 3h58m"), so I can plan my next raid without digging into AFC.
- Show the power score on enemy cards in Diplomacy, next to garrisoned tiles, so strong vs weak reads at a glance.
- After an expand, a clearer "claimed" confirmation on the tile.
