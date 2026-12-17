class_name MainProfile
extends RefCounted
## --profile: hides each part of the scene in turn and prints what it costs
## in triangles, draw calls and frame time, then quits.

static func run(host: Node) -> void:
	var tree := host.get_tree()
	for i in 300:
		await tree.process_frame
	var base := await _measure(tree)
	print("profile all: %dk tris, %d draws, %.1f ms" % [base[0] / 1000, base[1], base[2]])
	for child in host.get_children():
		if not (child is Node3D) or not child.visible or child is Camera3D or child is DirectionalLight3D:
			continue
		child.visible = false
		var without := await _measure(tree)
		child.visible = true
		print("profile %s (%s): %dk tris, %d draws, %.1f ms" % [child.name, child.get_script().resource_path.get_file() if child.get_script() != null else child.get_class(), (base[0] - without[0]) / 1000, base[1] - without[1], base[2] - without[2]])
	tree.quit()


static func _measure(tree: SceneTree) -> Array:
	for i in 4:
		await tree.process_frame
	var started := Time.get_ticks_usec()
	for i in 30:
		await tree.process_frame
	return [RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), (Time.get_ticks_usec() - started) / 30000.0]
