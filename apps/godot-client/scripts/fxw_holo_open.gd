class_name FxwHoloOpen
extends FxEffect
## M18: the Holo-Locked Stack opening (client-waystation-holo-crates/
## holo-crate-open-fx.ts timeline, holo-crate-open-fx-3d.ts look). The server
## clears an activated waystation, so the effect stands the sealed site back
## up for a moment: the seal orb flares and bursts (0-500 ms), the front
## crate's door drops like a ramp (300-1100), a reward core rises (400-1500),
## sparks stream up, then the site collapses into a teleport beam (1600-2600).
## The collector's own opening waits, held at its first frame, while a reward
## card covers the map. The crate body is the game's own waystation model
## (sealed, then the opened one once the orb has burst); the door, orb, core
## and light are kit parts. Differs from the web: the model cannot fold its own
## door or fade out, so the kit's door plate hides it and the site squeezes away.

const LOCK_MS := 500.0
const DOOR_START_MS := 300.0
const DOOR_MS := 800.0
const CORE_START_MS := 400.0
const CORE_MS := 1100.0
const FADE_START_MS := 1600.0
const TOTAL_MS := 2600.0
const MAX_RECORD_AGE_MS := 5.0 * 60000.0
const HOLD_MAX_MS := 5.0 * 60000.0
const SPARKS := 20
const SHARDS := 10
const GRADIENT_STEPS := 8
const REDUCED_MS := 1800.0
const PAD_TOP := 0.075
const CYAN := Color("58e4f5")
## The web's OPENER crate: x, z, yaw, w, h, d (holo-crate-model-3d.ts).
const OPENER := [-0.15, 0.1, 0.1, 0.34, 0.27, 0.3]
const LOCK_ANCHOR := Vector3(0.02, PAD_TOP + 0.64, 0.02)
const CORE_FROM := Vector3(-0.15, PAD_TOP + 0.12, 0.1)
const CORE_TO := Vector3(-0.14, PAD_TOP + 0.44, 0.34)

## Test seam (--fxw-ages): pins the effect's clock in ms; -1 = real time.
static var test_age := -1.0
var mine := false
var _detected := 0.0
var _started := -1.0
var _seed := 0.0
static var test_hold := false  # test seam: behave as if the reward card were up
var _site: Node3D
var _faded := false
var _lock: Node3D
var _door: Node3D
var _beam_segs: Array[MeshInstance3D] = []
var _shaft_segs: Array[MeshInstance3D] = []
var reduced := false
var _shards: Array[MeshInstance3D] = []
var _core: MeshInstance3D
var _halo: MeshInstance3D
var _spill: MeshInstance3D
var _scan: MeshInstance3D
var _sparks: Array[MeshInstance3D] = []


func _init(own: bool, seed_value: float) -> void:
	mine = own
	_seed = seed_value
	duration_ms = HOLD_MAX_MS + TOTAL_MS + (1e7 if test_age >= 0.0 else 0.0)


## beginWaystationOpening: the collector's own waits for the reward card to clear.
func _running(now: float) -> bool:
	if _started < 0.0 and not test_hold and (not mine or not FullscreenCards.showing()):
		_started = now
	return _started >= 0.0


func begin() -> void:
	_detected = started_ms
	reduced = ScoutMotionGate.prefers_reduced_motion()
	if reduced:
		duration_ms = REDUCED_MS
	_site = _model("res://models/fxw-holo-body.glb")
	_door = _model("res://models/fxw-holo-door.glb")
	_lock = _model("res://models/fxw-holo-lock.glb")
	_lock.position = LOCK_ANCHOR
	for i in SHARDS:
		_shards.append(kit.part(root, FxKitMeshes.box(0.03, 0.03, 0.01), "#7beeff"))
	_core = kit.part(root, FxKitMeshes.octahedron(0.05), "#eafcff")
	_halo = kit.part(root, FxKitMeshes.octahedron(0.05), "#58e4f5")
	_halo.scale = Vector3.ONE * 1.9
	# Light shaft and beam: stacked rings stand in for the web's vertical brightness gradient.
	for i in GRADIENT_STEPS:
		var f0 := float(i) / GRADIENT_STEPS
		var f1 := float(i + 1) / GRADIENT_STEPS
		var shaft := kit.part(root, FxKitMeshes.cylinder(lerpf(0.14, 0.045, f1), lerpf(0.14, 0.045, f0), 0.75 / GRADIENT_STEPS, 20, true), "#58e4f5")
		shaft.position = Vector3(CORE_TO.x, PAD_TOP + 0.1 + 0.75 * (f0 + f1) / 2.0, CORE_TO.z - 0.06)
		_shaft_segs.append(shaft)
		var beam := kit.part(root, FxKitMeshes.cylinder(0.46, 0.46, 2.6 / GRADIENT_STEPS, 24, true), "#58d8f0")
		beam.position.y = 2.6 * (f0 + f1) / 2.0
		_beam_segs.append(beam)
	_spill = kit.textured(root, FxKitMeshes.disc(0.22, 24), "#58e4f5", FxKit.GLOW)
	_spill.rotation.x = -PI / 2.0
	_spill.position = Vector3(OPENER[0], PAD_TOP + 0.004, OPENER[1] + OPENER[5] / 2.0 + 0.12)
	_scan = kit.part(root, FxKitMeshes.torus(0.5, 0.012, 4, 48), "#c9fbff")
	_scan.rotation.x = PI / 2.0
	for i in SPARKS:
		var spark := kit.billboard(root, "#9ff3ff")
		spark.scale = Vector3.ONE * 0.07
		_sparks.append(spark)


## The game's own glb under the effect; freed in finish() (the kit only pools its parts).
static func _fade_model(node: Node, alpha: float) -> void:
	if node is GeometryInstance3D:
		(node as GeometryInstance3D).transparency = clampf(1.0 - alpha, 0.0, 1.0)
	for child in node.get_children():
		_fade_model(child, alpha)


func _model(path: String) -> Node3D:
	var node := Node3D.new()
	node.set_meta("fx_keep", true)
	if ResourceLoader.exists(path):
		node.add_child((load(path) as PackedScene).instantiate())
	root.add_child(node)
	return node


func finish() -> void:
	_site.queue_free()
	_door.queue_free()
	_lock.queue_free()


static func _clamp01(v: float) -> float:
	return clampf(v, 0.0, 1.0)


static func _back_out(p: float) -> float:
	var q := _clamp01(p) - 1.0
	return 1.0 + 2.4 * q * q * q + 1.4 * q * q


static func _rand(seed_value: float, i: float) -> float:
	var v := sin(seed_value * 12.9898 + i * 78.233) * 43758.5453
	return v - floorf(v)


func update(_age_ms: float, now: float) -> bool:
	var age := 0.0
	if test_age >= 0.0:
		age = test_age
	elif reduced:
		age = 1400.0
	elif _running(now):
		age = now - _started
		if age >= TOTAL_MS:
			return false
	elif now - _detected >= HOLD_MAX_MS:
		return false
	# waystationOpenPose
	var lock := _clamp01(age / LOCK_MS)
	var door := 0.0 if age <= DOOR_START_MS else _back_out((age - DOOR_START_MS) / DOOR_MS)
	var core := 1.0 - pow(1.0 - _clamp01((age - CORE_START_MS) / CORE_MS), 3.0)
	var opened := _clamp01((age - DOOR_START_MS) / DOOR_MS)
	var glow := minf(1.6, opened * (1.0 + 0.7 * sin(PI * _clamp01((age - DOOR_START_MS) / 1400.0))))
	var out := _clamp01((age - FADE_START_MS) / (TOTAL_MS - FADE_START_MS))
	var alpha := 1.0 - out
	var t := now * 0.001

	var squeeze := 1.0 - out * out * 0.92
	_site.scale = Vector3(squeeze, 1.0 + out * 0.35, squeeze)
	if out > 0.0 or _faded:
		_faded = true
		for model: Node3D in [_site, _door, _lock]:
			_fade_model(model, 1.0 - out)

	# Seal orb: flares and swells, then bursts into shards.
	_lock.visible = lock < 1.0
	_lock.scale = Vector3.ONE * (1.0 + 1.4 * lock * lock)
	_lock.rotation.y = t * 1.2 + lock * 2.0
	for j in SHARDS:
		var a := _rand(_seed, j) * TAU
		var lift := _rand(_seed, j + 40.0) - 0.3
		var burst := lock * 0.32
		var shard := _shards[j]
		shard.position = LOCK_ANCHOR + Vector3(cos(a) * burst, lift * burst, sin(a) * burst)
		shard.rotation = Vector3(a * 3.0 + t * 6.0, a + t * 4.0, 0.0)
		FxKit.fade(shard, minf(1.0, 1.45 * (1.0 - lock)) if lock > 0.0 else 0.0)

	# Door drops toward the camera like a ramp, hinged at the crate's front-bottom edge.
	var yaw: float = OPENER[2]
	var turn := Basis(Vector3.UP, yaw)
	var hinge := Vector3(OPENER[0], PAD_TOP + 0.035, OPENER[1]) + turn * Vector3(0.0, 0.0, OPENER[5] / 2.0 + 0.006)
	var angle := door * PI / 2.0
	var squash := Basis.from_scale(_site.scale)
	_door.transform = Transform3D(squash * turn * Basis(Vector3.RIGHT, angle), squash * hinge)
	# Reward core rises out of the crate, spins and bobs.
	_core.position = CORE_FROM.lerp(CORE_TO, core) + Vector3(0.0, sin(t * 2.6) * 0.012 * core, 0.0)
	_core.rotation = Vector3(t * 1.3, t * 2.1, 0.0)
	_core.scale = Vector3.ONE * (0.45 + 0.45 * core)
	_halo.position = _core.position
	_halo.rotation = _core.rotation
	_halo.scale = _core.scale * 1.9
	_core.visible = core > 0.0
	_halo.visible = core > 0.0
	FxKit.fade(_core, core * alpha)
	FxKit.fade(_halo, (0.16 + 0.06 * sin(t * 7.0)) * core * alpha)
	for i in GRADIENT_STEPS:
		var h0 := (float(i) + 0.5) / GRADIENT_STEPS
		FxKit.fade(_shaft_segs[i], 0.3 * pow(1.0 - h0, 2.2) * minf(1.0, glow) * alpha * (0.85 + 0.15 * sin(t * 9.0)))
	FxKit.fade(_spill, 0.45 * minf(1.0, glow) * alpha)

	# Sparks stream up out of the open crate.
	for j in SPARKS:
		var life := fmod(t * 0.6 + _rand(_seed, j + 90.0), 1.0)
		var swirl := _rand(_seed, j + 150.0) * TAU + t * 1.8
		var radius := 0.05 + 0.12 * life
		_sparks[j].position = Vector3(CORE_TO.x + cos(swirl) * radius, PAD_TOP + 0.15 + life * 0.9, CORE_TO.z - 0.04 + sin(swirl) * radius)
		FxKit.fade(_sparks[j], 0.9 * minf(1.0, glow) * alpha)

	# Teleport-out: a beam swallows the site and a scan ring sweeps up.
	for i in GRADIENT_STEPS:
		FxKit.fade(_beam_segs[i], sin(PI * out) * 0.28 * pow(1.0 - (float(i) + 0.5) / GRADIENT_STEPS, 1.3))
	FxKit.fade(_scan, (1.0 - out) * 0.7 if out > 0.0 else 0.0)
	_scan.position.y = out * 1.6
	return true
