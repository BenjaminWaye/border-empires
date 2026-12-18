class_name FxCastAetherPurge
extends FxEffect
## Aether Purge (Aether Lance) strike, the bespoke layer of the web's
## client-map-3d-aether-purge-fx: a target ring locks on, two arcs spin, a
## charge column swells, a white beam slams down, a neutral ring bursts out,
## an afterglow fades and cyan/gold motes lift away. FxCasts plays the
## FxRecipeAetherLance particle script on top, like the web.

const DURATION_MS := 2300.0
const TARGET_LOCK_MS := 280.0
const CHARGE_END_MS := 720.0
const IMPACT_END_MS := 980.0
const AFTERGLOW_END_MS := DURATION_MS
const BEAM_HEIGHT := 6.2
const MOTE_COUNT := 12
## three.js per-frame spins, as rates per ms at the web's 60 fps.
const FRAME_MS := 1000.0 / 60.0

var _target_ring: MeshInstance3D
var _arc_a: MeshInstance3D
var _arc_b: MeshInstance3D
var _charge: MeshInstance3D
var _beam: MeshInstance3D
var _neutral: MeshInstance3D
var _afterglow: MeshInstance3D
## [mesh, dx, dz, speed, lift]
var _motes: Array = []


func begin() -> void:
	duration_ms = DURATION_MS
	_target_ring = kit.part(root, FxKitMeshes.torus(0.44, 0.012, 8, 36), "#95edff")
	_target_ring.rotation.x = PI / 2.0
	var arc := FxKitMeshes.torus(0.54, 0.01, 6, 18, PI * 1.25)
	_arc_a = kit.part(root, arc, "#bdf7ff")
	_arc_a.rotation.x = PI / 2.0
	_arc_b = kit.part(root, arc, "#73dcff")
	_arc_b.rotation.x = PI / 2.0
	_arc_b.rotation.z = PI
	_charge = kit.part(root, FxKitMeshes.cylinder(0.12, 0.05, BEAM_HEIGHT, 10, true), "#78e7ff")
	_charge.position.y = BEAM_HEIGHT / 2.0
	_beam = kit.part(root, FxKitMeshes.cylinder(0.035, 0.026, BEAM_HEIGHT, 8, true), "#f3fdff")
	_beam.position.y = BEAM_HEIGHT / 2.0
	_neutral = kit.part(root, FxKitMeshes.torus(0.18, 0.018, 8, 32), "#f4fbff")
	_neutral.rotation.x = PI / 2.0
	_neutral.position.y = 0.05
	_afterglow = kit.part(root, FxKitMeshes.ring(0.14, 0.38, 24), "#4fd3e9")
	_afterglow.rotation.x = -PI / 2.0
	_afterglow.position.y = 0.035
	var mote_mesh := FxKitMeshes.octahedron(0.045)
	for i in MOTE_COUNT:
		var angle := float(i) / MOTE_COUNT * TAU + (i % 3) * 0.17
		var mesh := kit.part(root, mote_mesh, "#7ee8ff" if i % 2 == 0 else "#f6d27a")
		mesh.position = Vector3(cos(angle) * 0.34, 0.08, sin(angle) * 0.34)
		_motes.append([mesh, cos(angle), sin(angle), 0.28 + (i % 4) * 0.045, 0.18 + (i % 5) * 0.035])


func update(age: float, _now: float) -> bool:
	root.position.y += 0.02
	var lock_t := minf(1.0, age / TARGET_LOCK_MS)
	var charge_t := FxKit.phase(age, TARGET_LOCK_MS, CHARGE_END_MS)
	var impact_t := FxKit.phase(age, CHARGE_END_MS, IMPACT_END_MS)
	var fade_t := FxKit.phase(age, IMPACT_END_MS, AFTERGLOW_END_MS)
	_target_ring.scale = Vector3.ONE * (1.15 - lock_t * 0.15)
	_arc_a.rotation.z = age / 260.0
	_arc_b.rotation.z = PI - age / 310.0
	FxKit.fade(_target_ring, 0.95 * (1.0 - impact_t) if age < IMPACT_END_MS else 0.0)
	FxKit.fade(_arc_a, 0.85 if age < CHARGE_END_MS else 0.85 * (1.0 - impact_t))
	FxKit.fade(_arc_b, 0.75 if age < CHARGE_END_MS else 0.75 * (1.0 - impact_t))
	var charge_scale := 0.35 + charge_t * 0.65
	_charge.scale = Vector3(charge_scale, 1.0, charge_scale)
	FxKit.fade(_charge, charge_t * 0.32 if age < CHARGE_END_MS else 0.32 * (1.0 - impact_t))
	var beam := sin(impact_t * PI) if age >= CHARGE_END_MS and age <= IMPACT_END_MS else 0.0
	_beam.scale = Vector3(1.0 + beam * 0.6, 1.0, 1.0 + beam * 0.6)
	FxKit.fade(_beam, beam)
	_neutral.scale = Vector3.ONE * (0.65 + impact_t * 2.7)
	FxKit.fade(_neutral, 0.78 * (1.0 - impact_t) if age >= CHARGE_END_MS else 0.0)
	_afterglow.scale = Vector3.ONE * (1.0 + fade_t * 0.22)
	FxKit.fade(_afterglow, 0.32 * (1.0 - fade_t) if age >= CHARGE_END_MS else 0.0)
	var mote_t := clampf((age - CHARGE_END_MS) / 900.0, 0.0, 1.0)
	var frames := age / FRAME_MS
	for mote: Array in _motes:
		var mesh: MeshInstance3D = mote[0]
		var pull := 0.34 * (1.0 - mote_t * 0.82)
		mesh.position = Vector3(mote[1] * pull, 0.08 + mote[4] * mote_t + mote[3] * mote_t, mote[2] * pull)
		mesh.rotation = Vector3(0.08 * frames, 0.11 * frames, 0.0)
		FxKit.fade(mesh, 0.75 * (1.0 - mote_t) if age >= CHARGE_END_MS else 0.0)
	return true
