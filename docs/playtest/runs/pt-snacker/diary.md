# Aisha — diary

## Day 1 · 15:15 · ~1.5 min

**Why I opened it:** On my break, and a friend said install it. First open.
**What I did:**
- Waited through a blank dark screen, then a "Securing session" spinner, then a "Preparing your banner" spinner
- Picked magenta, tapped "Enter the map"
- Got a "Choose your sector" popup with a paragraph of text. Skipped it and hit the big gold "Join this Sector Contest"
- On the map: tapped a tile next to my little square of land. Nothing seemed to happen
- Tapped the magnifier button. A tile sheet popped up instead, with a big "Expand To" (~23s)
- Tapped Expand To. My land grew a bit and manpower went 2,799 → 2,789
- Tapped "Towns" in the bottom bar. A tile sheet came up instead of Towns. Closed it, tapped Towns again, got another tile sheet
- Tapped Expand To on that one (took two tries, because the sheet grew a line and the button moved). A dotted path appeared, which I guess means it's queued. Then I left
**Confusion points:**
- No hint on the map telling me what to do first. My land is a tiny square covered in even tinier icons. I worked out "tap next to it" by guessing, about 10s stuck.
- Taps felt one step behind. The tile sheet seemed to open for the place I tapped *before*, so tapping a map tile did nothing, then tapping the magnifier opened that tile. Tapping Towns twice opened tile sheets both times, and I never saw the Towns screen. Not recovered; I gave up on Towns. (I took fresh screenshots each time and the frame was right, so this doesn't look like the test harness.)
- The login screen showed "Sign in to your empire", "Choose your preferred method" and "Found your first standard" all stacked together, with a spinner card on top of the form. It looked broken for a second.
- Top numbers: coin 10, food 0, "Integrity 100%". No idea what any of them does, and nothing changed while I played.
**Almost-quit moments:** When Towns kept opening tile sheets instead. Fiddly. One more of those and I'd have closed it.
**Delights:** Watching my land actually grow after Expand To, and the big gold button was easy to hit with my thumb. Expand only took about 23s, so I saw it finish on the same break.
**Time to first meaningful action:** ~25s of game-imposed waiting (about 10s of load and spinners, about 3s after Enter the map, the rest on map/sheet responses). The first Expand went in about 1 minute of wall clock after opening, so it scrapes under my 60s rule.
**Tech issues:** Blank dark screen for about 2–3s before any UI. Double spinner (securing session, then preparing banner) sitting over a half-visible sign-in form. Map taps register late or on the wrong target, and the bottom-bar Towns button acts like a map tap. The tile sheet changes height while it's open (a line is added), which moves the Expand button under my thumb, so one tap seemed lost. No low-FPS / 2D prompt. Viewport 375x667, screenshot frame 750x1334 (no scaling). About 11 taps.
**Mood:** 5
**Open it again tomorrow?** Y, probably once. I want to see if my land grew while I was at work, but if taps keep landing wrong I'm out.

## Day 1 · 17:10 · ~1.5 min

**Why I opened it:** On the bus home, bad signal. I wanted to see if my land grew since my break.
**What I did:**
- Opened it: blank dark screen, then a "Securing session" spinner, then the map. My land is a long strip now (it was a little square), so the queued expand worked
- Tapped a foggy tile just left of my land. A sheet came up straight away with a big "March To"
- Tapped March To. A popup said to tap my own land. Tapped my land and nothing happened, tapped again and a "Commit march" box came up with a slider and three buttons
- Didn't read it, just hit "Go". The map looked the same, but manpower kept going down after that (2,669 → 2,536)
- Tapped Towns. This time it opened. 1 town, gold/day 0.0, growth 0.0
- Tapped Khazhall. A wall of text came up (Fortify, Garrison, Raise Flag...). Backed out with "Map · Esc"
- Back on the map it was zoomed right in on empty fog and I couldn't see my land. The magnifier button zoomed back out, and my land was a bit bigger on the left
- Tapped Manifest and got a mini "Map". Tapped X, it closed a beat late. Coin went 10 → 11. Got off the bus
**Confusion points:**
- "March To" on a fog tile vs. "Expand To" last time. Not sure what the difference is. The "tap your own land" step was a surprise (an extra tap I didn't expect). Stuck about 5s, recovered.
- The first tap on my own land did nothing. The second one opened the march box. Recovered.
- The Commit march box has a slider, Normal/Extra/Double, and a sentence about win chances. Way too much for the bus. I just hit Go and hoped.
- After Go nothing visibly happened, no message or arrow I noticed. Only the manpower falling and the land edge moving later told me it did something.
- Leaving the town screen dropped me into a close-up of empty fog with my land off screen. Lost for about 3s, and the magnifier fixed it.
- In Towns the column headers run together ("PopulationGrowth/min"), and everything was 0.0. Nothing to collect.
- "Manifest" opens a screen called "Map". The name didn't match what I got.
**Almost-quit moments:** The town screen with all the text (Fortify tiers, Palisade 1.35x...). I backed straight out. If that's where the "one thing" lives, it's not for me.
**Delights:** My land had grown a lot while I was away, which is exactly the "tend my garden" feeling. Coin ticked 10 → 11 right before I left. The big gold March To button was easy to hit with my thumb.
**Time to first meaningful action:** about 5s of load (dark screen plus "Securing session"). March committed (Go) about 45s of wall clock after opening, with about 8–10s of that being the game making me wait or re-tap. Under 60s.
**Tech issues:** Load was about 5s, quicker than last time, with no "Preparing your banner" step. On real bad 4G the blank dark screen and the spinner would be the risk. No reconnects seen. Taps still sometimes land a beat late: the first tap on my own land in March mode did nothing, and the Map overlay's X closed only on the next screenshot (possibly harness). Map tap → sheet was instant this time, and Towns worked (both were broken at 15:15). After "Map · Esc" the camera was left zoomed in on fog, away from my land. During load the viewport briefly reported 800x600 and I set it back to the phone size; the final frame was 750x1334 at 375x667 (possibly harness). No low-FPS / 2D prompt. About 11 taps.
**Mood:** 6
**Open it again tomorrow?** Y. My land grows while I'm away and that's the hook. But I still don't know what the "one thing" to do each visit is, and the march box is too much to read.
