class_name AmbientRelicHints
extends Node3D
## M45 survey signatures (client-relic-overlay/relic-hints-3d.ts): the server's
## player.relicMapHints list; each RESOURCE hint draws a dark round plate with
## "Ti" / "Cr" / "Um" on its tile, also on ground still under the storm
## (shouldDrawRelicHint). Transponders and rival wakes are named plates
## elsewhere and are not drawn here. Each label is a canvas texture painted
## once (a SubViewport drawing the web's disc and text, rendered a single
## time), shared by one MultiMesh per resource; rebuilt when the list changes.

const SIZE := 0.32
const LIFT := 0.12
const LABELS := {"TITANIUM": "Ti", "CRYSTAL": "Cr", "UMBRITE": "Um"}
const MOVE_TILES := 6.0

## The web's 64 px canvas: dark disc, pale rim, bold label.
class Plate extends Control:
	var label := ""

	func _draw() -> void:
		draw_circle(Vector2(32, 32), 29.0, Color("202b2b"))
		draw_arc(Vector2(32, 32), 29.0, 0.0, TAU, 48, Color("b5c4af"), 3.0, true)
		var font: Font = ThemeDB.fallback_font
		var width := font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 26).x
		draw_string(font, Vector2(32.0 - width * 0.5, 41.0), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Color("eee7cd"))

var game: LiveGame
var session: LiveSession
var world: WorldData
var _layers := {}
var _dirty := true
var _built_focus := Vector2(-1000, -1000)


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientRelicHints"
	for resource: String in LABELS:
		var port := SubViewport.new()
		port.size = Vector2i(64, 64)
		port.transparent_bg = true
		port.render_target_update_mode = SubViewport.UPDATE_ONCE
		var plate := Plate.new()
		plate.label = LABELS[resource]
		plate.size = Vector2(64, 64)
		port.add_child(plate)
		add_child(port)
		var mat := AmbientKit.material(Color.WHITE, 1.0, false, true, 3)
		mat.albedo_texture = port.get_texture()
		_layers[resource] = AmbientKit.layer(self, AmbientKit.flat(Vector2(SIZE, SIZE)), mat)
	session.player_changed.connect(func() -> void: _dirty = true)
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _dirty = true)


func _process(_delta: float) -> void:
	var focus: Vector3 = game.host.rig.focus
	var at := Vector2(focus.x, focus.z)
	if _dirty or at.distance_to(_built_focus) > MOVE_TILES:
		_rebuild(at)


func _rebuild(focus: Vector2) -> void:
	_dirty = false
	_built_focus = focus
	var list: Variant = session.player.get("relicMapHints")
	var spots := {"TITANIUM": [], "CRYSTAL": [], "UMBRITE": []}
	if list is Array and list.size() <= 4096:
		for hint: Variant in list:
			if not hint is Dictionary or String(hint.get("kind", "")) != "RESOURCE" or not LABELS.has(String(hint.get("resource", ""))):
				continue
			var x := int(hint.get("x", -1))
			var y := int(hint.get("y", -1))
			if x < 0 or y < 0 or x >= world.width or y >= world.height:
				continue
			var index := world.index_of(x, y)
			var wonder: Variant = session.tile(index).get("naturalWonder")
			if wonder is Dictionary and WldRelics.depleted(wonder):
				continue  # the relic there is depleted
			spots[String(hint["resource"])].append(index)
	for resource: String in spots:
		var multimesh: MultiMesh = _layers[resource].multimesh
		multimesh.instance_count = spots[resource].size()
		for i in spots[resource].size():
			multimesh.set_instance_transform(i, Transform3D(Basis(), AmbientKit.centre(world, spots[resource][i], LIFT)))
