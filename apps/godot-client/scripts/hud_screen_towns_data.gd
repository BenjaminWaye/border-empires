class_name HudScreenTownsData
extends RefCounted
## The Towns table's rows and town-focus rules, as the web client derives
## them (client-town-list.ts, client-town-focus*.ts, shared town-focus.ts,
## manpower-refill.ts, town-terrain-profile.ts, biota-town-output.ts).

const FOCUSES := ["BALANCED", "GROWTH", "LEVY", "COMMERCE"]
const FOCUS_NAMES := {"BALANCED": "Balanced", "GROWTH": "Growth", "LEVY": "Levy", "COMMERCE": "Commerce"}
## [growth, manpowerRegen, coin]
const MULT := {"BALANCED": [1.0, 1.0, 1.0], "GROWTH": [1.2, 0.9, 0.9], "LEVY": [0.9, 1.2, 0.9], "COMMERCE": [0.9, 0.9, 1.2]}
const MAX_TILES_PER_COMMAND := 100
const REFILL_WINDOW_MS := 4.0 * 60.0 * 60.0 * 1000.0
const LOCK_CLOCK_MARGIN_MS := 30000.0
const TIER_LABELS := {"METROPOLIS": "Monumental City", "GREAT_CITY": "Great City", "SETTLEMENT": "Settlement", "TOWN": "Town"}
const TIER_TARGETS := {"SETTLEMENT": 10000.0, "TOWN": 100000.0, "CITY": 1000000.0, "GREAT_CITY": 5000000.0}
const TIER_MANPOWER := {"SETTLEMENT": 150.0, "TOWN": 300.0, "CITY": 450.0, "GREAT_CITY": 750.0, "METROPOLIS": 1350.0}
## Terrain profile -> manpower regeneration multiplier.
const TERRAIN_REGEN := {"TUNDRA": 0.55, "DESERT": 0.6, "GRASS": 1.0, "COASTAL_DESERT": 0.6}
const SETTLEMENT_GOLD_PER_MIN := 2.0 / 288.0
const DOCK_GOLD_PER_MIN := 0.5 / 288.0
const STRUCTURES := ["observatory", "siegeBattery", "economicStructure"]


static func number(value: Variant) -> bool:
	return (value is float or value is int) and is_finite(float(value))


static func shown_focus(town: Dictionary) -> String:
	return String(town.get("pendingFocus", town.get("focus", "BALANCED")))


## Ms left on a town's focus lock as the client honours it; 0 when free.
static func locked_in_ms(town: Dictionary, now: float) -> float:
	var until: Variant = town.get("focusLockedUntil")
	if not number(until) or float(until) <= now - LOCK_CLOCK_MARGIN_MS:
		return 0.0
	return maxf(0.0, float(until) + LOCK_CLOCK_MARGIN_MS - now)


## The player's next refill boundary (FNV-1a offset into the 4h window).
static func next_refill_at(player_id: String, now: float) -> float:
	var hash := 0x811c9dc5
	for i: int in player_id.length():
		hash = ((hash ^ player_id.unicode_at(i)) * 0x01000193) & 0xFFFFFFFF
	var offset := float(hash % int(REFILL_WINDOW_MS))
	return floorf((now - offset) / REFILL_WINDOW_MS) * REFILL_WINDOW_MS + offset + REFILL_WINDOW_MS


## "1h 12m" or "37m".
static func lock_text(ms: float) -> String:
	var minutes := maxi(1, int(ceil(ms / 60000.0)))
	return "%dh %02dm" % [minutes / 60, minutes % 60] if minutes >= 60 else "%dm" % minutes


static func _percent(mult: float) -> String:
	return "%s%d%%" % ["+" if mult >= 1.0 else "−", int(round(absf(mult - 1.0) * 100.0))]


## "MP +20% · Coin −10% · Growth −10%".
static func focus_rule(focus: String) -> String:
	var mult: Array = MULT[focus]
	var outputs := [[1, "MP"], [2, "Coin"], [0, "Growth"]]
	var gains := PackedStringArray()
	var costs := PackedStringArray()
	for output: Array in outputs:
		var value: float = mult[output[0]]
		if value > 1.0:
			gains.append("%s %s" % [output[1], _percent(value)])
		elif value < 1.0:
			costs.append("%s %s" % [output[1], _percent(value)])
	if gains.is_empty():
		return "Baseline: no bonus, no cost"
	gains.append_array(costs)
	return " · ".join(gains)


## The town as if `focus` (default: the shown one) were already applied.
static func at_focus(tile: Dictionary, focus := "") -> Dictionary:
	var town: Variant = tile.get("town")
	if not (town is Dictionary):
		return tile
	var target := focus if focus != "" else shown_focus(town)
	var applied_focus := String(town.get("focus", "BALANCED"))
	if target == applied_focus and not town.has("pendingFocus"):
		return tile
	var applied: Array = MULT.get(applied_focus, MULT["BALANCED"])
	var next: Array = MULT.get(target, MULT["BALANCED"])
	var coin_ratio: float = next[2] / applied[2]
	var growth_ratio: float = next[0] / applied[0]
	var projected: Dictionary = town.duplicate()
	for key: String in ["pendingFocus", "pendingFocusAt", "focus"]:
		projected.erase(key)
	if target != "BALANCED":
		projected["focus"] = target
	if number(town.get("goldPerMinute")):
		projected["goldPerMinute"] = float(town["goldPerMinute"]) * coin_ratio
	if number(town.get("populationGrowthPerMinute")):
		projected["populationGrowthPerMinute"] = float(town["populationGrowthPerMinute"]) * growth_ratio
	var out: Dictionary = tile.duplicate()
	out["town"] = projected
	var rate: Variant = tile.get("yieldRate")
	if rate is Dictionary and number(rate.get("goldPerMinute")):
		var town_gold := float(town["goldPerMinute"]) if number(town.get("goldPerMinute")) else 0.0
		var moved: Dictionary = rate.duplicate()
		moved["goldPerMinute"] = float(rate["goldPerMinute"]) + town_gold * (coin_ratio - 1.0)
		out["yieldRate"] = moved
	return out


## One tile's coin per minute (client-coin-income.ts tileCoinPerMinute).
static func coin_per_minute(tile: Dictionary, now: float) -> float:
	var rate: Variant = tile.get("yieldRate")
	var rate_gold := float(rate["goldPerMinute"]) if rate is Dictionary and number(rate.get("goldPerMinute")) else 0.0
	var dock := String(tile.get("dockId", "")) != ""
	if dock and rate is Dictionary:
		return rate_gold
	var town: Variant = tile.get("town")
	var gold := 0.0
	if town is Dictionary:
		var tier := String(town.get("populationTier", ""))
		if number(town.get("goldPerMinute")) and float(town["goldPerMinute"]) > 0.0001:
			gold = float(town["goldPerMinute"])
		elif tier == "" or tier == "SETTLEMENT":
			gold = SETTLEMENT_GOLD_PER_MIN
	if dock:
		gold += DOCK_GOLD_PER_MIN
	var sabotage: Variant = tile.get("sabotage")
	if sabotage is Dictionary and float(sabotage.get("endsAt", 0)) > now:
		gold *= clampf(float(sabotage.get("outputMultiplier", 1)), 0.0, 1.0)
	if gold >= 0.0001:
		return snappedf(gold, 0.000001)
	if town is Dictionary and number(town.get("goldPerMinute")):
		return 0.0
	return rate_gold


## The town's own manpower per refill under its shown focus.
static func manpower_per_refill(tile: Dictionary, key: String, biome: int, biota_towns: Array) -> float:
	var town: Dictionary = tile["town"]
	var stored := String(town.get("terrainProfile", ""))
	var profile := stored
	if profile == "":
		profile = "TUNDRA" if biome == 3 else ("DESERT" if biome == 1 or biome == 2 else "GRASS")
	var coastal := bool(town.get("coastal", false)) or stored == "COASTAL_DESERT" or (stored == "" and biome == 2)
	var terrain: float = float(TERRAIN_REGEN.get(profile, 1.0)) * (1.2 if coastal else 1.0)
	var tier := String(town.get("populationTier", ""))
	var regen: float = float(TIER_MANPOWER.get(tier, 0.0)) / 720.0 * terrain
	for entry: Variant in biota_towns:
		if entry is Dictionary and String(entry.get("tileKey", "")) == key and float(entry.get("needed", 0)) > 0.0:
			var share := clampf(float(entry.get("received", 0)) / float(entry["needed"]), 0.0, 1.0)
			if share < 1.0:
				var base: float = float(TIER_MANPOWER["TOWN"]) / 720.0 * terrain
				regen = base + (regen - base) * share
	return regen * float(MULT.get(shown_focus(town), MULT["BALANCED"])[1]) * (REFILL_WINDOW_MS / 60000.0)


static func ring_radius(tier: String) -> int:
	return 2 if tier in ["CITY", "GREAT_CITY", "METROPOLIS"] else 1


static func _settled_mine(state: Dictionary, me: String) -> bool:
	return String(state.get("ownerId", "")) == me and String(state.get("ownershipState", "")) == "SETTLED"


## Support-ring tiles open for a new building; -1 for a Settlement.
static func open_slots(session: LiveSession, index: int, me: String) -> int:
	var world := session.world
	var tier := String(session.tiles[index]["town"].get("populationTier", ""))
	if tier == "" or tier == "SETTLEMENT":
		return -1
	var x := index % world.width
	var y := index / world.width
	var radius := ring_radius(tier)
	var open := 0
	for dy: int in range(-radius, radius + 1):
		for dx: int in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var sx := posmod(x + dx, world.width)
			var sy := posmod(y + dy, world.height)
			var state: Dictionary = session.tiles.get(sy * world.width + sx, {})
			if not _settled_mine(state, me) or state.get("town") is Dictionary:
				continue
			if STRUCTURES.any(func(kind: String) -> bool: return state.get(kind) is Dictionary):
				continue
			if _landmark_near(session, sx, sy):
				continue
			if _assigned_town(session, sx, sy, me) == index:
				open += 1
	return open


static func _landmark_near(session: LiveSession, x: int, y: int) -> bool:
	var world := session.world
	for dy: int in range(-1, 2):
		for dx: int in range(-1, 2):
			var state: Dictionary = session.tiles.get(posmod(y + dy, world.height) * world.width + posmod(x + dx, world.width), {})
			for mark: String in ["afc", "naturalWonder"]:
				var value: Variant = state.get(mark)
				if value != null and not (value is bool and value == false):
					return true
	return false


## The town a support tile belongs to: the closest, then the lower (x, y).
static func _assigned_town(session: LiveSession, x: int, y: int, me: String) -> int:
	var world := session.world
	var best := -1
	var best_rank := [99, 0, 0]
	for dy: int in range(-2, 3):
		for dx: int in range(-2, 3):
			if dx == 0 and dy == 0:
				continue
			var tx := posmod(x + dx, world.width)
			var ty := posmod(y + dy, world.height)
			var at := ty * world.width + tx
			var state: Dictionary = session.tiles.get(at, {})
			var town: Variant = state.get("town")
			if not (town is Dictionary) or not _settled_mine(state, me):
				continue
			var tier := String(town.get("populationTier", ""))
			var distance := maxi(absi(dx), absi(dy))
			if tier == "SETTLEMENT" or distance > ring_radius(tier):
				continue
			var rank := [distance, tx, ty]
			if rank < best_rank:
				best_rank = rank
				best = at
	return best


## Tile keys whose garrison is under way, queued or planned.
static func garrisoning(player: Dictionary) -> Dictionary:
	var keys := {}
	for field: String in ["pendingSettlements", "autoSettlementQueue", "devQueue"]:
		var list: Variant = player.get(field)
		if not (list is Array):
			continue
		for entry: Variant in list:
			if not (entry is Dictionary):
				continue
			if field == "devQueue" and String(entry.get("kind", "")) != "SETTLE":
				continue
			if entry.has("tileKey"):
				keys[String(entry["tileKey"])] = true
			elif entry.has("x") and entry.has("y"):
				keys["%d,%d" % [int(entry["x"]), int(entry["y"])]] = true
	return keys


## Every town we own, as the table shows it. `preview` maps "x,y" to a focus
## picked but not confirmed: its row shows that focus's figures in place.
static func rows(session: LiveSession, preview := {}) -> Array:
	var out: Array = []
	var me := session.self_id
	var now := session.now_ms()
	var world := session.world
	var planned := garrisoning(session.player)
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	var biota: Variant = breakdown.get("biotaTowns") if breakdown is Dictionary else null
	var biota_towns: Array = biota if biota is Array else []
	for index: int in session.own_towns:
		var live: Dictionary = session.tiles.get(index, {})
		if not (live.get("town") is Dictionary) or String(live.get("ownerId", "")) != me or bool(live.get("fogged", false)):
			continue
		var x := index % world.width
		var y := index / world.width
		var key := "%d,%d" % [x, y]
		var shown := at_focus(live)
		var sorted_town: Dictionary = shown["town"]
		var tile := at_focus(shown, String(preview[key])) if preview.has(key) else shown
		var town: Dictionary = tile["town"]
		var tier := String(town.get("populationTier", ""))
		var garrisoned := not (String(live.get("ownershipState", "")) == "FRONTIER" and not planned.has(key))
		var target: float = float(TIER_TARGETS.get(tier, town.get("maxPopulation", 0)))
		var upgrade: Variant = town.get("nextPopulationTierUpgrade")
		if upgrade is Dictionary and number(upgrade.get("requiredPopulation")):
			target = float(upgrade["requiredPopulation"])
		var biome := int(world.biome[index]) if index < world.biome.size() else 0
		var plots := ""
		if town.get("isFed") != false and tier != "SETTLEMENT" and number(town.get("supportCurrent")) and number(town.get("supportMax")):
			if float(town["supportMax"]) > 0.0 and float(town["supportCurrent"]) < float(town["supportMax"]):
				plots = "%d/%d plots garrisoned" % [int(town["supportCurrent"]), int(town["supportMax"])]
		var fed: bool = town.get("isFed") != false
		out.append({
			"index": index, "key": key, "town": live["town"],
			"name": String(town.get("name", live.get("townName", "Town %d, %d" % [x, y]))),
			"tier": String(TIER_LABELS.get(tier, "City")),
			"gold": coin_per_minute(tile, now), "sort_gold": coin_per_minute(shown, now),
			"pending": String(live.get("ownershipState", "")) == "SETTLED" and not (String(live.get("dockId", "")) != "" and live.get("yieldRate") is Dictionary) and town.get("isFed") == true and tier != "" and tier != "SETTLEMENT" and not number(town.get("goldPerMinute")),
			"population": float(town["population"]) if number(town.get("population")) else 0.0,
			"target": target,
			"growth": float(town["populationGrowthPerMinute"]) if number(town.get("populationGrowthPerMinute")) else 0.0,
			"sort_growth": float(sorted_town["populationGrowthPerMinute"]) if number(sorted_town.get("populationGrowthPerMinute")) else 0.0,
			"manpower": manpower_per_refill(tile, key, biome, biota_towns) if garrisoned else 0.0,
			"sort_manpower": manpower_per_refill(shown, key, biome, biota_towns) if garrisoned else 0.0,
			"fed": fed, "garrisoned": garrisoned,
			"warning": "Not garrisoned" if not garrisoned else ("" if fed else "Unfed"),
			"plots": plots if plots != "" else no_coin_note(live["town"]),
			"slots": open_slots(session, index, me),
			"paused": town.get("isFed") == false or (float(town["populationGrowthPerMinute"]) if number(town.get("populationGrowthPerMinute")) else 0.0) <= 0.0,
			"locked": locked_in_ms(live["town"], now),
			"active": shown_focus(live["town"]),
		})
	return out


## TOWN_UPKEEP_PER_DAY (server-game-constants.ts): coin a garrisoned town costs a day.
const UPKEEP_PER_DAY := {"TOWN": 2, "CITY": 6, "GREAT_CITY": 18, "METROPOLIS": 36}


static func upkeep_per_day(tier: String) -> int:
	return int(UPKEEP_PER_DAY.get(tier, 0))


## Why a fed town with every plot garrisoned still makes no coin: it has no working coin building yet; "" when it earns or isn't known.
static func no_coin_note(town: Dictionary) -> String:
	var tier := String(town.get("populationTier", ""))
	if town.get("isFed") == false or upkeep_per_day(tier) == 0 or not number(town.get("goldPerMinute")) or float(town["goldPerMinute"]) > 0.0001:
		return ""
	return "No coin building · −%d/day" % upkeep_per_day(tier)


static func sort_rows(list: Array, key: String, descending: bool) -> Array:
	var field: String = {"gold": "sort_gold", "manpower": "sort_manpower", "population": "population", "growth": "sort_growth", "slots": "slots"}[key]
	var sorted := list.duplicate()
	sorted.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if key == "slots" and (int(a["slots"]) < 0) != (int(b["slots"]) < 0):
			return int(b["slots"]) < 0
		var left := maxf(float(a[field]), 0.0) if key == "slots" else float(a[field])
		var right := maxf(float(b[field]), 0.0) if key == "slots" else float(b[field])
		if left != right:
			return left > right if descending else left < right
		return String(a["name"]).naturalnocasecmp_to(String(b["name"])) < 0)
	return sorted
