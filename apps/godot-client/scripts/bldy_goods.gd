class_name BldyGoods
extends MultiMeshInstance3D
## M56: moving goods on a working refinery's supply line
## (client-refineries/refinery-goods.ts, refinery-goods-3d.ts): small crates
## leave the field and ride the line to the refinery, evenly spaced, at a
## steady walk. One MultiMesh; it only runs while a working line is shown.

const SPEED := 0.45  # REFINERY_GOODS_SPEED, tiles per second
const SPACING := 1.4  # roughly one load per this many tiles of line, at least two
const MAX_LOADS := 8  # MAX_LOADS_PER_LINE
const COLORS := {"TITANIUM": Color("#c8d0d8"), "UMBRITE": Color("#9b6ad6"), "GEMS": Color("#72d8ff")}
const LIFT := 0.016 + 0.075 + 0.032  # base lift + port height + crate on the rail

var world: WorldData
var surface: Callable  # BldyLinks.surface_at: the web's surfaceAt
var _paths: Array = []
var _capacity := 0


func setup(world_data: WorldData, surface_at: Callable) -> void:
	world = world_data
	surface = surface_at
	custom_aabb = AABB(Vector3(-4, -2, -4), Vector3(world.width + 8, 12, world.height + 8))
	var mesh := BoxMesh.new()
	mesh.size = Vector3(0.055, 0.04, 0.055)
	var material := StandardMaterial3D.new()
	material.vertex_color_use_as_albedo = true
	material.metallic = 0.35
	material.roughness = 0.55
	mesh.material = material
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = mesh
	set_process(false)


## The working paths to carry loads on ({points, resource, working}).
func set_paths(paths: Array) -> void:
	_paths = paths.filter(func(path: Dictionary) -> bool: return path["working"])
	var loads := 0
	for path: Dictionary in _paths:
		loads += loads_for(path["points"])
	if loads != _capacity:
		_capacity = loads
		multimesh.instance_count = loads
	set_process(loads > 0)
	visible = loads > 0
	if loads > 0:
		_place(Time.get_unix_time_from_system() * 1000.0)


func _process(_delta: float) -> void:
	_place(Time.get_unix_time_from_system() * 1000.0)


static func length_of(points: Array) -> float:
	var total := 0.0
	for i in range(1, points.size()):
		total += (points[i] - points[i - 1]).length()
	return total


static func loads_for(points: Array) -> int:
	var total := length_of(points)
	return 0 if total <= 0.0 or points.size() < 2 else mini(MAX_LOADS, maxi(2, roundi(total / SPACING)))


## refineryGoodsPositions: where the line's loads are at `now_ms` (field end first), in the path's unwrapped tile units.
static func positions(points: Array, now_ms: float) -> Array:
	if points.size() < 2:
		return []
	var flow := points.duplicate()  # goods flow from the field (the last point) to the refinery (the first)
	flow.reverse()
	var lengths: Array = []
	for i in range(1, flow.size()):
		lengths.append((flow[i] - flow[i - 1]).length())
	var total := length_of(flow)
	if total <= 0.0:
		return []
	var loads := loads_for(flow)
	var phase := fposmod(now_ms / 1000.0 * SPEED / total, 1.0)
	var out: Array = []
	for load in loads:
		var distance := fposmod(phase + float(load) / loads, 1.0) * total
		for i in lengths.size():
			var length: float = lengths[i]
			if distance <= length or i == lengths.size() - 1:
				var t := minf(1.0, distance / length) if length > 0.0 else 0.0
				out.append(flow[i].lerp(flow[i + 1], t))
				break
			distance -= length
	return out


func _place(now_ms: float) -> void:
	var index := 0
	for path: Dictionary in _paths:
		var color: Color = COLORS[path["resource"]]
		for point: Vector2 in positions(path["points"], now_ms):
			if index >= _capacity:
				return
			multimesh.set_instance_transform(index, Transform3D(Basis.IDENTITY, Vector3(point.x, float(surface.call(point)) + LIFT, point.y)))
			multimesh.set_instance_color(index, color)
			index += 1
