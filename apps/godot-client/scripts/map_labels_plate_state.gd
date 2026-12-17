class_name MapLabelsPlateState
extends RefCounted
## The game state a town plate reads beyond its own tile, as the web feeds
## townNameplateFor (client-town-nameplates.ts):
## - garrisons under way, queued or planned (garrisonPlannedTileKeys), which
##   keep a FRONTIER town from showing as not garrisoned;
## - plots a Garrison could start on now (townHasPlotsToGarrison);
## - unruly towns (ManpowerBreakdown.biotaTowns);
## - the HUD's one-tap FOOD fix ("Garrison grain ›", client-food-fix-store.ts);
## - unread town captures (client-town-capture-pending.ts): a town that just
##   became ours carries a capture mark until it is opened or lost.

## Oldest unread captures drop off past this (MAX_UNREAD_TOWN_CAPTURES).
const MAX_UNREAD_CAPTURES := 12

var session: LiveSession
var world: WorldData
var garrisoning := {}
var unruly := {}
var fix := {}
var _fix_ready := false
var _game: Node
## Tile index -> true, oldest first.
var captures := {}
## Town tile index -> owner when last seen, for spotting captures.
var _owners := {}


func _init(live_session: LiveSession) -> void:
	session = live_session
	world = live_session.world


## Once per plate refresh: the per-player state every plate shares.
func refresh(game: Node) -> void:
	world = session.world  # the session builds (and rebuilds) its world after this was made
	garrisoning = HudScreenTownsData.garrisoning(session.player)
	unruly = {}
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	if breakdown is Dictionary and breakdown.get("biotaTowns") is Array:
		for town: Variant in breakdown["biotaTowns"]:
			if town is Dictionary and float(town.get("received", 0.0)) < float(town.get("needed", 0.0)):
				unruly[String(town.get("tileKey", ""))] = true
	_game = game
	_fix_ready = false
	for index: int in captures.keys():
		if String(session.tile(index).get("ownerId", "")) != session.self_id:
			captures.erase(index)


func key_of(index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


## emitTownCaptureIfCaptured, for one changed town tile: ours now, someone
## else's (or no one's) when last seen. Call before the tile is re-tracked.
func track(index: int, tile: Dictionary) -> void:
	var is_town := tile.has("town") or tile.has("townType")
	var owner := String(tile.get("ownerId", ""))
	var me := session.self_id
	if _owners.has(index) and me != "" and owner == me and String(_owners[index]) != me and tile.get("town") is Dictionary and FullscreenCards.wants_mark(index):
		captures.erase(index)
		captures[index] = true
		while captures.size() > MAX_UNREAD_CAPTURES:
			captures.erase(captures.keys()[0])
	if is_town:
		_owners[index] = owner
	else:
		_owners.erase(index)


## isOwnTownUngarrisoned: held, not garrisoned, no garrison on its way.
func ungarrisoned(tile: Dictionary, index: int) -> bool:
	return tile.get("town") is Dictionary and String(tile.get("ownershipState", "")) == "FRONTIER" \
		and not bool(tile.get("fogged", false)) and not garrisoning.has(key_of(index))


## garrisonableTownPlots(...).length > 0: our FRONTIER land in a garrisoned,
## grown town's support ring that a Garrison could start on now.
func has_plots(tile: Dictionary, index: int) -> bool:
	var me := session.self_id
	var town: Variant = tile.get("town")
	world = session.world
	if world == null or not (town is Dictionary) or me == "" or String(tile.get("ownerId", "")) != me or String(tile.get("ownershipState", "")) != "SETTLED":
		return false
	var tier := String(town.get("populationTier", "SETTLEMENT"))
	if tier == "SETTLEMENT":
		return false
	var radius := HudScreenTownsData.ring_radius(tier)
	var x := index % world.width
	var y := index / world.width
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var at := posmod(y + dy, world.height) * world.width + posmod(x + dx, world.width)
			if not session.tiles.has(at):
				continue
			var plot: Dictionary = session.tiles[at]
			if String(plot.get("terrain", "")) != "LAND" or plot.has("town") or bool(plot.get("fogged", false)):
				continue
			if String(plot.get("ownerId", "")) != me or String(plot.get("ownershipState", "")) != "FRONTIER":
				continue
			var plot_key := key_of(at)
			if garrisoning.has(plot_key):
				continue
			# garrisonBlockedByReach: outside our reach only a reach-exempt tile may start.
			if not session.reach.has(plot_key) and not TileActionCosts.ignores_reach(plot):
				continue
			return true
	return false


## The HUD's FOOD fix label, read once per refresh and only when an unfed
## plate asks (it walks the tiles).
func fix_label() -> String:
	if not _fix_ready:
		_fix_ready = true
		fix = {}
		var orders: Variant = _game.get("orders") if _game != null else null
		if orders != null and orders.tracker != null and orders.tracker.rows != null:
			fix = orders.tracker.rows.food().get("fix", {})
	return String(fix.get("label", ""))


## The plate's fix button: the HUD's FOOD fix, run from the map.
func run_fix(game: Node) -> void:
	fix_label()
	if fix.is_empty():
		return
	var at: int = fix["index"]
	game.fly_to(at)
	if fix.has("run"):
		fix["run"].call()  # "Build N Farm Plots" (HudScreenTownFoodPlots)
		return
	var ready: bool = game.actions.list(at).any(func(row: Dictionary) -> bool: return row["id"] == "settle" and not bool(row["disabled"]))
	if ready:
		game.actions.run(at, "settle")
	game.host._select_tile(Vector2i(at % world.width, at / world.width))


## The capture mark: opens the town's Town Captured card and clears the
## mark; the Town screen when there is no capture to show.
func open_capture(game: Node, index: int) -> void:
	captures.erase(index)
	if FullscreenCards.open_capture(index):
		return
	var screens: Variant = game.get("screens")
	if screens is HudScreens:
		HudScreenTown.show_town(screens, index)
	else:
		game.fly_to(index)
