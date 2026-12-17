class_name ReachBorderTiles
extends MeshInstance3D
## Per-tile reach marks beside the Aether Survey Line (web:
## client-map-3d-reach-tile-overlays.ts, client-reach-incursion.ts,
## client-map-3d-incursion-overlay.ts):
## - dormant frontier: the viewer's FRONTIER tile still holding a building gets
##   a dark tint (#4a3f30 at 0.3) and a powered-down stub (drawn by the meshes);
## - incursion: a tile held by one empire inside another's reach gets a
##   two-colour diagonal hatch (pusher / reach owner, 0.6) and a contrasting
##   strip (0.07 of a tile, 0.9) on each side not held by the same pusher.
## Rebuilt with the placement, draped over the ground.

const DORMANT_TINT := Color("#4a3f30")
const DORMANT_OPACITY := 0.3
const HATCH_OPACITY := 0.6
const EDGE_OPACITY := 0.9
const EDGE_WIDTH := 0.07
const LIGHT_MARK := Color("#ffffff")
const DARK_MARK := Color("#141414")
const RISE := 0.02
const CELLS := 4

var world: WorldData
var _tint_material := StandardMaterial3D.new()
var _strip_material := StandardMaterial3D.new()
var _hatch_material := ShaderMaterial.new()
var _front_material := StandardMaterial3D.new()


func _ready() -> void:
	name = "ReachBorderTiles"
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for material: StandardMaterial3D in [_tint_material, _strip_material, _front_material]:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		material.vertex_color_use_as_albedo = true
		material.vertex_color_is_srgb = true
		material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	_tint_material.render_priority = 1
	_hatch_material.shader = load("res://shaders/reach_border_hatch.gdshader")
	_hatch_material.set_shader_parameter("opacity", HATCH_OPACITY)
	_hatch_material.render_priority = 2
	_strip_material.render_priority = 3
	_front_material.render_priority = 4


static func is_dormant(tile: Dictionary) -> bool:
	if String(tile.get("ownershipState", "")) != "FRONTIER":
		return false
	for field: String in ["fort", "observatory", "economicStructure", "siegeBattery"]:
		if tile.get(field) is Dictionary:
			return true
	return false


## The pusher and reach owner when a tile is held inside someone else's reach.
static func pocket(tile: Dictionary, at: Vector2i, me: String, my_reach: Dictionary) -> Array:
	var owner := String(tile.get("ownerId", ""))
	var reach_owner := String(tile.get("reachOwnerId", ""))
	if reach_owner == "":
		if owner != "" and owner != me and not owner.begins_with("barbarian") and my_reach.has(at):
			return [owner, me]
		return []
	if owner == "" or owner == reach_owner or owner.begins_with("barbarian") or reach_owner.begins_with("barbarian"):
		return []
	return [owner, reach_owner]


## White marks over a dark pusher colour, near-black over a light one.
static func mark_color(pusher: Color) -> Color:
	var lum := 0.2126 * pusher.srgb_to_linear().r + 0.7152 * pusher.srgb_to_linear().g + 0.0722 * pusher.srgb_to_linear().b
	return DARK_MARK if lum > 0.45 else LIGHT_MARK


## Lightens the reach owner's stripe when the two colours are too close to tell apart.
static func hatch_mine(theirs: Color, mine: Color) -> Color:
	var distance := Vector3(theirs.r - mine.r, theirs.g - mine.g, theirs.b - mine.b).length()
	return mine if distance >= 0.35 else Color(mine.r + (1.0 - mine.r) * 0.45, mine.g + (1.0 - mine.g) * 0.45, mine.b + (1.0 - mine.b) * 0.45)


## dormant: Array[Vector2i]; pockets: Array of [tile, theirs, mine, mark, edges(N,E,S,W)].
func rebuild(dormant: Array, pockets: Array) -> void:
	var array_mesh := ArrayMesh.new()
	if not dormant.is_empty():
		var tool := _begin()
		for at: Vector2i in dormant:
			_patch(tool, Rect2(at.x, at.y, 1, 1), Color(DORMANT_TINT, DORMANT_OPACITY), Color.BLACK, false)
		tool.commit(array_mesh)
		array_mesh.surface_set_material(array_mesh.get_surface_count() - 1, _tint_material)
	if not pockets.is_empty():
		var hatch := _begin()
		hatch.set_custom_format(0, SurfaceTool.CUSTOM_RGBA_FLOAT)
		var strips := _begin()
		var rims := _begin()
		var fills := _begin()
		var has_front := false
		for entry: Array in pockets:
			var at: Vector2i = entry[0]
			_patch(hatch, Rect2(at.x, at.y, 1, 1), entry[1].srgb_to_linear(), entry[2].srgb_to_linear(), true)
			var edges: Array = entry[4]
			var mark := Color(entry[3], EDGE_OPACITY)
			var front: Array = entry[5] if entry.size() > 5 else []
			if not front.is_empty():
				# The spikes front line replaces the plain strips (ReachIncursionFront).
				has_front = true
				var seat := _hill_seat(at, edges)
				for piece: Dictionary in front:
					_fan(rims, at, piece["outline"], Color(entry[3], 1.0), seat)
					_fan(fills, at, piece["points"], Color(entry[1], 1.0), seat)
				continue
			if edges[0]: _patch(strips, Rect2(at.x, at.y, 1, EDGE_WIDTH), mark, Color.BLACK, false)
			if edges[1]: _patch(strips, Rect2(at.x + 1 - EDGE_WIDTH, at.y, EDGE_WIDTH, 1), mark, Color.BLACK, false)
			if edges[2]: _patch(strips, Rect2(at.x, at.y + 1 - EDGE_WIDTH, 1, EDGE_WIDTH), mark, Color.BLACK, false)
			if edges[3]: _patch(strips, Rect2(at.x, at.y, EDGE_WIDTH, 1), mark, Color.BLACK, false)
		hatch.commit(array_mesh)
		array_mesh.surface_set_material(array_mesh.get_surface_count() - 1, _hatch_material)
		# A tool with no triangles adds no surface, so only style one that was added.
		_commit(strips, array_mesh, _strip_material)
		if has_front:
			_commit(rims, array_mesh, _strip_material)
			_commit(fills, array_mesh, _front_material)
	mesh = array_mesh if array_mesh.get_surface_count() > 0 else null
	visible = mesh != null


func draw_calls() -> int:
	return mesh.get_surface_count() if visible and mesh != null else 0


## A convex tile-local polygon as a fan over the ground (the web's flat quads, draped).
func _fan(tool: SurfaceTool, at: Vector2i, polygon: PackedVector2Array, color: Color, seat := NAN) -> void:
	var points: Array[Vector3] = []
	for p in polygon:
		var x := at.x + 0.5 + p.x
		var z := at.y + 0.5 + p.y
		points.append(Vector3(x, seat if not is_nan(seat) else maxf(world.height_at(x, z), 0.0) + RISE + 0.004, z))
	for i in range(1, points.size() - 1):
		for v: Vector3 in [points[0], points[i], points[i + 1]]:
			tool.set_color(color)
			tool.add_vertex(v)


## tileBorderTopY: on a hill tile the flat front line sits on the highest point of the
## border along its open sides (N, E, S, W), so a ridge running into the next hill never
## buries it. NAN off hills, where each point just follows the ground.
func _hill_seat(at: Vector2i, edges: Array) -> float:
	var index := world.index_of(at.x, at.y)
	if world.hills[index] != 1:
		return NAN
	var any: bool = edges[0] or edges[1] or edges[2] or edges[3]
	var top := -INF
	for i in 11:
		var f := i / 10.0
		if not any or edges[0]: top = maxf(top, world.height_at(at.x + f, at.y))
		if not any or edges[2]: top = maxf(top, world.height_at(at.x + f, at.y + 1.0))
		if not any or edges[3]: top = maxf(top, world.height_at(at.x, at.y + f))
		if not any or edges[1]: top = maxf(top, world.height_at(at.x + 1.0, at.y + f))
	return maxf(top, 0.0) + RISE + 0.004


static func _commit(tool: SurfaceTool, array_mesh: ArrayMesh, material: Material) -> void:
	var before := array_mesh.get_surface_count()
	tool.commit(array_mesh)
	if array_mesh.get_surface_count() > before:
		array_mesh.surface_set_material(array_mesh.get_surface_count() - 1, material)


static func _begin() -> SurfaceTool:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	return tool


## A CELLS x CELLS grid over `rect`, each vertex on the ground plus RISE.
## UV runs 0..1 across the tile so neighbouring hatch stripes line up.
func _patch(tool: SurfaceTool, rect: Rect2, color: Color, custom: Color, hatch: bool) -> void:
	var cols := maxi(1, int(ceil(rect.size.x * CELLS)))
	var rows := maxi(1, int(ceil(rect.size.y * CELLS)))
	var points: Array[Vector3] = []
	var uvs: Array[Vector2] = []
	for b in rows + 1:
		for a in cols + 1:
			var x := rect.position.x + rect.size.x * a / cols
			var z := rect.position.y + rect.size.y * b / rows
			points.append(Vector3(x, maxf(world.height_at(x, z), 0.0) + RISE, z))
			uvs.append(Vector2(x - floorf(rect.position.x), z - floorf(rect.position.y)))
	for b in rows:
		for a in cols:
			var i00 := b * (cols + 1) + a
			var i01 := i00 + cols + 1
			for i in [i00, i00 + 1, i01, i00 + 1, i01 + 1, i01]:
				tool.set_color(color)
				if hatch:
					tool.set_custom(0, custom)
				tool.set_uv(uvs[i])
				tool.add_vertex(points[i])
