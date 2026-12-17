class_name HudScreenCosmetics
extends HudScreenBase
## "Update your empire" (the web client's client-hud-profile-edit-overlay.ts
## with client-profile-edit-crest.ts): name, nation colour and House crest,
## each changeable once per Sector Contest. "Save Changes" sends SET_PROFILE
## for a new name or colour and SET_COSMETIC for a new crest; the screen shows
## them only once the server answers.

const ERRORS := {"COSMETIC_NOT_OWNED": "Your account does not own that crest.", "COSMETIC_INVALID": "That crest does not exist.",
	"COSMETIC_RATE_LIMITED": "Wait a moment, then save again.", "COSMETIC_LIMIT": "Crest already changed this contest."}

var state: SocialState
## null until the player picks; "" is the letter.
var _chosen: Variant = null
var _color: Variant = null
var _name_text := ""
var _sent_at := -1.0e12
var _save: Button


func title() -> String:
	return "Update your empire"


func hint() -> String:
	return "Once per Sector Contest."


func max_width() -> float:
	return 460.0


func listens() -> Array:
	return ["social", "player"]


func opened() -> void:
	state = SocialState.of(session)
	_chosen = null
	_color = null
	_name_text = ""
	session.send("REQUEST_COSMETICS")
	if state.test_act.begins_with("crest:"):  # test help: --act=crest:<id> picks a crest
		_chosen = state.test_act.trim_prefix("crest:")
		state.test_act = ""


func _catalog(slot: String) -> Array:
	return as_array(SocialState.data().get("cosmetics")).filter(func(entry: Variant) -> bool: return entry is Dictionary and String(entry.get("slot", "")) == slot)


func _own_name() -> String:
	var styled := String(style_of(session.self_id).get("name", ""))
	return styled if styled != "" else String(session.player.get("name", "?"))


func _picked(slot: String) -> String:
	return String(as_dict(state.cosmetics.get("selected")).get(slot, ""))


func _left(used: bool) -> String:
	return "used" if used else "1 change left"


func build(body: VBoxContainer) -> void:
	var owned := as_array(state.cosmetics.get("owned"))
	var name_used := bool(session.player.get("nameChangeUsed", false))
	var color_used := bool(session.player.get("colorChangeUsed", false))
	var used := bool(state.cosmetics.get("crestChangeUsed", false))
	var current := _picked("crest")
	var chosen := current if _chosen == null else String(_chosen)
	var own_color := color_of(session.self_id)
	var color: Color = own_color if _color == null else _color

	body.add_child(HudKit.mono("Name · %s" % _left(name_used), HudKit.MUTED, 11))
	var edit := SocialKit.line_edit(_own_name(), 24)
	edit.text = _name_text
	edit.editable = not name_used
	edit.text_changed.connect(func(text: String) -> void:
		_name_text = text
		_check(current, own_color))
	body.add_child(edit)
	var blank := HudKit.mono("Blank keeps name", HudKit.MUTED, 10)
	blank.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	body.add_child(blank)

	section(body, "Nation color")
	body.add_child(HudKit.mono("Colour · %s" % _left(color_used), HudKit.MUTED, 11))
	var swatches := SocialKit.flow()
	for hex: Variant in as_array(session.player.get("suggestedColors")).slice(0, 6):
		var swatch := Button.new()
		swatch.custom_minimum_size = Vector2(44, 40)
		swatch.focus_mode = Control.FOCUS_NONE
		swatch.disabled = color_used
		var tone := Color.html(String(hex))
		for style_name: String in ["normal", "hover", "pressed", "disabled"]:
			swatch.add_theme_stylebox_override(style_name, HudKit.box(tone, HudKit.GOLD if tone.is_equal_approx(color) else Color(1, 1, 1, 0.25), 0, 8))
		swatch.pressed.connect(func() -> void:
			_color = tone
			host.refresh())
		swatches.add_child(swatch)
	body.add_child(swatches)
	var custom := HudKit.row(8)
	var custom_label := name_label("Custom", HudKit.TEXT, 13)
	custom_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	custom.add_child(custom_label)
	var picker := ColorPickerButton.new()
	picker.color = color
	picker.edit_alpha = false
	picker.disabled = color_used
	picker.custom_minimum_size = Vector2(48, 34)
	picker.focus_mode = Control.FOCUS_NONE
	picker.popup_closed.connect(func() -> void:
		_color = picker.color
		host.refresh())
	custom.add_child(picker)
	body.add_child(custom)

	section(body, "House crest")
	body.add_child(HudKit.mono("Crest · %s" % _left(used), HudKit.MUTED, 11))
	var preview := HudKit.row(10)
	preview.add_child(_emblem(chosen, color, 52))
	preview.add_child(wrapped("Shown to every House. Looks only.", HudKit.MUTED, 12))
	body.add_child(preview)
	var grid := GridContainer.new()
	grid.columns = maxi(3, int(floor(minf(host.body_width(), max_width()) / 72.0)))
	grid.add_theme_constant_override("h_separation", 6)
	grid.add_theme_constant_override("v_separation", 6)
	grid.add_child(_pick("", "Letter", chosen, color, used))
	for entry: Dictionary in _catalog("crest"):
		if bool(entry.get("free", false)) or String(entry.get("id", "")) in owned:
			grid.add_child(_pick(String(entry["id"]), String(entry.get("label", "")), chosen, color, used))
	body.add_child(grid)
	var error := state.last_error
	if float(error.get("at", 0)) >= _sent_at and _sent_at > 0.0:
		var code := String(error.get("code", ""))
		body.add_child(wrapped(ERRORS[code] if ERRORS.has(code) else String(error.get("message", "")), HudKit.ALERT, 13))


func _changes(current: String, own_color: Color) -> Dictionary:
	var out := {}
	var text := _name_text.strip_edges()
	if text.length() >= 2 and text != _own_name():
		out["name"] = text
	if _color != null and not (_color as Color).is_equal_approx(own_color):
		out["color"] = "#" + (_color as Color).to_html(false)
	if _chosen != null and String(_chosen) != current:
		out["crest"] = String(_chosen)
	return out


func _check(current: String, own_color: Color) -> void:
	if _save != null and is_instance_valid(_save):
		_save.disabled = _changes(current, own_color).is_empty()


func build_footer(footer: VBoxContainer) -> void:
	var line := HudKit.row(8)
	line.alignment = BoxContainer.ALIGNMENT_END
	line.add_child(small_button("Cancel", false, host.open.bind("Profile")))
	var current := _picked("crest")
	var own_color := color_of(session.self_id)
	_save = small_button("Save Changes", true, func() -> void:
		var changes := _changes(current, own_color)
		_sent_at = session.now_ms()
		if changes.has("name") or changes.has("color"):
			# SET_PROFILE applies both fields as sent, so each carries its target value.
			var fields := {"displayName": changes.get("name", _own_name()), "color": changes.get("color", "#" + own_color.to_html(false))}
			session.send("SET_PROFILE", fields)
		if changes.has("crest"):
			session.send("SET_COSMETIC", {"slot": "crest", "cosmeticId": changes["crest"] if changes["crest"] != "" else null})
		_chosen = null
		_color = null
		_name_text = "")
	line.add_child(_save)
	footer.add_child(line)
	_check(current, own_color)


func _emblem(crest_id: String, color: Color, size: int) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(color, HudKit.TEXT, 0, 10 if size > 40 else 7)
	style.set_border_width_all(2)
	panel.add_theme_stylebox_override("panel", style)
	panel.custom_minimum_size = Vector2(size, size)
	panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	panel.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var texture := SocialKit.crest_texture(crest_id, size) if crest_id != "" else null
	if texture != null:
		var face := TextureRect.new()
		face.texture = texture
		face.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		face.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		face.custom_minimum_size = Vector2(size - 10, size - 10)
		face.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(face)
	else:
		var letter := HudKit.label(_own_name().strip_edges().left(1).to_upper(), HudKit.title_font, 24 if size > 40 else 16, Color.html(SocialKit.CREST_INK))
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		letter.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(letter)
	return panel


func _pick(crest_id: String, label: String, chosen: String, color: Color, locked: bool) -> Control:
	var active := chosen == crest_id
	var panel := card(Callable() if locked else func() -> void:
		_chosen = crest_id
		host.refresh(), active)
	panel.custom_minimum_size = Vector2(64, 0)
	panel.modulate = Color(1, 1, 1, 0.55) if locked and not active else Color.WHITE
	var column := HudKit.column(4)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(_emblem(crest_id, color, 34))
	var name_text := HudKit.mono(label, HudKit.GOLD if active else HudKit.MUTED, 10)
	name_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name_text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(name_text)
	panel.add_child(column)
	return panel
