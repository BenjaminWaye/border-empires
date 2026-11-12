# Gerald — diary

## Day 1 · 15:39 · 6 min (quit)

**Why I opened it:** Afternoon coffee instead of morning. My nephew said it's "like Risk on your phone", so I'm giving it a go.
**What I did:**
- Loaded the page. It showed a blank dark screen for a few seconds, then "Securing session".
- Typed "Gerald" as my name and picked the blue colour, because blue is safe for my eyes. Tapped "Enter the map".
- A "You're playing on the 2D map" pop-up covered the "Choose your sector" heading. Its × didn't respond to two taps, but it went away on its own later.
- Tapped "Join this Sector Contest". It needed a second tap.
- The map came up. It's flat and top-down: 2D, as it should be on my phone. I tapped my centre tile and a 10-step guide started.
- Guide step 1, "Drag the map": done. "Zoom in and out (scroll or pinch)": nothing I tried zoomed, so I pressed Skip. The first Skip didn't register and the second did.
- Guide step 2, "Tap the marked town and Expand To it". "Show me" eventually moved the map and put a pulsing reddish dashed ring on a hut tile.
- Opened Manifest by accident while trying to get back to the map, then an "Economy" sheet opened that I hadn't asked for. Closed both.
- Tapped the marked hut several times. Then I tapped my own home town and a sand tile on the right edge. Each time the game selected an "Unexplored" fog square well up and to the left of my finger, offering "Expand To — 8/9 expand, 80/90 manpower". Gave up.
**What happened while I was away:** n/a (Day 1)
**Confusion points:**
- **Taps on the map land in the wrong place.** Every tap on the 2D map selected a tile roughly half-way between my finger and the top-left corner of the screen: home town → a fog square up-left, right-edge sand tile → a fog square mid-left. I expected the tile under my finger. I was stuck for about 5 minutes and did not recover. This alone made the tutorial impossible.
- Guide step "Zoom in and out (scroll or pinch)" couldn't be finished. Nothing zoomed, and I couldn't move on until I found Skip.
- "Show me" gave no clear hint the first time. The second time it moved the map and marked the hut, but the marker is a thin reddish dashed outline on a pale green wash. I could only find it by the dashes.
- Which land is mine? My land is a grey block with a thin pale-blue rim. I picked blue, but almost none of my territory looks blue: only the centre tile and the rim do.
- The guide box sits on top of every screen. On Manifest it covered the top half of the list.
- The Manifest is full of names that mean nothing to me ("Hyperfeed Seedstock Consignment", "Reserve Custody Cadre", "Industrial Tooling", "AFC"). Its legend uses green for "Commissioned" next to dark brown for "Locked".
**Almost-quit moments:** About 3 minutes in, when the zoom step wouldn't finish. Then I did quit about 6 minutes in, because every tap on the map picked a square I hadn't touched. Not being able to hit what I aim at is my quit trigger.
**Delights:** The setup screen is clear and the main headings use big, readable serif type. The colour picker has a proper blue. The island looked handsome and tidy, like a proper surveyor's map, and there were no real red-vs-green ownership colours on it so far.
**Time to first meaningful action:** Never. I never claimed or built anything. My last attempt to tap a tile was about 6 minutes after loading.
**Tech issues:**
- Map taps were offset toward the top-left at about half the distance from the corner. This is reproducible: three different tiles each mapped to roughly (x/2, y/2). Tester note: this was in the browser's mobile emulation at devicePixelRatio 2, so the 2D renderer's hit-testing may not account for DPR. It needs checking on a real phone.
- The 2D pop-up's × didn't respond. Several buttons needed a second tap.
- The screen redrew late, a few seconds behind my taps. Tester note: the browser pane was hidden for most of the session, which throttles drawing, so don't count this as game lag.
- Small text: the 2D pop-up body, the bottom nav labels (Manifest/Towns/AFC…), the "Dev 0/3" chip, the monospace "OPEN" / "Commissioned / Available / Locked" labels, "(285, 196)" coordinates and the "Unexplored — terrain unknown" chip. The chip also overlaps the "UNEXPLORED" heading.
- Console showed 4× net::ERR_CONNECTION_REFUSED.
- Colour check: the guide's target marker (reddish dashed outline on a pale-green highlighted area) relies on red-vs-green, and so does the Manifest legend (green "Commissioned" vs dark "Locked"). Territory ownership didn't rely on red/green, but my own blue barely shows on my land.
**Mood:** 2
**Open it again tomorrow?** N, unless someone tells me the tapping is fixed. A strategy game where I can't put my finger on my own land isn't one I can play.
