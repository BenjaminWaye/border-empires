class_name BldAfcLife
extends Node
## Row M57 (client-map-3d-fabrication-complex.ts update()): the aether core of
## each AFC in view breathes, scaling 1 +- 0.14 a cycle (CORE_SPEED 0.001 rad/ms,
## a per-AFC phase). The AFC model is one baked glb with a static core, so a
## second copy of the core (bld-afc-rig-core) swells over it and sinks back
## inside it; one MultiMesh, refreshed at 20 Hz, only while an AFC stands.
## Stands still under reduced motion. The orbiting emitters are not drawn.

const CORE_Y := 0.46
const CORE_SPEED := 0.001
const STEP := 0.05
const DOT_SPEED := 0.0006
const DOT_R := [0.19, 0.21]
const DOT_Y := [0.36, 0.585]

var _batch: BldBatch
var _afcs := {}  # tile index -> placed Transform3D of the AFC
var _clock := 0.0


func _init(into: BldBatch) -> void:
	_batch = into
	var dot := SphereMesh.new()  # the web's 0.022 octahedron
	dot.radius = 0.022
	dot.height = 0.044
	dot.radial_segments = 4
	dot.rings = 2
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("041c24")
	material.emission_enabled = true
	material.emission = Color("41f6ff")
	material.emission_energy_multiplier = 1.1
	dot.material = material
	_batch.define("bld-afc-dot", [[dot, Transform3D.IDENTITY]])
	set_process(false)


func set_afc(index: int, placed: Variant) -> void:
	if placed is Transform3D:
		_afcs[index] = placed
	else:
		_afcs.erase(index)
		_batch.put("afcc:%d" % index, "")
		for j in 2:
			_batch.put("afcd:%d:%d" % [index, j], "")
	set_process(not _afcs.is_empty() and not ScoutMotionGate.prefers_reduced_motion())


func _process(delta: float) -> void:
	_clock += delta
	if _clock < STEP:
		return
	_clock = 0.0
	var now := float(Time.get_ticks_msec())
	for index: int in _afcs:
		var phase := float((index % 977) * 92821 % 1000) / 1000.0 * TAU
		var swell := 1.0 + 0.14 * absf(sin(now * CORE_SPEED + phase))
		var about := Transform3D(Basis.IDENTITY, Vector3(0, CORE_Y, 0)) * Transform3D(Basis.from_scale(Vector3.ONE * swell), Vector3.ZERO) * Transform3D(Basis.IDENTITY, Vector3(0, -CORE_Y, 0))
		_batch.put("afcc:%d" % index, "bld-afc-rig-core", (_afcs[index] as Transform3D) * about)
		for j in 2:  # chamber emitters orbit the core
			var a := now * DOT_SPEED + phase + j * PI
			_batch.put("afcd:%d:%d" % [index, j], "bld-afc-dot", (_afcs[index] as Transform3D) * Transform3D(Basis.IDENTITY, Vector3(cos(a) * DOT_R[j], DOT_Y[j], sin(a) * DOT_R[j])))
