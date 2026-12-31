class_name MarchOddsTest
extends RefCounted
## The March sheet's own win chance and notes against values worked out by hand
## from the web's formulas (packages/shared frontier-combat.ts defenderBattle,
## winChanceForTile; client-arrow-gesture-confirm-sheet.ts marchSheetNote):
## atk 10, defender mult m -> p = 100 / (100 + (10 m)^2), then the odds ratio
## is scaled by commit / floor and divided by 1 + shield / floor.

const W := 20
const H := 20
const NOW := 1.0e6
const TARGET := 5 * W + 5


static func _model(tiles: Dictionary, hills := {}, flags := {}) -> MarchOdds:
	return MarchOdds.new("me", W, H, func(index: int) -> Dictionary: return tiles.get(index, {}), func(index: int) -> bool: return hills.has(index), flags)


static func _enemy(extra := {}) -> Dictionary:
	var tile := {"ownerId": "foe", "ownershipState": "SETTLED", "terrain": "LAND"}
	tile.merge(extra, true)
	return tile


static func run(check: Callable) -> void:
	var near := func(a: float, b: float) -> bool: return absf(a - b) < 0.0001
	# Plain garrison: 1.3 -> 37.17%; Double (120 of 60) doubles the odds -> 54.20%.
	var plain := _model({TARGET: _enemy()})
	check.call(near.call(plain.chance(TARGET, 60.0, 60.0, NOW), 0.371747), "plain garrison reads 37%")
	check.call(near.call(plain.chance(TARGET, 120.0, 60.0, NOW), 0.542005), "double effort scales the odds to 54%")
	# A standing fort: 1.3 x 2.5 -> 8.65%. An unfinished one defends nothing; an upgrading one keeps its old tier in the perimeter only.
	var fort := _model({TARGET: _enemy({"fort": {"status": "active", "variant": "FORT", "ownerId": "foe"}})})
	check.call(near.call(fort.chance(TARGET, 60.0, 60.0, NOW), 0.086486), "an active fort drops the odds to 9%")
	var building := _model({TARGET: _enemy({"fort": {"status": "under_construction", "ownerId": "foe"}})})
	check.call(near.call(building.chance(TARGET, 60.0, 60.0, NOW), 0.371747), "a fort still being built adds nothing")
	# Hills: 1.3 x 1.2 -> 29.12%; fort and hills together -> 6.17%.
	var hilly := _model({TARGET: _enemy()}, {TARGET: true})
	check.call(near.call(hilly.chance(TARGET, 60.0, 60.0, NOW), 0.291240), "hills drop the odds to 29%")
	var both := _model({TARGET: _enemy({"fort": {"status": "active", "variant": "FORT", "ownerId": "foe"}})}, {TARGET: true})
	check.call(near.call(both.chance(TARGET, 60.0, 60.0, NOW), 0.061690), "fort and hills stack")
	# A neighbour's Fort shares a third of its bonus: 1.3 x 1.5 -> 20.82%; a fogged fort projects nothing.
	var neighbour := {"ownerId": "foe", "ownershipState": "SETTLED", "fort": {"status": "active", "variant": "FORT", "ownerId": "foe"}}
	var shielded := _model({TARGET: _enemy(), TARGET + 1: neighbour})
	check.call(near.call(shielded.chance(TARGET, 60.0, 60.0, NOW), 0.208225), "a fort's perimeter covers the next tile")
	var fogged_neighbour := neighbour.duplicate(true)
	fogged_neighbour["visibilityState"] = "FOGGED"
	check.call(near.call(_model({TARGET: _enemy(), TARGET + 1: fogged_neighbour}).chance(TARGET, 60.0, 60.0, NOW), 0.371747), "a fogged fort projects nothing")
	check.call(near.call(_model({TARGET: _enemy(), TARGET + 3: neighbour}).chance(TARGET, 60.0, 60.0, NOW), 0.371747), "a fort three tiles off is out of its perimeter")
	# Undefended frontier is a sure capture; ground held after a capture defends at 1.0 (hills 1.2 -> 40.98%) and takes effort.
	check.call(_model({TARGET: _enemy({"ownershipState": "FRONTIER"})}).chance(TARGET, 120.0, 60.0, NOW) == 1.0, "undefended frontier is a sure capture")
	var held := _model({TARGET: _enemy({"ownershipState": "FRONTIER", "captureHoldUntil": NOW + 5000.0})}, {TARGET: true})
	check.call(near.call(held.chance(TARGET, 60.0, 60.0, NOW), 0.409836) and near.call(held.chance(TARGET, 200.0, 60.0, NOW), 0.409836 / (1.0 - 0.409836) * 200.0 / 60.0 / (1.0 + 0.409836 / (1.0 - 0.409836) * 200.0 / 60.0)), "held ground defends and takes effort")
	# Town 1.3 x 1.2 = 29.12%; besieged (no ring plot of theirs, ours on one) x 0.75 -> 42.21%.
	var town := {TARGET: _enemy({"townType": "MARKET"})}
	check.call(near.call(_model(town).chance(TARGET, 60.0, 60.0, NOW), 0.291240) and not _model(town).besieged(TARGET), "a town defends harder")
	var sieged := town.duplicate(true)
	sieged[TARGET + 1] = {"ownerId": "me", "ownershipState": "FRONTIER", "terrain": "LAND"}
	check.call(_model(sieged).besieged(TARGET) and near.call(_model(sieged).chance(TARGET, 60.0, 60.0, NOW), 0.422137), "a besieged town is weaker")
	# The server's base replaces the estimate: 50% at double effort -> 66.67%. Effort buys nothing on plain frontier.
	check.call(near.call(plain.chance(TARGET, 120.0, 60.0, NOW, 0.5), 0.666667), "server odds scale with effort")
	var frontier := _model({TARGET: _enemy({"ownershipState": "FRONTIER"})})
	check.call(near.call(frontier.chance(TARGET, 200.0, 60.0, NOW, 0.5), 0.5), "extra manpower changes nothing on plain frontier")
	# A known HOLD flag within 3 divides the odds by 1 + shield / floor: 60 shield at 60 commit -> 22.83%; matched at 120 -> 37.17%.
	var flagged := _model({TARGET: _enemy()}, {}, {TARGET + 2: {"ownerId": "foe", "mode": "HOLD", "amount": 60}})
	check.call(near.call(flagged.chance(TARGET, 60.0, 60.0, NOW), 0.228311) and near.call(flagged.chance(TARGET, 120.0, 60.0, NOW), 0.371747), "a known shield divides the odds")
	var far_flag := _model({TARGET: _enemy()}, {}, {TARGET + 4: {"ownerId": "foe", "mode": "HOLD", "amount": 60}})
	check.call(near.call(far_flag.chance(TARGET, 60.0, 60.0, NOW), 0.371747), "a flag 4 tiles off shields nothing")
	# A fort raises the floor (300): the same 300 commit reads as the plain base odds.
	check.call(near.call(plain.chance(TARGET, 300.0, 300.0, NOW), 0.371747), "commit equal to the floor leaves the odds")
	_notes(check)
	_budget(check)


## Web client-march-budget.test.ts: a 1,000 march gives the garrison in front 250 and the town 750.
static func _budget(check: Callable) -> void:
	var tile_of := func(_index: int) -> Dictionary: return _enemy()
	var floor_of := func(_index: int) -> int: return 60
	var short := MarchBudget.plan([TARGET - 1], TARGET, 1000.0, 1000.0, 0.0, tile_of, floor_of, NOW)
	check.call(short["left"] == 750.0 and absf(float(short["ratios"][TARGET - 1]) - 250.0 / 60.0) < 0.001, "a fight on the way takes a quarter of the march")
	check.call(MarchBudget.line(short, true) == "On the way: 1 fight, ~250 manpower. ~750 left for the target.", "the sheet says what the way takes")
	check.call(MarchBudget.plan([TARGET - 1], TARGET, 1000.0, 1000.0, 400.0, tile_of, floor_of, NOW)["left"] == 1000.0, "a pool that refills the flag keeps the whole strike")
	check.call(MarchBudget.line(MarchBudget.plan([], TARGET, 500.0, 0.0, 0.0, tile_of, floor_of, NOW), true) == "", "nothing in the way says nothing")


static func _notes(check: Callable) -> void:
	var line := MarchNotes.tiles_along_line(0, 0, 3, 1)
	check.call(line == [Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 1), Vector2i(3, 1)], "Bresenham matches the web's line")
	var owner_at := func(x: int, _y: int) -> String: return {2: "foe", 1: "me"}.get(x, "")
	check.call(MarchNotes.fight_tiles(Vector2i(0, 0), Vector2i(3, 0), "me", owner_at) == [Vector2i(2, 0)], "only enemy tiles on the way are fights")
	check.call(MarchNotes.fill_line(60.0, 180.0, -1.0) == "Flag fills in ~1m · can be attacked while filling", "fill time rounds up to a minute")
	check.call(MarchNotes.fill_line(600.0, 180.0, 1000.0) == "Flag fills in ~4m · can be attacked while filling", "600 at 180/min is 4m")
	check.call(MarchNotes.fill_line(13000.0, 180.0, -1.0) == "Flag fills in ~1h 13m · can be attacked while filling", "an hour and minutes")
	check.call(MarchNotes.fill_line(100.0, 180.0, 50.0) == "Flag waits for manpower · can be attacked while filling" and MarchNotes.fill_line(0.0, 180.0, 50.0) == "", "short pool waits; nothing missing says nothing")
	check.call(MarchNotes.overfill_line(1000.0, 0.0, 200.0).begins_with("The flag fills to 250 and keeps") and MarchNotes.overfill_line(1000.0, 0.0, 150.0) == "", "the flag fills past the commitment by a cap step")
	var route := func(kinds: String) -> Array: return Array(kinds.split("")).map(func(kind: String) -> Array: return [{"C": "CLAIM", "F": "FIGHT"}[kind], 0.0])
	# Regression (run 12, pt-warlord): "Flag fills in ~5m" for a town that fell after 10m 23s.
	check.call(MarchNotes.strike_line(5.0, route.call("CCCCCCCFFFFFF")) == "Strikes in ~12m, 13 tiles away · can be attacked while filling", "the march's time counts the way there")
	check.call(MarchNotes.sheet_note("me", {}, 600.0, 1000.0, 1000.0, "foe", 1.0, "", "", false, route.call("CCF")).contains("3 tiles away") and MarchNotes.sheet_note("me", {}, 600.0, 100.0, 1000.0, "foe", 1.0, "", "", false, route.call("CCF")).contains("Flag waits"), "on the sheet, unless the pool can't fill the flag")
	# Review of #3432: a crossing took no time, and a march over the map's edge was read the long way round.
	check.call(MarchNotes.travel(Vector2i(99, 5), [Vector2i(0, 5), Vector2i(1, 5), Vector2i(21, 5)], "me", func(x: int, _y: int) -> String: return {0: "me", 21: "foe"}.get(x, ""), Vector2i(100, 100)) == [["OWN", 0.0], ["CLAIM", 0.0], ["FIGHT", 15.0]] and not MarchNotes.strike_line(0.0, route.call("F")).contains("filling"), "the march's time follows its route, crossings included")
	check.call(MarchNotes.growth_line([Vector2i(5, 5), Vector2i(40, 40)], [Vector2i(12, 12)], false) == "May pause growth 1h in 1 of your towns", "one town near the fight")
	check.call(MarchNotes.growth_line([Vector2i(5, 5), Vector2i(8, 9)], [Vector2i(12, 12)], false) == "May pause growth 1h in 2 of your towns" and MarchNotes.growth_line([Vector2i(5, 5)], [Vector2i(12, 12)], true) == "", "two towns; Citadel Reserves says nothing")
	var muster := {"ownerId": "me", "amount": 0, "capLevel": 0}
	var note := MarchNotes.sheet_note("me", muster, 600.0, 1000.0, 1000.0, "foe", 0.37, "May pause growth 1h in 1 of your towns")
	check.call(note == "⚠ %s\nFlag fills in ~4m · can be attacked while filling · The flag fills to 650 and keeps what the strike doesn't use for fights and claims on the way. · May pause growth 1h in 1 of your towns" % MarchNotes.MARCH_LAUNCH_TILE_RISK, "the risk is marked, then fill and growth share one line")
	check.call(MarchNotes.sheet_note("me", {"ownerId": "me", "amount": 600}, 600.0, 1000.0, 1000.0, "foe", 1.0, "") == "", "a certain win with a full flag has no notes")
	check.call(MarchNotes.claim_line([10.0, 25.0, 10.0], 0.0) == " · about 3 tiles to claim on the way: ~45 more manpower (10–25 each)" and MarchNotes.claim_line([], 10.0) == " · each tile claimed on the way costs 10 more manpower", "claim cost line")


## Reach preview on ground the player has not seen (web client-reach-overlay.ts
## computeLocalReachSet: `tile ? tile.terrain === "LAND" : true`): an unseen
## tile counts as land whatever worldgen holds there, so the preview never
## shows hidden coast; once the server sends the tile its real terrain counts.
static func run_reach(world: WorldData, check: Callable) -> void:
	var sea := -1
	for index in world.terrain.size():
		if world.terrain[index] == WorldData.TERRAIN_SEA:
			sea = index
			break
	var session := LiveSession.new()
	check.call(sea >= 0 and ReachDisk.land(session, world, sea), "an unseen sea tile counts as land in the reach preview")
	session.tiles[sea] = {"terrain": "SEA"}
	check.call(not ReachDisk.land(session, world, sea), "a received sea tile is water")
	session.free()
