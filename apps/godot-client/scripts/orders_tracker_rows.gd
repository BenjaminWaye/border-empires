class_name OrdersTrackerRows
extends RefCounted
## The tracker rows that come from the empire rather than from orders, as the
## web works them out: "AFC upgrade ready" under Needs you
## (client-hud-v2-tracker.ts trackerNeeds, readyAfcUpgradeCount), the "Next
## step" rows while manpower or coin runs low (client-hud-v2-next-step.ts,
## -next-step-sources.ts) and "Short N FOOD" with its fixes
## (client-hud-v2-food-shortage.ts). Rows are {title, sub, index}; index is
## the tile a tap centres, or -1.

const LOW_MANPOWER_SHARE := 0.25
const LOW_COIN_WAIT_MS := 12.0 * 3600000.0
const NEXT_STEP_CAP := 5
const FOOD_NEARBY_TILES := 15
const WAYSTATION_MANPOWER_GRANT := 1000
const SALVAGE_LOADS_PER_SITE := 3
const SALVAGE_TRIBUTE_MANPOWER := 1000.0
const MANUFACTORY_INSTANT_GOLD_BONUS := 10
const MANUFACTORY_MANPOWER := 150
const MANUFACTORY_TECH := "trade"
const BEACON_FIRST_TIER_COUNT := 5
const BEACON_FIRST_TIER_MANPOWER := 50
const BEACON_MANPOWER := 100
const HYPERFEED_TECH := "agriculture"
const HYDROGARDEN_YIELD := 3
const FOOD_YIELD := {"FARM": 1, "FISH": 2}
const FOOD_NAME := {"FARM": "grain", "FISH": "fish"}
const FOOD_TITLE := {"FARM": "Grain", "FISH": "Fish"}
## TOWN_MANPOWER_BY_TIER (packages/shared/src/config.ts): cap; regen is cap / 720 a minute.
const TOWN_MANPOWER := {"SETTLEMENT": 150, "TOWN": 300, "CITY": 450, "GREAT_CITY": 750, "METROPOLIS": 1350}
const BATCH_MINUTES := 240.0

var session: LiveSession
var world: WorldData
var _explore_stamp := Vector3i(-1, -1, -1)
var _explore_best := -1


func _init(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data


func _field(key: String) -> Variant:
	return session.player.get(key, session.init.get(key))


## readyAfcUpgradeCount: AFC upgrades the player can install now.
func afc_ready() -> int:
	var ruleset: Variant = _field("afcUpgradeRuleset")
	return HudScreenAfcText.ready_count(session, session.domain_choices, "", String(ruleset) if ruleset != null else "", _field("afcUpgradeInstallAllowed"))


func _home() -> int:
	return session.home


func _gap_distance(index: int) -> int:
	var home := _home()
	if home < 0:
		return 0
	var dx := absi(index % world.width - home % world.width)
	var dy := absi(index / world.width - home / world.width)
	return mini(dx, world.width - dx) + mini(dy, world.height - dy)


## The food scan measures without wrapping, as the web's does.
func _flat_distance(index: int) -> int:
	var home := _home()
	if home < 0:
		return 0
	return absi(index % world.width - home % world.width) + absi(index / world.width - home / world.width)


func _key(index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


func _place(index: int) -> String:
	var name := String(session.tile(index).get("townName", ""))
	return name if name != "" else "%d, %d" % [index % world.width, index / world.width]


## isManpowerLow: below the next Relay Beacon's price or a quarter of the cap.
func manpower_low() -> bool:
	var manpower := float(session.player.get("manpower", 0))
	var beacons := session.own_beacons.size()
	var beacon := BEACON_FIRST_TIER_MANPOWER if beacons < BEACON_FIRST_TIER_COUNT else BEACON_MANPOWER
	return manpower < beacon or manpower < float(session.player.get("manpowerCap", 0)) * LOW_MANPOWER_SHARE


## isCoinLow: the next Manifest is more than 12 h of income away.
func coin_low() -> bool:
	var owned: Array = session.player.get("techIds", [])
	var cost := -1.0
	for tech: Variant in session.tech_catalog:
		if not (tech is Dictionary) or tech.get("id") in owned:
			continue
		if cost < 0.0:
			var needs: Variant = tech.get("requirements", {})
			cost = float(needs.get("gold", -1)) if needs is Dictionary else -1.0
	var available := false
	for tech: Variant in session.tech_catalog:
		if not (tech is Dictionary) or tech.get("id") in owned or String(tech.get("lockedReason", "")) != "":
			continue
		var prereqs: Variant = tech.get("prereqIds")
		var met: bool = not (prereqs is Array) or (prereqs as Array).all(func(id: Variant) -> bool: return id in owned)
		var needs: Variant = tech.get("requirements", {})
		var payable: bool = needs is Dictionary and needs.get("canResearch") == true
		if (tech.get("id") in session.tech_choices if not session.tech_choices.is_empty() else met) or payable:
			available = true
			break
	if not available or cost < 0.0:
		return false
	var upkeep: Variant = session.player.get("upkeepPerMinute", {})
	var net := float(session.player.get("incomePerMinute", 0)) - (float(upkeep.get("gold", 0)) if upkeep is Dictionary else 0.0)
	var short := cost - float(session.player.get("gold", 0))
	if short <= 0.0:
		return false
	return net <= 0.0 or ceil(short / net) * 60000.0 > LOW_COIN_WAIT_MS


## nextStepsForState: fixes for whatever is low; empty when nothing is.
func next_steps() -> Array:
	var low_mp := manpower_low()
	var low_coin := coin_low()
	if not low_mp and not low_coin:
		return []
	var me := session.self_id
	var best := {}
	var towns := 0
	var has_manufactory := false
	# LiveTileBooks keeps the waystation, town and own-structure tiles, so
	# this never walks the whole map.
	for index: int in session.waystation_tiles:
		var tile: Dictionary = session.tiles[index]
		if bool(tile.get("fogged", false)):
			continue
		var owner := String(tile.get("ownerId", ""))
		var way: Variant = tile.get("waystation")
		if way is Dictionary and not bool(way.get("activated", false)):
			if owner == me:
				_nearer(best, "own_way", index)
			elif owner == "":
				_nearer(best, "open_way", index)
	for index: int in session.town_tiles:
		var tile: Dictionary = session.tiles[index]
		if bool(tile.get("fogged", false)):
			continue
		var owner := String(tile.get("ownerId", ""))
		if owner == "":
			_nearer(best, "town", index)
		if owner != me:
			continue
		if String(tile.get("ownershipState", "")) == "SETTLED":
			towns += 1
		if session.has_tech(MANUFACTORY_TECH) and String(tile.get("townPopulationTier", "SETTLEMENT")) not in ["", "SETTLEMENT"] and String(tile.get("ownershipState", "")) == "SETTLED":
			_nearer(best, "manufactory", index)
	for index: int in session.own_works:
		var tile: Dictionary = session.tiles[index]
		if bool(tile.get("fogged", false)):
			continue
		var works: Variant = tile.get("economicStructure")
		if String(session.own_works[index]) == "MANUFACTORY":
			has_manufactory = true
		# salvageTributeStatus with no reason: working, garrisoned, loads left, room for manpower.
		if String(session.own_works[index]) == "RECLAMATION_WORKS" and String(tile.get("resource", "")) == "PRECURSOR_SALVAGE" and String(works.get("ownerId", me)) == me \
				and String(works.get("status", "")) == "active" and String(tile.get("ownershipState", "")) == "SETTLED" and _loads(works) > 0 and _tribute() > 0:
			_nearer(best, "salvage", index)
	var steps: Array = []
	if low_mp:
		if best.has("town"):
			var town: int = best["town"]
			var tier := String(session.tile(town).get("townPopulationTier", "SETTLEMENT"))
			var cap := float(TOWN_MANPOWER.get(tier, 0))
			var weight := 1.0 if towns < 5 else (0.5 if towns < 15 else 0.2)
			steps.append({"title": "Take a neutral town", "sub": "%s · +%s MP once settled · +%s per batch" % [_place(town), _mp(roundi(cap)), _mp(roundi(cap / 720.0 * weight * BATCH_MINUTES))], "index": town})
		var way := int(best.get("own_way", best.get("open_way", -1)))
		if way >= 0:
			var odds := "1 in 6 chance of +%s MP" % _mp(WAYSTATION_MANPOWER_GRANT)
			steps.append({"title": "Activate a waystation", "sub": odds, "index": way} if best.has("own_way") else {"title": "Claim a waystation", "sub": "Expand To it, then Activate · " + odds, "index": way})
		if best.has("salvage"):
			var works: Dictionary = session.tile(best["salvage"]).get("economicStructure", {})
			steps.append({"title": "Ship salvage to the Court", "sub": "+%s MP · %d of %d loads left" % [_mp(_tribute()), _loads(works), SALVAGE_LOADS_PER_SITE], "index": best["salvage"]})
		if steps.is_empty():
			var explore := _explore_target()
			if explore >= 0:
				steps.append({"title": "Explore", "sub": "Find a town, waystation or salvage · scout drone", "index": explore})
	if low_coin and best.has("manufactory"):
		steps.append({"title": "Build another Manufactory" if has_manufactory else "Build a Manufactory", "sub": "%d MP · +%d Coin when built · %s" % [MANUFACTORY_MANPOWER, MANUFACTORY_INSTANT_GOLD_BONUS, _place(best["manufactory"])], "index": best["manufactory"]})
	return steps.slice(0, NEXT_STEP_CAP)


func _loads(works: Dictionary) -> int:
	return maxi(0, SALVAGE_LOADS_PER_SITE - maxi(0, int(floor(float(works.get("salvageLoadsShipped", 0))))))


## salvageTributeManpower: one load's delivery, never above the cap.
func _tribute() -> int:
	var room := float(session.player.get("manpowerCap", 0)) - float(session.player.get("manpower", 0))
	return roundi(maxf(0.0, minf(room, SALVAGE_TRIBUTE_MANPOWER)))


func _nearer(best: Dictionary, key: String, index: int) -> void:
	if not best.has(key) or _gap_distance(index) < _gap_distance(best[key]):
		best[key] = index


func _mp(value: int) -> String:
	var text := str(absi(value))
	var out := ""
	while text.length() > 3:
		out = "," + text.right(3) + out
		text = text.left(text.length() - 3)
	return ("-" if value < 0 else "") + text + out


## The nearest ground never explored beside ground we know. Walks every known
## tile, so the answer is kept until the known ground or home changes.
func _explore_target() -> int:
	var stamp := Vector3i(session.tiles.size(), session.explored.size(), session.home)
	if stamp == _explore_stamp:
		return _explore_best
	_explore_stamp = stamp
	var best := -1
	for index: int in session.tiles:
		for offset: Vector2i in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var near := world.index_of(posmod(index % world.width + offset.x, world.width), posmod(index / world.width + offset.y, world.height))
			if not session.explored.has(near) and (best < 0 or _gap_distance(near) < _gap_distance(best)):
				best = near
	_explore_best = best
	return best


## FOOD demand above supply: {short, steps, fix} or empty.
func food() -> Dictionary:
	var slots: Variant = session.player.get("resourceSlots", {})
	if not (slots is Dictionary):
		return {}
	var short := int(round(float(slots.get("demand", {}).get("FOOD", 0)) - float(slots.get("supply", {}).get("FOOD", 0))))
	if short <= 0:
		return {}
	var me := session.self_id
	var hyperfeed := session.has_tech(HYPERFEED_TECH)
	var found := {}
	var garrisons := 0
	var busy := {}
	for entry: Variant in session.player.get("devQueue", []):
		if entry is Dictionary:
			busy[String(entry.get("tileKey", ""))] = true
	for entry: Variant in session.player.get("pendingSettlements", []):
		if entry is Dictionary:
			busy["%d,%d" % [int(entry.get("x", 0)), int(entry.get("y", 0))]] = true
	# Only FOOD tiles and AFC tiles matter here (LiveTileBooks keeps both).
	for index: int in session.food_tiles:
		var tile: Dictionary = session.tiles[index]
		if bool(tile.get("fogged", false)):
			continue
		var resource := String(tile.get("resource", ""))
		var owner := String(tile.get("ownerId", ""))
		if resource in FOOD_YIELD:
			var in_reach := session.reach.has(_key(index))
			if owner == me and String(tile.get("ownershipState", "")) == "FRONTIER":
				if not busy.has(_key(index)) and (in_reach or tile.has("town") or tile.has("dockId")):
					garrisons += 1
					_nearer_flat(found, "garrison", index)
			elif owner == "" and _flat_distance(index) <= FOOD_NEARBY_TILES:
				_nearer_flat(found, "expand" if in_reach else "outside", index)
	for index: int in session.afc_tiles:
		var tile: Dictionary = session.tiles[index]
		if bool(tile.get("fogged", false)):
			continue
		var afc: Variant = tile.get("afc")
		if afc is Dictionary and String(afc.get("ownerId", "")) == me and String(afc.get("status", "")) == "active":
			_nearer_flat(found, "afc", index)
	var steps: Array = []
	if found.has("garrison"):
		var at: int = found["garrison"]
		var kind := String(session.tile(at).get("resource", ""))
		steps.append({"title": "Garrison %s" % FOOD_NAME[kind], "sub": _yield(kind, hyperfeed) + (" · %d in reach" % garrisons if garrisons > 1 else ""), "index": at})
	if found.has("expand"):
		var at: int = found["expand"]
		var kind := String(session.tile(at).get("resource", ""))
		steps.append({"title": "Expand to %s" % FOOD_NAME[kind], "sub": _yield(kind, hyperfeed) + " · then garrison", "index": at})
	if found.has("outside") and not found.has("expand"):
		var at: int = found["outside"]
		var kind := String(session.tile(at).get("resource", ""))
		var tiles := _flat_distance(at)
		steps.append({"title": "%s outside reach" % FOOD_TITLE[kind], "sub": "%s · %d tile%s out · needs a Relay Beacon" % [_yield(kind, hyperfeed), tiles, "" if tiles == 1 else "s"], "index": at})
	if not found.has("garrison") and not found.has("expand") and not found.has("outside") and found.has("afc"):
		steps.append({"title": "Scout for food", "sub": "No grain or fish nearby · drone from AFC", "index": found["afc"]})
	var garden := HudScreenTownFoodGarden.new(session, short)
	if not garden.step().is_empty():
		steps.append(garden.step())
	var plots := HudScreenTownFoodPlots.step(session, hyperfeed, garden.left) if garden.left > 0 else {}  # "Build N Farm Plots (k plots free)"
	if not plots.is_empty():
		steps.append(plots)
	var fix := {}
	if found.has("garrison"):
		fix = {"label": "Garrison %s" % FOOD_NAME[String(session.tile(found["garrison"]).get("resource", ""))], "index": found["garrison"]}
	elif found.has("expand"):
		fix = {"label": "Expand to %s" % FOOD_NAME[String(session.tile(found["expand"]).get("resource", ""))], "index": found["expand"]}
	elif not garden.fix().is_empty():
		fix = garden.fix()  # "Build Hydrogarden" (primaryFoodFix "garden")
	else:
		fix = HudScreenTownFoodPlots.fix(session, garden.left)  # "Build N Farm Plots" (primaryFoodFix "plots")
	return {"short": short, "steps": steps, "fix": fix}


func _nearer_flat(best: Dictionary, key: String, index: int) -> void:
	if not best.has(key) or _flat_distance(index) < _flat_distance(best[key]):
		best[key] = index


func _yield(kind: String, hyperfeed: bool) -> String:
	var amount: int = FOOD_YIELD[kind] + (1 if kind == "FISH" and hyperfeed else 0)
	return "+%d FOOD%s" % [amount, " · %d with Hydrogarden" % HYDROGARDEN_YIELD if kind == "FARM" and hyperfeed else ""]
