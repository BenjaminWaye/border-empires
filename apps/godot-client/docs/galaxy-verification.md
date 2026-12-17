# Galaxy screens: what to check on staging

The galaxy screens (map ids **O21** and **O22** in `web-ui-map.md`) only appear
for an account that holds a Planet, an Outpost or a stipend. No such account
can exist on a local server, so none of this has been seen with real data.
This is the list to walk through once, on staging, with a real account.

**Setup.** Sign in to the same staging account in the web client and in the
Godot client, at the same window size. Do every line twice: desktop
(1600x900) and phone (420x900). Tick a line only when layout, order, labels,
wording, colours, sizes and icons match the web.

Accounts needed:

- **A**: holds at least one Planet and is a Duke (has systems, a Court offer, at least one rival).
- **B**: holds only an Outpost or a stipend (no Planet).
- **C**: holds nothing.

## Who sees what (gating)

- [ ] C: no ✦ button, no ✧ button, anywhere. Same on the web.
- [ ] B: ✧ button present, no ✦ button.
- [ ] A: ✦ button present, ✧ button absent.
- [ ] Local dev player (`--live --token=player-1`): neither button.
- [ ] A: the Sector number line in the HUD matches the web.

## O21: ✧ Galaxy overlay (account B)

- [ ] ✧ button: place, size, colour.
- [ ] Opened: title, the list of holdings, each row's name, tier, Stability and specialization.
- [ ] Pressing a holding: the detail shown, and the way back.
- [ ] Stipend line, if the account has one.
- [ ] Empty and loading states (open it right after sign-in).
- [ ] Close button and Esc.

## O22: Space View (account A)

### Entering

- [ ] ✦ button place on desktop; on phone it sits bottom right in the game and moves to the top right corner inside Space View.
- [ ] Inside Space View the button reads ⌂ and returns to the Sector.
- [ ] First visit: "Voyager's Briefing: The Galactic Frontier" card. Six sections, their icons and wording, "Chart a course →". Dismissed by the button and by pressing outside.
- [ ] First visit, Planet not yet named: "NAME YOUR WORLD" on parchment. Field, hint, button, the error for a refused name.
- [ ] After naming (or if already named): the welcome letter on parchment. Flourishes, wording, Sector number, button.
- [ ] Letter taller than the window: its bottom edge fades while there is more to scroll.
- [ ] Neither card comes back on the second visit, on the same device.
- [ ] Neither card comes back on the *other* client after being dismissed in one (dismiss on web, open Godot; and the reverse, on a second account or after 30 days).

### The 3D galaxy

- [ ] Sky: dark blue-black, violet toward the bottom, stars.
- [ ] Each listed Planet and Outpost is one system, in the same place as on the web (compare three or four by eye from the starting view).
- [ ] Colours and sizes: own (bright blue, largest), contested (orange with a pulsing ring), others' (grey), frontier (dark, small), uncharted (darkest, smallest, no sun, no bodies).
- [ ] Sun and the small orbiting bodies of a charted system: count and colours match the web for the same system.
- [ ] Glow around planets and the overall bloom: about as strong as the web.
- [ ] Drag turns the view; wheel and pinch zoom; it cannot go closer than the web allows or further than the web allows.
- [ ] Pressing a system: the camera flies in (under a second), and the top bar button now reads "Galaxy View".
- [ ] Pressing an own system: the cards turn to that system; no side panel opens.
- [ ] Pressing someone else's system: the target panel opens with "Held by …" or the state line.
- [ ] Pressing empty space while focused: the camera pulls back and the button reads "Galaxy Map".
- [ ] A system hit recently: grey smoke and an ember over it; its target panel adds the "Smoking: …" sentence.
- [ ] A system with something building: a gold ring turning around the planet; the body being built on has a pulsing gold ring; a body with a base or development has a steady gold ring; a developed body glows brighter.
- [ ] A system one of your Probes orbits: a small pale blue dot circling it.
- [ ] A system with a fleet inbound: a red pulsing ring.
- [ ] A raid or fleet in flight: small ships moving from origin to target, pointing the way they travel. Hull shapes and colours match (Scout blue, Raider orange, Battleline grey, Dreadnought red, Tanker green).
- [ ] Fleets and red rings update within about 20 seconds of a change.

### Galaxy Map (the flat map)

- [ ] Top bar button "Galaxy Map" opens the flat map; the button then reads "Galaxy View".
- [ ] Zooming the 3D view far out opens the same flat map.
- [ ] Flat map: Court at the centre, systems, lanes, territory tints, names, own-system marks, Probe marks, raid lines, smoke and build arcs. All in the same places as the web.
- [ ] Wheel and pinch zoom toward the pointer; drag pans; it stops at the same limits.
- [ ] "Galaxy View" button at the bottom centre (above the bottom bar on phone) returns to the 3D view.
- [ ] Pressing a system on the flat map closes it, flies the 3D camera to that system and opens its cards or target panel.
- [ ] Pressing the Court on the flat map opens the Court tab.

### Chrome

- [ ] Desktop top bar: Galaxy Map, Senate, Court, Log, Settings. Order, sizes, colours.
- [ ] Phone: no top bar; the same five in a bottom bar, 68px tall.
- [ ] Court shows a red dot when an offer is pending or a decree is ready.
- [ ] A side panel closes by its × button, by pressing outside it, and by Esc. × sits left of the panel on desktop, above its right corner on phone.

### Action cards

- [ ] Top bar of the cards: Domain race bar, Court, Influence and Production chips. Figures match the web.
- [ ] Pressing the race bar opens Standings; rows, ranks, "You", Close.
- [ ] System tabs under the bar; the chosen one is marked; pressing one flies the camera there.
- [ ] Body chips of the chosen system (base, developed, building).
- [ ] "Hit" strip when the system was hit.
- [ ] Galaxy stop: decree cards. System stop: order cards. Same cards, same order, same wording, costs, chips and icons.
- [ ] An urgent card is red-edged and sits 10px higher.
- [ ] A free card has a dashed edge.
- [ ] A card that cannot be played is dimmed and says why.
- [ ] More cards than fit: the right edge fades, and the row scrolls.
- [ ] Playing a card: nothing changes until the server answers; then the hand moves on as on the web. A refusal shows the red message strip.
- [ ] "N systems have an order ready" / next-system button.
- [ ] Cancel a build: confirm step, then the slot frees.

### Duke panel

- [ ] System tab (via an own system with cards off is not reachable on native; check via Court/Log only if the web shows it).
- [ ] Target tab: title, state line, Probe, Raid and Declare actions, their costs and blocked reasons.
- [ ] Court tab: Court strength, offer state, wager row and preview line, "Move against the Court", lock countdown.
- [ ] Log tab: digest lines, ages, intel list.
- [ ] Each refusal message from the server reads the same as the web.

### Senate

- [ ] Open and close from the Senate button.
- [ ] Proposal list: type, target, weight bar, quorum, time left, vote buttons, "voted" state.
- [ ] Raise a proposal: type and target pickers, the button, the result line.
- [ ] Empty state.

### Settings

- [ ] Settings opens a panel inside Space View (top right on desktop, above the bottom bar on phone); Space View stays open behind it.
- [ ] Hub rows, then Account, Gameplay, Diagnostics & Support, Credits (and Admin for an admin). "‹ Back" returns to the hub.
- [ ] Toggles change and stay changed after closing and reopening.

## Not built, on purpose

- Sector Map and hosted sectors (✧ "Sectors"): staging web only, off in native. The map says "Do not port now".
