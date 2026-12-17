class_name HudLens
extends Control
## Map lenses (web: client-hud-v2-overlays.ts, .hud-v2-lens-* in
## client-hud-v2.css and client-hud-v2-compact.css). Desktop: a round 36px
## button notched into the minimap's top edge opens "Terrain", "Diplomacy",
## "Resources", "Photo mode" beside the minimap; the Resources lens shows its
## key there while the list is closed. Phone: a 44px button bottom left above
## the tab bar opens the "Map" overview (hud_map_overview.gd) instead.

const LENSES := [["terrain", "Terrain"], ["diplomacy", "Diplomacy"], ["resources", "Resources"]]
const ON_FILL := Color("#2a2216")

var game: Node
var hud: Hud
var overlay := LensOverlay.new()
var menu_open := false
var overview: HudMapOverview
var world_map: HudWorldMap
var hint: HudWorldHint
var _button: LensButton
var _menu: PanelContainer
var _legend: PanelContainer


## Hook: live_game.gd setup.
static func attach(live_game: Node) -> HudLens:
	var lens := HudLens.new()
	lens.game = live_game
	lens.hud = live_game.host.hud
	lens.name = "HudLens"
	lens.hud.add_child(lens)
	return lens


## The lens host on a HUD (null before live play attaches it).
static func of(bar: Node) -> HudLens:
	return bar.get_node_or_null("HudLens") as HudLens if bar != null else null


## Integrity panel hook: the weak-tile highlight on or off.
static func set_weak(bar: Node, on: bool) -> void:
	var lens := HudLens.of(bar)
	if lens != null:
		if on:
			lens.overlay.show_weak()
		else:
			lens.overlay.hide_weak()


func _ready() -> void:
	name = "HudLens"
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.setup(game.session, game.territory, game.host.terrain.material)
	overlay.add_minimap(hud._minimap)
	overlay.weak = WeakOverlay.new()
	overlay.weak.setup(game.session, game.world)
	game.host.add_child(overlay.weak)
	_button = LensButton.new()
	_button.pressed.connect(_on_button)
	add_child(_button)
	_menu = _build_menu()
	add_child(_menu)
	_legend = HudLens.legend_panel(false)
	add_child(_legend)
	world_map = HudWorldMap.new()
	world_map.setup(game, self)
	overview = HudMapOverview.new()
	overview.setup(game, self)
	# Over the whole HUD (web z-index 60 and 90): its own canvas layer.
	var top := CanvasLayer.new()
	top.layer = hud.layer + 1
	add_child(top)
	top.add_child(overview)
	top.add_child(world_map)
	hint = HudWorldHint.new()
	hint.setup(self)
	top.add_child(hint)
	for control: Control in [_button, _menu, _legend, overview, world_map, hint]:
		hud.blockers.append(control)
	overlay.changed.connect(func(_mode: String) -> void: _refresh())
	_refresh()
	var wanted := String(game.host._args.get("lens", ""))
	if wanted != "":
		_open_test(wanted)


## Test runs: --lens=terrain|diplomacy|resources picks a lens; menu, map and
## world open the desktop list, the phone overview and the world map.
func _open_test(wanted: String) -> void:
	await get_tree().create_timer(3.0).timeout
	for part in wanted.split(","):
		match part:
			"menu":
				menu_open = true
				_refresh()
			"map":
				overview.open()
			"world":
				world_map.open()
			"hint":
				hint.set_meta("hold", true)  # stays up for the snapshot
				hint.show_hint()
			"weak":
				overlay.show_weak()
			_:
				overlay.set_mode(part)


func _on_button() -> void:
	if hud._phone:
		overview.open()
		return
	menu_open = not menu_open
	_refresh()


func pick(mode: String) -> void:
	menu_open = false
	overlay.set_mode(mode)
	_refresh()


func photo() -> void:
	menu_open = false
	overview.close()
	_refresh()
	if FlowGame.current != null and FlowGame.current.photo != null:
		FlowGame.current.photo.toggle()


func _refresh() -> void:
	var icon := "lens.svg" if overlay.mode == "terrain" else "lens-%s.svg" % overlay.mode
	_button.set_state(icon, overlay.mode != "terrain", menu_open)
	_menu.visible = menu_open and not hud._phone
	_legend.visible = not menu_open and not hud._phone and overlay.mode == "resources"
	for item: Control in _menu.get_child(0).get_children():
		if item.has_meta("lens"):
			_style_item(item as Button, String(item.get_meta("lens")) == overlay.mode)
	overview.refresh()


func _process(_delta: float) -> void:
	var view := get_viewport_rect().size
	var phone: bool = hud._phone
	var shown: bool = hud._screen == "" and (hud._tab_bar.visible if phone else hud._minimap_frame.visible)
	_button.visible = shown and not overview.visible
	if not shown and menu_open:
		menu_open = false
		_refresh()
	if phone:
		var inset: Rect2 = hud._insets()
		_button.size = Vector2(44, 44)
		_button.position = Vector2(inset.position.x + 10.0, view.y - inset.size.y - 58.0 - 12.0 - 44.0)
		if _menu.visible or _legend.visible:
			_refresh()
		return
	var frame: Rect2 = hud._minimap_frame.get_global_rect()
	_button.size = Vector2(36, 36)
	_button.position = Vector2(frame.position.x + frame.size.x * 0.5 - 18.0, frame.position.y - 18.0)
	var beside := Vector2(frame.end.x + 8.0, frame.position.y)
	_menu.position = beside
	_legend.position = beside
	if not shown:
		_legend.visible = false
	elif overlay.mode == "resources" and not menu_open:
		_legend.visible = true


func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE and menu_open:
		menu_open = false
		_refresh()
		get_viewport().set_input_as_handled()
		return
	# A press anywhere else folds the list.
	var press: bool = (event is InputEventMouseButton and event.pressed) or (event is InputEventScreenTouch and event.pressed)
	if press and menu_open:
		var at: Vector2 = event.position
		if not _menu.get_global_rect().has_point(at) and not _button.get_global_rect().has_point(at):
			menu_open = false
			_refresh()


func _build_menu() -> PanelContainer:
	var panel := PanelContainer.new()
	var style := HudKit.box(HudKit.INK, HudKit.GILT, 6)
	panel.add_theme_stylebox_override("panel", style)
	panel.custom_minimum_size = Vector2(150, 0)
	var list := HudKit.column(2)
	for lens: Array in LENSES:
		var item := HudLens.lens_item(String(lens[0]), String(lens[1]), 18)
		item.pressed.connect(pick.bind(String(lens[0])))
		list.add_child(item)
	var shot := HudLens.photo_button(false)
	shot.pressed.connect(photo)
	var gap := MarginContainer.new()
	gap.add_theme_constant_override("margin_top", 4)
	gap.add_child(shot)
	list.add_child(gap)
	panel.add_child(list)
	panel.visible = false
	return panel


## .hud-v2-lens-item: icon and label, a gold bar on the left when on.
static func lens_item(id: String, text: String, icon_px: int) -> Button:
	var item := Button.new()
	item.set_meta("lens", id)
	item.focus_mode = Control.FOCUS_NONE
	item.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	item.custom_minimum_size = Vector2(0, 32)
	var row := HudKit.row(8)
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	row.offset_left = 12
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(HudKit.icon("lens-%s.svg" % id, icon_px))
	var word := HudKit.label(text, HudKit.body_font, 13, HudKit.TAN)
	word.name = "Word"
	row.add_child(word)
	item.add_child(row)
	_style_item(item, false)
	return item


static func _style_item(item: Button, on: bool) -> void:
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var fill := ON_FILL if on else (HudKit.WELL if state == "hover" else Color.TRANSPARENT)
		var style := HudKit.box(fill, Color.TRANSPARENT, 0)
		style.set_border_width_all(0)
		style.border_width_left = 2
		style.border_color = HudKit.GOLD if on else Color.TRANSPARENT
		item.add_theme_stylebox_override(state, style)
	var word: Label = item.find_child("Word", true, false)
	if word != null:
		word.add_theme_color_override("font_color", HudKit.GOLD_HI if on else HudKit.TAN)


## .hud-v2-photo-btn: "Photo mode". `head` is the phone overview's gold 44px one.
static func photo_button(head: bool, text := "Photo mode") -> Button:
	var node := HudKit.plain_button(Color.TRANSPARENT, HudKit.GILT if head else HudKit.LINE, HudKit.GILT if head else HudKit.LINE, 10)
	node.text = text
	node.alignment = HORIZONTAL_ALIGNMENT_CENTER if head else HORIZONTAL_ALIGNMENT_LEFT
	node.add_theme_font_override("font", HudKit.body_font)
	node.add_theme_font_size_override("font_size", 12)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, HudKit.GOLD if head else HudKit.TAN)
	node.custom_minimum_size = Vector2(0, 44 if head else 32)
	return node


## .hud-v2-lens-legend: the Resources key. `grid` is the overview's
## auto-fill grid (96px columns) instead of the floating list.
static func legend_panel(grid: bool, width := 0.0) -> PanelContainer:
	var panel := PanelContainer.new()
	var style := HudKit.box(HudKit.INK, HudKit.GILT, 6)
	style.content_margin_left = 8
	style.content_margin_right = 8
	panel.add_theme_stylebox_override("panel", style)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	# Spectral's tall line box: negative gaps give the web's 11px rows 3px apart.
	var keys: Container = HudKit.column(-3)
	if grid:
		var cells := GridContainer.new()
		cells.columns = maxi(1, int((width - 16.0) / 96.0))
		cells.add_theme_constant_override("v_separation", -3)
		cells.add_theme_constant_override("h_separation", 3)
		keys = cells
	else:
		panel.custom_minimum_size = Vector2(130, 0)
	for entry: Array in LensOverlay.RESOURCES:
		var row := HudKit.row(6)
		row.custom_minimum_size = Vector2(93 if grid else 0, 0)
		var chip := PanelContainer.new()
		var swatch := HudKit.box(Color(String(entry[2])), Color(0, 0, 0, 0.5), 0)
		chip.add_theme_stylebox_override("panel", swatch)
		chip.custom_minimum_size = Vector2(10, 10)
		chip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.add_child(chip)
		row.add_child(HudKit.label(String(entry[1]), HudKit.body_font, 11, HudKit.TAN))
		keys.add_child(row)
	var column := HudKit.column(0)
	column.add_child(keys)
	column.add_child(HudKit.label("Tiles in sight only", HudKit.body_font, 9, HudKit.MUTED))
	panel.add_child(column)
	panel.visible = false
	return panel


## .hud-v2-lens-btn: a round chip with a dark ring, gold when open or on.
class LensButton extends Control:
	signal pressed
	var _icon: TextureRect
	var _on := false
	var _open := false
	var _hover := false

	func _ready() -> void:
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		mouse_entered.connect(_set_hover.bind(true))
		mouse_exited.connect(_set_hover.bind(false))
		resized.connect(_center)

	func _set_hover(on: bool) -> void:
		_hover = on
		queue_redraw()

	func set_state(file: String, on: bool, open: bool) -> void:
		_on = on
		_open = open
		if _icon != null:
			_icon.queue_free()
		_icon = HudKit.icon(file, 20)
		add_child(_icon)
		_center()
		queue_redraw()

	func _center() -> void:
		if _icon != null:
			_icon.size = Vector2(20, 20)
			_icon.position = (size - _icon.size) * 0.5

	func _draw() -> void:
		var r := size.x * 0.5
		var c := size * 0.5
		var phone := size.x > 40.0
		if phone:
			for i in 4:
				draw_circle(c + Vector2(0, 4), r + 3.0 - i, Color(0, 0, 0, 0.12), true, -1.0, true)
		else:
			draw_circle(c, r + 3.0, HudKit.INK_SOLID, true, -1.0, true)
		draw_circle(c, r, HudLens.ON_FILL if _on else HudKit.CHIP, true, -1.0, true)
		var edge := HudKit.GOLD_HI if _on else (HudKit.GOLD if _open or _hover else HudKit.GILT)
		draw_circle(c, r - 1.0, edge, false, 2.0, true)

	func _gui_input(event: InputEvent) -> void:
		var tap: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
		if tap and event.position.distance_to(size * 0.5) <= size.x * 0.5 + 1.0:
			accept_event()
			pressed.emit()
