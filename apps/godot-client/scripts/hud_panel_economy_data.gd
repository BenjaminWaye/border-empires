class_name HudPanelEconomyData
extends RefCounted
## The figures behind the Economy panel, ported from the web client:
## coin lines (packages/shared coin-income.ts coinIncomeBreakdown,
## client-coin-income.ts), slot sources (client-economy-slot-sources.ts) and
## slot users (client-economy-html.ts slotOccupantsForResource, against
## packages/shared structure-slots.ts STRUCTURE_SLOT_REQUIREMENTS).

const EPSILON := 3e-5
const INTEGRITY_LABEL := "Empire Integrity"
const TOWN_SUPPORT := "Town support"
const WAIVED := "Waived by upgrades"
const RELAY_FREE_FOOD := 5
const TILE_NAMES := {"FARM": "Grain", "FISH": "Fish", "TITANIUM": "Titanium", "GEMS": "Gems", "UMBRITE": "Umbrite"}
const TECH_NAMES := {"agriculture": "Agrarian Works"}
const TOWN_FOOD := 4
const TIER_STEP := {"SETTLEMENT": -4, "TOWN": 0, "CITY": 1, "GREAT_CITY": 2, "METROPOLIS": 3}
const SYNTHESIZERS := ["UMBRITE_WORKS", "HIGH_YIELD_UMBRITE_WORKS", "TITANIUM_WORKS", "HIGH_YIELD_TITANIUM_WORKS", "AETHER_CONDENSER", "HIGH_YIELD_AETHER_CONDENSER"]
## STRUCTURE_SLOT_REQUIREMENTS: type -> {resource: count}.
const SLOTS := {
	"PALISADE": {"FOOD": 1}, "RELAY_BEACON": {"FOOD": 1},
	"TITANIUM_REFINERY": {"FOOD": 1}, "UMBRITE_REFINERY": {"FOOD": 1}, "CRYSTAL_REFINERY": {"FOOD": 1},
	"TITANIUM_SMELTER": {"FOOD": 1}, "UMBRITE_DISTILLERY": {"FOOD": 1}, "CRYSTAL_CUTTER": {"FOOD": 1},
	"INCUBATION_ENGINE": {"FOOD": 1}, "OBSERVATORY": {"CRYSTAL": 1}, "CENSUS_HALL": {"FOOD": 1},
	"HARBOR_EXCHANGE": {"FOOD": 1}, "MANUFACTORY": {"FOOD": 1}, "UMBRITE_WORKS": {"UMBRITE": 1},
	"TITANIUM_WORKS": {"TITANIUM": 1}, "AETHER_CONDENSER": {"CRYSTAL": 1}, "ANCILLARY_DEPOT": {"FOOD": 1},
	"VIVARIUM": {"FOOD": 1}, "MINISTRY_HALL": {"FOOD": 1}, "TRADE_NEXUS": {"FOOD": 1}, "SKY_DOCK": {"CRYSTAL": 3},
	"CLEARING_HOUSE": {"FOOD": 1}, "NEURAL_WORKS": {"FOOD": 1, "CRYSTAL": 1}, "RESONANCE_GRID": {"FOOD": 1, "CRYSTAL": 1},
	"HIGH_YIELD_UMBRITE_WORKS": {"UMBRITE": 1}, "HIGH_YIELD_TITANIUM_WORKS": {"TITANIUM": 1},
	"HIGH_YIELD_AETHER_CONDENSER": {"CRYSTAL": 1}, "AMBARIC_TRANSFORMER": {"FOOD": 1, "CRYSTAL": 1},
	"WEAPONS_WORKSHOP": {"TITANIUM": 1, "UMBRITE": 1}, "TITANIUM_WEAPONS_FACTORY": {"TITANIUM": 1},
	"UMBRITE_WEAPONS_FACTORY": {"UMBRITE": 1}, "ANCILLARY_FACTORY": {"FOOD": 1}, "RESERVE_LATTICE": {"FOOD": 1, "CRYSTAL": 1},
	"FORT": {"TITANIUM": 1}, "TITANIUM_BASTION": {"TITANIUM": 2}, "THUNDER_BASTION": {"TITANIUM": 4},
	"SIEGE_BATTERY": {"UMBRITE": 1}, "SIEGE_TOWER": {"UMBRITE": 2}, "DREAD_TOWER": {"UMBRITE": 3},
	"IMPERIAL_EXCHANGE_PART_1": {"CRYSTAL": 1}, "IMPERIAL_EXCHANGE_PART_2": {"CRYSTAL": 1}, "IMPERIAL_EXCHANGE_PART_3": {"CRYSTAL": 1},
	"SOVEREIGN_SIEGE_ENGINE_PART_1": {"CRYSTAL": 1}, "SOVEREIGN_SIEGE_ENGINE_PART_2": {"CRYSTAL": 1}, "SOVEREIGN_SIEGE_ENGINE_PART_3": {"CRYSTAL": 1},
	"AEGIS_DOME_PART_1": {"CRYSTAL": 1}, "AEGIS_DOME_PART_2": {"CRYSTAL": 1}, "AEGIS_DOME_PART_3": {"CRYSTAL": 1},
	"ASTRAL_DOCK_PART_1": {"CRYSTAL": 1}, "ASTRAL_DOCK_PART_2": {"CRYSTAL": 1}, "ASTRAL_DOCK_PART_3": {"CRYSTAL": 1},
	"CENSUS_DIRECTORATE_PART_1": {"CRYSTAL": 1}, "CENSUS_DIRECTORATE_PART_2": {"CRYSTAL": 1}, "CENSUS_DIRECTORATE_PART_3": {"CRYSTAL": 1},
	"TITANIUM_LEVY_PART_1": {"CRYSTAL": 1}, "TITANIUM_LEVY_PART_2": {"CRYSTAL": 1}, "TITANIUM_LEVY_PART_3": {"CRYSTAL": 1},
	"IMPERIAL_EXCHANGE": {"CRYSTAL": 4}, "SOVEREIGN_SIEGE_ENGINE": {"CRYSTAL": 4}, "AEGIS_DOME": {"CRYSTAL": 4},
	"ASTRAL_DOCK": {"CRYSTAL": 4}, "CENSUS_DIRECTORATE": {"CRYSTAL": 4}, "TITANIUM_LEVY": {"CRYSTAL": 4},
}

static var _names := {}


## STRUCTURE_DISPLAY_NAMES, from the same catalog the tile actions read.
static func structure_name(type: String) -> String:
	if _names.is_empty():
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/structures.json"))
		if parsed is Dictionary:
			for key: String in parsed.get("structures", {}):
				_names[key] = String(parsed["structures"][key].get("name", key))
		_names["WEAPONS_WORKSHOP"] = "Weapons Workshop"
	return String(_names.get(type, ""))


static func _finite(value: Variant) -> float:
	return float(value) if (value is float or value is int) and is_finite(float(value)) else 0.0


static func _bucket(row: Dictionary) -> Dictionary:
	var label := String(row.get("label", ""))
	var named := structure_name(label)
	return {"label": named if named != "" else label, "amount": _finite(row.get("amountPerMinute")), "count": int(row.get("count", 1)), "resourceKey": String(row.get("resourceKey", ""))}


## coinIncomeBreakdown: earned and upkeep lines that sum to the headline.
static func coin(player: Dictionary) -> Dictionary:
	var gross := _finite(player.get("incomePerMinute"))
	var upkeep: Variant = player.get("upkeepPerMinute")
	var upkeep_total := _finite(upkeep.get("gold") if upkeep is Dictionary else 0)
	var breakdown: Variant = player.get("economyBreakdown")
	var gold: Dictionary = breakdown.get("GOLD", {}) if breakdown is Dictionary and breakdown.get("GOLD") is Dictionary else {}
	var sources: Array = gold.get("sources", []) if gold.get("sources") is Array else []
	var rows: Array = []
	for row: Variant in sources:
		if row is Dictionary and is_finite(_finite(row.get("amountPerMinute"))):
			rows.append(_bucket(row))
	var earned: Array = rows.filter(func(r: Dictionary) -> bool: return r["label"] != INTEGRITY_LABEL)
	earned.append_array(rows.filter(func(r: Dictionary) -> bool: return r["label"] == INTEGRITY_LABEL))
	var fallback := "Live empire income" if rows.is_empty() else "Other"
	_reconcile(earned, gross, fallback)
	var sinks: Array = []
	for row: Variant in (gold.get("sinks", []) if gold.get("sinks") is Array else []):
		if row is Dictionary and (String(row.get("resourceKey", "")) in ["", "GOLD"]):
			sinks.append(_bucket(row))
	_reconcile(sinks, upkeep_total, "Other")
	return {"earned": earned, "upkeep": sinks, "net": gross - upkeep_total}


static func _reconcile(rows: Array, total: float, label: String) -> void:
	var sum := 0.0
	for row: Dictionary in rows:
		sum += row["amount"]
	if absf(total - sum) > EPSILON:
		rows.append({"label": label, "amount": total - sum, "count": 1, "resourceKey": ""})


## The Integrity line never folds into "+N more" (pinIntegrityLine).
static func pin_integrity(rows: Array, limit: int) -> Array:
	var index := -1
	for i in rows.size():
		if rows[i]["label"] == INTEGRITY_LABEL:
			index = i
	if rows.size() <= limit or index < limit - 1:
		return rows
	var pinned := rows.duplicate()
	var line: Variant = pinned.pop_at(index)
	pinned.insert(limit - 1, line)
	return pinned


static func _pretty(id: String) -> String:
	var words := PackedStringArray()
	for word in id.to_lower().replace("-", "_").split("_", false):
		words.append(word.substr(0, 1).to_upper() + word.substr(1))
	return " ".join(words)


## slotSourceLabel.
static func source_label(row: Dictionary, session: LiveSession) -> String:
	var id := String(row.get("id", ""))
	match String(row.get("kind", "")):
		"TILE":
			return "%s %s" % [TILE_NAMES.get(id, _pretty(id)), "site" if int(row.get("count", 0)) == 1 else "sites"]
		"STRUCTURE", "STRUCTURE_BOOST", "CONVERTER":
			var named := structure_name(id)
			return named if named != "" else _pretty(id)
		"TECH":
			return String(TECH_NAMES.get(id, _pretty(id)))
		"UPGRADE":
			for domain: Variant in session.domain_catalog:
				if domain is Dictionary and String(domain.get("id", "")) == id:
					return String(domain.get("name", _pretty(id)))
			return _pretty(id)
		"TRADE_IMPORT":
			return "Trade imports"
		"TRADE_EXPORT":
			return "Committed exports"
		"WAYSTATION":
			return "Waystation"
		"SIPHON":
			return "Siphon from %s" % (session.name_of(id) if id != "" else "a rival")
		"FOUNDRY_HEART":
			return "Foundry Heart"
		"RELIC":
			return "Foundry Heart relic"
	return _pretty(id)


## {"supply": {resource: n}, "demand": {resource: n}} from resourceSlots.
static func slot_totals(player: Dictionary) -> Dictionary:
	var raw: Variant = player.get("resourceSlots")
	var out := {"supply": {}, "demand": {}}
	for side: String in out:
		var counts: Variant = raw.get(side) if raw is Dictionary else null
		for resource: String in ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]:
			out[side][resource] = int(_finite(counts.get(resource, 0))) if counts is Dictionary else 0
	return out


## slotSourcesForResource: the server's labelled rows, largest first.
static func sources(session: LiveSession, resource: String) -> Array:
	var slots := slot_totals(session.player)
	var supply := int(slots["supply"].get(resource, 0))
	var raw: Variant = session.player.get("resourceSlots")
	var by_resource: Variant = raw.get("sources") if raw is Dictionary else null
	var rows: Variant = by_resource.get(resource) if by_resource is Dictionary else null
	if not (rows is Array) or (rows.is_empty() and supply > 0):
		return [{"label": "Slots", "amount": supply, "count": 1}] if supply > 0 else []
	var out: Array = []
	for row: Variant in rows:
		if row is Dictionary:
			out.append({"label": source_label(row, session), "amount": int(_finite(row.get("slots"))), "count": int(row.get("count", 1))})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["amount"] > b["amount"] or (a["amount"] == b["amount"] and a["label"] < b["label"]))
	return out


static func _dormant(session: LiveSession, x: int, y: int, field: String, resource: String) -> bool:
	var key := "%d,%d:%s" % [x, y, field]
	for entry: Variant in session.player.get("dormantStructures", []) if session.player.get("dormantStructures") is Array else []:
		if entry is Dictionary and String(entry.get("key", "")) == key:
			return resource in (entry.get("resources", []) as Array)
	return false


## slotOccupantsForResource: towns and structures holding a slot, plus a
## reconciling line so the rows add up to the server's demand.
static func occupants(session: LiveSession, resource: String, demand: int) -> Array:
	var buckets := {}
	var order: Array = []
	var add := func(label: String, count: int, dormant: bool) -> void:
		if count <= 0:
			return
		if not buckets.has(label):
			buckets[label] = {"label": label, "amount": 0, "count": 0, "dormant": 0}
			order.append(label)
		buckets[label]["amount"] += count
		buckets[label]["count"] += 1
		if dormant:
			buckets[label]["dormant"] += 1
	var waived := _free_relays(session) if resource == "FOOD" else 0
	var width := session.world.width if session.world != null else 1
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) != session.self_id or String(tile.get("terrain", "")) != "LAND" or String(tile.get("ownershipState", "")) != "SETTLED":
			continue
		var x := index % width
		var y := index / width
		var town: Variant = tile.get("town")
		if town is Dictionary and resource == "FOOD":
			var need: Variant = town.get("foodSlotDemand")
			var count := int(need) if (need is float or need is int) else TOWN_FOOD + int(TIER_STEP.get(String(town.get("populationTier", "")), 0))
			add.call(TOWN_SUPPORT, count, typeof(town.get("isFed")) == TYPE_BOOL and not bool(town["isFed"]))
		for field: String in ["fort", "siegeBattery", "observatory", "economicStructure"]:
			var built: Variant = tile.get(field)
			if not (built is Dictionary) or String(built.get("status", "")) == "removing":
				continue
			var type := String(built.get("variant", built.get("type", "")))
			if field == "fort" and type == "":
				type = "FORT"
			if field == "siegeBattery" and type == "":
				type = "SIEGE_BATTERY"
			if field == "observatory":
				type = "OBSERVATORY"
			if field in ["observatory", "economicStructure"] and String(built.get("status", "")) == "inactive":
				continue
			if field == "economicStructure":
				type = String(built.get("type", ""))
				if type in SYNTHESIZERS and String(built.get("converterMode", "SYNTHESIZE")) == "SYNTHESIZE":
					continue
			var count := int((SLOTS.get(type, {}) as Dictionary).get(resource, 0))
			if type == "RELAY_BEACON" and resource == "FOOD" and waived > 0:
				waived -= 1
				count = 0
			var named := structure_name(type)
			add.call(named if named != "" else _pretty(type), count, _dormant(session, x, y, field, resource))
	var rows: Array = []
	for label: String in order:
		rows.append(buckets[label])
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["amount"] > b["amount"] or (a["amount"] == b["amount"] and a["label"] < b["label"]))
	var sum := 0
	for row: Dictionary in rows:
		sum += int(row["amount"])
	if demand - sum != 0:
		rows.append({"label": WAIVED if demand - sum < 0 else "Other", "amount": demand - sum, "count": 1, "dormant": 0})
	return rows


## relayBeaconFreeFoodSlotCountFor: 5, +5 with Relay Fabrication Line.
static func _free_relays(session: LiveSession) -> int:
	var ids: Variant = session.player.get("domainIds")
	return RELAY_FREE_FOOD + (5 if ids is Array and "afc-dominion-1" in ids else 0)
