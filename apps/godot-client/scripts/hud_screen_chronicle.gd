class_name HudScreenChronicle
extends HudScreenBase
## The web client's Chronicle drawer (client-hud-v2-chronicle.ts, -tabs.ts,
## -runtime.ts): tabs Yours / Ahead / World / Updates. Yours is the server's
## personal activity timeline; Show flies the camera to an event. The
## other tabs are drawn by HudScreenChronicleTabs.

const TABS := [["yours", "Yours"], ["ahead", "Ahead"], ["world", "World"], ["updates", "Updates"]]
const REQUEST_TIMEOUT_MS := 15000.0
const ACTIVITY_FAILED := "Couldn't load your activity. Tap Yours to try again."
const PULSE_FAILED := "Couldn't load world news. Tap World to try again."
const AWAY_RESULTS := "YOUR RESULTS SINCE YOU LAST LOOKED"
const NIGHT_RESULTS := "YOUR RESULTS WHILE YOU WERE AWAY"
const AWAY_LOSSES := "LOST WHILE YOU WERE AWAY"
const ROW_LIT := Color("221c13")
const AETHER := Color("7fc4d6")
const TONES := {"gain": HudKit.GREEN_HI, "loss": HudKit.RED_HI, "hold": AETHER, "neutral": HudKit.GOLD}

static var semibold: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var _tight := {}

var tab := "yours"
var timeline: Variant = null
var loading := false
var error := ""
var pulse: Variant = null
var pulse_loading := false
var pulse_error := ""
var rival := ""
var selected_id := ""
var seen_at := 0.0
var away_since := 0.0
var started_at := 0.0
var updates_baseline := -1.0
## The release note open on Updates: "?" until one is tapped (the newest unread opens), "" for none.
var open_update := "?"
var _asked_at := 0.0
var _pulse_asked_at := 0.0
var _acknowledged := 0.0
var _wired := false
var _scroll: ScrollContainer
var _scroll_at := 0
var teller: HudScreenChronicleText
## The list's places by kind, in list order ("show", "find", "ahead", "survey"):
## each {key, label, press}; rebuilt on every draw (client-hud-v2-chronicle-viewer.ts).
var stops := {}
var shown_kind := ""
var shown_key := ""
## The only keys the arrows step through, while a headline figure is shown ([]: every stop).
var only: Array = []
var _shown_at := -1
var _viewer: HudScreenChronicleViewer


func title() -> String:
	return "Chronicle"


func hint() -> String:
	return "What happened · game updates"


func drawer() -> bool:
	return true


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["standings", "social"] if tab == "world" or tab == "ahead" else []


func interval() -> float:
	return 5.0 if tab == "ahead" else (1.0 if loading or pulse_loading else 0.0)


## awayNewsSince: when the player left, after a night away; else the read watermark.
func news_since() -> float:
	return HudScreenChronicleAway.news_since(away_since, session.welcome_back)


func opened() -> void:
	if not _wired:
		_wired = true
		seen_at = float(as_dict(session.init.get("activitySeen")).get("lastActivitySeenAt", 0))
		session.raw.connect(_on_raw)
	started_at = HudScreenChronicleLapsed.visit_started()
	teller = HudScreenChronicleText.new(self)
	HudScreenChronicleAway.record(session)
	updates_baseline = -1.0
	open_update = "?"
	away_since = seen_at
	_scroll_at = 0
	load_tab()


## Fetches what a tab shows: the timeline on every open, the pulse once.
func load_tab() -> void:
	var now := session.now_ms()
	if tab == "yours" and not loading:
		loading = true
		error = ""
		_asked_at = now
		session.send("REQUEST_PERSONAL_ACTIVITY")
	elif tab == "world" and pulse == null and not pulse_loading:
		pulse_loading = true
		pulse_error = ""
		_pulse_asked_at = now
		session.send("REQUEST_WORLD_PULSE")


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"PERSONAL_ACTIVITY_TIMELINE":
			loading = false
			if body.get("timeline") is Dictionary:
				timeline = body["timeline"]
		"WORLD_PULSE":
			pulse_loading = false
			if body.get("pulse") is Dictionary:
				pulse = body["pulse"]
		"ACTIVITY_SEEN_ACKNOWLEDGED":
			if body.get("lastActivitySeenAt") is float or body.get("lastActivitySeenAt") is int:
				seen_at = float(body["lastActivitySeenAt"])
			return
		_:
			return
	if host.is_open():
		host.refresh()


func unread_activity() -> int:
	if not (timeline is Dictionary):
		return 0
	return as_array(timeline.get("cards")).filter(func(card: Variant) -> bool: return card is Dictionary and float(card.get("occurredAt", 0)) > seen_at).size()


## Release notes newer than `since`, newest first.
static func unseen_updates(since: float) -> Array:
	var list := sorted_updates()
	return list.filter(func(entry: Variant) -> bool: return float(entry.get("createdAt", 0)) > since)


static func sorted_updates() -> Array:
	var list := HudScreenChangelog.entries().filter(func(entry: Variant) -> bool: return entry is Dictionary)
	list.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.get("createdAt", 0)) > float(b.get("createdAt", 0)))
	return list


static func updates_seen_at() -> float:
	return float(FileAccess.get_file_as_string(HudScreenChangelog.SEEN_PATH)) if FileAccess.file_exists(HudScreenChangelog.SEEN_PATH) else 0.0


func _pick_tab(id: String) -> void:
	tab = id
	_scroll_at = 0
	load_tab()
	host.refresh()


func build(body: VBoxContainer) -> void:
	var now := session.now_ms()
	if loading and now - _asked_at > REQUEST_TIMEOUT_MS:
		loading = false
		error = ACTIVITY_FAILED
	if pulse_loading and now - _pulse_asked_at > REQUEST_TIMEOUT_MS:
		pulse_loading = false
		pulse_error = PULSE_FAILED
	if _scroll != null and is_instance_valid(_scroll):
		_scroll_at = _scroll.scroll_vertical
	if tab == "updates":
		if updates_baseline < 0.0:
			updates_baseline = updates_seen_at()
	else:
		updates_baseline = -1.0
		open_update = "?"
	body.add_theme_constant_override("separation", 0)
	stops = {}
	var phone := host.is_phone()
	var frame := MarginContainer.new()
	frame.size_flags_vertical = Control.SIZE_EXPAND_FILL
	for side: String in ["margin_left", "margin_right", "margin_top"]:
		frame.add_theme_constant_override(side, 0 if phone and side != "margin_top" else 1)
	var column := HudKit.column(0)
	frame.add_child(column)
	body.add_child(frame)
	column.add_child(_tabs(phone))
	column.add_child(rule())
	_scroll = ScrollContainer.new()
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	var list := HudKit.column(0)
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroll.add_child(list)
	match tab:
		"yours": HudScreenChronicleYours.new(self).fill(list, phone, now)
		"ahead": HudScreenChronicleTabs.ahead(self, list, phone)
		"world": HudScreenChronicleTabs.world(self, column, list)
		"updates": HudScreenChronicleTabs.updates(self, list, phone, now)
	column.add_child(rule())
	column.add_child(_scroll)
	if _scroll_at > 0:
		_scroll.set_deferred("scroll_vertical", _scroll_at)
	if _viewer != null and is_instance_valid(_viewer):
		_viewer.sync(_viewer_label())


# ---- shared pieces ----

func rule() -> ColorRect:
	var line := ColorRect.new()
	line.color = HudKit.LINE
	line.custom_minimum_size.y = 1
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return line


## A padded box: margins [left, top, right, bottom], fill and edge optional;
## `left_edge` is a 3px bar in place of the left border.
func pad(child: Control, margins: Array, fill := Color.TRANSPARENT, edge := Color.TRANSPARENT, left_edge := Color.TRANSPARENT) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(fill, edge, 0)
	if edge == Color.TRANSPARENT:
		style.set_border_width_all(0)
	# A stylebox's margins start at its outer edge, CSS padding inside the border.
	var line := 0.0 if edge == Color.TRANSPARENT else 1.0
	style.content_margin_left = float(margins[0]) + line
	style.content_margin_top = float(margins[1]) + line
	style.content_margin_right = float(margins[2]) + line
	style.content_margin_bottom = float(margins[3]) + line
	panel.add_theme_stylebox_override("panel", style)
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	panel.add_child(child)
	if left_edge == Color.TRANSPARENT:
		return panel
	style.border_width_left = 0
	style.content_margin_left -= line
	var bar := ColorRect.new()
	bar.color = left_edge
	bar.custom_minimum_size.x = 3
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var both := HudKit.row(0)
	both.mouse_filter = Control.MOUSE_FILTER_PASS
	both.add_child(bar)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	both.add_child(panel)
	return both


## A label with CSS line-height `ratio` (the drawer's is 1.3) and
## letter-spacing `spaced`, rounded to whole pixels as HudKit.track does.
func text(words_in: String, font: Font, size: int, color: Color, wrap := true, ratio := 1.3, spaced := 0.0) -> Label:
	var label := HudKit.label(words_in, tight(font, size, ratio, roundi(spaced)), size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_constant_override("line_spacing", 0)
	if wrap:
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		label.custom_minimum_size.x = 20
	return label


## `font` with its line box cut or grown to `ratio` times the size.
static func tight(font: Font, size: int, ratio: float, glyph := 0) -> Font:
	var extra := roundi(size * ratio) - int(font.get_height(size))
	if extra == 0 and glyph == 0:
		return font
	var key := "%d@%d@%d" % [font.get_instance_id(), extra, glyph]
	if not _tight.has(key):
		var cut := FontVariation.new()
		cut.base_font = font
		cut.spacing_top = extra - extra / 2
		cut.spacing_bottom = extra / 2
		cut.spacing_glyph = glyph
		_tight[key] = cut
	return _tight[key]


## .v2c-day: a small tracked heading over a group of rows.
func day(words_in: String, color := HudKit.MUTED) -> Control:
	var label := text(words_in, HudKit.mono_font, 10, color, false, 1.3, 1.2)
	return pad(label, [14, 8, 14, 4])


## .v2s-empty: a centred muted line.
func none(words_in: String) -> Control:
	var label := text(words_in, HudKit.body_regular_font, 14, HudKit.MUTED)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return pad(label, [18, 18, 18, 18])


## .v2c-show: the small gold-edged button ("Show", "Ranks"...).
func show_button(words_in: String, phone: bool, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = words_in
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_override("font", HudKit.title_font)
	button.add_theme_font_size_override("font_size", 11)
	button.custom_minimum_size.y = 34 if phone else 28
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var lit: bool = state in ["hover", "pressed"]
		var style := HudKit.box(HudKit.GOLD if lit else ROW_LIT, HudKit.GOLD, 0)
		style.content_margin_left = 12
		style.content_margin_right = 12
		button.add_theme_stylebox_override(state, style)
	button.add_theme_color_override("font_color", HudKit.GOLD_HI)
	for state: String in ["font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(state, Color("120f0b"))
	button.pressed.connect(on_press)
	return button


## Flies the camera to a place; the drawer stays over the map on a desktop.
func show_place(x: int, y: int, id := "", label := "On the map") -> void:
	show_tiles([Vector2i(x, y)], label, id)


## showChronicleOnMap: centres on the first of `tiles` and rings them (not
## for a survey's rough area). On a phone the Chronicle steps aside for the
## Show bar; the desktop drawer stays beside the map with the short ring.
func show_tiles(tiles: Array, label: String, id := "", ring := true) -> void:
	if tiles.is_empty():
		return
	selected_id = id
	var phone := host.is_phone()
	var first: Vector2i = tiles[0]
	if game != null:
		game.fly_to(session.world.index_of(posmod(first.x, session.world.width), posmod(first.y, session.world.height)))
	if ring:
		HudScreenChronicleFinds.ring(game, tiles, HudScreenChronicleFinds.PHONE_RING_MS if phone else HudScreenChronicleFinds.RING_MS)
	else:
		HudScreenChronicleFinds.clear_ring()
	if phone:
		if _viewer == null or not is_instance_valid(_viewer):
			_viewer = HudScreenChronicleViewer.new(self)
			host.get_parent().add_child(_viewer)
		host.visible = false
		_viewer.sync(label)
	host.refresh()


## Wraps a stop's own action so pressing it (or stepping to it) remembers it.
func stop(kind: String, key: String, label: String, press: Callable) -> Callable:
	var run := func() -> void:
		shown_kind = kind
		shown_key = key
		only = []
		_shown_at = shown_index()
		press.call()
	if not stops.has(kind):
		stops[kind] = []
	stops[kind].append({"key": key, "label": label, "press": run})
	return run


func run_stops() -> Array:
	var list: Array = stops.get(shown_kind, [])
	return list if only.is_empty() else list.filter(func(entry: Dictionary) -> bool: return entry["key"] in only)


func shown_index() -> int:
	var list := run_stops()
	for i: int in list.size():
		if String(list[i]["key"]) == shown_key:
			return i
	return -1


## The neighbouring stop `dir` away, or null at either end; from where the
## shown one sat when it has left the list.
func neighbour(dir: int) -> Variant:
	if shown_kind == "":
		return null
	var list := run_stops()
	var at := shown_index()
	var next := at + dir if at >= 0 else (_shown_at if dir > 0 else _shown_at - 1)
	return list[next] if next >= 0 and next < list.size() else null


func _viewer_label() -> String:
	var at := shown_index()
	return String(run_stops()[at]["label"]) if at >= 0 else _viewer._what.text


## Back to the list: the Chronicle returns where it was scrolled, the ring goes.
func back_to_list(reopen := true) -> void:
	shown_kind = ""
	shown_key = ""
	only = []
	HudScreenChronicleFinds.clear_ring()
	if _viewer != null and is_instance_valid(_viewer):
		_viewer.queue_free()
	_viewer = null
	if reopen and host.get("_current") == self:
		host.visible = true
		host.refresh()


func _tabs(phone: bool) -> Control:
	var row := HudKit.row(2)
	var badges := {"yours": unread_activity(), "updates": unseen_updates(updates_baseline if updates_baseline >= 0.0 else updates_seen_at()).size()}
	for entry: Array in TABS:
		var id := String(entry[0])
		var on := tab == id
		var button := Button.new()
		button.focus_mode = Control.FOCUS_NONE
		button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		button.custom_minimum_size.y = 44 if phone else 34
		for state: String in ["normal", "hover", "pressed", "focus"]:
			var style := HudKit.box(Color.TRANSPARENT, HudKit.GOLD if on else Color.TRANSPARENT, 0)
			style.set_border_width_all(0)
			style.border_width_bottom = 2
			button.add_theme_stylebox_override(state, style)
		var inside := HudKit.row(6)
		inside.mouse_filter = Control.MOUSE_FILTER_IGNORE
		inside.alignment = BoxContainer.ALIGNMENT_CENTER
		var label := text(String(entry[1]).to_upper(), HudKit.title_font, 12, HudKit.GOLD_HI if on else HudKit.TAN, false, 1.3, 0.72 if phone else 1.2)
		inside.add_child(label)
		var count := mini(99, int(badges.get(id, 0)))
		if count > 0:
			var number := text(str(count), HudKit.mono_bold_font, 10, Color.WHITE, false)
			number.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			number.custom_minimum_size = Vector2(18, 16)
			var badge := pad(number, [5, 0, 5, 0], HudKit.RED_HI)
			badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
			# Over the tab's corner: a badge clearing must not move the next tabs under the finger.
			badge.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
			badge.grow_horizontal = Control.GROW_DIRECTION_BOTH
			badge.z_index = 1
			badge.name = "Badge"
			button.add_child(badge)
		var side := 8 if phone else 12
		inside.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		inside.offset_bottom = -4
		button.add_child(inside)
		# Measured from the font: nothing here is in the tree yet.
		var spacing := 0.72 if phone else 1.2
		var wide := HudKit.title_font.get_string_size(String(entry[1]).to_upper(), HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + spacing * String(entry[1]).length()
		button.custom_minimum_size.x = ceilf(wide) + side * 2.0
		if not on:
			button.mouse_entered.connect(func() -> void: label.add_theme_color_override("font_color", HudKit.TEXT))
			button.mouse_exited.connect(func() -> void: label.add_theme_color_override("font_color", HudKit.TAN))
		button.pressed.connect(_pick_tab.bind(id))
		row.add_child(button)
	var side_pad := 6 if phone else 14
	return pad(row, [side_pad, 0, side_pad, 0])
