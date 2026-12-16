# Concordance relic installations

Status: canonical gameplay reference for newly seeded worlds

Relics are surviving fixed Concordance installations. Their common weathered
space-age ziggurat is an access building, not the complete installation.
A planet normally selects seven different families from nine using its seed.
Each family occurs at most once. Maps smaller than 1,400 tiles reduce this to
`max(1, floor(area / 200))`; placement can still omit a site when no vacant land
satisfies spacing. Preferred biomes are attempted first, with vacant-land
fallback. Sites avoid docks, towns, resource clusters and each other.

Seven of nine produces 36 possible family sets. Planet identity also varies
through terrain, placement, reclamation allocations and the history of captured
and depleted sites. Family sets can recur across a catalogue of 100+ planets.

The installation and its eight neighbors are one super tile: all nine share
the center's owner and ownership state, and an attack, expand or garrison
aimed at any of them acts on the center (its defenses and combat lock), so the
site is won, garrisoned and lost as a whole. Towns, docks and non-land tiles
left in an older footprint keep their own ownership. New buildings cannot be
placed on the center or any of its eight neighbors. Garrisoning
(SETTLED ownership) activates a surviving installation. Frontier ownership does
not activate it. A banner shows the owner independently of the ground tint.

| Installation | Effect while held and garrisoned |
|---|---|
| Reclamation Works | Allocate one already-revealed strategic resource, weighted toward shortage. +4 Titanium, +2 Crystal or +1 Umbrite capacity. The allocation belongs to the site; a subsequent owner must reveal that resource to benefit. An installation captured before any eligible reveal waits for a resource reveal. |
| Antimatter Drive Works | Dock income ×2. Dock-launched attacks gain ×1.15 strength and take 25% less time, subject to the normal minimum resolve time. |
| Ancillary Vault | First garrison recovers 2,000 manpower from a single reserve, held above the ordinary cap until spent. No recurring cap increase. Recovered bodies remain with the recipient after capture. |
| Combat-Suit Factory | Next 100 accepted ATTACK deployments gain ×1.5 strength. Each launch consumes one reserve; rejected commands do not. |
| Ancient Field Generator | Garrisoned owned land within wrapped Manhattan radius 6 receives ×1.5 defense, for 30 accepted defensive engagements. This consumes field cells and is separate from AFC Bastion wards and Aether Tower protection. |
| Fabrication Coordinator | +1 simultaneous Development project. No Manifest discount. Losing the site does not cancel projects already underway. |
| Nanofabricator Reserve | Five successful rush purchases receive up to 40 Coin subsidy each. No daily reset. A zero-price base purchase consumes no dose. |
| Concordance Resonator | Acts as an Aether Tower with 50-tile casting reach and no Crystal-slot demand. Normal vision and protection radii remain independent. |
| Subsurface Survey Array | Show strategic resource signatures within wrapped Manhattan radius 12, including unexplored ground, for resource types already revealed by the holder. No terrain, ownership or army intelligence. |

Reserves are stored on the site, survive recovery/restart and owner changes,
and never refill through recapture. Battle results and their modifiers are
fixed at launch, so the final spent charge still benefits its committed battle.

A dormant installation is sealed and unlit. An operating installation has muted
interior lighting. A depleted ruin remains selectable and capturable, retaining
its House banner but losing its operating lights. Both renderers show a crossed
empty-cell symbol and the tile information/dialog says **Depleted**.

**Garrisoning a captured relic.** A captured relic lands as its captor's
FRONTIER and stays dormant until garrisoned. A garrisoned relic makes its own
reach at dock radius (`DOCK_REACH_RADIUS`, 1): exactly its footprint, which stays
the holder's reach even inside a rival's live reach. Like a
town or dock it can be garrisoned outside the holder's reach (owner rule
2026-12-15, `settleIgnoresReach`). Auto-garrison takes an AI House's live
captured relic, in reach or not, which is how AI Houses operate theirs; humans
garrison relics by hand. The relic card (on capture and from the tile menu's
View relic installation) offers **Garrison now** when a garrison could start and
says when one is on its way (`relic-capture-garrison.ts`).

**Aether wake.** While an installation is garrisoned (SETTLED) and not
depleted, it gives off an aether wake every other House sees, through fog and
unexplored ground: a named plate on the site on both map renderers
("Concordance relic", the operating House, in that House's colour). While
sites are off screen, one icon-only tab on the screen edge (arrow and badge)
points at the closest one the player has not yet brought on screen; its card
gives the distance from the view. A site brought on screen loses its tab for
good (remembered per House and site) and the next closest gets it; the tab
moves to another site only when that one is clearly closer (`pickEdgeTab`) and the
plate's badge on the minimap when the site is inside the minimap's frame.
A transponder in signal range shows a "Relic signal" plate instead. Tapping a
plate, or the site's tile, opens the site's card (Show, Send scout, and a "?" that explains what a
relic is) rather
than a scout flight plan (`relic-site-plates.ts`); while scout waypoints or a
march point are being picked, the tap is that pick instead. The wake carries the location and the operating
House only, never the installation type or reserves (`kind: "WAKE"` relic map
hint, `relicWakeOwner` in `runtime-relic-map-hints.ts`), though a wake that
ends while the same House still holds the site shows the relic is spent. It
replaces that House's anonymous transponder signal for the site. The operator
sees no wake of its own. A relic held only as frontier, unowned or depleted
gives none. Both renderers use the same owner colour (the map overlay colour,
so the Diplomacy view recolours it). When a relic starts, stops or changes
hands operating, every online human House is sent a fresh `PLAYER_UPDATE`
with its hints on the runtime's scheduler, outside the command turn, once per
burst of changes (`relic-wake-broadcast.ts`); offline Houses get theirs on
connect, and seeding at boot sends nothing.
The first time a client sees a given House operating a given site it posts
one alert naming the House and the coordinates, with Show to centre the map
(`relic-wake-notice.ts`; remembered in local storage so reloads do not repeat
it). The minimap badges only relics inside its frame; it draws no edge arrows,
and a press on it always pans to the pressed place.

A maintenance transponder identifies a relic's location once a House has a
garrison within 12 tiles. Its "Relic signal" plate can appear through unexplored
ground and is marked on the minimap while inside its frame. The signal discloses no installation type,
owner or current reserve. A remembered depleted site suppresses its plate and
uses a crossed minimap marker. Known ruins remain marked after leaving proximity range. Both renderers retain
a sealed ruin in remembered terrain, using the last observed banner and reserve.
Hidden capture or reserve changes do not update that remembered state. Survey signatures use separate resource markers and
vanish when their source is no longer held and garrisoned.

First capture by a player opens a painted installation reveal; subsequent
recaptures use a small notice. “View relic installation” in the tile overview
reopens the full details. Artwork illustrates machinery rather than its exact
live condition; authoritative status and reserves are in the accompanying copy.

Compatibility: only new worldgen emits `relicVersion: 1`. Existing unversioned
wonders retain their original effects and overlays. No live-world regeneration
or implicit save migration occurs. Legacy rules are retained in
[natural-wonders-design.md](natural-wonders-design.md).

Implementation: [shared catalogue and lifecycle](../packages/shared/src/relics/relic-state.ts),
[simulation effects](../apps/simulation/src/runtime-relics.ts),
[world selection](../packages/game-domain/src/server-worldgen-natural-wonders.ts),
[map hint projection](../apps/simulation/src/runtime-relic-map-hints.ts),
[shared capture dialog](../packages/client/src/client-relic-dialog/relic-capture-dialog.ts).

Repair costs, activation encounters and random breakdowns are retained future
ideas. They are not part of these rules. Numerical values are initial balance
defaults; their fictional meaning is established in the [world bible](lore/galactic-lore.md#surviving-relic-installations).
