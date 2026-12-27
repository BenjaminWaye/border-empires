class_name HudRight
extends RefCounted
## The HUD's top-right column (client-hud-v2-rivals.ts, client-hud-v2.css):
## the victory line that opens Ranks ("Victory race" / "Nobody holding a
## path", the path someone holds, or the crowned winner), with the sector's
## name above it once the board says it, and under it the rival tokens of the
## empires you have met: wars, then truces, then allies, then the rest, five
## at most and a "+N" that opens Diplomacy. Phones keep only the victory pill.

const CAP := 5

## .hud-v2-season. Its first line is the sector label GalaxySectorBoard fills.
var clock := PanelContainer.new()
var rivals := HFlowContainer.new()
var _sector := HudKit.label("", HudKit.body_regular_font, 11, HudKit.MUTED)
var _title := HudKit.label("Victory race", HudKit.title_font, 15, HudKit.GOLD)
var _line := RichTextLabel.new()
var _hud: Hud
var _shown := ""
var _compact := false


func build(hud: Hud, parent: Control) -> void:
	_hud = hud
	var column := HudKit.column(4)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for node: Label in [_sector, _title]:
		node.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		column.add_child(node)
	HudKit.track(_sector, 0.66)
	HudKit.track(_title, 1.2)
	_line.bbcode_enabled = true
	_line.fit_content = true
	_line.scroll_active = false
	_line.autowrap_mode = TextServer.AUTOWRAP_OFF
	_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_line.add_theme_font_override("normal_font", HudKit.body_font)
	_line.add_theme_font_override("bold_font", HudKit.body_bold_font)
	_line.add_theme_font_size_override("normal_font_size", 13)
	_line.add_theme_font_size_override("bold_font_size", 13)
	_line.add_theme_color_override("default_color", HudKit.MUTED)
	column.add_child(_line)
	clock.add_child(column)
	clock.mouse_filter = Control.MOUSE_FILTER_STOP
	clock.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	clock.tooltip_text = "Victory race"
	clock.gui_input.connect(func(event: InputEvent) -> void:
		if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
			# A phone opens Ranks from the "Victory race ›" title only; the rest of the pill is map.
			if _compact and event.position.y > _title.position.y + _title.size.y + 12.0:
				return
			clock.accept_event()
			_hud.destination_pressed.emit("Ranks"))
	_style()
	parent.add_child(clock)
	rivals.alignment = FlowContainer.ALIGNMENT_END
	rivals.add_theme_constant_override("h_separation", 8)
	rivals.add_theme_constant_override("v_separation", 8)
	rivals.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(rivals)


func set_compact(phone: bool) -> void:
	_compact = phone
	_title.text = "Victory race ›" if phone else "Victory race"
	_title.add_theme_font_size_override("font_size", 10 if phone else 15)
	_sector.add_theme_font_size_override("font_size", 10 if phone else 11)
	_line.add_theme_font_size_override("normal_font_size", 11 if phone else 13)
	_line.add_theme_font_size_override("bold_font_size", 11 if phone else 13)
	(clock.get_child(0) as VBoxContainer).add_theme_constant_override("separation", 1 if phone else 4)
	_style()


func _style() -> void:
	var style := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	style.content_margin_left = 10 if _compact else 14
	style.content_margin_right = 10 if _compact else 14
	style.content_margin_top = 4 if _compact else 10
	style.content_margin_bottom = 4 if _compact else 10
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 14
	style.shadow_offset = Vector2(0, 10)
	clock.add_theme_stylebox_override("panel", style)


## Redraws the line and the tokens from the session (4 times a second).
func update(session: LiveSession) -> void:
	_sector.visible = _sector.text != ""
	var line := _race_line(session)
	if _line.text != line:
		_line.text = "[right]%s[/right]" % line
	if _compact:
		rivals.visible = false
		return
	rivals.visible = true
	var tokens := _tokens(session)
	var key := JSON.stringify(tokens)
	if key == _shown:
		return
	_shown = key
	for child in rivals.get_children():
		rivals.remove_child(child)
		child.queue_free()
	var count := mini(tokens.size(), CAP) + (1 if tokens.size() > CAP else 0)
	rivals.custom_minimum_size.x = minf(340.0, count * 66.0 - 8.0) if count > 0 else 0.0
	for token: Dictionary in tokens.slice(0, CAP):
		rivals.add_child(_token(session, token))
	if tokens.size() > CAP:
		var more := HudKit.plain_button(HudKit.INK, HudKit.GILT, HudKit.GOLD, 0)
		more.text = "+%d" % (tokens.size() - CAP)
		more.custom_minimum_size = Vector2(40, 40)
		more.add_theme_font_override("font", HudKit.mono_font)
		more.add_theme_font_size_override("font_size", 12)
		more.add_theme_color_override("font_color", HudKit.GOLD)
		more.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		more.pressed.connect(func() -> void: _hud.destination_pressed.emit("Diplomacy"))
		rivals.add_child(more)


func _race_line(session: LiveSession) -> String:
	var winner: Variant = session.season_winner
	if winner is Dictionary and not winner.is_empty():
		var who := "You" if String(winner.get("playerId", "")) == session.self_id else String(winner.get("playerName", ""))
		var path := String(winner.get("objectiveName", ""))
		return "[color=#%s]♛ [b][color=#%s]%s[/color][/b] won %s[/color]" % [HudKit.TEXT.to_html(false), HudKit.GOLD_HI.to_html(false), _escape(who if who != "" else "An empire"), _escape(path if path != "" else "the Sector Contest")]
	var holding: Dictionary = {}
	for entry: Variant in session.season_victory:
		if entry is Dictionary and bool(entry.get("conditionMet", false)) and String(entry.get("leaderName", "")) != "":
			if holding.is_empty() or float(entry.get("holdRemainingSeconds", INF)) < float(holding.get("holdRemainingSeconds", INF)):
				holding = entry
	if holding.is_empty():
		return "Nobody holding a path"
	var left := ""
	if holding.has("holdRemainingSeconds"):
		var hours := ceili(maxf(0.0, float(holding["holdRemainingSeconds"])) / 3600.0)
		left = " · %s" % ("%dh" % hours if hours >= 1 else "<1h")
	return "[color=#%s]⧗ [b][color=#%s]%s[/color][/b] holding %s%s[/color]" % [HudKit.TEXT.to_html(false), HudKit.RED_HI.to_html(false), _escape(String(holding["leaderName"])), _escape(String(holding.get("name", ""))), left]


func _escape(text: String) -> String:
	return text.replace("[", "[lb]")


## rivalTokens: wars, truces (soonest to end), allies, then the rest met.
func _tokens(session: LiveSession) -> Array:
	var state := SocialState.of(session)
	var out: Array = []
	var seen := {session.self_id: true}
	var friendly := {}
	for id: Variant in state.allies():
		friendly[String(id)] = true
	var truces: Array = []
	for row: Variant in session.social.get("activeTruces", []):
		if row is Dictionary:
			friendly[String(row.get("otherPlayerId", ""))] = true
			truces.append(row)
	if state.war != null:
		for id: Variant in state.war.opponents():
			if not seen.has(String(id)) and not friendly.has(String(id)):
				seen[String(id)] = true
				out.append({"id": String(id), "stance": "war", "label": "WAR"})
	truces.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.get("endsAt", 0)) < float(b.get("endsAt", 0)))
	for row: Dictionary in truces:
		var id := String(row.get("otherPlayerId", ""))
		if not seen.has(id):
			seen[id] = true
			out.append({"id": id, "stance": "truce", "label": "TRUCE %s" % SocialTerms.remaining(float(row.get("endsAt", 0)), session.now_ms())})
	for id: Variant in state.allies():
		if not seen.has(String(id)):
			seen[String(id)] = true
			out.append({"id": String(id), "stance": "ally", "label": "FEALTY"})
	for id: Variant in state.met:
		if not seen.has(String(id)):
			seen[String(id)] = true
			out.append({"id": String(id), "stance": "met", "label": "NO PACT"})
	return out


## .hud-v2-rival: a 40px crest token, the name and the stance under it.
func _token(session: LiveSession, token: Dictionary) -> Control:
	var id := String(token["id"])
	var named := session.name_of(id)
	if named == id or named == "":
		named = "Empire"
	var territory := session.territory
	var color := territory.colors[territory.empire_for(id)] if territory != null and territory.ids.has(id) else HudKit.EDGE
	var column := HudKit.column(3)
	column.custom_minimum_size.x = 58
	column.mouse_filter = Control.MOUSE_FILTER_STOP
	column.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	column.tooltip_text = "%s · %s" % [named, String(token["label"]).capitalize()]
	var face := SocialKit.crest(SocialState.of(session), id, named, color, 40)
	if token["stance"] == "truce":
		_dash(face)
	column.add_child(face)
	var name := HudKit.mono(named, HudKit.TEXT, 10)
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	name.clip_text = true
	name.custom_minimum_size.x = 58
	name.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
	column.add_child(name)
	var tints := {"war": HudKit.RED, "truce": HudKit.AMBER, "ally": HudKit.GREEN, "met": HudKit.TAN}
	# "TRUCE 1h 23m" keeps its time together: "TRUCE" / "1h 23m" (stanceLabelHtml).
	var words := String(token["label"])
	if words.begins_with("TRUCE "):
		words = "TRUCE " + words.substr(6).replace(" ", "\u00a0")
	var stance := HudKit.mono(words, tints[token["stance"]], 9)
	stance.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stance.autowrap_mode = TextServer.AUTOWRAP_WORD
	stance.custom_minimum_size.x = 58
	stance.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
	column.add_child(stance)
	for node: Control in [face, name, stance]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			column.accept_event()
			var state := SocialState.of(session)
			state.focus_id = id
			state.draft = {}
			_hud.destination_pressed.emit("Deal"))
	return column


## Bubble badges: AFC upgrades ready, Diplomacy requests and unread threads,
## Chronicle's unread activity plus unseen release notes (renderFast).
static func badges(session: LiveSession, figures: HudFigures) -> Dictionary:
	var counts := {}
	counts["afc"] = HudScreenAfcText.ready_count(session, session.domain_choices, "", String(session.player.get("afcUpgradeRuleset", session.init.get("afcUpgradeRuleset", ""))), session.player.get("afcUpgradeInstallAllowed", session.init.get("afcUpgradeInstallAllowed")))
	var social := session.social
	var state := SocialState.of(session)
	var unread := 0
	for value: Variant in state.unread.values():
		unread += int(value) if (value is int or value is float) else 1
	var offers := state.offers.filter(func(row: Variant) -> bool: return row is Dictionary and String(row.get("toPlayerId", "")) == session.self_id).size()
	counts["diplomacy"] = Array(social.get("allianceRequests", [])).size() + Array(social.get("truceRequests", [])).size() + offers + unread
	figures.chronicle.start(session)
	counts["chronicle"] = figures.chronicle.count()
	figures.rank.start(session)
	counts["ranks"] = figures.rank.text(Time.get_ticks_msec())
	return counts


## .hud-v2-rival-truce .hud-v2-rival-token: the 2px border drawn dashed,
## round the token's 8px corners.
static func _dash(face: PanelContainer) -> void:
	var style := (face.get_theme_stylebox("panel") as StyleBoxFlat).duplicate() as StyleBoxFlat
	var ink := style.border_color
	style.set_border_width_all(0)
	style.set_corner_radius_all(8)
	face.add_theme_stylebox_override("panel", style)
	face.draw.connect(func() -> void:
		var path := FlowGradientBox.make(Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT, 8.0)._outline(Rect2(Vector2.ZERO, face.size), 1.0)
		path.append(path[0])
		# Walk the outline laying 4px dashes with 4px gaps.
		var on := true
		var left := 4.0
		for i in path.size() - 1:
			var a := path[i]
			var b := path[i + 1]
			var length := a.distance_to(b)
			var at := 0.0
			while at < length:
				var step := minf(left, length - at)
				if on:
					face.draw_line(a.lerp(b, at / length), a.lerp(b, (at + step) / length), ink, 2.0, true)
				at += step
				left -= step
				if left <= 0.0:
					on = not on
					left = 4.0)
