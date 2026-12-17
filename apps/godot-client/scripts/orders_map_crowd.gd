class_name OrdersMapCrowd
extends Node3D
## The small repeated pieces of the orders markers, one MultiMesh each:
## ancillary figures (settlers and construction crew,
## client-map-3d-ancillary-figures.ts), muster soldiers
## (client-map-3d-muster-overlay.ts), parts crates and scaffold posts / bars
## (client-map-3d-construction/). Filled each frame from the
## few tiles that have something on them; nothing loops over the map.

const CRATE := Vector3(0.075, 0.05, 0.075)
const CRATE_SLOTS := [Vector3(0, 0.025, 0), Vector3(0.085, 0.025, 0), Vector3(0, 0.025, 0.085), Vector3(0.0425, 0.075, 0.0425)]
const PERSON := Vector3(0.022, 0.05, 0.022)
const PERSON_Y := 0.05 * 0.5 + 0.005
const SOLDIER_H := 0.048

var _figures := _layer(_box_mesh(PERSON), OrdersMapKit.material(Color("0a0d12"), 0.0, 0.92, 0.6, Color("1a1d22")))
var _soldiers := _layer(_cone_mesh(), _soldier_material())
var _crates := _layer(_box_mesh(CRATE), OrdersMapKit.material(Color("46505c"), 0.5, 0.55, 0.45, Color("4fd8ff")))
var _posts := _layer(_box_mesh(Vector3(0.016, 1.0, 0.016)), OrdersMapKit.material(Color("4a5058"), 0.55, 0.6))
var _bars := _layer(_box_mesh(Vector3(1.0, 0.014, 0.014)), OrdersMapKit.material(Color("4a5058"), 0.55, 0.6))
## layer -> Array[Transform3D] for this frame.
var _pending := {}


func _ready() -> void:
	for layer: MultiMeshInstance3D in [_figures, _soldiers, _crates, _posts, _bars]:
		add_child(layer)
		_pending[layer] = []


func begin() -> void:
	for layer: MultiMeshInstance3D in _pending:
		(_pending[layer] as Array).clear()


func commit() -> void:
	for layer: MultiMeshInstance3D in _pending:
		var list: Array = _pending[layer]
		layer.multimesh.instance_count = list.size()
		for i in list.size():
			layer.multimesh.set_instance_transform(i, list[i])


## People wandering a tile (wanderPoint): `count` figures over `span` tiles.
func wanderers(centre: Vector3, wx: int, wy: int, count: int, span: float, now_ms: float, offset := Vector2.ZERO) -> void:
	for i in count:
		var p := wander_point(now_ms, wx, wy, i)
		_put(_figures, centre + Vector3((p.x - 0.5) * span + offset.x, PERSON_Y, (p.y - 0.5) * span + offset.y))


## Soldiers walking in from the tile edges to the plinth (soldierPos).
func soldiers(centre: Vector3, wx: int, wy: int, fill: float, advance: bool, now_ms: float) -> void:
	var period := 2000.0 if advance else 3400.0
	var count := maxi(3, roundi(3 + fill * 13))
	for i in count:
		var t := fmod(now_ms + hash01(wx, wy, i, 7) * period, period) / period
		var edge := int(hash01(wx, wy, i, 31) * 4)
		var along := (hash01(wx, wy, i, 53) - 0.5) * 0.9
		var s := Vector2(-0.46, along) if edge == 0 else Vector2(0.46, along) if edge == 1 else Vector2(along, -0.46) if edge == 2 else Vector2(along, 0.46)
		s *= 1.0 - t * 0.4
		_put(_soldiers, centre + Vector3(s.x, SOLDIER_H * 0.5 + 0.006, s.y))


## A construction site: scaffold posts and bars up to the built bands, the
## parts stack and the crew (registerConstructionScaffold, construction-crew).
func site(centre: Vector3, wx: int, wy: int, height: float, bands: int, crates: int, crew: int, crew_ms: float, stack := Vector2(-0.4, -0.4), span := 0.84) -> void:
	var top := height * bands / 4.0 + 0.05
	for cx: float in [-0.3, 0.3]:
		for cz: float in [-0.3, 0.3]:
			_pending[_posts].append(Transform3D(Basis.from_scale(Vector3(1, top, 1)), centre + Vector3(cx, top / 2.0, cz)))
	var levels := [top, top / 2.0] if top >= 0.25 else [top]
	for level: float in levels:
		for edge: float in [-0.3, 0.3]:
			_pending[_bars].append(Transform3D(Basis.from_scale(Vector3(0.6, 1, 1)), centre + Vector3(0, level, edge)))
			_pending[_bars].append(Transform3D(Basis(Vector3.UP, PI / 2) * Basis.from_scale(Vector3(0.6, 1, 1)), centre + Vector3(edge, level, 0)))
	for c in crates:
		_put(_crates, centre + Vector3(stack.x, 0, stack.y) + CRATE_SLOTS[c])
	wanderers(centre, wx, wy, crew, span, crew_ms)


func _put(layer: MultiMeshInstance3D, at: Vector3) -> void:
	_pending[layer].append(Transform3D(Basis.IDENTITY, at))


static func _layer(mesh: Mesh, mat: Material) -> MultiMeshInstance3D:
	var node := MultiMeshInstance3D.new()
	node.multimesh = MultiMesh.new()
	node.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	node.multimesh.mesh = mesh
	node.material_override = mat
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node


static func _box_mesh(size: Vector3) -> BoxMesh:
	var mesh := BoxMesh.new()
	mesh.size = size
	return mesh


static func _cone_mesh() -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0
	mesh.bottom_radius = 0.011
	mesh.height = SOLDIER_H
	mesh.radial_segments = 4
	mesh.rings = 1
	return mesh


static func _soldier_material() -> StandardMaterial3D:
	var mat := OrdersMapKit.glow_material(Color("0a0d18"), false, true)
	return mat


static func _u32(v: int) -> int:
	return v & 0xFFFFFFFF


static func _imul(a: int, b: int) -> int:
	var v := ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF
	return v - 0x100000000 if v >= 0x80000000 else v


## The web's integer hash (client-ancillary-wander.ts wanderHash01), 0..1.
static func hash01(wx: int, wy: int, i: int, salt: int) -> float:
	var h := _imul(wx, 374761393)
	h = _imul(h + (wy ^ 0x5bd1e995), -1640531535)
	h = _imul(h + i, -549389765)
	h = _imul(h + salt, 1597334677)
	h = _imul(h ^ (_u32(h) >> 16), -2048144789)
	h = _imul(h ^ (_u32(h) >> 13), -1028477387)
	h = h ^ (_u32(h) >> 16)
	return float(_u32(h)) / 4294967295.0


## Where figure `i` of a tile stands at `now_ms` (wanderPoint), 0..1 each way.
static func wander_point(now_ms: float, wx: int, wy: int, i: int) -> Vector2:
	var cycle := 2700.0
	var local := now_ms + hash01(wx, wy, i, 11) * cycle
	var segment := int(floor(local / cycle))
	var into := local - segment * cycle
	var from := Vector2(hash01(wx, wy, i, 41 + segment * 13), hash01(wx, wy, i, 83 + segment * 17))
	var to := Vector2(hash01(wx, wy, i, 41 + (segment + 1) * 13), hash01(wx, wy, i, 83 + (segment + 1) * 17))
	return from.lerp(to, 1.0 if into >= 1700.0 else into / 1700.0)
