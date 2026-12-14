# Construction animation — implementation plan

Status: implemented for economic structures (see "Implementation status");
archive this file once the follow-ups below are either done or dropped. The
canonical rules now live in `docs/game-mechanics.md` §5.

## Goal

Structures took roughly 1 hour to many hours to build when this was written
(`structureBuildDurationMs`: manpower cost × 36 s; since 2026-10-10 it is × 1 s,
so builds now take about 1–20 minutes). A smooth "rising" animation would look frozen at that
scale, so construction is shown as **discrete build phases** plus **ambient life**
at the site, tied to the existing lore: every structure is fabricated by the AFC
and assembled on site by ancillaries (bodies run by one AI).

## Design

- **Phases.** A build is split into 4 phases (foundation → frame → cladding →
  fit-out). Progress `p = (now - startedAt) / (completesAt - startedAt)`.
  Phase `k = floor(p * 4)`; the structure's pieces appear bottom-up, one height
  band per phase. A phase changes every 15–90+ minutes, so the world only needs
  to be re-laid-out when a boundary passes, not per frame.
- **Parts stack.** Fabricated materials sit beside the site as crates. A full
  stack is delivered at each phase start and one crate disappears per step as the
  ancillaries consume it (steps are derived from the clock every frame).
- **Scaffolding.** Corner posts + a bar at the current cut height mark the
  finished footprint while the structure is incomplete.
- **Ancillary crew.** The same black pinprick figures as the garrison overlay, at the
  same size and with the same random pause-and-walk wander (the wander lives in
  `client-ancillary-wander/`, three-free, so 2D uses it too). Crew size comes from
  manpower committed (about 1 figure per 12.5 manpower, 4 to 12, like the garrison
  swarm). They wander on the wall clock, and a stalled build (paused under attack,
  or past `completesAt` but still `under_construction`) stops that clock at the
  moment it stalled, so they freeze exactly where they were standing. (An earlier version scaled them up 2.4x and walked
  them in lockstep between the stack and the structure; players expected the garrison
  look, so that was dropped.)
- **Removal** (`removing`) plays the same phases backwards.
- **Supply pods** (build phase change): when an on-screen site enters a new phase, the
  owner's AFC fabricates the next batch of parts and its courier drone flies them to the
  site's parts stack. Beats (timeline in `client-map-3d-construction-pod-flight.ts`): the drone
  spools up on the AFC's crown and drops its winch line into the glass chamber while the AFC
  prints the pod; the winch draws the pod up out of the crown; the drone flies a banked
  low-altitude arc like a quadcopter (tips into the trip, tips back to brake) with the pod
  swinging on its line; it hovers over the stack (landing light, rotor-wash dust swirl) and
  winches the pod down; the line lets go, the drone turns for home and docks in the crown, and
  the pod folds open and collapses, leaving the crates. The stack stays empty while its pod is
  on the way, so a delivery must land within a quarter of its phase: a trip that would take
  longer (a distant AFC on a short build) is flown faster (`podTransitBudgetMs`); otherwise the
  trip time grows with distance. All deliveries share one fixed set of instanced meshes
  (`client-map-3d-construction-pod-assets.ts`), so their count does not add draw calls.
  Drone drawing: `client-map-3d-construction-drone-draw.ts`.
  Cosmetic only: the server does not track which AFC "made" the parts. Pods are not shown
  for removal.

## Data change

`startedAt` (ms) is stamped next to `completesAt` on `fort`, `observatory`,
`siegeBattery` and `economicStructure` records at build/removal start, and is
dropped wherever `completesAt` is dropped (completion, capture, cancel). The
client previously guessed total duration from flat per-type constants, which is
wrong for forts/siege camps/tier upgrades/relay-beacon discounts. Records
without `startedAt` (builds in flight when this ships) fall back to the old
estimate. Structures cross the wire as opaque JSON, so no protocol change.

## Renderer parity

| Renderer | Coverage |
|---|---|
| True 3D | Phase gating for shared-builder structures (economic, late-game, civic, infrastructure, industrial, manpower, part-structures); scaffolding, crates, crew, pods. Structures with dedicated 3D branches (Observatory/Aether Tower, forts, siege camps, Umbrite rig/factory, Trade Nexus, Relay Beacon) keep rendering fully built — listed as follow-up. |
| 2D canvas | Stepped bottom-up fill + dashed outline of the unbuilt part, crew dots at the site edge, same phase maths. Covers every structure drawn through the 2D structure overlay. |

## Work breakdown

1. **Server `startedAt`** — stamp/strip; regression tests.
2. **Client model** (`client-construction-phase`) — pure phase/crate/crew maths +
   next-boundary time; unit tests including the missing-`startedAt` fallback.
3. **Builder phase gating (3D)** — builder learns a per-instance height gate;
   per-kind structure height measured from geometry bounds; scaffolding + crate
   slots; rebuild trigger when a boundary passes.
4. **Ancillary figures** — extract hash/wander/figure assets out of the garrison
   overlay (also brings that file back under the 500-line limit); crew layer.
5. **2D** — stepped fill, dashed outline, crew dots.
6. **Supply pods** — phase-transition detection on rebuild, pod FX layer.
7. **Storybook story** — scrub a multi-hour build at speed.
8. **Changelog + docs** — `CLIENT_CHANGELOG_ENTRIES` entry, `game-mechanics.md`.

## Risks

- Phase gating at `addPiece` skips pieces; verified no family uses the returned
  instance index of a gated piece for animation (mintworks wraps `addPiece` but
  ignores the return value).
- `client-map-3d.ts` is far over the 500-line limit: all additions there must be
  paid for by extraction in the same branch.
- Crew update runs every frame: capped to a fixed number of visible sites and
  figures, hidden when zoomed far out.

## Implementation status

Built: `startedAt` on the wire; the phase model
(`client-construction-phase/`); 3D builder gate + measured heights, scaffolding,
crates, crew and pods (`client-map-3d-construction/`, wired in
`client-map-3d-structure-overlay.ts`); the 2D renderer
(`client-construction-2d/`, called through the shared
`client-resource-overlay-2d/` helper); Storybook stories
(`3D Library/ConstructionSite`: Phases, Scrub, Canvas2D, Removal).

Notes on what shipped (several design points above were settled during implementation):

- **Crates and crew animate per frame** from the construction window instead of
  forcing a terrain rebuild per crate step; only the four phase boundaries
  trigger a rebuild (`constructionBoundaryPassed`).
- **Pods fly from the owner's AFC** (see "Revision: AFC pods" below; an earlier version
  dropped them from orbit, which was wrong). They fire on build phase changes seen
  between rebuilds, never on first sight or reconnect, and not for removal.
- **No dedicated "finish" beat** and no stall pose beyond the crew freezing and
  stooping; the structure simply switches to its normal active rendering.

Not covered (still render fully built while under construction in 3D; the 2D
renderer draws them as before): Observatory/Aether Tower, forts, siege camps,
Umbrite rig/factory, Trade Nexus and Relay Beacons, i.e. every structure with a
dedicated 3D branch. Each needs its own gate and a stack/crew placement that
fits its footprint.

Known approximations: gating treats tilted and thin pieces as whole boxes (tall upright pieces grow; see "Revision" below); 2D clips the sprite's full bounds
bottom-up rather than the structure's own silhouette; in-flight pods keep their
scene position if a rebuild re-anchors the scene mid-flight (under 1 s).

## Follow-up 1: Relay Beacon (3D + 2D)

Why first: beacons are placed constantly during expansion, and (from the sixth
on) take hours, but they were the most visible structure still showing fully
built. They have their own 3D overlay (`client-map-3d-relay-beacon-overlay.ts`,
its own piece placer and an animated mirror array) and are routed through
`client-map-3d-fortification-instances.ts`, so the shared builder gate does not
reach them.

Findings that shape the work:

- The first 5 beacons are placed instantly (`relayBeaconBuildDurationMs` = 0, so
  `completesAt === startedAt`). The model must treat a zero-length window as "no
  construction", or every instant beacon would flash a frozen crew.
- `rebuildStartAt` in `client-map-3d.ts` is `performance.now()`, not wall clock;
  the site lookup must use `Date.now()`.
- The beacon is a slender lattice tower (about 1.7 tall). Whole-piece gating
  would show the full-height legs and column in phase 1, so tall pieces (legs,
  column, pipes, spindle) are truncated to the current cut instead and grow.
- The mirror array animates by slot index (`i * perBeacon + slotIndex`); gated
  pieces must still occupy their slots (zero scale) or indices desync.
- The overlay file is 497 lines: extract before adding.

Steps:

1. Model: zero-length windows return no site.
2. Extract, no behaviour change: shared vertical-extent helper (builder and
   beacon), a `ConstructionPresentation` bundle (scaffold + crates/crew + pods +
   phase-diff + boundary tracking) out of the structure overlay, and the beacon
   materials/geometries/slots into an assets module.
3. Beacon: height-band gating with truncation, presentation per beacon overlay,
   array slots kept aligned, rebuild trigger on phase boundaries.
4. 2D: `drawFortificationOverlay2D` draws a beacon site through
   `drawConstructionStructure2D` (forts and siege camps stay as before until
   follow-up 2).
5. Tests, Storybook story, changelog, docs, CI, PR.

Follow-up 2 (next): forts (note: a fort *upgrade* keeps the old fort standing
and defending, so it must not be hidden by phasing) and siege camps. Then
Aether Tower, Umbrite rig/factory and Trade Nexus.

### Follow-up 1 status

Implemented: Relay Beacon construction in 3D and 2D, as planned above. Notes:

- Phase heights come from a dry-run measure of the finished beacon (about 1.7);
  legs, column, pipes and spindle are cut at the build height and grow, everything
  else appears once its base is below the cut.
- The mirror array and its drive gears appear in the last phase. Their slots are
  held as zero-scale placeholders until then, because `update()` addresses them
  by index and must not animate or desync them.
- `ConstructionPresentation` (scaffold, crates/crew, pods, phase-diff, boundary
  tracking) now backs both the shared structure overlay and the beacon overlay,
  and is what the remaining overlays (forts, siege camps, Aether Tower, Umbrite,
  Trade Nexus) will use.
- 2D: `drawFortificationOverlay2D` routes only `RELAY_BEACON` sites through the
  construction renderer; forts and siege camps stay flat until follow-up 2.
- A beacon stacked under a fort shares the economic-structure record, so it
  phases independently of the fort on the same tile.

## Follow-up 2: Forts (3D + 2D)

Scope: the four fort tiers (Palisade/`PALISADE`, `FORT`, `TITANIUM_BASTION`,
`THUNDER_BASTION`), drawn by `client-map-3d-fort-overlay.ts`. Siege camps
(`SIEGE_BATTERY`, `SIEGE_TOWER`, `DREAD_TOWER`) share that overlay but are built
by `client-map-3d-siege-machine-overlay.ts` (494 lines, animated head), so they
stay a separate follow-up.

Findings that shape the work:

- A fort is four walls plus four corner towers, each a plain translation of a
  box. So a fort under construction does not need piece gating: the walls and
  towers simply **rise**, scaled in Y to `visibleBands / 4` of their height.
- **Upgrades are not construction of a fort.** While an upgrade is
  `under_construction`, `upgradingFrom` names the tier still standing and
  defending (`defendingFortVariant`); the renderers already draw that standing
  tier. Hiding it behind phasing would misrepresent a defended tile. So an
  upgrade keeps the standing fort at full height and only adds the ambient work
  (scaffold, crates, crew, pods); only a fresh build or a removal is phased.
- The parts stack's default corner (back-left, -0.4/-0.4) is exactly where a
  corner tower stands. Sites get a layout (`ConstructionLayout`: the parts-stack
  position and the crew's wander area), and forts use `FORT_CONSTRUCTION_LAYOUT`,
  which keeps both inside the walls and clear of the towers in 3D and 2D.
- 2D: `drawFortificationOverlay2D` already serves forts. A fresh build/removal
  uses `drawConstructionStructure2D`; an upgrade draws the standing sprite and
  then only the ambient crates and crew.

Steps:

1. Per-site layout through the crew layer and presentation (defaults unchanged).
2. Fort overlay: height scaling, a presentation, upgrade handling.
3. Router: pass the fort's site (and whether it is an upgrade); extend the
   rebuild trigger to the fort overlay.
4. 2D: split the ambient crates/crew out of `drawConstructionStructure2D`; use it
   for forts, including the upgrade case.
5. Tests, Storybook story, changelog (extend the beacon entry; same PR), docs.

### Follow-up 2 status

Implemented: forts in 3D and 2D, as planned above. Notes:

- Fresh builds and removals scale the walls and corner towers in Y from their base
  (`visibleBands / 4`); no piece gating is needed because every piece is a plain box.
- An upgrade (`upgradingFrom` set) keeps the standing tier at full height in both
  renderers; only scaffold, crates, crew and pods are added. 2D uses the new
  `drawConstructionAmbient2D` (split out of `drawConstructionStructure2D`).
- Forts pass a `ConstructionLayout` that keeps the parts stack and crew inside the
  walls and clear of the corner towers; the default layout would have put the stack
  inside a tower.
- The construction pipeline is now created lazily
  (`createLazyConstructionPresentation`) in all three overlays, so a player with no
  site on screen allocates none of the scaffold/crew/pod meshes.
- Each overlay still owns its own presentation (structure, beacon, fort). A single
  shared one would need a single owner for clear/commit/update across overlays; not
  worth it yet.

Still not covered: siege camps (`SIEGE_BATTERY`, `SIEGE_TOWER`, `DREAD_TOWER`; the
siege-machine overlay is 494 lines and animated), Aether Tower, Umbrite rig/factory
and Trade Nexus. They render fully built while under construction in 3D, and siege
camps keep the flat translucent look in 2D.

## Revision: growth and crew look (after review in Storybook)

- **Tall pieces now grow.** Whole-piece gating made a tower built from one tall
  shaft appear at full height in phase 1 and then barely change. The shared builder
  now cuts any tall (>= 0.1) *upright* piece at the build height, base fixed, so
  towers and walls climb about a quarter per phase (Aether Tower: 0.25 / 0.50 /
  0.75 / 1.00 of its height). Tilted and small pieces still appear whole, so a
  structure whose tallest part is a horizontal tank or ring (Hydroworks, Incubation Engine,
  Astral Dock) still starts taller than a quarter. Only boxes and cylinders grow:
  a cone, sphere or torus cut in Y just looks squashed, so a tall upright one waits
  until the build passes its top and then appears whole (the roof goes on last).
  A family that re-poses pieces every frame (Mintworks' flywheel) checks
  `lastPieceWasCut()` and leaves a growing piece alone.
- **Crew = garrison dots**, as above. The carried-parts meshes and the lockstep walk
  cycle (`client-construction-crew-cycle`) are gone; the crates remain as a static
  prop that shrinks.
- The 2D garrison loader's dots used to collapse into one corner pixel; `develop` has
  since fixed that by moving it onto the same `wanderPoint` hash construction uses.

## Revision: AFC pods

Parts are fabricated at the owner's AFC, not in orbit. A pod flies an arc from the AFC to
the site's parts stack, launching with a flash at the AFC and landing with a flash and ring.

- `ConstructionSite.afcOffset` is the wrap-aware tile offset from the site to its owner's
  home AFC (same earliest-activation rule the simulation uses to pick where modules dock:
  `afcPrecedes`). It is the *site owner's* AFC, so rivals' sites fly from
  theirs when it is loaded.
- `afcOffsetForSite` keeps an index of every owner's home AFC (one per tile map). Building
  it walks every loaded tile, and rebuilds also run on camera pans, so it is only rebuilt
  when tiles changed (`tilesRevision`) and at most every 10 s. A cached AFC that is gone
  is noticed at once by re-checking its tile. `constructionSiteForRebuild` is the 3D
  renderers' entry point.
- Flight time scales with distance and is **not capped** (0.9 s plus 170 ms per tile), so
  a site far from its AFC visibly takes longer to supply: groundwork for making build time
  depend on AFC distance. Arc height scales too but is capped, so a long flight stays in view.
  A very close AFC still hops rather than teleporting.
- A rebuild can re-anchor the scene. Pods are tagged with their site, so each rebuild
  moves in-flight pods to their site's new position, and drops those whose site was not
  laid out again.
- **No fallback.** An unknown AFC (captured, or not loaded) means no pod. Do not add a
  stand-in drop.
