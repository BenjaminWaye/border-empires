class_name ModelLibrary
extends RefCounted
## Loads the production models exported by tools/export-models.mts. Each model
## is flattened to a list of (mesh, transform) parts so it can be drawn with
## MultiMesh: one draw call per part for every instance on screen.

var _cache := {}
## Diorama look: forest models keep their geometry but share one green family.
var diorama := false


func has(model: String) -> bool:
	return ResourceLoader.exists("res://models/%s.glb" % model)


## Array of [Mesh, Transform3D] for a model; empty if it was not exported.
func parts(model: String) -> Array:
	if _cache.has(model):
		return _cache[model]
	var found: Array = []
	if has(model):
		var scene: Node = (load("res://models/%s.glb" % model) as PackedScene).instantiate()
		_collect(scene, Transform3D.IDENTITY, found)
		if diorama and model.begins_with("forest-"):
			for part: Array in found:
				part[0] = _one_green(part[0])
		scene.free()
	else:
		push_warning("model %s is missing; run tools/export-models.mts" % model)
	_cache[model] = found
	return found


## Parts for the live map: a town's get its web animation (TownAnim); every
## other model is parts(). The growth effect keeps using parts(), which stay
## plain StandardMaterial3D meshes.
func live_parts(model: String) -> Array:
	if not model.begins_with("town-"):
		return parts(model)
	var found: Array = []
	var plain := parts(model)
	for index in plain.size():
		found.append([TownAnim.mesh(model, plain[index][0], index), plain[index][1]])
	return found


func _one_green(mesh: Mesh) -> Mesh:
	var out := ArrayMesh.new()
	for surface in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(surface)
		var colors: PackedColorArray = arrays[Mesh.ARRAY_COLOR] if arrays[Mesh.ARRAY_COLOR] != null else PackedColorArray()
		for i in colors.size():
			var c := colors[i]
			if c.g > c.r and c.g > c.b:
				var tone := clampf(c.get_luminance() * 2.2, 0.0, 1.0)
				var family := Color(0.03, 0.12, 0.028).lerp(Color(0.1, 0.27, 0.05), tone)
				colors[i] = Color(family.r, family.g, family.b, c.a)
		if colors.size() > 0:
			arrays[Mesh.ARRAY_COLOR] = colors
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		out.surface_set_material(surface, mesh.surface_get_material(surface))
	return out


func _collect(node: Node, parent: Transform3D, found: Array) -> void:
	var transform := parent
	if node is Node3D:
		transform = parent * (node as Node3D).transform
	if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
		var mesh := (node as MeshInstance3D).mesh
		# The exporter bakes colour into vertex colours (linear, as glTF stores them).
		for surface in mesh.get_surface_count():
			var material := mesh.surface_get_material(surface) as BaseMaterial3D
			if material != null:
				material.vertex_color_use_as_albedo = true
		found.append([mesh, transform])
	for child in node.get_children():
		_collect(child, transform, found)
