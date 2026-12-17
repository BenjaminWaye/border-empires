class_name AfcDropFx
extends Node3D
## One join-time AFC drop on the map (client-map-3d-afc-drop-fx.ts): the AFC
## falls out of orbit in a white-hot-to-amber streak with its thrusters at full
## burn, winds the burn down to a near-hover, cuts the engines and drops the
## last stretch, then lands in a flash, ring, shockwave and a smoke bank over
## the 3x3 footprint while a cyan power-on glow swells. All timing is
## AfcJoinDrop's (client-afc-join-drop-timeline.ts). Lives only while the drop
## plays; the smoke is one MultiMesh, everything else a handful of quads.

const DROP_HEIGHT := 6.5
const STREAK_LENGTH := 4.5
const FLASH_MS := 260.0
const SHOCKWAVE_MS := 1600.0
const SMOKE_MS := 1900.0
const POWER_ON_START_MS := 1000.0
const POWER_ON_MS := 1600.0
const SMOKE_PUFF_COUNT := 30
const SMOKE_SPREAD_RADIUS := 2.2
const SMOKE_DRIFT_HEIGHT := 1.1
const SMOKE_PEAK_OPACITY := 0.20
const MODEL := "res://models/afc.glb"

static var _glow: Texture2D
static var _streak: Texture2D
static var _smoke: Texture2D
static var _rings := {}

var started_at := 0.0
var _model: Node3D
var _streak_mesh: MeshInstance3D
var _streak_core: MeshInstance3D
var _head_glow: MeshInstance3D
var _burn_cone: MeshInstance3D
var _burn_glow: MeshInstance3D
var _ground_blast: MeshInstance3D
var _ring: MeshInstance3D
var _flash: MeshInstance3D
var _shockwave: MeshInstance3D
var _power_on: MeshInstance3D
var _smoke_mm := MultiMesh.new()
## [delay_ms, rise, drift_x, drift_z] per puff.
var _puffs: Array = []


## `at` is the pad's surface point; `started_ms` the drop's start (Time.get_ticks_msec()).
func _init(at: Vector3, started_ms: float) -> void:
	name = "AfcDropFx"
	position = at
	started_at = started_ms
	_textures()
	_model = BldAfcRig.make(ModelLibrary.new(), _modules())  # M57: arms and bays unfold after impact
	if _model == null and ResourceLoader.exists(MODEL):
		_model = (load(MODEL) as PackedScene).instantiate()
	if _model != null:
		_model.position.y = DROP_HEIGHT
		add_child(_model)
	_streak_mesh = _cylinder(0.85, 0.85, 1.0, _material("#ffb066", _streak))
	_streak_core = _cylinder(0.3, 0.3, 1.0, _material("#ffb066", _streak))
	_head_glow = _sprite("#ffe0b0", 3.2)
	_burn_cone = _cylinder(0.75, 0.1, 1.5, _material("#ff9a3d", null))
	_burn_glow = _sprite("#ffc27a", 3.0)
	_ground_blast = _flat(1.0, _material("#ffb266", _glow), 0.006)
	_ring = _flat(2.1, _material("#ff9a3d", _ring_texture(0.9 / 1.05)), 0.007)
	_flash = _sprite("#ffe8c0", 5.0)
	_flash.position.y = 0.4
	_shockwave = _flat(1.4, _material("#e0b070", _ring_texture(0.62 / 0.7)), 0.005)
	_power_on = _sprite("#7fe8ff", 3.4)
	_power_on.position.y = 0.5
	_build_smoke()


## The landing AFC's docked modules (DropSite.moduleIds).
static func _modules() -> Array:
	var drop := AfcJoinDrop.current
	if drop == null or drop.index < 0:
		return []
	var afc: Variant = drop.game.session.tile(drop.index).get("afc")
	return afc.get("modules", []) if afc is Dictionary and afc.get("modules") is Array else []


func age_ms(now_ms: float) -> float:
	return now_ms - started_at


## Moves everything to where it is `now_ms`; false once the drop is over.
func step(now_ms: float, pad_y: float) -> bool:
	var age := now_ms - started_at
	if age >= AfcJoinDrop.TOTAL_MS:
		return false
	var landed := age - AfcJoinDrop.DESCENT_MS
	if landed < 0.0:
		_falling(age, now_ms)
		_touchdown_off()
	else:
		position.y = pad_y
		if _model != null:
			_model.position.y = 0.0
		if _model is BldAfcRig:  # afcJoinDeploymentPose
			var pose := BldAfc.join_pose(landed)
			(_model as BldAfcRig).set_pose(pose.x, pose.y)
		for node: MeshInstance3D in [_streak_mesh, _streak_core, _head_glow, _burn_cone, _burn_glow, _ground_blast]:
			_fade(node, 0.0)
		_touchdown(landed)
	return true


func _falling(age: float, now_ms: float) -> void:
	var fallen := AfcJoinDrop.fallen_fraction(age)
	var base_y := DROP_HEIGHT * (1.0 - fallen)
	if _model != null:
		_model.position.y = base_y
	for node: MeshInstance3D in [_streak_mesh, _streak_core]:
		node.position.y = base_y + STREAK_LENGTH / 2.0
		node.scale = Vector3(1.0, STREAK_LENGTH, 1.0)
	_head_glow.position.y = base_y + 0.3
	var streak := AfcJoinDrop.streak_alpha(age)
	_fade(_streak_mesh, 0.4 * streak)
	_fade(_streak_core, 0.7 * streak)
	_fade(_head_glow, 0.55 * streak)
	var burn := AfcJoinDrop.brake_intensity(age)
	var flicker := 0.9 + 0.1 * sin(now_ms * 0.03)
	_burn_cone.position.y = base_y - 0.75
	_burn_cone.scale = Vector3(1.0, 0.6 + 0.6 * burn, 1.0)
	_fade(_burn_cone, 0.5 * burn * flicker)
	_burn_glow.position.y = base_y - 0.1
	_fade(_burn_glow, 0.7 * burn * flicker)
	# The thrusters scour the ground as the hull nears it.
	_ground_blast.scale = Vector3.ONE * (2.0 + 3.0 * fallen)
	_fade(_ground_blast, 0.28 * burn)


func _touchdown(landed: float) -> void:
	_fade(_flash, 0.9 * (1.0 - landed / FLASH_MS) if landed < FLASH_MS else 0.0)
	var ring_t := clampf(landed / (FLASH_MS * 3.0), 0.0, 1.0)
	_ring.scale = Vector3.ONE * (1.0 + _ease_out(ring_t) * 2.4)
	_fade(_ring, 0.7 * (1.0 - ring_t))
	var shock_t := clampf(landed / SHOCKWAVE_MS, 0.0, 1.0)
	_shockwave.scale = Vector3.ONE * (1.5 + _ease_out(shock_t) * 5.5)
	_fade(_shockwave, 0.5 * (1.0 - shock_t))
	for i in _puffs.size():
		var puff: Array = _puffs[i]
		var puff_age: float = landed - float(puff[0])
		if puff_age <= 0.0 or puff_age > SMOKE_MS:
			_smoke_mm.set_instance_color(i, Color(1, 1, 1, 0))
			continue
		var puff_t := clampf(puff_age / SMOKE_MS, 0.0, 1.0)
		var spread := _ease_out(clampf(puff_age / (SMOKE_MS * 0.4), 0.0, 1.0))
		var size := 1.4 + spread * 2.4
		var at := Vector3(spread * float(puff[2]), 0.05 + spread * float(puff[1]), spread * float(puff[3]))
		_smoke_mm.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * size), at))
		_smoke_mm.set_instance_color(i, Color(1, 1, 1, SMOKE_PEAK_OPACITY * clampf(puff_age / 250.0, 0.0, 1.0) * (1.0 - puff_t * puff_t)))
	# Power-on: a cool cyan swell as the smoke thins (the aether core waking).
	var power_t := clampf((landed - POWER_ON_START_MS) / POWER_ON_MS, 0.0, 1.0)
	_fade(_power_on, 0.0 if power_t <= 0.0 or power_t >= 1.0 else 0.55 * sin(power_t * PI))


func _touchdown_off() -> void:
	for node: MeshInstance3D in [_flash, _ring, _shockwave, _power_on]:
		_fade(node, 0.0)
	for i in _puffs.size():
		_smoke_mm.set_instance_color(i, Color(1, 1, 1, 0))


static func _ease_out(t: float) -> float:
	return 1.0 - (1.0 - t) * (1.0 - t)


func _fade(node: MeshInstance3D, opacity: float) -> void:
	var material := node.material_override as StandardMaterial3D
	material.albedo_color.a = clampf(opacity, 0.0, 1.0)
	node.visible = opacity > 0.001


## Additive, unlit, no depth write (the web's AdditiveBlending, toneMapped false).
func _material(color: String, texture: Texture2D, billboard := false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.albedo_color = Color(color, 0.0)
	material.albedo_texture = texture
	if billboard:
		material.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		material.billboard_keep_scale = true
	return material


func _attach(mesh: Mesh, material: StandardMaterial3D) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.visible = false
	add_child(node)
	return node


func _cylinder(top: float, bottom: float, height: float, material: StandardMaterial3D) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top
	mesh.bottom_radius = bottom
	mesh.height = height
	mesh.radial_segments = 16
	mesh.rings = 1
	mesh.cap_top = false
	mesh.cap_bottom = false
	return _attach(mesh, material)


## A three.js Sprite: a 1x1 billboard scaled by `size`.
func _sprite(color: String, size: float) -> MeshInstance3D:
	var mesh := QuadMesh.new()
	var node := _attach(mesh, _material(color, _glow, true))
	node.scale = Vector3.ONE * size
	return node


## A flat quad on the ground, `size` across (the web's rotated Plane/RingGeometry).
func _flat(size: float, material: StandardMaterial3D, lift: float) -> MeshInstance3D:
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(size, size)
	var node := _attach(mesh, material)
	node.position.y = lift
	return node


func _build_smoke() -> void:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.vertex_color_use_as_albedo = true
	material.albedo_texture = _smoke
	material.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	material.billboard_keep_scale = true
	var quad := QuadMesh.new()
	quad.material = material
	_smoke_mm.transform_format = MultiMesh.TRANSFORM_3D
	_smoke_mm.use_colors = true
	_smoke_mm.mesh = quad
	_smoke_mm.instance_count = SMOKE_PUFF_COUNT
	for i in SMOKE_PUFF_COUNT:
		var angle := float(i) / SMOKE_PUFF_COUNT * TAU + (randf() - 0.5) * 0.5
		var radius := SMOKE_SPREAD_RADIUS * (0.3 + randf() * 0.7)
		_puffs.append([i * 30.0 + randf() * 60.0, SMOKE_DRIFT_HEIGHT * (0.55 + randf() * 0.6), cos(angle) * radius, sin(angle) * radius])
		_smoke_mm.set_instance_color(i, Color(1, 1, 1, 0))
	var node := MultiMeshInstance3D.new()
	node.multimesh = _smoke_mm
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.custom_aabb = AABB(Vector3(-5, -1, -5), Vector3(10, 6, 10))
	add_child(node)


## The web's canvas textures (makeGlowTexture, makeStreakTexture, makeSmokeTexture), made once.
static func _textures() -> void:
	if _glow != null:
		return
	_glow = _radial([0.0, 0.4, 1.0], [Color(1, 1, 1, 0.95), Color8(255, 190, 110, 140), Color8(255, 140, 60, 0)])
	_smoke = _radial([0.0, 0.5, 1.0], [Color8(176, 160, 142, 242), Color8(160, 146, 130, 140), Color8(150, 138, 124, 0)])
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.22, 0.55, 1.0])
	gradient.colors = PackedColorArray([Color(1, 1, 1, 0.95), Color8(255, 214, 140, 230), Color8(255, 140, 60, 140), Color8(120, 60, 30, 0)])
	var streak := GradientTexture2D.new()
	streak.gradient = gradient
	streak.width = 8
	streak.height = 64
	streak.fill_from = Vector2(0, 0)
	streak.fill_to = Vector2(0, 1)
	_streak = streak


static func _radial(offsets: Array, colors: Array) -> GradientTexture2D:
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array(offsets)
	gradient.colors = PackedColorArray(colors)
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.width = 64
	texture.height = 64
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	return texture


## A solid band from `inner` (fraction of the outer radius) to the rim: RingGeometry.
static func _ring_texture(inner: float) -> Texture2D:
	if _rings.has(inner):
		return _rings[inner]
	var texture := _radial([0.0, inner - 0.01, inner, 0.99, 1.0], [Color(1, 1, 1, 0), Color(1, 1, 1, 0), Color.WHITE, Color.WHITE, Color(1, 1, 1, 0)])
	texture.width = 256
	texture.height = 256
	_rings[inner] = texture
	return texture
