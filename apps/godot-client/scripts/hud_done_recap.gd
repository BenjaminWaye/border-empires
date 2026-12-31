class_name HudDoneRecap
extends Control
## The full-screen recap "I'm done" ends on (client-visit-recap.ts and .css):
## what came of this visit as big figures that count up, when to come back,
## and a way out of the game.

signal stay
signal more

const K := preload("res://scripts/hud_screen_town_kit.gd")
const AHEAD_CAP := 3
const HOUR_MS := 3600000.0
const EMBERS := 14
const COUNT_MS := 1100.0
const POP_MS := 600.0
const CREAM := Color("fff3d6")
const INK := Color("3a2506")

var _back := TextureRect.new()
var _sky := Control.new()
var _page := MarginContainer.new()
var _still := false
var _opened := 0
## When the figures first showed: they pop in and count up from then, whatever is redrawn since.
var _counting := -1
## [{box, figure (Label), stat}]
var _figures: Array = []
## The last fill, drawn again when the window changes size.
var _filled: Array = []
## Kept from one fill to the next: freed under a finger, the press was lost and the scroll jumped to the top.
var _scroll: ScrollContainer


## "2h" for 2h 54m, whole days past a day: the exact time is on the line below it.
static func headline_ahead(ms: float) -> String:
	if ms < HOUR_MS:
		return HudScreenChronicleAhead.format_ahead(ms)
	var hours := int(ms / HOUR_MS)
	return "%dh" % hours if hours < 24 else "%dd" % (hours / 24)


## recapStats: "+271 tiles" → {sign, value, label, loss}, losses last.
static func stats(results: Array) -> Array:
	var good: Array = []
	var bad: Array = []
	for line: String in results:
		var figure := line.get_slice(" ", 0)
		var sign := figure.left(1) if figure.left(1) in ["+", "−"] else ""
		var digits := figure.trim_prefix(sign).replace(",", "")
		if not digits.is_valid_int():
			continue
		var stat := {"sign": sign, "value": int(digits), "label": line.substr(figure.length() + 1), "loss": sign == "−" or line.ends_with(" lost")}
		(bad if stat["loss"] else good).append(stat)
	return good + bad


## recapTitle: the visit in a few words, from the best thing in it. No boast over one that lost more than it took.
static func title(list: Array) -> String:
	var labels := list.filter(func(stat: Dictionary) -> bool: return not stat["loss"]).map(func(stat: Dictionary) -> String: return stat["label"])
	var towns := 0
	var tiles := 0
	for stat: Dictionary in list:
		var signed := -int(stat["value"]) if stat["loss"] else int(stat["value"])
		if stat["label"] in ["town taken", "towns taken", "town lost", "towns lost"]:
			towns += signed
		elif stat["label"] in ["tile", "tiles"]:
			tiles += signed
	if towns < 0 or (towns == 0 and tiles < 0):
		return "Until next time" if labels.is_empty() else "Hard fought"
	if towns > 0:
		return "Conqueror"
	for rule: Array in [[["attack won", "attacks won"], "Victorious"], [["tile", "tiles"] if tiles > 0 else [], "A bigger empire"],
			[["built", "town upgraded", "towns upgraded", "Manifest", "Manifests"], "A stronger empire"]]:
		if labels.any(func(label: String) -> bool: return label in rule[0]):
			return rule[1]
	return "Until next time" if labels.is_empty() else "Well played"


## "" where the system gives an app no way to close itself (iOS): the recap says how instead.
static func close_label(system: String) -> String:
	return "" if system == "iOS" else "Close app" if system == "Android" else "Close game"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	z_index = 80  # over the "Before you go" list (70) and everything raised at the foot of the screen
	var glow := GradientTexture2D.new()
	glow.fill = GradientTexture2D.FILL_RADIAL
	glow.fill_from = Vector2(0.5, 0.24)
	glow.fill_to = Vector2(0.5, 1.1)
	glow.gradient = Gradient.new()
	glow.gradient.offsets = PackedFloat32Array([0.0, 0.5, 1.0])
	glow.gradient.colors = PackedColorArray([Color("573a13"), Color("1a1209"), Color("090705")])
	_back.texture = glow
	_back.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_sky.draw.connect(_draw_sky)
	for layer: Control in [_back, _sky, _page]:
		layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(layer)
	resized.connect(func() -> void:
		if visible and not _filled.is_empty():
			_build())


func start() -> void:
	_still = ScoutMotionGate.prefers_reduced_motion()
	_opened = Time.get_ticks_msec()
	_counting = -1
	_filled = []


## `results`: HudDoneData.results, or null while they load.
func fill(forecast: Dictionary, results: Variant, manpower: int) -> void:
	var now := [forecast, results, manpower]
	if now == _filled:
		return
	var first := _filled.is_empty()
	_filled = now
	if first:
		_build()
	else:
		_build_body()


## The page: the part that scrolls and the buttons under it. Only on opening and when the window changes size.
func _build() -> void:
	for child in _page.get_children():
		_page.remove_child(child)
		child.queue_free()
	var view := get_viewport_rect().size
	var narrow := view.x <= 520.0
	var short := view.y <= 480.0
	var insets := _safe_insets(view)
	for side: Array in [["margin_top", insets.position.y], ["margin_bottom", insets.size.y], ["margin_left", insets.position.x], ["margin_right", insets.size.x]]:
		_page.add_theme_constant_override(side[0], int(side[1]))
	var page := HudKit.column(0)
	page.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_page.add_child(page)
	_scroll = ScrollContainer.new()
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_child(_scroll)
	page.add_child(_foot(narrow, short))
	_build_body()


func _build_body() -> void:
	var forecast: Dictionary = _filled[0]
	var list := stats(_filled[1]) if _filled[1] is Array else []
	var view := get_viewport_rect().size
	var narrow := view.x <= 520.0
	var short := view.y <= 480.0
	var was := _scroll.scroll_vertical
	for child in _scroll.get_children():
		if child is MarginContainer:  # not its scroll bars
			_scroll.remove_child(child)
			child.queue_free()
	_figures.clear()
	var column := HudKit.column(10 if short else 18 if narrow else 24)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var inset := K.pad(column, [12 if short else 24, 20, 12, 20])
	inset.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inset.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.add_child(inset)

	column.add_child(_group([
		_text("This visit", HudKit.title_font, 14, HudKit.GOLD),
		_text(title(list) if _filled[1] is Array else " ", HudKit.title_font, clampi(int(view.x * 0.054), 30, 60), HudKit.GOLD_HI)]))
	if not list.is_empty():
		if _counting < 0:
			_counting = Time.get_ticks_msec()
		column.add_child(_stats(list, view, narrow, short))

	var items: Array = (forecast["items"] as Array).duplicate()
	var back := float(forecast["return_in"])
	var when: Array = [_text("See you in %s" % headline_ahead(back) if back >= 0.0 else "See you soon", HudKit.title_font, clampi(int(view.x * 0.03), 22, 30), HudKit.GOLD_HI)]
	for i in items.size():
		if back >= 0.0 and float(items[i]["in"]) == back:
			when.append(_text(String(items[i]["text"]), HudKit.body_regular_font, 16, HudKit.TEXT))
			items.remove_at(i)
			break
	column.add_child(_group(when))
	if not items.is_empty():
		var ahead: Array = [_text("While you are away", HudKit.title_font, 14, HudKit.GOLD)]
		for item: Dictionary in items.slice(0, AHEAD_CAP):
			ahead.append(_text(String(item["text"]), HudKit.body_regular_font, 15, HudKit.TEXT))
		if items.size() > AHEAD_CAP:
			var rest := K.label_button("+%d more ›" % (items.size() - AHEAD_CAP), HudKit.body_font, 15, HudKit.GOLD_HI, Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
			rest.custom_minimum_size = Vector2(120, 44)
			rest.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			rest.pressed.connect(more.emit)
			ahead.append(rest)
		column.add_child(_group(ahead))
	if int(_filled[2]) > 0:
		column.add_child(_text("%s manpower unspent" % HudScreenBase.num(float(_filled[2])), HudKit.body_regular_font, 14, HudKit.TAN))
	_animate()
	if was > 0:
		await get_tree().process_frame  # its height is known once laid out
		_scroll.scroll_vertical = was


func _stats(list: Array, view: Vector2, narrow: bool, short: bool) -> Control:
	var flow: Container
	if narrow:
		var grid := GridContainer.new()
		grid.columns = 1 if list.size() == 1 else 2
		grid.add_theme_constant_override("h_separation", 12)
		grid.add_theme_constant_override("v_separation", 4)
		flow = grid
	else:
		var wrap := HFlowContainer.new()
		wrap.alignment = FlowContainer.ALIGNMENT_CENTER
		wrap.add_theme_constant_override("h_separation", 44)
		wrap.add_theme_constant_override("v_separation", 14)
		flow = wrap
	flow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for stat: Dictionary in list:
		var size := 34 if short else clampi(int(view.x * 0.06), 40, 72)
		if _figure(stat, 1.0).length() > 7:  # past "+99,999": still fits half a phone
			size = mini(size, clampi(int(view.x * 0.05), 22, 56))
		var figure := _text(_figure(stat, 1.0), HudKit.title_font, size, HudKit.RED_HI if stat["loss"] else CREAM, false)
		var box := _group([figure, _text(String(stat["label"]), HudKit.body_regular_font, 16, HudKit.TAN, false)])
		box.custom_minimum_size.x = 110
		if narrow:
			box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		flow.add_child(box)
		# Its own width at the full number, so nothing shifts while it counts.
		figure.custom_minimum_size.x = figure.get_minimum_size().x
		_figures.append({"box": box, "figure": figure, "stat": stat})
	return flow


func _foot(narrow: bool, short: bool) -> Control:
	var foot: BoxContainer = HudKit.column(12) if narrow else HudKit.row(12)
	foot.alignment = BoxContainer.ALIGNMENT_CENTER
	foot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var words := close_label(OS.get_name())
	var buttons: Array = []
	if words == "":
		foot.add_child(_text("Swipe up to close the app", HudKit.body_regular_font, 15, HudKit.TEXT, narrow))
	else:
		var out := K.label_button(words, HudKit.title_font, 17, INK, HudKit.GOLD, HudKit.GOLD_HI, HudKit.GOLD_HI)
		out.add_theme_stylebox_override("normal", FlowGradientBox.make(Color("ffe08a"), Color("d3952f"), Color("ffe08a")))
		for state: String in ["hover", "pressed"]:
			out.add_theme_stylebox_override(state, FlowGradientBox.make(Color("ffeaa8"), Color("e6a93f"), Color("ffe08a")))
		out.pressed.connect(func() -> void: get_tree().quit())
		buttons.append(out)
	var keep := K.label_button("Keep playing", HudKit.title_font, 17, HudKit.GOLD_HI, HudKit.INK, HudKit.GOLD, HudKit.GOLD_HI)
	keep.pressed.connect(stay.emit)
	buttons.append(keep)
	for button: Button in buttons:
		button.custom_minimum_size = Vector2(200, 44 if short else 52)
		if narrow:
			button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		foot.add_child(button)
	return K.pad(foot, [8, 20, 10 if short else 24, 20])


func _group(rows: Array) -> VBoxContainer:
	var box := HudKit.column(2)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for row: Control in rows:
		box.add_child(row)
	return box


func _text(words: String, font: Font, size: int, tint: Color, wrap := true) -> Label:
	var node := K.text(words, font, size, tint, wrap)
	node.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return node


static func _figure(stat: Dictionary, part: float) -> String:
	return "%s%s" % [stat["sign"], HudScreenBase.num(roundf(float(stat["value"]) * part))]


## The notch and home bar, in this layout's own pixels (left/top, right/bottom).
func _safe_insets(view: Vector2) -> Rect2:
	if not OS.has_feature("mobile"):
		return Rect2()
	var window := Vector2(DisplayServer.window_get_size())
	var safe := Rect2(DisplayServer.get_display_safe_area())
	if window.x <= 0.0 or window.y <= 0.0:
		return Rect2()
	var by := view / window
	return Rect2(safe.position * by, (window - safe.end).max(Vector2.ZERO) * by)


func _process(_delta: float) -> void:
	if is_visible_in_tree():
		_animate()
		if not _still:
			_sky.queue_redraw()


func _animate() -> void:
	var now := Time.get_ticks_msec()
	modulate.a = 1.0 if _still else clampf((now - _opened) / 350.0, 0.0, 1.0)
	for i in _figures.size():
		var entry: Dictionary = _figures[i]
		var age := INF if _still else float(now - _counting) - 200.0 - i * 140.0
		var box: Control = entry["box"]
		box.pivot_offset = box.size * 0.5
		box.modulate.a = clampf(age / 200.0, 0.0, 1.0)
		box.scale = Vector2.ONE * lerpf(0.6, 1.0, CardEase.bezier(clampf(age / POP_MS, 0.0, 1.0), 0.2, 1.5, 0.4, 1.0))
		(entry["figure"] as Label).text = _figure(entry["stat"], 1.0 - pow(1.0 - clampf(age / COUNT_MS, 0.0, 1.0), 3.0))


## Slow gold rays from behind the title, and embers rising from the foot.
func _draw_sky() -> void:
	var size := _sky.size
	var centre := Vector2(size.x * 0.5, size.y * 0.24)
	var reach := maxf(size.x, size.y) * 0.92
	var seconds := 0.0 if _still else (Time.get_ticks_msec() - _opened) / 1000.0
	var lit := Color(1.0, 0.816, 0.431, 0.1)
	var clear := Color(lit, 0.0)
	for i in 18:
		var from := deg_to_rad(i * 20.0 + seconds * 4.0)
		var to := from + deg_to_rad(7.0)
		_sky.draw_polygon(PackedVector2Array([centre, centre + Vector2.from_angle(from) * reach, centre + Vector2.from_angle(to) * reach]), PackedColorArray([lit, clear, clear]))
	if _still:
		return
	for i in EMBERS:
		var drift := (i * 7) % 10
		var age := seconds - drift * 0.7
		if age < 0.0:
			continue
		var t := fmod(age, 7.0) / 7.0
		var alpha := t / 0.12 * 0.9 if t < 0.12 else 0.9 * (1.0 - (t - 0.12) / 0.88)
		var at := Vector2(size.x * ((i * 37 + 5) % 100) / 100.0 + (drift - 5) * 8.0 * t, size.y + 10.0 - size.y * 0.92 * t * t)
		for ring in 4:
			_sky.draw_circle(at, 8.0 - ring * 1.6, Color(1.0, 0.73, 0.29, alpha * 0.1))
		_sky.draw_circle(at, 2.5 * lerpf(1.0, 0.4, t), Color(1.0, 0.843, 0.478, alpha))
