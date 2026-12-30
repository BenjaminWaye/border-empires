class_name BuildCatalogRules
extends RefCounted
## The build rows our own tile offers and why each is greyed, ported in the
## web's order from client-tile-action-logic.ts (menuActionsForSingleTile's
## own-tile branch), client-structure-tier-options.ts (Fortify / Siege tier
## pickers), client-tile-action-siege-camp.ts, client-tile-action-manpower-
## support.ts and client-afc-actions.ts. Town-support, resource, refinery,
## Farm Plot and dock rows are in BuildCatalogTown. Each row:
## {id, label, detail, cost, disabled, reason, structure, tiers?}.

const OUT_OF_REACH := "Outside your reach"
const SIEGE_TYPES := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
const FORT_ORDER := ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]
const FORT_MODULE := "masonry"
const SIEGE_MODULE := "leatherworking"
const MONUMENTS := [
	["build_imperial_exchange", "IMPERIAL_EXCHANGE", "Imperial Exchange"],
	["build_sovereign_siege_engine", "SOVEREIGN_SIEGE_ENGINE", "Sovereign Siege Engine"],
	["build_aegis_dome", "AEGIS_DOME", "Aegis Dome"],
	["build_astral_dock", "ASTRAL_DOCK", "Astral Dock"],
	["build_census_directorate", "CENSUS_DIRECTORATE", "Census Directorate"],
	["build_titanium_levy", "TITANIUM_LEVY", "The Titanium Levy"],
]
## Rows whose only blocker is a building already on the tile, and their
## label and effect (client-tile-action-logic.ts, in order).
const PLAIN := [
	["build_sky_dock", "SKY_DOCK", "Build Sky Dock"],
	["build_ambaric_transformer", "AMBARIC_TRANSFORMER", "Build Ambaric Transformer"],
	["build_resonance_grid", "RESONANCE_GRID", "Build Resonance Grid"],
]
const FACTORIES := [
	["build_titanium_weapons_factory", "TITANIUM_WEAPONS_FACTORY", "Build Titanium Weapons Factory"],
	["build_umbrite_weapons_factory", "UMBRITE_WEAPONS_FACTORY", "Build Umbrite Weapons Factory"],
]
const MANPOWER_SUPPORT := [
	["build_ancillary_depot", "ANCILLARY_DEPOT", "Build Ancillary Depot"],
	["build_vivarium", "VIVARIUM", "Build Vivarium"],
]

var st: BuildCatalogState
var index := -1
var tile := {}
var frontier := false


func _init(state: BuildCatalogState, at: int) -> void:
	st = state
	index = at
	tile = st.tile(at)
	frontier = String(tile.get("ownershipState", "")) == "FRONTIER"


func has(key: String) -> bool:
	return tile.get(key) is Dictionary


func works_type() -> String:
	return String(tile["economicStructure"].get("type", "")) if has("economicStructure") else ""


## frontierBuildDetailSuffix.
func suffix() -> String:
	return " • garrisons this tile first" if frontier else ""


func detail(id: String, town := -1) -> String:
	var text := String(BuildCatalogState.action(id).get("detail", ""))
	var token := String(BuildCatalogState.data().get("constants", {}).get("townToken", ""))
	if token != "" and text.contains(token):
		var label := "supported town"
		if town >= 0:
			var place := st.tile(town)
			var name := String(place.get("town", {}).get("name", place.get("townName", ""))) if place.get("town") is Dictionary else String(place.get("townName", ""))
			label = name if name != "" else "town at (%d, %d)" % [st.xy(town).x, st.xy(town).y]
		text = text.replace(token, label)
	return text


## buildShowsOnTile: the placement rule against this tile's surfaces; a build
## on our frontier garrisons first, so frontier counts as settled.
func shows(type: String) -> bool:
	var spec := BuildCatalogState.structure(type)
	var resource := String(tile.get("resource", ""))
	var kinds: Variant = spec.get("resourceTypes")
	if kinds is Array and resource == "":
		return false
	if bool(spec.get("excludesResourceTiles", false)) and resource != "":
		return false
	if kinds is Array and not (resource in kinds):
		return false
	var surfaces := {}
	var ownership := String(tile.get("ownershipState", ""))
	if ownership == "SETTLED" or (ownership == "FRONTIER" and String(tile.get("ownerId", "")) != ""):
		surfaces["settled"] = true
	if resource != "":
		surfaces["resource"] = true
	if tile.has("dockId"):
		surfaces["dock"] = true
	if st.tier_of(tile) != "":
		surfaces["town"] = true
	if not st.supported_towns(index).is_empty():
		surfaces["support"] = true
	if st.supported_docks(index) > 0:
		surfaces["dock_support"] = true
	for surface: Variant in spec.get("showOn", []):
		if surfaces.has(String(surface)):
			return true
	return false


## chainedBuildAvailabilityFromModule: [enabled, reason, cost line].
func chained(type: String, eligible: bool, ineligible: String, settled_cost: String, gold_override := -1) -> Array:
	var price := gold_override if gold_override >= 0 else st.gold_cost(type)
	var men := st.manpower_cost(type)
	if frontier and String(tile.get("ownerId", "")) == st.me():
		var own := TileActionCosts.in_reach(st.session, st.world, index)
		var blocked := (not own and String(tile.get("reachOwnerId", "")) == "") if type in SIEGE_TYPES else (not own and not TileActionCosts.ignores_reach(tile))
		if blocked:
			return [false, OUT_OF_REACH, settled_cost]
	if frontier and not type in SIEGE_TYPES:
		var settle := st.settle_manpower()
		var total_gold := int(BuildCatalogState.data().get("constants", {}).get("settleCost", 0)) + price
		var total_men := settle + men
		var reason := ineligible if not eligible else ("Need %d coin" % total_gold if st.gold() < total_gold else ("Need %d manpower (%d garrison + %d build)" % [total_men, settle, men] if st.manpower() < total_men else ""))
		var ms := TileActionCosts.settle_ms(st.session, st.world, index) + st.build_ms(type)
		var line := "%s%d m.p. (%d garrison + %d build) • %s total" % ["%d coin, " % total_gold if total_gold > 0 else "", total_men, settle, men, st.time_label(ms)]
		return [eligible and st.gold() >= total_gold and st.manpower() >= total_men, reason, line]
	var why := ineligible if not eligible else ("Need %d coin" % price if price > 0 and st.gold() < price else ("Need %d manpower" % men if st.manpower() < men else ""))
	return [eligible and (price <= 0 or st.gold() >= price) and st.manpower() >= men, why, settled_cost]


## "cost • time • effect • Upkeep: …" for a settled tile.
func line(type: String, effect := "", note := "") -> String:
	var parts := "%s%s • %s" % [st.cost_text(type), note, st.time_label(st.build_ms(type))]
	if effect != "":
		parts += " • " + effect
	return parts + st.upkeep_suffix(type)


func effect(key: String) -> String:
	return String(BuildCatalogState.data().get("effects", {}).get(key, ""))


func row(id: String, label: String, text: String, result: Array) -> Dictionary:
	var out := {"id": id, "label": label, "detail": text, "cost": String(result[2]), "disabled": not bool(result[0]), "reason": "" if bool(result[0]) else String(result[1])}
	out["structure"] = String(BuildCatalogState.action(id).get("structure", ""))
	return out


func occupied() -> bool:
	return has("siegeBattery") or has("observatory")


## Every build row of the generic own-tile branch, in the web's order.
func rows() -> Array:
	var out: Array = []
	var afc := _afc_row()
	if not afc.is_empty():
		out.append(afc)
	var fortify := _fortify_row()
	if not fortify.is_empty():
		out.append(fortify)
	if shows("OBSERVATORY") and not has("observatory"):
		var tech := st.has_build_tech("crystal-lattices")
		var ok := tech and st.has_slots("OBSERVATORY") and not has("siegeBattery") and not has("economicStructure")
		var why := "Requires Aether Resonance Core" if not tech else ("Tile already has structure" if has("siegeBattery") or has("economicStructure") else _slot_or("OBSERVATORY"))
		out.append(row("build_observatory", "Build Aether Tower", detail("build_observatory") + suffix(), chained("OBSERVATORY", ok, why, line("OBSERVATORY", effect("OBSERVATORY")))))
	if not has("economicStructure"):
		for entry: Array in PLAIN:
			if shows(entry[1]):
				out.append(_plain_row(entry[0], entry[1], entry[2], effect(entry[1])))
		for entry: Array in MONUMENTS:
			if shows(entry[1]):
				out.append(_monument_row(entry[0], entry[1], entry[2]))
		if shows("MINISTRY_HALL"):
			out.append(_plain_row("build_ministry_hall", "MINISTRY_HALL", "Build Ministry Hall", effect("MINISTRY_HALL")))
		if shows("HYDROWORKS"):
			out.append(_hydroworks_row())
		for entry: Array in MANPOWER_SUPPORT:
			if shows(entry[1]):
				out.append(_plain_row(entry[0], entry[1], entry[2], effect(entry[1]), "", _no_plot()))
		for entry: Array in FACTORIES:
			if shows(entry[1]):
				out.append(_plain_row(entry[0], entry[1], entry[2], effect(entry[1])))
	if shows("RELAY_BEACON") and not occupied() and not has("economicStructure"):
		var free := st.owned("RELAY_BEACON") < st.relay_free_food() or st.free_slots("FOOD") >= 1
		var slot := "" if free else st.slot_reason("RELAY_BEACON")
		var cost := "%s • %s%s" % [st.cost_text("RELAY_BEACON"), st.time_label(st.build_ms("RELAY_BEACON")), st.upkeep_suffix("RELAY_BEACON")]
		out.append(row("build_relay_beacon", "Build Relay Beacon", detail("build_relay_beacon") + suffix(), chained("RELAY_BEACON", free, slot if slot != "" else "Unavailable", cost)))
	var siege := _siege_row()
	if not siege.is_empty():
		out.append(siege)
	return out


func _slot_or(type: String) -> String:
	var reason := st.slot_reason(type)
	return reason if reason != "" else "Unavailable"


## Sky Dock, Ambaric Transformer, Resonance Grid, Ministry Hall, the depots
## and the weapons factories: tech, a free tile, free slots.
func _plain_row(id: String, type: String, label: String, effect_text: String, note := "", no_plot := "") -> Dictionary:
	var tech := String(BuildCatalogState.action(id).get("tech", ""))
	var researched := tech == "" or st.has_build_tech(tech)
	var ok := researched and no_plot == "" and st.has_slots(type) and not occupied()
	var why := "Requires %s" % st.tech_name(tech) if not researched else (no_plot if no_plot != "" else ("Tile already has structure" if occupied() else _slot_or(type)))
	return row(id, label, detail(id) + suffix(), chained(type, ok, why, line(type, effect_text, note)))


## On a grown town of ours: why none of its plots is open, "" when one is.
func _no_plot() -> String:
	var town := st.tier_of(tile) not in ["", "SETTLEMENT"] and String(tile.get("ownershipState", "")) == "SETTLED"
	return BuildCatalogTown.open_plot_reason(st, index) if town else ""


func _monument_row(id: String, type: String, name: String) -> Dictionary:
	var tech := String(BuildCatalogState.action(id).get("tech", ""))
	var parts := 0
	for n in range(1, 4):
		if st.owned_active("%s_PART_%d" % [type, n]) > 0:
			parts += 1
	var built := st.built_anywhere(type)
	var ok := st.has_build_tech(tech) and parts >= 3 and not built and not occupied() and st.has_slots(type)
	var why := "Requires %s" % name if not st.has_build_tech(tech) else ("%s already built" % name if built else ("Build 3 %s parts first" % name if parts < 3 else ("Tile already has structure" if occupied() else _slot_or(type))))
	return row(id, "Build %s" % name, detail(id) + suffix(), chained(type, ok, why, line(type, effect("MONUMENT_FINAL")), 0))


func _hydroworks_row() -> Dictionary:
	var type := "HYDROWORKS"
	var tech := String(BuildCatalogState.action("build_hydroworks").get("tech", ""))
	var why := ""
	if occupied() or has("economicStructure"):
		why = "Tile already has structure"
	elif tech != "" and not st.researched(tech):
		why = "Requires %s" % tech
	elif st.gold() < float(BuildCatalogState.structure(type).get("gold", {}).get("base", 0)):
		why = "Need %d coin" % int(BuildCatalogState.structure(type).get("gold", {}).get("base", 0))
	elif st.slot_reason(type) != "":
		why = st.slot_reason(type)
	elif st.manpower() < st.manpower_cost(type):
		why = "Need %d manpower" % st.manpower_cost(type)
	return row("build_hydroworks", "Build Hydroworks", detail("build_hydroworks") + suffix(), chained(type, why == "", why if why != "" else "Unavailable", line(type, effect(type))))


## buildAfcActionForTile: with no AFC left, the replacement call-down.
func _afc_row() -> Dictionary:
	if st.owned("AFC") > 0:
		return {}
	var recovery: Variant = st.session.player.get("afcRecovery")
	var pending: bool = recovery is Dictionary and bool(recovery.get("pending", false))
	var price := int(BuildCatalogState.data().get("constants", {}).get("afcReplacementCost", 20))
	var reason := "AFC delivery in progress" if pending else ("Need %d coin" % price if st.gold() < price else "")
	return {"id": "build_afc", "label": "AFC inbound" if pending else "Call down replacement AFC", "detail": "", "cost": "%d coin · 60-second landing" % price, "disabled": reason != "", "reason": reason, "structure": ""}


## The Fortify row and its tier picker (fortTierOptionsForTile, tierRowAvailability).
func _fortify_row() -> Dictionary:
	if has("siegeBattery") or not (has("fort") or shows("PALISADE")):
		return {}
	var tiers := fort_tiers()
	if tiers.is_empty():
		return {}
	var current := String(tile["fort"].get("variant", "FORT")) if has("fort") else ""
	var text := String(BuildCatalogState.data().get("variants", {}).get("build_fortification", {}).get(current, "")) if current != "" else detail("build_fortification")
	var out := {"id": "build_fortification", "label": "Upgrade fortification" if current != "" else "Fortify", "detail": text + suffix(), "cost": "Choose a tier: %s" % " · ".join(tiers.map(func(t: Dictionary) -> String: return t["label"])), "structure": "FORT", "tiers": tiers}
	_tier_availability(out, tiers)
	return out


func _afford(men: int, price: int, settles: bool) -> String:
	var total_gold := price
	var total_men := men + (st.settle_manpower() if settles else 0)
	if total_gold > 0 and st.gold() < total_gold:
		return "Need %d coin" % total_gold
	if st.manpower() < total_men:
		return "Need %d manpower" % total_men
	return ""


## fortPerimeterGarrisonText: the plain land you hold inside the perimeter, which the server garrisons once the fort stands.
func _perimeter_garrison(variant: String) -> String:
	var radius := int(MarchOdds.PERIMETER_RADIUS.get(variant, 0))
	var here := Vector2i(index % st.world.width, index / st.world.width)
	var waiting := 0
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var near := st.world.index_of(posmod(here.x + dx, st.world.width), posmod(here.y + dy, st.world.height))
			var at: Dictionary = st.session.tile(near)
			if String(at.get("ownerId", "")) == st.me() and String(at.get("ownershipState", "")) == "FRONTIER" and not at.get("town") and not at.get("dockId") and not at.get("resource") and TileActionCosts.in_reach(st.session, st.world, near):
				waiting += 1
	return " • then garrisons %d %s around it (%d manpower)" % [waiting, "tile" if waiting == 1 else "tiles", waiting * st.settle_manpower()] if waiting > 0 else ""


func fort_tiers() -> Array:
	var ladder: Dictionary = BuildCatalogState.data().get("fortTiers", {})
	var current := String(tile["fort"].get("variant", "FORT")) if has("fort") else ""
	var garrison := " • + garrison (%s)" % st.time_label(TileActionCosts.settle_ms(st.session, st.world, index)) if frontier else ""
	var out: Array = []
	var best := "THUNDER_BASTION" if st.has_build_tech("steelworking") else ("TITANIUM_BASTION" if st.has_build_tech("fortified-walls") else "FORT")
	var waived := st.afc_effect("fortTechWaiver") > 0.0
	for variant: String in FORT_ORDER:
		var tier: Dictionary = ladder.get(variant, {})
		if variant == "PALISADE" and current != "":
			continue
		if variant != "PALISADE" and current != "" and current != "PALISADE" and FORT_ORDER.find(variant) <= FORT_ORDER.find(current):
			continue
		var free := variant != "PALISADE" and (current == "" or current == "PALISADE") and float(st.session.player.get("freeFortsUsed", 0)) < st.afc_effect("freeFortCount")
		var men := 0 if free else st.manpower_cost(variant, int(tier.get("manpower", 0)))
		var reason := ""
		var link := ""
		if variant == "PALISADE":
			reason = st.slot_reason("PALISADE")
			if reason == "":
				reason = _afford(men, int(tier.get("gold", 0)), frontier)
		elif not (st.researched(FORT_MODULE) or waived) and not st.module_installed(FORT_MODULE):
			reason = "Requires %s" % st.tech_name(FORT_MODULE)
			link = FORT_MODULE
		elif tier.get("tech") is String and FORT_ORDER.find(variant) > FORT_ORDER.find(best):
			reason = "Requires %s" % st.tech_name(String(tier["tech"]))
			link = String(tier["tech"])
		elif not waived and not st.module_installed(FORT_MODULE):
			reason = "Install %s on an active AFC" % st.tech_name(FORT_MODULE)
		else:
			reason = st.slot_reason(variant, current)
			if reason == "":
				reason = _afford(men, int(tier.get("gold", 0)), frontier)
		var men_text := "free (Fortification Patterns)" if free else "%d manpower" % men
		var cost := "%s • %s%s%s%s" % [men_text, st.time_label(st.build_ms(variant, float(tier.get("buildMs", 0)))), garrison, _perimeter_garrison(variant), "" if free and st.slot_needs(variant, current).is_empty() else st.upkeep_suffix(variant)]
		out.append({"variant": variant, "structure": "PALISADE" if variant == "PALISADE" else "FORT", "tier": "" if variant == "PALISADE" else variant, "label": String(tier.get("label", variant)), "stat": String(tier.get("stat", "")), "cost": cost, "disabled": reason != "", "reason": reason, "tech_id": link})
	return out


## tierRowAvailability: live while any tier can be built; else the first real blocker.
func _tier_availability(out: Dictionary, tiers: Array) -> void:
	for t: Dictionary in tiers:
		if not t["disabled"]:
			out["disabled"] = false
			out["reason"] = ""
			return
	var reason := ""
	for t: Dictionary in tiers:
		if String(t["reason"]) != "" and not String(t["reason"]).begins_with("Requires "):
			reason = t["reason"]
			break
	if reason == "" and not tiers.is_empty():
		reason = tiers[0]["reason"]
	out["disabled"] = true
	out["reason"] = reason


## siegeCampAction with siegeTierOptionsForTile.
func _siege_row() -> Dictionary:
	if String(tile.get("ownerId", "")) != st.me() or has("fort") or has("observatory"):
		return {}
	var beacon := works_type() == "RELAY_BEACON"
	if not (has("siegeBattery") or not has("economicStructure") or beacon):
		return {}
	var out_of_reach := frontier and String(tile.get("reachOwnerId", "")) == ""
	var ladder: Dictionary = BuildCatalogState.data().get("siegeTiers", {})
	var current := String(tile["siegeBattery"].get("variant", "SIEGE_BATTERY")) if has("siegeBattery") else ""
	var best := "DREAD_TOWER" if st.has_build_tech("standing-army") else ("SIEGE_TOWER" if st.has_build_tech("siegecraft") else "SIEGE_BATTERY")
	var tiers: Array = []
	for variant: String in SIEGE_TYPES:
		if current != "" and SIEGE_TYPES.find(variant) <= SIEGE_TYPES.find(current):
			continue
		var tier: Dictionary = ladder.get(variant, {})
		var men := st.manpower_cost(variant, int(tier.get("manpower", 0)))
		var reason := ""
		var link := ""
		if not st.has_build_tech(SIEGE_MODULE):
			reason = "Requires %s" % st.tech_name(SIEGE_MODULE)
			link = SIEGE_MODULE
		elif tier.get("tech") is String and SIEGE_TYPES.find(variant) > SIEGE_TYPES.find(best):
			reason = "Requires %s" % st.tech_name(String(tier["tech"]))
			link = String(tier["tech"])
		elif out_of_reach:
			reason = OUT_OF_REACH
		else:
			reason = st.slot_reason(variant, current)
			if reason == "":
				reason = _afford(men, int(tier.get("gold", 0)), false)
		var cost := "%d manpower • %s%s" % [men, st.time_label(st.build_ms(variant, float(tier.get("buildMs", 0)))), st.upkeep_suffix(variant)]
		tiers.append({"variant": variant, "structure": "SIEGE_BATTERY", "tier": variant, "label": String(tier.get("label", variant)), "stat": String(tier.get("stat", "")), "cost": cost, "disabled": reason != "", "reason": reason, "tech_id": link})
	if tiers.is_empty():
		return {}
	var variants: Dictionary = BuildCatalogState.data().get("variants", {})
	var text := String(variants.get("build_siege_camp", {}).get(current, "")) if current != "" else (String(variants.get("build_siege_camp_beacon", "")) if beacon else detail("build_siege_camp"))
	var out := {"id": "build_siege_camp", "label": "Upgrade siege" if current != "" else "Siege", "detail": text, "cost": "Choose a tier: %s" % " · ".join(tiers.map(func(t: Dictionary) -> String: return t["label"])), "structure": "SIEGE_BATTERY", "tiers": tiers}
	_tier_availability(out, tiers)
	return out
