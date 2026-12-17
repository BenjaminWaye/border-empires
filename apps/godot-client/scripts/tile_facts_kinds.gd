class_name TileFactsKinds
extends RefCounted
## The fact strip for every kind of tile (tileFactsFor in
## client-hud-v2-tile-facts.ts): a waystation's state, a wonder or relic,
## the fight (odds, risk, the muster a fort demands), the building standing
## on it (name, state, what it gives, upkeep), a town (tier, coin, food,
## growth), a dock (coin, links) and garrisoned land (what it produces).
## TileFacts.facts_for leads with your flag's Muster and Order, then these.

const MAX_FACTS := 4
const MAX_GIVES := 2
const FIELDS := ["economicStructure", "fort", "siegeBattery", "observatory"]
## Upkeep that depends on how many you own: left to Details (COUNT_DEPENDENT_UPKEEP).
const COUNT_DEPENDENT := ["RELAY_BEACON", "OBSERVATORY"]
const WAYSTATION_POP_BURST := 5000
const TOWN_FOOD_SLOT_DEMAND := 4
const TIER_FOOD_STEP := {"SETTLEMENT": -4, "TOWN": 0, "CITY": 1, "GREAT_CITY": 2, "METROPOLIS": 3}
const TOWN_UNFED_FIX := "build Farm Plot / garrison grain or fish"
## BASE_SLOTS_BY_TILE_RESOURCE: [slot name, base slots].
const RESOURCE_SLOTS := {"FARM": ["Food", 1], "FISH": ["Food", 2], "TITANIUM": ["Titanium", 1], "GEMS": ["Crystal", 1], "UMBRITE": ["Umbrite", 1]}
## NATURAL_WONDER_LABELS: [name, boon].
const WONDERS := {
	"FOUNDRY_HEART": ["the Foundry Heart", "+1 slot for FOOD, TITANIUM, CRYSTAL, and UMBRITE"],
	"DEEPWATER_ENGINE": ["the Deepwater Engine", "dock coin income doubled; dock-launched attacks +15% ATK"],
	"CONSCRIPTION_ENGINE": ["the Conscription Engine", "+2,000 manpower cap, plus an instant +2,000 manpower on first claim"],
	"WARPRESS": ["the Warpress", "mustering flags fill 2x faster, with one extra flag (6 max instead of 5)"],
	"BASTION_FRAME": ["the Bastion Frame", "+0.5x additive defense multiplier on every fort you control"],
	"CALCULATING_ENGINE": ["the Calculating Engine", "Manifest commission coin costs -10%"],
	"QUICKFORGE": ["the Quickforge", "once per day (UTC midnight), rush-buy one in-progress build for 40 coin cheaper"],
	"WATCHTOWER_ENGINE": ["the Watchtower Engine", "acts as a free Aether Tower with +10 cast radius, no CRYSTAL upkeep"],
	"CARTOGRAPHERS_LENS": ["the Cartographer's Lens", "+1 vision range on every tile you own"],
}


static func _fact(label: String, value: String, tone := "") -> Dictionary:
	return {"label": label, "value": value, "tone": tone}


## tileFactsFor for the tile at `index`: at most MAX_FACTS; `fight` is the
## odds/risk facts TileFacts made from the attack preview.
static func facts(game: LiveGame, index: int, tile: Dictionary, fight: Array) -> Array:
	var session := game.session
	var me := session.self_id
	var waystation := _waystation(game, tile)
	if not waystation.is_empty():
		return waystation.slice(0, MAX_FACTS)
	var mine := me != "" and String(tile.get("ownerId", "")) == me
	var out: Array = []
	out.append_array(_wonder(tile, mine))
	if not mine:
		out.append_array(fight)
		out.append_array(_needs(game, index, tile))
	var shown := _structure_to_show(session, index, tile)
	if not shown.is_empty():
		out.append_array(_structure(game, index, tile, shown, mine))
	out.append_array(_town(tile, mine, session.now_ms()))
	out.append_array(_dock(tile, mine))
	if shown.is_empty() and not (tile.get("town") is Dictionary) and not (tile.get("naturalWonder") is Dictionary):
		out.append_array(_land(tile, mine))
	return out.slice(0, MAX_FACTS)


## The muster a defending fort demands (fortCaptureMenuLines' "Capturing requires N"), never on your own.
static func _needs(game: LiveGame, index: int, tile: Dictionary) -> Array:
	var fort: Variant = tile.get("fort")
	if not (fort is Dictionary) or String(tile.get("ownerId", "")) == "":
		return []
	var status := String(fort.get("status", ""))
	if not (status == "active" or (status == "under_construction" and fort.get("upgradingFrom") != null)):
		return []
	# fortCaptureMenuLines: a recently captured fort (captureRecoveryRemainingMsForTile) shows no muster.
	if TileHeaderStatus._recovery_ms(tile, game.session.now_ms()) >= 0.0 or game.orders == null:
		return []
	return [_fact("Needs", "%s manpower" % HudScreenBase.num(game.orders.launch.gate.floor_for(index)))]


## waystationFacts from waystationOverviewLines.
static func _waystation(game: LiveGame, tile: Dictionary) -> Array:
	var station: Variant = tile.get("waystation")
	if not (station is Dictionary):
		return []
	var mine := String(tile.get("ownerId", "")) == game.session.self_id
	if not bool(station.get("activated", false)):
		var status := "Reward available · press Activate" if mine else "Dormant"
		var out := [_fact("Waystation", status)]
		if status == "Dormant":
			out.append(_fact("When claimed", "One random bonus"))
		return out
	var out := [_fact("Waystation", "Active")]
	var granted := _granted(game, station)
	if granted != "":
		out.append(_fact("Granted", granted))
	return out


static func _pretty(token: String) -> String:
	return " ".join(Array(token.to_lower().split("_")).map(func(part: String) -> String: return part.left(1).to_upper() + part.substr(1)))


static func _granted(game: LiveGame, w: Dictionary) -> String:
	match String(w.get("grantedEffect", "")):
		"VISION":
			return "Vision (revealed area around %d, %d)" % [int(w["revealedAtX"]), int(w["revealedAtY"])] if w.get("revealedAtX") != null and w.get("revealedAtY") != null else "Vision"
		"POPULATION":
			return "+%s population%s" % [HudScreenBase.num(WAYSTATION_POP_BURST), " in %s" % String(w["grantedTownName"]) if String(w.get("grantedTownName", "")) != "" else ""]
		"TECH":
			var tech := String(w.get("grantedTechId", ""))
			if tech == "":
				return ""
			for entry: Variant in game.session.tech_catalog:
				if entry is Dictionary and String(entry.get("id", "")) == tech:
					return "Unlocked %s" % String(entry.get("name", tech))
			return "Unlocked %s" % _pretty(tech)
		"RESOURCE_SLOT":
			return "+1 %s resource slot" % _pretty(String(w["grantedResource"])) if String(w.get("grantedResource", "")) != "" else ""
		"GOLD":
			return "+%s Coin" % HudScreenBase.num(float(w["grantedGold"])) if float(w.get("grantedGold", 0)) != 0.0 else ""
		"MANPOWER":
			return "+%s manpower" % HudScreenBase.num(float(w["grantedManpower"])) if float(w.get("grantedManpower", 0)) != 0.0 else ""
	return ""


static func _sentence(text: String) -> String:
	var bare := text.trim_prefix("the ").trim_prefix("The ")
	return bare.left(1).to_upper() + bare.substr(1)


## wonderFacts: a relic (relicVersion 1) or an old wonder.
static func _wonder(tile: Dictionary, mine: bool) -> Array:
	var wonder: Variant = tile.get("naturalWonder")
	if not (wonder is Dictionary):
		return []
	var type := String(wonder.get("type", ""))
	var garrisoned := String(tile.get("ownerId", "")) != "" and String(tile.get("ownershipState", "")) == "SETTLED"
	if int(wonder.get("relicVersion", 0)) == 1 and OrdersSalvage.RELICS.has(type):
		var relic: Array = OrdersSalvage.RELICS[type]
		var reserve := int(relic[4])
		var left: Variant = wonder.get("remainingUses")
		var depleted := reserve > 0 and left != null and int(left) <= 0
		var state := "depleted" if depleted else ("active" if garrisoned else "dormant")
		var gives := String(String(relic[3]).split(".")[0].split(";")[0]).strip_edges()
		var out := [_fact("Relic", String(relic[0]))]
		if state == "depleted":
			out.append(_fact("State", "Depleted", "warn"))
		elif state == "active":
			out.append(_fact("State", "Active", "good") if mine else _fact("State", "Held"))
		else:
			out.append(_fact("State", "Garrison to activate" if mine else "Dormant"))
		if gives != "" and state == "active":
			out.append(_fact("Gives", gives))
		return out
	if not WONDERS.has(type):
		return []
	var label: Array = WONDERS[type]
	var state := _fact("State", "Active", "good") if mine and garrisoned else _fact("State", "Garrison to activate" if mine else ("Held" if String(tile.get("ownerId", "")) != "" else "Unclaimed"))
	return [_fact("Wonder", _sentence(String(label[0]))), state, _fact("Gives", String(label[1]))]


static func _type(field: String, standing: Dictionary) -> String:
	match field:
		"fort":
			return String(standing.get("variant", "FORT"))
		"siegeBattery":
			return String(standing.get("variant", "SIEGE_BATTERY"))
		"observatory":
			return "OBSERVATORY"
	return String(standing.get("type", ""))


## structureToShow: [field, standing, dormant resources]; a dormant active one wins.
static func _structure_to_show(session: LiveSession, index: int, tile: Dictionary) -> Array:
	var dormant := {}
	var list: Variant = session.player.get("dormantStructures")
	for entry: Variant in list if list is Array else []:
		if entry is Dictionary:
			dormant[String(entry.get("key", ""))] = entry.get("resources", [])
	var key := "%d,%d" % [index % session.world.width, index / session.world.width]
	var first: Array = []
	for field: String in FIELDS:
		var standing: Variant = tile.get(field)
		if not (standing is Dictionary):
			continue
		var needs: Array = dormant.get("%s:%s" % [key, field], []) if String(tile.get("ownerId", "")) == session.self_id else []
		var slot := [field, standing, needs]
		if not needs.is_empty() and String(standing.get("status", "")) == "active":
			return slot
		if first.is_empty():
			first = slot
	return first


static func _state(s: Dictionary, now: float) -> Dictionary:
	var status := String(s.get("status", "active"))
	if status == "under_construction":
		return _fact("State", "Building")
	if status == "removing":
		return _fact("State", "Removing", "warn")
	if float(s.get("disabledUntil", 0)) > now:
		return _fact("State", "Recovering", "warn")
	var hijack: Variant = s.get("hijack")
	if hijack is Dictionary and float(hijack.get("endsAt", 0)) > now:
		return _fact("State", "Being hijacked · %d min" % int(ceil((float(hijack["endsAt"]) - now) / 60000.0)), "warn")
	if float(s.get("suppressedUntil", 0)) > now:
		return _fact("State", "Suppressed", "warn")
	if status == "inactive":
		return _fact("State", "Off · no upkeep" if String(s.get("inactiveReason", "")) == "upkeep" else "Off", "warn")
	return _fact("State", "Active", "good")


## structureFacts: name, state, what it gives (or a refinery's yield), upkeep (yours).
static func _structure(game: LiveGame, index: int, tile: Dictionary, shown: Array, mine: bool) -> Array:
	var field: String = shown[0]
	var s: Dictionary = shown[1]
	var dormant: Array = shown[2]
	var now := game.session.now_ms()
	var type := _type(field, s)
	if type == "RECLAMATION_WORKS" and String(tile.get("resource", "")) != "PRECURSOR_SALVAGE":
		return [_fact("Building", "Depleted Reclamation Works"), _state(s, now) if String(s.get("status", "")) == "removing" else _fact("State", "Depleted · no salvage left", "warn")]
	var out: Array = []
	var name := String(BuildCatalogState.structure(type).get("name", ""))
	if name != "":
		out.append(_fact("Building", name))
	var is_dormant := not dormant.is_empty() and String(s.get("status", "")) == "active"
	var state := _state(s, now)
	out.append(_fact("State", "Dormant · needs %s" % HudScreenTownExtras.slot_needs(dormant), "warn") if is_dormant and state["value"] == "Active" else state)
	var mods: Array = BuildCatalogState.data().get("modifiers", {}).get(type, []).slice(0, MAX_GIVES)
	var labels := PackedStringArray()
	for m: Array in mods:
		var label := String(m[0]).left(1).to_upper() + String(m[0]).substr(1)
		if is_dormant and not label in labels:
			labels.append(label)
		elif not is_dormant:
			labels.append("%s %s" % [label, m[1]])
	var refinery: Array = []
	if not is_dormant and field == "economicStructure" and BuildCatalogRefinery.FIELDS.has(type):
		refinery = BuildCatalogRefinery.new(BuildCatalogState.new(game.session)).gives(index)
	if not refinery.is_empty():
		out.append(_fact("Gives", refinery[0], refinery[1]))
	elif not labels.is_empty():
		out.append(_fact("Gives", ("No %s bonus" % " / ".join(labels)) if is_dormant else " · ".join(labels), "warn" if is_dormant else ""))
	if mine and not type in COUNT_DEPENDENT:
		var upkeep := PackedStringArray(BuildCatalogState.structure(type).get("upkeep", []))
		if not upkeep.is_empty():
			out.append(_fact("Upkeep", " · ".join(upkeep)))
	return out


static func _per_day(per_minute: float) -> String:
	return "%.1f/day" % (per_minute * 1440.0)


## townFacts: tier, your coin (or why it is nil), food, your growth.
static func _town(tile: Dictionary, mine: bool, now: float) -> Array:
	var town: Variant = tile.get("town")
	if not (town is Dictionary):
		return []
	var out := [_fact("Town", HudScreenTownText.tier_label(String(town.get("populationTier", ""))))]
	var settled := String(tile.get("ownershipState", "")) == "SETTLED"
	if mine and settled:
		var coin := HudScreenTownsData.coin_per_minute(tile, now)
		var why := _zero_coin_reason(tile, now) if coin < 0.0001 else ""
		var coin_why := "" if why == "Unfed" else (" · %s" % why if why != "" else "")
		out.append(_fact("Coin", _per_day(coin) + coin_why, "warn") if why != "" else _fact("Coin", _per_day(coin)))
	if town.get("isFed") is bool:
		if town["isFed"]:
			out.append(_fact("Food", "Fed", "good"))
		elif mine:
			var demand: float = float(town["foodSlotDemand"]) if (town.get("foodSlotDemand") is float or town.get("foodSlotDemand") is int) else float(TOWN_FOOD_SLOT_DEMAND + int(TIER_FOOD_STEP.get(String(town.get("populationTier", "")), 0)))
			out.append(_fact("Food", "Unfed · needs %s food" % HudScreenBase.num(demand), "warn"))
			out.append(_fact("Fix", TOWN_UNFED_FIX, "warn"))
		else:
			out.append(_fact("Food", "Unfed", "warn"))
	var rate: Variant = town.get("populationGrowthPerMinute")
	if mine and settled and (rate is float or rate is int):
		out.append(_fact("Growth", "Paused", "warn") if HudScreenTownText.paused(town, now) else _fact("Growth", HudScreenTownText.rate(town, now)))
	return out


## townZeroCoinReason.
static func _zero_coin_reason(tile: Dictionary, now: float) -> String:
	var town: Dictionary = tile["town"]
	if String(tile.get("ownershipState", "")) != "SETTLED":
		return "Not garrisoned"
	if String(town.get("populationTier", "")) == "SETTLEMENT":
		return ""
	if town.get("isFed") == false:
		return "Unfed"
	var plots := HudScreenTownText.plot_note(town)
	var inner: Variant = town.get("supportInnerCurrent", town.get("supportCurrent"))
	if plots != "" and inner != null and float(inner) == 0.0:
		return plots
	var sabotage: Variant = tile.get("sabotage")
	if sabotage is Dictionary and float(sabotage.get("endsAt", 0)) > now and float(sabotage.get("outputMultiplier", 1)) <= 0.0:
		return "Sabotaged"
	return ""


## dockFacts: your garrisoned dock's coin and links.
static func _dock(tile: Dictionary, mine: bool) -> Array:
	var dock: Variant = tile.get("dock")
	if not mine or String(tile.get("dockId", "")) == "" or String(tile.get("ownershipState", "")) != "SETTLED" or not (dock is Dictionary):
		return []
	var linked := int(dock.get("connectedDockCount", 0))
	return [_fact("Dock", _per_day(float(dock.get("goldPerMinute", 0)))),
		_fact("Linked", "%d dock%s" % [linked, "" if linked == 1 else "s"]) if linked > 0 else _fact("Linked", "None", "warn")]


## landFacts: a garrisoned resource tile's slots (resourceSlotProductionHtml), your upkeep entries.
static func _land(tile: Dictionary, mine: bool) -> Array:
	if String(tile.get("ownershipState", "")) != "SETTLED":
		return []
	var out: Array = []
	var slot: Array = RESOURCE_SLOTS.get(String(tile.get("resource", "")), [])
	if not slot.is_empty():
		var sabotage: Variant = tile.get("sabotage")
		var siphoned := sabotage is Dictionary and sabotage.get("observatoryTileKey") is String and String(sabotage.get("ownerId", "")) != String(tile.get("ownerId", ""))
		out.append(_fact("Produces", "%s +%d%s" % [slot[0], 0 if siphoned else int(slot[1]), " (siphoned)" if siphoned else ""]))
	if mine:
		for entry: Variant in tile.get("upkeepEntries", []) if tile.get("upkeepEntries") is Array else []:
			if not (entry is Dictionary):
				continue
			var parts := PackedStringArray()
			var per: Dictionary = entry.get("perMinute", {}) if entry.get("perMinute") is Dictionary else {}
			for resource: String in ["GOLD", "FOOD", "TITANIUM", "UMBRITE", "CRYSTAL"]:
				var amount := float(per.get(resource, 0)) * 1440.0
				if amount > 0.01:
					parts.append("%.1f/day" % amount)
			if not parts.is_empty():
				out.append(_fact("Upkeep", "%s: %s" % [String(entry.get("label", "")), " · ".join(parts)]))
				break
	return out
