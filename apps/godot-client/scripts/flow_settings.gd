class_name FlowSettings
extends Control
## Settings: the web's own dialog (#side-panel.settings-panel-active in
## client-dom-markup.ts, framed by client-hud-v2.css and
## client-hud-v2-compact.css), a centred 560px dialog on desktop and a full
## sheet on phones, with the hub and the Account, Credits and Admin pages of
## client-hud/client-hud-settings-panel.ts. Gameplay, Notifications and
## Diagnostics are in FlowSettingsPages.

const DISCORD_ICON := 18.0
const DISCORD_GAP := 8.0
const TITLES := {"account": "Account", "gameplay": "Gameplay", "notifications": "Notifications", "diagnostics": "Diagnostics & Support", "credits": "Credits", "admin": "Admin"}

var flow: FlowGame
var session: LiveSession
var open := false
## The sub-page; kept when the dialog closes, as on the web.
var page := ""
var _dim := ColorRect.new()
var _frame := PanelContainer.new()
var _scroll: ScrollContainer
var _body := FlowKit.column(10)
var _key := ""
var _clock := 0.0
var _phone := false


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_dim.color = Color(8 / 255.0, 6 / 255.0, 3 / 255.0, 0.62)
	_dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_dim.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			close_all())
	add_child(_dim)
	_frame.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_frame)
	var column := FlowKit.column(0)
	_frame.add_child(column)
	var head := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.BRASS_700, 0, 0, 12, 10))
	(head.get_theme_stylebox("panel") as StyleBoxFlat).border_width_bottom = 1
	var line := FlowKit.row(8)
	var title := FlowKit.text("Settings", FlowKit.cinzel, 19, FlowKit.BRASS_100, 0.01)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(title)
	var close := FlowKit.panel_button("Close", close_step)
	for state: String in ["normal", "hover", "pressed"]:
		var style := close.get_theme_stylebox(state).duplicate() as StyleBox
		style.content_margin_left = 8
		style.content_margin_right = 8
		style.content_margin_top = 6
		style.content_margin_bottom = 6
		close.add_theme_stylebox_override(state, style)
	close.name = "Close"
	line.add_child(close)
	head.add_child(line)
	column.add_child(head)
	_scroll = FlowKit.scroll(FlowKit.pad(_body, 12, 12, 12, 12))
	column.add_child(_scroll)
	flow.block(_dim)
	flow.block(_frame)
	visible = false
	var wanted := String(flow.host.get("_args").get("settings-page", ""))
	if flow.host.get("_args").has("settings-page"):
		# Tests: --settings-page=<page|hub> opens the dialog on that page.
		show_dialog.call_deferred("" if wanted == "hub" else wanted)


func show_dialog(on_page: Variant = null) -> void:
	if on_page is String:
		page = on_page
	open = true
	visible = true
	_scroll.scroll_vertical = 0
	_key = ""
	_layout()
	refresh()


## Esc, the dim and the gear close the whole dialog.
func close_all() -> void:
	open = false
	visible = false


## "Close": back to the hub from a page, else shut (closeActivePanel).
func close_step() -> void:
	if page != "":
		go("")
	else:
		close_all()


func toggle() -> void:
	if open:
		close_all()
	else:
		show_dialog()


func go(next: String) -> void:
	page = next
	refresh()


func phone() -> bool:
	return _phone


func refresh() -> void:
	var at := _scroll.scroll_vertical
	FlowKit.clear(_body)
	if page != "":
		_body.add_child(FlowSettingsKit.page_header(String(TITLES.get(page, page)), func() -> void: go(""), _phone))
	match page:
		"account":
			_account()
		"gameplay":
			FlowSettingsPages.gameplay(self, _body)
		"notifications":
			FlowSettingsPages.notifications(self, _body)
		"diagnostics":
			FlowSettingsPages.diagnostics(self, _body)
		"credits":
			var column := FlowSettingsKit.card(_body)
			column.add_child(FlowSettingsKit.section_title("Border Empires"))
			column.add_child(FlowSettingsKit.p("Created by Benjamin Waye."))
			column.add_child(FlowSettingsKit.p("Made by Waypoint Studios."))
			column.add_child(FlowSettingsKit.hint("Thanks to everyone who plays, reports bugs and shares ideas on the Discord."))
		"admin":
			_admin()
		_:
			_hub()
	_key = _state_key()
	_scroll.set_deferred("scroll_vertical", at)


func session_ready() -> bool:
	return flow.link.state == "initialized"


func signed_in_line() -> String:
	var who := String(session.player.get("name", ""))
	if who == "":
		who = flow.account_label()
	return "Signed in as %s." % (who if who != "" else "Guest")


func _hub() -> void:
	var card := FlowSettingsKit.card(_body, 10)
	if flow.is_guest() and session_ready():
		var guest := FlowKit.panel(FlowKit.box(Color(184 / 255.0, 80 / 255.0, 31 / 255.0, 0.12), FlowKit.EMBER_600, 12, 1, 12, 10))
		var column := FlowKit.column(8)
		guest.add_child(column)
		column.add_child(FlowKit.para("**Guest** · lost if you log out", 13, FlowKit.PARCH_300, FlowKit.EMBER_400, false, FlowKit.spectral))
		column.add_child(FlowSettingsKit.wide_button("Save your empire", func() -> void: flow.guest_save.open_panel("badge"), _phone))
		card.add_child(guest)
	else:
		card.add_child(FlowSettingsKit.p(signed_in_line()))
	var entries := [
		["account", "Name, empire colour and privacy"],
		["gameplay", "Sound, hints, photo mode, auto-garrison, map renderer"],
		["notifications", "Choose which notifications you receive"],
		["diagnostics", "Connection status, downloads, report a bug"],
		["credits", "Who makes Border Empires"],
	]
	if session.player.get("canToggleFog") == true and session_ready():
		entries.append(["admin", "Map reveal, alerts feed, lighting tuner"])
	for entry: Array in entries:
		card.add_child(FlowSettingsKit.nav_item(TITLES[entry[0]], entry[1], go.bind(entry[0])))
	var photo := FlowSettingsKit.wide_button("Photo mode", func() -> void: flow.photo.toggle(), _phone)
	photo.tooltip_text = "Hide the HUD for a clean screenshot"
	card.add_child(photo)
	if session_ready():
		var invite := FlowSettingsKit.wide_button("Invite friends", func() -> void: flow.rally.open_card(), _phone)
		invite.tooltip_text = "A rally link drops friends in next to your starting location"
		card.add_child(invite)
	var discord := FlowSettingsKit.wide_button("Join the Discord", func() -> void: OS.shell_open(FlowStore.DISCORD_URL), _phone)
	discord.alignment = HORIZONTAL_ALIGNMENT_CENTER
	var hover := FlowKit.box(Color("4752c4"), Color("4752c4"), 4, 1, 10, 8)
	discord.add_theme_stylebox_override("hover", hover)
	discord.add_theme_stylebox_override("pressed", FlowKit.box(Color("3c45a5"), Color("3c45a5"), 4, 1, 10, 8))
	# The icon sits right beside the words, the pair centred (.discord-join-btn
	# is an inline-flex link): the words move right by half the icon and gap.
	for state: String in ["normal", "hover", "pressed"]:
		var style := discord.get_theme_stylebox(state).duplicate() as StyleBox
		style.content_margin_left += DISCORD_ICON + DISCORD_GAP
		discord.add_theme_stylebox_override(state, style)
	discord.add_theme_color_override("font_hover_color", Color.WHITE)
	card.add_child(_underlined(discord))
	var rule := ColorRect.new()
	rule.color = FlowKit.BRASS_700
	rule.custom_minimum_size.y = 1
	card.add_child(FlowKit.pad(rule, 0, 6, 0, 2))
	var out := FlowSettingsKit.wide_button("Log Out", _log_out, _phone)
	var bare := FlowKit.box(Color.TRANSPARENT, FlowKit.BRASS_700, 4, 1, 10, 8)
	var bare_hover := FlowKit.box(Color.TRANSPARENT, FlowKit.BRASS_300, 4, 1, 10, 8)
	out.add_theme_stylebox_override("normal", bare)
	out.add_theme_stylebox_override("hover", bare_hover)
	out.add_theme_stylebox_override("pressed", bare_hover)
	out.add_theme_color_override("font_color", FlowKit.PARCH_MUTED)
	out.add_theme_color_override("font_hover_color", FlowKit.PARCH_100)
	card.add_child(out)


## The Discord entry is a link on the web, so its words are underlined.
## The Discord icon is drawn here, just left of the words.
func _underlined(button: Button) -> Button:
	var icon: Texture2D = load("res://icons/discord.svg") if ResourceLoader.exists("res://icons/discord.svg") else null
	button.draw.connect(func() -> void:
		var font := button.get_theme_font("font")
		var width := font.get_string_size(button.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
		var left := (button.size.x - width + DISCORD_ICON + DISCORD_GAP) * 0.5
		var y := button.size.y * 0.5 + 8.0
		var ink := button.get_theme_color("font_hover_color" if button.is_hovered() else "font_color")
		button.draw_line(Vector2(left, y), Vector2(left + width, y), ink, 1.0)
		if icon != null:
			var side := DISCORD_ICON
			button.draw_texture_rect(icon, Rect2(left - DISCORD_GAP - side, (button.size.y - side) * 0.5, side, side), false, ink))
	return button


## The web asks a guest with a confirm box: OK logs out, Cancel opens
## "Save your empire".
func _log_out() -> void:
	if not flow.is_guest():
		flow.sign_out()
		return
	flow.confirm.ask("Log out? This guest empire can't be recovered.\n\nCancel to save it instead.", flow.sign_out, func() -> void: flow.guest_save.open_panel("badge"))


func _account() -> void:
	var card := FlowSettingsKit.card(_body)
	card.add_child(FlowSettingsKit.p(signed_in_line()))
	var who := String(session.player.get("name", ""))
	var summary := FlowKit.row(8)
	var swatch := Panel.new()
	swatch.custom_minimum_size = Vector2(18, 18)
	swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var tint := String(session.player.get("tileColor", ""))
	swatch.add_theme_stylebox_override("panel", FlowKit.box(Color.html(tint) if Color.html_is_valid(tint) else Color("38b000"), FlowKit.BRASS_700, 9, 1))
	summary.add_child(swatch)
	summary.add_child(FlowKit.text(who if who != "" else "Unnamed empire", FlowKit.spectral, 13, FlowKit.PARCH_100))
	card.add_child(summary)
	var edit := FlowSettingsKit.wide_button("Edit Name, Colour & Crest", func() -> void:
		close_all()
		flow.game.open_screen("Profile"), _phone)
	edit.disabled = not session_ready()
	card.add_child(edit)
	var links := FlowKit.row(12)
	links.custom_minimum_size.y = 44
	for entry: Array in [["Privacy policy", FlowStore.PRIVACY_URL], ["Support", FlowStore.SUPPORT_URL]]:
		var link := FlowKit.link_button(entry[0], Color("e4c983"), 13, func() -> void: OS.shell_open(entry[1]))
		link.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		links.add_child(link)
	card.add_child(links)
	# The looks an account owns (client-cosmetics-card.ts), drawn by the social helper.
	var adapter: HudScreenBase = load("res://scripts/hud_screen_settings.gd").new()
	adapter.session = session
	adapter.game = flow.game
	SocialSettings.cosmetics(adapter, _body)
	var danger := FlowSettingsKit.card(_body, 8, Color(184 / 255.0, 80 / 255.0, 31 / 255.0, 0.55))
	var delete := FlowSettingsKit.wide_button("Delete account", func() -> void: flow.deletion.open_dialog(), _phone)
	delete.disabled = not session_ready()
	var rest := FlowGradientBox.make(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.9), Color(28 / 255.0, 20 / 255.0, 12 / 255.0, 0.94), FlowKit.EMBER_600, 4, 10, 8)
	delete.add_theme_stylebox_override("normal", rest)
	delete.add_theme_stylebox_override("hover", FlowKit.box(Color(184 / 255.0, 80 / 255.0, 31 / 255.0, 0.2), FlowKit.EMBER_600, 4, 1, 10, 8))
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		delete.add_theme_color_override(key, FlowKit.EMBER_400)
	danger.add_child(delete)
	danger.add_child(FlowSettingsKit.p("Permanent. This can't be undone."))


func _admin() -> void:
	if session.player.get("canToggleFog") != true or not session_ready():
		FlowSettingsKit.card(_body).add_child(FlowSettingsKit.p("Admin tools aren't available for this account."))
		return
	var card := FlowSettingsKit.card(_body, 6)
	# Per account, as the web scopes its map-reveal key by sign-in.
	var reveal_key := "reveal:" + session.self_id
	var on := bool(FlowStore.read("admin", reveal_key, false))
	card.add_child(FlowSettingsKit.wide_button("Restore Fog" if on else "Reveal Full Map", func() -> void:
		if on:
			session.send("SET_FOG_DISABLED", {"disabled": false})
		else:
			session.send("REQUEST_REVEAL_MAP")
		FlowStore.write("admin", reveal_key, not on)
		refresh(), _phone))
	card.add_child(FlowSettingsKit.p("Map reveal is on for this browser." if on else "Map reveal is off."))


## What the open page shows of the server's state; a change redraws it.
func _state_key() -> String:
	var player := session.player
	return JSON.stringify([page, _phone, session_ready(), player.get("name"), player.get("tileColor"), player.get("autoSettle"), player.get("emailNotificationPrefs"), player.get("canToggleFog"), flow.photo.active])


func _layout() -> void:
	var view := get_viewport_rect().size
	var was := _phone
	_phone = view.x <= FlowKit.PHONE_WIDTH
	if _phone:
		_frame.add_theme_stylebox_override("panel", _sheet_box())
		_frame.position = Vector2(0, 56)
		_frame.size = Vector2(view.x, view.y - 56 - 58)
	else:
		var style := FlowKit.panel_box(6)
		style.shadow = Color(0, 0, 0, 0.5)
		style.shadow_size = 30
		style.shadow_offset = Vector2(0, 12)
		_frame.add_theme_stylebox_override("panel", style)
		var width := minf(560.0, view.x - 32.0)
		var height := maxf(240.0, minf(minf(view.y * 0.8, 760.0), view.y - 162.0))
		_frame.size = Vector2(width, height)
		_frame.position = Vector2((view.x - width) * 0.5, maxf(146.0, view.y * 0.5 - minf(view.y * 0.4, 380.0))).floor()
	if was != _phone and open:
		refresh()


func _sheet_box() -> FlowGradientBox:
	var style := FlowGradientBox.make(Color8(43, 32, 21), Color8(20, 16, 10), FlowKit.BRASS_700, 0)
	style.radii = [14.0, 14.0, 0.0, 0.0]
	return style


func _process(delta: float) -> void:
	if not open:
		return
	_layout()
	_clock += delta
	if _clock < (1.0 if page == "diagnostics" else 0.4):
		return
	_clock = 0.0
	if page == "diagnostics" or _state_key() != _key:
		refresh()


func _unhandled_key_input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or event.echo or event.keycode != KEY_ESCAPE:
		return
	if open:
		close_all()
		get_viewport().set_input_as_handled()
	elif flow.can_open_with_escape():
		show_dialog()
		get_viewport().set_input_as_handled()
