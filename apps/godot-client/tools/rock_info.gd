extends SceneTree
## Prints the size of each CC0 rock model in rocks/ (for placement tuning).

func _init() -> void:
	for name: String in ["rock_face_01", "rock_face_02", "rock_07", "rock_09", "mountainside"]:
		var scene: Node = (load("res://rocks/%s/%s_1k.gltf" % [name, name]) as PackedScene).instantiate()
		_walk(scene, Transform3D.IDENTITY, name)
		scene.free()
	quit()


func _walk(node: Node, parent: Transform3D, name: String) -> void:
	var transform := parent
	if node is Node3D:
		transform = parent * (node as Node3D).transform
	if node is MeshInstance3D:
		var mesh := (node as MeshInstance3D).mesh
		var box := transform * mesh.get_aabb()
		print("%s %s pos %s size %s surfaces %d" % [name, node.name, box.position, box.size, mesh.get_surface_count()])
	for child in node.get_children():
		_walk(child, transform, name)
