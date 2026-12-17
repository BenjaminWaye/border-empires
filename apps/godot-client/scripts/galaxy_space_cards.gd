class_name GalaxySpaceCards
extends Control
## Space View's action cards, after the web's client-space-cards/
## (space-cards.ts, space-cards-html.ts, space-cards-style.ts,
## space-cards-standings.ts): the bar (Domain race, Court, Influence,
## Production), the Standings list, the system tabs and bodies, and the hand of
## decree or order cards. Card contents come from GalaxySpaceCardsModel, which
## reads only the Duke status the gateway sent.

const H = preload("res://scripts/hud_kit.gd")
const F = preload("res://scripts/galaxy_format.gd")
const M = preload("res://scripts/galaxy_space_cards_model.gd")
const TRACK := Color("2a241b")
const CREAM := Color("f6ecd4")
const BODY_NAMES := {"GAS_GIANT": "Gas giant", "ASTEROID_BELT": "Belt", "ICE_MOON": "Ice moon"}
const ICON_PATHS := {
	"crown": "M4 17l2-9 6 5 6-5 2 9z",
	"court": "M4 20h16M6 20V10M10 20V10M14 20V10M18 20V10M3 10l9-6 9 6z",
	"scroll": "M7 4h10v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6M9 13h6",
	"flag": "M5 21V4M5 4h11l-2 4 2 4H5",
	"shield": "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z",
	"probe": "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 110 8 4 4 0 010-8z",
	"planet": "M12 7a5 5 0 110 10 5 5 0 010-10zM3 14c3-2 15-6 18-6",
	"wrench": "M14 6a4 4 0 00-5 5L4 16l4 4 5-5a4 4 0 005-5l-3 1-2-2z",
	"wall": "M4 20V8l8-4 8 4v12zM9 20v-6h6v6",
	"sword": "M5 19l4-4M14 4h6v6L10 20l-6-6z",
	"eye": "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z",
	"lend": "M4 12h12M12 6l6 6-6 6M4 5v14",
}

var view: GalaxySpaceView
## "" is the galaxy stop; otherwise the season id of the system shown.
var stop := ""
var message := ""
var busy := false
var confirming_cancel := false
var standings_open := false
var _advance_from: Variant = null
var _top := VBoxContainer.new()
var _wrap := VBoxContainer.new()
var _icons := {}
var _since := 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top.add_theme_constant_override("separation", 8)
	_top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_top)
	_wrap.add_theme_constant_override("separation", 8)
	_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_wrap)


func _process(delta: float) -> void:
	_since += delta
	if _since >= 30.0 and not busy and is_visible_in_tree():
		render()
	elif is_visible_in_tree():
		_layout()  # wrapped text settles its height a frame after a redraw


## Called with every fresh Duke status.
func set_status() -> void:
	var status := view.status
	if stop != "" and not status.get("systems", []).any(func(s: Dictionary) -> bool: return s["seasonId"] == stop):
		stop = ""
	if _advance_from != null and not status.is_empty():
		var from := String(_advance_from)
		_advance_from = null
		go(M.next_stop(status, from))
		return
	render()


func show_stop(next: String) -> void:
	if stop == next:
		return
	stop = next
	message = ""
	render()


func go(next: String) -> void:
	stop = next
	message = ""
	confirming_cancel = false
	view.stop_changed(next)
	render()


func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var label := H.label(text, font, size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func _plain(text: String, fill: Color, border: Color, font: Font, size: int, color: Color, min_height: float, pad := 12) -> Button:
	var button := Button.new()
	button.text = text
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size.y = min_height
	button.add_theme_font_override("font", font)
	button.add_theme_font_size_override("font_size", size)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		button.add_theme_stylebox_override(state, GalaxyKit.box(fill, border, 0, pad, 0))
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		button.add_theme_color_override(state, color)
	return button


func _strip(text: String, border: Color, color: Color, fill := H.INK) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", GalaxyKit.box(fill, border, 0, 12, 5))
	panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.autowrap_mode = TextServer.AUTOWRAP_OFF
	label.scroll_active = false
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_font_override("normal_font", H.body_font)
	label.add_theme_font_override("bold_font", H.title_font)
	label.add_theme_font_size_override("normal_font_size", 13)
	label.add_theme_font_size_override("bold_font_size", 13)
	label.add_theme_color_override("default_color", color)
	label.text = text
	panel.add_child(label)
	return panel


func _icon(name: String, color: Color) -> Texture2D:
	var key := "%s:%s" % [name, color.to_html(false)]
	if not _icons.has(key):
		var image := Image.new()
		image.load_svg_from_string('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="%s" fill="none" stroke="#%s" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>' % [ICON_PATHS[name], color.to_html(false)], 2.0)
		_icons[key] = ImageTexture.create_from_image(image)
	return _icons[key]


func render() -> void:
	_since = 0.0
	for box: Control in [_top, _wrap]:
		for child in box.get_children():
			box.remove_child(child)
			child.queue_free()
	var status := view.status
	visible = not status.is_empty()
	if not visible:
		return
	var now := view.now()
	_top.add_child(_bar(status))
	if standings_open:
		_top.add_child(_standings(status))
	elif stop != "":
		_systems(status)
	if not standings_open:
		_hand(status, now)
	_layout()


func _bar(status: Dictionary) -> PanelContainer:
	var narrow := get_viewport_rect().size.x <= 600.0
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", GalaxyKit.box(H.INK, H.EDGE, 0, 8 if narrow else 10, 6))
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 6 if narrow else 8)
	flow.add_theme_constant_override("v_separation", 8)
	if stop != "":
		var back := _plain("‹ Galaxy", H.CHIP, H.LINE, H.title_font, 13, H.TEXT, 34)
		back.pressed.connect(func() -> void:
			if not busy:
				go(""))
		flow.add_child(back)
	var rivals: Array = status["politics"].get("rivals", []) if status.get("politics") is Dictionary else []
	var weight := float(status["meters"]["domainWeight"])
	var leader := weight
	for rival: Dictionary in rivals:
		leader = maxf(leader, float(rival["weight"]))
	var race := Button.new()
	race.flat = true
	race.focus_mode = Control.FOCUS_NONE
	race.tooltip_text = "Domain Weight: the strongest Duke when the Court falls becomes Emperor. Press for the standings."
	race.custom_minimum_size = Vector2(minf(320.0, get_viewport_rect().size.x - 60.0) if not narrow else get_viewport_rect().size.x - 100.0, 34)
	var column := VBoxContainer.new()
	column.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.add_theme_constant_override("separation", 3)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bar := GalaxyKit.bar((weight / leader) if leader > 0.0 else 1.0, H.GOLD_HI, 8.0)
	bar.add_theme_stylebox_override("background", GalaxyKit.box(TRACK, Color.TRANSPARENT, 0, 0, 0))
	bar.add_theme_stylebox_override("fill", GalaxyKit.box(H.GOLD_HI, Color.TRANSPARENT, 0, 0, 0))
	column.add_child(bar)
	var words := HBoxContainer.new()
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var mine := _label("Domain %d · rank #%d" % [int(round(weight)), int(status["meters"]["rank"])], H.mono_bold_font, 11, H.GOLD_HI)
	mine.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.add_child(mine)
	words.add_child(_label("%s ›" % ("You lead" if int(status["meters"]["rank"]) == 1 else "Leader %d" % int(round(leader))), H.mono_font, 11, H.GOLD_HI if standings_open else H.MUTED))
	column.add_child(words)
	race.add_child(column)
	race.pressed.connect(func() -> void:
		standings_open = not standings_open
		render())
	flow.add_child(race)
	var production := 0.0
	for system: Dictionary in status.get("systems", []):
		production += float(system.get("ratePerDay", 0))
	for stat: Array in [["Court", F.n(status["court"]["current"]), "Court Strength: when it falls, the era ends"], ["Influence", str(int(floorf(float(status["influence"])))), "Influence pays for decrees"], ["Production", str(int(round(production))), "Production: how fast your systems build"]]:
		var chip := PanelContainer.new()
		chip.tooltip_text = String(stat[2])
		chip.custom_minimum_size.y = 34
		chip.add_theme_stylebox_override("panel", GalaxyKit.box(H.CHIP, H.LINE, 0, 6 if narrow else 10, 0))
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 4 if narrow else 6)
		row.add_child(_label(String(stat[0]), H.mono_font, 10 if narrow else 11, H.MUTED))
		row.add_child(_label(String(stat[1]), H.mono_bold_font, 12 if narrow else 13, H.TEXT))
		chip.add_child(row)
		flow.add_child(chip)
	panel.add_child(flow)
	return panel


func _standings(status: Dictionary) -> Control:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", GalaxyKit.box(H.INK, H.EDGE, 0, 10, 8))
	panel.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	panel.custom_minimum_size.x = minf(360.0, get_viewport_rect().size.x - 80.0)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 2)
	var head := HBoxContainer.new()
	var title := _label("Standings · Domain", H.title_font, 14, H.GOLD_HI)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := Button.new()
	close.text = "Close"
	close.flat = true
	close.focus_mode = Control.FOCUS_NONE
	close.custom_minimum_size.y = 32
	close.add_theme_font_override("font", H.body_font)
	close.add_theme_color_override("font_color", H.GOLD)
	close.pressed.connect(func() -> void:
		standings_open = false
		render())
	head.add_child(close)
	column.add_child(head)
	for entry: Dictionary in M.standing_rows(status):
		var row := PanelContainer.new()
		row.custom_minimum_size.y = 32
		row.add_theme_stylebox_override("panel", GalaxyKit.box(H.CHIP if entry["me"] else Color.TRANSPARENT, H.GOLD if entry["me"] else Color.TRANSPARENT, 0, 6, 0))
		var line := HBoxContainer.new()
		line.add_theme_constant_override("separation", 8)
		var rank := _label("#%d" % int(entry["rank"]), H.mono_font, 12, H.MUTED)
		rank.custom_minimum_size.x = 36
		line.add_child(rank)
		var name := _label(String(entry["label"]), H.mono_font, 12, H.TEXT)
		name.clip_text = true
		name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		line.add_child(name)
		if entry["isAi"]:
			line.add_child(_label("AI", H.mono_font, 10, H.MUTED))
		line.add_child(_label(str(int(round(float(entry["weight"])))), H.mono_bold_font, 12, H.GOLD_HI))
		row.add_child(line)
		column.add_child(row)
	var note := ""
	if not (status.get("politics") is Dictionary):
		note = "Rival standings are not available right now."
	elif status["politics"].get("rivals", []).is_empty():
		note = "No rival Dukes hold a world yet."
	for words: String in [note, "The strongest Duke when the Court falls becomes Emperor."]:
		if words != "":
			var line := _label(words, H.body_font, 11, H.MUTED)
			line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			column.add_child(line)
	panel.add_child(column)
	return panel


func _systems(status: Dictionary) -> void:
	var tabs := HFlowContainer.new()
	tabs.add_theme_constant_override("h_separation", 6)
	tabs.add_theme_constant_override("v_separation", 6)
	var shown := {}
	for system: Dictionary in status.get("systems", []):
		var on: bool = system["seasonId"] == stop
		if on:
			shown = system
		var stability := float(system["stability"])
		var tab := _plain("", TRACK if on else H.INK, H.GOLD if on else H.LINE, H.title_font, 13, H.TEXT, 40)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		row.mouse_filter = Control.MOUSE_FILTER_IGNORE
		if bool(system["order"].get("ready", false)):
			var dot := _label("●", H.body_font, 9, H.GOLD_HI)
			dot.tooltip_text = "Order ready"
			row.add_child(dot)
		row.add_child(_label(String(system["label"]), H.title_font, 13, H.TEXT))
		var meter := GalaxyKit.bar(stability / 100.0, H.GREEN if stability >= 80.0 else (H.AMBER if stability >= 40.0 else H.RED), 6.0)
		meter.add_theme_stylebox_override("background", GalaxyKit.box(H.LINE, Color.TRANSPARENT, 0, 0, 0))
		meter.add_theme_stylebox_override("fill", GalaxyKit.box(H.GREEN if stability >= 80.0 else (H.AMBER if stability >= 40.0 else H.RED), Color.TRANSPARENT, 0, 0, 0))
		meter.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		meter.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		meter.custom_minimum_size.x = 44
		row.add_child(meter)
		row.add_child(_label("Stab.", H.body_font, 11, H.MUTED))
		row.add_child(_label(F.n(stability), H.mono_font, 12, H.TEXT))
		var pad := MarginContainer.new()
		pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pad.add_theme_constant_override("margin_left", 12)
		pad.add_theme_constant_override("margin_right", 12)
		pad.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		pad.add_child(row)
		tab.add_child(pad)
		tab.custom_minimum_size.x = row.get_combined_minimum_size().x + 24.0
		tab.pressed.connect(func() -> void:
			if not busy:
				go(String(system["seasonId"])))
		tabs.add_child(tab)
	_top.add_child(tabs)
	var bodies: Array = shown.get("bodies", [])
	if bodies.is_empty():
		return
	var chips := HFlowContainer.new()
	chips.add_theme_constant_override("h_separation", 6)
	chips.add_theme_constant_override("v_separation", 6)
	for body: Dictionary in bodies:
		var building: bool = shown.get("slot") is Dictionary and shown["slot"].get("bodyIndex") != null and int(shown["slot"]["bodyIndex"]) == int(body["index"])
		var developed: bool = body.get("development") is Dictionary
		var state := String(body["development"]["label"]) if developed else ("Base" if bool(body.get("base", false)) else "No base")
		var chip := PanelContainer.new()
		var style := GalaxyKit.box(H.INK, H.GOLD if developed else (H.EDGE if bool(body.get("base", false)) else H.LINE), 0, 9, 4)
		if building:
			style.border_color = H.GOLD
			style.set_border_width_all(2)
		chip.add_theme_stylebox_override("panel", style)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		row.add_child(_label(String(BODY_NAMES.get(String(body["kind"]), body["kind"])), H.title_font, 12, H.TEXT))
		row.add_child(_label("%s%s" % [state, " · building" if building else ""], H.body_font, 12, H.GOLD_HI if developed else H.TAN))
		chip.add_child(row)
		chips.add_child(chip)
	_top.add_child(chips)


func _hand(status: Dictionary, now: float) -> void:
	var system := {}
	for candidate: Dictionary in status.get("systems", []):
		if candidate["seasonId"] == stop:
			system = candidate
	var ready := bool(status.get("decree", {}).get("ready", false)) if stop == "" else bool(system.get("order", {}).get("ready", false))
	if stop == "":
		var decree: Dictionary = status.get("decree", {})
		_wrap.add_child(_strip("[b]Decree ready[/b] · one a day, for your whole empire" if ready else "Decree used · next in %s" % F.duration((float(decree["readyAt"]) if decree.get("readyAt") != null else now) - now), H.LINE, H.TAN))
	elif not system.is_empty():
		var order: Dictionary = system["order"]
		var text := "[b]%s: order ready[/b]" % GalaxyKit.esc(system["label"]) if ready else "%s: next order in %s" % [GalaxyKit.esc(system["label"]), F.duration((float(order["readyAt"]) if order.get("readyAt") != null else now) - now)]
		var turn := HBoxContainer.new()
		turn.alignment = BoxContainer.ALIGNMENT_CENTER
		turn.mouse_filter = Control.MOUSE_FILTER_IGNORE
		if system.get("slot") is Dictionary:
			text += " · building %s, %s" % [GalaxyKit.esc(system["slot"]["label"]), F.duration(float(system["slot"]["completesAt"]) - now)]
		turn.add_child(_strip(text, H.LINE, H.TAN))
		if system.get("slot") is Dictionary:
			var cancel := _plain("Really cancel? Today's order stays used" if confirming_cancel else "Cancel", H.INK, H.LINE, H.body_font, 13, H.GOLD, 0, 8)
			cancel.pressed.connect(_cancel)
			turn.add_child(cancel)
		_wrap.add_child(turn)
		var smoke := M.smoke_reason(status, stop, now)
		if smoke != "":
			_wrap.add_child(_strip(GalaxyKit.esc(smoke), H.RED, H.RED_HI))
	if message != "":
		_wrap.add_child(_strip(GalaxyKit.esc(message), H.RED, H.TEXT, Color("2a1613")))
	var hand: Array = M.decree_cards(status, now) if stop == "" else M.order_cards(status, stop, now)
	if not ready:
		hand = hand.filter(func(c: Dictionary) -> bool: return c["urgent"] or (c["free"] and c["disabledReason"] == null))
	if not hand.is_empty():
		var scroll := ScrollContainer.new()
		scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		scroll.mouse_filter = Control.MOUSE_FILTER_PASS
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		row.alignment = BoxContainer.ALIGNMENT_CENTER
		row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		for card: Dictionary in hand:
			row.add_child(GalaxySpaceCardFace.build(self, card))
		scroll.add_child(row)
		scroll.custom_minimum_size.y = row.get_combined_minimum_size().y + 20.0
		_wrap.add_child(GalaxyPaint.fade(scroll, false, 40.0))  # .sc-hand.sv-scroll-more
	if not ready:
		var next: String = M.next_stop(status, stop)
		if next != "":
			var waiting: Array = status.get("systems", []).filter(func(s: Dictionary) -> bool: return bool(s["order"].get("ready", false)) and s["seasonId"] != stop)
			var label := "%d systems have an order ready" % waiting.size()
			if waiting.size() == 1:
				label = "%s has an order ready" % String(waiting[0]["label"])
			var go_next := _plain("%s ›" % label, H.INK, H.GOLD, H.title_font, 14, H.GOLD_HI, 44, 16)
			go_next.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			go_next.pressed.connect(func() -> void:
				if not busy:
					go(next))
			_wrap.add_child(go_next)


## Plays a card: one Duke action, then a status reload. Nothing changes on
## screen until the server has answered.
func play(action: Dictionary) -> void:
	if busy:
		return
	busy = true
	var from := stop
	view.api.post(String(action["path"]), action["payload"], func(code: int, reply: Variant) -> void:
		var ok: bool = code >= 200 and code < 300 and not (reply is Dictionary and reply.get("ok") == false)
		message = "" if ok else F.failure(code, reply, view.now(), view.status.get("court", {}).get("offer", {}).get("moveLockedUntil"))
		busy = false
		if ok and bool(action.get("movesOn", true)):
			_advance_from = from
		view.reload_status())


func _cancel() -> void:
	if busy or stop == "":
		return
	if not confirming_cancel:
		confirming_cancel = true
		render()
		return
	busy = true
	view.api.post("/hq/galaxy/duke/systems/%s/build/cancel" % stop.uri_encode(), {}, func(code: int, reply: Variant) -> void:
		var ok: bool = code >= 200 and code < 300 and not (reply is Dictionary and reply.get("ok") == false)
		message = "" if ok else F.failure(code, reply, view.now())
		busy = false
		confirming_cancel = false
		view.reload_status())


func _layout() -> void:
	var size_now := get_viewport_rect().size
	var phone := size_now.x <= 900.0
	_top.position = Vector2(12, 12) if phone else Vector2(16, 64)
	_top.size = Vector2(size_now.x - (76.0 if phone else 32.0), 0)
	var bottom := (68.0 + 8.0 + 16.0) if phone else 18.0
	_wrap.size = Vector2(size_now.x - 32.0, 0)
	var height := _wrap.get_combined_minimum_size().y
	_wrap.position = Vector2(16, size_now.y - bottom - height)
