class_name FxCastRetort
extends FxEffect
## Retort recast flare tinted by the target resource, the bespoke layer of the
## web's client-map-3d-retort-recast-fx: a transmutation circle, a wash of the
## new matter, a glass retort with a spinning catalyst ring, the new resource's
## core crystal, orbiting shards and orbs. FxCasts plays FxRecipeRetortRecast
## (same target resource) on top.

const DURATION_MS := 2600.0
const CIRCLE_LOCK_MS := 520.0
const TRANSMUTE_END_MS := 1500.0
const SETTLE_END_MS := DURATION_MS
const ORB_COUNT := 8
const FRAME_MS := 1000.0 / 60.0
const COLORS := {
	"FARM": ["#e2f04e", "#ffc53a", "#3a3210"],
	"UMBRITE": ["#d2a45f", "#78e0a0", "#3a2a18"],
	"TITANIUM": ["#c7d2dc", "#6f89a2", "#27303a"],
	"GEMS": ["#71e9ff", "#cc8cff", "#172d3a"],
}

var target := "GEMS"
var _outer: MeshInstance3D
var _inner: MeshInstance3D
var _wash: MeshInstance3D
var _stem: MeshInstance3D
var _bulb: MeshInstance3D
var _catalyst: MeshInstance3D
var _core: MeshInstance3D
var _shards: Array[MeshInstance3D] = []
## [mesh, angle, radius, height]
var _orbs: Array = []


func _init(target_resource := "GEMS") -> void:
	target = target_resource if COLORS.has(target_resource) else "GEMS"


func begin() -> void:
	duration_ms = DURATION_MS
	var palette: Array = COLORS[target]
	_outer = kit.part(root, FxKitMeshes.torus(0.5, 0.012, 8, 48), palette[1])
	_outer.rotation.x = PI / 2.0
	_inner = kit.part(root, FxKitMeshes.ring(0.18, 0.42, 36), palette[0])
	_inner.rotation.x = -PI / 2.0
	_inner.position.y = 0.012
	_wash = kit.part(root, FxKitMeshes.disc(0.52, 36), palette[2])
	_wash.rotation.x = -PI / 2.0
	_wash.position.y = 0.01
	_stem = kit.part(root, FxKitMeshes.cylinder(0.035, 0.05, 0.62, 10, true), "#dffaff")
	_stem.position.y = 0.45
	_stem.rotation.z = -0.22
	_bulb = kit.part(root, FxKitMeshes.sphere(0.16, 12, 8), "#f3feff", FxKit.ADD, true)
	_bulb.position = Vector3(0.1, 0.77, 0.0)
	_catalyst = kit.part(root, FxKitMeshes.torus(0.17, 0.012, 8, 24), palette[0])
	_catalyst.position.y = 0.78
	_catalyst.rotation.x = PI / 2.0
	_core = kit.part(root, FxKitMeshes.octahedron(0.09), palette[0])
	_core.position.y = 0.78
	var shard_mesh := FxKitMeshes.octahedron(0.035)
	for i in 6:
		_shards.append(kit.part(root, shard_mesh, palette[0] if i % 2 == 0 else palette[1]))
	var orb_mesh := FxKitMeshes.sphere(0.025, 8, 6)
	for i in ORB_COUNT:
		var orb := kit.part(root, orb_mesh, palette[0] if i % 2 == 0 else palette[1], FxKit.ADD, true)
		_orbs.append([orb, float(i) / ORB_COUNT * TAU, 0.26 + (i % 2) * 0.05, 0.55 + (i % 3) * 0.08])


func update(age: float, _now: float) -> bool:
	root.position.y += 0.025
	var circle_t := FxKit.clamp01(age / CIRCLE_LOCK_MS)
	var transmute_t := FxKit.phase(age, CIRCLE_LOCK_MS, TRANSMUTE_END_MS)
	var settle_t := FxKit.phase(age, TRANSMUTE_END_MS, SETTLE_END_MS)
	var circle_ease := FxKit.ease_out(circle_t)
	var transmute_ease := FxKit.ease_out(transmute_t)
	var frames := age / FRAME_MS
	_outer.scale = Vector3.ONE * (0.55 + circle_ease * 0.65)
	_outer.rotation.z = age / 900.0
	FxKit.fade(_outer, 0.9 if age < TRANSMUTE_END_MS else 0.9 * (1.0 - settle_t))
	_inner.scale = Vector3.ONE * (0.7 + transmute_ease * 0.35)
	_inner.rotation.z = -age / 720.0
	FxKit.fade(_inner, 0.34 + transmute_t * 0.28 if age < TRANSMUTE_END_MS else 0.5 * (1.0 - settle_t))
	_wash.scale = Vector3.ONE * (0.35 + transmute_ease * 1.3)
	FxKit.fade(_wash, 0.42 * (1.0 - settle_t) if age >= CIRCLE_LOCK_MS else 0.0)
	var glass := circle_t * 0.42 if age < TRANSMUTE_END_MS else 0.42 * (1.0 - settle_t)
	_stem.scale = Vector3(1.0 + transmute_t * 0.18, 1.0, 1.0 + transmute_t * 0.18)
	FxKit.fade(_stem, glass)
	_bulb.scale = Vector3.ONE * (0.65 + circle_t * 0.35 + sin(age / 90.0) * 0.035)
	FxKit.fade(_bulb, glass)
	_catalyst.rotation.z = age / 180.0
	_catalyst.scale = Vector3.ONE * (0.7 + sin(age / 110.0) * 0.08 + transmute_t * 0.35)
	FxKit.fade(_catalyst, transmute_t if age < TRANSMUTE_END_MS else 0.8 * (1.0 - settle_t))
	_core.rotation = Vector3(0.08 * frames, 0.12 * frames, 0.0)
	_core.scale = Vector3.ONE * (0.4 + transmute_ease * 1.2)
	FxKit.fade(_core, 0.95 * (1.0 - settle_t * 0.35) if age >= CIRCLE_LOCK_MS else 0.0)
	for i in _shards.size():
		var shard := _shards[i]
		var angle := float(i) / _shards.size() * TAU + age / 360.0
		var radius := 0.18 + transmute_ease * 0.36
		shard.position = Vector3(cos(angle) * radius, 0.08 + sin(transmute_t * PI) * 0.16, sin(angle) * radius)
		shard.rotation = Vector3(0.09 * frames, 0.07 * frames, 0.0)
		FxKit.fade(shard, 0.85 * (1.0 - settle_t) if age >= CIRCLE_LOCK_MS else 0.0)
	for orb: Array in _orbs:
		var mesh: MeshInstance3D = orb[0]
		var angle: float = orb[1] + age / 330.0
		mesh.position = Vector3(cos(angle) * orb[2], orb[3] + sin(age / 170.0 + orb[1]) * 0.05, sin(angle) * orb[2])
		FxKit.fade(mesh, transmute_t * 0.75 if age < TRANSMUTE_END_MS else 0.75 * (1.0 - settle_t))
	return true
