class_name AmbientOrderMarks
extends Node3D
## M41 flag order marks (client-map-3d-map-guide-overlay.ts with
## client-muster-order-marks.ts and client-muster-order-preview.ts): while the
## Orders sheet is open (and for 8 s after Set orders), each tile the picked
## order goes after wears a red diamond on a dark one, and pale dots run from
## the flag to the first target. Drawn over everything, so hills never hide
## them. The Orders sheet calls set_preview / clear_preview (orders_sheet.gd).
## Targets: Hold = enemy frontier next to your land, Advance = hostile tiles
## next to it, Take towns = enemy towns of bordering Houses (else where it digs
## in). Cost: one rebuild per change; three small MultiMeshes.

const SHADOW_R := 0.28
const TARGET_R := 0.2
const DOT_R := 0.08
const SPACING := 0.6
const MAX_DOTS := 64
const AFTER_SET_MS := 8000.0

static var _flag := -1
static var _tiles: Array = []
static var _revision := 0

var game: LiveGame
var session: LiveSession
var world: WorldData
var _shadow: MultiMeshInstance3D
var _target: MultiMeshInstance3D
var _dots: MultiMeshInstance3D
var _seen := -1
var _hold_until := 0.0
var _held_flag := -1
var _held_tiles: Array = []


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientOrderMarks"
	_shadow = AmbientKit.layer(self, _diamond(SHADOW_R), AmbientKit.material(Color("120e08"), 0.6, false, true, 10))
	_target = AmbientKit.layer(self, _diamond(TARGET_R), AmbientKit.material(Color("e8573f"), 1.0, false, true, 11))
	_dots = AmbientKit.layer(self, _disc(DOT_R), AmbientKit.material(Color("ffbeaa"), 0.9, false, true, 9))
	session.sent.connect(func(type: String, _fields: Dictionary) -> void:
		if type == "SET_MUSTER" and _flag >= 0 and not _tiles.is_empty():
			_held_flag = _flag
			_held_tiles = _tiles.duplicate()
			_hold_until = Time.get_ticks_msec() + AFTER_SET_MS
			_revision += 1)


## Hook: the Orders sheet, on every repaint with an order picked.
static func set_preview(hub: Orders, flag: int, order: String, house: String) -> void:
	_flag = flag
	_tiles = targets(hub, flag, order, house)
	_revision += 1


static func clear_preview() -> void:
	_flag = -1
	_tiles = []
	_revision += 1


## orderPreview's tiles (ambient_order_targets.gd).
static func targets(hub: Orders, flag: int, order: String, house: String) -> Array:
	return AmbientOrderTargets.targets(hub, flag, order, house)


func _running_flag() -> int:
	var selected: int = game.host.selected
	if selected < 0 or game.orders == null:
		return -1
	var muster: Variant = session.tile(selected).get("muster")
	if muster is Dictionary and String(muster.get("ownerId", "")) == session.self_id and _order_of(muster) != "":
		return selected
	return -1


## runningOrder: the sheet's name for the orders a flag runs; "" for staging or marching.
static func _order_of(muster: Dictionary) -> String:
	var mode := String(muster.get("mode", ""))
	if mode == "HOLD":
		return "hold" if String(muster.get("focus", "")) == "BORDER" else ""
	if mode != "ADVANCE":
		return ""
	var focus := String(muster.get("focus", ""))
	return "towns" if focus == "TOWNS" else ("losses" if focus == "LOSSES" else "advance")


static func _diamond(radius: float) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for corner: Vector3 in [Vector3(radius, 0, 0), Vector3(0, 0, radius), Vector3(-radius, 0, 0), Vector3(radius, 0, 0), Vector3(-radius, 0, 0), Vector3(0, 0, -radius)]:
		tool.add_vertex(corner)
	return tool.commit()


static func _disc(radius: float) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = 0.001
	mesh.radial_segments = 10
	mesh.rings = 1
	return mesh


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	var live := _flag >= 0
	var shown_flag := _flag if live else (_held_flag if now < _hold_until else -1)
	var sel := -1
	if shown_flag < 0:
		sel = _running_flag()  # a selected flag of ours with orders (selectedFlagMarks)
	var key := hash([_revision, live, shown_flag, sel, session.tiles_revision if "tiles_revision" in session else 0, now / 1500 if sel >= 0 else 0])
	if key == _seen:
		return
	_seen = key
	var tiles: Array = _tiles if live else (_held_tiles if shown_flag >= 0 else [])
	if sel >= 0:
		shown_flag = sel
		tiles = AmbientOrderTargets.targets(game.orders, sel, _order_of(session.tile(sel)["muster"]), String(session.tile(sel)["muster"].get("focusOwnerId", "")))
	if shown_flag < 0 or tiles.is_empty():
		for layer: MultiMeshInstance3D in [_shadow, _target, _dots]:
			layer.multimesh.instance_count = 0
		return
	var lift := 0.04
	for layer: MultiMeshInstance3D in [_shadow, _target]:
		layer.multimesh.instance_count = tiles.size()
		for i in tiles.size():
			layer.multimesh.set_instance_transform(i, Transform3D(Basis(), AmbientKit.centre(world, tiles[i], lift)))
	# Dots from the flag to the first target, the short way round the world.
	var size := Vector2(world.width, world.height)
	var from := Vector2(shown_flag % world.width + 0.5, shown_flag / world.width + 0.5)
	var to := Vector2(tiles[0] % world.width + 0.5, tiles[0] / world.width + 0.5)
	var delta := WorldWrap.delta(from, to, size)
	var length := delta.length()
	var gap := length - 2.0 * SHADOW_R
	var dots: Array = []
	if gap > SPACING:
		var count := mini(MAX_DOTS - 1, int(floorf(gap / SPACING)))
		var step := gap / count
		for i in count + 1:
			var along := (SHADOW_R + i * step) / length
			var at := from + delta * along
			at = Vector2(fposmod(at.x, size.x), fposmod(at.y, size.y))
			dots.append(Vector3(at.x, AmbientKit.ground(world, at.x, at.y) + lift, at.y))
	_dots.multimesh.instance_count = dots.size()
	for i in dots.size():
		_dots.multimesh.set_instance_transform(i, Transform3D(Basis(), dots[i]))
