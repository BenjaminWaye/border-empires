class_name BeaconReachOverlay
extends Node3D
## The reach a Relay Beacon would add, on the map while it is being placed
## (client-map-3d-beacon-placement-overlay.ts, 2D parity
## client-placement-preview-2d.ts, clock client-beacon-reach-expansion.ts):
## each newly reached tile fills in ring by ring from the beacon out (1.1 s),
## holds (1.6 s), then plays again, inside a solid outline of where the new
## reach ends. Ground already in reach is left alone.
## Cost: one MultiMesh (at most 121 squares) and one line mesh, rebuilt
## when the spot or reach changes; during the 1.1 s growth only the squares'
## scales are rewritten, nothing at all while it holds or is hidden.

const GROW_S := 1.1
const HOLD_S := 1.6
const RADIUS := 5
const FILL := Color("#78dcff")
const FILL_ALPHA := 0.38
const EDGE := Color("#bef0ff")
const EDGE_ALPHA := 0.95
const RISE := 0.03
const EDGE_RISE := 0.05
## OUTLINE_EDGE_CORNERS: top, right, bottom, left as tile-corner offsets.
const SIDES := [[Vector2i(0, -1), Vector2(0, 0), Vector2(1, 0)], [Vector2i(1, 0), Vector2(1, 0), Vector2(1, 1)], [Vector2i(0, 1), Vector2(0, 1), Vector2(1, 1)], [Vector2i(-1, 0), Vector2(0, 0), Vector2(0, 1)]]

var world: WorldData
var _fill := MultiMeshInstance3D.new()
var _edges := MeshInstance3D.new()
var _lines := ImmediateMesh.new()
var _tiles: Array = []
var _spot := -1
var _shown_key := ""
var _clock := 0.0
var _held := false


func setup(world_data: WorldData) -> void:
	world = world_data
	name = "BeaconReachOverlay"
	var plane := PlaneMesh.new()
	plane.size = Vector2(1.0, 1.0)
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.mesh = plane
	_fill.multimesh = multimesh
	_fill.material_override = _material(FILL, FILL_ALPHA)
	_fill.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_fill)
	_edges.mesh = _lines
	_edges.material_override = _material(EDGE, EDGE_ALPHA)
	_edges.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_edges)
	visible = false
	set_process(false)


static func _material(color: Color, alpha: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.no_depth_test = true
	material.albedo_color = Color(color, alpha)
	material.render_priority = 2
	return material


## Shows `tiles` ([index, ring]) growing from `spot`; moving to a new spot
## restarts the growth from the beacon out.
func show_at(spot: int, tiles: Array) -> void:
	var key := "%d:%d" % [spot, tiles.hash()]
	if key == _shown_key and visible:
		return
	if spot != _spot:
		_clock = 0.0
	_spot = spot
	_shown_key = key
	_tiles = tiles
	_fill.multimesh.instance_count = tiles.size()
	# The squares start near zero size; a fixed box round the disk keeps
	# them from being culled on a bound taken from that first frame.
	var centre := Vector3(float(spot % world.width) + 0.5, 0.0, float(spot / world.width) + 0.5)
	_fill.custom_aabb = AABB(centre - Vector3(RADIUS + 1, 4, RADIUS + 1), Vector3(RADIUS * 2 + 2, 8, RADIUS * 2 + 2))
	_build_outline()
	_held = false
	_paint()
	visible = not tiles.is_empty()
	set_process(visible)


func hide_all() -> void:
	if not visible and _spot < 0:
		return
	visible = false
	_spot = -1
	_shown_key = ""
	set_process(false)


func _ground(x: float, z: float) -> float:
	return maxf(world.height_at(x, z), 0.0)


## beaconExpansionTileFill: 0 before the wave reaches the ring, 1 once passed.
static func tile_fill(ring: int, elapsed: float) -> float:
	var t := fposmod(elapsed, GROW_S + HOLD_S)
	var front := minf(t, GROW_S) / GROW_S * float(RADIUS + 1)
	return clampf(front - float(ring), 0.0, 1.0)


func _paint() -> void:
	var multimesh := _fill.multimesh
	for i in _tiles.size():
		var at: int = _tiles[i][0]
		var x := float(at % world.width) + 0.5
		var z := float(at / world.width) + 0.5
		var grow := maxf(tile_fill(int(_tiles[i][1]), _clock), 0.001)
		multimesh.set_instance_transform(i, Transform3D(Basis().scaled(Vector3(grow, 1.0, grow)), Vector3(x, _ground(x, z) + RISE, z)))


func _build_outline() -> void:
	_lines.clear_surfaces()
	if _tiles.is_empty():
		return
	var fresh := {}
	for entry: Array in _tiles:
		fresh[int(entry[0])] = true
	_lines.surface_begin(Mesh.PRIMITIVE_LINES)
	for entry: Array in _tiles:
		var at: int = entry[0]
		var x := at % world.width
		var y := at / world.width
		for side: Array in SIDES:
			var step: Vector2i = side[0]
			if fresh.has(world.index_of(posmod(x + step.x, world.width), posmod(y + step.y, world.height))):
				continue
			for corner: Vector2 in [side[1], side[2]]:
				var px := float(x) + corner.x
				var pz := float(y) + corner.y
				_lines.surface_add_vertex(Vector3(px, _ground(px, pz) + EDGE_RISE, pz))
	_lines.surface_end()


func _process(delta: float) -> void:
	_clock += delta
	var growing := fposmod(_clock, GROW_S + HOLD_S) < GROW_S
	if not growing and _held:
		return
	_held = not growing
	_paint()
