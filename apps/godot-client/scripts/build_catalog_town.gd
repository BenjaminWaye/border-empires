class_name BuildCatalogTown
extends RefCounted
## Build rows that serve a town or sit on a deposit or dock, ported from
## client-tile-action-logic.ts (the townBuildSource block and the dock row),
## client-resource-build-actions.ts, refinery-tile-actions.ts,
## farm-plot-tile-actions.ts and client-town-tile-support-gate.ts; plus the
## town's build plots (client-hud-v2-town-plots.ts) and the plot a building
## placed from the town goes on (client-hud-v2-town-build-target.ts).

const PLOT_NEEDS_GARRISON := "Garrison a tile next to this town first"
const PLOTS_TAKEN := "No open build plot next to this town"
const PLOTS_FULL := "Plots full. Remove a building first"
const NO_PLOT := "No open plot can take this"
const NO_PLOT_RESOURCE := "No open plot can take this: all are resource tiles"
## [action, structure, label, one-per-town types (empty: stacks), slot-gated, cost effect key]
const SUPPORT := [
	["build_manufactory", "MANUFACTORY", "Build Manufactory", [], true, "MANUFACTORY"],
	["build_incubation_engine", "INCUBATION_ENGINE", "Build Incubation Engine", ["INCUBATION_ENGINE"], true, "INCUBATION_ENGINE"],
	["build_census_hall", "CENSUS_HALL", "Build Census Hall", ["CENSUS_HALL"], true, "CENSUS_HALL"],
	["build_clearing_house", "CLEARING_HOUSE", "Build Clearing House", ["CLEARING_HOUSE"], true, "CLEARING_HOUSE"],
	["build_trade_nexus", "TRADE_NEXUS", "Build Trade Nexus", ["TRADE_NEXUS"], true, "TRADE_NEXUS"],
	["build_umbrite_works", "UMBRITE_WORKS", "Build Umbrite Works", ["UMBRITE_WORKS", "HIGH_YIELD_UMBRITE_WORKS"], false, ""],
	["build_titanium_works", "TITANIUM_WORKS", "Build Titanium Works", ["TITANIUM_WORKS", "HIGH_YIELD_TITANIUM_WORKS"], false, ""],
	["build_aether_condenser", "AETHER_CONDENSER", "Build Aether Condenser", [], false, ""],
	["build_neural_works", "NEURAL_WORKS", "Build Neural Works", ["NEURAL_WORKS"], true, "NEURAL_WORKS"],
]
const LATE := [
	["build_reserve_lattice", "RESERVE_LATTICE", "Build Reserve Lattice", ["RESERVE_LATTICE"], true, "RESERVE_LATTICE"],
	["build_ancillary_factory", "ANCILLARY_FACTORY", "Build Ancillary Factory", [], true, "ANCILLARY_FACTORY"],
]
const REFINERIES := ["build_titanium_refinery", "build_umbrite_refinery", "build_crystal_refinery", "build_titanium_smelter", "build_umbrite_distillery", "build_crystal_cutter"]

var r: BuildCatalogRules
var st: BuildCatalogState


func _init(rules: BuildCatalogRules) -> void:
	r = rules
	st = rules.st


## The town a building ordered here serves: a grown, garrisoned town itself,
## else the town whose ring holds this tile.
func source() -> int:
	if st.tier_of(r.tile) not in ["", "SETTLEMENT"] and String(r.tile.get("ownershipState", "")) == "SETTLED":
		return r.index
	var towns := st.supported_towns(r.index)
	return towns[0] if not towns.is_empty() else -1


func blocking() -> bool:
	return r.has("siegeBattery") or r.has("observatory") or r.has("economicStructure")


## supportPlacementBlockedReason.
func support_blocked(town: int) -> String:
	if town < 0:
		return ""
	if town != r.index:
		return "Tile already has structure" if blocking() else ""
	return open_plot_reason(st, town)


## townTileOpenPlotReason.
static func open_plot_reason(state: BuildCatalogState, town: int) -> String:
	var found := plots(state, town)
	if found.is_empty():
		return ""
	for plot: Dictionary in found:
		if plot["state"] == "open":
			return ""
	for plot: Dictionary in found:
		if plot["state"] == "locked":
			return PLOT_NEEDS_GARRISON
	return PLOTS_FULL if _removal_frees_plot(state, found) else PLOTS_TAKEN


## removalWouldFreePlot: a finished building stands on one of these plots, and no removal is queued or running.
static func _removal_frees_plot(state: BuildCatalogState, found: Array) -> bool:
	var leaving := {}
	for entry: Variant in BuildCatalogSlots.queued(state.session):
		if entry is Dictionary and String(entry.get("structureType", "")) == "REMOVE_STRUCTURE":
			leaving[BuildCatalogSlots.entry_index(state, entry)] = true
	var removable := false
	for plot: Dictionary in found:
		var tile := state.tile(plot["index"])
		for key: String in ["economicStructure", "observatory", "siegeBattery"]:
			if not (tile.get(key) is Dictionary):
				continue
			var status := String(tile[key].get("status", "active"))
			if status == "removing" or leaving.has(plot["index"]):
				return false
			if status != "under_construction" and String(tile.get("ownershipState", "")) == "SETTLED":
				removable = true
			break
	return removable


## Why no plot of `town` can take a building of `type` (gateTownPlotBuilds).
static func no_plot_reason(state: BuildCatalogState, town: int, type: String) -> String:
	var why := open_plot_reason(state, town)
	if why != "":
		return why
	var open := plots(state, town).filter(func(plot: Dictionary) -> bool: return plot["state"] == "open")
	if open.is_empty():
		return PLOTS_TAKEN
	var excludes := bool(BuildCatalogState.structure(type).get("excludesResourceTiles", false))
	return NO_PLOT_RESOURCE if excludes and open.all(func(plot: Dictionary) -> bool: return String(state.tile(plot["index"]).get("resource", "")) != "") else NO_PLOT


## townBuildPlots: [{index, state: built|building|open|locked}] in ring order;
## empty for a Settlement. A plot with a build or garrison queued on it is
## "building"; tiles in an AFC's or relic's footprint are no plots.
static func plots(state: BuildCatalogState, town: int) -> Array:
	var tier := state.tier_of(state.tile(town))
	if tier == "" or tier == "SETTLEMENT":
		return []
	var busy := {}
	for entry: Variant in BuildCatalogSlots.queued(state.session) + _listed(state, "pendingSettlements") + _listed(state, "autoSettlementQueue"):
		busy[BuildCatalogSlots.entry_index(state, entry)] = true
	var out: Array = []
	for entry: Array in state.ring(town, BuildCatalogState.ring_radius(tier)):
		var tile := state.tile(entry[0])
		if state.tier_of(tile) != "" or String(tile.get("terrain", "LAND")) != "LAND":
			continue
		var owner := String(tile.get("ownerId", ""))
		if owner != "" and owner != state.me():
			continue
		var at := state.xy(entry[0])
		if HudScreenTownsData._landmark_near(state.session, at.x, at.y) or state.assigned_town(entry[0]) != town:
			continue
		var built: Variant = null
		for key: String in ["observatory", "siegeBattery", "economicStructure"]:
			if tile.get(key) is Dictionary and built == null:
				built = tile[key]
		var mark := "locked"
		if owner == state.me() and built is Dictionary:
			mark = "building" if String(built.get("status", "active")) == "under_construction" else "built"
		elif busy.has(entry[0]):
			mark = "building"
		elif owner == state.me() and String(tile.get("ownershipState", "")) == "SETTLED":
			mark = "open"
		out.append({"index": entry[0], "state": mark})
	return out


static func _listed(state: BuildCatalogState, key: String) -> Array:
	var list: Variant = state.session.player.get(key)
	return list if list is Array else []


func _slot_or(type: String) -> String:
	var reason := st.slot_reason(type)
	return reason if reason != "" else "Unavailable"


## Deposit, refinery and Farm Plot rows (resourceBuildActions).
func resource_rows() -> Array:
	var out: Array = []
	var deposit := _deposit_row()
	if not deposit.is_empty():
		out.append(deposit)
	var town := source()
	if town >= 0:
		out.append_array(_refinery_rows(town))
	out.append_array(_farm_rows(town))
	return out


func _deposit_row() -> Dictionary:
	var resource := String(r.tile.get("resource", ""))
	var networks: Dictionary = BuildCatalogState.data().get("networks", {})
	var id := ""
	var type := ""
	var name := ""
	var tech := ""
	var requirement := ""
	if networks.has(resource):
		var spec: Dictionary = networks[resource]
		id = String(spec["action"])
		type = String(spec["building"])
		name = String(spec["buildingName"])
		tech = String(spec["tech"])
		requirement = "Requires %s" % st.tech_name(tech)
	elif resource == "FARM":
		id = "build_hydrogarden"
		type = "HYDROGARDEN"
		name = "Hydrogarden"
		tech = "agriculture"
		requirement = "Requires Hyperfeed Seedstock Consignment"
	else:
		return {}
	var ok := not blocking() and st.has_build_tech(tech) and st.has_slots(type)
	var why := "Tile already has structure" if blocking() else (requirement if not st.has_build_tech(tech) else _slot_or(type))
	return r.row(id, "Build %s" % name, r.detail(id) + r.suffix(), r.chained(type, ok, why, r.line(type, r.effect(type))))


## refineryBuildRows: the town's refineries, each with the field search
## (BuildCatalogRefinery), then the one-per-town boosters.
func _refinery_rows(town: int) -> Array:
	var out: Array = []
	var blocked := support_blocked(town)
	var search := BuildCatalogRefinery.new(st)
	for id: String in REFINERIES:
		var action := BuildCatalogState.action(id)
		var tech := String(action.get("tech", ""))
		var type := String(action.get("structure", ""))
		var name := String(BuildCatalogState.structure(type).get("name", type))
		var tech_why := "" if tech == "" or st.has_build_tech(tech) else "Requires %s" % st.tech_name(tech)
		if BuildCatalogRefinery.FIELDS.has(type):
			var resource := String(BuildCatalogRefinery.NAMES[BuildCatalogRefinery.FIELDS[type]])
			var options := search.options(type, town) if tech_why == "" and blocked == "" else []
			var eligible := options.filter(func(o: Dictionary) -> bool: return o["status"] == "eligible")
			var reason := blocked if blocked != "" else tech_why
			if reason == "":
				reason = st.slot_reason(type) if not eligible.is_empty() else ("No free %s field linked: %s" % [resource, options[0]["reason"] if String(options[0]["reason"]) != "" else "all taken"] if not options.is_empty() else "No %s field within %d land tiles of this town" % [resource, BuildCatalogRefinery.REACH])
			var best := 0
			for option: Dictionary in eligible:
				best = maxi(best, int(option["gain"]))
			var gain := "best field +%d slots (+%d per garrisoned tile)" % [best, eligible[0]["per_tile"]] if not eligible.is_empty() else "+%d slots per garrisoned field tile" % BuildCatalogRefinery.SLOTS_PER_TILE
			var choose := "Its one eligible field is chosen for you." if eligible.size() == 1 else ("Choose from %d fields." % eligible.size() if eligible.size() > 1 else "")
			var text := ("Processes one %s field within %d land tiles of this town, linked by your land. %s" % [resource, BuildCatalogRefinery.REACH, choose]).strip_edges()
			var made := r.row(id, "Build %s" % name, text, r.chained(type, reason == "", reason if reason != "" else "Unavailable", r.line(type, gain)))
			made["refinery_town"] = town
			out.append(made)
		else:
			var has := st.town_has(town, [type])
			var resource := String(BuildCatalogRefinery.NAMES[BuildCatalogRefinery.FIELDS[BuildCatalogRefinery.BOOSTERS.find_key(type)]])
			var reason := blocked if blocked != "" else ("This town already has a %s" % name if has else (tech_why if tech_why != "" else st.slot_reason(type)))
			var text := "One per town. Each tile this town's %s refineries process gives +%d slots instead of +%d." % [resource, BuildCatalogRefinery.SLOTS_PER_TILE + BuildCatalogRefinery.BOOSTER_SLOTS_PER_TILE, BuildCatalogRefinery.SLOTS_PER_TILE]
			out.append(r.row(id, "Build %s" % name, text, r.chained(type, reason == "", reason if reason != "" else "Unavailable", r.line(type, "+1 slot per processed tile"))))
	return out


func _farm_rows(town: int) -> Array:
	var works: Variant = r.tile.get("economicStructure")
	if works is Dictionary and String(works.get("ownerId", "")) == st.me() and String(works.get("type", "")) == "FARM_PLOT":
		if not String(works.get("status", "")) in ["active", "inactive"]:
			return []
		var tech := String(BuildCatalogState.action("build_hydrogarden_plot").get("tech", "agriculture"))
		var ok := st.researched(tech)
		var why := "" if ok else "Requires %s" % st.tech_name(tech)
		return [r.row("build_hydrogarden_plot", "Upgrade to Hydrogarden Plot", r.detail("build_hydrogarden_plot"), r.chained("HYDROGARDEN_PLOT", ok, why, r.line("HYDROGARDEN_PLOT", r.effect("HYDROGARDEN_PLOT"))))]
	if town < 0 or (st.tier_of(r.tile) == "" and (String(r.tile.get("resource", "")) != "" or works is Dictionary)):
		return []
	var blocked := support_blocked(town)
	return [r.row("build_farm_plot", "Build Farm Plot", r.detail("build_farm_plot"), r.chained("FARM_PLOT", blocked == "", blocked if blocked != "" else "Unavailable", r.line("FARM_PLOT", r.effect("FARM_PLOT"))))]


## The townBuildSource block: support buildings, monument parts, the late
## manpower buildings.
func town_rows() -> Array:
	var town := source()
	if town < 0:
		return []
	var out: Array = []
	var blocked := support_blocked(town)
	for entry: Array in SUPPORT:
		out.append(_support_row(town, blocked, entry))
	var tier := st.tier_of(st.tile(town))
	var great := tier in ["GREAT_CITY", "METROPOLIS"]
	var hosts_part := st.town_has(town, BuildCatalogState.data().get("monumentComponents", []))
	for def: Variant in BuildCatalogState.data().get("monumentParts", []):
		var id := String(def["actionId"])
		var type := String(def["structureType"])
		var mine := st.owned_live(type) > 0
		var tech := String(def["techId"])
		var ok := blocked == "" and not mine and not hosts_part and great and st.has_build_tech(tech) and st.has_slots(type)
		var why := blocked
		if why == "":
			why = "Part already built in nearby town" if mine else ("Nearby great city already hosts a monument component" if hosts_part else ("Requires Great City or Monumental City" if not great else ("Requires %s" % def["techLabel"] if not st.has_build_tech(tech) else _slot_or(type))))
		var line := r.line(type, "1 of 3 unique components for the %s" % def["monumentLabel"])
		out.append(r.row(id, String(def["actionLabel"]), r.detail(id, town) + r.suffix(), r.chained(type, ok, why, line)))
	for entry: Array in LATE:
		out.append(_support_row(town, blocked, entry))
	return out


func _support_row(town: int, blocked: String, entry: Array) -> Dictionary:
	var id: String = entry[0]
	var type: String = entry[1]
	var tech := String(BuildCatalogState.action(id).get("tech", ""))
	var has_one: bool = not entry[3].is_empty() and st.town_has(town, entry[3])
	if type == "INCUBATION_ENGINE":
		var place := st.tile(town)
		has_one = has_one or (place.get("town") is Dictionary and bool(place["town"].get("hasIncubationEngine", false)))
	var slots_ok: bool = not entry[4] or st.has_slots(type)
	var ok := blocked == "" and not has_one and st.has_build_tech(tech) and slots_ok
	var why := blocked
	if why == "":
		var one := "Nearby town already has an %s" if type == "INCUBATION_ENGINE" else "Nearby town already has %s"
		why = one % BuildCatalogState.structure(type).get("name", type) if has_one else ("Requires %s" % st.tech_name(tech) if not st.has_build_tech(tech) else (_slot_or(type) if entry[4] else "Unavailable"))
	var effect_key: String = entry[5]
	if type == "MANUFACTORY":
		var place := st.tile(town)
		effect_key = "MANUFACTORY_CLEARING" if place.get("town") is Dictionary and bool(place["town"].get("clearingHouseActive", false)) else "MANUFACTORY"
	var text := r.detail(id, town)
	if type == "MANUFACTORY" and effect_key == "MANUFACTORY_CLEARING":
		text = String(BuildCatalogState.data().get("variants", {}).get("build_manufactory_clearing", text)).replace(String(BuildCatalogState.data().get("constants", {}).get("townToken", "")), _town_label(town))
	var label: String = entry[2]
	return r.row(id, label, text + r.suffix(), r.chained(type, ok, why, r.line(type, r.effect(effect_key) if effect_key != "" else "")))


func _town_label(town: int) -> String:
	var place := st.tile(town)
	var name := String(place["town"].get("name", "")) if place.get("town") is Dictionary else String(place.get("townName", ""))
	return name if name != "" else "town at (%d, %d)" % [st.xy(town).x, st.xy(town).y]


func dock_rows() -> Array:
	if not r.tile.has("dockId"):
		return []
	var type := "HARBOR_EXCHANGE"
	var ok := not blocking() and st.researched("harborcraft") and st.has_slots(type)
	var why := "Tile already has structure" if blocking() else ("Requires %s" % st.tech_name("harborcraft") if not st.researched("harborcraft") else _slot_or(type))
	return [r.row("build_harbor_exchange", "Build Harbor Exchange", r.detail("build_harbor_exchange") + r.suffix(), r.chained(type, ok, why, r.line(type, r.effect(type))))]
