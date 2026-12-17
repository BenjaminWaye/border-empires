class_name Sites
extends Node3D
## Models that come and go during live play: towns, docks, structures, AFCs,
## wonders. Each model is one MultiMesh per part, so a few hundred sites cost
## a handful of draw calls, and a tile's model can be swapped or removed when
## the server says it changed.

var world: WorldData
var library: ModelLibrary
## model -> {key -> Transform3D}; key is "<slot>:<tile index>".
var _placed := {}
## key -> model, so a slot holds one model at a time.
var _model_at := {}
## model -> Array[MultiMeshInstance3D], one per part.
var _nodes := {}
var _dirty := {}


func setup(world_data: WorldData, model_library: ModelLibrary) -> void:
	world = world_data
	library = model_library


## Puts `model` in a tile's slot ("town", "dock", "structure"...), replacing
## whatever stood in that slot. An empty model clears the slot.
func put(slot: String, index: int, model: String, yaw := 0.0, scale := 1.0, offset := Vector2.ZERO) -> void:
	var key := "%s:%d" % [slot, index]
	var previous: String = _model_at.get(key, "")
	if previous == "" and model == "":
		return
	if model != "" and not library.has(model):
		model = ""
	var x := index % world.width + 0.5 + offset.x
	var z := index / world.width + 0.5 + offset.y
	var placed := Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3.ONE * scale), Vector3(x, maxf(world.height_at(x, z), 0.0), z))
	if previous == model:
		if model != "" and not (_placed[model][key] as Transform3D).is_equal_approx(placed):
			_placed[model][key] = placed
			_dirty[model] = true
		return
	if previous != "":
		_placed[previous].erase(key)
		_dirty[previous] = true
	if model == "":
		_model_at.erase(key)
		return
	if not _placed.has(model):
		_placed[model] = {}
	_placed[model][key] = placed
	_model_at[key] = model
	_dirty[model] = true


func model_at(slot: String, index: int) -> String:
	return _model_at.get("%s:%d" % [slot, index], "")


## Rebuilds the instance lists of the models that changed.
func flush() -> void:
	for model: String in _dirty:
		var transforms: Array = _placed[model].values()
		if not _nodes.has(model):
			var made: Array = []
			for part: Array in library.parts(model):
				var multimesh := MultiMesh.new()
				multimesh.transform_format = MultiMesh.TRANSFORM_3D
				multimesh.mesh = part[0]
				var instance := MultiMeshInstance3D.new()
				instance.multimesh = multimesh
				# Sites lie all over the map, so the batch must never be culled
				# by its first few members' bounds.
				instance.custom_aabb = AABB(Vector3(0, -2, 0), Vector3(world.width, 12, world.height))
				add_child(instance)
				made.append([instance, part[1]])
			_nodes[model] = made
		for entry: Array in _nodes[model]:
			var multimesh: MultiMesh = (entry[0] as MultiMeshInstance3D).multimesh
			multimesh.instance_count = transforms.size()
			for i in transforms.size():
				multimesh.set_instance_transform(i, (transforms[i] as Transform3D) * (entry[1] as Transform3D))
	_dirty.clear()
