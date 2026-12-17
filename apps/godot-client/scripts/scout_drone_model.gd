class_name ScoutDroneModel
extends Node3D
## The scout drone, the "Sentinel", ported from client-map-3d-scout-drone-model.ts
## and -lights.ts: the panelled sphere with its big camera eye (whose inner
## rings track the ground), four arms out to oval rotor pods with large
## three-blade rotors over fading blur discs, and its lights -- red and green
## nav lights on the front pods, cyan LEDs on the rear pods, a double-flash
## strobe on the rear-left tip and a REC light beside the eye. Drone-local
## units, nose +Z, left +X; the owner scales and poses it.

const NAV_RED := Color("ff3b26")
const NAV_GREEN := Color("3dff8a")
const STROBE := Color("fff4e0")
const REC_RED := Color("ff2a1a")
const BEAD_INTENSITY := 3.0
const STROBE_PERIOD_MS := 1300.0
const STROBE_PEAK := 0.45
## How bright the cyan sensor glow stays while running dark.
const DARK_SENSOR_LEVEL := 0.35
const HULL_KEYS := ["paint", "graphite", "front_slots", "eye_glass", "inset"]
const EYE_KEYS := ["graphite", "eye_glass", "pupil", "catch_light"]

static var _meshes := {}

var mats := {}
var eye := Node3D.new()
var rotors: Array[Node3D] = []
var discs: Array[StandardMaterial3D] = []
## Drone-local rotor centres (for the rotor wash) and nav-light tips (for the trails).
var rotor_local: Array[Vector3] = []
var nav_left_local := Vector3.ZERO
var nav_right_local := Vector3.ZERO
## name -> {glow: MeshInstance3D, glow_mat, bead_mat, base: Color, size: float}.
var lights := {}


func _init() -> void:
	name = "ScoutDrone"
	mats = ScoutDroneLook.materials()
	if _meshes.is_empty():
		_build_meshes()
	_add(_meshes["hull"], self, HULL_KEYS)
	eye.position.z = ScoutDroneBody.EYE_PIVOT_Z
	add_child(eye)
	_add(_meshes["eye"], eye, EYE_KEYS)
	for i in ScoutDroneShapes.POD_ANGLES.size():
		var centre := ScoutDroneShapes.pod_centre(ScoutDroneShapes.POD_ANGLES[i])
		var spin := Node3D.new()
		spin.position = Vector3(centre.x, ScoutDroneShapes.PROP_Y, centre.z)
		add_child(spin)
		_add(_meshes["blades"], spin, ["blades"])
		var disc_mat := ScoutDroneLook.disc()
		var disc := _add(_meshes["disc"], self)
		disc.position = Vector3(centre.x, ScoutDroneShapes.PROP_Y + 0.002, centre.z)
		disc.material_override = disc_mat
		disc.sorting_offset = 1.0
		rotors.append(spin)
		discs.append(disc_mat)
		rotor_local.append(spin.position)
	nav_left_local = ScoutDronePods.tip(ScoutDroneShapes.POD_ANGLES[0])
	nav_right_local = ScoutDronePods.tip(ScoutDroneShapes.POD_ANGLES[1])
	var rear_right := ScoutDronePods.tip(ScoutDroneShapes.POD_ANGLES[2])
	var rear_left := ScoutDronePods.tip(ScoutDroneShapes.POD_ANGLES[3])
	for tip: Vector3 in [rear_right, rear_left]:
		var led := _add(_meshes["led"], self)
		led.material_override = mats["pod_slots"]
		led.position = tip
		led.scale = Vector3.ONE * 0.009
		led.rotation.y = atan2(tip.x, tip.z)
	_light("eye", Vector3(0, 0, 0.0012), ScoutDroneLook.CYAN, 0.018, 0.001, eye)
	_light("nav_left", nav_left_local, NAV_RED, 0.04, 0.009)
	_light("nav_right", nav_right_local, NAV_GREEN, 0.04, 0.009)
	_light("strobe", rear_left + Vector3(0, 0.008, 0), STROBE, 0.012, 0.003, self, "point")
	_light("rec", ScoutDroneShapes.sphere_point(0.74, 0.95, 0.0855), REC_RED, 0.014, 0.0035)


func _build_meshes() -> void:
	var body := ScoutDroneBody.build()
	var pods := ScoutDronePods.build()
	var hull := ArrayMesh.new()
	ScoutDroneShapes.surface(hull, ScoutDroneShapes.merge([body["paint"], pods["paint"]]), mats["paint"])
	ScoutDroneShapes.surface(hull, ScoutDroneShapes.merge([body["graphite"], body["antennas"], pods["graphite"]]), mats["graphite"])
	ScoutDroneShapes.surface(hull, body["slots"], mats["front_slots"])
	ScoutDroneShapes.surface(hull, ScoutDroneShapes.merge([body["insets"], body["eye_glass"]]), mats["eye_glass"])
	ScoutDroneShapes.surface(hull, pods["inset"], mats["inset"])
	var eye_mesh := ArrayMesh.new()
	ScoutDroneShapes.surface(eye_mesh, body["iris_step"], mats["graphite"])
	ScoutDroneShapes.surface(eye_mesh, body["iris_glass"], mats["eye_glass"])
	ScoutDroneShapes.surface(eye_mesh, body["pupil"], mats["pupil"])
	ScoutDroneShapes.surface(eye_mesh, body["catch_light"], mats["catch_light"])
	var blades := ArrayMesh.new()
	ScoutDroneShapes.surface(blades, ScoutDronePods.rotor_blades(), mats["blades"])
	var led := ArrayMesh.new()
	ScoutDroneShapes.surface(led, ScoutDroneShapes.box(Vector3(1, 0.5, 0.6)), mats["pod_slots"])
	var quad := QuadMesh.new()
	_meshes = {"hull": hull, "eye": eye_mesh, "blades": blades, "disc": ScoutDronePods.rotor_disc(), "led": led, "quad": quad}


## The meshes are shared; each drone binds its own materials by surface key.
func _add(mesh: Mesh, parent: Node3D, keys: Array = []) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)
	for s in keys.size():
		node.set_surface_override_material(s, mats[keys[s]])
	return node


func _light(key: String, at: Vector3, color: Color, size: float, bead: float, parent: Node3D = self, texture := "glow") -> void:
	var bead_mat := ScoutDroneLook.standard(Color.BLACK, 0.0, 0.5, BEAD_INTENSITY, color)
	var mesh := _add(_meshes["led"], parent)
	mesh.material_override = bead_mat
	mesh.position = at
	mesh.scale = Vector3.ONE * bead
	mesh.rotation.y = atan2(at.x, at.z)
	var glow_mat := ScoutDroneLook.halo(color, ScoutDroneLook.texture(texture))
	var glow := MeshInstance3D.new()
	glow.mesh = _meshes["quad"]
	glow.material_override = glow_mat
	glow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	glow.position = at
	glow.scale = Vector3.ONE * size
	parent.add_child(glow)
	lights[key] = {"glow": glow, "glow_mat": glow_mat, "bead_mat": bead_mat, "base": color, "size": size}


func _set_light(key: String, strength: float, glow_scale := 1.0) -> void:
	var light: Dictionary = lights[key]
	var base: Color = light["base"]
	(light["glow_mat"] as StandardMaterial3D).albedo_color = Color(base.r * strength, base.g * strength, base.b * strength, 1.0)
	(light["bead_mat"] as StandardMaterial3D).emission_energy_multiplier = BEAD_INTENSITY * strength
	var glow: MeshInstance3D = light["glow"]
	glow.visible = strength > 0.005
	glow.scale = Vector3.ONE * float(light["size"]) * glow_scale


## The strobe's double flash: two short pulses close together, then a pause.
static func strobe_on(now_ms: float) -> bool:
	var t := fmod(now_ms, STROBE_PERIOD_MS)
	return t < 55.0 or (t >= 150.0 and t < 205.0)


static func sensor_level(level: float) -> float:
	return DARK_SENSOR_LEVEL + (1.0 - DARK_SENSOR_LEVEL) * level


## applyScoutDroneLights: `level` 1 over home land .. 0 running dark; `far`
## 0 close .. 1 at the gameplay camera distance grows the eye's halo.
func apply_lights(level: float, pulse: float, animate: bool, now_ms: float, outbound: bool, far: float) -> void:
	var sensor := sensor_level(level)
	(mats["pupil"] as StandardMaterial3D).emission_energy_multiplier = (1.4 + 0.8 * pulse) * sensor
	(mats["front_slots"] as StandardMaterial3D).emission_energy_multiplier = 1.8 * sensor
	(mats["pod_slots"] as StandardMaterial3D).emission_energy_multiplier = 1.8 * level
	_set_light("eye", (0.7 + 0.3 * pulse) * sensor, 1.0 + 2.4 * far)
	_set_light("nav_left", level)
	_set_light("nav_right", level)
	_set_light("strobe", (STROBE_PEAK if animate and strobe_on(now_ms) else 0.0) * level)
	var rec_on := outbound and (fmod(now_ms, 1000.0) < 500.0 if animate else true)
	_set_light("rec", (1.0 if rec_on else 0.1) * level)
