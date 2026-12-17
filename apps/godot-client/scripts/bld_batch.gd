class_name BldBatch
extends Node3D
## Keyed instances of building parts, one MultiMesh per part (the Sites
## pattern, but placed by full transforms): AFC modules on their sockets,
## fort walls and towers, breach stones. A model is either a baked glb from
## ModelLibrary or a set of parts registered with `define`.

var library: ModelLibrary
var world: WorldData
## model -> {key -> Transform3D}
var _placed := {}
## key -> model
var _model_at := {}
## model -> Array of [MultiMeshInstance3D, Transform3D]
var _nodes := {}
## model -> Array of [Mesh, Transform3D] for models defined in code.
var _defined := {}
var _dirty := {}
var _flush_queued := false


func setup(world_data: WorldData, model_library: ModelLibrary) -> void:
	world = world_data
	library = model_library


func define(model: String, parts: Array) -> void:
	_defined[model] = parts


func has(model: String) -> bool:
	return _defined.has(model) or library.has(model)


## Puts `model` under `key` at `transform`; an empty model clears the key.
func put(key: String, model: String, transform := Transform3D.IDENTITY) -> void:
	var previous: String = _model_at.get(key, "")
	if model != "" and not has(model):
		model = ""
	if previous == "" and model == "":
		return
	if previous == model:
		if not (_placed[model][key] as Transform3D).is_equal_approx(transform):
			_placed[model][key] = transform
			_mark(model)
		return
	if previous != "":
		_placed[previous].erase(key)
		_mark(previous)
	if model == "":
		_model_at.erase(key)
		return
	if not _placed.has(model):
		_placed[model] = {}
	_placed[model][key] = transform
	_model_at[key] = model
	_mark(model)


func _mark(model: String) -> void:
	_dirty[model] = true
	if not _flush_queued:
		_flush_queued = true
		flush.call_deferred()


func flush() -> void:
	_flush_queued = false
	for model: String in _dirty:
		var transforms: Array = _placed.get(model, {}).values()
		if not _nodes.has(model):
			var made: Array = []
			for part: Array in (_defined[model] if _defined.has(model) else library.parts(model)):
				var multimesh := MultiMesh.new()
				multimesh.transform_format = MultiMesh.TRANSFORM_3D
				multimesh.mesh = part[0]
				var instance := MultiMeshInstance3D.new()
				instance.multimesh = multimesh
				instance.custom_aabb = AABB(Vector3(-4, -2, -4), Vector3(world.width + 8, 12, world.height + 8))
				add_child(instance)
				made.append([instance, part[1]])
			_nodes[model] = made
		for entry: Array in _nodes[model]:
			var multimesh: MultiMesh = (entry[0] as MultiMeshInstance3D).multimesh
			multimesh.instance_count = transforms.size()
			for i in transforms.size():
				multimesh.set_instance_transform(i, (transforms[i] as Transform3D) * (entry[1] as Transform3D))
	_dirty.clear()
