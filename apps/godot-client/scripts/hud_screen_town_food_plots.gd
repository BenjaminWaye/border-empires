class_name HudScreenTownFoodPlots
extends RefCounted
## primaryFoodFix's third kind (client-hud-v2-food-shortage.ts): with no grain
## or fish to garrison or expand to, "Build N Farm Plots" in the town nearest
## home that has an open plot, N = min(shortage less the plots already on
## their way, free plots, plots the
## manpower in hand pays for). Pressing it queues them through the same build
## rows as the Town screen's Place (queueFarmPlots, client-hud-v2-food-plots.ts)
## and centres the map on the town. The server checks every one again.
## Hook: OrdersTrackerRows.food() adds this when it has no other fix; the fix
## carries "run", which the tracker's and the Town screen's buttons call.

const ACTION := "build_farm_plot"


const HYDROGARDEN_YIELD := 3  # FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT


## nearestFarmPlotTown + plotsToQueue: {town, free, cost, count (min(free, affordable))}, or {}.
static func scan(session: LiveSession) -> Dictionary:
	var state := BuildCatalogState.new(session)
	var cost := state.manpower_cost("FARM_PLOT")
	var towns: Array = session.own_towns.keys().filter(func(town: int) -> bool: return _grown(state, town))
	var home: int = session.home
	towns.sort_custom(func(a: int, b: int) -> bool: return _distance(session, a, home) < _distance(session, b, home))
	for town: int in towns:
		var free := open_plots(state, town).size()
		if free > 0:
			var affordable := floori(maxf(0.0, state.manpower()) / cost) if cost > 0 else free
			return {"town": town, "free": free, "cost": cost, "count": mini(free, affordable)}
	return {}


## Farm Plots on their way: queued, or going up.
static func pending(state: BuildCatalogState) -> int:
	var count := 0
	var queue: Variant = state.session.player.get("devQueue")
	for entry: Variant in queue if queue is Array else []:
		if entry is Dictionary and String(entry.get("kind", "")) == "BUILD" and String(entry.get("structureType", "")) == "FARM_PLOT":
			count += 1
	for index: int in state.session.own_works:  # any state; own_structures holds only finished ones
		var works: Variant = state.tile(index).get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) == "FARM_PLOT" and String(works.get("status", "")) == "under_construction" and String(works.get("ownerId", "")) == state.me():
			count += 1
	return count


## {label, kind: "plots", index (the town), count, run}, or {}.
static func fix(session: LiveSession, short: int) -> Dictionary:
	var found := scan(session)
	var count := mini(short - pending(BuildCatalogState.new(session)), int(found.get("count", 0)))
	if count <= 0:
		return {}
	return {"label": "Build %s · %d MP" % [_plural(count, "Farm Plot"), count * int(found["cost"])], "kind": "plots", "index": found["town"], "count": count, "run": ask.bind(session, found["town"], count, count * int(found["cost"]))}


## The unfolded FOOD list's Farm Plots step (foodShortageSteps): {title, sub, index, run}; without
## the manpower for one plot, what it costs and nothing to tap (index -1). {} with no town to take one.
static func step(session: LiveSession, hyperfeed: bool, short: int) -> Dictionary:
	var found := scan(session)
	if found.is_empty():
		return {}
	var each := "+1 FOOD each, %d upgraded" % HYDROGARDEN_YIELD if hyperfeed else "+1 FOOD each"
	var free := _plural(int(found["free"]), "plot")
	var coming := pending(BuildCatalogState.new(session))
	if short <= 0 and coming == 0:
		return {}  # Hydrogardens on their way cover it
	if coming >= short:
		return {"title": "%s on the way" % _plural(coming, "Farm Plot"), "sub": each, "index": -1}
	var count := mini(short - coming, int(found["count"]))
	if count <= 0:
		return {"title": "Farm Plots (%s free)" % free, "sub": "Need %d MP · %s" % [found["cost"], each], "index": -1}
	var name := String(session.tile(found["town"]).get("town", {}).get("name", ""))
	return {"title": "Build %s (%s free)" % [_plural(count, "Farm Plot"), free], "sub": "%d MP · %s%s" % [count * int(found["cost"]), each, " · %s" % name if name != "" else ""], "index": found["town"], "run": ask.bind(session, found["town"], count, count * int(found["cost"]))}


static func _plural(n: int, word: String) -> String:
	return "%d %s%s" % [n, word, "" if n == 1 else "s"]


## freeFarmPlotCount: this town's open plots without a resource, nothing queued or going up there.
static func open_plots(state: BuildCatalogState, town: int) -> Array:
	var busy := {}
	for key: String in ["devQueue", "pendingSettlements"]:
		var list: Variant = state.session.player.get(key)
		for entry: Variant in list if list is Array else []:
			if entry is Dictionary:
				busy[state.at(int(entry.get("x", -1)), int(entry.get("y", -1)))] = true
	var out: Array = []
	for plot: Dictionary in BuildCatalogTown.plots(state, town):
		if plot["state"] == "open" and String(state.tile(plot["index"]).get("resource", "")) == "" and not busy.has(plot["index"]):
			out.append(plot["index"])
	return out


## Several plots at once ask first (queueFarmPlotsAndReport): a stray tap on a town's banner spent 1,200 manpower.
static func ask(session: LiveSession, town: int, count: int, manpower: int) -> void:
	if count <= 1 or FlowGame.current == null or FlowGame.current.confirm == null:
		run(session, town, count)
		return
	var name := String(session.tile(town).get("town", {}).get("name", ""))
	FlowGame.current.confirm.ask("Build %s? %s manpower%s" % [_plural(count, "Farm Plot"), HudScreenBase.num(manpower), " · %s" % name if name != "" else ""], run.bind(session, town, count))


## queueFarmPlots: up to `count` Farm Plots on the town's open plots, then the map there.
static func run(session: LiveSession, town: int, count: int) -> int:
	var queued := 0
	for plot: int in open_plots(BuildCatalogState.new(session), town):
		if queued >= count:
			break
		for row: Dictionary in BuildCatalog.rows_for_tile(session, plot):
			if row["id"] == ACTION and not row["disabled"]:
				if BuildCatalog.send(session, row) != "":
					queued += 1
				break
	return queued


static func _grown(state: BuildCatalogState, town: int) -> bool:
	var tile := state.tile(town)
	return String(tile.get("ownerId", "")) == state.me() and String(tile.get("ownershipState", "")) == "SETTLED" and tile.get("town") is Dictionary and state.tier_of(tile) not in ["", "SETTLEMENT"] and not bool(tile.get("fogged", false))


static func _distance(session: LiveSession, a: int, b: int) -> int:
	if b < 0:
		return 0
	var width := session.world.width
	return absi(a % width - b % width) + absi(a / width - b / width)
