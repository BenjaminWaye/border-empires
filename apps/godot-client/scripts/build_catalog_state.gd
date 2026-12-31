class_name BuildCatalogState
extends RefCounted
## What the build list reads about the player and the map, ported from the
## web's helpers: tech and installed AFC modules (client-afc-module-access.ts),
## prices and times after AFC and tech effects (client-structure-manpower-cost.ts,
## client-build-speed.ts, client-relay-beacon-build-time.ts,
## client-app-runtime-display-support.ts structureCostText), resource slots and
## their reasons (client-resource-slot-gate.ts, -reason.ts), upkeep text
## (client-structure-upkeep-text.ts) and town support rings
## (client-support-structures.ts, shared town-support-ring.ts). The fixed
## tables come from data/build_catalog.json (tools/export-build-catalog.mjs).

const CATALOG_PATH := "res://data/build_catalog.json"
const FORT_TYPES := ["FORT", "PALISADE", "TITANIUM_BASTION", "THUNDER_BASTION"]

static var _data := {}

var session: LiveSession
var world: WorldData
## Own-structure counts for this pass (one scan of the map per list).
var _counts := {}
var _modules := {}


static func data() -> Dictionary:
	if _data.is_empty():
		var text := FileAccess.get_file_as_string(CATALOG_PATH)
		var parsed: Variant = JSON.parse_string(text)
		_data = parsed if parsed is Dictionary else {"actions": {}, "structures": {}}
		# JSON null reads back as null: an action without a tech or structure reads "".
		for entry: Variant in _data.get("actions", {}).values():
			for key: String in ["tech", "structure"]:
				if entry is Dictionary and entry.get(key) == null:
					entry[key] = ""
	return _data


static func structure(type: String) -> Dictionary:
	var entry: Variant = data().get("structures", {}).get(type)
	return entry if entry is Dictionary else {}


static func action(id: String) -> Dictionary:
	var entry: Variant = data().get("actions", {}).get(id)
	return entry if entry is Dictionary else {}


func _init(live: LiveSession) -> void:
	session = live
	world = live.world
	_scan()


func me() -> String:
	return session.self_id


## One pass over our tiles: how many of each structure we own, and which AFC
## modules sit on our active, garrisoned AFCs.
func _scan() -> void:
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		var any: Variant = tile.get("economicStructure")
		if any is Dictionary and _monument(String(any.get("type", ""))):
			_counts["ANY:" + String(any["type"])] = 1
		if String(tile.get("ownerId", "")) != me():
			continue
		for key: String in ["fort", "observatory", "siegeBattery"]:
			if tile.get(key) is Dictionary:
				var kind := {"fort": "FORT", "observatory": "OBSERVATORY", "siegeBattery": "SIEGE_BATTERY"}[key] as String
				_counts[kind] = int(_counts.get(kind, 0)) + 1
				if key == "observatory" and String(tile[key].get("status", "")) in ["active", "under_construction"]:
					_counts["OBSERVATORY_LIVE"] = int(_counts.get("OBSERVATORY_LIVE", 0)) + 1
		var works: Variant = tile.get("economicStructure")
		if works is Dictionary:
			var type := String(works.get("type", ""))
			_counts[type] = int(_counts.get(type, 0)) + 1
			if String(works.get("ownerId", me())) == me() and String(works.get("status", "")) in ["active", "under_construction"]:
				_counts["LIVE:" + type] = int(_counts.get("LIVE:" + type, 0)) + 1
			if String(works.get("ownerId", me())) == me() and String(works.get("status", "")) == "active":
				_counts["ACTIVE:" + type] = int(_counts.get("ACTIVE:" + type, 0)) + 1
		var afc: Variant = tile.get("afc")
		if afc is Dictionary and String(tile.get("ownershipState", "")) == "SETTLED" and String(afc.get("status", "")) == "active" and String(afc.get("ownerId", me())) == me():
			_counts["AFC"] = int(_counts.get("AFC", 0)) + 1
			for module: Variant in afc.get("modules", []):
				_modules[String(module)] = true
		elif afc is Dictionary:
			_counts["AFC"] = int(_counts.get("AFC", 0)) + 1


func owned(type: String) -> int:
	return int(_counts.get(type, 0))


## An active or building structure of `type` of ours anywhere (monument parts).
func owned_live(type: String) -> int:
	return int(_counts.get("LIVE:" + type, 0))


## A monument of `type` anywhere on the map, anyone's.
func built_anywhere(type: String) -> bool:
	return _counts.has("ANY:" + type)


func owned_active(type: String) -> int:
	return int(_counts.get("ACTIVE:" + type, 0))


func techs() -> Array:
	var ids: Variant = session.player.get("techIds")
	return ids if ids is Array else []


func domains() -> Array:
	var ids: Variant = session.player.get("domainIds")
	return ids if ids is Array else []


func researched(tech: String) -> bool:
	return tech in techs()


func module_installed(tech: String) -> bool:
	return _modules.has(tech)


## hasBuildTech: researched, or a module copy installed on an active AFC.
func has_build_tech(tech: String) -> bool:
	return researched(tech) or module_installed(tech)


func tech_name(tech: String) -> String:
	for entry: Variant in session.tech_catalog:
		if entry is Dictionary and String(entry.get("id", "")) == tech:
			return String(entry.get("name", tech))
	return tech


func is_module(tech: String) -> bool:
	for entry: Variant in session.tech_catalog:
		if entry is Dictionary and String(entry.get("id", "")) == tech:
			return String(entry.get("manifestCategory", "")) == "AFC_MODULE"
	return false


## afcAdditiveEffect: the AFC upgrades' additive effects.
func afc_effect(key: String) -> float:
	var total := 0.0
	var table: Dictionary = data().get("afcEffects", {})
	for id: Variant in domains():
		var effects: Variant = table.get(String(id))
		if effects is Dictionary and (effects.get(key) is float or effects.get(key) is int):
			total += float(effects[key])
	return total


## Every researched technology's and chosen upgrade's multiplier `key`.
func effect_mult(key: String) -> float:
	var mult := 1.0
	for book: Array in [[session.tech_catalog, techs()], [session.domain_catalog, domains()]]:
		for entry: Variant in book[0]:
			if entry is Dictionary and entry.get("id") in book[1] and entry.get("effects") is Dictionary:
				var value: Variant = entry["effects"].get(key)
				if (value is float or value is int) and float(value) > 0.0:
					mult *= float(value)
	return mult


func gold() -> float:
	return float(session.player.get("gold", 0))


func manpower() -> float:
	return float(session.player.get("manpower", 0))


func settle_manpower() -> int:
	return TileActionCosts.settle_manpower(session)


func afc_offline() -> bool:
	return TileActionCosts.afc_offline(session)


## structureBuildGoldCost: the base price, grown per copy we own.
func gold_cost(type: String) -> int:
	var price: Variant = structure(type).get("gold")
	if not (price is Dictionary):
		return 0
	var base := float(price.get("base", 0))
	var scaling: Variant = price.get("scaling")
	if not (scaling is Dictionary):
		return int(base)
	var count := owned(type)
	if String(scaling.get("kind", "")) == "doubling":
		return int(base * pow(2.0, count))
	return int(ceil(base * pow(1.0 + float(scaling.get("rate", 0.0)), count)))


## structureManpowerCostForState with the Relay Beacon's first-copies price.
func manpower_cost(type: String, base := -1) -> int:
	var constants: Dictionary = data().get("constants", {})
	if base < 0:
		base = int(structure(type).get("manpower", 0))
		if type == "RELAY_BEACON":
			base = int(constants.get("relayBeaconFirstTierManpower", 50)) if owned(type) < int(constants.get("relayBeaconFirstTierCount", 5)) else int(constants.get("relayBeaconManpower", 100))
	var key: Variant = structure(type).get("manpowerKey")
	var mult := effect_mult("structureBuildManpowerCostMult") * (effect_mult(String(key)) if key is String else 1.0)
	return maxi(0, int(round(base * mult)))


func _instant(type: String) -> bool:
	if type == "RELAY_BEACON" and afc_effect("relayBeaconInstantBuild") > 0.0:
		return true
	return afc_effect("instantStructureBuild") > 0.0 and not _monument(type)


func _monument(type: String) -> bool:
	for monument: String in ["IMPERIAL_EXCHANGE", "SOVEREIGN_SIEGE_ENGINE", "AEGIS_DOME", "ASTRAL_DOCK", "CENSUS_DIRECTORATE", "TITANIUM_LEVY"]:
		if type.begins_with(monument):
			return true
	return false


## buildMsWithSpeedForState: `base` (the structure's own time by default) after speed effects.
func build_ms(type: String, base := -1.0) -> float:
	if base < 0.0:
		base = float(structure(type).get("buildMs", 0))
		if type == "RELAY_BEACON":
			base = 0.0 if owned(type) < int(data().get("constants", {}).get("relayBeaconFirstTierCount", 5)) else float(data().get("constants", {}).get("relayBeaconBuildMs", 30000))
	if base <= 0.0:
		return base
	if _instant(type):
		return 0.0
	var key: Variant = structure(type).get("speedKey")
	var speed := (effect_mult(String(key)) if key is String else 1.0) * effect_mult("structureBuildSpeedMult")
	return maxf(1.0, round(base / speed))


func time_label(ms: float) -> String:
	return TileActionCosts.build_time(ms)


## structureCostText: "40 coin + 150 manpower".
func cost_text(type: String) -> String:
	var parts := PackedStringArray()
	var price := gold_cost(type)
	if price > 0:
		parts.append("%d coin" % price)
	var men := manpower_cost(type)
	if men > 0:
		parts.append("%d manpower" % men)
	return " + ".join(parts)


## upkeepSuffixFor: " • Upkeep: 1 FOOD slot"; the Aether Tower's grows per
## copy, the first Relay Beacons need none.
func upkeep_suffix(type: String) -> String:
	var bits := PackedStringArray()
	if type == "OBSERVATORY":
		var count := owned("OBSERVATORY_LIVE") + 1
		if count > int(afc_effect("observatoryCrystalSlotWaiverCount")):  # the Starter Resonance Cell powers the first
			bits.append("%d CRYSTAL slot%s" % [count, "" if count == 1 else "s"])
	elif type == "RELAY_BEACON":
		if owned(type) >= relay_free_food():
			bits.append_array(PackedStringArray(structure(type).get("upkeep", [])))
	else:
		bits.append_array(PackedStringArray(structure(type).get("upkeep", [])))
	return " • Upkeep: %s" % " · ".join(bits) if not bits.is_empty() else ""


func relay_free_food() -> int:
	return int(data().get("constants", {}).get("relayBeaconFreeFoodSlots", 5)) + int(afc_effect("relayBeaconFreeFoodSlotBonus"))


func free_slots(resource: String) -> int:
	return TileActionCosts.free_slots(session, resource)


## additionalResourceSlotRequirements with the Aether Tower's progressive
## CRYSTAL cost and the AFC slot waivers; `current` nets an in-place upgrade;
## `ahead` counts the {observatories, forts} queued before it (BuildCatalogSlots).
func slot_needs(type: String, current := "", ahead := {}) -> Array:
	var needs: Array = []
	if type == "OBSERVATORY":
		var before := owned("OBSERVATORY_LIVE") + int(ahead.get("observatories", 0))
		if before >= int(afc_effect("observatoryCrystalSlotWaiverCount")):
			needs.append({"resource": "CRYSTAL", "count": before + 1})
	else:
		for need: Variant in structure(type).get("slots", []):
			if need is Dictionary:
				if String(need.get("resource", "")) == "TITANIUM" and type in FORT_TYPES and current == "" and owned("FORT") + int(ahead.get("forts", 0)) < int(afc_effect("fortTitaniumSlotWaiverCount")):
					continue
				needs.append(need)
	if current == "":
		return needs
	var held := {}
	for need: Variant in structure(current).get("slots", []):
		held[need["resource"]] = int(need["count"])
	var out: Array = []
	for need: Dictionary in needs:
		var rest := int(need["count"]) - int(held.get(need["resource"], 0))
		if rest > 0:
			out.append({"resource": need["resource"], "count": rest})
	return out


func has_slots(type: String, current := "") -> bool:
	return slot_reason(type, current) == ""


## missingResourceSlotReason.
func slot_reason(type: String, current := "") -> String:
	for need: Dictionary in slot_needs(type, current):
		var free := free_slots(String(need["resource"]))
		var count := int(need["count"])
		if free < count:
			return slot_text(String(need["resource"]), count, free)
	return ""


## resourceSlotReasonText.
static func slot_text(resource: String, count: int, free: int) -> String:
	var deficit := " · %d short" % -free if free < 0 else ""
	if count <= 1:
		return "Need a free %s slot%s" % [resource, deficit]
	return "Need %d free %s slots%s" % [count, resource, deficit] if deficit != "" else "Need %d free %s slots (have %d)" % [count, resource, maxi(0, free)]


func tile(index: int) -> Dictionary:
	return session.tiles.get(index, {})


func xy(index: int) -> Vector2i:
	return Vector2i(index % world.width, index / world.width)


func at(x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


func tier_of(state: Dictionary) -> String:
	var town: Variant = state.get("town")
	if town is Dictionary and town.has("populationTier"):
		return String(town["populationTier"])
	return String(state.get("townPopulationTier", ""))


static func ring_radius(tier: String) -> int:
	return 2 if tier in ["CITY", "GREAT_CITY", "METROPOLIS"] else 1


## supportRingCandidates: tiles within `radius`, row by row, without the centre.
func ring(index: int, radius: int) -> Array:
	var centre := xy(index)
	var out: Array = []
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var other := at(centre.x + dx, centre.y + dy)
			if session.tiles.has(other):
				out.append([other, dx, dy])
	return out


func _grown_own_town(state: Dictionary, as_tier := "") -> bool:
	var tier := as_tier if as_tier != "" else tier_of(state)
	return (state.has("town") or state.has("townName")) and String(state.get("ownerId", "")) == me() and String(state.get("ownershipState", "")) == "SETTLED" and tier != "SETTLEMENT" and tier != ""


## supportedOwnedTownsForTile: our grown towns whose ring holds `index` (the first by x, y).
func supported_towns(index: int) -> Array:
	var out: Array = []
	for entry: Array in ring(index, 2):
		var state := tile(entry[0])
		if _grown_own_town(state) and maxi(absi(entry[1]), absi(entry[2])) <= ring_radius(tier_of(state)):
			out.append(entry[0])
	out.sort_custom(func(a: int, b: int) -> bool: return xy(a).x < xy(b).x or (xy(a).x == xy(b).x and xy(a).y < xy(b).y))
	return out.slice(0, 1)


func supported_docks(index: int) -> int:
	var count := 0
	for entry: Array in ring(index, 1):
		var state := tile(entry[0])
		if state.has("dockId") and String(state.get("ownerId", "")) == me() and String(state.get("ownershipState", "")) == "SETTLED":
			count += 1
	return count


## assignedTownForSupportTile: the nearest grown town of ours (ties by x, then y).
## `as_tier` {town index: tier} reads a town as if already at that tier.
func assigned_town(index: int, as_tier := {}) -> int:
	var best := -1
	var best_key := Vector3i(99, 0, 0)
	for entry: Array in ring(index, 2):
		var state := tile(entry[0])
		var distance := maxi(absi(entry[1]), absi(entry[2]))
		var tier := String(as_tier.get(entry[0], tier_of(state)))
		if not _grown_own_town(state, tier) or distance > ring_radius(tier):
			continue
		var key := Vector3i(distance, xy(entry[0]).x, xy(entry[0]).y)
		if key < best_key:
			best_key = key
			best = entry[0]
	return best


## townHasSupportStructureType: a building of one of `types` on the town's own plots.
func town_has(town: int, types: Array) -> bool:
	if town < 0:
		return false
	for entry: Array in ring(town, ring_radius(tier_of(tile(town)))):
		var state := tile(entry[0])
		if String(state.get("ownerId", "")) != me() or String(state.get("ownershipState", "")) != "SETTLED":
			continue
		var works: Variant = state.get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) in types and assigned_town(entry[0]) == town:
			return true
	return false
