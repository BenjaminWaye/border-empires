class_name OrdersMapAether
extends RefCounted
## Aether walls and Aether bridges, built the way the web
## client's true-3D map builds them: wall pylons and the bolt between them
## (client-map-3d-aether-wall-pylon-overlay.ts, -arc-overlay.ts), bridge-end
## pylons (client-map-3d-aether-bridge-pylon-overlay.ts).

const STEEL := Color("8496ad")
const STEEL_DARK := Color("4a5668")
const CRYSTAL_CORE := Color("bdeeff")
const WALL_AURA := Color("7fd6ff")
const ARC := Color("d8fbff")
const BRASS := Color("c2954a")
const COPPER := Color("b5673a")
const DARK_IRON := Color("2e2a26")
const AETHER_CORE := Color("bdf3ff")
const BRIDGE_AURA := Color("9fe6ff")
const SHAFT_H := 0.46
const TOWER_H := 0.5

const AURA_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec4 tint : source_color = vec4(1.0);
void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(vec4(length(MODEL_MATRIX[0].xyz), 0.0, 0.0, 0.0), vec4(0.0, length(MODEL_MATRIX[1].xyz), 0.0, 0.0), vec4(0.0, 0.0, length(MODEL_MATRIX[2].xyz), 0.0), vec4(0.0, 0.0, 0.0, 1.0));
}
void fragment() {
	float d = length(UV - 0.5) * 2.0;
	float a = d < 0.45 ? mix(0.75, 0.28, d / 0.45) : mix(0.28, 0.0, clamp((d - 0.45) / 0.55, 0.0, 1.0));
	ALBEDO = tint.rgb;
	ALPHA = a * tint.a;
}
"""

static var _aura_shader: Shader
static var _bolts: Array[ArrayMesh] = []


## A soft round glow that always faces the camera (the web's aura sprite).
static func aura(parent: Node3D, color: Color, opacity: float, size: float, y: float) -> MeshInstance3D:
	if _aura_shader == null:
		_aura_shader = Shader.new()
		_aura_shader.code = AURA_SHADER
	var quad := QuadMesh.new()
	quad.size = Vector2.ONE
	var mat := ShaderMaterial.new()
	mat.shader = _aura_shader
	mat.set_shader_parameter("tint", Color(color, opacity))
	var node := OrdersMapKit.part(parent, quad, mat, Vector3(0, y, 0))
	node.scale = Vector3.ONE * size
	node.name = "Aura"
	return node


## A wall pylon: three splayed dark legs with steel feet, a crystal shaft of
## two four-sided cones and a pale blue aura.
static func wall_pylon() -> Node3D:
	var root := Node3D.new()
	var dark := OrdersMapKit.material(STEEL_DARK, 0.35, 0.6)
	var steel := OrdersMapKit.material(STEEL, 0.4, 0.5)
	for i in 3:
		var angle := i / 3.0 * TAU
		var leg := OrdersMapKit.cylinder(root, cos(angle) * 0.15, 0.0, sin(angle) * 0.15, 0.012, 0.02, 0.16, dark, 5)
		leg.rotation = Vector3(cos(angle) * 0.5, 0, -sin(angle) * 0.5)
		OrdersMapKit.cone(root, Vector3(cos(angle) * 0.21, 0.02, sin(angle) * 0.21), 0.03, 0.05, steel, 5)
	var crystal := OrdersMapKit.glow_material(Color(CRYSTAL_CORE, 0.55), true)
	var lower := OrdersMapKit.cone(root, Vector3(0, 0.16 + SHAFT_H * 0.2, 0), 0.06, SHAFT_H * 0.4, crystal, 4)
	lower.name = "Shaft"
	OrdersMapKit.cone(root, Vector3(0, 0.16 + SHAFT_H * 0.4 + SHAFT_H * 0.3, 0), 0.06, SHAFT_H * 0.6, crystal, 4)
	aura(root, WALL_AURA, 0.55, 0.5, 0.16 + SHAFT_H * 0.55)
	return root


static func pulse_wall_pylon(pylon: Node3D, base: Vector3, slot: int, now_ms: float) -> void:
	pylon.position = base + Vector3(0, 0.03 + sin(now_ms / 2200.0 * TAU + slot * PI * 0.6) * 0.018, 0)
	var pulse := 0.5 + 0.5 * sin(now_ms / 1200.0 * TAU + slot)
	((pylon.get_node("Shaft") as MeshInstance3D).material_override as StandardMaterial3D).albedo_color.a = 0.4 + pulse * 0.4
	(pylon.get_node("Aura") as Node3D).scale = Vector3.ONE * (0.42 + pulse * 0.18)


## The bolt between two pylons: a thin tube along a jittered line from x=0 to
## x=1 (three seeds, as the web), scaled and turned onto the edge.
static func wall_bolt(seed: int) -> MeshInstance3D:
	if _bolts.is_empty():
		for s in 3:
			_bolts.append(_bolt_mesh(s + 1))
	var node := MeshInstance3D.new()
	node.mesh = _bolts[seed % 3]
	node.material_override = OrdersMapKit.glow_material(Color(ARC, 0.7), true)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.set_meta("seed", seed % 3)
	return node


static func place_bolt(bolt: MeshInstance3D, from: Vector3, to: Vector3, now_ms: float) -> void:
	var dir := to - from
	var x := dir.normalized()
	var side := x.cross(Vector3.UP).normalized()
	if side.length() < 0.5:
		side = Vector3.FORWARD
	var up := side.cross(x).normalized()
	bolt.transform = Transform3D(Basis(x * dir.length(), up, side), from)
	var seed := int(bolt.get_meta("seed"))
	var pulse := 0.6 + 0.4 * sin(now_ms / 1200.0 * TAU + seed * 2.1)
	var flicker := 0.75 + 0.25 * absf(sin((floor(now_ms / 90.0) + seed * 7) * 12.9898))
	(bolt.material_override as StandardMaterial3D).albedo_color.a = 0.35 + pulse * flicker * 0.55


static func _bolt_mesh(seed: int) -> ArrayMesh:
	var points: Array[Vector3] = []
	for i in 8:
		var t := i / 7.0
		var taper := sin(t * PI)
		var jy := 0.0 if i == 0 or i == 7 else _rand(seed, i) * 0.14 * taper
		var jz := 0.0 if i == 0 or i == 7 else _rand(seed, i + 0.5) * 0.14 * taper
		points.append(Vector3(t, jy, jz))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var radius := 0.014
	for i in points.size() - 1:
		for k in 5:
			var a0 := k / 5.0 * TAU
			var a1 := (k + 1) / 5.0 * TAU
			var p := [points[i] + Vector3(0, cos(a0), sin(a0)) * radius, points[i] + Vector3(0, cos(a1), sin(a1)) * radius,
				points[i + 1] + Vector3(0, cos(a0), sin(a0)) * radius, points[i + 1] + Vector3(0, cos(a1), sin(a1)) * radius]
			for v: Vector3 in [p[0], p[2], p[1], p[1], p[2], p[3]]:
				st.add_vertex(v)
	return st.commit()


static func _rand(seed: int, n: float) -> float:
	var x := sin(seed * 12.9898 + n * 78.233) * 43758.5453
	return x - floor(x) - 0.5


## A bridge-end pylon: an iron plinth with brass rivets, two leaning brass
## towers with copper bands and finials, an Aether core, a turning gear.
static func bridge_pylon() -> Node3D:
	var root := Node3D.new()
	var brass := OrdersMapKit.material(BRASS, 0.5, 0.42, 0.4, Color("6b4a16"))
	var copper := OrdersMapKit.material(COPPER, 0.45, 0.5, 0.4, Color("5a2c12"))
	var iron := OrdersMapKit.material(DARK_IRON, 0.5, 0.62)
	OrdersMapKit.cylinder(root, 0, 0, 0, 0.16, 0.2, 0.1, iron)
	for i in 6:
		var angle := i / 6.0 * TAU
		OrdersMapKit.ball(root, Vector3(cos(angle) * 0.17, 0.1, sin(angle) * 0.17), 0.018, brass)
	for sign: int in [-1, 1]:
		var tower := Node3D.new()
		tower.position.x = sign * 0.16
		tower.rotation.z = sign * -0.1
		root.add_child(tower)
		OrdersMapKit.cylinder(tower, 0, 0.06, 0, 0.035, 0.06, TOWER_H, brass)
		for band_y: float in [0.22, 0.42]:
			var ring := TorusMesh.new()
			ring.inner_radius = 0.036
			ring.outer_radius = 0.064
			ring.rings = 12
			ring.ring_segments = 6
			OrdersMapKit.part(tower, ring, copper, Vector3(0, band_y, 0))
		OrdersMapKit.cone(tower, Vector3(0, TOWER_H + 0.12, 0), 0.04, 0.09, copper)
		OrdersMapKit.cylinder(tower, sign * 0.03, TOWER_H * 0.07, 0.05, 0.012, 0.012, TOWER_H * 0.7, iron, 6)
	var core := OrdersMapKit.cylinder(root, 0, 0.08 + TOWER_H * 0.05, 0, 0.03, 0.045, TOWER_H * 0.9, OrdersMapKit.glow_material(Color(AETHER_CORE, 0.55), true), 6)
	core.name = "Core"
	var gear := Node3D.new()
	gear.name = "Gear"
	gear.position = Vector3(0, TOWER_H * 0.45, 0.04)
	root.add_child(gear)
	var disc := OrdersMapKit.cylinder(gear, 0, -0.013, 0, 0.085, 0.085, 0.026, brass, 12)
	disc.rotation.x = PI / 2
	disc.position = Vector3.ZERO
	for i in 8:
		var angle := i / 8.0 * TAU
		var tooth := OrdersMapKit.box(gear, Vector3(cos(angle) * 0.085, sin(angle) * 0.085, 0), Vector3(0.03, 0.026, 0.026), brass)
		tooth.rotation.z = angle
	aura(root, BRIDGE_AURA, 0.6, 0.85, TOWER_H * 0.55)
	return root


static func pulse_bridge_pylon(pylon: Node3D, base: Vector3, slot: int, now_ms: float) -> void:
	pylon.position = base + Vector3(0, 0.04 + sin(now_ms / 2600.0 * TAU + slot * PI * 0.5) * 0.022, 0)
	(pylon.get_node("Gear") as Node3D).rotation.z = now_ms / 900.0 + slot
	var pulse := 0.5 + 0.5 * sin(now_ms / 1500.0 * TAU + slot)
	((pylon.get_node("Core") as MeshInstance3D).material_override as StandardMaterial3D).albedo_color.a = 0.38 + pulse * 0.38
	(pylon.get_node("Aura") as Node3D).scale = Vector3.ONE * (0.78 + pulse * 0.24)
