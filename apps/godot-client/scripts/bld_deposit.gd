class_name BldDeposit
extends RefCounted
## Row M64 (client-map-3d-raw-resource-dispatch.ts): a deposit a working
## refinery processes swaps its bare deposit art for the rig, so the raw
## umbrite/titanium/gems prop on that tile is hidden while the rig stands.
## Props draws deposits into per-block MultiMeshes; this finds the instances
## standing on the tile (once per change, near the tile only) and shrinks them
## to nothing, remembering their transforms so they come back.

static var _hidden := {}  # tile index -> Array of [MultiMesh, instance, Transform3D]


static func hide_at(props: Node, world: WorldData, index: int) -> void:
	if _hidden.has(index) or props == null:
		return
	var found: Array = []
	var cx := float(index % world.width)
	var cz := float(index / world.width)
	for batch in props.get_children():
		for child in batch.get_children():
			var node := child as MultiMeshInstance3D
			if node == null or node.multimesh == null:
				continue
			var box := node.get_aabb()
			if cx + 1.0 < box.position.x or cx > box.end.x or cz + 1.0 < box.position.z or cz > box.end.z:
				continue
			var multimesh := node.multimesh
			for i in multimesh.instance_count:
				var at := multimesh.get_instance_transform(i)
				if floorf(at.origin.x) == cx and floorf(at.origin.z) == cz:
					found.append([multimesh, i, at])
					multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), at.origin))
	_hidden[index] = found


static func show_at(index: int) -> void:
	for entry: Array in _hidden.get(index, []):
		(entry[0] as MultiMesh).set_instance_transform(entry[1], entry[2])
	_hidden.erase(index)



## M57/M59: the web clears forest and props under an AFC's 3x3 pad. Hides every
## Props instance (rocks, deposits, grass tufts drawn by Props) standing within
## `radius` tiles of the AFC centre; once per AFC.
static func hide_pad(props: Node, world: WorldData, index: int, radius: float) -> void:
	var key := -1 - index
	if _hidden.has(key) or props == null:
		return
	var found: Array = []
	var cx := index % world.width + 0.5
	var cz := index / world.width + 0.5
	for batch in props.get_children():
		for child in batch.get_children():
			var node := child as MultiMeshInstance3D
			if node == null or node.multimesh == null:
				continue
			var box := node.get_aabb()
			if cx + radius < box.position.x or cx - radius > box.end.x or cz + radius < box.position.z or cz - radius > box.end.z:
				continue
			var multimesh := node.multimesh
			for i in multimesh.instance_count:
				var at := multimesh.get_instance_transform(i)
				if absf(at.origin.x - cx) <= radius and absf(at.origin.z - cz) <= radius:
					found.append([multimesh, i, at])
					multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), at.origin))
	_hidden[key] = found
