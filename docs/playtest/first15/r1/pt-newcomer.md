# Sam — first 15 minutes (round 1)

**Score: 2/10.** How likely you are to open the game again for a second session, judged as this persona.
I never got past the "pick a name and colour" screen. That's a 2: I'd delete the app tonight. I'd only reinstall if a friend told me it was fixed.

**Minutes played:** about 3 by the wall clock (02:09:26 to 02:12:00). That was roughly 13 tries at "Enter the map" plus one close-and-reopen of the app. On a real phone, opening the colour wheel each time, it would have felt like 5 minutes or more. I stopped because I was stuck on one screen past my 3-minute limit. I never saw the map.
**Phone size used:** 375x667 (frame confirmed 750x1334)

## What I did, minute by minute
- 0:00 Opened the app. A loading card said "Securing session", then "Preparing shaders... Step 4 of 5". It had a nice quote: "The Court forgot us for generations. Now it sends Houses." It looked moody and pretty. I didn't know what "shaders" are, but it went by quickly.
- 0:10 Got "Found your first standard." It said "Choose the name and color other empires will remember." I didn't know what a "standard" is. I guessed a flag. The name box was pre-filled with "House Kesthorne". I typed "Meadowbrook".
- 0:20 There were six colours, and four had a diagonal line through them. I guessed those were taken. I tapped green and then "Enter the map". At the bottom it said: "Too close to Priya's colour. Try: #ff00ff". The Custom swatch had jumped back to orange by itself.
- 0:40 Tapped orange, one of the only two colours offered, and "Enter the map". It said "Too close to House Noname 47's colour."
- 0:55 Opened Custom and chose a teal. The box said "Too close to Niko's colour."
- 1:05 Fine, I chose the #ff00ff the game itself suggested. The box said "Too close to Edvin's colour." So the game's own suggestion is rejected.
- 1:15 White looked OK in the box. I tapped Enter and got "Too close to House Noname 46's colour", and the swatch reset to orange again.
- 1:40 Tried sky blue ("Too close to Rasmus' colour") and lavender ("Too close to Edvin's colour"). Pastel pink showed no warning, so I tapped Enter. I got **"Too close to Meadowbrook's colour."** Meadowbrook is ME. It's blocking me with my own name.
- 2:00 Closed and reopened the app. It still had "Meadowbrook" in the box. Pink + Enter gave "Too close to Meadowbrook's colour" again. Green gave "Priya" again.
- 2:20 Changed my name to "Willowmere" in case the name was the problem. Pink + Enter gave "Too close to Meadowbrook's colour."
- 2:35 Tried pale yellow: "Too close to House Valreach's colour."
- ~3:00 Gave up and quit.

## The moment I was most hooked
The loading card. The parchment-and-gold look and the little "Frontier saying" quotes made me feel I was opening a storybook. I wanted to see the 3D map from the ad. I never got to.

## Where I got confused or stuck (with time lost)
- **Colour picker: the whole session (~3 min, really 5+ on a phone).** Every colour I chose got "Too close to X's colour": both colours that weren't crossed out, the game's own "#ff00ff" suggestion, and my own previous colour.
- "Too close to Meadowbrook's colour" (my own name). I couldn't tell whether a half-made version of me now exists and is blocking me, or whether someone else is called Meadowbrook. Either way it made me feel stupid.
- Two different messages disagreed. The small one under the swatch said nothing or named one person, while the line at the bottom named someone else.
- After each failed "Enter the map" the Custom swatch went back to orange on its own. I couldn't tell which colour it had actually tried.
- Words I didn't know: "standard" (in "Found your first standard"), "Houses", "shaders", "Frontier". Also "#ff00ff". I'm a teacher, not a web designer. That's a code, not a colour.
- Who are Priya, Niko, Edvin, Rasmus, Astrid, House Valreach, and "House Noname 46/47"? I haven't even started and there are crowds of strangers.

## What nearly made me quit
- I actually quit. My rules are "stuck for 3 minutes, quit" and "feeling punished for not knowing something", and this screen hit both.
- Seeing my own nation's name used as the reason I couldn't play.

## Bugs I hit
- **Every colour rejected, including the colours shown as available and the game's own suggested "#ff00ff"** (the custom box says "Too close to Edvin's colour").
- **The game blocks me with my own name.** After I tried pink as "Meadowbrook", every later try (even after a restart and a rename to "Willowmere") said "Too close to Meadowbrook's colour." It looks like a failed attempt still claimed the colour and name.
- Green and orange are shown without a cross-out, but they are rejected when I tap "Enter the map". The "available" swatches aren't really available.
- After each rejection the Custom swatch reverts to orange (#de9535).
- Possibly harness: I set custom colours with the test tool instead of a real iOS colour wheel. The value might not have registered the way a real picker would, so the orange reset and the "Meadowbrook" clash could be partly the tool's fault. Still, the plain swatch taps (green, orange) were real taps and were rejected too.

## The ONE change that would most raise my score
Never let colour choice block entry. If the colour I pick is taken, quietly give me the nearest free one (or show a few swatches that are guaranteed free) and let me onto the map. I can change it later.

## Other changes that would raise it
- Only show swatches that are actually available, and make the suggestion a tappable swatch instead of a "#ff00ff" code.
- Don't count my own earlier attempt as someone else's colour.
- Say "Choose your flag" instead of "Found your first standard".
- Keep the colour I picked after an error instead of snapping back to orange.
- Show one clear error message, not two that disagree.
