class_name HudPanelDock
extends HudScreenBase
## A legacy #side-panel section hosted by HUD v2 (Economy, Empire Integrity,
## Manpower): docked at the right edge on a desktop (client-hud-v2.css
## `body.hud-v2 #side-panel`, style.css `#side-panel`), a sheet between the
## top bar and the tab bar on a phone (client-hud-v2-compact.css). Draws its
## own head (#side-panel-head: title, .panel-hint, Close) above a scrolling
## body (#side-panel-body, 12px padding). Steampunk look:
## client-steampunk-theme-style.css (#side-panel, .card, .panel-btn).

const BRASS_100 := Color("f4dfa6")
const BRASS_300 := Color("d9ad52")
const BRASS_500 := Color("b8862f")
const BRASS_700 := Color("8a611f")
const PARCHMENT_100 := Color("f2e8d3")
const PARCHMENT_300 := Color("e6d6ae")
const PARCHMENT_MUTED := Color("bda880")
const VERDIGRIS_300 := Color("7fb8a4")
const EMBER_400 := Color("e2793a")
## style.css .economy-line / .defense-line text and the green/red strong tones.
const LINE_TEXT := Color(0.886, 0.925, 0.973, 0.86)
const POSITIVE := Color("7ef0aa")
const NEGATIVE := Color("ff9b9b")
const SHADE := Color(1, 1, 1, 0.04)

static var semibold: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var bold: FontFile = load("res://fonts/spectral-latin-700-normal.woff2")
static var italic: FontFile = load("res://fonts/spectral-latin-400-italic.woff2")

var _scroll_at := 0
var _scroll: ScrollContainer


func dock() -> bool:
	return true


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func opened() -> void:
	_scroll_at = 0
	_show_rivals(false)
	if not host.visibility_changed.is_connected(_on_host_visibility):
		host.visibility_changed.connect(_on_host_visibility)


## The rival tokens hide while a side panel is open on a desktop
## (client-hud-v2.css `.hud-v2-rivals { display: none }`); HudRight redraws
## their visibility 4 times a second, so they are faded instead.
func _show_rivals(shown: bool) -> void:
	var bar := hud()
	var right: Variant = bar.get("_right") if bar != null else null
	if right is Object and right.get("rivals") is Control:
		var rivals: Control = right.get("rivals")
		rivals.modulate.a = 1.0 if shown else 0.0


func _on_host_visibility() -> void:
	if not host.visible:
		_show_rivals(true)


## Where the panel sits: top 128px, right 12px, 430px wide, bottom
## max(16, min(236, 100vh - 648)); a phone's sheet spans the width from under
## the bar (`--v2c-top`) to the tab bar (`--v2c-bottom`).
static func area(view: Vector2, phone: bool, hud: Hud) -> Rect2:
	if phone:
		var top := (hud.safe_top() if hud != null else 0.0) + 56.0
		var bottom := hud.nav_inset() if hud != null else 58.0
		return Rect2(0, top, view.x, view.y - top - bottom)
	var width := minf(430.0, view.x - 20.0)
	var low := maxf(16.0, minf(236.0, view.y - 648.0))
	return Rect2(view.x - 12.0 - width, 128.0, width, view.y - 128.0 - low)


## The section's content, one control per card (economy-panel's grid).
func build_panel(_column: VBoxContainer) -> void:
	pass


func build(body: VBoxContainer) -> void:
	var phone := host.is_phone()
	var frame := PanelContainer.new()
	# #side-panel: 1px brass-700 border, --sp-panel-bg linear-gradient(175deg,
	# rgba(43,32,21,.96), rgba(20,16,10,.98)), 0 12px 40px shadow; the phone
	# sheet (hud-v2-compact) is solid rgb(43,32,21) → rgb(20,16,10) at 145deg
	# with 14px top corners and keeps the border.
	var face := FlowGradientBox.make(Color8(43, 32, 21, 255 if phone else 245), Color8(20, 16, 10, 255 if phone else 250), BRASS_700, 6)
	face.angle_deg = 145.0 if phone else 175.0
	face.inner = Color(0.851, 0.678, 0.322, 0.1)  # inset 0 0 0 1px rgba(217, 173, 82, 0.1)
	face.shadow = Color(0, 0, 0, 0.5)
	face.shadow_size = 20
	face.shadow_offset = Vector2(0, 12)
	if phone:
		face.radii = [14.0, 14.0, 0.0, 0.0]
	frame.add_theme_stylebox_override("panel", face)
	frame.size_flags_vertical = Control.SIZE_EXPAND_FILL
	frame.mouse_filter = Control.MOUSE_FILTER_STOP
	body.add_child(frame)
	var stack := HudKit.column(0)
	frame.add_child(stack)
	stack.add_child(_panel_head(phone))
	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	_scroll.get_v_scroll_bar().value_changed.connect(func(value: float) -> void: _scroll_at = int(value))
	stack.add_child(_scroll)
	var pad := MarginContainer.new()
	pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side: String in ["left", "right", "top", "bottom"]:
		pad.add_theme_constant_override("margin_" + side, 12)
	_scroll.add_child(pad)
	var column := HudKit.column(12)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pad.add_child(column)
	build_panel(column)
	var at := _scroll_at
	if at > 0:
		_restore.call_deferred(at)


func _restore(at: int) -> void:
	if is_instance_valid(_scroll):
		_scroll.scroll_vertical = at


## #side-panel-head: h3 + .panel-hint on the left, Close on the right.
func _panel_head(phone: bool) -> Control:
	var head := PanelContainer.new()
	var line := HudKit.box(Color.TRANSPARENT, BRASS_700, 0)
	line.set_border_width_all(0)
	line.border_width_bottom = 1
	line.content_margin_left = 12
	line.content_margin_right = 12
	line.content_margin_top = 10
	line.content_margin_bottom = 10
	head.add_theme_stylebox_override("panel", line)
	var row := HudKit.row(10)
	head.add_child(row)
	var words := HudKit.column(2)
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var heading := HudKit.label(title(), HudKit.title_font, 19, BRASS_100)
	HudKit.track(heading, 0.19)
	words.add_child(heading)
	if hint() != "":
		var line_hint := HudKit.label(hint(), HudKit.body_regular_font, 12, HudKit.MUTED)
		line_hint.clip_text = true
		line_hint.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		words.add_child(line_hint)
	row.add_child(words)
	var close := panel_button("Close", host.close, phone)
	close.size_flags_horizontal = Control.SIZE_SHRINK_END
	row.add_child(close)
	return head


## .panel-btn: brass-edged leather button (#panel-close is the same face).
static func panel_button(text: String, on_press: Callable, phone := false, size := 12) -> Button:
	var node := Button.new()
	node.text = text
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.add_theme_font_override("font", semibold)
	node.add_theme_font_size_override("font_size", size)
	for state: String in ["normal", "hover", "pressed", "focus", "disabled"]:
		var lit := state in ["hover", "pressed"]
		var style := HudKit.box(Color(0.137, 0.098, 0.059, 0.95) if not lit else Color(0.255, 0.173, 0.094, 0.96), BRASS_300 if lit else BRASS_700, 0, 4)
		style.content_margin_left = 8
		style.content_margin_right = 8
		style.content_margin_top = 6
		style.content_margin_bottom = 6
		node.add_theme_stylebox_override(state, style)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		node.add_theme_color_override(state, PARCHMENT_300)
	if phone:
		node.custom_minimum_size.y = 40
	node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	node.pressed.connect(on_press)
	return node


## .card: 10px radius, brass edge, warm leather fill, 10px padding.
func card_box(gap := 10) -> VBoxContainer:
	var panel := PanelContainer.new()
	# .card: linear-gradient(175deg, rgba(60,41,25,.55), rgba(28,20,12,.7)).
	var face := FlowGradientBox.make(Color8(60, 41, 25, 140), Color8(28, 20, 12, 179), BRASS_700, 10, 10, 10)
	face.angle_deg = 175.0
	panel.add_theme_stylebox_override("panel", face)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var inner := HudKit.column(gap)
	panel.add_child(inner)
	inner.set_meta("card", panel)
	return inner


## Adds a card made with card_box to `column`.
func add_card(column: VBoxContainer, inner: VBoxContainer) -> void:
	column.add_child(inner.get_meta("card"))


## Body text that wraps (.card p / .defense-copy).
func text(value: String, color := PARCHMENT_MUTED, size := 13, font: Font = null) -> Label:
	var label := HudKit.label(value, font if font != null else HudKit.body_regular_font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 40
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


## A rich text block for copy with <em>/<strong> runs.
func rich(bbcode: String, color := PARCHMENT_MUTED, size := 13) -> RichTextLabel:
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.scroll_active = false
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_font_override("normal_font", HudKit.body_regular_font)
	label.add_theme_font_override("bold_font", bold)
	label.add_theme_font_override("italics_font", italic)
	for key: String in ["normal_font_size", "bold_font_size", "italics_font_size"]:
		label.add_theme_font_size_override(key, size)
	label.add_theme_color_override("default_color", color)
	label.text = bbcode
	return label


## A shaded row (.economy-line, .defense-line): label left, figure right.
func shaded_line(left: Control, right: Control, on_tap := Callable()) -> PanelContainer:
	var panel := card(on_tap) if on_tap.is_valid() else PanelContainer.new()
	var face := HudKit.box(SHADE if not on_tap.is_valid() else Color(0.078, 0.063, 0.039, 0.55), Color.TRANSPARENT, 0, 10)
	face.set_border_width_all(0)
	face.content_margin_left = 10
	face.content_margin_right = 10
	face.content_margin_top = 8
	face.content_margin_bottom = 8
	panel.add_theme_stylebox_override("panel", face)
	if on_tap.is_valid():
		var hover: StyleBoxFlat = face.duplicate()
		hover.bg_color = Color(0.235, 0.161, 0.098, 0.7)
		for connection: Dictionary in panel.mouse_entered.get_connections():
			panel.mouse_entered.disconnect(connection["callable"])
		panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", hover))
		for connection: Dictionary in panel.mouse_exited.get_connections():
			panel.mouse_exited.disconnect(connection["callable"])
		panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", face))
	else:
		panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var row := HudKit.row(10)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(left)
	right.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	row.add_child(right)
	panel.add_child(row)
	return panel


## "+150" style figure in the brass a line's <strong> takes.
func strong(value: String, color := BRASS_100, size := 13) -> Label:
	var label := HudKit.label(value, bold, size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func hud() -> Hud:
	return game.host.hud as Hud if game != null and game.host != null else null


## Pans to a tile and selects it, keeping the panel open (the web's focus
## buttons move the camera and select without closing the side panel).
func focus_tile(x: int, y: int) -> void:
	if game == null or session.world == null:
		return
	var index := session.world.index_of(posmod(x, session.world.width), posmod(y, session.world.height))
	game.fly_to(index)
	game.select(index)
	host.refresh()


## focusCameraOnTile: pans to a tile and marks it selected on the map without
## opening its menu (the web's "Show" and weak-tile buttons). Any open tile
## menu closes, so it never names a different tile than the marker.
func look_at_tile(x: int, y: int) -> void:
	if game == null or session.world == null:
		return
	var tx := posmod(x, session.world.width)
	var ty := posmod(y, session.world.height)
	game.fly_to(session.world.index_of(tx, ty))
	var bar := hud()
	if bar != null:
		bar.hide_tile()
	game.host.selected = -1
	game.host.terrain.set_selected_tile(tx, ty)
	host.refresh()


static func grouped(value: float) -> String:
	return num(floorf(value))


## formatCoinPerDay: "+36.4/day" / "−2.0/day".
static func coin_per_day(per_minute: float) -> String:
	var day := per_minute * 1440.0
	return "%s%.1f/day" % ["+" if day >= 0.0 else "−", absf(day)]
