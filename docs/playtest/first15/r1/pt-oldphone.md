# Gerald — first 15 minutes (round 1)

**Score: 2/10.** I never got onto the map. Every colour I tried was refused, so the "game" was one setup form that wouldn't let me in. I'd uninstall.

**Minutes played:** About 1.5 by the wall clock (02:25:08 to 02:26:35). It felt like about 6 minutes at my slow, careful tapping pace. I stopped because I could not get past "Found your first standard": eight colours in a row were rejected with "Too close to …'s colour."
**Phone size used:** 375x667 (frame confirmed 750x1334 on the first screenshot, unchanged throughout)

## What I did, minute by minute
- 0:00 Opened the link with `?renderer=2d`. The first load showed a "Downloading your world… 224 KB of 229 KB received" card, then "Securing session / Checking your saved session… (1s elapsed)" with a quote, "The Bleed does not hate you." Big, readable serif text. Fine so far. I never reached a map, so I can't confirm the map looks 2D.
- 0:10 "FOUND YOUR FIRST STANDARD." Name box pre-filled "House Thornreach". I changed it to "Surveyors Reach". The "NATION COLOR" grid has six swatches: green, orange, navy, brick red, purple, maroon. Four have a black diagonal slash and two (green, orange) don't. Nothing on screen says what the slash means. I guessed "taken".
- 0:15 Picked orange (it's the one I can see best with my red-green eyes) and tapped "Enter the map". A pink line at the bottom said "Too close to House Noname 47's colour. Try: #ff00ff". The selection jumped back to a cyan "Custom" box I never chose.
- 0:25 Tapped orange again in case I'd fumbled it. Same rejection, and it reset to cyan again.
- 0:35 Tried green, the only other unslashed swatch: "Too close to Priya's colour. Try: #ff00ff".
- 0:45 Left the custom cyan as it was: "Too close to Rowan's colour."
- 0:55 Did what it told me and set the custom colour to #ff00ff (the native colour picker didn't draw in the test browser, so I entered the value into the custom colour field directly; *possibly harness* for the picker only). Before I even tapped Enter, a line inside the colour box said "Too close to Edvin's colour." **The game's own suggestion was refused.** "Enter the map" did nothing.
- 1:05 Pale yellow #ffff66: "Too close to House Noname 44's colour." Pure white #ffffff: "Too close to House Noname 46's colour."
- 1:15 Closed and reopened the page. My name had been kept, which was nice. Tried pink #ff99cc: "Too close to Meadowbrook's colour."
- 1:25 Dark ochre #7a5c00: "Too close to Maren's colour." That's eight colours. I gave up.

## The moment I was most hooked
The loading card. Large serif text, a progress bar with real numbers ("224 KB of 229 KB"), and a moody quote. It promised a slow, thoughtful game, which is what I want. Nothing after that hooked me, because nothing after that let me in.

## Where I got confused or stuck (with time lost)
- What the black slash on four swatches means. No label, and there's no hover on a phone. (~10 s)
- Why the two *unslashed* swatches, which look available, were refused anyway. If they're taken, don't offer them. (~30 s)
- Why my selection kept snapping back to a cyan "Custom" I never picked. After each rejection I couldn't tell what colour was actually selected. (~20 s)
- The suggested "Try: #ff00ff" is a hex code. I don't know hex codes, and when I used it, it was rejected too. (~20 s)
- Every rejection named a different house (Noname 47, Priya, Rowan, Edvin, Noname 44, Noname 46, Meadowbrook, Maren). It felt like there's no colour left anywhere. All of it was dead time: I spent the whole session on this one form.

## What nearly made me quit
- Nothing "nearly" happened: I did quit. I couldn't start the game. Even white and the game's own suggestion were refused.
- The rejection message is pink-red text on dark brown at the very bottom of the card, well below the button I'd just tapped. With my eyes and red-green colour blindness it doesn't stand out as an error. I only found it by looking all over the screen.

## Bugs I hit
- **Colour picker has no accepted colour.** The suggested colour (#ff00ff) is itself flagged "Too close to Edvin's colour." There is no way into the game. Eight tries across swatches and custom values, before and after a reload.
- **Unslashed swatches (green, orange) look available but are rejected on submit.**
- **After a rejected submit, the selection silently resets to custom cyan #35ded3.** My choice is lost and the screen no longer shows what is selected.
- Tapping "Enter the map" while the inline "Too close to …" warning shows does nothing, with no feedback that the tap registered.
- Native colour picker didn't open visibly when I tapped the Custom box. *Possibly harness.*

## The ONE change that would most raise my score
Never block entry on colour. Only offer colours that are actually free, and make the suggested colour one that will definitely be accepted (or just auto-assign one with a "change later" option). Let me onto the map.

## Other changes that would raise it
- Explain the slashed swatches with visible words ("Taken"), not a hover tooltip.
- Show the rejection message right next to the "Enter the map" button, in bold with an icon, not in pink at the bottom edge. Colour alone doesn't carry meaning for me.
- Don't reset my selection after an error. Keep what I picked so I can see what was refused.
- Don't speak hex codes to players. Show a swatch I can tap.
- I can't judge map readability, red/green owner colours, lag or pace: I never saw the map.
