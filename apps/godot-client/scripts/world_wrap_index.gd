class_name WorldWrapIndex
extends RefCounted
## Where the map's 3D instances stand, in cells of the ground, so WorldWrapGhosts
## asks only about the instances near the part of the view past a seam instead
## of walking the whole scene. Instances are filed as they enter the tree; a
## slow round re-files a few hundred a frame, for the ones that move.

## Cell side, in tiles.
const CELL := 32.0
## An instance wider than this many cells is kept on a short list that is
## always asked about (the sea, whole-map overlays).
const WIDE_CELLS := 6
## Instances re-filed per frame.
const REFILE_SLICE := 200

var _root: Node
var _skip: Array
var _viewport: Viewport
## Cell -> {instance id: node}.
var _cells := {}
## Instance id -> [node, cells it is filed in (Array[Vector2i]), wide].
var _filed := {}
var _wide := {}
var _round: Array = []
var _round_at := 0


func _init(root: Node, skip: Array) -> void:
	_root = root
	_skip = skip
	_viewport = root.get_viewport()
	root.get_tree().node_added.connect(_on_added)
	root.get_tree().node_removed.connect(_on_removed)
	for found in root.find_children("*", "GeometryInstance3D", true, false):
		_file(found)


func close() -> void:
	var tree := _root.get_tree()
	if tree == null:
		return
	if tree.node_added.is_connected(_on_added):
		tree.node_added.disconnect(_on_added)
	if tree.node_removed.is_connected(_on_removed):
		tree.node_removed.disconnect(_on_removed)


func size() -> int:
	return _filed.size()


## The instances filed in the cells a region of the ground meets, and the wide ones.
func near(region: Rect2, into: Dictionary) -> void:
	for cy in range(floori(region.position.y / CELL), floori(region.end.y / CELL) + 1):
		for cx in range(floori(region.position.x / CELL), floori(region.end.x / CELL) + 1):
			var cell: Dictionary = _cells.get(Vector2i(cx, cy), {})
			into.merge(cell)
	into.merge(_wide)


## Re-files a slice of the instances, so ones that moved are found where they are.
func refile() -> void:
	if _round_at >= _round.size():
		_round = _filed.keys()
		_round_at = 0
	var stop := mini(_round_at + REFILE_SLICE, _round.size())
	for i in range(_round_at, stop):
		var entry: Variant = _filed.get(_round[i])
		if entry != null:
			if is_instance_valid(entry[0]) and entry[0].is_inside_tree():
				_place(entry[0])
			else:
				_unfile(_round[i])
	_round_at = stop


func _on_added(node: Node) -> void:
	if node is GeometryInstance3D:
		# Positions are set right after a node enters the tree.
		_file.call_deferred(node)


func _on_removed(node: Node) -> void:
	if node is GeometryInstance3D:
		_unfile(node.get_instance_id())


func _wanted(node: Node) -> bool:
	if not is_instance_valid(node) or not node.is_inside_tree() or node.get_viewport() != _viewport:
		return false
	var at := node
	while at != null and at != _root:
		if at in _skip or at is CanvasLayer or at is Control or at is Window:
			return false
		at = at.get_parent()
	return at == _root


func _file(node: Node) -> void:
	if not _wanted(node):
		if is_instance_valid(node):
			_unfile(node.get_instance_id())
		return
	_place(node)


## Files an instance already known to belong by where it stands now.
func _place(node: Node) -> void:
	var id := node.get_instance_id()
	var geometry := node as GeometryInstance3D
	var box: AABB = geometry.global_transform * geometry.get_aabb()
	var lo := Vector2i(floori(box.position.x / CELL), floori(box.position.z / CELL))
	var hi := Vector2i(floori(box.end.x / CELL), floori(box.end.z / CELL))
	var wide := hi.x - lo.x > WIDE_CELLS or hi.y - lo.y > WIDE_CELLS
	var cells: Array[Vector2i] = []
	if not wide:
		for cy in range(lo.y, hi.y + 1):
			for cx in range(lo.x, hi.x + 1):
				cells.append(Vector2i(cx, cy))
	var old: Variant = _filed.get(id)
	if old != null and old[1] == cells and old[2] == wide:
		return
	_unfile(id)
	_filed[id] = [node, cells, wide]
	if wide:
		_wide[id] = node
	for cell in cells:
		if not _cells.has(cell):
			_cells[cell] = {}
		_cells[cell][id] = node


func _unfile(id: int) -> void:
	var old: Variant = _filed.get(id)
	if old == null:
		return
	_filed.erase(id)
	_wide.erase(id)
	for cell: Vector2i in old[1]:
		var bucket: Dictionary = _cells.get(cell, {})
		bucket.erase(id)
		if bucket.is_empty():
			_cells.erase(cell)
