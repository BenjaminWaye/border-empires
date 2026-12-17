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


func _ready() -> void:
	name = "ReachBorderTiles"
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for material: StandardMaterial3D in [_tint_material, _strip_material]:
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
		for entry: Array in pockets:
			var at: Vector2i = entry[0]
			_patch(hatch, Rect2(at.x, at.y, 1, 1), entry[1].srgb_to_linear(), entry[2].srgb_to_linear(), true)
			var edges: Array = entry[4]
			var mark := Color(entry[3], EDGE_OPACITY)
			if edges[0]: _patch(strips, Rect2(at.x, at.y, 1, EDGE_WIDTH), mark, Color.BLACK, false)
			if edges[1]: _patch(strips, Rect2(at.x + 1 - EDGE_WIDTH, at.y, EDGE_WIDTH, 1), mark, Color.BLACK, false)
			if edges[2]: _patch(strips, Rect2(at.x, at.y + 1 - EDGE_WIDTH, 1, EDGE_WIDTH), mark, Color.BLACK, false)
			if edges[3]: _patch(strips, Rect2(at.x, at.y, EDGE_WIDTH, 1), mark, Color.BLACK, false)
		hatch.commit(array_mesh)
		array_mesh.surface_set_material(array_mesh.get_surface_count() - 1, _hatch_material)
		strips.commit(array_mesh)
		array_mesh.surface_set_material(array_mesh.get_surface_count() - 1, _strip_material)
	mesh = array_mesh if array_mesh.get_surface_count() > 0 else null
	visible = mesh != null


func draw_calls() -> int:
	return mesh.get_surface_count() if visible and mesh != null else 0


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
