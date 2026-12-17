class_name FxwSalvageDelivery
extends FxEffect
## M19: "The Court's Imperial delivery arrives" (client-salvage-delivery-fx/,
## 3d layer): on our own Reclamation Works, each time a salvage load ships, an
## Imperial dropship dives in on a retro-burn, settles over the Works and
## lowers its ramp; six Ancillaries (the battle marine, tinted in our colour)
## march down it and off over our land, fading into it; the ramp closes and the
## ship lifts off. Timeline and march targets: FxwSalvageTimeline.
## The hull is the web's own dropship (client-map-3d-salvage-dropship.ts), baked
## by tools/fxw-bake.mts into fxw-dropship.glb; the thruster plumes, glows,
## lights, legs and ramp are kit parts. Differs from the web: the baked hull
## fades through GeometryInstance3D transparency. With reduced motion the
## ship holds its hover with the ramp open instead of flying the sequence.

const MARINE := "res://models/popup-marine-titan-24bone.glb"
const MODEL_SCALE := 3.5  # MARINE_MODEL_SCALE
const PUFFS := 14
const REDUCED_MS := 2500.0
const HULL := "#ebe5d6"
const GOLD := "#caa547"
const DARK := "#2a2f37"
const T := preload("res://scripts/fxw_salvage_timeline.gd")

## Test seam (--fxw-ages): pins the effect's clock in ms; -1 = real time.
static var test_age := -1.0
var game: LiveGame
var tint := Color("d8c79a")
var targets: Array[Vector2] = []
var _ship: Node3D
var _hull_model: Node3D
var _hull_faded := false
var reduced := false
var _hull: Array[MeshInstance3D] = []
var _plumes: Array[MeshInstance3D] = []
var _cores: Array[MeshInstance3D] = []
var _glows: Array[MeshInstance3D] = []
var _legs: Array[MeshInstance3D] = []
var _pads: Array[MeshInstance3D] = []
var _lights: Array[MeshInstance3D] = []
var _ramp: MeshInstance3D
var _stripe: MeshInstance3D
var _hold_glow: MeshInstance3D
var _streak: MeshInstance3D
var _heat: MeshInstance3D
var _shadow: MeshInstance3D
var _blast: MeshInstance3D
var _ring: MeshInstance3D
var _puffs: Array[MeshInstance3D] = []
var _puff_angle := PackedFloat32Array()
var _marines: Array[Dictionary] = []


func _init(live: LiveGame, color: Color, march: Array[Vector2]) -> void:
	game = live
	tint = color
	targets = march
	duration_ms = T.TOTAL_MS + (1e7 if test_age >= 0.0 else 0.0)


func _solid(mesh: Mesh, color: String, at: Vector3, yaw := 0.0, roll := 0.0) -> MeshInstance3D:
	var part := kit.part(_ship, mesh, color, FxKit.MIX, true)
	part.position = at
	part.rotation = Vector3(0.0, yaw, roll)
	_hull.append(part)
	return part


func _add(mesh: Mesh, color: String, texture := FxKit.NONE, parent: Node3D = null) -> MeshInstance3D:
	return kit.textured(parent if parent != null else root, mesh, color, texture) if texture != FxKit.NONE else kit.part(parent if parent != null else root, mesh, color)


func begin() -> void:
	_ship = Node3D.new()
	_ship.set_meta("fx_keep", true)
	root.add_child(_ship)
	reduced = ScoutMotionGate.prefers_reduced_motion()
	if reduced:
		duration_ms = REDUCED_MS
	_hull_model = (load("res://models/fxw-dropship.glb") as PackedScene).instantiate() as Node3D
	_ship.add_child(_hull_model)
	for side in [-1.0, 1.0]:
		var engine := kit.billboard(_ship, "#ffd9a0")
		engine.position = Vector3(side * 0.1, 0.12, -0.62)
		engine.scale = Vector3.ONE * 0.32
		_glows.append(engine)
	for spec: Array in [[-0.4, -0.13, 1.0], [0.4, -0.13, 1.0], [-0.08, 0.26, 0.7], [0.08, 0.26, 0.7]]:
		var r: float = spec[2]
		var x: float = spec[0]
		var z: float = spec[1]
		var plume := _add(FxKitMeshes.cylinder(0.075, 0.012, 1.0, 12, true), "#ffab55", FxKit.NONE, _ship)
		plume.set_meta("r", r)
		_plumes.append(plume)
		var core := _add(FxKitMeshes.cylinder(0.032, 0.004, 1.0, 10, true), "#fff4dc", FxKit.NONE, _ship)
		core.set_meta("r", r)
		_cores.append(core)
		var glow := kit.billboard(_ship, "#ffc27a")
		glow.position = Vector3(x, -0.06, z)
		glow.scale = Vector3.ONE * 0.4 * r
		_glows.append(glow)
	for spec: Array in [[0.0, 0.16], [-0.2, -0.3], [0.2, -0.3]]:
		var leg := _solid(FxKitMeshes.cylinder(0.014, 0.018, 1.0, 6), DARK, Vector3(spec[0], 0, spec[1]))
		leg.set_meta("x", spec[0])
		leg.set_meta("z", spec[1])
		_legs.append(leg)
		var pad := _solid(FxKitMeshes.cylinder(0.045, 0.05, 0.015, 10), GOLD, Vector3(spec[0], 0, spec[1]))
		_pads.append(pad)
	for spec: Array in [[-0.6, 0.06, -0.2, "#ff3b30"], [0.6, 0.06, -0.2, "#3bff6a"], [0.0, 0.25, -0.3, "#ffffff"]]:
		var bulb := _add(FxKitMeshes.sphere(0.016, 6, 4), spec[3], FxKit.NONE, _ship)
		bulb.position = Vector3(spec[0], spec[1], spec[2])
		_lights.append(bulb)
	_ramp = kit.part(_ship, FxKitMeshes.box(0.22, 0.018, 1.0), "#9d9686", FxKit.MIX, true)
	_stripe = kit.part(_ship, FxKitMeshes.box(0.03, 0.02, 1.0), "#fff1cf")
	_hold_glow = kit.billboard(_ship, "#ffe2a0")
	_hold_glow.position = Vector3(0, 0.06, T.RAMP_HINGE_DY - 0.02)
	_hold_glow.scale = Vector3.ONE * 0.6
	_streak = _add(FxKitMeshes.cylinder(0.55, 0.55, 1.0, 14, true), "#ffb066", FxKit.STREAK)
	_heat = kit.billboard(root, "#ffd6a0")
	_heat.scale = Vector3.ONE * 2.4
	_shadow = kit.part(root, FxKitMeshes.disc(0.6, 24), "#000000", FxKit.MIX)
	_shadow.rotation.x = -PI / 2.0
	_shadow.position.y = 0.012
	_blast = _add(FxKitMeshes.disc(1.0, 24), "#ffb266", FxKit.GLOW)
	_blast.rotation.x = -PI / 2.0
	_blast.position.y = 0.014
	_ring = kit.part(root, FxKitMeshes.ring(0.8, 0.95, 36), "#e7c08a")
	_ring.rotation.x = -PI / 2.0
	_ring.position.y = 0.016
	for i in PUFFS:
		var puff := kit.billboard(root, "#bcac96", FxKit.SOFT, FxKit.MIX)
		_puffs.append(puff)
		_puff_angle.append(float(i) / PUFFS * TAU + fmod(absf(sin((anchor.x * 131.0 + anchor.z * 17.0 + i) * 12.9898) * 43758.5453), 1.0) * 0.6)
	_load_marines()


func _load_marines() -> void:
	if not ResourceLoader.exists(MARINE):
		return
	var scene: PackedScene = load(MARINE)
	var material := StandardMaterial3D.new()
	material.vertex_color_use_as_albedo = true
	material.roughness = 0.4
	material.metallic = 0.4
	material.albedo_color = tint
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	for i in T.MARCHERS:
		var node := scene.instantiate() as Node3D
		node.set_meta("fx_keep", true)
		node.visible = false
		var mat := material.duplicate() as StandardMaterial3D
		for mesh: Node in node.find_children("*", "MeshInstance3D", true, false):
			(mesh as MeshInstance3D).material_override = mat
		root.add_child(node)
		_marines.append({"root": node, "player": node.find_child("AnimationPlayer", true, false), "mat": mat})


func finish() -> void:
	_ship.queue_free()
	for m: Dictionary in _marines:
		(m["root"] as Node3D).queue_free()


func _ground(dx: float, dy: float) -> float:
	return FxwMarks.height(game, anchor.x + dx, anchor.z + dy) - anchor.y + 0.012


func update(real_age: float, _now: float) -> bool:
	var age := test_age if test_age >= 0.0 else real_age
	if reduced and test_age < 0.0:
		age = T.DESCENT_MS + T.RAMP_OPEN_MS
	var f := T.ship(age)
	_ship.visible = bool(f["visible"])
	if not f["visible"]:
		return true
	var alpha: float = f["alpha"]
	var height: float = f["height"]
	var dy: float = f["dy"]
	_ship.position = Vector3(0, height, dy)
	_ship.rotation.x = f["pitch"]
	if alpha < 1.0 or _hull_faded:
		_hull_faded = true
		FxwHoloOpen._fade_model(_hull_model, alpha)
	for part in _hull:
		FxKit.fade(part, alpha)
	var flicker := 0.88 + 0.12 * sin(age / 29.0) * sin(age / 47.0)
	var burn: float = f["burn"]
	var plume_len := (0.12 + 0.9 * burn) * flicker
	for i in _plumes.size():
		var spec: Array = [[-0.4, -0.13], [0.4, -0.13], [-0.08, 0.26], [0.08, 0.26]][i]
		var r: float = _plumes[i].get_meta("r")
		_plumes[i].scale = Vector3(r, plume_len, r)
		_plumes[i].position = Vector3(spec[0], -0.035 - plume_len / 2.0, spec[1])
		_cores[i].scale = Vector3(r, plume_len * 0.6, r)
		_cores[i].position = Vector3(spec[0], -0.035 - plume_len * 0.3, spec[1])
		FxKit.fade(_plumes[i], 0.6 * burn * alpha)
		FxKit.fade(_cores[i], 0.9 * burn * alpha)
	for i in _glows.size():
		FxKit.fade(_glows[i], (0.35 + 0.5 * burn if i < 2 else 0.85 * burn) * alpha * flicker)
	var legs: float = f["legs"]
	for i in _legs.size():
		var length := maxf(0.02, T.HOVER * legs)
		_legs[i].visible = legs > 0.01
		_pads[i].visible = legs > 0.01
		_legs[i].scale.y = length
		_legs[i].position.y = -length / 2.0
		_pads[i].position.y = -length
	for i in _lights.size():
		FxKit.fade(_lights[i], T.nav_light(age, i) * alpha)
	var ramp: float = f["ramp"]
	var angle := T.ramp_open_angle()
	var length := T.RAMP_LENGTH * maxf(0.02, ramp)
	var dir := Vector3(0, -sin(angle), cos(angle))
	for part: MeshInstance3D in [_ramp, _stripe]:
		part.visible = ramp > 0.02
		part.scale.z = length
		part.rotation.x = angle
		part.position = Vector3(0, 0.002 if part == _stripe else 0.0, T.RAMP_HINGE_DY) + dir * length / 2.0
	FxKit.fade(_ramp, alpha)
	FxKit.fade(_stripe, alpha)
	FxKit.fade(_hold_glow, 0.8 * ramp * alpha)

	var heat: float = float(f["heat"]) * alpha
	var tilt := atan2(-T.APPROACH_DY, T.ORBIT_HEIGHT - T.HOVER)
	_streak.visible = heat > 0.01
	var streak_len := 3.2 * (0.4 + 0.6 * float(f["heat"]))
	_streak.scale = Vector3(1, streak_len, 1)
	_streak.rotation.x = -tilt
	_streak.position = Vector3(0, height + 0.1 + cos(tilt) * streak_len / 2.0, dy - sin(tilt) * streak_len / 2.0)
	FxKit.fade(_streak, 0.6 * heat)
	_heat.position = Vector3(0, height + 0.1, dy)
	FxKit.fade(_heat, 0.9 * heat)

	var near := clampf(1.0 - height / T.ORBIT_HEIGHT, 0.0, 1.0)
	_shadow.position.z = dy
	_shadow.scale = Vector3.ONE * (0.5 + 0.7 * near)
	FxKit.fade(_shadow, alpha * (0.08 + 0.32 * near * near))
	var wash := burn * clampf(1.0 - (height - T.HOVER) / 1.6, 0.0, 1.0) * alpha
	_blast.scale = Vector3.ONE * (0.5 + 0.5 * wash)
	FxKit.fade(_blast, 0.55 * wash)
	var ring_t := (age - 1700.0 * T.PACE) / (900.0 * T.PACE)
	_ring.visible = ring_t > 0.0 and ring_t < 1.0
	_ring.scale = Vector3.ONE * (0.4 + 2.2 * clampf(ring_t, 0.0, 1.0))
	FxKit.fade(_ring, 0.5 * (1.0 - clampf(ring_t, 0.0, 1.0)))
	var dust: float = f["dust"]
	for i in PUFFS:
		var noise := fmod(absf(sin((anchor.x * 131.0 + anchor.z * 17.0 + i) * 12.9898) * 43758.5453), 1.0)
		var d := dust * clampf((age - (1500.0 + noise * 260.0) * T.PACE) / (400.0 * T.PACE) + 0.4, 0.0, 1.0)
		var rad := (0.7 + noise) * (0.45 + 0.55 * dust)
		_puffs[i].position = Vector3(cos(_puff_angle[i]) * rad, 0.1 + (0.25 + noise * 0.45) * dust, sin(_puff_angle[i]) * rad * 0.85)
		_puffs[i].scale = Vector3.ONE * (0.7 + 0.9 * dust)
		FxKit.fade(_puffs[i], 0.32 * d)
	_march(age)
	return true


## The column: down the ramp, then across our land, fading into it.
func _march(age: float) -> void:
	for i in _marines.size():
		var node: Node3D = _marines[i]["root"]
		var m := T.marcher(targets[i], i, age)
		node.visible = bool(m["visible"]) and float(m.get("alpha", 0.0)) > 0.01
		if not node.visible:
			continue
		var on_ramp: bool = m["ramp"]
		var dx: float = m["dx"]
		var dy: float = m["dy"]
		var ground := 0.0 if on_ramp else _ground(dx, dy) * float(m["progress"])
		node.position = Vector3(dx, float(m["lift"]) + ground, dy)
		node.rotation.y = 0.0 if on_ramp else atan2(targets[i].x, targets[i].y - T.ramp_foot_dy())
		node.scale = Vector3.ONE * MODEL_SCALE * float(m["scale"])
		(_marines[i]["mat"] as StandardMaterial3D).albedo_color = Color(tint, float(m["alpha"]))
		var player: AnimationPlayer = _marines[i]["player"]
		if player != null and player.has_animation("PistolWalk"):
			var animation := player.get_animation("PistolWalk")
			animation.loop_mode = Animation.LOOP_LINEAR
			if player.current_animation != "PistolWalk":
				player.play("PistolWalk")
			player.seek(fmod(age * 0.001 / T.PACE + i * 0.31, maxf(animation.length, 0.001)), true)
