class_name WldMonoPool
extends MultiMeshInstance3D
## One MultiMesh of a shared mesh and material (client-map-3d-monorail-pool.ts):
## begin(), then span / place / upright for every part, then flush(). The
## buffer is written once per flush; the instance count only ever grows.

var _data := PackedFloat32Array()
var _count := 0
var _stride := 12
var _colored := false
const UP := Vector3.UP


func _init(shape: Mesh, material: Material, colored := false, shadows := false) -> void:
	_colored = colored
	_stride = 16 if colored else 12
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = colored
	multimesh.mesh = shape
	material_override = material
	extra_cull_margin = 4096.0  # instances span the world; the mesh bounds would cull them


func begin() -> void:
	_count = 0


func add(basis: Basis, origin: Vector3, color := Color.WHITE) -> void:
	var need := (_count + 1) * _stride
	if _data.size() < need:
		_data.resize(maxi(need, _data.size() * 2))
	var i := _count * _stride
	_data[i] = basis.x.x; _data[i + 1] = basis.y.x; _data[i + 2] = basis.z.x; _data[i + 3] = origin.x
	_data[i + 4] = basis.x.y; _data[i + 5] = basis.y.y; _data[i + 6] = basis.z.y; _data[i + 7] = origin.y
	_data[i + 8] = basis.x.z; _data[i + 9] = basis.y.z; _data[i + 10] = basis.z.z; _data[i + 11] = origin.z
	if _colored:
		_data[i + 12] = color.r; _data[i + 13] = color.g; _data[i + 14] = color.b; _data[i + 15] = color.a
	_count += 1


## Right-handed frame: x along `forward`, y up (made square to it), scaled (length, height, width).
func place(at: Vector3, forward: Vector3, up: Vector3, length: float, height: float, width: float, color := Color.WHITE) -> void:
	var x := forward.normalized()
	var y := up - x * x.dot(up)
	y = (Vector3.UP if y.length() < 0.01 else y).normalized()
	var z := x.cross(y)
	add(Basis(x * length, y * height, z * width), at, color)


## A box between two points: `width` across, `height` up.
func span(a: Vector3, b: Vector3, width: float, height: float) -> void:
	var d := b - a
	if d.length() < 0.0001:
		return
	place((a + b) * 0.5, d, UP, d.length(), height, width)


## A tapered column between two points (cylinder axis a -> b), `radius` wide.
func column(a: Vector3, b: Vector3, radius: float) -> void:
	var d := b - a
	if d.length() < 0.0001:
		return
	var y := d
	var x := (UP.cross(y) if absf(y.normalized().dot(UP)) < 0.99 else Vector3.RIGHT).normalized() * radius * 2.0
	var z := x.normalized().cross(y.normalized()) * radius * 2.0
	add(Basis(x, y, z), a)  # the CylinderMesh sits centred, so offset by half the span
	_data[(_count - 1) * _stride + 3] = (a.x + b.x) * 0.5
	_data[(_count - 1) * _stride + 7] = (a.y + b.y) * 0.5
	_data[(_count - 1) * _stride + 11] = (a.z + b.z) * 0.5


## Centred upright part scaled (sx, sy, sz); a unit-radius cylinder gets radius sx.
func upright(at: Vector3, sx: float, sy: float, sz: float, radial := false) -> void:
	var scale_x := sx * (2.0 if radial else 1.0)
	add(Basis(Vector3.RIGHT * scale_x, Vector3.UP * sy, Vector3.BACK * (sz * (2.0 if radial else 1.0))), at)


func flush() -> void:
	var cap := multimesh.instance_count
	if _count > cap:
		cap = maxi(_count, int(cap * 1.5))
		multimesh.instance_count = cap
	var want := cap * _stride
	if _data.size() != want:
		_data.resize(want)
	if cap > 0:
		multimesh.buffer = _data
	multimesh.visible_instance_count = _count
	visible = _count > 0
