class_name HudMapOverview
extends Control
## Phone map overview (web: client-hud-v2-overlays.ts mapOverviewHtml,
## client-hud-v2-map-overview.css): the minimap full screen on a war table.
## Header "Map" / "Tap a place to go there" / "your view" with "World",
## "Photo mode" and ✕; the map in a brass frame; the "Lens" switch
## Terrain / Diplomacy / Resources under it, with the Resources key while on.
## A tap on the map centres the view there and closes; ✕ and Esc close.

var game: Node
var lens: HudLens
var _column: VBoxContainer
var _head: HBoxContainer
var _frame: Control
var _map: Minimap
var _lenses: VBoxContainer
var _segments: HBoxContainer
var _legend: PanelContainer
var _size := 0.0


func setup(live_game: Node, owner_lens: HudLens) -> void:
	game = live_game
	lens = owner_lens
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	_column = HudKit.column(18)
	_column.alignment = BoxContainer.ALIGNMENT_CENTER
	_column.add_child(_build_head())
	_frame = Control.new()
	_frame.draw.connect(_draw_frame)
	_map = Minimap.new()
	_map.setup(game.world, game.territory)
	_map.follow_explored = true  # framed like the web minimap (client-minimap-view-box.ts)
	_map.set_storm(game.host.fog.texture)
	# Unexplored ground lets the table show through (the web's mix-blend-mode: lighten over black).
	for child in _map.get_children():
		if child is TextureRect and child.texture == game.host.fog.texture:
			var shader := Shader.new()
			shader.code = "shader_type canvas_item;\nvoid fragment() {\n\tCOLOR = vec4(0.051, 0.043, 0.031, 1.0 - texture(TEXTURE, UV).r);\n}\n"
			(child.material as ShaderMaterial).shader = shader
	_map.picked.connect(_on_map_picked)
	_frame.add_child(_map)
	_column.add_child(_frame)
	_column.add_child(_build_lenses())
	add_child(_column)
	lens.overlay.add_minimap(_map)


func _build_head() -> HBoxContainer:
	_head = HudKit.row(12)
	var titles := HudKit.column(0)
	titles.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var title := HudKit.label("Map", HudKit.title_font, 20, HudKit.GOLD_HI)
	HudKit.track(title, 3.2)
	title.add_theme_color_override("font_shadow_color", Color.BLACK)
	title.add_theme_constant_override("shadow_offset_y", 1)
	title.add_theme_constant_override("shadow_offset_x", 0)
	titles.add_child(title)
	var hint := HudKit.label("Tap a place to go there", HudKit.body_font, 13, HudKit.TAN)
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	titles.add_child(hint)
	var key := HudKit.row(6)
	var swatch := PanelContainer.new()
	var box := HudKit.box(Color.TRANSPARENT, Color("#ffd166"), 0, 2)
	box.set_border_width_all(2)
	swatch.add_theme_stylebox_override("panel", box)
	swatch.custom_minimum_size = Vector2(14, 10)
	swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	key.add_child(swatch)
	key.add_child(HudKit.mono("your view", HudKit.MUTED, 11))
	var gap := MarginContainer.new()
	gap.add_theme_constant_override("margin_top", 4)
	gap.add_child(key)
	titles.add_child(gap)
	_head.add_child(titles)
	var world := HudLens.photo_button(true, "World")
	world.pressed.connect(func() -> void: lens.world_map.open(close))
	_head.add_child(world)
	var shot := HudLens.photo_button(true)
	shot.pressed.connect(lens.photo)
	var after := MarginContainer.new()
	after.add_theme_constant_override("margin_left", -6)
	after.add_theme_constant_override("margin_right", -4)
	after.add_child(shot)
	_head.add_child(after)
	var close_button := HudMapOverview.round_close(HudKit.WELL, HudKit.GILT, HudKit.GOLD)
	close_button.pressed.connect(close)
	_head.add_child(close_button)
	for child: Control in [world, shot]:
		child.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return _head


func _build_lenses() -> VBoxContainer:
	_lenses = HudKit.column(8)
	var label := HudKit.label("Lens", HudKit.title_font, 11, HudKit.GOLD)
	HudKit.track(label, 1.76)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lenses.add_child(label)
	var bar := PanelContainer.new()
	var style := HudKit.box(Color(15 / 255.0, 13 / 255.0, 10 / 255.0, 0.92), HudKit.GILT, 3, 12)
	style.shadow_color = Color(0, 0, 0, 0.55)
	style.shadow_size = 11
	style.shadow_offset = Vector2(0, 8)
	bar.add_theme_stylebox_override("panel", style)
	_segments = HudKit.row(3)
	for entry: Array in HudLens.LENSES:
		var item := _segment(String(entry[0]), String(entry[1]))
		_segments.add_child(item)
	bar.add_child(_segments)
	_lenses.add_child(bar)
	return _lenses


## .v2c-map-segments .hud-v2-lens-item: icon over label, gold when on.
func _segment(id: String, text: String) -> Button:
	var item := Button.new()
	item.set_meta("lens", id)
	item.focus_mode = Control.FOCUS_NONE
	item.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	item.custom_minimum_size = Vector2(0, 52)
	item.clip_contents = true
	var stack := HudKit.column(4)
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	stack.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	stack.add_child(HudKit.icon("lens-%s.svg" % id, 20))
	var word := HudKit.label(text, HudKit.title_font, 12, HudKit.TAN)
	HudKit.track(word, 0.48)
	word.name = "Word"
	word.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(word)
	item.add_child(stack)
	item.pressed.connect(func() -> void: lens.pick(id))
	return item


func refresh() -> void:
	if _segments == null:
		return
	for item: Button in _segments.get_children():
		var on: bool = String(item.get_meta("lens")) == lens.overlay.mode
		for state: String in ["normal", "hover", "pressed", "focus"]:
			var style := HudKit.box(Color("#2a2216") if on else Color.TRANSPARENT, HudKit.GOLD if on else Color.TRANSPARENT, 0, 9)
			style.set_border_width_all(1 if on else 0)
			if on:
				style.bg_color = Color("#322815")
			item.add_theme_stylebox_override(state, style)
		(item.find_child("Word", true, false) as Label).add_theme_color_override("font_color", HudKit.GOLD_HI if on else HudKit.TAN)
	var want := lens.overlay.mode == "resources"
	if want and _legend == null and _size > 0.0:
		_legend = HudLens.legend_panel(true, _size)
		_legend.visible = true
		_lenses.add_child(_legend)
	elif not want and _legend != null:
		_legend.queue_free()
		_legend = null


## .v2c-map-close / .world-map-close: a 44px round "✕".
static func round_close(fill: Color, border: Color, ink: Color) -> Button:
	var node := Button.new()
	node.text = "✕"
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.custom_minimum_size = Vector2(44, 44)
	node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	node.add_theme_font_size_override("font_size", 16)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var style := HudKit.box(Color("#2a2216") if state == "pressed" else fill, border, 0, 22)
		style.shadow_color = Color(0, 0, 0, 0.5)
		style.shadow_size = 6
		style.shadow_offset = Vector2(0, 4)
		node.add_theme_stylebox_override(state, style)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, ink)
	return node


func open() -> void:
	visible = true
	move_to_front()
	lens.world_map.move_to_front()
	refresh()


func close() -> void:
	visible = false


func _on_map_picked(at: Vector2) -> void:
	lens.hud.minimap_picked.emit(at)
	close()


func _process(_delta: float) -> void:
	if not visible:
		return
	if not lens.hud._phone:
		close()
		return
	var view := get_viewport_rect().size
	var inset: Rect2 = lens.hud._insets()
	var map_size := minf(view.x - 32.0, view.y - inset.position.y - inset.size.y - 250.0)
	if map_size != _size:
		_size = map_size
		if _legend != null:
			_legend.queue_free()
			_legend = null
		refresh()
	_head.custom_minimum_size = Vector2(map_size, 0)
	_lenses.custom_minimum_size = Vector2(map_size, 0)
	_frame.custom_minimum_size = Vector2(map_size, map_size)
	_frame.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	# The web overview is the minimap canvas itself, square, inside its 2px border.
	var inner := Vector2(map_size - 4.0, map_size - 4.0)
	if _map.size != inner:
		_map.size = inner
		_map._explored_count = -1  # refit the view box to the new shape
	_map.position = Vector2(2.0, 2.0)
	_map.frame_explored(game.session.explored)
	_map.set_view(Vector3(lens.hud._minimap._focus.x, 0, lens.hud._minimap._focus.y), lens.hud._minimap._extent)
	_column.reset_size()
	_column.size.x = map_size
	_column.position = Vector2((view.x - map_size) * 0.5, inset.position.y + 16.0 + maxf(0.0, (view.y - inset.position.y - inset.size.y - 32.0 - _column.size.y) * 0.5))
	queue_redraw()


## The war table: dark leather, a faint 28px survey grid, lit from the middle.
func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#0d0b08"))
	var grid := Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.055)
	var y := size.y
	while y > 0.0:
		draw_line(Vector2(0, y), Vector2(size.x, y), grid, 1.0)
		y -= 28.0
	var x := 0.0
	while x < size.x:
		draw_line(Vector2(x, 0), Vector2(x, size.y), grid, 1.0)
		x += 28.0
	var centre := Vector2(size.x * 0.5, size.y * 0.45)
	for i in 12:
		var t := float(i) / 12.0
		draw_circle(centre, size.length() * 0.31 * (1.0 - t), Color(58 / 255.0, 46 / 255.0, 26 / 255.0, 0.05), true, -1.0, true)


func _draw_frame() -> void:
	var r := Rect2(Vector2.ZERO, _frame.size)
	_frame.draw_rect(r.grow(5.0), HudKit.GILT, false, 1.0)
	_frame.draw_rect(r.grow(2.0), Color("#1a150d"), false, 4.0)
	_frame.draw_rect(r.grow(-1.0), HudKit.GOLD, false, 2.0)


func _input(event: InputEvent) -> void:
	if visible and not lens.world_map.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		close()
		get_viewport().set_input_as_handled()
