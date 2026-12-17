class_name WldMonoShadow
extends MeshInstance3D
## The soft ground shadow under the guideway (SHADOW_FRAGMENT in
## client-map-3d-road-fragments.ts): a feathered ribbon along every road
## centreline with a darker band under each beam, so the rail reads as
## standing above the ground. One draped mesh, rebuilt with the guideway.

const WIDTH := 0.2
const LIFT := 0.012
const SHADER := "
shader_type spatial;
render_mode unshaded, depth_draw_never, cull_disabled, blend_mix;
void fragment() {
	float c = abs(UV.y - 0.5) * 2.0;
	float body = 1.0 - smoothstep(0.35, 1.0, c);
	float beams = exp(-pow((c - 0.42) * 7.0, 2.0));
	float alpha = clamp(body * 0.20 + beams * 0.16, 0.0, 0.34);
	ALBEDO = vec3(0.02, 0.03, 0.04);
	ALPHA = alpha;
}
"

var world: WorldData
var _verts := PackedVector3Array()
var _uvs := PackedVector2Array()
var _indices := PackedInt32Array()


func _init() -> void:
	var shader := Shader.new()
	shader.code = SHADER
	var material := ShaderMaterial.new()
	material.shader = shader
	material_override = material
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	extra_cull_margin = 4096.0


func begin() -> void:
	_verts.clear()
	_uvs.clear()
	_indices.clear()


## One tile's ribbon(s): the same centrelines the beams follow.
func add_tile(tx: int, ty: int, mask: int) -> void:
	var arms := WldRoadNet.arms(mask)
	var centre := Vector2(tx + 0.5, ty + 0.5)
	if WldRoadNet.is_through(mask):
		_strip(WldRoadCurves.through_points(centre, arms[0], arms[1]))
		return
	for dir in arms:
		var line := WldRoadCurves.arm_points(tx, ty, centre, dir)
		_strip(WldMonoLines.trim_to_station(line, centre) if mask & WldRoadNet.TERMINAL else line)


func _strip(line: PackedVector2Array) -> void:
	if line.size() < 2:
		return
	var base := _verts.size()
	for i in line.size():
		var t := line[maxi(0, i - 1)]
		var u := line[mini(line.size() - 1, i + 1)]
		var d := (u - t).normalized()
		var side := Vector2(-d.y, d.x) * WIDTH * 0.5
		for sign in [-1.0, 1.0]:
			var p: Vector2 = line[i] + side * sign
			_verts.append(Vector3(p.x, maxf(world.height_at(posmod(p.x, world.width), posmod(p.y, world.height)), 0.0) + LIFT, p.y))
			_uvs.append(Vector2(float(i) / (line.size() - 1), 0.0 if sign < 0 else 1.0))
		if i > 0:
			var k := base + i * 2
			_indices.append_array([k - 2, k - 1, k, k - 1, k + 1, k])


func commit() -> void:
	if _verts.is_empty():
		mesh = null
		return
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = _verts
	arrays[Mesh.ARRAY_TEX_UV] = _uvs
	arrays[Mesh.ARRAY_INDEX] = _indices
	var array_mesh := ArrayMesh.new()
	array_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh = array_mesh
