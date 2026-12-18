class_name FlowGuestSave
extends FlowDialog
## A guest's "Save your empire": the gold badge at the bottom of the map and
## the panel it opens (client-guest-save/client-guest-save-panel.ts and
## -style.css, with the native app's form from
## client-native/client-native-guest-save.ts): email and password turn the
## guest login into a kept account.

const NUDGE_AFTER_S := 600.0
const INTROS := {
	"badge": "You're playing as a guest.",
	"diplomacy": "Fealty and truces are for saved empires. You're playing as a guest.",
	"nudge": "Enjoying it? Save your empire so you don't lose it.",
	"next-contest": "Joining the next Sector Contest needs a saved empire. You're playing as a guest.",
	"contest-email": "Save your empire to get an email when the next Sector Contest starts. You're playing as a guest.",
	"share": "Sharing your House profile needs a saved empire. You're playing as a guest.",
}

var _badge: Button
var _email := ""
var _password := ""
var _status: Label
var _played := 0.0


func _frame() -> void:
	modal.max_width = 440.0
	modal.margins = [16.0, 16.0]
	var style := FlowKit.box(Color(24 / 255.0, 17 / 255.0, 10 / 255.0, 0.97), Color(226 / 255.0, 178 / 255.0, 79 / 255.0, 0.45), 14, 1, 22, 22)
	style.content_margin_top = 24
	style.shadow_color = Color(0, 0, 0, 0.55)
	style.shadow_size = 30
	style.shadow_offset = Vector2(0, 24)
	modal.build(style, Color(8 / 255.0, 6 / 255.0, 3 / 255.0, 0.66), 10)
	_badge = Button.new()
	_badge.focus_mode = Control.FOCUS_NONE
	_badge.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_badge.add_theme_font_override("font", FlowKit.spaced(FlowKit.spectral_700, 0.02, 13))
	_badge.add_theme_font_size_override("font_size", 13)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		_badge.add_theme_color_override(key, Color("1d1408"))
	var gold := FlowGradientBox.make(Color("e2b24f"), Color("b07a22"), Color(1, 226 / 255.0, 168 / 255.0, 0.55), 18, 14, 8)
	gold.shadow = Color(0, 0, 0, 0.4)
	gold.shadow_size = 9
	gold.shadow_offset = Vector2(0, 6)
	for state: String in ["normal", "hover", "pressed"]:
		_badge.add_theme_stylebox_override(state, gold)
	_badge.pressed.connect(open_panel.bind("badge"))
	_badge.visible = false


## The badge sits on the HUD itself, under this dialog.
func add_badge(to: Node) -> void:
	to.add_child(_badge)
	flow.block(_badge)


func open_panel(reason: String) -> void:
	_render(String(INTROS.get(reason, INTROS["badge"])))
	_show()


func _render(intro: String) -> void:
	var body := modal.body
	FlowKit.clear(body)
	var head := FlowKit.row(8)
	var title := FlowKit.text("Save your empire", FlowKit.spectral_700, 24, Color("f0d59a"))
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := FlowKit.link_button("×", Color(236 / 255.0, 226 / 255.0, 206 / 255.0, 0.95), 22, close_dialog)
	close.underline = LinkButton.UNDERLINE_MODE_NEVER
	close.custom_minimum_size = Vector2(30, 30)
	head.add_child(close)
	body.add_child(head)
	body.add_child(FlowKit.wrap(FlowKit.text(intro, FlowKit.spectral, 16, Color(226 / 255.0, 216 / 255.0, 196 / 255.0, 0.82))))
	var benefits := FlowKit.column(4)
	for line: String in ["Keep this empire", "Swear fealty and make truces", "Get Sector Contest updates by email"]:
		benefits.add_child(FlowKit.wrap(FlowKit.text("•  " + line, FlowKit.spectral, 15, Color(236 / 255.0, 226 / 255.0, 206 / 255.0, 0.95))))
	body.add_child(benefits)
	body.add_child(_note("A guest empire lives only on this device. Uninstalling the app or clearing app data loses it."))
	# The native app's ways to save: Apple on iOS, Google, then email and password.
	if OS.get_name() == "iOS":
		body.add_child(_provider("Continue with Apple", Color.BLACK, Color.WHITE))
	body.add_child(_provider("Continue with Google", Color("d9a53f"), Color("1d1408")))
	var rule := FlowKit.text("or", FlowKit.spectral, 12, Color(236 / 255.0, 226 / 255.0, 206 / 255.0, 0.5), 0.08, true)
	rule.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	body.add_child(rule)
	for entry: Array in [["Email address", false], ["Create a password", true]]:
		var input := LineEdit.new()
		input.placeholder_text = entry[0]
		input.secret = entry[1]
		input.text = _password if entry[1] else _email
		input.custom_minimum_size.y = 44
		input.add_theme_font_override("font", FlowKit.spectral)
		input.add_theme_font_size_override("font_size", 16)
		input.add_theme_color_override("font_color", Color("f5e5bf"))
		input.add_theme_stylebox_override("normal", FlowKit.box(Color("101811"), Color("6b603e"), 4, 1, 12, 8))
		input.add_theme_stylebox_override("focus", FlowKit.box(Color("101811"), FlowKit.BRASS_300, 4, 1, 12, 8))
		if entry[1]:
			input.text_changed.connect(func(value: String) -> void: _password = value)
		else:
			input.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
			input.text_changed.connect(func(value: String) -> void: _email = value)
		body.add_child(input)
	var save := FlowKit.panel_button("Save with email and password", _save, 15, 44)
	save.add_theme_font_override("font", FlowKit.spectral_700)
	body.add_child(save)
	_status = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 14, Color("f5d499")), true)
	_status.visible = false
	body.add_child(_status)


func _note(text: String) -> Label:
	var label := FlowKit.wrap(FlowKit.text(text, FlowKit.spectral, 14, Color(226 / 255.0, 216 / 255.0, 196 / 255.0, 0.78)))
	label.add_theme_constant_override("line_spacing", 2)
	return label


## Google and Apple need the platform's own sign-in sheet (see FlowAuth.provider_requirements).
func _provider(label: String, fill: Color, ink: Color) -> Button:
	var button := FlowKit.panel_button(label, Callable(), 15, 44)
	button.add_theme_font_override("font", FlowKit.spectral_700)
	button.disabled = true
	button.tooltip_text = FlowAuth.provider_requirements()
	button.add_theme_stylebox_override("disabled", FlowKit.box(Color(fill, 0.55), Color(1, 1, 1, 0.2), 4, 1, 14, 11))
	button.add_theme_color_override("font_disabled_color", Color(ink, 0.7))
	return button


func _say(text: String) -> void:
	_status.text = text
	_status.visible = text != ""


## The words for a refused save (client-native-guest-save.ts).
static func failure_text(code: String) -> String:
	if code in ["auth/credential-already-in-use", "auth/email-already-in-use", "auth/account-exists-with-different-credential"]:
		return "That email already has an account. Use a different one to keep this guest empire."
	return "Could not save. Check your connection and try again."


func _save() -> void:
	if _email.strip_edges() == "" or _password.length() < 6:
		# The form itself refuses an empty email or a password under 6 characters.
		return
	_say("Saving your empire...")
	dismissable = false
	var failed := await flow.auth.link_email(_email, _password)
	dismissable = true
	if failed != "":
		_say(failure_text(failed))
		return
	_password = ""
	FlowStore.write("auth", "returning", true)
	# The web reloads here: sign in afresh as the saved account.
	FlowStore.entry = {"mode": "account", "url": FlowStore.entry.get("url", ""), "token": flow.auth.id_token, "ticket": FlowStore.entry.get("ticket", "")}
	get_tree().reload_current_scene()


func _process(delta: float) -> void:
	var shown := flow.is_guest() and flow.link.state == "initialized" and flow.hud.visible
	_badge.visible = shown
	if not shown:
		return
	var view := get_viewport_rect().size
	var phone := view.x <= FlowKit.PHONE_WIDTH
	var label := "Save empire" if phone else "Guest · Save your empire"
	if _badge.text != label:
		_badge.text = label
		var style := _badge.get_theme_stylebox("normal")
		style.content_margin_left = 12 if phone else 14
		style.content_margin_right = 12 if phone else 14
		style.content_margin_top = 7 if phone else 8
		style.content_margin_bottom = 7 if phone else 8
		_badge.reset_size()
	_badge.position = Vector2((view.x - _badge.size.x) * 0.5, view.y - _badge.size.y - (68.0 + 8.0 if phone else 12.0)).floor()
	# Once per device, ten minutes in, the panel opens by itself.
	_played += delta
	if _played >= NUDGE_AFTER_S and not is_open and not bool(FlowStore.read("guest_save", "nudged", false)):
		FlowStore.write("guest_save", "nudged", true)
		open_panel("nudge")
