# Border Empires — art directions, second round

Status: **owner picked direction 3, Diorama, for Phase 2 on 2026-12-14**, using
the picture `key-art/round2/3-diorama-frontier.jpg` as the style reference
(three matching views in `directions-3-diorama.html`). Nothing here is canon
or built yet. Lore reviewed; no canon change proposed.

This replaces the comparison in [art-directions.md](art-directions.md). That
first round (A Court's Survey, B Prize World, C Last Light, D Command Table)
varied palette and light over the same terrain, so once all four were shown in
daylight with the same contrast they looked alike. The owner's question on
2026-12-14, "are they even different art directions", was correct.

This round is built on [genre-research.md](genre-research.md). The four
directions differ in how the terrain is constructed. Colour is held roughly
constant on purpose.

## What stays the same in all four

- **Shared rules and acceptance checklist** from
  [art-directions.md](art-directions.md) still apply in full: existing models
  keep their geometry, models stand on the surface, ownership lines are never
  covered, solid lines only at the outer edge of a territory, ground detail
  never looks like a resource.
- **Colour target.** Playtester feedback on the first round was about colour,
  not direction: B's colours pop but may be slightly too saturated, A looked
  murky, C was too dark. So every direction below aims for the same thing:
  bright daylight, clear biome colours, a little less saturated than B. A
  direction is not allowed to win or lose on grading.
- **Ownership overlay.** Diagonal dashes inside one solid outline; garrisoned
  tiles a solid saturated fill.

## The four directions at a glance

| | 1. Board | 2. Terraces | 3. Diorama | 4. Clay |
|---|---|---|---|---|
| Closest games | Civ VI, Dorfromantik | Humankind, Endless Legend | Civ VII, Anno 1800 | Bad North |
| Height | Flat. Mountains and forests are pieces standing on it | Each tile has a height step; cliff bands between steps | Smooth sculpted land, big cliffs at coasts and ranges | Low rounded steps |
| Is the grid visible? | Yes, as faint seams between painted tiles | Yes, in the shape of the cliffs | No, only in the ownership overlay | Yes, as rounded block edges |
| Ground surface | Flat painted colour per biome, soft brushwork | Painterly wash on flat tops, striated rock on cliff faces | Mottled natural paint, blended biome edges | No texture at all |
| What gives it depth | Silhouettes of oversized pieces | Long shadows from a low sun | Material, contact shadow, haze | Soft light on simple forms |
| Unexplored land | Inked paper map | Pale washed-out terrain | Cloud bank | Bare unpainted board |
| Life on plain land | Tree and rock pieces, cloud shadows | Relief and moving shadow | Tree clumps, boulders, mist, animated water | Almost none, by design |
| Overlay readability | Very high | High on tops; outline must handle cliff edges | Hardest of the four | Highest |
| Build cost | Low | Medium | High | Low to medium |
| Phone cost | Low | Medium (one shadow map) | High | Low |

## 1. Board

The map is a painted game board and everything on it is a playing piece.

- **Terrain.** Flat ground. Each biome is one calm painted colour with soft
  brush variation, no noise. Tile seams show faintly, like joins in a board.
- **Relief.** Mountains, hills and forests are separate chunky pieces, larger
  than life, one per tile. They are re-shaded versions of today's models.
- **Water.** Opaque stylised blue with a clear shallow band and a deep band,
  and a white foam line at the coast.
- **Light.** Bright and even, short soft shadows. Drifting cloud shadows add
  motion.
- **Unexplored land.** A paper map with the coast and mountains sketched in
  ink. Land you have seen but cannot see now returns to ink.
- **Why it suits the game.** The existing models already read as pieces, the
  ground under the dashes stays calm, and it is the cheapest to run on phones.
- **Biggest risk.** It is the closest to today's look, and "flat faceted" was
  already rejected once. It only works if the painting is clearly hand-made
  and the pieces are bold. It is also the furthest from Anno.

## 2. Terraces

The land is stepped. Height is the main visual event and the sun is low
enough to show it.

- **Terrain.** Every tile sits at one of a few heights. Tops are flat. Where
  two heights meet there is a band of layered rock, or a ramp when the step
  is small. Square steps are rounded off so plateaus look natural.
- **Relief.** Mountains become the top steps of a range, not spikes on flat
  ground. Coasts become low cliffs or beaches.
- **Ground.** Soft painterly colour on the tops; all the texture is in the
  cliff faces.
- **Light.** Sun at a fixed low angle so cliffs throw long shadows across
  lower land.
- **Unexplored land.** The same terrain, pale and washed out.
- **Why it suits the game.** It uses the square grid as a feature. Flat tops
  keep models on the surface and keep the dashes flat and clean.
- **Biggest risks.**
  - Height is cosmetic. The game has no high-ground rule, and players may
    assume cliffs block movement or give defence. This needs an owner
    decision before any build.
  - Long shadows fall across owned land. The overlay must be drawn on top of
    shadow, which the image model could not do in the cloud test and the
    renderer must guarantee.
  - The solid outline has to run along cliff tops and bottoms without
    breaking or doubling.

## 3. Diorama

The land is one continuous sculpted model, as in a museum display. This is
the direction closest to the original Anno and Civ 7 aspiration.

- **Terrain.** Smooth rolling ground with no visible tiles. Biomes blend into
  each other. Mountain ranges and some coasts have large rock walls spanning
  several tiles.
- **Ground.** Mottled natural colour: patches of lighter and darker grass,
  bare earth, scree. Tree clumps and boulders about as tall as a house.
- **Water.** Translucent shallows showing the sea bed, deep blue beyond, foam
  and gentle waves.
- **Light.** Soft high sun, contact shadows under trees and cliffs, light
  haze in the distance.
- **Unexplored land.** A cloud bank.
- **Why it suits the game.** It is the richest look and what most players
  expect from a modern 4X.
- **Biggest risks.**
  - Ownership is per tile but the land hides the tiles. Dashes and outline
    are the only thing showing the grid, and they sit on the busiest ground
    of the four.
  - Models must stand on sloping ground without sinking. Terrain has to be
    flattened under every footprint.
  - Highest build cost and highest phone cost. The earlier spike already
    showed this approach drifting into "noisy procedural" and "photo-scanned",
    both rejected.

## 4. Clay

The map is a clean physical model with no surface texture. Colour belongs to
the Houses.

- **Terrain.** Low rounded steps on the square grid, like blocks of soft
  clay. No textures. Each biome is one pastel colour.
- **Relief.** Mountains are smooth pale forms. Forests are simple dark
  rounded masses.
- **Water.** A flat calm plane with one white foam line.
- **Light.** Soft diffuse light, gentle shading, fade to pale at the edge of
  the view.
- **Unexplored land.** The bare board, unpainted.
- **Why it suits the game.** Nothing competes with ownership. Borders,
  garrisons and structures would be more readable than in any other
  direction, and it is cheap on phones.
- **Biggest risks.**
  - It is the opposite of what playtesters praised: they liked colour that
    pops, and here terrain colour is deliberately quiet.
  - Today's navy and brass models are detailed and would look out of place
    unless re-shaded much flatter. That stays within "re-shading allowed" but
    is a large change.
  - Plain land is nearly empty on purpose.

## How these map onto the first round

- Old B (Prize World) and old C sat inside direction 3, Diorama.
- Old D (Command Table) sat between 3 and 4.
- Old A (Court's Survey) is not a terrain construction. Its ink chart
  survives as the unexplored-land treatment of direction 1.

## Recommendation

Directions 1 and 2 fit the game's constraints best: a square grid, tile
ownership that must always read, existing models, and phones. Direction 2
changes the look the most for the work involved, but depends on the owner
accepting cosmetic height. Direction 3 is the aspiration and the most
expensive and risky. Direction 4 is included as the honest extreme of
readability.

## Next step, not started

One picture per direction of the same view, generated from a written
description plus the game's own models, not repainted from a spike
screenshot. Needs owner approval of the credit estimate first.

## Owner verdict on the round 2 pictures (2026-12-14)

- **1. Board:** "Like today I guess not much improvement."
- **2. Terraces:** scrapped. The steps raise a rules question (are ramps the
  only way up?) that the game has no answer for.
- **3. Diorama:** the two pictures are two different directions. Mountains and
  ground differ between them (faceted rock and blotchy ground on the coast;
  realistic rock and natural grass in the mountain view).
- **4. Clay:** the two pictures look very different from each other.

No direction picked. Lesson: pictures generated independently from text do not
hold one style across two views. A second view must be generated from the
first as its style reference, or the direction must be judged in a real render.

## Pick (2026-12-14)

Owner: "Yes, pick Diorama". Phase 2 is a 20x20-tile coastline slice in the
three.js client that must match the three pictures in
`directions-3-diorama.html`: realistic sculpted rock with scree, natural grass
with bare-earth patches, dense mixed forest, boulders, mist at the foot of the
rock, translucent shallows, cloud over unexplored land. Directions 1, 2 and 4
are dropped.
