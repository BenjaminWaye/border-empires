class_name ModelLibrary
extends RefCounted
## Loads the production models exported by tools/export-models.mts. Each model
## is flattened to a list of (mesh, transform) parts so it can be drawn with
## MultiMesh: one draw call per part for every instance on screen.

var _cache := {}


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
		scene.free()
	else:
		push_warning("model %s is missing; run tools/export-models.mts" % model)
	_cache[model] = found
	return found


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
