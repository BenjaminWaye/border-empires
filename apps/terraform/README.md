# Terraforming prototype

A single-player prototype of a separate game built on the Border Empires engine: no armies, one very
small planet, one player against seven AI Houses. It is not part of Border Empires, is not deployed and
has no server.

A full contest takes about eleven days and a short one about eight, followed by one last day where only
points count. Coins are the only limit on what a House can do in a day,
and at most 60 can be kept overnight, so nobody saves up for one endless turn. Forests and reefs can be paid for in plants,
and warmth in heat. A House can hold five project cards for nothing, and pays to keep more. The best ones
open only once the planet is warm, green or wet enough, and each card says what it would come to by the last day. A House can: claim a hex, plant a forest, found a city, warm the planet, pour water into a basin, or
play a project. It can also buy out rivals' empty claims, build levees, sabotage a rival, raid a rival's wild forest or arcology, or clear one of
its own buildings. Pressing **End day** lets the rivals play, settles sealed bids on contested hexes,
floods and warms the planet, and opens the next morning. When temperature, oxygen and
oceans are all full the last day begins, and Houses bid their spare coins for the World fair
and each secretly chooses the legacy it leaves: full points, or two thirds if a rival with more of it chose the same. Twice before
that every House picks one of three breakthroughs, which change how its map scores. Only three Houses can hold each.
From the second breakthrough on, each House can raise one wonder on a hex of its choosing, which scores what touches it. The planet has room for two of each. Every breakthrough is worth 3 points when chosen and then pays only for what is added.
Each named place also lets its House build one hex further around it. A contest is Quick (over by day 6), Short or Full. "Build freely" on the title screen skips the contest:
no rivals, no coins, and the planet comes to life with what is built.
Eighteen named places, four of them secret, score when the right things stand together, and more once all six hexes around one are built on or sea; the player keeps a book of those they have made.
A place closed in that way can no longer be taken over or raided.
Houses level on points are parted by land.

An open hex with four of one House's pieces around it is for that House alone, so gaps in a garden never go to a bid.

From the middle of a contest one great work a night goes to the biggest sealed bid. Each is one of a kind, and losing bids come back.

Each meter takes only so many steps a night. Every four forests or reefs seed a plant a day. Empty claims lapse after four nights, so land stays open.

Once basins fill, reefs can grow on open sea in reach. Houses well behind the leader get relief coins each
morning, so contests stay close.

Rivals can be fair, gentle (they never flood what you build or play schemes on you, three of them bring a small gift, and there are no great works or pledges to learn) or ruthless (they
earn as much as you, strike the leader and pay back every strike). The first strike of each day at the leader pays a
bounty. A strike takes coins, burns a forest, darkens an
arcology or brings down a second storey, and with it any place it was part of. Rivals only ever strike at the player in a plot announced that morning, with its cost. The player can pay the plotter to stay home, or pay more to send it after the best placed rival. A night watch stops it,
but guards either the player's land or their lander, and against a leader ruthless rivals plot in pairs. Other mornings a rival is
after ground near the player, who can outbid them for it. On the last day, a House well behind can gamble on a last stand against the leader. Each planet draws its own milestones, breakthroughs and legacies. Every finished
contest, won or lost, opens another House. The end screen can share the result and a picture of the planet.

```bash
pnpm --filter @border-empires/terraform dev      # http://localhost:5180, add ?seed=7 for a fixed planet
pnpm --filter @border-empires/terraform test
pnpm --filter @border-empires/terraform balance  # plays 60 AI contests and prints pace, wins and scores
```

- `src/rules/`: the game itself, with no browser code. `content.ts` holds every number, House and
  project; `engine.ts` checks and applies orders;
  `reach.ts` and `ground.ts` say who can build where; `rivalry.ts` holds schemes, sabotage and the World fair; `plots.ts` holds what rivals announce against the player; `wonders.ts` and `places.ts` score what stands together; `visions.ts` holds breakthroughs and legacies; `ai.ts` plays through the same checks as the player.
- `src/view/`: the three.js planet. The AFC, its landing, the courier drones and the trees are the
  Border Empires client's own modules, imported through the `@client` alias.
- `src/ui/`: panels, reports and styles.

`pnpm --filter @border-empires/terraform build` writes a page to `dist/` that needs no server and loads nothing from
elsewhere: zip what is inside it to put the game on a static host or a site such as itch.io.

After changing numbers in `content.ts`, run `balance`: contests should end habitable in 8 to 14 days,
with no House winning far more than one in eight.
