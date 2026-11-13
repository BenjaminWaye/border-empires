# Noor — diary

## Day 1 · 19:48 · 12 min

**Why I opened it:** Sketchbook closed for the night; a friend said the map looks like a brass-and-glass diorama, and I wanted to see if the art direction holds up.
**What I did:**
- Loading screen ("Securing session" header over "Drawing your map...") → sign-in/founding screen. Named my empire "Brass Meridian", picked the deep purple.
- Read the Sector Contest blurb ("The Emperor has opened a world on the frontier...") and joined.
- Got a "low frame rate, switch to 2D?" prompt — tapped Keep 3D.
- Zoomed in on my Automated Fabrication Complex (gorgeous) and peeked at the Aether menu (Aether Wall).
- Followed the guide: panned, zoomed, Expand To the town Durndelve, read the illustrated "Town Captured" card (Tundra Town), garrisoned it, garrisoned two fish tiles.
- Waystation popped up and activated (+25 Coin, "the waystation's quartermaster handed over a purse of coin").
- Found **Photo Mode** in Settings → Gameplay and took a few compositions.
- Commissioned Hyperfeed Seedstock in the Manifest (10 coin); read AFC Upgrades (Frontier Doctrine, Dwarf Kingdom, Dewildernisation, Mercantile Charter).
- Read Chronicle (Yours / World / Updates), Towns list, Manpower breakdown, minimap with lenses.
- Expanded to a Dock, the lake, western forest; built a Relay Beacon (nice lattice tower that casts a long shadow on the fog).
- Stopped after an accidental minimap jump left me staring at empty fog and a map tap spent manpower without asking.

**Confusion points:**
- Founding screen stacks two headings: "Sign in to your empire / Choose your preferred method" directly above "Found your first standard." Expected one or the other. ~10 s, recovered.
- The town I captured is "Durndelve" but at first the label sat right under my AFC so I thought Durndelve *was* my capital. Only the Expand To card cleared it up. ~30 s.
- Waystation tooltip promises "ONE of four possible rewards" (map reveal, population burst, Manifest unlock, resource slot) — I got +25 Coin, which is none of the four. Rule text and outcome disagree.
- Currency is "Coin" everywhere (HUD, cards, Manifest) but the Towns table column says "Gold/day". Durndelve's card said +6.0 coin/day once garrisoned; Towns table shows 0.0 after garrisoning.
- Durndelve population shown as 17,135 / 10,000,000 on the capture card and in Towns, but 17,135 / 100,000 "Growth to City" on the town panel.
- Chronicle "Last 24 hours" says 0 towns right after I captured and garrisoned one.
- Relay Beacon costs "70 m.p." on the button but the build list says "50 manpower each".
- Manpower gauge shows 2,9xx with "Capacity 1,035" — current far above capacity, and the panel calls it "Full". Didn't understand.
- Tapping a plain tile sometimes silently starts an expansion (manpower drops, orange outline) with no confirm; other taps open a panel. Couldn't predict which.
- A small inland lake is named "SEA — Open sea".
- Minimap lens buttons didn't seem to switch (stayed on Resources); afterwards the camera was in empty fog and the map button disappeared until I tapped my "B" button. Possibly harness lag.

**Almost-quit moments:** Reading the AFC upgrades: "Dwarf Kingdom" sitting next to "Automated Fabrication Complex", "Planetary Defense" and "TITANIUM slot". Dwarves in a sci-fi/steampunk frontier with an Emperor and aether walls — the fiction suddenly felt assembled from three different games. That's one of my quit triggers; the art pulled me back.

**Delights:**
- The Automated Fabrication Complex model: a dark iron octopus/orrery with brass-rimmed pods. It looks properly steampunk at close zoom. Best thing in the game.
- The island as a gold-rimmed diorama slab, with soft drifting cloud shadows over the fog grid.
- Illustrated cards: "Town Captured" (silhouette skyline with a radiant sun) and "Waystation Activated" (lamp-post beacon) — lovely, and the waystation line about the quartermaster is exactly the flavour I want.
- Photo Mode exists and is findable (Settings → Gameplay). Hides the top bar and nav.
- Relay Beacon tower casting a long ghostly shadow across the fog.
- The Resources lens incidentally gives the cleanest view of the land (no wheat badges, no territory tint) — better for screenshots than photo mode.
- Names like Durndelve, Hyperfeed Seedstock, Reclamation Works, Mercantile Charter — evocative.

**Art / fiction notes (worldbuilder log):**
- Mixed styles: detailed metal AFC and textured terrain vs faceted low-poly mountains and blobby low-poly trees; fish are grey plinths with a round fish badge (board-game token) rather than a fishery or boats.
- Fog of war is a flat brown square grid — reads as an empty table, not an unknown planet. There's no sense of the world beyond my slab.
- Photo mode still shows town nameplate, wheat/fish badges, territory tint, selection outlines, and its own "Exit Photo Mode (Esc / Ctrl+P)" pill (keyboard hints on a phone, in a system sans-serif that doesn't match).
- UI typography mixes a serif small-caps display face, a monospace (Dev 0/3, Sector Contest, stats), and a generic sans (Integrity, toast buttons, Skip/Show me) — three voices.
- Green glassy "Territory Claimed" toast is a different visual language from the brass/brown panels, and it pops on every claim, often covering the map and other panels.
- Rules text leaks enum casing: "TITANIUM slot", "FOOD slot", "ONE of four", "--" double hyphens.
- Several icon boxes render empty first (Manifest, Build list) and fill in later.
- No codex / lore / encyclopedia anywhere I could find. The only story is two lines on the Sector Contest screen and one line on the waystation card. AFC upgrades have one flavour line ("Forts pop up overnight and cost a pittance to keep.") under repeated stats.
- Leaderboard player names ("Sam's Little Garden", "Gerald") break immersion, but that's other players, not the game.
- "Tundra Town" checks out — the land around Durndelve is a grey-blue rolling texture, though it reads more like blurry cloud than frozen ground.

**Time to first meaningful action:** ~60 s (founding screen + contest join), ~90 s to first Expand To.
**Tech issues:**
- Final phone size 375x667 (frame 750x1334 verified; it briefly reported 800x600 once during loading, re-applied the size and it held).
- Low-frame-rate prompt offered switching to 2D on first map load — declined (Keep 3D).
- That prompt's title ("...ON THIS DEVICE") was partly hidden behind the HUD.
- Aether menu had no close button; tapping outside didn't close it; Escape did.
- Build overlay had no visible close either; Escape closed it (after a lag).
- Name field: first typed text didn't appear, second typing doubled it ("Brass MeridianBrass Meri") — screen lagging one action behind; possibly harness. Fixed by setting the field directly.
- Camera jumped/zoomed by itself after garrisoning several times.
- Guide jumped from step 4/10 to 10/10 when I tapped the manpower gauge; guide box sits over the map and over panels (e.g., manpower panel).
- Towns table headers overlap ("PopulatioGrowth/min").
- "?" quest bubble with a count badge overlaps the Manifest "Next 10 Coin" line.
- Map nameplate "DURNDELVE 17k" bleeds through the town panel behind the Build header.
- Minimap lens/close taps seemed to land on the minimap and teleport the camera into unexplored fog; the map button then vanished for a while — possibly harness.
- An "Expand To" from an unexplored tile (20 tiles, 220 manpower, ~150 s) didn't seem to take; manpower unchanged.
**Mood:** 6
**Open it again tomorrow?** N — I skip Day 2 anyway, but I'll come back on Day 3: the AFC and the diorama land are beautiful enough to want more screenshots, and I want to see what's past the fog. Whether I stay depends on finding any lore that explains Emperor + aether + dwarves.
