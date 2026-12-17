class_name HudWorldMap
extends Control
## The "World" map (web: client-world-map/client-world-map.ts, -pixels.ts,
## -geometry.ts, client-world-map.css): the whole world over the map. Fog
## everywhere the player has not explored, explored ground in dimmed terrain,
## held tiles in full, the player's own land in their colour, the current view
## outlined. Tap a place to go there; ✕, Esc and a tap off the world close it.
## The picture is one pixel per tile, rebuilt on open and at most every 0.5 s
## while tiles change; each frame only draws it scaled.

const FOG := Color8(34, 30, 24)
const TERRAIN_RGB := {
	WorldData.TERRAIN_LAND: Color8(77, 151, 106),
	WorldData.TERRAIN_MOUNTAIN: Color8(139, 141, 146),
	WorldData.TERRAIN_COASTAL_SEA: Color8(31, 110, 160),
	WorldData.TERRAIN_SEA: Color8(11, 61, 145),
}
const FOGGED_KEEP := 0.5
const OWN_TINT := 0.72
const EDGE := Color("#6b5630")

signal picked

var game: Node
var lens: HudLens
var _panel: PanelContainer
var _canvas: Control
var _image: Image
var _texture: ImageTexture
var _stale := true
var _built_at := -10.0
var _own_swatch: PanelContainer
var _key_row: HBoxContainer
var _head: HBoxContainer
var _on_picked := Callable()


func setup(live_game: Node, owner_lens: HudLens) -> void:
	game = live_game
	lens = owner_lens
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	var world: WorldData = game.world
	_image = Image.create_empty(world.width, world.height, false, Image.FORMAT_RGB8)
	_texture = ImageTexture.create_from_image(_image)
	_panel = PanelContainer.new()
	var style := HudKit.box(Color("#0d0b08"), EDGE, 12, 10)
	style.shadow_color = Color(0, 0, 0, 0.75)
	style.shadow_size = 25
	style.shadow_offset = Vector2(0, 18)
	_panel.add_theme_stylebox_override("panel", style)
	var column := HudKit.column(10)
	column.name = "Column"
	_head = HudKit.row(12)
	var titles := HudKit.column(2)
	titles.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var title := HudKit.label("World", HudKit.title_font, 18, HudKit.GOLD_HI)
	HudKit.track(title, 2.5)
	titles.add_child(title)
	titles.add_child(HudKit.label("Tap a place to go there", HudKit.body_font, 13, Color("#c9bfa8")))
	_head.add_child(titles)
	_key_row = HudKit.row(12)
	_own_swatch = _key_swatch(Color("#d9b25c"), true)
	_key_row.add_child(_key(_own_swatch, "your land"))
	_key_row.add_child(_key(_key_swatch(Color("#fff0b4"), false), "your view"))
	_head.add_child(_key_row)
	var close := HudMapOverview.round_close(Color("#17130d"), EDGE, HudKit.GOLD)
	close.pressed.connect(close_map)
	_head.add_child(close)
	column.add_child(_head)
	_canvas = Control.new()
	_canvas.mouse_filter = Control.MOUSE_FILTER_STOP
	_canvas.draw.connect(_draw_world)
	_canvas.gui_input.connect(_canvas_input)
	column.add_child(_canvas)
	_panel.add_child(column)
	add_child(_panel)
	game.session.tiles_changed.connect(func(_i: PackedInt32Array) -> void: _stale = true)


func _key_swatch(color: Color, filled: bool) -> PanelContainer:
	var chip := PanelContainer.new()
	var style := HudKit.box(color if filled else Color.TRANSPARENT, color, 0, 2)
	style.set_border_width_all(0 if filled else 2)
	chip.add_theme_stylebox_override("panel", style)
	chip.custom_minimum_size = Vector2(12, 10 if filled else 8)
	chip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return chip


func _key(chip: Control, text: String) -> HBoxContainer:
	var row := HudKit.row(6)
	row.add_child(chip)
	row.add_child(HudKit.mono(text, Color("#a99f88"), 11))
	return row


func is_open() -> bool:
	return visible


func open(on_picked := Callable()) -> void:
	_on_picked = on_picked
	visible = true
	move_to_front()
	_stale = true
	_rebuild()


func close_map() -> void:
	visible = false
	_on_picked = Callable()


func _process(_delta: float) -> void:
	if not visible:
		return
	_layout()
	var now := Time.get_ticks_msec() / 1000.0
	if _stale and now - _built_at >= 0.5:
		_rebuild()
	_canvas.queue_redraw()


func _layout() -> void:
	var view := get_viewport_rect().size
	var inset: Rect2 = lens.hud._insets()
	var narrow := view.x <= 520.0
	var avail := Vector2(view.x - inset.position.x - inset.size.x - 24.0, view.y - inset.position.y - inset.size.y - 24.0)
	var width := minf(1100.0, avail.x)
	var pad := 10.0 if narrow else 12.0
	var style: StyleBoxFlat = _panel.get_theme_stylebox("panel")
	style.set_content_margin_all(pad)
	(_panel.get_node("Column") as VBoxContainer).add_theme_constant_override("separation", 8 if narrow else 10)
	# On a phone the key drops under the title (.world-map-key order 3).
	var titles: Control = _head.get_child(0)
	if narrow and _key_row.get_parent() == _head:
		_head.remove_child(_key_row)
		titles.add_child(_key_row)
	elif not narrow and _key_row.get_parent() != _head:
		_key_row.get_parent().remove_child(_key_row)
		_head.add_child(_key_row)
		_head.move_child(_key_row, 1)
	if narrow:
		titles.move_child(_key_row, titles.get_child_count() - 1)
	var inner := width - pad * 2.0
	var canvas_h := minf(inner * 0.5, view.y - 120.0)
	_canvas.custom_minimum_size = Vector2(inner, canvas_h)
	_panel.size = Vector2(width, 0)
	_panel.reset_size()
	_panel.size.x = width
	_panel.position = Vector2(inset.position.x + 12.0 + (avail.x - width) * 0.5, inset.position.y + 12.0 + (avail.y - _panel.size.y) * 0.5)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color(6 / 255.0, 5 / 255.0, 3 / 255.0, 0.82))


func _world_rect() -> Rect2:
	var area := _canvas.size
	var world: WorldData = game.world
	if area.x <= 0.0 or area.y <= 0.0:
		return Rect2()
	var scale := minf(area.x / world.width, area.y / world.height)
	var fit := Vector2(world.width, world.height) * scale
	return Rect2((area - fit) * 0.5, fit)


## buildDiscoveredLayer + buildWorldMapPixels.
func _rebuild() -> void:
	_stale = false
	_built_at = Time.get_ticks_msec() / 1000.0
	var world: WorldData = game.world
	var explored: PackedByteArray = game.host.fog.explored
	var count := world.width * world.height
	var bytes := PackedByteArray()
	bytes.resize(count * 3)
	var fog := [FOG.r8, FOG.g8, FOG.b8]
	var dim := {}
	for code: int in TERRAIN_RGB:
		var c: Color = TERRAIN_RGB[code]
		dim[code] = [int(c.r8 * FOGGED_KEEP), int(c.g8 * FOGGED_KEEP), int(c.b8 * FOGGED_KEEP)]
	var has_fog := explored.size() == count
	for index in count:
		var rgb: Array = dim.get(world.terrain[index], fog) if (not has_fog or explored[index] == 1) else fog
		bytes[index * 3] = rgb[0]
		bytes[index * 3 + 1] = rgb[1]
		bytes[index * 3 + 2] = rgb[2]
	var territory: Territory = game.territory
	var me: String = game.session.self_id
	var own: Color = territory.colors[territory.ids[me]] if territory.ids.has(me) else Color("#ffd166")
	var tiles: Dictionary = game.session.tiles
	for index: int in tiles:
		if index < 0 or index >= count or (has_fog and explored[index] != 1):
			continue
		var state: Dictionary = tiles[index]
		var base: Color = TERRAIN_RGB.get(world.terrain[index], FOG)
		var fogged := bool(state.get("fogged", false))
		var owner: Variant = state.get("ownerId")
		if owner is String and owner == me and not fogged:
			base = base.lerp(own, OWN_TINT)
		elif fogged:
			base = Color(base.r * FOGGED_KEEP, base.g * FOGGED_KEEP, base.b * FOGGED_KEEP)
		bytes[index * 3] = base.r8
		bytes[index * 3 + 1] = base.g8
		bytes[index * 3 + 2] = base.b8
	_image.set_data(world.width, world.height, false, Image.FORMAT_RGB8, bytes)
	_texture.update(_image)
	var swatch: StyleBoxFlat = _own_swatch.get_theme_stylebox("panel")
	swatch.bg_color = own
	swatch.border_color = own


func _draw_world() -> void:
	var r := _world_rect()
	if r.size.x <= 0.0:
		return
	var world: WorldData = game.world
	var ui := maxf(1.0, r.size.x / 640.0)
	_canvas.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_canvas.draw_texture_rect(_texture, r, false)
	_canvas.draw_rect(r.grow(-0.75 * ui), Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.85), false, 1.5 * ui)
	var map: Minimap = lens.hud._minimap
	var focus: Vector2 = map._focus
	var half := Vector2(map._extent, map._extent * 0.6)
	var s := r.size / Vector2(world.width, world.height)
	# A view across the world's edge shows on both sides (the world wraps).
	for piece in WorldWrap.pieces(Rect2(focus - half, half * 2.0), Vector2(world.width, world.height)):
		var view := Rect2(r.position + piece.position * s, (piece.size * s).max(Vector2(2, 2)))
		_canvas.draw_rect(view, Color(1.0, 240 / 255.0, 180 / 255.0, 0.95), false, 1.5 * ui)
	_canvas.draw_circle(r.position + focus * s, 2.5 * ui, Color("#ffd166"), true, -1.0, true)


func _canvas_input(event: InputEvent) -> void:
	var tap: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
	if not tap:
		return
	_canvas.accept_event()
	var r := _world_rect()
	var world: WorldData = game.world
	var done := _on_picked
	close_map()
	if r.size.x <= 0.0 or not r.has_point(event.position):
		return
	var at: Vector2 = ((event.position - r.position) / r.size * Vector2(world.width, world.height)).floor() + Vector2(0.5, 0.5)
	lens.hud.minimap_picked.emit(at)
	picked.emit()
	if done.is_valid():
		done.call()


func _gui_input(event: InputEvent) -> void:
	# The dark backdrop around the panel closes it.
	var tap: bool = (event is InputEventMouseButton and event.pressed) or (event is InputEventScreenTouch and event.pressed)
	if tap and not _panel.get_global_rect().has_point(event.position):
		accept_event()
		close_map()


func _input(event: InputEvent) -> void:
	if visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		close_map()
		get_viewport().set_input_as_handled()
