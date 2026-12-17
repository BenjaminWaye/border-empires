class_name HudScreenBase
extends RefCounted
## One sheet's content, plus the row, label and number helpers the sheets
## share. HudScreens owns the frame and calls build() whenever a signal the
## sheet listens to fires.

const DIM_BORDER := Color(0.27, 0.23, 0.13)
const GOOD := Color(0.56, 0.78, 0.47)
const RESOURCES := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]

var session: LiveSession
var game: LiveGame
var host: HudScreens
var name := ""


func title() -> String:
	return name


## Short figures shown beside the title.
func note() -> String:
	return ""


## The figures with styling, as BBCode ("Next [b][color=#f0cf82]40 Coin[/color][/b] · 1 / 42");
## "" to show note() as plain text.
func note_rich() -> String:
	return ""


## The muted line beside the title (.v2s-hint).
func hint() -> String:
	return ""


## True for a drawer over the live map (Chronicle) instead of a framed screen.
func drawer() -> bool:
	return false


## True for a legacy side panel docked at the right edge (a phone sheet),
## which draws its own head; see HudPanelDock.
func dock() -> bool:
	return false


## True when the screen lays out the whole body itself (own scrolling, fixed
## panels); otherwise the body scrolls as one column.
func fills() -> bool:
	return false


## Widest the body grows, centred; 0 for the full width.
func max_width() -> float:
	return 900.0


## Which changes redraw this sheet: "player", "tech", "social", "standings",
## "tiles", "notice".
func listens() -> Array:
	return []


## Seconds between redraws for countdowns; 0 for none.
func interval() -> float:
	return 0.0


func opened() -> void:
	pass


func build(_body: VBoxContainer) -> void:
	pass


## A strip under the scrolling body that is built once per opening, for
## inputs that must keep their focus across redraws.
func build_footer(_footer: VBoxContainer) -> void:
	pass


func section(body: Control, text: String, right := "") -> void:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_top", 6 if body.get_child_count() > 0 else 0)
	var line := PanelContainer.new()
	var style := HudKit.box(Color.TRANSPARENT, DIM_BORDER, 0)
	style.set_border_width_all(0)
	style.border_width_bottom = 1
	style.content_margin_bottom = 4
	line.add_theme_stylebox_override("panel", style)
	var row := HudKit.row(8)
	var head := HudKit.heading(text)
	head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(head)
	if right != "":
		row.add_child(HudKit.mono(right, HudKit.MUTED, 10))
	line.add_child(row)
	wrap.add_child(line)
	body.add_child(wrap)


func empty(body: Control, text: String) -> void:
	body.add_child(HudKit.mono(text, HudKit.MUTED, 11))


## A row panel. With `on_tap` it lights on hover and answers a click; clicks
## pass on to the scroll area so a drag still scrolls.
func card(on_tap := Callable(), lit := false) -> PanelContainer:
	var panel := PanelContainer.new()
	var plain := HudKit.box(Color(0.12, 0.1, 0.06, 0.96) if lit else HudKit.PANEL_RAISED, HudKit.GILT if lit else DIM_BORDER, 8)
	plain.content_margin_left = 10
	plain.content_margin_right = 10
	panel.add_theme_stylebox_override("panel", plain)
	if not on_tap.is_valid():
		panel.mouse_filter = Control.MOUSE_FILTER_PASS
		return panel
	var hover: StyleBoxFlat = plain.duplicate()
	hover.bg_color = Color(0.13, 0.11, 0.07)
	hover.border_color = HudKit.GILT
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	panel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", hover))
	panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", plain))
	var pressed_at := [Vector2.INF]
	panel.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				pressed_at[0] = event.global_position
			elif pressed_at[0].distance_to(event.global_position) < 10.0:
				pressed_at[0] = Vector2.INF
				on_tap.call())
	return panel


## A name that takes the spare width and is cut with an ellipsis.
func name_label(text: String, color := HudKit.TEXT, size := 15) -> Label:
	var label := HudKit.label(text, HudKit.body_font, size, color)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.clip_text = true
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func figure(text: String, color := HudKit.TEXT, size := 11, width := 0.0) -> Label:
	var label := HudKit.mono(text, color, size)
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if width > 0.0:
		label.custom_minimum_size.x = width
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	return label


func wrapped(text: String, color := HudKit.MUTED, size := 13) -> Label:
	var label := HudKit.label(text, HudKit.body_font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 40
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func small_button(text: String, primary: bool, on_press: Callable) -> Button:
	var button := HudKit.button(text, primary)
	button.add_theme_font_size_override("font_size", 11)
	button.custom_minimum_size = Vector2(0, 34)
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var style: StyleBoxFlat = button.get_theme_stylebox(state)
		style.content_margin_left = 10
		style.content_margin_right = 10
	button.pressed.connect(on_press)
	return button


## A label / value line, as used for figures and breakdowns.
func pair(body: Control, label: String, value: String, color := HudKit.TEXT) -> void:
	var row := HudKit.row(8)
	var left := HudKit.mono(label, HudKit.MUTED, 11)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.clip_text = true
	row.add_child(left)
	row.add_child(HudKit.mono(value, color, 11))
	body.add_child(row)


static func num(value: float) -> String:
	var whole := int(round(absf(value)))
	var digits := str(whole)
	var out := ""
	while digits.length() > 3:
		out = "," + digits.substr(digits.length() - 3) + out
		digits = digits.substr(0, digits.length() - 3)
	return ("-" if value < 0.0 and whole > 0 else "") + digits + out


static func signed(value: float) -> String:
	return ("+" if value >= 0.0 else "") + num(value)


## Server figures are per minute; players read them per day.
static func per_day(per_minute: Variant) -> float:
	return float(per_minute) * 1440.0 if (per_minute is float or per_minute is int) else 0.0


static func span(ms: float) -> String:
	var seconds := maxi(int(ms / 1000.0), 0)
	if seconds >= 86400:
		return "%dd %dh" % [seconds / 86400, seconds % 86400 / 3600]
	if seconds >= 3600:
		return "%dh %02dm" % [seconds / 3600, seconds % 3600 / 60]
	return "%d:%02d" % [seconds / 60, seconds % 60]


static func ago(ms: float) -> String:
	var seconds := maxi(int(ms / 1000.0), 0)
	if seconds < 60:
		return "now"
	if seconds < 3600:
		return "%dm ago" % (seconds / 60)
	if seconds < 86400:
		return "%dh ago" % (seconds / 3600)
	return "%dd ago" % (seconds / 86400)


## "GREAT_CITY" -> "Great City".
static func words(code: String) -> String:
	return code.to_lower().replace("_", " ").capitalize()


## The first of `keys` the record carries, else the fallback.
static func pick(record: Variant, keys: Array, fallback: Variant = null) -> Variant:
	if record is Dictionary:
		for key: String in keys:
			if record.has(key) and record[key] != null:
				return record[key]
	return fallback


static func as_dict(value: Variant) -> Dictionary:
	return value if value is Dictionary else {}


static func as_array(value: Variant) -> Array:
	return value if value is Array else []


## "1,200 coin · 40 crystal" from a catalog entry's requirements.
static func cost(requirements: Variant) -> String:
	var needs := as_dict(requirements)
	var parts := PackedStringArray()
	if float(needs.get("gold", 0)) > 0.0:
		parts.append("%s coin" % num(float(needs["gold"])))
	var resources := as_dict(needs.get("resources"))
	for key: String in resources:
		if float(resources[key]) > 0.0:
			parts.append("%s %s" % [num(float(resources[key])), key.to_lower()])
	return " · ".join(parts)


func style_of(player_id: String) -> Dictionary:
	for entry: Variant in as_array(session.init.get("playerStyles")):
		if entry is Dictionary and String(entry.get("id", "")) == player_id:
			return entry
	return {}


func color_of(player_id: String) -> Color:
	var code := String(style_of(player_id).get("tileColor", ""))
	if code != "" and Color.html_is_valid(code):
		return Color.html(code)
	var territory := session.territory
	if territory != null and territory.ids.has(player_id):
		return territory.colors[int(territory.ids[player_id])]
	return HudKit.MUTED


func player_name(player_id: String) -> String:
	var styled := String(style_of(player_id).get("name", ""))
	return styled if styled != "" else session.name_of(player_id)


func fly(index: int) -> void:
	if index >= 0 and game != null:
		game.fly_to(index)
		host.close()
