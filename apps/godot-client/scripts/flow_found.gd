class_name FlowFound
extends Control
## Founding the House: the name and colour a new player picks before the
## map (the web's auth panel in "setup" mode: client-dom-markup.ts,
## client-auth-ui.ts, client-auth-profile-submit.ts,
## client-auth-setup-style.css). Sends SET_PROFILE; the card goes when the
## server says the profile no longer needs setting up.

const NAME_MAX := 24

var flow: FlowGame
var session: LiveSession
var required := false
var _modal := FlowModal.new()
var _name := ""
var _color := "#38b000"
var _picked := false
var _status := "One last step before the campaign begins."
var _status_error := false
var _busy := false
var _built_key := ""
var _counter: Label
var _clash: Label
var _status_label: Label
var _submit: Button
var _swatches: Array[Button] = []


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var style := FlowKit.panel_box(6, 36, 36)
	style.shadow = Color(0, 0, 0, 0.55)
	style.shadow_size = 40
	style.shadow_offset = Vector2(0, 32)
	_modal.max_width = 760.0
	_modal.build(style, Color(10 / 255.0, 7 / 255.0, 5 / 255.0), 26)
	# The card stands on the title art, as the web's setup step does.
	var art := FlowStartParts.backdrop(FlowStart.ART)
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_modal.add_child(art)
	_modal.move_child(art, 1)
	_modal.visible = false
	add_child(_modal)
	flow.block(_modal.backdrop)
	session.raw.connect(_on_raw)
	take_init()


func take_init() -> void:
	required = bool(session.player.get("profileNeedsSetup", false)) and flow.interactive()
	if required and _name == "":
		_name = String(session.player.get("suggestedName", session.player.get("name", ""))).substr(0, NAME_MAX)
		var suggested := suggested_colors()
		if not _picked and not suggested.is_empty():
			_color = suggested[0]


func suggested_colors() -> Array:
	var colors: Variant = session.player.get("suggestedColors")
	return (colors as Array).slice(0, 6) if colors is Array else []


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"PLAYER_UPDATE":
			if body.get("profileNeedsSetup") is bool:
				required = bool(body["profileNeedsSetup"]) and flow.interactive()
				if not required:
					_busy = false
		"ERROR":
			if required and _busy:
				_busy = false
				_set_status(String(body.get("message", body.get("code", "Could not save your empire profile."))), true)


## The colour is one another empire already flies (the server refuses near
## matches too, and says so).
func clash_text(color: String) -> String:
	var in_use: Variant = session.player.get("colorsInUse")
	if in_use is Dictionary and in_use.get("exact") is Array and color.to_lower() in in_use["exact"] and color.to_lower() != String(session.player.get("tileColor", "")).to_lower():
		return "That colour is already taken by another empire."
	return ""


func submit() -> void:
	if _busy:
		return
	if _name.strip_edges().length() < 2:
		_set_status("Display name must be at least 2 characters.", true)
		return
	_busy = true
	_set_status("Raising your banner...")
	session.send("SET_PROFILE", {"displayName": _name.strip_edges(), "color": _color})
	if FlowStore.entry.get("mode", "") in ["account", "guest"] and flow.auth.display_name != _name.strip_edges():
		flow.auth.set_display_name(_name.strip_edges())


func _set_status(text: String, error := false) -> void:
	_status = text
	_status_error = error
	if _status_label != null and is_instance_valid(_status_label):
		_status_label.text = text
		_status_label.add_theme_color_override("font_color", Color("ff9f9f") if error else Color("9ca3af"))
	if _submit != null and is_instance_valid(_submit):
		_submit.disabled = _busy


func _process(_delta: float) -> void:
	_modal.visible = required
	if not required:
		_built_key = ""
		return
	var view := get_viewport_rect().size
	var key := "%s|%s" % [view.x <= 720.0, suggested_colors()]
	if key != _built_key:
		_built_key = key
		_render(view)


func _render(view: Vector2) -> void:
	var narrow := view.x <= 720.0
	var style := _modal.frame.get_theme_stylebox("panel")
	style.content_margin_left = 20 if narrow else 36
	style.content_margin_right = 20 if narrow else 36
	style.content_margin_top = 24 if narrow else 40
	style.content_margin_bottom = 20 if narrow else 30
	_modal.body.add_theme_constant_override("separation", 18 if narrow else 26)
	var body := _modal.body
	FlowKit.clear(body)
	var brand := FlowKit.row(12)
	brand.add_child(FlowKit.text("⛨", FlowKit.spectral, 18, FlowKit.BRASS_300))
	brand.add_child(FlowKit.text("Border Empires", FlowKit.cinzel, 12 if narrow else 13, FlowKit.BRASS_300, 0.01, true))
	body.add_child(brand)
	var head := FlowKit.column(8)
	head.add_child(FlowKit.wrap(FlowKit.text("Found your first standard.", FlowKit.cinzel, 26 if narrow else int(clampf(view.x * 0.04, 32, 48)), FlowKit.BRASS_100, 0.01), true))
	head.add_child(FlowKit.wrap(FlowKit.text("Choose the name and color other empires will remember.", FlowKit.spectral, 15 if narrow else 20, FlowKit.PARCH_MUTED), true))
	body.add_child(head)
	var name_block := FlowKit.column(4)
	var input := FlowKit.field("Display name")
	input.max_length = NAME_MAX
	input.text = _name
	input.text_changed.connect(func(value: String) -> void:
		_name = value
		_counter.text = "%d/%d" % [value.length(), NAME_MAX])
	input.focus_entered.connect(input.select_all)
	name_block.add_child(input)
	_counter = FlowKit.text("%d/%d" % [_name.length(), NAME_MAX], FlowKit.spectral, 12, Color("8c95a6"))
	_counter.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	name_block.add_child(_counter)
	body.add_child(name_block)
	var block := FlowKit.panel(FlowKit.box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.6), FlowKit.BRASS_700, 12, 1, 14, 14))
	var colors := FlowKit.column(12)
	block.add_child(colors)
	colors.add_child(FlowKit.text("Nation color", FlowKit.cinzel, 15, FlowKit.BRASS_300, 0.06, true))
	var grid := GridContainer.new()
	grid.columns = 3 if narrow else 6
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 10)
	_swatches.clear()
	for code: Variant in suggested_colors():
		if not Color.html_is_valid(String(code)):
			continue
		var swatch := Button.new()
		swatch.focus_mode = Control.FOCUS_NONE
		swatch.custom_minimum_size.y = 44
		swatch.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		swatch.set_meta("color", String(code))
		swatch.pressed.connect(_pick.bind(String(code), null))
		_swatches.append(swatch)
		grid.add_child(swatch)
	colors.add_child(grid)
	var custom := FlowKit.row(12)
	var custom_label := FlowKit.text("Custom", FlowKit.spectral, 15, FlowKit.PARCH_MUTED)
	custom_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	custom.add_child(custom_label)
	var picker := ColorPickerButton.new()
	picker.custom_minimum_size = Vector2(58, 36)
	picker.edit_alpha = false
	picker.color = Color.html(_color)
	picker.color_changed.connect(func(value: Color) -> void: _pick("#" + value.to_html(false), picker))
	custom.add_child(picker)
	colors.add_child(custom)
	_clash = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 12, FlowKit.EMBER_400))
	colors.add_child(_clash)
	body.add_child(block)
	_submit = FlowKit.panel_button("Enter the map", submit, 17 if view.x > 480.0 else 16, 68 if view.x > 900.0 else 36)
	var fill := FlowKit.box(Color("374154"), Color(112 / 255.0, 128 / 255.0, 154 / 255.0, 0.42), 4, 1, 10, 8)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		_submit.add_theme_stylebox_override(state, fill)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		_submit.add_theme_color_override(state, Color.WHITE)
	body.add_child(_submit)
	body.add_child(FlowStartParts.legal(view.x))
	_status_label = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 15, Color("9ca3af")), true)
	body.add_child(_status_label)
	_set_status(_status, _status_error)
	_paint_swatches()


func _pick(code: String, picker: Variant) -> void:
	_color = code.to_lower()
	_picked = true
	_paint_swatches()
	if picker == null:
		_built_key = ""


func _paint_swatches() -> void:
	for swatch in _swatches:
		var code := String(swatch.get_meta("color"))
		var chosen := code.to_lower() == _color.to_lower()
		var style := FlowKit.box(Color.html(code), FlowKit.BRASS_100 if chosen else FlowKit.BRASS_700, 14, 2 if chosen else 1)
		if chosen:
			style.shadow_color = Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.35)
			style.shadow_size = 3
		for state: String in ["normal", "hover", "pressed"]:
			swatch.add_theme_stylebox_override(state, style)
	if _clash != null and is_instance_valid(_clash):
		_clash.text = clash_text(_color)
		_clash.visible = _clash.text != ""
