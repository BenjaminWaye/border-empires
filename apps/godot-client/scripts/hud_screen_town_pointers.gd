class_name HudScreenTownPointers
extends RefCounted
## The links under a greyed build row (client-hud-v2-build-list.ts):
## "Short 30 · Manufactory +10 each →" for a build short of coin while a town
## can take a Manufactory (client-hud-v2-manufactory-pointer.ts, its source
## the tracker's manufactoryTown: client-hud-v2-next-step-sources.ts), and
## "Build a Farm Plot in Ashford →" for one short of a FOOD slot
## (client-hud-v2-farm-plot-pointer.ts, nearestFarmPlotTown). Both open that
## town; the Farm Plot one with Farm Plot picked. One short of another slot
## names the building that supplies it, "Build Aether Condenser in Ashford →"
## (client-hud-v2-slot-supplier-pointer.ts).

const MANUFACTORY_BONUS := 20  # MANUFACTORY_INSTANT_GOLD_BONUS (server-game-constants.ts)
const FARM_PLOT_ACTION := "build_farm_plot"
const NEED_COIN := "^Need ([\\d,]+) coin\\.?$"
const FOOD_SLOT := "^Need (a|\\d+) free FOOD slots?\\b"
const SUPPLIED_SLOT := "^Need (?:a|\\d+) free (CRYSTAL|TITANIUM|UMBRITE) slots?\\b"
## resource: [type, High-Yield type, action, stacks in one town]
const SUPPLIERS := {
	"CRYSTAL": ["AETHER_CONDENSER", "HIGH_YIELD_AETHER_CONDENSER", "build_aether_condenser", true],
	"TITANIUM": ["TITANIUM_WORKS", "HIGH_YIELD_TITANIUM_WORKS", "build_titanium_works", false],
	"UMBRITE": ["UMBRITE_WORKS", "HIGH_YIELD_UMBRITE_WORKS", "build_umbrite_works", false],
}

var state: BuildCatalogState
var origin := -1
var _manufactory := -2
var _farm := -2


func _init(session: LiveSession, from: int) -> void:
	state = BuildCatalogState.new(session)
	origin = from if from >= 0 else session.home


## {text, town} for a row greyed "Need N coin", or {}.
func coin_short(row: Dictionary) -> Dictionary:
	var found := RegEx.create_from_string(NEED_COIN).search(String(row.get("reason", "")).strip_edges())
	if found == null or not row.get("disabled", false) or String(row.get("tech_id", "")) != "":
		return {}
	var town := manufactory_town()
	if town < 0:
		return {}
	var short := ceili(float(found.get_string(1).replace(",", "")) - state.gold())
	if short <= 0:
		return {}
	return {"text": "Short %s · Manufactory +%d each" % [HudScreenTownText.fmt(short), MANUFACTORY_BONUS], "town": town}


## {text, town} for a row greyed for a FOOD slot, or {}.
func farm_plot(row: Dictionary) -> Dictionary:
	var found := RegEx.create_from_string(FOOD_SLOT).search(String(row.get("reason", "")).strip_edges())
	if found == null or not row.get("disabled", false) or row.get("id") == FARM_PLOT_ACTION or String(row.get("tech_id", "")) != "":
		return {}
	if state.manpower() < state.manpower_cost("FARM_PLOT"):
		return {}
	var town := farm_plot_town()
	if town < 0:
		return {}
	var need := 1 if found.get_string(1) == "a" else int(found.get_string(1))
	if HudScreenTownFoodPlots.pending(state) >= need - state.free_slots("FOOD"):
		return {}
	var name := String(state.tile(town).get("town", {}).get("name", ""))
	return {"text": "Build a Farm Plot" + (" in %s" % name if name != "" else ""), "town": town}


## slotSupplierPointerFor: {text, town, action} for a row greyed for a CRYSTAL,
## TITANIUM or UMBRITE slot a researched building supplies, or {}. Shown while
## short of manpower too; not while one is on its way or a Works stands.
func slot_supplier(row: Dictionary) -> Dictionary:
	var found := RegEx.create_from_string(SUPPLIED_SLOT).search(String(row.get("reason", "")).strip_edges())
	if found == null or not row.get("disabled", false) or String(row.get("tech_id", "")) != "":
		return {}
	var supplier: Array = SUPPLIERS[found.get_string(1)]
	var action := BuildCatalogState.action(supplier[2])
	var tech := String(action.get("tech", ""))
	if tech != "" and not state.has_build_tech(tech):
		return {}
	for type: String in [supplier[0], supplier[1]]:
		var standing := state.owned_active(type) if supplier[3] else 0
		if state.owned_live(type) > standing or _queued(type):
			return {}
	var town := farm_plot_town()
	if town < 0:
		return {}
	var name := String(state.tile(town).get("town", {}).get("name", ""))
	return {"text": "Build %s" % String(BuildCatalogState.structure(supplier[0]).get("name", "")) + (" in %s" % name if name != "" else ""), "town": town, "action": supplier[2]}


## slotSupplierManifestFor: {text, tech} when that building isn't researched: the first Manifest that leads to it.
func slot_manifest(row: Dictionary) -> Dictionary:
	var found := RegEx.create_from_string(SUPPLIED_SLOT).search(String(row.get("reason", "")).strip_edges())
	if found == null or not row.get("disabled", false) or String(row.get("tech_id", "")) != "":
		return {}
	var supplier: Array = SUPPLIERS[found.get_string(1)]
	var tech := String(BuildCatalogState.action(supplier[2]).get("tech", ""))
	if tech == "" or state.has_build_tech(tech):
		return {}
	var first := HudScreenTownExtras.first_open_tech(state.session, tech)
	if first.is_empty():
		return {}
	var step := " (1 of %d)" % first["of"] if int(first["of"]) > 1 else ""
	return {"text": "%s: %s%s" % [BuildCatalogState.structure(supplier[0]).get("name", ""), first["name"], step], "tech": first["tech"]}


func _queued(type: String) -> bool:
	var list: Variant = state.session.player.get("devQueue")
	return list is Array and (list as Array).any(func(entry: Variant) -> bool: return entry is Dictionary and String(entry.get("structureType", "")) == type)


## The nearest garrisoned town past a Settlement with an open plot, when a
## Manufactory is researched, has its slot and its manpower is in hand.
func manufactory_town() -> int:
	if _manufactory != -2:
		return _manufactory
	_manufactory = -1
	var tech := String(BuildCatalogState.action("build_manufactory").get("tech", ""))
	if (tech != "" and not state.researched(tech)) or not state.has_slots("MANUFACTORY") or state.manpower() < state.manpower_cost("MANUFACTORY"):
		return _manufactory
	var best := INF
	for town: int in state.session.own_towns:
		var tile := state.tile(town)
		if not _grown(tile) or BuildCatalogTown.open_plot_reason(state, town) != "":
			continue
		var distance := _distance(town, state.session.home)
		if distance < best:
			best = distance
			_manufactory = town
	return _manufactory


## nearestFarmPlotTown: nearest to the selected tile, with a free plot that is not a resource tile.
func farm_plot_town() -> int:
	if _farm != -2:
		return _farm
	_farm = -1
	var towns: Array = state.session.own_towns.keys().filter(func(town: int) -> bool: return _grown(state.tile(town)) and not bool(state.tile(town).get("fogged", false)))
	towns.sort_custom(func(a: int, b: int) -> bool: return _distance(a, origin) < _distance(b, origin))
	var busy := _busy()
	for town: int in towns:
		for plot: Dictionary in BuildCatalogTown.plots(state, town):
			if plot["state"] == "open" and String(state.tile(plot["index"]).get("resource", "")) == "" and not busy.has(plot["index"]):
				_farm = town
				return _farm
	return _farm


func _grown(tile: Dictionary) -> bool:
	return String(tile.get("ownerId", "")) == state.me() and String(tile.get("ownershipState", "")) == "SETTLED" and tile.get("town") is Dictionary and state.tier_of(tile) != "SETTLEMENT"


func _distance(a: int, b: int) -> float:
	if a < 0 or b < 0:
		return 0.0
	var width := state.session.world.width
	return absf(a % width - b % width) + absf(a / width - b / width)


func _busy() -> Dictionary:
	var out := {}
	for key: String in ["devQueue", "pendingSettlements"]:
		var list: Variant = state.session.player.get(key)
		for entry: Variant in list if list is Array else []:
			if entry is Dictionary:
				var at := String(entry.get("tileKey", "%d,%d" % [int(entry.get("x", -1)), int(entry.get("y", -1))])).split(",")
				if at.size() == 2:
					out[state.at(int(at[0]), int(at[1]))] = true
	return out
