# Open artillery siege models

Status: implementation reference

Owner direction, 2026-12-12: use **A — Open Artillery** from the
[concept sheet](design/structures/siege-artillery-concepts.png), with a distinct,
more impressive Siege Tower rather than the battery's gun on taller supports.

## Current silhouettes

- **Siege Battery:** a conventional square-bore siege cannon in an exposed
  recoil cradle between two low armoured wings. A rear service annex carries
  a small animated targeting head. The gun and wings traverse together while
  the marble foundation stays planted. There is no tank chassis or tall pedestal.
- **Siege Tower:** tall, heavy twin piers, a broad bridge and a large elevated
  split-rail beam accelerator. The forked muzzle, captive cyan energy channel,
  enclosed rear chamber and armoured side feeds give it a different weapon
  silhouette from the battery. Native targeting aims the weapon through its
  supported saddle; structure rotation also turns the piers. The central opening
  stays clear. Its parked weapon points forward rather than down through the bridge.
- **Umbrite Rig:** the disconnected inspection tray and its three samples have
  been removed, leaving open paving in front of the drill. Its gantry, continuous
  auger, receiver vessels and plumbing remain. The rig is live artwork for Umbrite fields processed by town refineries; it is not a separately buildable structure.
- **Dread Tower:** retains the preceding reactor-and-containment-ring model.

These are architectural expressions of existing offensive roles, not new
weapons, capabilities or balance rules. Costs, resource requirements, progression,
combat strength, reach and abilities are unchanged. Lore reviewed; no canon change.

## Production sources and renderer parity

`client-siege-models/open-artillery-models.ts` owns the shared foundation,
architecture, trunnion saddle and the two distinct weapon models. The existing
marble, vertex-colour, machined-metal and shadow materials are reused.
`open-artillery-overlay.ts` batches foundation, frame, saddle, weapon and targeting
head into material layers, with independent transforms and per-instance frozen
states. Capacity is bounded by the caller's tile limit. Only changed components
upload their instance matrices; animating the targeting head does not reupload
static foundations or architecture.

`client-map-3d-siege-machine-overlay.ts` retains the battery's public API and
world-tile facing. `client-map-3d-siege-tower-overlay.ts` retains native battle
lookup, wrapped aim, per-tower beam fading, both rotation modes and frozen
construction/fog instances. Gun, muzzle and saddle share a trunnion pivot.

A structure fires when an attack in its range is launched, not when the result
lands (2026-12-15): `fireSiegeForLaunchedAttacks`
(`client-battle-overlay/client-siege-live-attacks.ts`) runs each frame in both
renderers before the firing queue drains, and fires the attacker's nearest
active, non-dormant engine within its tier's range (`siegeRangeRadius`: 5, 6
or 7) once for each live ATTACK it sees (the player's own attack once the
server has accepted it, their flags' attacks, and attacks incoming on their
tiles, once any march has arrived). Each attack is fired once by a stable id, so
a moved resolve time does not fire it again. Undefended FRONTIER targets count
too; the sim sends no battle broadcast for those. The resolution broadcast fires
an engine only when no launch already fired one for that target and attacker
(bystanders). In true-3D, a Siege or Dread Tower aims its beam at its owner's
live attack in range for the whole countdown (`siegeTowerBattleTargetFor`); the
2D canvas has no tower beam, so there it only turns and fires at launch. The old sky "opening lance" flash on the
target tile was removed; the engine's own shot replaces it.

**Always-on range outline (2026-12-15, owner ask).** The player's own siege
range is always marked: the union of each active, non-dormant engine's
per-tier range square (5/6/7) (`ownSiegeRangeField`, `client-siege-range/client-siege-range.ts`),
outlined with a thin dashed ember line and open arrowheads every third tile
pointing outward. There is no fill, so it stays subtle and reads as attack
range, unlike the Aether shield's solid strip and glow. 2D: `drawSiegeRangeTile2D`
through `drawTileFeatureOverlays2D`. 3D: `client-map-3d-siege-range-overlay.ts`,
fed from the main 3D tile pass before the fog, sea and mountain skips, so the
line stays continuous across fogged and sea tiles.

When a structure fires on a battle (client-visual only), the model reacts in
both renderers: the battery's gun slides back through its fixed recoil
cylinders and springs forward; the Siege Tower's channel surges with packets
racing to the fork, flares, and the accelerator kicks up on its trunnion; the
Dread core swells while its rings spin up, then flares and spins down. The
firing moment is read from `state.siegeAimOverrides` (no new state) and every
curve lives in `client-siege-fire-animation/siege-fire-curves.ts`; only firing
instances are rewritten. The 2D sprites kick and flash from the same curves.

The 2D canvas path uses production mesh projections, with distinct tier sprites
and exact menu crops. After model changes run
`node scripts/generate-siege-installation-icons.mjs`; the export also refreshes
all three retained rig sprites. Versioned menu and map URLs invalidate older art.

Review the tower against the battery in **Map / Structures / Siege Installations / Tower Review**.
The full **Map / Structures / Siege Installations / Identity Review** and
**Map / Structures / Umbrite Rig** stories are also available. Tests cover central openings,
tray removal, the recessed bores, downward firing clearance, native battle effects,
freeze/clear/rebuild/disposal, material ownership, bounded geometry and exact
2D export agreement. Complete opaque siege models stay under 9,000 triangles
and 40 draws; merged architecture stays under 6,000 triangles.
