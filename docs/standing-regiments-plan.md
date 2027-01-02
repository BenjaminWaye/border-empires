# Standing Regiments

Status: active proposal; MVP on staging (§0)
Owner: game owner
Last verified: 2026-12-22
Replaces: none

Towns and AFCs raise **regiments**: standing formations of Ancillaries that
keep manpower ready between wars. A regiment stays in its town and defends it.
When assigned to a muster flag, it marches there by its own route and time.
Phase 1 adds regiments with no unit types. Phase 2 adds three types that
counter each other in a triangle.

Sections 2 and 3 describe the current game and cite code. Section 0
describes the MVP that is built, on staging only. Every other section is a
proposal.

## 0. MVP on staging (2026-12-22)

The owner chose to try regiments in game first, with Levy only (no unit
types). Built and switched on by `REGIMENTS_ENABLED=true` in
`deploy/env/staging.env`; off in production.

- **Train.** In Build ▸ Military ("Regiment") on a garrisoned town of yours:
  100 manpower from the pool when ordered, ready in 1 minute on staging (the
  45-minute starting value below, cut for testing). Orders queue (owner
  2026-12-23): a home trains one at a time and the next starts when it's ready.
  The Regiments card (town screen; an AFC's Modules) shows them and sends them.
  Capacity per town: Settlement 0, Town 1, City 2, Great City 3, Monumental
  City 4. Training ones count. Bounded at 40 per House.
- **AFC (added 2026-12-23).** An AFC of yours trains and holds regiments too,
  6 of them (owner's choice: 600 manpower, two Forts or one Titanium Bastion,
  the size of an Ancillary Depot's +600), trained from its Build ▸ Military. An inactive AFC keeps its regiments but can't train; a
  captured AFC loses them, like a town. §5 used to start it at 3.
- **Forts (owner 2026-12-27).** A fort of yours holds regiments equal to its
  manpower cost: a Fort 3 (300), a Titanium Bastion 4 (480), a Thunder Bastion
  9 (960); a Palisade (30) none (`regimentFortCapacity`). A fort on a town adds
  its places to the town's. It trains from its Build ▸ Military and its
  Regiments card sits under that Build list. A fort still being built holds
  none; one being upgraded keeps the old tier's places. The regiments
  waiting on a fort defend the land within 3 tiles; an empty fort leaves its
  neighbours to their own garrisons. Lose the fort and the
  regiments waiting on it are lost, as with a town; remove it yourself (or an
  AFC of yours goes while its tile is still yours) and they walk to your
  nearest town with room, or are lost if none has room (`regiment-rehome.ts`).
  One still training finishes on time in that town. The AI trains at
  forts too: they are homes, and usually nearest the border. A fort on
  frontier land keeps its regiments but trains none until its land is
  garrisoned: one attack takes it with no battle.
- **Wait.** A trained regiment stays in its town and never lapses.
- **Send.** To any muster flag of yours, at a flag's own speed, 2 s a tile
  (Chebyshev distance from the town, the short way over the map's seam, no
  route). On arrival its 100 joins the flag's amount, and
  the flag's cap is raised to hold it the way committing manpower raises it.
  The regiment is then gone: losses come out of the flag as today, and nothing
  regenerates.
- **Flags fill only from regiments** (owner 2026-12-23, "Regiments only").
  While regiments are on, a human's flag never refills from the pool: it holds
  what regiments bring it, so every attack is prepared by training and sending
  them (`isMusterFillPaused`, `muster-fill-pause.ts`). AI flags still fill from
  the pool, because the AI doesn't train regiments yet. Expanding still pays
  from the pool. The flag's menu has Call Regiment (the nearest waiting one),
  Call All, and Train Regiment (queued at the nearest town or AFC with room),
  in `client-regiments-flag-actions.ts`.
- **Set and leave** (owner 2026-12-28: "This is a game where you set and leave
  so make sure that works with regiments"; `regiments/regiment-flag-supply.ts`,
  `regiment-flag-rest.ts`). Measured before: a flag left alone used up its
  regiments within 10 minutes, then stood idle for hours beside a full pool, and
  one given too few never started. Now a human's flag looks after itself:
  - it stays at the number of regiments it was given (`keepRegiments`): a lost one
    is replaced by training another at the nearest town or AFC with room, or, with
    no room, by calling a waiting one where at least one more stays. Forts are
    left alone. Send Home lowers the number;
  - one worn below 70 rests until it is whole: it sits out the flag's battles,
    and the flag starts no new fight while the pool can pay for it. Inside the
    House's reach it heals on the flag; outside it walks home, refills and comes
    back, one at a time, the fullest first;
  - a flag short for its next target trains more, one at a time, within the
    spending limit on its orders. When the homes are full it skips that target
    for one it can take (`supplyFull`);
  - it stops when the pool is empty and goes on at the next refill. It asks for
    nothing while awaiting orders or when the House is out of Coin.
  - A regiment that falls defending its home stays there, empty, and refills
    for what training one costs, so a fort isn't emptied while its player is away.

- **Healing on the flag** (owner 2026-12-28: "maybe regiments should recover on a
  flag as long as the flag is inside reach?"; `regiments/regiment-flag-heal.ts`).
  - Worn regiments heal on a flag inside the House's own reach, at the price of
    home and half its rate (`REGIMENT_FLAG_REFILL_SHARE`, a first guess). Nothing
    heals while the flag attacks, for a regiment defending in a battle, outside
    reach, or with the pool dry (an AI House keeps its build floor).
  - An attack that kills every regiment on the flag can still lose the flag and
    its orders. Always keeping one back was built and dropped (owner 2026-12-28:
    "Maybe not keeping one regiment bck").
  - Measured on plain garrisoned land, before and after healing. 48 ten-minute
    runs from two regiments: flag gone 10 and 10 at Normal, 43 and 28 at Light;
    out of regiments at some point 18 and 27, 48 and 36; tiles taken 11.4 and
    9.9, 1.7 and 2.7. 12 four-hour runs from three: gone 1 and 1, 6 and 4; out
    of regiments 5 and 1, 8 and 7; tiles 19.8 and 21.1, 3.9 and 6.2.
  - Why two-regiment Normal flags run out more often (400 seeds: 153 before, 206
    after; gone 66 both times; tiles 11.7 and 10.5): not luck, and not healing
    itself. As a regiment came back from home, the flag still carried its last
    search's "waits for 2" note, so `asksForMore` trained a third nobody asked
    for. With healing fewer leave, so fewer thirds: 21% of battles have one
    standing by, 33% before. With the third taken out of both, a battle wipes the
    flag 5.9% and 6.0% of the time. Started with three, healing is safer: ran out
    76 before, 10 after. At the full home rate, from two: 206 to 228 (more
    battles), tiles 13.8. Left as is; open for the owner.
  - Wearing one down (60 seeds each, a fresh army each raid, 30 s, 2 and 10
    minutes apart): every flag fell. At Light a flag of two lasts 2.3 to 3.0
    raids healing and 2.4 to 2.9 walking home; at Normal 1.2 either way. The
    raider pays 480 to 830 at Light, 250 to 440 at Normal; the holder loses 200 to
    320 with two regiments, 400 to 630 with four. Cutting its reach changes that
    by under a tenth of the raids at Normal, up to 0.4 of a raid at Light.
  - **Aether Purge** (`runtime-aether-lance-command-handler.ts`) destroys the
    flag, its orders and every regiment on it, however many, for one tower shot.
    Ones marching to it or training for it end up waiting at home; one refilling
    at home finishes there. Nothing is paid for the dead ones afterwards, and the
    owner is told as for a cut-off flag (Chronicle, welcome-back, "Army destroyed")
    (`regiment-flag-purge.runtime.test.ts`).
- **No flag cap** (owner 2026-12-23: "there is no capacity to a flag when we
  have regiments"). While regiments are on, a human's flag holds whatever
  regiments bring it: screens show the amount alone, Grow Flag is gone, and a
  flag on orders waits for more regiments rather than skipping a target as too
  big (`musterFlagCapFor`, `muster-fill-pause.ts`; client `ownFlagCap`). AI
  flags keep their cap.
- **Loss.** A regiment waiting or training in a town or AFC you no longer hold is
  lost. One already marching still arrives. If its flag is gone when it
  arrives, it goes back to its town (at once). A regiment that was away, on a
  flag or marching, when its home fell walks on to the House's nearest town
  with room, and is lost only when none has any (owner 2026-12-27;
  `regiment-rehome.ts`). The flag's tile panel says so ("Home lost").

**Battles between regiments** (owner 2026-12-23, option C; shared
`regiments/regiment-battle.ts`, sim `regiments/regiment-battle-attack.ts`).
An attack on any garrisoned tile of a House is a battle instead of one roll
(owner 2026-12-27, "Battles everywhere"; until then only within 3 tiles of a
town or AFC, and open land cost a flat 60). The defenders are:
- the tile's **garrison** ("militia" in code), whole for each battle. Owner
  2026-12-27: "a garrison should be 50 soldiers and also cost 50 and then have
  a bonus to defending so the chance is 40-45%". So it is 50 soldiers
  (`REGIMENT_GARRISON_SIZE`), the same behind any walls, garrisoning a tile
  costs 50 manpower instead of 20 while regiments are on
  (`garrisonManpowerCost`; Expansion Doctrine still halves it), and each of
  its soldiers fights and holds as 1.5 (`REGIMENT_GARRISON_BONUS`). The bonus
  is the garrison's alone: as a tile bonus (tried at ×1.8) it also raised every
  regiment beside it, and twice the army took a full Fort 7% of the time;
- every regiment waiting at a home within 3 tiles, nearest first;
- every regiment on one of the defender's flags within 3 tiles (owner
  2026-12-27). A flag defends the land around it with no home in range, and
  the frontier tile it stands on: an attack there is a battle too, on bare
  ground (no garrison, town or fort bonus), instead of a sure capture for 15
  manpower (`isFlagHeldFrontierTile`). Attackers need the same 2:1 for it.
  Other frontier tiles near the flag still fall as before. A flag on an
  ally's land guards its owner's land nearby, not the ally's tile.

Insurgent camps keep the single roll, and a lost attack costs their flat 60.
Each regiment the effort sends lifts that roll (2026-12-29).
- **Rounds.** Each side loses 10% of the other side's fighting strength, times
  the modifier edge to the power of 1.25 (the edge is `atkEff/defEff`: forts,
  hills, river, Garrisoned, Town, tech; below 0.5 each further drop counts as
  its square root, `REGIMENT_BATTLE_EDGE_KNEE`), a luck roll per side for the whole
  battle (0.3–1.7; 0.1–1.9 until the 2026-12-26 playtest, when one roll could
  swamp the preparation, then 0.5–1.5 for a day) and a small roll each round (0.75–1.25).
- **Morale** falls with losses as a share of the side's whole starting
  strength. The first side at 0 breaks; after 30 rounds the attacker gives
  up (10 until 2026-12-27, which let a big garrison outlast any attack).
- **A rout** (2027-01-02): a quarter of an attacker whose morale broke gets away
  (`REGIMENT_ROUT_SURVIVORS_SHARE`) and walks home to refill, keeping number and
  rank. Until then morale and strength ran out together, so every defeat killed
  all it sent and the fall-back rule (§5.5) had nobody left. Odds are unchanged,
  and the tile it launched from still falls unless other regiments hold it.
- **Frontage.** The defender fields 2 units (the garrison counts as one; 3 behind
  a fort), the attacker 100 strength more than that. The attacker's regiments
  behind the front add a quarter of their strength
  (`REGIMENT_BATTLE_RESERVE_SHARE`); the defender's wait their turn.
- **Costs.** The attacker's flag pays only its casualties, and the survivors
  stay on it. Defending regiments lose strength; one at 0 is out until it refills at home.
  A worn regiment waiting at its town or AFC refills from the pool at the
  training rate, 10 manpower at a time (`regiment-refill.ts`; an AI House keeps
  its build manpower floor).
- **Reports.** Both Houses get an alert with the rounds and each side's
  losses, and why (2026-12-26): the odds before the dice, the edge and the
  modifiers that moved it most, each side's luck roll, and whether morale broke
  or the attacker gave up (`RegimentBattleWhy`). The last 5 battles ride on the
  REGIMENTS push, memory only.
- **Losses** hit the front unit first (the garrison, then the nearest regiment);
  the next steps up when it falls.
- **Tuning** (2026-12-27, garrison 50 at ×1.5, luck 0.3–1.7, 4,000 samples, at
  the sizes a flag sends: ratio × defending units × 100). The owner's asks: one
  regiment takes a plain garrison 40–45% of the time, Extra and Double must beat
  Normal, twice the army must have a chance at any fort, and an equal army with a
  Dread Tower too, without making the fort pointless.

  | Defence | 1:1 | 2:1 | 3:1 | 4:1 |
  | --- | --- | --- | --- | --- |
  | Garrison, plain land | 42% | 97% | 100% | 100% |
  | Garrison, hills or town | 20% | 88% | 100% | 100% |
  | Plain land, 1 regiment | 25% | 89% | 99% | 100% |
  | Town, 1 regiment | 10% | 74% | 93% | 99% |
  | Town, 2 regiments | 13% | 71% | 88% | 95% |
  | Town on hills, 1 regiment | 2% | 48% | 81% | 92% |
  | Palisade town, 1 regiment | 0% | 38% | 79% | 91% |
  | Full Fort (3) | 0% | 14% | 42% | 65% |
  | Full Fort, Dread Tower | 10% | 65% | 85% | 93% |
  | Full Titanium Bastion (4) | 0% | 14% | 42% | 63% |
  | Full Titanium Bastion, Dread Tower | 11% | 64% | 83% | 92% |
  | Full Thunder Bastion (9) | 0% | 9% | 39% | 56% |
  | Full Thunder Bastion, Dread Tower | 12% | 59% | 75% | 85% |

  Forts here stand on open land. An empty Palisade falls 77% of the time to the 2
  regiments that cover its attack cost, an empty Fort 84% to 3, and an empty
  Titanium or Thunder Bastion always to 5 or 10. The garrison of 50 at ×1.5
  (it was 40 at ×1) costs an attacker about 4 to 11 points at a full Fort.
- **Poor odds** (owner 2026-12-27: "No, keep attacking"). A House's flag on
  standing orders attacks whatever its odds. A wait below 50% was tried and
  dropped the same day: it kept Light flags (42%) off all garrisoned land and
  Normal flags off every full fort without a Dread Tower. AI flags skip rival land below
  20% (`AI_MIN_FLAG_ATTACK_ODDS`).
- **Length** (2026-12-27, owner: "I want individual battles to go fast"). Up to
  30 rounds, all worked out at launch, so a battle takes the usual 15 second
  lock however many it needs.
- **Odds** (2026-12-26). The sim lists the regiments that would defend the
  target in the combat facts (`targetRegimentDefenders`), the gateway preview
  scores the battle at each ratio (`attack-preview-regiment-battle.ts`), and
  the Attack sheet shows those odds and one line, "4 of 6
  regiments fight" or "Needs 4 regiments, has 1" (owner 2026-12-27: "Remove
  all that text! … this is a game not a book"). The odds are sampled on fixed
  dice (`regimentBattleWinChance`), so they read the same on every screen and
  in the report, and more regiments never read lower. The attack warning
  names the flag and its regiments when a lost fight would take them.
  Every other screen reads the same odds (2026-12-27): the tile's Odds fact (at
  2:1), the battle screen, the arrow's labels and the flag's Attack… sheet,
  which offers the same four ratios (`client-regiments-march-odds.ts`). Open
  land takes the same regiments at every effort, so its odds don't move.
- **Orders keep regiments** (2026-12-27). `SET_MUSTER` on a standing flag
  carries its regiments over. A waiting flag's reason (`regimentWait`) lasts
  through its cooldown, and a march gives one too. The Orders panel says what an
  order does in a few words; the map marks its targets, so a note shows only for
  what the map can't (nothing in reach, or which House it attacks).
- **Result on the map** (2026-12-27). A fresh battle marks its tile with the
  result and the losses, "Victory · lost 78 of 400"; the feed keeps the detail.
- **Map** (2026-12-26). Marching regiments are drawn on their road with their
  strength and arrival time, and recent battles get crossed swords for 2
  minutes, in the 2D canvas and true-3D (`client-regiments-map/`). In 3D the
  battle marker and labels are drawn on the canvas over the scene, not as 3D
  objects.
- **AI** (2026-12-26). An AI House trains a regiment at its town or AFC
  nearest a hostile border, one at a time, from manpower above its build floor
  and unmet war reserve (`ai-regiment-train-planner.ts`; counter
  `sim_ai_regiment_train_total`). Owner 2026-12-27: it also sends regiments to
  its flags. A flag short of what a battle against regiments takes gets one
  at a time from the nearest home, which always keeps one back; only regiments at full
  strength go, and a home behind the border trains for such a flag too
  (`ai-regiment-send-planner.ts`; counter
  `sim_ai_regiment_send_total`). Losses are shared between the regiments and
  the flag's pool manpower (`flagRegimentsAfterSpend`). Owner 2026-12-27: its
  flags stand up to 3 tiles behind the border, on garrisoned land first
  (`ai-flag-site.ts`; counter `sim_ai_flag_site_total`), so an attack that is
  beaten back costs the tile it launched from, not the flag. That rule itself
  stays: a failed attack must cost something, for humans and AI alike.
- **AI attacks on guarded land** (2026-12-27 playtest: an AI House threw 60
  manpower at land one regiment guarded, at 0% odds, over and over). An AI
  House now weighs the battle itself (`ai-attack-odds-runtime.ts`) and brings
  2:1 like a human's Normal effort: 200 manpower against a garrison alone (60
  almost never beats its 50 soldiers), 400 against it and one regiment. Its flag grows and saves up for
  that. Land that would take more than 80% of its manpower cap it leaves
  alone (`AI_FLAG_BATTLE_POOL_SHARE`), and so does its planner when no flag
  holds enough (`INSUFFICIENT_REGIMENTS`). Counters
  `sim_ai_battle_too_strong_total`, `sim_ai_battle_refused_total`.
- **What defends a tile** (2026-12-27): the card of your own garrisoned land
  says "Defended by: Garrison + 2 regiments", or that none waits within 3
  tiles; so does the report of a battle the garrison lost alone. A fort's tiers say how
  many regiments they hold.
- **Not covered yet:**
  - AI flags still fill from the pool as well as from regiments.
  - Barbarians fight as today.

**Trying it locally.** `pnpm dev:regiments-test` boots a fresh local world
(seed profile `regiments-test`: season-20ai with player-1 already holding a
City, an active AFC, a muster flag and 3,000 manpower; see
`apps/simulation/src/seed-state/regiments-test-kit.ts`) with regiments on.
Open `http://localhost:5173/?devPlayerId=player-1`. A rival human House,
player-2, holds a City on land bordering player-1's (`regiments-test-rival.ts`):
open `?devPlayerId=player-2` in a second tab to fight battles from both sides.
`REGIMENTS_TEST_AI_RIVAL=1 pnpm dev:regiments-test` puts an AI House there
instead, which attacks within minutes, and gives player-1 a finished Fort on
that border. The simulation then runs compiled, because the AI's worker threads
don't load under tsx.
Plain season-20ai is no good for this: player-1 starts on one Settlement with
no AFC.

Left out of the MVP: home defence (§5.2), the FOOD cost and command capacity
as a resource (§4), a march limited to reach, and the Godot client.

Code: `packages/shared/src/regiments/regiments.ts` (rules, payload),
`apps/simulation/src/regiments/regiments-runtime.ts` (commands and ticker,
driven from the 1 s side tick; state on `DomainPlayer.regiments`, snapshotted
with the player), `packages/client/src/client-hud-v2/client-hud-v2-town-regiments.ts`
(card). The `REGIMENTS` push is replayed to a reconnecting tab by the gateway.

If a later version keeps regiments whole at the flag or lets them fight at
home, a weakened regiment does not regenerate: it is refilled from the pool at
its town for the missing manpower and a share of the training time.

### Forts as bases (built 2026-12-27)

Owner: "what if forts don't give much defence but instead is a way to provide
defensive regiments to a region?" Between two Houses, with regiments on
(`regiments/regiment-walls.ts`, `FrontierCombatModifiers.regimentWalls`):

- **One wall.** Every fort tier has a ×2 wall and differs in the regiments it
  holds (3, 4 or 9). A Palisade keeps ×1.35 and holds none. A third of the wall
  covers garrisoned land around it, at today's perimeter range.
- **Siege engines break walls, not regiments** (owner: "100% with Dread tower
  seems like it would be pointless to even have the fort"). A Siege Battery
  leaves a fort ×1.6, a Siege Tower ×1.4, a Dread Tower ×1.2. They add nothing
  against land or towns without a wall.
- Fort techs still strengthen the wall. A flag still sends at least the fort's
  attack cost in regiments.
- Attacks by or on Insurgents, and worlds without regiments, keep the old tiers.
- Not done: the AI still picks fort tiers and siege sites for the old
  multipliers.

### Coin upkeep (built 2026-12-27)

Owner: "regiments should upkeep gold, you need to get weaponry from
off-planet", but then "you would not be able to defend much territory". Asked
whether regiments standing in a fort should cost no gold: "Yes, forts pay".

- **Cost:** every trained regiment costs 1 Coin a day (`REGIMENT_COIN_PER_DAY`,
  a starting value; a Town earns about 10): at a town or AFC, on the march or on
  a flag. Regiments still training cost nothing.
- **Forts pay:** regiments standing in a fort cost nothing, up to the fort's own
  room (3, 4 or 9). One sent from a fort to a flag costs Coin from then on. A
  flag planted on a fort's tile is still a flag, so its regiments cost Coin.
- **Out of Coin:** with less than 1 Coin and all Coin upkeep above income, a
  player's flags and own attacks stop. Regiments still defend, march and refill.
- **AI Houses** pay the same Coin. Their attacks still come from the manpower
  pool, not regiments, so running out doesn't stop them; whether they should
  weigh the cost before training is open.
- **Away players:** as with other Coin upkeep, income pays first while passive
  income is paused, and the treasury only covers the rest.
- Code: `packages/shared/src/regiments/regiment-coin-upkeep.ts` (the rule),
  `apps/simulation/src/regiments/regiment-coin-upkeep-runtime.ts`.

### Planning a war (built 2026-12-31)

Owner 2026-12-31: "it should be fun to play with regiments: consider training
and placing and strategizing, logistics and planning, its own little mini
game". No new unit types. Four parts, rules in shared
`regiments/regiment-tactics.ts`:

- **Placing: the flank.** Another flag of the attacker with at least one
  regiment on it, within 3 tiles of the target and at least a right angle
  round it from the launch tile, multiplies the attack by 1.25. The flag
  nearest the launch tile counts as the attacking one, so two flags side by
  side give nothing. It counts for battles and camps. The flanking regiments
  take no losses.
- **Training: ranks.** A regiment counts the battles it won, attacking (camps
  included) or defending. 3 wins: Veteran, its soldiers count ×1.1; 8: Elite,
  ×1.2. A mixed army gets the average by strength. A camp's single roll takes
  no notice of rank. A destroyed regiment starts again at 0. Each regiment has
  a number (`no`), never reused while a higher one stands.
- **Supply.** The rule is unchanged (a flag heals inside the House's reach);
  the Regiments page, the flag and the March sheet now say it.
- **Rivals with armies.** AI Houses keep a home guard and two regiments per
  flag (§11), and the tile panel counts a rival's regiments.

The sim (`regiment-tactics-runtime.ts`) and the attack preview
(`attack-preview-regiment-battle.ts`) read the same rules, so the odds shown
are the odds fought. Win chance measured 2026-12-31, equal techs: one regiment
per defender at a plain garrison 43% → 76% with a flank; 2:1 against a full
fort 19% → 28%, with Elite regiments as well about half. The Godot client does
not show flanks, ranks or supply yet.

## 1. Problem

The owner's idea, 2026-12-22: "That would allow players to prepare for war
instead of now where you can just improve your economy in your towns never
prepare for a military encounter other than forts."

The code agrees. Forts are the only lasting military investment. Everything
else is spent at the moment you need it:

- **Mustering is instant.** A flag fills at 180 manpower a minute
  (`MUSTER_BASE_RATE_PER_MIN`, `packages/shared/src/config.ts`), so a House that
  reacts is about as ready as one that prepared.
- **Flags don't last.** A flag is cleared and refunded after 2 days
  (`MUSTER_STALE_MS`), and since PR #3362 a human flag that is waiting for
  orders stops refilling (`muster-fill-pause.ts`).
- **Flags must stand at the front.** A flag only funds attacks within 10 tiles,
  so it can't be kept safe in the heartland and moved later.
- **Manpower must be spent or it is wasted.** The pool refills every 4 hours
  (`MANPOWER_REFILL_WINDOW_MS`) up to its cap, and anything above the cap is
  lost. Peace-time manpower has nowhere to go except buildings and garrisons.

## 2. What already exists to build on

| Piece | Where | How regiments use it |
|---|---|---|
| Flags hold manpower outside the pool | `runtime-muster-tick.ts:298` (`player.manpower -= inflow`) | A regiment is the same idea, kept in a town and with no expiry |
| Shield rule: a HOLD flag matches the attacker's commitment, both sides pay | `shieldDefenseMultiplier`, `frontier-combat.ts`; `SHIELD_RADIUS_TILES` = 3 | A stationed regiment defends by the same rule |
| Commit rule: committing more scales the odds ratio | `commitOddsMultiplier`, `applyOddsScale` | The composition term in Phase 2 scales odds the same way |
| Marches with real routes and travel time | `planMusterTransitRoute`, `musterTransitMs`, `MUSTER_TRANSIT_MS_PER_TILE` (2 s) | Regiments march with the same route code, at a slower strategic pace |
| Planetary Defense camps: soldiers live in the camp, each attack starts with a company walking out | `apps/simulation/src/planetary-defense-camps/camp-march.ts` | The same model, given to Houses |
| Visible marching columns in both renderers | 3D muster transit overlay; `client-insurgent-march-2d.ts`; `INSURGENT_MARCH` | Regiment columns are drawn the same way |
| Captured flags pay their manpower to the captor | `apps/simulation/src/muster-capture/` | The model for regiments caught at a captured flag |
| Flag capacity grows to fit a commitment | `musterCapLevelToFit`, `muster-auto-grow.ts` | Arriving regiments grow the flag to hold them |
| Weapons Factories and strategic slots | `warIndustryEdge`; `STRUCTURE_SLOT_REQUIREMENTS` | The basis of the Phase 2 types |

## 3. Constraints from the north star

- **GDD §5, "No armies you steer by hand."** Regiments are never steered by
  hand. You raise them, station them and assign them to a flag; they march
  and fight on their own. Unit types still go against the spirit of §5, so if
  Phase 2 is accepted the GDD needs a dated owner decision.
- **Pillar 1, no babysitting.** Every order finishes between visits.
- **Pillar 2, manpower is the real currency.** Regiments are bought with pool
  manpower.
- **Pillar 4, tall is viable.** How many regiments a House can keep depends on
  town tier, not on town count alone.
- **"Defending is cheaper than attacking"** has to keep coming from forts, not
  from stacks of troops. The muster-fronts simulation
  (`docs/muster-fronts-proposal.md` §5) found that a standing garrison which
  isn't spent per battle defends 2.3× more efficiently than attack, which
  encourages turtling. Regiments must defend one-for-one.
- **AI Houses are rivals, not filler.** Regiments may ship before the AI can
  use them, but AI support is wanted (§11).

## 4. What regiments cost, and why not Coin

> Superseded for Coin on 2026-12-27: the owner added a Coin upkeep for offworld
> weapons ("Coin upkeep" above). The bodies are still never paid.

A first draft gave regiments a Coin upkeep, as a brake on large empires. The
lore rules that out. `docs/lore/galactic-lore.md`, "Coin and local
production":

> Coin is offworld purchasing credit backed by planetary output … It pays
> offworld for fabricated machines, transported crews, Imperial market access
> and project supply chains. It is not local wages.

Ancillaries are bodies remade by a House's industry and moved by the
Mothership's command stream (§10, §11 of the lore). Nobody pays them, so a
Coin upkeep has no meaning in the fiction. A regiment instead costs what the
fiction says it uses:

| Cost | Fiction | Rule |
|---|---|---|
| **Manpower** | The bodies themselves | Raising takes regiment size from the pool (§5) |
| **Command capacity** | Ancillaries act only on the command stream. The AFC coordinates them, and Assault Command Lattice already "coordinates another formation" | Each town tier and the AFC can hold a set number of regiments (§5) |
| **FOOD slots** | "Food supports people." Kept in readiness, the bodies eat | Each regiment uses a share of a FOOD slot while it exists (§5) |

The FOOD slot also matches an intent already in the code. The comment on
"Expand Capacity" in `packages/shared/src/muster-config.ts` says the intended
cost of flag capacity is "a FOOD resource-slot occupation", which was never
designed. Regiments would be that design.

**Coin keeps one use that fits the lore: rush training.** Paying Coin
finishes a training at once: in the fiction, the Court delivers ready-made
Ancillaries by orbital consignment, as it already does for salvage shipped by
a Reclamation Works. It uses the rush-buy pattern that already exists.

**The trade-off:** Coin upkeep that rose with each regiment was the strongest
brake on a runaway leader. FOOD slots grow with land, so they brake less. The
command capacity cap is the main brake instead. Section 13, question 3, asks
whether the FOOD share should rise with count.

## 5. Phase 1: regiments with no types

### 5.1 Raising

- The town screen (and the AFC panel) gets **Raise regiment**. It takes
  `REGIMENT_SIZE` manpower (starting value 100) from the pool and trains for
  `REGIMENT_TRAIN_MS` (starting value 45 minutes). Each town trains one at a
  time. The training time is what makes preparation matter: you can't raise
  an army in the minute before you need it.
- **Command capacity** (starting values): Settlement 0, Town 1, City 2,
  Great City 3, Metropolis 4, AFC 6. A town that loses a tier keeps the
  regiments it has but can't raise more until it is back under its cap.
- **FOOD:** each regiment uses half a FOOD slot, rounded up per House
  (starting value). Without a free FOOD slot a regiment can't be raised. If a
  FOOD slot is lost later, regiments don't die; like dormant structures, they
  stop defending until supply returns.
- **Regiments sit outside the manpower cap.** That is the whole point: banked
  peace time. They don't go stale.
- A regiment below full strength refills in its home town from the pool,
  at the training rate.

### 5.2 Stationed defence

- A stationed regiment shields its town's tiles within `SHIELD_RADIUS_TILES`
  (3), using the existing shield rule: it matches the attacker's commitment up
  to its strength, and both sides pay. Shields don't stack. On any tile only
  the largest source counts, whether a flag or a regiment.
- It defends while its owner is offline, with no decay.
- Defending costs it strength. A regiment that has bled defending refills
  from the pool (§5.1).

### 5.3 Attaching to a flag

- The Flag menu gets **Call regiments**. The picker lists the House's
  regiments with arrival time and strength, nearest first.
- A called regiment marches from its town to the flag. The route uses
  `planMusterTransitRoute`, over the House's own land and allied land inside
  its reach. In the fiction, mindless Ancillaries can only move where the
  command stream reaches them, so reach is the road.
- **March speed:** `REGIMENT_MARCH_MS_PER_TILE`. The plan first set 60 s a
  tile, a slow strategic speed. Owner 2026-12-23, after trying it: regiments
  walk as fast as a flag does, `MUSTER_TRANSIT_MS_PER_TILE` (2 s a tile).
  The march is still a straight line (Chebyshev distance), not the flag's
  routed path.
- When a regiment arrives, its strength joins the flag's staged manpower and
  the flag grows to fit (`musterCapLevelToFit`). The flag records how much of
  what it holds belongs to each regiment.
- Attacks spend the flag's manpower in proportion: pool levy and each
  regiment pay their share of every commitment.
- **Beaten back** (owner 2026-12-27): a failed attack from the flag's own tile
  hands that tile to the defender only when no regiment is left on the flag
  (`regiments/regiment-holds-launch-tile.ts`). A fort there still holds it
  either way.
- **A marching army stands on what it takes** (owner 2026-12-31: "the regiments
  shouldnt start from the flag every time but instead spend some time regrouping
  on the tile they captured and then continue"; `regiments/regiment-march-move.ts`).
  When a player's flag on March wins a fight, a camp's too, the flag and its
  regiments move onto the captured tile. They attack nothing on the march for
  `REGIMENT_REGROUP_MS` (60 s, a starting value; `MusterState.regroupUntil`,
  which new orders don't shorten), then it goes on by itself from there.
  - Open land, a rival's too, is walked over without a stop, and the flag goes along
    (2027-01-01): while it stayed behind, every tile was walked out to from there, 40
    seconds each, and nobody saw a battle in a session. The army takes land nobody
    defends in half the usual time (`ARMY_OPEN_LAND_PACE`, `regiment-march-pace.ts`,
    round 16); battles and camps keep their 15 s. The end of the march
    is where the army stays, won or claimed: it awaits orders on it and defends it
    and the garrisoned land within 3 tiles.
  - Regiments marching to the flag, training or refilling for it follow it; its
    other fights are paid from it at its new tile. A second fight that ends while
    it regroups doesn't pull it sideways.
  - Outside reach worn regiments still walk home to refill. A lone worn one waits
    for a relief first, so the ground it took isn't left empty.
  - Clear nearby, Take towns, Inflict losses and Hold the border keep their flag
    where it was put, as do a player's own attacks. AI Houses' flags don't move:
    their planner places them.
  - The risk is meant: captured land has no garrison, so an army that loses it
    loses its flag and its losses, and the survivors fall back home (§5.5). The
    place it marched from loses its defenders.
- **Attack size** (owner 2026-12-23, built in the MVP;
  `regiments/regiment-flag-sizing.ts`, `muster-regiment-sizing.ts`). A human
  flag's own attacks (Clear nearby, the other orders, a march) and a player's
  own Attack (owner 2026-12-23: "make manual attacks use regiments too";
  `regiments/regiment-manual-attack.ts`) go out in whole regiments:
  - Frontier tiles keep their own cost (FRONTIER_ATTACK_MUSTER_COST, 15).
    Owner 2026-12-23: "keep it at 15 for the frontier". Only garrisoned land
    is sized in regiments.
  - An Insurgent camp, which fights no battles: the effort's 1, 2, 3 or 4
    regiments, each one more lifting the odds of its single roll
    (`commitOddsMultiplier`); a loss takes only the camp's own cost. It was
    one regiment whatever the effort until the six-player playtest of
    2026-12-29.
  - A House's garrisoned land: the flag's effort is a ratio. Light sends 1 regiment for
    every defending unit (added 2026-12-25, owner: "why is there not 1:1?"),
    Normal 2, Extra 3, Double 4, with the tile's garrison counting
    as one unit (open land too since 2026-12-27; it was one regiment a tile). The flag waits until it holds them all, then sends them
    together as one attack.
  - A waiting flag names the tile and the regiments it needs. For guarded
    land it gives only a range from the defence's rough size: light (1-2
    units), defended (3-4) or heavy (5+). Owner 2026-12-23: "Rough size",
    so the player never learns the defender's exact count. The Flags list
    shows it as "waiting for regiments".
  - A manual Attack reads its Light/Normal/Extra/Double as the same 1:1, 2:1,
    3:1 and 4:1, and the Attack sheet shows those ratios on garrisoned enemy
    land. Light is offered only with regiments on.
    When no flag within reach holds the regiments, the attack waits on its
    flag (2026-12-29, six-player playtest: "Attack sends nobody"): it calls
    the ones waiting at home, trains the rest, goes once all have arrived,
    and asks again when the odds fell by more than 10 points meanwhile
    (`client-regiments/client-regiments-parked-attack.ts`). The sheet says
    who is called and when they are there, and holds Go when they can't be
    raised. The wait lives in the page, so a reload drops it. A refused
    attack ("Needs N regiments") goes back to waiting the same way.
  - A march asks for every regiment its next target takes at once, from an
    empty flag too (`regiment-march-call.ts`): the whole number its card
    counted, whether or not the House still sees the land. The server does this, so it
    works with the player away. Waiting regiments go first, the last one at
    a home included; other orders still leave one behind. The ready ones set
    off as soon as the march is ordered (`regiment-march-call.ts`); training
    waits until the flag is beside its target, since the pool pays for the
    land on the way first.
  - The march sheet names the claims and the training it pays from the pool,
    and what you have when that is less. Go is held, with "Send anyway",
    when the claims cost more than the pool can ever hold.
  - AI flags keep the tile's own cost, except on land regiments guard, where
    they bring 2:1 (2026-12-27).
- **What the player sees** (owner 2026-12-23): each regiment drawn
  with a health bar, its number only when hurt (owner 2026-12-27: a row of
  "100 · 100 · 100" is no way to show it); the Flag menu's roster adds the
  regiments marching to it or training for it, with their countdown
  (`client-regiments/client-regiments-roster.ts`); the flag's Train Regiment counts down
  on its own line while regiments train; and a flag that holds no regiments,
  with none on the way, warns on the flag and in the Flags list, turns its
  map alert red and toasts once as it runs out
  (`client-regiments/client-regiments-empty-flag.ts`).
- **Regiments on a flag** (owner 2026-12-23: "I want to see the health of each
  regiment on the flag"; built in the MVP, shared
  `regiments/flag-regiments.ts`). A regiment that reaches a flag stays a
  regiment there (`MusterState.regiments`), its strength counted in the
  flag's manpower. A battle sends the strongest regiments on
  the flag and its losses come off those, by strength; the most worn one pays
  for open land (2026-12-29: an attack's own land wore down the regiments it
  then fought with, 96% on the sheet and 50% in the battle), down to 30 each while
  another can pay, so a long walk wears regiments but uses none up (2027-01-02).
  One worn below 1 is gone. The flag and the
  Flags list show each one's health. A flag that is lost takes its
  regiments with it.
- **Disband** or **Send home** returns the regiments to their towns on foot,
  at strength. Disband is built: only manpower not in a regiment goes back
  to the pool (`regiments/flag-regiments-home.ts`). Pool levy is refunded as
  today. A flag that goes stale, or is cleared any other way (an AI flag with
  nothing to attack, off allied ground, its tile abandoned), sends its
  regiments home too (`returnFlagToHouse`). **Send Weakest Home** on the flag
  sends one regiment back (SEND_REGIMENT naming a regiment on that flag);
  not while the flag's attack is being fought.
- **Moving an army** (2027-01-01, `regiments/regiment-army-move.ts`): a flag of
  regiments ordered to march to its own House's land walks there, however far,
  and its flag stands at the end; a flag already there takes them in. Refused
  while its attack is fought.
- **Keeping together on a march** (2027-01-01, `regiment-flag-rest.ts`,
  `muster-regiment-sizing.ts`): on a march a regiment leaves to rest below 30
  (70 on a posted flag; 50 at a House's land until round 16). A
  march trains what its target still takes as soon as it is ordered, if the
  pool also covers 10 a tile for the way. At its target it waits for those;
  when no more can be had it attacks with the most it has: at its target as
  long as it outnumbers the defenders, at land in the way never below 2:1.
- Nobody waits for a hurt regiment that went home to heal: the army attacks
  with those that are there (the line above; round 10, in the way since round 14).
- An army that is destroyed, or stands waiting, says so on the map; a loss stays
  until tapped and opens the Chronicle (round 10).
- **Restarts** (2027-01-01): the REGIMENTS message is logged and replayed, with
  the manpower pool, for Houses that are away too
  (`event-recovery-player-messages.ts`). AI Houses' regiments still come back
  from the last checkpoint only.
- Review fixes (2026-12-25): an attack in regiments commits the real strength
  of the N regiments it sends, so worn ones still count as whole
  (`commitFromFlag`, shared `flagRegimentsStrength`); a home's capacity and
  REGIMENT_PLAYER_MAX count its regiments on flags (`homedRegimentCount`);
  Disband is refused while a regiment flag's attack is fought; battle losses
  reach defending regiments that moved onto a flag; on restart a player
  regiment already on a flag is dropped (`regiments-recovery.ts`).
  A regiment sent home after the last checkpoint was lost on restart until
  2027-01-01 (Restarts, above).
- Owner 2026-12-26: a regiment sent where no battle is fought (since
  2026-12-27 only an Insurgent camp)
  loses only the tile's own cost, not the whole regiment ("Open land costs
  a whole regiment doesn't sound good"; `regimentOpenLandLoss` in the
  combat resolution). Train Regiment on a flag marks the order for that
  flag (`forFlagX/forFlagY`); once trained the regiment marches there by
  itself, or waits at home if the flag is gone.
- A marching column whose route is cut (land lost, reach lost) reroutes. With
  no route left it stops on the nearest own tile and asks for orders.

### 5.4 Visibility

- Any House with vision of a tile on the route sees the column pass, as with
  `INSURGENT_MARCH`. It sees the owner and strength; under Phase 2 it also
  sees the types.
- A regiment stationed in a town shows on the town to viewers who can see the
  town tile.

Built 2026-12-29, after the six-player playtest (average 7.2; the owner asked for 8):

- **Regiments page** (`client-hud-v2-regiments.ts`), from the tracker and the
  Manpower panel. Rebuilt 2027-01-01 after the owner's "takes too long time to
  understand this page" and a UX review: counts (ready, out, training, healing),
  what is wrong, one next step with one button (`client-hud-v2-regiments-next.ts`),
  flags with one state each and Call, homes with Train, other targets last. March
  starts from an idle flag, or from the home with the most ready regiments, where
  it raises its own flag.
  With no enemy a march can reach and no rival within two marches, the next step is a town with no regiment ("No
  guard yet"), then "All N towns guarded" (round 18: a player at peace scored the
  army 4, with nothing for two regiments to do).
- **Nearest rival by dock:** the search for a rival sails from docks the House owns
  (`regiment-nearest-rival.ts`), so the page offers a march there, or the far shore
  to take first when that is out of march range. Past the first crossing any dock carries on, as for a march;
  only that first shore is told.
- **A march towards an unseen rival** goes up to 24 tiles while the pool pays
  10 manpower a tile, else 12, and always stops on empty land before the rival.
  The page and the card say how long it is and how long it takes (round 20).
- **Targets** are also towns nobody holds and a rival's towers. An unclaimed town
  takes no fight, so it is work for an army with no war to go to (round 20).
- **A march over empty land** takes the ready regiments along, as many as its
  effort says, and trains none (`regiment-march-call.ts`, `regimentMarchCall`).
  Before, "March that way" raised a flag and left the army at home (round 18).
- **Placing a building** says "Leaves your march N MP short" while the pool can't
  pay for both it and the land ahead (`client-march-build-short.ts`).
- **Battle banner** (`client-battle-banner.ts`): a fight over garrisoned ground
  ends on a banner under the top bar with the place, the odds and the losses.
  It goes by itself and covers no control. Frontier land stays quiet, and
  battles ending together share one banner.
- **Watching a battle** (2027-01-01; three of six playtesters never saw one).
  The server works the rounds out at launch and sends its human attacker up to
  12 of them with the fight's start (`battleCourse`, `regimentBattleCourse`).
  The banner plays them over the 15 seconds: both sides' strength, wearing down
  (`client-battle-course.ts`). A camp fights no rounds, so one line moves from
  the odds to the winner. Attacks a player orders themselves get it too
  (`client-own-fight.ts`). The defender only gets the alert, as before.
- **After round 16:** a region attack calls the ready regiments it can use as soon
  as it has a flag (`callReadyForRegion`; it trains none for that). A new flag names
  the order that waits for its first attack (`flagOrderName`). A camp's odds count
  the men in worn regiments, not a whole effort step less, and its card names the
  town it holds.
- **After the owner's own play (2027-01-01):** Train confirms the press and shows
  what trains, its time left and the queue (`client-regiments-training-now.ts`).
  A tile with a fight on it leads with the fight; a battle's rounds now also go to
  a human defender in `ATTACK_ALERT` (`battleCourse`, `factors`), so both sides
  watch it. Likely losses name their worst two factors (`client-odds-reason.ts`),
  freshly captured ground says when it falls without a fight, and the attack card
  folds its costs and flag choices.
- **Who marches on open land (round 17, 2027-01-01):** effort calls that many of
  the regiments standing ready (`marchTargetRegiments`, `ready`) and trains none.
  Below 40% strength an army's badge turns red and one notice names the fresh
  regiments at home (`client-regiments-worn.ts`).
- **Attack Region** quotes how many regiments the region takes and how many
  tiles they are enough for, and calls or trains more as it goes. The follow-up
  lives in the page: a reload drops it.
- **Flag that can fall** (`client-regiments-flag-exposed.ts`): ungarrisoned land
  with an enemy next door says so before you raise a flag and until a regiment
  stands there. The guide marks other tiles when there are any.
- **While you were away**: the Chronicle counts regiments destroyed, in battle
  at home or with a flag, and says where the rest are.

### 5.5 Loss and capture

- **Town captured:** its stationed regiments fall back to the nearest own
  town with free command capacity at half strength, or are lost if none has
  room (starting rule, owner question 4).
- **Flag captured:** the army falls back with its survivors (owner 2027-01-01;
  `regiments/regiment-fall-back.ts`). Regiments that fought the battle keep
  what it left them; the others lose half their strength
  (`REGIMENT_OVERRUN_LOSS_SHARE`), as when an Insurgent strike, which is a
  single roll, takes the tile. One left under 10 (`REGIMENT_REMNANT_MIN`) is
  gone. The rest walk home as from a disbanded flag, keep their number and
  wins, and refill there. It holds for AI Houses too. The captor gains only
  the manpower that was in no regiment (2026-12-27). Until 2027-01-01 every
  regiment on the flag was destroyed. Counter `sim_regiment_beaten_total`.
- **Struck by Insurgents:** their attack is one roll without a commitment, so
  an army's whole strength divides its odds on the tile it stands on (1 +
  strength ÷ the tile's attack floor): about 12% against one full regiment on
  open ground, 7% against two. Built 2027-01-01: it was 50% whatever stood
  there, and two regiments fell a tile short of a camp before they had struck.
- **A camp waits for the army marching on it** (2027-01-01, `ai/system-job-barbarian-planner.ts`): it never strikes the
  tile of an army whose march ends on that camp's land, so the odds on the card are the odds of the fight. It struck
  each one as it came up beside it. It still strikes the land around that army, and any army bound elsewhere.
- **Short-handed at the target:** a march that can't get all the regiments its
  effort takes (none coming, none ready, no manpower for more) attacks a
  House's land with all it has once that outnumbers the defenders, the garrison
  counted as one. The march card gives the odds of that number. Built
  2027-01-01: it stopped at Normal's 2:1, and three whole regiments stood
  outside a town until their player called them home. Equal numbers still wait;
  Light sends them.
- **Cut off:** land an army stands on counts as supplied for as long as it
  stands there, so the army and the frontier joined to it stay when the trail
  home is cut, and the march goes on. Built 2027-01-01: Insurgents took one
  tile of a trail and four regiments were gone without a fight.
- **Cut-off land let go** still takes its flag and regiments with it: there is
  no way home.
- **Friendly land on the way** (2027-01-02, `regiments/regiment-friendly-crossing.ts`): a march with no other step
  toward its target walks its House's and its allies' land, 2 seconds a tile, and fights on from the far side. Before,
  an army stood still at the border of a House that had just sworn fealty. It never enters a target that has become an
  ally's.
- **Nearest rival** (owner 2027-01-01; `regiments/regiment-nearest-rival.ts`):
  the REGIMENTS push names the nearest rival House, which way it lies and how
  many tiles over land from the border, scouted or not, never the place. With
  no land route it names the nearest base's direction, across water. Looked up
  at most every 5 minutes per House online. Since 2027-01-02 it also gives the
  border tile it is measured from and the way to that rival's nearest
  garrisoned town, reached over its own or nobody's land (playtest round 15:
  drones flew out from the base into the sea, and a war found no town). Shown on the Regiments page, the
  Attack banner and an idle army's tracker row.
  **A stage of the way** (playtest round 18: three players beat the only camp
  in reach and sent the army home): the push adds `toward`, empty land up to 12
  tiles along the route and up to its border, never onto its land. With no enemy in
  reach, the Regiments page's one button and a row on the Attack banner march
  the army there. An ordinary march: it pays for its land, and its sight
  uncovers the way. It tells a little more than way and distance, since the
  route bends round mountains. A House whose land changed size is looked up
  again after 30 seconds.
- **Column caught:** columns don't fight on the march. A column only moves
  through land its House can route through, and stops if cut off (§5.3).

## 6. How it feeds the core loop

The core loop is **manpower → reach → garrisoned land → towns and slots →
buildings → more manpower**, with war as the second way to get land
(`docs/core-loop.md` §2).

| Core piece | Feeds regiments | Regiments feed back |
|---|---|---|
| Manpower pool | Raising and refilling cost pool manpower | Manpower that would be lost at the cap is stored as readiness |
| Towns and tiers | Command capacity grows with tier; towns train | A military reason to grow towns, and to use the Levy focus |
| FOOD slots | Regiments use a share | Another use for food alongside town growth and buildings |
| Muster flags → attack | Regiments march to flags and add to them | Captured towns raise manpower and command capacity |
| Vision | Columns and stationed regiments are visible | Observatories and beacons matter before a war |
| Coin | Rush training only | — |

Each refill gets a third choice besides **build** and **garrison**:
**train**. War preparation competes with development for the same manpower,
which is the trade-off the loop is missing. By the test in
`core-loop.md` §7.1, regiments are core: the conflict loop changes shape
without them.

Regiments don't change how neutral land is taken (reach, beacons, Expand,
Garrison), and they don't address "expansion goes flat in mid-game"
(`core-loop.md` §12, tension 1).

## 7. Phase 2: composition

Phase 2 only goes ahead if Phase 1 makes preparation more fun in playtests.

| Type | Needs | Beats | Side role |
|---|---|---|---|
| **Levy** | nothing | — (neutral) | The Phase 1 regiment. The cheap starting type |
| **Guard** | Titanium Weapons Factory; 1 TITANIUM slot | Raiders | Stationed shield radius +1 |
| **Gunners** | Umbrite Weapons Factory; 1 UMBRITE slot | Guard | ×1.25 attack against forts, on top of siege |
| **Raiders** | A powered Aether Tower; 1 CRYSTAL slot | Gunners | March at half the regiment march time |

- The types follow the owner's slot uses (Titanium for Weapons Factories and
  forts, Umbrite for Weapons Factories and siege, Crystal for Aether), and the
  lore already dresses soldiers by industry: "heavy House-coloured plate" for
  Titanium, "violet-cored rounds" for Umbrite.
- **Combat term:** a counter multiplies the attacker's odds ratio by
  `REGIMENT_COUNTER_MULT` (1.5). Mixed forces use the average of the
  pairings, weighted by each side's share and averaged in log space. The term
  applies only when regiments meet regiments, so only on tiles a regiment or
  flag shields. It shows as a **Composition** row in the odds breakdown, in
  the sim, the gateway preview and the client paint, like terrain rows.
- **Retraining:** a stationed regiment can retrain to another type in its
  town (the new type's slot, full training time).
- **Weapons Factory edge:** today `warIndustryEdge` gives ×2 when a House owns
  a factory type the other lacks. Stacked with composition, it would make
  Titanium and Umbrite count twice. Choose one: fold the edge into
  composition, or keep it only for fights with no regiments (owner
  question 6).

## 8. Example war

1. Over a week of peace, Osmond trains two Guard in a Great City on his
   eastern border. Each refill, part of his manpower goes to training instead
   of buildings.
2. Halric scouts the border with an Observatory and sees Guard. He trains
   Gunners in his two Cities behind the line, then plants a HOLD flag and
   calls them. Osmond's beacon sees the columns 25 minutes before they arrive.
3. Osmond calls Raiders from his AFC, 20 tiles away and 10 minutes at Raider
   speed, and attaches them to a HOLD flag that covers the threatened towns.
4. Halric's flag goes to **Take towns**. Every tile is still its own battle
   with today's animations. Into Guard alone his Gunners win 33% of Normal
   attacks; where Osmond's Raiders cover the tile they win 18%.
5. Halric stops after taking three tiles and changes target; his remaining
   Gunners march home. Osmond refills his Guard from the pool over the next
   refill.

## 9. Simulation

`docs/sims/regiments_sim.py` uses the live combat math: base 60 for a settled
tile, a 40% win chance at Normal effort, the shield rule, and the composition
term above. It is a line of plain settled tiles with no forts, terrain or
tech, so it shows direction, not balance.

**Tiles taken by a 600 manpower attacker, by defender stationed manpower:**

| Matchup | 0 | 300 | 600 | 1,200 |
|---|---|---|---|---|
| Neutral | 4.0 | 3.3 | 2.5 | 2.5 |
| Attacker counters (Gunners into Guard) | 4.0 | 3.7 | 3.3 | 3.3 |
| Attacker is countered (Guard into Gunners) | 4.0 | 2.9 | 1.8 | 1.8 |
| Balanced mix, either side | 4.0 | 3.3 | 2.5 | 2.5 |

**One Normal attack into a full shield:** neutral 25%, counter 33%,
countered 18%, no shield 40%.

What this shows:

- **Scouting pays.** A balanced mix is never countered and never counters,
  so it is the safe default. Specialising only pays when you have seen the
  enemy.
- **Defence stops scaling once it matches the attacker.** 1,200 stationed does
  no better than 600, so piling up troops doesn't make a House harder to
  crack than a matched defence. Forts stay the way to make defending cheap.
- **A counter is worth about a third more tiles, not a sure win.** At 1.5 the
  counter matters without settling fights on its own.

## 10. Implementation notes

- **State.** Regiments are player-owned records (id, home town key, strength,
  type, state: training, stationed, marching, attached, returning; route end
  times), not tile fields. Read `docs/agents/state-and-persistence-discipline.md`
  first. Records need snapshot persistence and event recovery. The flag
  records its regiment shares on `MusterState`.
- **Server cost.** The simulation runs on one worker thread. Training,
  marches and returns run on one timer per regiment, never a scan every tick.
  The march route is planned once per order. `MUSTER_MARCH_MAX_ROUTE_STEPS`
  (60) is too short for moves across a whole empire: use straight-line timing
  past the budget, as `musterTransitMs` already does when no route fits.
- **Shields.** The shield resolver gains stationed regiments as a source,
  keeping "the largest source wins, no stacking".
- **Counters.** Every skip or refusal path gets a counter (march stopped,
  refused for capacity, refused for FOOD, regiment lost on capture).
- **Client.** Town screen row ("Regiments 1/2 · Raise"), the AFC panel, the
  Flag menu's **Call regiments**, column overlays in the 2D canvas and true-3D
  renderers (guarded by `isTrue3DRendererActive()`), and the Godot client,
  which must match the web UI. Short HUD labels. Each user-visible step needs
  a `CLIENT_CHANGELOG_ENTRIES` entry.
- **Odds.** The sim, the gateway attack preview and the client's win-chance
  paint must agree on the regiment shield (and Phase 2's composition row),
  as they do for terrain.

## 11. AI

- Phase 1: an AI House raises regiments in towns whose manpower sits near its
  cap, stations them in towns closest to hostile borders, and calls them to
  its ADVANCE flags. Read `docs/agents/ai-guardrails.md` and
  `docs/agents/topics/ai-planner.md` first.
- AI regiments respect the AI build manpower floor
  (`ai-build-manpower-floor.ts`), as AI flags do.
- Phase 2: the AI trains a balanced mix, and counters when it sees an enemy
  column's types.

Home guard (2026-12-31): six-player playtest round 7 found no regiment in any
of 20 AI Houses, because one was only trained within 4 tiles of a hostile
border. Each AI House now keeps one regiment per home, and two more while it
borders a rival, trained at its emptiest home; a flag with fewer than two
regiments asks for more. The reserve rules are unchanged.

## 12. Lore

Lore reviewed (§10 Relay Beacons and reach, Coin and local production,
Frontier industry, Manpower and materials). If Phase 1 is accepted, these
canon additions go into `docs/lore/galactic-lore.md` in the same branch:

- A **regiment** is a formation of Ancillaries held ready on a command
  channel. Towns and the AFC carry those channels.
- Ancillaries move only where the command stream reaches, so regiments march
  inside reach.
- Bodies held ready eat: regiments draw on FOOD.
- Coin buys ready-made Ancillaries from the Court by orbital consignment; it
  never pays them.

## 13. Owner questions

1. Accept Phase 1 as scoped, and record the GDD §5 decision now or only
   before Phase 2?
2. Starting values: regiment size 100, training 45 minutes, march 60 s a tile,
   capacity Town 1 to Metropolis 4 and AFC 6.
3. Should the FOOD share rise with each regiment, so it brakes a leader the
   way Coin upkeep would have?
4. A captured town's regiments: fall back at half strength (proposed), or are
   they lost?
5. Should a regiment's march be visible to everyone who sees the route
   (proposed), or only near the border?
6. Phase 2: fold the Weapons Factory edge into composition, or keep it only
   for fights without regiments?
7. Raiders: Crystal and an Aether Tower (proposed), or no material at all,
   leaving Levy as the only type with no needs?

## Acceptance criteria (Phase 1)

- A House can raise a regiment in a town, see it train, and keep it across
  refills and days with no decay.
- A stationed regiment shields its town by the shield rule while its owner is
  offline, and its strength drops as it defends.
- A called regiment arrives at its flag after its march time and is spent by
  that flag's attacks in proportion; on Disband it walks home.
- Another House with vision of the route sees the column.
- Capacity, FOOD and capture rules behave as in §5, each with a counter.
- Both web renderers and the Godot client show regiments; the odds shown match
  the roll.

## Verification

- Unit tests for raising, capacity, FOOD, march timing, proportional spending,
  shield matching and capture, beside their modules.
- A run of `docs/sims/regiments_sim.py` with final values recorded here.
- A local gameplay check (`docs/agents/topics/agent-gameplay-testing.md`) of a
  prepared defence against a prepared attack.
- When delivered, rules move to `docs/game-mechanics.md`, the loop table to
  `docs/core-loop.md` §7, and lore to `docs/lore/galactic-lore.md`.
