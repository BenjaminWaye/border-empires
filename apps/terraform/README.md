# Terraforming prototype

A single-player prototype of a separate game built on the Border Empires engine: no armies, one very
small planet, one player against seven AI Houses. It is not part of Border Empires, is not deployed and
has no server.

A contest takes about ten days. Each day every House gets 60 manpower, and that is the hard limit on
what it can do: claim a hex, plant a forest, found a city, warm the planet, pour water into a basin, or
play a project. Pressing **End day** lets the rivals play, settles sealed bids on contested hexes,
floods and warms the planet, and opens the next morning. The contest ends when temperature, oxygen and
oceans are all full.

```bash
pnpm --filter @border-empires/terraform dev      # http://localhost:5180, add ?seed=7 for a fixed planet
pnpm --filter @border-empires/terraform test
pnpm --filter @border-empires/terraform balance  # plays 60 AI contests and prints pace, wins and scores
```

- `src/rules/`: the game itself, with no browser code. `content.ts` holds every number, House and
  project; `engine.ts` checks and applies orders; `ai.ts` plays through the same checks as the player.
- `src/view/`: the three.js planet. The AFC, its landing, the courier drones and the trees are the
  Border Empires client's own modules, imported through the `@client` alias.
- `src/ui/`: panels, reports and styles.

After changing numbers in `content.ts`, run `balance`: contests should end habitable in 8 to 14 days,
with no House winning far more than one in eight.
