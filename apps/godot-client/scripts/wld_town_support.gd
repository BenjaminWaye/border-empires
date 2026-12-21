class_name WldTownSupport
extends MeshInstance3D
## Corner marks on the support plots round the selected town
## (client-map-3d-town-support-tile/, client-town-support-plot-lookup.ts):
## four open ivory corners and a small brass diamond on each plot of the
## player's own non-Settlement town (radius 1; 2 for City and up), shown when
## the town or one of its plots is selected; the selected plot turns amber.
## One terrain-draped mesh, rebuilt only when the selection or a tile changes.

const PLOT_HALF := 0.4
const PLOT_LEG := 0.16
const PLOT_STROKE := 0.025
const PLOT_DIAMOND_HALF := 0.025
const IVORY := Color("#f5edce")
const AMBER := Color("#ffd166")
const BRASS := Color("#c6a871")
## OVERLAY_RISE_ABOVE_HEIGHTFIELD on the web.
const RISE := 0.012
const MAX_RADIUS := 2
## supportRingRadiusForTier: City, Great City and Monumental City reach two rings.
const WIDE_TIERS := ["CITY", "GREAT_CITY", "METROPOLIS"]

static var _vertices: PackedVector2Array

var game: LiveGame
var world: WorldData
var _selected := -2
var _dirty := false


static func attach(live_game: LiveGame) -> WldTownSupport:
	var node := WldTownSupport.new()
	node.name = "WldTownSupport"
	node.game = live_game
	node.world = live_game.world
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo = true
	material.vertex_color_is_srgb = true
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.render_priority = 28
	node.material_override = material
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: node._dirty = true)
	return node


func _process(_delta: float) -> void:
	var selected: int = game.host.selected
	if selected == _selected and not _dirty:
		return
	_selected = selected
	_dirty = false
	_rebuild()


func _rebuild() -> void:
	var anchor := anchor_town(_selected)
	if anchor < 0:
		mesh = null
		return
	var points := PackedVector3Array()
	var colors := PackedColorArray()
	var state: Dictionary = game.session.tiles[anchor]
	var radius := ring_radius(state)
	var ax := anchor % world.width
	var ay := anchor / world.width
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var plot := WorldWrap.index(world, ax + dx, ay + dy)
			if not highlightable(plot) or _fogged(plot):
				continue
			_add_plot(points, colors, Vector2(ax + dx + 0.5, ay + dy + 0.5), plot == _selected)
	if points.is_empty():
		mesh = null
		return
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_COLOR] = colors
	var built := ArrayMesh.new()
	built.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh = built


func _add_plot(points: PackedVector3Array, colors: PackedColorArray, center: Vector2, highlighted: bool) -> void:
	var shape := plot_vertices()
	for i in shape.size():
		var at := center + shape[i]
		points.append(Vector3(at.x, maxf(world.height_at(at.x, at.y), 0.0) + RISE, at.y))
		colors.append(AMBER if highlighted else (BRASS if i >= shape.size() - 6 else IVORY))


## supportPlotAnchorTown: the selected own non-Settlement town, or the nearest
## such town whose ring reaches the selected tile (lowest x, then y, on a tie).
func anchor_town(selected: int) -> int:
	if selected < 0 or not game.session.tiles.has(selected):
		return -1
	var me := game.session.self_id
	var tile: Dictionary = game.session.tiles[selected]
	if _tier(tile) != "" and _tier(tile) != "SETTLEMENT" and String(tile.get("ownerId", "")) == me:
		return selected
	var best := -1
	var best_distance := 0
	var best_at := Vector2i.ZERO
	var sx := selected % world.width
	var sy := selected / world.width
	for dy in range(-MAX_RADIUS, MAX_RADIUS + 1):
		for dx in range(-MAX_RADIUS, MAX_RADIUS + 1):
			if dx == 0 and dy == 0:
				continue
			var near := WorldWrap.index(world, sx + dx, sy + dy)
			var town: Dictionary = game.session.tiles.get(near, {})
			var tier := _tier(town)
			if tier == "" or tier == "SETTLEMENT" or String(town.get("ownerId", "")) != me or String(town.get("ownershipState", "")) != "SETTLED":
				continue
			var distance := maxi(absi(dx), absi(dy))
			if distance > ring_radius(town):
				continue
			var at := Vector2i(near % world.width, near / world.width)
			if best < 0 or distance < best_distance or (distance == best_distance and (at.x < best_at.x or (at.x == best_at.x and at.y < best_at.y))):
				best = near
				best_distance = distance
				best_at = at
	return best


## isTownSupportHighlightableAt.
func highlightable(index: int) -> bool:
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return false
	var tile: Dictionary = game.session.tiles.get(index, {})
	for key: String in ["dockId", "afc", "town", "economicStructure", "observatory", "siegeBattery"]:
		if tile.get(key) != null and (key == "dockId" or tile.get(key) is Dictionary):
			return false
	var owner: Variant = tile.get("ownerId")
	if owner is String and owner != "" and owner != game.session.self_id:
		return false
	# landmarkConstructionBlocker: an AFC or relic footprint covers its 3x3.
	var x := index % world.width
	var y := index / world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var near: Dictionary = game.session.tiles.get(WorldWrap.index(world, x + dx, y + dy), {})
			if near.get("afc") is Dictionary or near.get("naturalWonder") is Dictionary:
				return false
	return true


func _fogged(index: int) -> bool:
	return String(game.session.tiles.get(index, {}).get("visibilityState", "")) == "FOG"


static func _tier(tile: Dictionary) -> String:
	var town: Variant = tile.get("town")
	if town is Dictionary:
		return String(town.get("populationTier", tile.get("townPopulationTier", "")))
	return ""


static func ring_radius(tile: Dictionary) -> int:
	return 2 if _tier(tile) in WIDE_TIERS else 1


## plotMarkerVertices (client-town-support-plot/plot-style.ts): triangulated
## corner strips, then the diamond's six vertices last.
static func plot_vertices() -> PackedVector2Array:
	if not _vertices.is_empty():
		return _vertices
	var out: Array[Vector2] = []
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			for segment in 4:
				var a := segment * PLOT_LEG / 4.0
				var b := (segment + 1) * PLOT_LEG / 4.0
				_rect(out, sx * (PLOT_HALF - a), sz * PLOT_HALF, sx * (PLOT_HALF - b), sz * (PLOT_HALF - PLOT_STROKE))
				_rect(out, sx * PLOT_HALF, sz * (PLOT_HALF - a), sx * (PLOT_HALF - PLOT_STROKE), sz * (PLOT_HALF - b))
	var d := PLOT_DIAMOND_HALF
	out.append_array([Vector2(0, -d), Vector2(-d, 0), Vector2(d, 0), Vector2(d, 0), Vector2(-d, 0), Vector2(0, d)])
	_vertices = PackedVector2Array(out)
	return _vertices


static func _rect(out: Array[Vector2], x0: float, z0: float, x1: float, z1: float) -> void:
	out.append_array([Vector2(x0, z0), Vector2(x0, z1), Vector2(x1, z0), Vector2(x1, z0), Vector2(x0, z1), Vector2(x1, z1)])
