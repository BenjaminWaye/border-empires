class_name OrdersMapKit
extends RefCounted
## Procedural map markers for orders, built the way the web client's true-3D
## map builds them (sizes in tile units, colours as the web uses them):
## the muster standard (client-map-3d-muster-banner/muster-banner-geometry.ts,
## town-mesh-builder.ts TOWN_COLORS), its progress badge
## (client-muster-flag-badge.ts drawMusterProgressBadge), the waypoint / march
## flag (client-map-3d-waypoint-flag.ts), the incoming-attack X
## (client-map-3d-attack-overlay.ts), the frontier claim plate
## (client-claim-stripes.ts) and the settle tint and frame
## (client-map-3d-settle-overlay.ts).

const STONE_DARK := Color("5d6066")
const BRASS := Color("c9a05a")
const BRASS_DARK := Color("8b6c3d")
const IRON := Color("3a3e46")
const PLINTH_R := 0.27
const PLINTH_TIER_Y := 0.05
const PLINTH_TOP_Y := 0.1
const POLE_R := 0.016
const CROSSBAR_Y := 0.98
const CLOTH_W := 0.3
const CLOTH_H := 0.56
const CLOTH_TAIL := 0.16
const BADGE_SIZE := 0.42
const BADGE_Y := 1.32
const BADGE_RING := {"attack": Color("d9ad52"), "capacity": Color("7fb8a4")}
const WAYPOINT_POLE := Color("2d2d3c")
const WAYPOINT_SPIKE := Color("4a4a5c")
const WAYPOINT_POLE_H := 0.62
const WAYPOINT_SPIKE_H := 0.11

const CLOTH_SHADER := """
shader_type spatial;
render_mode cull_disabled;
uniform vec4 tint : source_color = vec4(1.0);
uniform float seed = 0.0;
uniform float wind = 1.0;
void vertex() {
	float u = UV.x;
	float hang = 1.0 - UV.y;
	float wave = sin(TIME * 2.2 * wind + hang * 5.0 + seed * 6.28) * 0.018 + sin(TIME * 3.1 * wind + u * 4.0 + seed) * 0.008;
	VERTEX.z += wave * (0.3 + hang);
}
void fragment() {
	ALBEDO = tint.rgb;
	ROUGHNESS = 0.8;
}
"""

const BADGE_SHADER := """
shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, shadows_disabled;
uniform vec4 ring_color : source_color = vec4(0.85, 0.68, 0.32, 1.0);
uniform float ratio = 0.0;
void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(vec4(length(MODEL_MATRIX[0].xyz), 0.0, 0.0, 0.0), vec4(0.0, length(MODEL_MATRIX[1].xyz), 0.0, 0.0), vec4(0.0, 0.0, length(MODEL_MATRIX[2].xyz), 0.0), vec4(0.0, 0.0, 0.0, 1.0));
}
void fragment() {
	// Canvas 128 px: disc centre (64, 51.2), radius 46.08 (drawMusterProgressBadge).
	vec2 p = vec2(UV.x * 128.0, UV.y * 128.0);
	vec2 c = vec2(64.0, 51.2);
	float r = 46.08;
	float rim = r * 0.1;
	float d = length(p - c);
	vec4 col = vec4(0.0);
	// Pointer under the disc.
	float py = (p.y - (c.y + r * 0.85)) / (r * 0.6);
	if (py >= 0.0 && py <= 1.0 && abs(p.x - c.x) <= r * 0.32 * (1.0 - py)) col = vec4(0.541, 0.38, 0.122, 1.0);
	if (d <= r) col = vec4(0.078, 0.063, 0.039, 0.94);
	if (d <= r && d >= r - rim) col = vec4(0.541, 0.38, 0.122, 1.0);
	float rr = r * 0.72;
	float rw = r * 0.18 * 0.5;
	if (abs(d - rr) <= rw) {
		col = mix(col, vec4(0.957, 0.875, 0.651, 1.0), 0.14);
		float a = atan(p.x - c.x, -(p.y - c.y));
		if (a < 0.0) a += 6.2831853;
		if (ratio > 0.0 && a <= 6.2831853 * min(ratio, 1.0)) col = ring_color;
	}
	ALBEDO = col.rgb;
	ALPHA = col.a;
}
"""

static var _disc: Shader
static var _cloth_shader: Shader
static var _badge_shader: Shader
static var _materials := {}


static func material(color: Color, metal := 0.0, rough := 0.6, glow := 0.0, glow_color := Color.BLACK) -> StandardMaterial3D:
	var key := "%s|%s|%s|%s|%s" % [color.to_html(), metal, rough, glow, glow_color.to_html()]
	if _materials.has(key):
		return _materials[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.metallic = metal
	mat.roughness = rough
	if glow > 0.0:
		mat.emission_enabled = true
		mat.emission = glow_color if glow_color != Color.BLACK else color
		mat.emission_energy_multiplier = glow
	if color.a < 1.0:
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_materials[key] = mat
	return mat


## An unshaded, see-through material; `additive` for the Aether glows.
static func glow_material(color: Color, additive := false, no_depth := false) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = color
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.no_depth_test = no_depth
	if additive:
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	return mat


static func part(parent: Node3D, mesh: Mesh, mat: Material, at: Vector3, rot := Vector3.ZERO) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = mat
	node.position = at
	node.rotation = rot
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)
	return node


## A cylinder standing on `y` (the web's builder takes the base height).
static func cylinder(parent: Node3D, x: float, y: float, z: float, top: float, bottom: float, h: float, mat: Material, sides := 8) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top
	mesh.bottom_radius = bottom
	mesh.height = maxf(h, 0.002)
	mesh.radial_segments = sides
	mesh.rings = 1
	return part(parent, mesh, mat, Vector3(x, y + h * 0.5, z))


static func box(parent: Node3D, at: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return part(parent, mesh, mat, at)


static func ball(parent: Node3D, at: Vector3, radius: float, mat: Material) -> MeshInstance3D:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 8
	mesh.rings = 4
	return part(parent, mesh, mat, at)


static func cone(parent: Node3D, at: Vector3, radius: float, h: float, mat: Material, sides := 6) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0
	mesh.bottom_radius = radius
	mesh.height = h
	mesh.radial_segments = sides
	mesh.rings = 1
	return part(parent, mesh, mat, at)


## The muster standard: octagonal plinth, iron pole, brass crossbar and a
## cloth in the owner's colour. Child 0 is the cloth; tinted enamel parts
## are in the "tint" group of nodes returned by `tint_banner`.
static func muster_banner(seed: float) -> Node3D:
	var root := Node3D.new()
	if _cloth_shader == null:
		_cloth_shader = Shader.new()
		_cloth_shader.code = CLOTH_SHADER
	var cloth := MeshInstance3D.new()
	cloth.mesh = _cloth_mesh()
	var cloth_mat := ShaderMaterial.new()
	cloth_mat.shader = _cloth_shader
	cloth_mat.set_shader_parameter("seed", seed)
	cloth.material_override = cloth_mat
	cloth.position.z = POLE_R + 0.006
	root.add_child(cloth)
	var enamel := StandardMaterial3D.new()
	enamel.roughness = 0.4
	enamel.metallic = 0.1
	root.set_meta("enamel", enamel)
	var r := PLINTH_R
	var brass := material(BRASS, 0.7, 0.45)
	var brass_dark := material(BRASS_DARK, 0.7, 0.45)
	var stone := material(STONE_DARK, 0.0, 0.22)
	cylinder(root, 0, 0, 0, r * 1.025, r * 1.025, 0.032, enamel)
	cylinder(root, 0, 0.032, 0, r * 1.035, r * 1.035, 0.01, brass)
	cylinder(root, 0, 0.042, 0, r * 0.93, r, PLINTH_TIER_Y - 0.042, stone)
	for k in 8:
		var angle := k * PI / 4.0 + PI / 8.0
		cylinder(root, sin(angle) * r * 1.03, -0.004, cos(angle) * r * 1.03, 0.009, 0.009, 0.04, brass, 6)
	var tier := r * 0.62
	cylinder(root, 0, PLINTH_TIER_Y, 0, tier, tier * 1.04, PLINTH_TOP_Y - PLINTH_TIER_Y - 0.014, stone)
	cylinder(root, 0, PLINTH_TOP_Y - 0.014, 0, tier * 0.9, tier, 0.014, stone)
	cylinder(root, 0, PLINTH_TOP_Y - 0.02, 0, tier * 1.02, tier * 1.02, 0.008, brass)
	for k in 4:
		var angle := PI / 4.0 + k * PI / 2.0
		ball(root, Vector3(cos(angle) * tier * 0.68, PLINTH_TOP_Y + 0.012, sin(angle) * tier * 0.68), 0.013, enamel)
	cylinder(root, 0, PLINTH_TOP_Y, 0, 0.062, 0.076, 0.026, stone)
	cylinder(root, 0, PLINTH_TOP_Y + 0.026, 0, 0.052, 0.058, 0.006, brass)
	var pole_base := PLINTH_TOP_Y + 0.046
	cylinder(root, 0, PLINTH_TOP_Y + 0.032, 0, 0.03, 0.044, 0.02, brass_dark, 12)
	cylinder(root, 0, pole_base, 0, POLE_R * 0.85, POLE_R, CROSSBAR_Y - pole_base + 0.02, material(IRON, 0.7, 0.45), 10)
	cylinder(root, 0, pole_base, 0, POLE_R * 1.6, POLE_R * 1.9, 0.03, brass, 10)
	ball(root, Vector3(0, 0.27, 0), 0.024, brass)
	var bar := CLOTH_W + 0.05
	box(root, Vector3(0, CROSSBAR_Y - 0.012, 0), Vector3(bar, 0.024, 0.032), brass_dark)
	box(root, Vector3(0, CROSSBAR_Y + 0.012, 0), Vector3(bar * 0.92, 0.008, 0.05), brass)
	for side: int in [-1, 1]:
		var end_x := side * (bar / 2.0 + 0.008)
		ball(root, Vector3(end_x, CROSSBAR_Y, 0), 0.016, brass)
		cylinder(root, end_x - side * 0.004, CROSSBAR_Y - 0.085, 0.02, 0.003, 0.003, 0.071, brass_dark, 4)
		cylinder(root, end_x - side * 0.004, CROSSBAR_Y - 0.133, 0.02, 0.006, 0.013, 0.042, enamel)
	cylinder(root, 0, CROSSBAR_Y + 0.064, 0, 0.012, 0.014, 0.02, brass_dark)
	cone(root, Vector3(0, CROSSBAR_Y + 0.126, 0), 0.012, 0.06, brass, 8)
	return root


static func tint_banner(banner: Node3D, color: Color, advance: bool) -> void:
	var shown := color.lerp(Color.WHITE, 0.3) if advance else color
	var cloth := banner.get_child(0) as MeshInstance3D
	var mat: ShaderMaterial = cloth.material_override
	mat.set_shader_parameter("tint", shown)
	mat.set_shader_parameter("wind", 1.6 if advance else 1.0)
	(banner.get_meta("enamel") as StandardMaterial3D).albedo_color = shown


## The banner cloth: a 0.3 x 0.56 grid hanging from the crossbar whose middle
## column hangs longest (bannerRestPoint).
static func _cloth_mesh() -> ArrayMesh:
	var columns := 9
	var rows := 12
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var top := CROSSBAR_Y - 0.012
	for j in rows:
		for i in columns - 1:
			var quad: Array[Vector2] = [Vector2(i, j), Vector2(i + 1, j), Vector2(i + 1, j + 1), Vector2(i, j), Vector2(i + 1, j + 1), Vector2(i, j + 1)]
			for q: Vector2 in quad:
				var u := q.x / float(columns - 1)
				var v := q.y / float(rows)
				var length := CLOTH_H * (1.0 - CLOTH_TAIL * absf(2.0 * u - 1.0))
				st.set_uv(Vector2(u, v))
				st.set_normal(Vector3(0, 0, 1))
				st.add_vertex(Vector3((u - 0.5) * CLOTH_W, top - v * length, 0.0))
	return st.commit()


## The fill badge floating over an own flag: dark disc, brass rim and
## pointer, a ring that fills (brass for an attack, verdigris for capacity).
static func badge() -> Node3D:
	if _badge_shader == null:
		_badge_shader = Shader.new()
		_badge_shader.code = BADGE_SHADER
	var root := Node3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(BADGE_SIZE, BADGE_SIZE)
	var disc := MeshInstance3D.new()
	disc.mesh = quad
	var mat := ShaderMaterial.new()
	mat.shader = _badge_shader
	mat.render_priority = 2
	disc.material_override = mat
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(disc)
	var text := Label3D.new()
	text.font = HudKit.mono_bold_font
	text.font_size = 30
	text.pixel_size = BADGE_SIZE / 128.0
	text.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	text.no_depth_test = true
	text.render_priority = 3
	text.modulate = Color("f2e8d3")
	text.outline_size = 0
	text.position.y = BADGE_SIZE * (0.5 - 51.2 / 128.0 - 0.04 * 0.36)
	root.add_child(text)
	return root


static func set_badge(badge_node: Node3D, ratio: float, kind: String) -> void:
	var mat: ShaderMaterial = (badge_node.get_child(0) as MeshInstance3D).material_override
	mat.set_shader_parameter("ratio", ratio)
	mat.set_shader_parameter("ring_color", BADGE_RING.get(kind, BADGE_RING["attack"]))
	var text := badge_node.get_child(1) as Label3D
	var label := "%d%%" % clampi(int(floor(ratio * 100.0)), 0, 100)
	text.text = label
	text.font_size = 26 if label.length() > 3 else 30


## The waypoint flag (also the march-target marker): glow ring, dark pole and
## spike, a triangular pennant; children: 0 glow, 1 pole, 2 spike, 3 pennant.
static func waypoint_flag() -> Node3D:
	var root := Node3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.22
	torus.outer_radius = 0.26
	torus.rings = 16
	torus.ring_segments = 4
	part(root, torus, glow_material(Color(1, 1, 1, 0.7), false, true), Vector3(0, 0.01, 0))
	var pole := CylinderMesh.new()
	pole.top_radius = 0.02
	pole.bottom_radius = 0.026
	pole.height = WAYPOINT_POLE_H
	pole.radial_segments = 8
	part(root, pole, glow_material(Color(WAYPOINT_POLE, 0.95), false, true), Vector3(0, WAYPOINT_POLE_H * 0.5, 0))
	var spike := CylinderMesh.new()
	spike.top_radius = 0.0
	spike.bottom_radius = 0.026
	spike.height = WAYPOINT_SPIKE_H
	spike.radial_segments = 4
	part(root, spike, glow_material(Color(WAYPOINT_SPIKE, 0.95), false, true), Vector3(0, WAYPOINT_POLE_H + WAYPOINT_SPIKE_H * 0.5, 0))
	var pennant := ArrayMesh.new()
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = PackedVector3Array([Vector3(0, 0.085, 0), Vector3(0.3, 0, 0), Vector3(0, -0.085, 0)])
	pennant.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	part(root, pennant, glow_material(Color(1, 1, 1, 0.97), false, true), Vector3(0, WAYPOINT_POLE_H - 0.17 * 0.35, 0))
	for child: Node in root.get_children():
		(child as GeometryInstance3D).sorting_offset = 1.0
	return root


static func tint_waypoint(flag: Node3D, banner: Color, glow: Color, opacity: float, halted: bool) -> void:
	var tints := [Color(glow, (0.9 if halted else 0.7) * opacity), Color(WAYPOINT_POLE, 0.95 * opacity), Color(WAYPOINT_SPIKE, 0.95 * opacity), Color(banner, 0.97 * opacity)]
	for i in 4:
		((flag.get_child(i) as MeshInstance3D).material_override as StandardMaterial3D).albedo_color = tints[i]


## The queue number over a waiting waypoint: a grey disc with the number.
static func queue_badge(flag: Node3D, n: int) -> void:
	var text: Label3D = flag.get_node_or_null("Queue")
	if n <= 0:
		if text != null:
			text.queue_free()
		return
	if text == null:
		text = Label3D.new()
		text.name = "Queue"
		text.font = HudKit.mono_bold_font
		text.font_size = 32
		text.pixel_size = 0.26 / 64.0
		text.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		text.no_depth_test = true
		text.modulate = Color("f3f4f6")
		text.outline_size = 0
		text.render_priority = 3
		text.position.y = WAYPOINT_POLE_H + WAYPOINT_SPIKE_H + 0.14
		flag.add_child(text)
		# The grey disc behind the number (drawQueueBadgeTexture: radius 28 of 64).
		var quad := QuadMesh.new()
		quad.size = Vector2.ONE * 0.26 * 28.0 / 32.0
		var disc := MeshInstance3D.new()
		disc.mesh = quad
		var mat := ShaderMaterial.new()
		mat.shader = _disc_shader()
		mat.render_priority = 2
		disc.material_override = mat
		disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		text.add_child(disc)
	text.text = str(n)


static func _disc_shader() -> Shader:
	if _disc == null:
		_disc = Shader.new()
		_disc.code = BADGE_SHADER.get_slice("void fragment()", 0) + "void fragment() {\n\tALBEDO = vec3(0.294, 0.333, 0.388);\n\tALPHA = step(length(UV - 0.5), 0.5);\n}\n"
	return _disc


## The incoming-attack marker: a red plate with a red X of two bars above it.
static func attack_x() -> Node3D:
	var root := Node3D.new()
	var plate := PlaneMesh.new()
	plate.size = Vector2(0.92, 0.92)
	part(root, plate, glow_material(Color(Color("ff3838"), 0.36)), Vector3(0, 0.024, 0))
	var bar := BoxMesh.new()
	bar.size = Vector3(0.78, 0.05, 0.07)
	var bar_mat := glow_material(Color(Color("ff5555"), 0.92))
	part(root, bar, bar_mat, Vector3(0, 0.06, 0), Vector3(0, PI * 0.25, 0))
	part(root, bar, bar_mat, Vector3(0, 0.06, 0), Vector3(0, -PI * 0.25, 0))
	return root


static func pulse_attack_x(marker: Node3D, left_ms: float, now_ms: float) -> void:
	var period := 220.0 if left_ms < 1500.0 else 540.0
	var pulse := 0.5 + 0.5 * sin(fmod(now_ms, period) / period * TAU)
	((marker.get_child(0) as MeshInstance3D).material_override as StandardMaterial3D).albedo_color.a = 0.22 + pulse * 0.32
	((marker.get_child(1) as MeshInstance3D).material_override as StandardMaterial3D).albedo_color.a = 0.7 + pulse * 0.28


## The settle marker: an owner-colour tint growing west to east under a
## pale gold frame of four bars.
static func settle_marker() -> Node3D:
	var root := Node3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(0.94, 0.94)
	part(root, plane, glow_material(Color(1, 1, 1, 0.55)), Vector3(0, 0.014, 0))
	var frame := StandardMaterial3D.new()
	frame.albedo_color = Color(Color("fff1b9"), 0.78)
	frame.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	frame.emission_enabled = true
	frame.emission = Color("fff1b9")
	frame.emission_energy_multiplier = 0.45
	var half := 0.47 - 0.02
	for side: Vector3 in [Vector3(0, 0, -half), Vector3(0, 0, half), Vector3(half, 0, 0), Vector3(-half, 0, 0)]:
		var bar := BoxMesh.new()
		bar.size = Vector3(0.92, 0.012, 0.04) if side.x == 0.0 else Vector3(0.04, 0.012, 0.92)
		part(root, bar, frame, side + Vector3(0, 0.017, 0))
	return root


static func fill_settle(marker: Node3D, color: Color, fill: float) -> void:
	var tint := marker.get_child(0) as MeshInstance3D
	(tint.material_override as StandardMaterial3D).albedo_color = Color(color, 0.55)
	tint.scale.x = fill
	tint.position.x = -0.47 + 0.47 * fill
