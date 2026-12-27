class_name FxKit
extends Node3D
## Reusable kit for one-shot map effects: pooled glowing parts, shared meshes
## and materials, the web's easing, and a one-shot lifetime loop.
##
## API
## ---
## Setup (once per live game):
##   FxKit.attach(parent: Node3D) -> FxKit      # FxKit.current afterwards
## Playing an effect:
##   kit.play(effect: FxEffect, at: Vector3)    # at = world point (tile centre, ground y)
##     The effect's begin() builds parts under effect.root; update(age_ms, now_ms)
##     runs every frame until effect.duration_ms passes (or it returns false);
##     then finish() runs and every part goes back to the pools. Nothing runs
##     while no effect plays except the fx quality governor's frame clock.
##   kit.live_count() -> int                     # effects playing now
## Parts (inside begin(); all pooled, all start at opacity 0):
##   kit.part(parent, mesh, rgb, blend := ADD, cull := false) -> MeshInstance3D
##       A mesh drawn unshaded in `rgb` (Color or "#rrggbb", sRGB). blend ADD
##       is three.js AdditiveBlending, MIX is NormalBlending. cull = true hides
##       back faces (closed shapes like spheres and boxes); flat shapes and
##       FxKitMeshes' own meshes need it false. Rotations use three.js's XYZ
##       Euler order, so a web `mesh.rotation.x = -PI/2` ports as is.
##   kit.billboard(parent, rgb, texture := GLOW, blend := ADD) -> MeshInstance3D
##       A unit camera-facing quad (three.js Sprite); scale it to size.
##   kit.textured(parent, mesh, rgb, texture, blend := ADD) -> MeshInstance3D
##       Like part() with a texture (STREAK runs white-hot at v = 0 to smoke at v = 1).
##   FxKit.fade(part, opacity)                   # sets opacity (clamped 0..1)
##   FxKit.tint(part, rgb)                       # changes the colour, keeps opacity
## Meshes (shared, cached; three.js geometry shapes and orientation):
##   FxKitMeshes.torus/ring/disc/cylinder/sphere/octahedron/box/plane/cone(...)
## Easing (the web's helpers):
##   FxKit.clamp01(t), FxKit.ease_out(t) = 1-(1-t)^2, FxKit.ease_in(t) = t^2,
##   FxKit.phase(age, start, end) = clamp01((age-start)/(end-start))
## Quality: FxQuality.shared() is fed one frame per rendered frame here;
## particle effects (FxScriptEffect) ask it for density and budget.

enum { ADD, MIX }
enum { NONE, GLOW, STREAK, SOFT }

const SHADER := """
shader_type spatial;
render_mode unshaded, %s, depth_draw_never, %s, shadows_disabled;
instance uniform vec4 fx_color = vec4(1.0, 1.0, 1.0, 0.0);
%s
void vertex() {
%s
}
void fragment() {
	vec3 c = mix(fx_color.rgb / 12.92, pow((fx_color.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, fx_color.rgb));
	vec4 t = %s;
	ALBEDO = c * t.rgb;
	ALPHA = clamp(fx_color.a * t.a, 0.0, 1.0);
}
"""
const BILLBOARD := """
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(vec4(length(MODEL_MATRIX[0].xyz), 0.0, 0.0, 0.0), vec4(0.0, length(MODEL_MATRIX[1].xyz), 0.0, 0.0), vec4(0.0, 0.0, length(MODEL_MATRIX[2].xyz), 0.0), vec4(0.0, 0.0, 0.0, 1.0));
	MODELVIEW_NORMAL_MATRIX = mat3(MODELVIEW_MATRIX);
"""
## Parts kept for reuse once their effect ends.
const POOL_LIMIT := 256

static var current: FxKit
static var _materials := {}
static var _textures := {}

var _effects: Array[FxEffect] = []
var _pool: Array[MeshInstance3D] = []
var _roots: Array[Node3D] = []


static func attach(parent: Node3D) -> FxKit:
	var kit := FxKit.new()
	kit.name = "FxKit"
	# After the camera rig: effects (the camera shake) see this frame's camera.
	kit.process_priority = 100
	parent.add_child(kit)
	current = kit
	return kit


func _exit_tree() -> void:
	if current == self:
		current = null


func live_count() -> int:
	return _effects.size()


## The effects' clock in ms (Time.get_ticks_msec()); the --fx-test hook steps
## its own, a fixed frame at a time, so its pictures show each effect at its
## real ages on a machine too loaded to keep up.
static var clock := Callable()


static func now_ms() -> float:
	return float(Time.get_ticks_msec()) if clock.is_null() else float(clock.call())


func play(effect: FxEffect, at: Vector3) -> FxEffect:
	effect.kit = self
	effect.anchor = at
	effect.started_ms = now_ms()
	effect.root = _roots.pop_back() if not _roots.is_empty() else Node3D.new()
	effect.root.visible = true
	effect.root.position = WorldWrap.near(at)
	add_child(effect.root)
	effect.begin()
	effect.update(0.0, effect.started_ms)
	_effects.append(effect)
	return effect


func _process(_delta: float) -> void:
	var now := now_ms()
	FxQuality.shared().record_frame(now)
	for i in range(_effects.size() - 1, -1, -1):
		var effect := _effects[i]
		var age := now - effect.started_ms
		var going := age < effect.duration_ms
		if going:
			effect.root.position = WorldWrap.near(effect.anchor)
			going = effect.update(age, now)
		if not going:
			_effects.remove_at(i)
			_end(effect)


func _end(effect: FxEffect) -> void:
	effect.finish()
	_release(effect.root)
	effect.root = null


## Hands every pooled part under `node` back and parks `node` for the next effect.
func _release(node: Node3D) -> void:
	for child in node.get_children():
		if child.has_meta("fx_part") and _pool.size() < POOL_LIMIT:
			_release(child as Node3D)
			node.remove_child(child)
			_pool.append(child as MeshInstance3D)
		elif child.has_meta("fx_keep"):
			node.remove_child(child)
		else:
			child.queue_free()
	if node.has_meta("fx_part"):
		return
	remove_child(node)
	node.position = Vector3.ZERO
	node.rotation = Vector3.ZERO
	node.scale = Vector3.ONE
	if _roots.size() < 32:
		_roots.append(node)
	else:
		node.queue_free()


func part(parent: Node3D, mesh: Mesh, rgb: Variant, blend := ADD, cull := false) -> MeshInstance3D:
	return _part(parent, mesh, rgb, material(blend, NONE, false, cull))


func textured(parent: Node3D, mesh: Mesh, rgb: Variant, texture: int, blend := ADD) -> MeshInstance3D:
	return _part(parent, mesh, rgb, material(blend, texture, false, false))


func billboard(parent: Node3D, rgb: Variant, texture := GLOW, blend := ADD) -> MeshInstance3D:
	return _part(parent, FxKitMeshes.plane(1.0, 1.0), rgb, material(blend, texture, true, false))


func _part(parent: Node3D, mesh: Mesh, rgb: Variant, mat: Material) -> MeshInstance3D:
	var mi: MeshInstance3D = _pool.pop_back() if not _pool.is_empty() else MeshInstance3D.new()
	mi.set_meta("fx_part", true)
	mi.mesh = mesh
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.rotation_order = EULER_ORDER_XYZ
	mi.position = Vector3.ZERO
	mi.rotation = Vector3.ZERO
	mi.scale = Vector3.ONE
	mi.visible = true
	var c := _color(rgb)
	mi.set_meta("fx_rgb", c)
	mi.set_instance_shader_parameter("fx_color", Color(c.r, c.g, c.b, 0.0))
	parent.add_child(mi)
	return mi


static func fade(mi: MeshInstance3D, opacity: float) -> void:
	var c: Color = mi.get_meta("fx_rgb", Color.WHITE)
	mi.set_instance_shader_parameter("fx_color", Color(c.r, c.g, c.b, clamp01(opacity)))


static func tint(mi: MeshInstance3D, rgb: Variant) -> void:
	var c := _color(rgb)
	var old: Color = mi.get_instance_shader_parameter("fx_color")
	mi.set_meta("fx_rgb", c)
	mi.set_instance_shader_parameter("fx_color", Color(c.r, c.g, c.b, old.a))


static func _color(rgb: Variant) -> Color:
	if rgb is String:
		return Color(rgb)
	return FxScript.rgb(rgb)


## Shared unshaded material: one per blend / texture / billboard / culling.
static func material(blend: int, texture: int, face_camera: bool, cull: bool) -> ShaderMaterial:
	var key := "%d:%d:%s:%s" % [blend, texture, face_camera, cull]
	if _materials.has(key):
		return _materials[key]
	var shader := Shader.new()
	var sampler := "" if texture == NONE else "uniform sampler2D fx_tex : source_color, filter_linear, repeat_disable;"
	var lookup := "vec4(1.0)" if texture == NONE else "texture(fx_tex, UV)"
	shader.code = SHADER % ["blend_add" if blend == ADD else "blend_mix", "cull_back" if cull else "cull_disabled", sampler, BILLBOARD if face_camera else "", lookup]
	var mat := ShaderMaterial.new()
	mat.shader = shader
	if texture != NONE:
		mat.set_shader_parameter("fx_tex", texture_of(texture))
	_materials[key] = mat
	return mat


## Shared gradient textures: GLOW (the web's radial sprite glow), STREAK
## (white-hot to smoke along v) and SOFT (a plain white radial falloff).
static func texture_of(kind: int) -> Texture2D:
	if _textures.has(kind):
		return _textures[kind]
	var gradient := Gradient.new()
	var tex := GradientTexture2D.new()
	tex.width = 64
	tex.height = 64
	if kind == STREAK:
		gradient.offsets = PackedFloat32Array([0.0, 0.22, 0.55, 1.0])
		gradient.colors = PackedColorArray([Color(1, 1, 1, 0.95), Color8(255, 214, 140, 230), Color8(255, 140, 60, 140), Color8(120, 60, 30, 0)])
		tex.width = 8
		tex.fill_from = Vector2(0.5, 0.0)
		tex.fill_to = Vector2(0.5, 1.0)
	else:
		tex.fill = GradientTexture2D.FILL_RADIAL
		tex.fill_from = Vector2(0.5, 0.5)
		tex.fill_to = Vector2(1.0, 0.5)
		if kind == GLOW:
			gradient.offsets = PackedFloat32Array([0.0, 0.4, 1.0])
			gradient.colors = PackedColorArray([Color(1, 1, 1, 0.95), Color8(255, 190, 110, 140), Color8(255, 140, 60, 0)])
		else:
			gradient.offsets = PackedFloat32Array([0.0, 1.0])
			gradient.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0)])
	tex.gradient = gradient
	_textures[kind] = tex
	return tex


static func clamp01(t: float) -> float:
	return clampf(t, 0.0, 1.0)


static func ease_out(t: float) -> float:
	return 1.0 - (1.0 - t) * (1.0 - t)


static func ease_in(t: float) -> float:
	return t * t


## Progress through [start, end] at `age`, clamped 0..1.
static func phase(age: float, start: float, end: float) -> float:
	return clampf((age - start) / (end - start), 0.0, 1.0)
