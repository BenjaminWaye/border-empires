class_name FxScriptEffect
extends FxEffect
## Plays one fx recipe (fx_recipe_*.gd) on the map, like the web's
## client-map-3d-fx-script-layer/: the particle sim as three MultiMeshes (lit
## tumbling rock chunks for debris, additive glowing billboards for fire and
## sparks over a darker underlay that keeps their hue on bright ground, and
## alpha-blended billboards for smoke) and the ground marks as flat additive
## rings and flash discs over the same kind of underlay. Density follows
## FxScript.density_for() and the particle budget FxQuality.fit_to_budget().
##
##   kit.play(FxScriptEffect.new(Callable(FxRecipeAetherLance, "aether_lance_fx")), at)

## At most this many scripts play at once; the oldest makes room.
const MAX_ENTRIES := 16
const PARTICLE_CAPACITY := 1500
const END_PADDING_MS := 100.0
## Glow particles below this radius (tiles) are sparks: no underlay, white core.
const SPARK_RADIUS := 0.07
const LARGE_RADIUS := 0.2
const UNDERLAY_OPACITY := 0.8
const UNDERLAY_SHADE := 0.55
const UNDERLAY_SATURATION := 1.5
const CHROMA_MIN := 0.08
const CHROMA_FULL := 0.35
const HUE_CORE := 0.75

const PARTICLE_SHADER := """
shader_type spatial;
render_mode unshaded, %s, depth_draw_never, cull_disabled, shadows_disabled;
uniform float core = 0.0;
varying vec3 v_color;
varying float v_alpha;
varying float v_radius;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float fx_max(vec3 c) { return max(c.r, max(c.g, c.b)); }
void vertex() {
	v_color = COLOR.rgb;
	v_alpha = INSTANCE_CUSTOM.r;
	float radius = length(MODEL_MATRIX[0].xyz);
	v_radius = radius;
	vec4 center = MODELVIEW_MATRIX * vec4(0.0, 0.0, 0.0, 1.0);
	center.xy += VERTEX.xy * 2.0 * radius;
	POSITION = PROJECTION_MATRIX * center;
}
void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float d = dot(p, p);
	if (d >= 1.0) discard;
	float large = smoothstep(%f, %f, v_radius);
%s
}
"""
const GLOW_FRAGMENT := """
	float falloff = (1.0 - d) * (1.0 - d);
	vec3 hot = v_color / max(fx_max(v_color), 0.001);
	vec3 core_c = mix(vec3(1.0), hot, %f * large);
	vec3 c = mix(v_color, core_c, core * (1.0 - d) * (1.0 - d) * (1.0 - d));
	ALBEDO = lin(c);
	ALPHA = clamp(v_alpha * falloff, 0.0, 1.0);
"""
const UNDERLAY_FRAGMENT := """
	vec3 s = v_color;
	float m = fx_max(s);
	if (m <= 0.0) discard;
	float chroma = (m - min(s.r, min(s.g, s.b))) / m;
	float weight = smoothstep(%f, %f, chroma) * large;
	if (weight <= 0.0) discard;
	vec3 shade = clamp(1.0 - (1.0 - s / m) * %f, 0.0, 1.0) * %f;
	ALBEDO = lin(shade);
	ALPHA = clamp(clamp(v_alpha, 0.0, 1.0) * (1.0 - d) * %f * weight, 0.0, 1.0);
"""

static var _playing: Array[FxScriptEffect] = []
static var _untrack := Callable()
static var _materials := {}
## family -> pooled MultiMeshInstance3D nodes.
static var _pool := {"debris": [], "smoke": [], "glow": []}

var script_fn: Callable
var rand := RandomNumberGenerator.new()
var sim := FxParticleSim.new(PARTICLE_CAPACITY)
var marks: Array = []
var last_step_ms := 0.0
var _meshes := {}
## [mark, glow part, underlay part or null]
var _mark_parts: Array = []


func _init(script: Callable, seed_value := -1) -> void:
	script_fn = script
	if seed_value >= 0:
		rand.seed = seed_value
	else:
		rand.randomize()


func begin() -> void:
	if _untrack.is_null():
		_untrack = FxQuality.shared().track_particles(FxScriptEffect.fresh_particles)
	while _playing.size() >= MAX_ENTRIES:
		var oldest: FxScriptEffect = _playing.pop_front()
		oldest.duration_ms = 0.0
	var now := started_ms
	var density := FxScript.density_for(_playing.size())
	var result: Variant = FxQuality.shared().fit_to_budget(sim, now, density, func(scale: float) -> Array:
		return script_fn.call(sim, rand, scale))
	marks = result if result is Array else []
	duration_ms = FxScript.duration_sec(sim, marks) * 1000.0 + END_PADDING_MS
	last_step_ms = now
	_build_marks()
	var counts := {"debris": 0, "smoke": 0, "glow": 0}
	for p: FxParticleSim.Particle in sim.live:
		counts[_family(p.kind)] += 1
	for family: String in counts:
		if counts[family] > 0:
			_meshes[family] = _take_mesh(family, counts[family])
	_playing.append(self)


## Live particles of scripts stepped within the governor's stale window (freshParticleCount).
static func fresh_particles(now_ms: float) -> int:
	var total := 0
	for effect: FxScriptEffect in _playing:
		if absf(now_ms - effect.last_step_ms) <= FxQuality.STALE_SOURCE_MS:
			total += effect.sim.count()
	return total


func update(age_ms: float, now_ms: float) -> bool:
	if duration_ms <= 0.0:
		return false
	root.position.y += 0.02
	if now_ms > last_step_ms:
		sim.step((now_ms - last_step_ms) / 1000.0)
		last_step_ms = now_ms
	_sync_particles()
	var age_sec := age_ms / 1000.0
	for entry: Array in _mark_parts:
		var mark: Dictionary = entry[0]
		var glow: MeshInstance3D = entry[1]
		var frame := FxScript.mark_frame(mark, age_sec)
		glow.visible = not frame.is_empty()
		if frame.is_empty():
			continue
		glow.scale = Vector3.ONE * maxf(0.001, frame[1])
		FxKit.fade(glow, frame[2])
		if entry[2] != null:
			FxKit.fade(entry[2], underlay_opacity(FxScript.rgb(mark["color"]), frame[2]))
	return true


func finish() -> void:
	_playing.erase(self)
	for family: String in _meshes:
		var node: MultiMeshInstance3D = _meshes[family]
		node.get_parent().remove_child(node)
		node.multimesh.visible_instance_count = 0
		(_pool[family] as Array).append(node)
	_meshes.clear()


func _build_marks() -> void:
	var index := 0
	for mark: Dictionary in marks:
		var radius := float(mark.get("radius", 0.0))
		var mesh: Mesh
		if String(mark.get("kind", "")) == "ring":
			mesh = FxKitMeshes.ring(maxf(0.0, 1.0 - float(mark["width"]) / radius), 1.0, 128) if mark.get("width") != null and radius > 0.0 else FxKitMeshes.ring(0.86, 1.0, 48)
		else:
			mesh = FxKitMeshes.disc(1.0, 32)
		var color := FxScript.rgb(mark.get("color", Color.WHITE))
		var glow := kit.part(root, mesh, color)
		glow.rotation.x = -PI / 2.0
		# Stagger heights a hair so overlapping marks don't z-fight.
		glow.position = Vector3(float(mark.get("x", 0.0)), 0.004 + index * 0.0005, float(mark.get("z", 0.0)))
		glow.visible = false
		var underlay: MeshInstance3D = null
		if underlay_opacity(color, 1.0) > 0.0:
			underlay = kit.part(glow, mesh, underlay_rgb(color), FxKit.MIX)
			underlay.position.z = -0.002
		_mark_parts.append([mark, glow, underlay])
		index += 1


func _sync_particles() -> void:
	var at := {"debris": 0, "smoke": 0, "glow": 0}
	var axis := Vector3(0.6, 0.3, 0.74).normalized()
	for p: FxParticleSim.Particle in sim.live:
		if p.delay > 0.0:
			continue
		var family := _family(p.kind)
		var node: MultiMeshInstance3D = _meshes.get(family)
		if node == null:
			continue
		var mm := node.multimesh
		var i: int = at[family]
		if i >= mm.instance_count:
			continue
		var look := FxParticleSim.visual(p)
		var radius: float = look[0]
		var opacity: float = look[1]
		var basis: Basis
		if family == "debris":
			# Chunks shrink away instead of fading: they are opaque, lit rock.
			basis = Basis(axis, p.rotation).scaled(Vector3.ONE * maxf(0.0001, radius * sqrt(maxf(0.0, opacity))))
		else:
			basis = Basis().scaled(Vector3.ONE * maxf(0.0001, radius))
		mm.set_instance_transform(i, Transform3D(basis, Vector3(p.x, p.y, p.z)))
		mm.set_instance_color(i, look[2])
		if family != "debris":
			mm.set_instance_custom_data(i, Color(opacity, 0, 0, 0))
		at[family] = i + 1
	for family: String in _meshes:
		(_meshes[family] as MultiMeshInstance3D).multimesh.visible_instance_count = at[family]


static func _family(kind: String) -> String:
	return "debris" if kind == "debris" else ("smoke" if kind == "smoke" else "glow")


func _take_mesh(family: String, capacity: int) -> MultiMeshInstance3D:
	var pool: Array = _pool[family]
	var node: MultiMeshInstance3D = pool.pop_back() if not pool.is_empty() else null
	if node == null:
		node = MultiMeshInstance3D.new()
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.use_custom_data = family != "debris"
		mm.mesh = FxKitMeshes.dodecahedron(1.0) if family == "debris" else FxKitMeshes.plane(1.0, 1.0)
		node.multimesh = mm
		node.material_override = _material(family)
		# Particles fly well past the tile: never cull the burst by its first frame's box.
		node.custom_aabb = AABB(Vector3(-40, -5, -40), Vector3(80, 60, 80))
	if node.multimesh.instance_count < capacity:
		node.multimesh.instance_count = capacity
	node.multimesh.visible_instance_count = 0
	root.add_child(node)
	return node


static func _material(family: String) -> Material:
	if _materials.has(family):
		return _materials[family]
	var mat: Material
	if family == "debris":
		var lit := StandardMaterial3D.new()
		lit.vertex_color_use_as_albedo = true
		lit.vertex_color_is_srgb = true
		lit.roughness = 0.92
		lit.metallic = 0.0
		mat = lit
	elif family == "smoke":
		mat = _shader_material("blend_mix", GLOW_FRAGMENT % HUE_CORE, 0.0, 1)
	else:
		var glow := _shader_material("blend_add", GLOW_FRAGMENT % HUE_CORE, 0.3, 3)
		var underlay := _shader_material("blend_mix", UNDERLAY_FRAGMENT % [CHROMA_MIN, CHROMA_FULL, UNDERLAY_SATURATION, UNDERLAY_SHADE, UNDERLAY_OPACITY], 0.0, 2)
		# The underlay draws first, the glow over it (two passes over the same instances).
		underlay.next_pass = glow
		mat = underlay
	_materials[family] = mat
	return mat


static func _shader_material(blend: String, fragment: String, core: float, priority: int) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = PARTICLE_SHADER % [blend, SPARK_RADIUS, LARGE_RADIUS, fragment]
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("core", core)
	mat.render_priority = priority
	return mat


## The darker, saturated shade drawn under a glow of colour `c` (fxUnderlayRgb).
static func underlay_rgb(c: Color) -> Color:
	var m := maxf(c.r, maxf(c.g, c.b))
	if m <= 0.0:
		return Color.BLACK
	var sat := func(v: float) -> float: return clampf(1.0 - (1.0 - v / m) * UNDERLAY_SATURATION, 0.0, 1.0) * UNDERLAY_SHADE
	return Color(sat.call(c.r), sat.call(c.g), sat.call(c.b))


## Underlay opacity for a glow of colour `c` at `opacity`; 0 for neutral colours (fxUnderlayOpacity).
static func underlay_opacity(c: Color, opacity: float) -> float:
	var m := maxf(c.r, maxf(c.g, c.b))
	var chroma := 0.0 if m <= 0.0 else (m - minf(c.r, minf(c.g, c.b))) / m
	return UNDERLAY_OPACITY * smoothstep(CHROMA_MIN, CHROMA_FULL, chroma) * clampf(opacity, 0.0, 1.0)
