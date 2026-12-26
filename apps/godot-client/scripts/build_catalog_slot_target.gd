class_name BuildCatalogSlotTarget
extends RefCounted
## Where the Chronicle's "development slots are free" row sends the player
## (client-visit-agenda-slot-target.ts): a garrisoned town with an open build
## plot and a building it can start there now, else a plot by one of our towns
## that a Garrison would open. With neither the row is left out.

## A town's build rows are the slow part: at most this many towns are asked.
const MAX_BUILD_CHECKS := 3


## {kind ("build" / "garrison"), town, sub, focus (tile index)} or {}. `rows` are HudScreenTownsData.rows;
## `can_build` takes a town's index.
static func find(session: LiveSession, rows: Array, can_build := Callable()) -> Dictionary:
	var ask := can_build if can_build.is_valid() else can_build_on_plot.bind(session)
	var state := BuildCatalogState.new(session)
	var asked := 0
	for row: Dictionary in rows:
		var town := int(row["index"])
		if asked >= MAX_BUILD_CHECKS:
			break
		if String(session.tile(town).get("ownershipState", "")) != "SETTLED":
			continue
		if not BuildCatalogTown.plots(state, town).any(func(plot: Dictionary) -> bool: return plot["state"] == "open"):
			continue
		asked += 1
		if ask.call(town):
			return {"kind": "build", "town": row["name"], "sub": "%s has an open build plot" % row["name"], "focus": town}
	var planned := HudScreenTownsData.garrisoning(session.player)
	for row: Dictionary in rows:
		var plot := garrisonable_plot(state, int(row["index"]), planned)
		if plot >= 0:
			return {"kind": "garrison", "town": row["name"], "sub": "Garrison a plot by %s" % row["name"], "focus": plot}
	return {}


## Whether the town's own build rows offer a building for one of its plots now.
static func can_build_on_plot(town: int, session: LiveSession) -> bool:
	return BuildCatalog.rows_for_town(session, town).any(func(row: Dictionary) -> bool:
		return not row["disabled"] and bool(BuildCatalogState.structure(String(row["structure"])).get("requiresTownOrSupport", false)))


## The first of garrisonable_plots; -1 without one.
static func garrisonable_plot(state: BuildCatalogState, town: int, planned: Dictionary) -> int:
	var list := garrisonable_plots(state, town, planned)
	return -1 if list.is_empty() else list[0]


## garrisonableTownPlotsFor: a garrisoned town's plots that are our frontier
## land, in reach and not already being garrisoned.
static func garrisonable_plots(state: BuildCatalogState, town: int, planned: Dictionary) -> PackedInt32Array:
	var out := PackedInt32Array()
	if String(state.tile(town).get("ownershipState", "")) != "SETTLED":
		return out
	for plot: Dictionary in BuildCatalogTown.plots(state, town):
		var index := int(plot["index"])
		var tile := state.tile(index)
		if plot["state"] != "locked" or String(tile.get("ownerId", "")) != state.me() or String(tile.get("ownershipState", "")) != "FRONTIER" or bool(tile.get("fogged", false)):
			continue
		if planned.has("%d,%d" % [state.xy(index).x, state.xy(index).y]):
			continue
		if TileActionCosts.in_reach(state.session, state.world, index) or TileActionCosts.ignores_reach(tile):
			out.append(index)
	return out
