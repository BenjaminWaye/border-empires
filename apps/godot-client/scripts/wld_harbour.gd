class_name WldHarbour
extends Node
## The harbour beside every dock (client-map-3d-harbour/, client-harbour-slipways.ts):
## the quay on each dock endpoint, also one whose tile has not said `dockId`
## (the web builds endpoints from mapMeta.dockPairs for that reason), and a
## landing slipway on every known LAND beach of a dock's landing ground
## (Chebyshev radius 1, water on a cardinal side), facing the water and lined
## up with the quay; shrunk to the waterline beside another structure or
## resource, absent under a town, wonder, AFC or dock. Purely visual.

const FACINGS: Array[Vector2i] = [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0)]

var game: LiveGame
var world: WorldData
var _endpoints := {}
var _pairs_seen := -1


static func attach(live_game: LiveGame) -> WldHarbour:
	var node := WldHarbour.new()
	node.name = "WldHarbour"
	node.game = live_game
	node.world = live_game.world
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	return node


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	_read_pairs()
	var docks := {}
	for index in indices:
		if index < 0:
			continue
		var x := index % world.width
		var y := index / world.width
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				var near := WorldWrap.index(world, x + dx, y + dy)
				if is_dock(near):
					docks[near] = true
	if docks.is_empty():
		return
	for dock: int in docks:
		_draw_dock(dock)
	game.sites.flush()


func is_dock(index: int) -> bool:
	return world.dock_set.has(index) or _endpoints.has(index)


func _read_pairs() -> void:
	var meta: Variant = game.session.init.get("mapMeta", {}) if not game.session.init.is_empty() else {}
	var pairs: Variant = meta.get("dockPairs", []) if meta is Dictionary else []
	if not (pairs is Array) or (pairs as Array).size() == _pairs_seen:
		return
	_pairs_seen = (pairs as Array).size()
	_endpoints.clear()
	for pair: Variant in pairs:
		if pair is Dictionary:
			for end: Array in [["ax", "ay"], ["bx", "by"]]:
				if pair.has(end[0]) and pair.has(end[1]):
					_endpoints[WorldWrap.index(world, int(pair[end[0]]), int(pair[end[1]]))] = true


func _draw_dock(dock: int) -> void:
	var x := dock % world.width
	var y := dock / world.width
	var quay_facing := facing(world, x, y)
	# A known endpoint without dockId still gets its quay (LiveGame draws the rest).
	var state: Dictionary = game.session.tiles.get(dock, {})
	var bare := game.session.tiles.has(dock) and not state.has("dockId") and world.terrain[dock] == WorldData.TERRAIN_LAND
	game.sites.put("quay", dock, "dock" if bare else "", atan2(quay_facing.x, quay_facing.y))
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx == 0 and dy == 0:
				continue
			var tile := WorldWrap.index(world, x + dx, y + dy)
			if is_dock(tile):
				continue
			var fit := slipway_fit(tile) if _coastal(x + dx, y + dy) else ""
			var toward := facing(world, x + dx, y + dy, quay_facing)
			var model := "" if fit == "" else ("harbour-slipway" if fit == "full" else "harbour-slipway-shrunk")
			game.sites.put("slipway", tile, model, atan2(toward.x, toward.y))


## slipwayFitForTile: "full", "shrunk" or "" (no slipway).
func slipway_fit(index: int) -> String:
	if not game.session.tiles.has(index) or world.terrain[index] != WorldData.TERRAIN_LAND:
		return ""
	var state: Dictionary = game.session.tiles[index]
	for key: String in ["town", "townName", "naturalWonder", "afc", "dockId"]:
		if state.has(key):
			return ""
	for key: String in ["fort", "observatory", "siegeBattery", "economicStructure", "watchtower", "waystation"]:
		if state.get(key) is Dictionary:
			return "shrunk"
	return "shrunk" if String(state.get("resource", "")) != "" else "full"


static func _water(world: WorldData, x: int, y: int) -> bool:
	var terrain := world.terrain[WorldWrap.index(world, x, y)]
	return terrain == WorldData.TERRAIN_SEA or terrain == WorldData.TERRAIN_COASTAL_SEA


## isCoastalGround: not water, with water on a cardinal side.
func _coastal(x: int, y: int) -> bool:
	if _water(world, x, y):
		return false
	for side in FACINGS:
		if _water(world, x + side.x, y + side.y):
			return true
	return false


## harbourFacingAt: `preferred` when it is water, else the first water side
## south, east, north, west; south when there is none.
static func facing(world: WorldData, x: int, y: int, preferred := Vector2i.ZERO) -> Vector2i:
	if preferred != Vector2i.ZERO and _water(world, x + preferred.x, y + preferred.y):
		return preferred
	for side in FACINGS:
		if _water(world, x + side.x, y + side.y):
			return side
	return FACINGS[0]
