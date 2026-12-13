class_name ModelLibrary
extends RefCounted
## Loads the production models exported by tools/export-models.mts. Each model
## is flattened to a list of (mesh, transform) parts so it can be drawn with
## MultiMesh: one draw call per part for every instance on screen.

## Textured models for the --realistic slice, generated with Meshy:
## name -> [file, size in tiles, true when size is the height not the width].
const REALISTIC := {
	"r:town": ["town", 0.92, false],
	"r:afc": ["afc", 2.7, false],
	"r:dock": ["dock", 0.9, false],
	"r:pine": ["pine", 0.62, true],
}

var _cache := {}


func has(model: String) -> bool:
	return ResourceLoader.exists("res://models/%s.glb" % model)


## Array of [Mesh, Transform3D] for a model; empty if it was not exported.
func parts(model: String) -> Array:
	if _cache.has(model):
		return _cache[model]
	var found: Array = []
	if REALISTIC.has(model):
		found = _realistic_parts(model)
	elif has(model):
		var scene: Node = (load("res://models/%s.glb" % model) as PackedScene).instantiate()
		_collect(scene, Transform3D.IDENTITY, found)
		scene.free()
	else:
		push_warning("model %s is missing; run tools/export-models.mts" % model)
	_cache[model] = found
	return found


## Generated models come at arbitrary size and origin: scale them to their
## footprint, centre them and rest their lowest point on the ground.
func _realistic_parts(model: String) -> Array:
	var spec: Array = REALISTIC[model]
	var scene: Node = (load("res://realistic/models/%s.glb" % spec[0]) as PackedScene).instantiate()
	var found: Array = []
	_collect(scene, Transform3D.IDENTITY, found, false)
	scene.free()
	var bounds := AABB()
	for i in found.size():
		var part_bounds: AABB = (found[i][1] as Transform3D) * (found[i][0] as Mesh).get_aabb()
		bounds = part_bounds if i == 0 else bounds.merge(part_bounds)
	var extent: float = bounds.size.y if spec[2] else maxf(bounds.size.x, bounds.size.z)
	var fit := Transform3D(Basis.from_scale(Vector3.ONE * (float(spec[1]) / maxf(extent, 0.001))), Vector3.ZERO)
	var centre := bounds.get_center()
	fit = fit * Transform3D(Basis.IDENTITY, Vector3(-centre.x, -bounds.position.y, -centre.z))
	for part: Array in found:
		part[1] = fit * (part[1] as Transform3D)
	return found


func _collect(node: Node, parent: Transform3D, found: Array, vertex_colours := true) -> void:
	var transform := parent
	if node is Node3D:
		transform = parent * (node as Node3D).transform
	if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
		var mesh := (node as MeshInstance3D).mesh
		# The exporter bakes colour into vertex colours (linear, as glTF stores them).
		for surface in mesh.get_surface_count():
			var material := mesh.surface_get_material(surface) as BaseMaterial3D
			if material != null and vertex_colours:
				material.vertex_color_use_as_albedo = true
		found.append([mesh, transform])
	for child in node.get_children():
		_collect(child, transform, found, vertex_colours)
