class_name HudScreenTowns
extends HudScreenBase
## The web client's Towns screen (client-hud-v2-towns.ts, -towns-focus.ts):
## one centred table of our towns with sortable heads and four focus icons a
## town; a row flies the camera to its town. Rows: HudScreenTownsData.

const COLUMNS := [
	["gold", "Coin/day", "Coin per day"],
	["manpower", "MP", "This town's own manpower per refill (every 4h) with its focus, before your empire's town-count weighting: beyond your first 5 towns each adds less"],
	["population", "Pop", "Population / target"],
	["growth", "Growth", "Population growth per minute"],
	["slots", "Slots", "Open build slots"],
]
const TABLE_FILL := Color(0.059, 0.051, 0.039, 0.94)
const ROW_HOVER := Color("221c13")
const ITEM_HOVER := Color("1b1610")
const CONFIRM_ALL_MS := 4000.0

static var _sort_key := "gold"
static var _sort_desc := true
var _count := 0
var _selected := {}
var _armed := ""
var _armed_at := 0.0


func hint() -> String:
	return "Food, growth and buildings"


func note() -> String:
	return "%d town%s" % [_count, "" if _count == 1 else "s"]


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


## Tiles change many times a second, so this redraws on a clock instead.
func interval() -> float:
	return 1.0 if _armed != "" else 3.0


func opened() -> void:
	_selected = {}
	_armed = ""
	_count = HudScreenTownsData.rows(session).size()


func build(body: VBoxContainer) -> void:
	if _armed != "" and session.now_ms() - _armed_at >= CONFIRM_ALL_MS:
		_armed = ""
	var rows := HudScreenTownsData.sort_rows(HudScreenTownsData.rows(session, _selected), _sort_key, _sort_desc)
	if rows.size() != _count:
		_count = rows.size()
		host.refresh()
	if rows.is_empty():
		var none := HudKit.label("No towns yet", HudKit.body_regular_font, 14, HudKit.MUTED)
		none.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var pad := MarginContainer.new()
		pad.add_theme_constant_override("margin_top", 18)
		pad.add_child(none)
		body.add_child(pad)
		return
	var phone := host.is_phone()
	var inner := host.body_width() + 4.0 if phone else minf(820.0, host.body_width() - 42.0)
	var table := PanelContainer.new()
	var style := HudKit.box(TABLE_FILL, HudKit.EDGE, 0)
	style.content_margin_top = 9 if phone else 15
	style.content_margin_bottom = 9 if phone else 15
	style.content_margin_left = 11 if phone else 21
	style.content_margin_right = 11 if phone else 21
	table.add_theme_stylebox_override("panel", style)
	table.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	table.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var list := HudKit.column(4)
	list.custom_minimum_size.x = inner
	table.add_child(list)
	if rows.size() >= 2:
		list.add_child(_bar(rows, phone))
	list.add_child(_head(inner, phone))
	for row: Dictionary in rows:
		list.add_child(_item(row, inner, phone))
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	HudKit.thin_scrollbar(scroll.get_v_scroll_bar())
	# The web table overhangs a phone's sides by 13px, so only its top and bottom edges show.
	var holder := MarginContainer.new()
	holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side: String in ["margin_left", "margin_right"]:
		holder.add_theme_constant_override(side, -13 if phone else 0)
	holder.add_child(table)
	scroll.add_child(holder)
	body.add_child(scroll)


## [row width, side padding, gap, name width, number width, number count].
func _grid(inner: float, phone: bool) -> Array:
	var width := inner if phone else inner - 178.0
	var pad := 4.0 if phone else 10.0
	var gap := 8.0 if phone else 16.0
	var count := 4 if phone else 5
	var unit := (width - pad * 2.0 - gap * count) / ((1.5 if phone else 1.8) + count)
	return [width, pad, gap, unit * (1.5 if phone else 1.8), unit, count]


## Right edge of number column `i`.
func _right(grid: Array, i: int) -> float:
	return float(grid[1]) + float(grid[3]) + (float(grid[2]) + float(grid[4])) * (i + 1)


## A label placed by hand: its vertical centre on `cy`, its left edge on `x`
## (or its right edge when `right`); `width` > 0 cuts it with an ellipsis.
func _put(parent: Control, text: String, font: Font, size: int, color: Color, x: float, cy: float, right := false, width := 0.0) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(label)
	# Measured from the font: a label outside the tree does not yet know its own.
	var need := font.get_multiline_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).ceil()
	if width > 0.0 and need.x > width:
		label.clip_text = true
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		need.x = width
	label.clip_text = true
	label.size = need
	label.position = Vector2(x - need.x if right else x, cy - need.y * 0.5).round()
	return label


func _flat_button(hover: Color) -> Button:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.mouse_filter = Control.MOUSE_FILTER_PASS
	for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		button.add_theme_stylebox_override(state, HudKit.box(hover if state in ["hover", "pressed"] else Color.TRANSPARENT, Color.TRANSPARENT, 0))
	return button


func _head(inner: float, phone: bool) -> Control:
	var grid := _grid(inner, phone)
	var two_lines := phone and _sort_key == "gold"
	var tall := 38.0 if two_lines else (25.0 if phone else 28.0)
	var cy := (tall - 8.0) * 0.5
	var head := Control.new()
	head.custom_minimum_size = Vector2(inner, tall + 1.0)
	_put(head, "Town", HudKit.mono_font, 11, HudKit.MUTED, float(grid[1]) + (6.0 if phone else 0.0), cy)
	for i: int in int(grid[5]):
		var column: Array = COLUMNS[i]
		var on := _sort_key == String(column[0])
		var ink := HudKit.GOLD_HI if on else HudKit.MUTED
		var text := String(column[1])
		var cell := HudKit.mono_font.get_string_size("0", HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
		var wide := ceilf(cell * (text.length() + (2 if on and not two_lines else 0)))
		var button := _flat_button(Color.TRANSPARENT)
		button.tooltip_text = String(column[2])
		button.size = Vector2(wide, 26.0 if on and two_lines else 16.0)
		button.position = Vector2(_right(grid, i) - wide, cy - button.size.y * 0.5).round()
		var label := _put(button, text, HudKit.mono_font, 11, ink, 0, 6.5 if on and two_lines else 8.5)
		if on:
			# The browser's arrow comes from a fallback face and draws smaller than this one.
			var arrow := "▼" if _sort_desc else "▲"
			if two_lines:
				_put(button, arrow, HudKit.mono_font, 9, ink, wide, 19.5, true)
			else:
				_put(button, arrow, HudKit.mono_font, 9, ink, wide - cell * 0.5 + 1.0, 7.5, true)
		if not on:
			button.mouse_entered.connect(func() -> void: label.add_theme_color_override("font_color", HudKit.GOLD_HI))
			button.mouse_exited.connect(func() -> void: label.add_theme_color_override("font_color", HudKit.MUTED))
		button.pressed.connect(_sort.bind(String(column[0])))
		head.add_child(button)
	if not phone:
		var focus := _put(head, "Focus", HudKit.mono_font, 11, HudKit.MUTED, inner - 2.0, cy, true)
		focus.mouse_filter = Control.MOUSE_FILTER_STOP
		focus.tooltip_text = "Each town's focus: tap an icon to switch it now, free"
	var rule := ColorRect.new()
	rule.color = HudKit.LINE
	rule.position = Vector2(0, tall)
	rule.size = Vector2(inner, 1)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	head.add_child(rule)
	return head


func _sort(key: String) -> void:
	if _sort_key == key:
		_sort_desc = not _sort_desc
	else:
		_sort_key = key
		_sort_desc = true
	host.refresh()


## A figure with a small unit under it, right-aligned on `right`.
func _num(parent: Control, right: float, tall: float, text: String, under: String, color: Color) -> void:
	if under == "":
		_put(parent, text, HudKit.mono_font, 13, color, right, tall * 0.5, true)
		return
	var top := (tall - 36.0) * 0.5
	_put(parent, text, HudKit.mono_font, 13, color, right, top + 10.0, true)
	_put(parent, under, HudKit.mono_font, 11, HudKit.MUTED, right, top + 28.0, true)


func _item(row: Dictionary, inner: float, phone: bool) -> Control:
	var grid := _grid(inner, phone)
	var pad_y := 6.0 if phone else 8.0
	var tall := pad_y * 2.0 + 39.0
	var key := String(row["key"])
	var item := Control.new()
	item.custom_minimum_size = Vector2(inner, tall + (42.0 if phone else 0.0))
	var wash := ColorRect.new()
	wash.color = ITEM_HOVER
	wash.visible = false
	wash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	wash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	item.add_child(wash)
	var lit := func(on: bool) -> void: wash.visible = on
	var button := _flat_button(ROW_HOVER)
	button.size = Vector2(float(grid[0]), tall)
	button.mouse_entered.connect(lit.bind(true))
	button.mouse_exited.connect(lit.bind(false))
	# Clicks pass on to the scroll area, so a drag still scrolls.
	var pressed_at := [Vector2.INF]
	button.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				pressed_at[0] = event.global_position
			elif pressed_at[0].distance_to(event.global_position) < 10.0:
				HudScreenTown.show_town(host, int(row["index"])))
	item.add_child(button)
	var x := float(grid[1]) + (2.0 if phone else 0.0)
	var name_width := float(grid[3]) - (2.0 if phone else 0.0)
	_put(button, String(row["name"]), HudKit.body_regular_font, 14, HudKit.TEXT, x, pad_y + 10.5, false, name_width)
	var notes := PackedStringArray([String(row["tier"])])
	if String(row["warning"]) != "" or String(row["plots"]) != "":
		notes.append(String(row["warning"]) if String(row["warning"]) != "" else String(row["plots"]))
	_put(button, " · ".join(notes), HudKit.mono_font, 11, HudKit.AMBER if String(row["warning"]) != "" else HudKit.MUTED, x, pad_y + 30.0, false, name_width)
	var ink := HudKit.GOLD_HI if _selected.has(key) else HudKit.TEXT
	_num(button, _right(grid, 0), tall, "…" if bool(row["pending"]) else "%.1f" % (float(row["gold"]) * 1440.0), "", ink)
	if bool(row["garrisoned"]):
		_num(button, _right(grid, 1), tall, num(float(row["manpower"])), "/refill", ink)
	else:
		_num(button, _right(grid, 1), tall, "—", "", ink)
	_num(button, _right(grid, 2), tall, num(float(row["population"])), "/ %s" % num(float(row["target"])), ink)
	var growth: float = round(float(row["growth"]) * 10.0) / 10.0
	_num(button, _right(grid, 3), tall, ("+" if growth > 0.0 else "") + "%.1f" % growth, "/min", ink)
	if not phone:
		_num(button, _right(grid, 4), tall, "—" if int(row["slots"]) < 0 else str(int(row["slots"])), "", ink)
	if not bool(row["garrisoned"]):
		return item
	# The focus icons: right of the row, or on a line under it on a phone.
	var size := Vector2(40, 34) if phone else Vector2(29, 29)
	var cells: Array = []
	for focus: String in HudScreenTownsData.FOCUSES:
		cells.append(_focus_button(row, focus, size, phone))
	cells.append(_end_slot(row, size, phone))
	var at := 4.0 if phone else inner
	if not phone:
		for cell: Control in cells:
			at -= cell.size.x + 4.0
		at += 4.0
	for cell: Control in cells:
		cell.position = Vector2(at, tall if phone else (tall - size.y) * 0.5).round()
		at += cell.size.x + 4.0
		cell.mouse_entered.connect(lit.bind(true))
		cell.mouse_exited.connect(lit.bind(false))
		item.add_child(cell)
	return item


func _focus_button(row: Dictionary, focus: String, size: Vector2, phone: bool) -> Control:
	var key := String(row["key"])
	var locked := float(row["locked"]) > 0.0
	var state := "active" if focus == String(row["active"]) else ("picked" if _selected.get(key, "") == focus else "idle")
	var paused := focus == "GROWTH" and bool(row["paused"])
	var how := " (active)" if state == "active" else (" (preview: ✓ to confirm)" if state == "picked" else ("" if locked else " (tap to preview)"))
	var tip := "%s%s: %s" % [HudScreenTownsData.FOCUS_NAMES[focus], how, HudScreenTownsData.focus_rule(focus)]
	if paused:
		tip += ". Growth is paused here, so this focus would only cost Coin and MP."
	if locked and state != "active":
		tip += ". Locked until your next refill, in %s." % HudScreenTownsData.lock_text(float(row["locked"]))
	var button := HudScreenTownsIcons.focus_button(focus, state, size, 14 if phone else 15, locked, paused)
	button.tooltip_text = tip
	if not locked:
		button.pressed.connect(_pick.bind(key, focus, String(row["active"])))
	return button


## The fifth slot: ✓ to confirm a preview, a padlock while locked, else empty.
func _end_slot(row: Dictionary, size: Vector2, phone: bool) -> Control:
	var key := String(row["key"])
	var pixels := 14 if phone else 15
	if float(row["locked"]) > 0.0:
		var lock := HudScreenTownsIcons.plain_slot(size, "lock", HudKit.MUTED, pixels)
		lock.tooltip_text = "Locked until your next refill, in %s: a town's focus can change once per refill" % HudScreenTownsData.lock_text(float(row["locked"]))
		return lock
	if not _selected.has(key):
		return HudScreenTownsIcons.plain_slot(size, "", HudKit.MUTED, pixels)
	var focus := String(_selected[key])
	var lock_text := HudScreenTownsData.lock_text(maxf(0.0, HudScreenTownsData.next_refill_at(session.self_id, session.now_ms()) - session.now_ms()))
	var confirm := HudScreenTownsIcons.confirm_button(focus, size, pixels, "Lock %s" % lock_text)
	confirm.tooltip_text = "Confirm %s: switches within a minute and stays until your next refill, in %s" % [HudScreenTownsData.FOCUS_NAMES[focus], lock_text]
	confirm.pressed.connect(_confirm.bind(key, focus))
	return confirm


## A tap previews the focus on that row; its ✓ confirms.
func _pick(key: String, focus: String, active: String) -> void:
	_selected = {} if focus == active else {key: focus}
	host.refresh()


func _confirm(key: String, focus: String) -> void:
	_selected = {}
	var at := key.split(",")
	session.command("SET_TOWN_FOCUS", {"tiles": [{"x": int(at[0]), "y": int(at[1])}], "focus": focus})
	host.refresh()


## "Set every town": one focus on every unlocked town, pressed twice.
func _bar(rows: Array, phone: bool) -> Control:
	var counts := {}
	var free := {}
	var free_total := 0
	var with_focus := 0
	for row: Dictionary in rows:
		if not bool(row["garrisoned"]):
			continue
		with_focus += 1
		var active := String(row["active"])
		counts[active] = int(counts.get(active, 0)) + 1
		if float(row["locked"]) > 0.0:
			continue
		free[active] = int(free.get(active, 0)) + 1
		free_total += 1
	var mix := PackedStringArray()
	for focus: String in HudScreenTownsData.FOCUSES:
		if int(counts.get(focus, 0)) > 0:
			mix.append("%d %s" % [counts[focus], HudScreenTownsData.FOCUS_NAMES[focus]])
	var locked := with_focus - free_total
	var lock_for := HudScreenTownsData.lock_text(maxf(0.0, HudScreenTownsData.next_refill_at(session.self_id, session.now_ms()) - session.now_ms()))
	var panel := PanelContainer.new()
	var edge := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
	edge.set_border_width_all(0)
	edge.border_width_bottom = 1
	edge.content_margin_top = 2
	edge.content_margin_left = 6 if phone else 10
	edge.content_margin_right = 6 if phone else 10
	edge.content_margin_bottom = 10 if phone else 12
	panel.add_theme_stylebox_override("panel", edge)
	var column := HudKit.column(8)
	var words := HudKit.column(2)
	var heading := HudKit.label("SET EVERY TOWN", HudKit.title_font, 12, HudKit.GOLD)
	HudKit.track(heading, 1.44)
	words.add_child(heading)
	var small := HudKit.label("%s%s · a change locks until your next refill" % [" · ".join(mix), " · %d locked until your next refill" % locked if locked > 0 else ""], HudKit.body_regular_font, 12, HudKit.MUTED)
	small.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	small.custom_minimum_size.x = 40
	words.add_child(small)
	column.add_child(words)
	var buttons := HFlowContainer.new()
	buttons.add_theme_constant_override("h_separation", 6)
	buttons.add_theme_constant_override("v_separation", 6)
	for focus: String in HudScreenTownsData.FOCUSES:
		var changing := mini(maxi(0, free_total - int(free.get(focus, 0))), HudScreenTownsData.MAX_TILES_PER_COMMAND)
		var arming := _armed == focus
		var text := String(HudScreenTownsData.FOCUS_NAMES[focus])
		if arming:
			text = "Again: %d → %s · locks %s" % [changing, text, lock_for]
		var button := HudScreenTownsIcons.all_button(focus, text, arming, changing == 0, phone, (host.body_width() - 18.0) * 0.5)
		button.tooltip_text = "Switch every unlocked town to %s; each then stays until your next refill. %s" % [HudScreenTownsData.FOCUS_NAMES[focus], HudScreenTownsData.focus_rule(focus)]
		button.pressed.connect(_all.bind(focus, rows))
		buttons.add_child(button)
	column.add_child(buttons)
	panel.add_child(column)
	return panel


## First press arms it; a second while it reads "Again" switches every town.
func _all(focus: String, rows: Array) -> void:
	if _armed != focus:
		_armed = focus
		_armed_at = session.now_ms()
		host.refresh()
		return
	_armed = ""
	var tiles: Array = []
	for row: Dictionary in rows:
		var live: Dictionary = session.tiles.get(int(row["index"]), {})
		if String(live.get("ownershipState", "")) != "SETTLED" or float(row["locked"]) > 0.0 or String(row["active"]) == focus:
			continue
		var at := String(row["key"]).split(",")
		tiles.append({"x": int(at[0]), "y": int(at[1])})
		if tiles.size() >= HudScreenTownsData.MAX_TILES_PER_COMMAND:
			break
	if not tiles.is_empty():
		session.command("SET_TOWN_FOCUS", {"tiles": tiles, "focus": focus})
	host.refresh()
