class_name WorldWrapGhosts
extends RefCounted
## Draws the world again past its seams (see WorldWrap): for every 3D instance
## the camera can see one world over, a second rendering-server instance of the
## same mesh, multimesh or label, shifted by a whole world. The copies share
## the originals' meshes, materials and level-of-detail ranges, so they cost
## only what the same ground costs anywhere else, and they exist only while the
## camera looks across a seam. Shaders work in world coordinates, so a copy
## samples the world's textures (which repeat) exactly as the original does.
##
## Only instances inside the camera's view (as it is, and as it will be just
## after it jumps a seam it is near) at the level of detail their distance
## picks are copied; WorldWrapIndex says which instances stand near the ground
## past the seam, so no frame walks the whole scene.

## Seconds between looks while the view stays put (things appear and grow).
const RESCAN_SECONDS := 0.5
## Ground past an instance's bounds that still counts as in view: a shadow
## falls a few tiles from what casts it.
const MARGIN := 3.0
## Distance either side of a level-of-detail range at which its copy is kept,
## so a level is ready before the camera moves into it.
const RANGE_MARGIN := 24.0

var _index: WorldWrapIndex
var _camera: Camera3D
var _scenario: RID
## Copies by "<instance id>|<image x>|<image y>": [rid, node, shift, base, transform].
var _copies := {}
var _signature := ""
var _clock := 0.0
var _size := Vector2.ONE


func _init(root: Node, skip: Array, camera: Camera3D) -> void:
	_index = WorldWrapIndex.new(root, skip)
	_camera = camera
	_scenario = root.get_viewport().world_3d.scenario


func clear() -> void:
	for key: String in _copies:
		RenderingServer.free_rid(_copies[key][0])
	_copies.clear()
	_signature = ""


func close() -> void:
	clear()
	_index.close()


func count() -> int:
	return _copies.size()


func indexed() -> int:
	return _index.size()


## views: [ground rect, whole-world shift of the camera] pairs, the view now
## (shift zero) and as it will be after a jump.
func update(views: Array, size: Vector2, delta: float) -> void:
	_size = size
	_index.refile()
	var plan := _plan(views)
	if plan.is_empty():
		if not _copies.is_empty():
			clear()
		return
	_clock += delta
	var signature := _signature_of(plan)
	if signature != _signature or _clock >= RESCAN_SECONDS:
		_signature = signature
		_clock = 0.0
		_look(plan)
	_sync()


## For each view, the copies of the world it reaches into: [image, part of the
## world it shows (world coordinates), camera shift].
func _plan(views: Array) -> Array:
	var out: Array = []
	var world := Rect2(Vector2.ZERO, _size)
	for entry: Array in views:
		var view: Rect2 = entry[0]
		for iy in range(floori(view.position.y / _size.y), floori(view.end.y / _size.y) + 1):
			for ix in range(floori(view.position.x / _size.x), floori(view.end.x / _size.x) + 1):
				var image := Vector2i(ix, iy)
				var shift: Vector2 = entry[1]
				if image == Vector2i.ZERO:
					continue
				var region := Rect2(view.position - Vector2(ix * _size.x, iy * _size.y), view.size).intersection(world)
				if region.has_area():
					out.append([image, region, shift])
	return out


## A new look as soon as the part past the seam changes by a few tiles or the
## camera's distance by a step.
func _signature_of(plan: Array) -> String:
	var out := "%d|" % roundi(_camera.global_position.y / 4.0)
	for entry: Array in plan:
		var r: Rect2 = entry[1]
		out += "%s%s:%d,%d,%d,%d;" % [entry[0], entry[2], floori(r.position.x / 4.0), floori(r.position.y / 4.0), ceili(r.end.x / 4.0), ceili(r.end.y / 4.0)]
	return out


func _look(plan: Array) -> void:
	var planes := _camera.get_frustum()
	var eye := _camera.global_position
	var seen := {}
	for entry: Array in plan:
		var image: Vector2i = entry[0]
		var offset := Vector3(image.x * _size.x, 0.0, image.y * _size.y)
		var camera_shift := Vector3(entry[2].x, 0.0, entry[2].y)
		var candidates := {}
		_index.near(entry[1], candidates)
		for id: int in candidates:
			var node := candidates[id] as GeometryInstance3D
			if node == null or not is_instance_valid(node) or not node.is_visible_in_tree() or not node.get_base().is_valid():
				continue
			# Where the copy stands, as seen by the camera now or after its jump.
			var box: AABB = (node.global_transform * node.get_aabb())
			box.position += offset - camera_shift
			if not _in_range(node, box, eye) or not _in_frustum(box.grow(MARGIN), planes):
				continue
			var key := "%d|%d|%d" % [id, image.x, image.y]
			seen[key] = true
			if not _copies.has(key):
				_copies[key] = _make(node, offset)
	for key: String in _copies.keys():
		if not seen.has(key):
			RenderingServer.free_rid(_copies[key][0])
			_copies.erase(key)


## Whether the camera's distance to the instance falls in (or near) the range
## it is drawn at; the copy then follows the original's own range exactly.
static func _in_range(node: GeometryInstance3D, box: AABB, eye: Vector3) -> bool:
	var begin := node.visibility_range_begin
	var end := node.visibility_range_end
	if begin <= 0.0 and end <= 0.0:
		return true
	var distance := box.get_center().distance_to(eye)
	return distance >= begin - RANGE_MARGIN and (end <= 0.0 or distance <= end + RANGE_MARGIN)


static func _in_frustum(box: AABB, planes: Array[Plane]) -> bool:
	for plane in planes:
		var n := plane.normal
		# The corner furthest into the frustum (planes face outward).
		var corner := Vector3(box.position.x if n.x > 0.0 else box.end.x, box.position.y if n.y > 0.0 else box.end.y, box.position.z if n.z > 0.0 else box.end.z)
		if plane.is_point_over(corner):
			return false
	return true


func _make(node: GeometryInstance3D, shift: Vector3) -> Array:
	var base := node.get_base()
	var rid := RenderingServer.instance_create2(base, _scenario)
	_dress(rid, node)
	var at := node.global_transform
	RenderingServer.instance_set_transform(rid, at.translated(shift))
	return [rid, node, shift, base, at]


## Copies how the original is drawn.
func _dress(rid: RID, node: GeometryInstance3D) -> void:
	var server := RenderingServer
	server.instance_geometry_set_cast_shadows_setting(rid, node.cast_shadow as RenderingServer.ShadowCastingSetting)
	server.instance_geometry_set_material_override(rid, node.material_override.get_rid() if node.material_override != null else RID())
	server.instance_geometry_set_material_overlay(rid, node.material_overlay.get_rid() if node.material_overlay != null else RID())
	server.instance_geometry_set_transparency(rid, node.transparency)
	server.instance_geometry_set_visibility_range(rid, node.visibility_range_begin, node.visibility_range_end, node.visibility_range_begin_margin, node.visibility_range_end_margin, node.visibility_range_fade_mode as RenderingServer.VisibilityRangeFadeMode)
	server.instance_geometry_set_lod_bias(rid, node.lod_bias)
	server.instance_set_layer_mask(rid, node.layers)
	server.instance_set_extra_visibility_margin(rid, node.extra_cull_margin)
	if node.custom_aabb.has_volume():
		server.instance_set_custom_aabb(rid, node.custom_aabb)
	if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
		var mesh_node := node as MeshInstance3D
		for surface in mesh_node.mesh.get_surface_count():
			var material := mesh_node.get_surface_override_material(surface)
			if material != null:
				server.instance_set_surface_override_material(rid, surface, material.get_rid())
	server.instance_set_visible(rid, node.is_visible_in_tree())


## Keeps every copy where, and as, its original is (most never move, so this
## mostly compares).
func _sync() -> void:
	for key: String in _copies.keys():
		var copy: Array = _copies[key]
		var node: GeometryInstance3D = copy[1] if is_instance_valid(copy[1]) else null
		if node == null or not node.is_inside_tree():
			RenderingServer.free_rid(copy[0])
			_copies.erase(key)
			continue
		var base := node.get_base()
		if base != copy[3]:
			if not base.is_valid():
				RenderingServer.free_rid(copy[0])
				_copies.erase(key)
				continue
			RenderingServer.instance_set_base(copy[0], base)
			copy[3] = base
			_dress(copy[0], node)
		var at := node.global_transform
		if at != copy[4]:
			copy[4] = at
			RenderingServer.instance_set_transform(copy[0], at.translated(copy[2]))
		RenderingServer.instance_set_visible(copy[0], node.is_visible_in_tree())

