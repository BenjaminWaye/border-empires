class_name GalaxySpaceView
extends Control
## Space View: the full-screen galaxy a Planet-holding account opens from the
## ✦ launcher, after the web's client-space-view.ts / client-space-view-html.ts
## (top bar, Galaxy Map / Senate / Court / Log / Settings, one panel at a time)
## and client-duke-panel.ts (Planet / Court / Log / System tabs).
##
## Gating is the web's: nothing is mounted or fetched beyond GET /hq/galaxy/me
## unless that reply lists at least one Planet (ownsSpaceViewEligiblePlanet).
## Everything shown is what the gateway last sent; there is no sample data.

const K = preload("res://scripts/galaxy_kit.gd")
const F = preload("res://scripts/galaxy_format.gd")
const PHONE_WIDTH := 900.0
const NAV_HEIGHT := 68.0
const ACTIONS := [["map", "Galaxy Map"], ["senate", "Senate"], ["court", "Court"], ["log", "Log"], ["settings", "Settings"]]

var session: LiveSession
var game: Node
var api: GalaxyApi
## The Duke status (GET /hq/galaxy/duke); empty until it arrives, or if not a Duke.
var status := {}
## Systems the account does not hold: [{seasonId, label}].
var targets: Array = []
var tab := "SYSTEM"
var panel_kind := ""
var season_id := ""
var ship := ""
var target := {}
var message := ""
var wager: Variant = null
var wager_sending := false
var senate_message := ""
var senate_voted := {}
var eligible := false
var launcher: Button
var stage := GalaxySpaceStage.new()
var _map_buttons: Array[Button] = []
var _settings: HudScreenBase
var _bar := PanelContainer.new()
var _stats := HBoxContainer.new()
var _actions := HBoxContainer.new()
var _nav := PanelContainer.new()
var _nav_grid := HBoxContainer.new()
var cards := GalaxySpaceCards.new()
var _panel := PanelContainer.new()
var _scroll := ScrollContainer.new()
var _body := VBoxContainer.new()
var _close := Button.new()
var _models := {}
var _mine := {}
var _clock_offset := 0.0
var _since_refresh := 0.0
var _dirty := false
var _court_buttons: Array[Button] = []
var _mounted := false


## Makes the (hidden) launcher and screen under the HUD; called once per session.
static func attach(live_session: LiveSession, live_game: Node, hud: Node) -> void:
	GalaxySectorBoard.attach(GalaxyApi.of(live_session), hud)
	# The web asks /hq/galaxy/me only for a signed-in Firebase user (guests
	# included); a dev-token run has none, so it mounts and fetches nothing.
	if not (String(FlowStore.entry.get("mode", "")) in ["account", "guest"]):
		return
	var view := GalaxySpaceView.new()
	view.session = live_session
	view.game = live_game
	view.api = GalaxyApi.of(live_session)
	view._make_launcher()
	hud.add_child(view)
	hud.add_child(view.launcher)
	if hud.get("blockers") is Array:
		hud.blockers.append(view)
		hud.blockers.append(view.launcher)
	GalaxyHoldings.attach(view.api, hud)


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	stage.view = self
	add_child(stage)
	stage.relabel.connect(func() -> void:
		for button in _map_buttons:
			button.text = stage.label())
	_build_chrome()
	api.changed.connect(_on_reply)
	get_viewport().size_changed.connect(_layout)
	_layout.call_deferred()
	api.need("me", "/hq/galaxy/me", 0.0)


func now() -> float:
	return Time.get_unix_time_from_system() * 1000.0 + _clock_offset


func is_phone() -> bool:
	return get_viewport_rect().size.x < PHONE_WIDTH


## Buttons, pills and ships grow to 40px on phones (.dk-btn min-height).
func touch_height() -> float:
	return 40.0 if is_phone() else 0.0


func _make_launcher() -> void:
	launcher = Button.new()
	launcher.text = "✦"
	launcher.tooltip_text = "Open Space View"
	launcher.focus_mode = Control.FOCUS_NONE
	launcher.visible = false
	launcher.add_theme_font_size_override("font_size", 24)
	var style := K.box(Color(0.14, 0.1, 0.055, 0.95), Color(K.BRASS, 0.55), 23, 0, 0)
	style.set_border_width_all(2)
	K.skin(launcher, style, K.GOLD)
	launcher.pressed.connect(func() -> void: set_open(not visible))


func _build_chrome() -> void:
	var bar_style := K.box(Color(0.08, 0.055, 0.033, 0.92), Color(K.BRASS, 0.32), 0, 16, 10)
	bar_style.set_border_width_all(0)
	bar_style.border_width_bottom = 2
	_bar.add_theme_stylebox_override("panel", bar_style)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 12)
	_stats.add_theme_constant_override("separation", 16)
	_stats.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(_stats)
	_actions.add_theme_constant_override("separation", 8)
	line.add_child(_actions)
	_bar.add_child(line)
	add_child(_bar)
	var nav_style := K.box(Color(0.07, 0.05, 0.03, 0.97), Color(K.BRASS, 0.35), 0, 6, 6)
	nav_style.set_border_width_all(0)
	nav_style.border_width_top = 1
	_nav.add_theme_stylebox_override("panel", nav_style)
	_nav_grid.add_theme_constant_override("separation", 4)
	_nav.add_child(_nav_grid)
	add_child(_nav)
	for entry: Array in ACTIONS:
		for phone in [false, true]:
			var button := K.button(String(entry[1]), _on_action.bind(String(entry[0])))
			button.alignment = HORIZONTAL_ALIGNMENT_CENTER
			for state: String in ["normal", "hover", "pressed"]:
				var style := button.get_theme_stylebox(state) as StyleBoxFlat
				style.content_margin_left = 2.0 if phone else 14.0
				style.content_margin_right = 2.0 if phone else 14.0
			if phone:
				button.add_theme_font_size_override("font_size", 10)
				button.custom_minimum_size = Vector2(0, NAV_HEIGHT)
				button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				_nav_grid.add_child(button)
			else:
				_actions.add_child(button)
			if entry[0] == "court":
				_court_buttons.append(button)
			elif entry[0] == "map":
				_map_buttons.append(button)
	# The action cards replace the top-bar figures and the Duke HUD
	# (.sv-cards-on .dk-hud, .sv-cards-on .sv-stats {display:none}); _stats is the gap they leave.
	cards.view = self
	add_child(cards)
	GalaxyPaint.box(_panel, {"top": Color8(22, 15, 9), "bottom": Color8(12, 8, 5), "radius": 10.0, "border": 1.0, "border_color": Color(0.839, 0.588, 0.267, 0.3), "shadow_blur": 48.0, "shadow_drop": 18.0, "shadow_color": Color(0, 0, 0, 0.5), "pad_x": 16, "pad_y": 16})
	_panel.visible = false
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroll.add_child(_body)
	_panel.add_child(_scroll)
	add_child(_panel)
	_close.text = "×"
	_close.focus_mode = Control.FOCUS_NONE
	_close.visible = false
	_close.add_theme_font_size_override("font_size", 20)
	K.skin(_close, K.box(Color(0.08, 0.055, 0.03, 0.95), Color(K.BRASS, 0.6), 20, 0, 0), K.GOLD)
	_close.pressed.connect(close_panel)
	add_child(_close)


func set_open(open: bool) -> void:
	if open and not eligible:
		return
	visible = open
	if open:
		refresh()
		_layout()
		render()
	else:
		close_panel()


## Reloads what the screen shows; only ever runs for an eligible account.
func refresh() -> void:
	_since_refresh = 0.0
	if not eligible:
		return
	api.need("duke", "/hq/galaxy/duke", 0.0)
	api.need("listing", "/hq/galaxy", 0.0, false)
	api.need("exploration", "/hq/galaxy/exploration", 0.0)
	stage.refresh_fleets()


func _on_reply(key: String) -> void:
	match key:
		"me":
			if api.code("me") != 200:
				return  # as the web: a failed check changes nothing
			var me := api.body("me")
			var planets: Variant = me.get("planets")
			eligible = planets is Array and not planets.is_empty()
			launcher.visible = eligible
			if not eligible:
				if visible:
					set_open(false)
				return
			_mine.clear()
			for kind: String in ["planets", "outposts"]:
				for held: Variant in (me.get(kind) if me.get(kind) is Array else []):
					if held is Dictionary:
						_mine[String(held.get("seasonId", ""))] = true
			if not _mounted:
				_mounted = true
				GalaxyWelcome.mount_intro(self)
				if planets[0] is Dictionary:
					GalaxyWelcome.mount_letter(self, api, planets[0])
				refresh()
			_apply_listing()
		"duke":
			if api.code("duke") == 200 and api.body("duke").get("duke") is Dictionary:
				_set_status(api.body("duke")["duke"])
			elif api.code("duke") == 403:
				_set_status({})
		"listing", "exploration":
			_apply_listing()
		"senate":
			if panel_kind == "senate":
				_dirty = true


func _set_status(next: Dictionary) -> void:
	status = next
	if not status.is_empty():
		if status.get("now") != null:
			_clock_offset = float(status["now"]) - Time.get_unix_time_from_system() * 1000.0
	_apply_listing()
	cards.set_status()
	_dirty = true


func _apply_listing() -> void:
	var charted: Variant = null
	if api.code("exploration") == 200 and api.body("exploration").get("systems") is Array:
		charted = {}
		for system: Variant in api.body("exploration")["systems"]:
			if system is Dictionary:
				charted[String(system.get("seasonId", ""))] = true
	var models := GalaxySpaceMap.models_from(api.body("listing"), _mine, charted, stage.threatened)
	targets = []
	_models.clear()
	for model: Dictionary in models:
		_models[model["seasonId"]] = model
		if not _mine.has(model["seasonId"]):
			targets.append({"seasonId": model["seasonId"], "label": model["name"]})
	stage.apply(models, status)
	_dirty = true


func selected_system() -> Dictionary:
	var systems: Array = status.get("systems", [])
	for system: Dictionary in systems:
		if system["seasonId"] == season_id:
			return system
	return systems[0] if not systems.is_empty() else {}


func system_path(tail: String) -> String:
	return "/hq/galaxy/duke/systems/%s/%s" % [String(selected_system().get("seasonId", "")).uri_encode(), tail]


func select_system(id: String) -> void:
	season_id = id
	ship = ""
	render()


func pick_ship(kind: String) -> void:
	ship = "" if ship == kind else kind
	render()


func set_wager(value: Variant) -> void:
	wager = value
	render()


func move_against_court(influence: float) -> void:
	wager_sending = true
	act("/hq/galaxy/duke/court/move", {"influence": influence}, func(ok: bool) -> void:
		wager_sending = false
		if ok:
			wager = null)


## Sends one Duke action, then reloads the status and reports a refusal in the
## panel's message line. Nothing changes on screen before the server answers.
func act(path: String, payload: Dictionary, after := Callable()) -> void:
	api.post(path, payload, func(code: int, reply: Variant) -> void:
		var ok: bool = code >= 200 and code < 300 and not (reply is Dictionary and reply.get("ok") == false)
		if after.is_valid():
			after.call(ok)
		message = "" if ok else F.failure(code, reply, now(), status.get("court", {}).get("offer", {}).get("moveLockedUntil"))
		api.need("duke", "/hq/galaxy/duke", 0.0)
		render())


func open_system(id: String) -> void:
	if _mine.has(id):  # openSystemPanel: an own system only turns the cards to it
		season_id = id
		ship = ""
		cards.show_stop(id)
		return
	if _models.has(id):
		var model: Dictionary = _models[id]
		var held := String(F.STATE_TEXT[String(model["state"])])
		if String(model["state"]) != "unknown" and String(model["holderName"]) != "":
			held = "Held by %s." % model["holderName"]
		for hit: Dictionary in (status.get("recentHits") if status.get("recentHits") is Array else []):
			if hit.get("seasonId") == id:  # smokeReason
				held += " Smoking: %s got through %s ago and cost it 20 Stability." % ["Wardens" if hit.get("by") == "WARDEN" else "a rival's raid", F.duration(now() - float(hit.get("at", 0)))]
				break
		target = {"seasonId": id, "label": model["label"], "stateText": held}
		wager = null
		tab = "TARGET"
		message = ""
	open_panel("duke")


func show_tab(next: String) -> void:
	tab = next
	wager = null
	message = ""
	open_panel("duke")


## The cards moved to a system ("" for the whole galaxy): the camera follows.
func stop_changed(id: String) -> void:
	if id == "":
		stage.scene.reset_view()
	else:
		stage.hide_map()
		stage.scene.focus_system(id)


func reload_status() -> void:
	api.need("duke", "/hq/galaxy/duke", 0.0)
	cards.render()


func open_panel(kind: String) -> void:
	panel_kind = kind
	_panel.visible = true
	_close.visible = true
	_scroll.scroll_vertical = 0
	if kind == "duke":
		api.need("duke", "/hq/galaxy/duke", 0.0)
	render()


func close_panel() -> void:
	panel_kind = ""
	_panel.visible = false
	_close.visible = false
	_layout()


func _on_action(action: String) -> void:
	match action:
		"map":
			stage.press_map_button()
		"senate":
			if panel_kind == "senate":
				close_panel()
			else:
				open_panel("senate")
		"court":
			stage.map.focus_core()
			show_tab("COURT")
		"log":
			show_tab("LOG")
		"settings":
			if panel_kind == "settings":
				close_panel()
			else:
				open_panel("settings")


func render() -> void:
	_dirty = false
	if not visible:
		return
	for child in _body.get_children():
		_body.remove_child(child)
		child.queue_free()
	_body.add_theme_constant_override("separation", 10)
	if panel_kind == "senate":
		GalaxySenatePanel.build(self, _body)
	elif panel_kind == "settings":
		# The game's own settings sheet, drawn inside this panel (settingsPanelHtml).
		if _settings == null and game != null and game.get("screens") is HudScreens:
			_settings = (load("res://scripts/hud_screen_settings.gd") as GDScript).new()
			_settings.session = session
			_settings.game = game
			_settings.host = game.get("screens")
			_settings.name = "Settings"
		if _settings != null:
			_settings.build(_body)
	elif panel_kind == "duke" and not status.is_empty():
		var holder := VBoxContainer.new()
		holder.add_theme_constant_override("separation", 10)
		var title := ""
		if tab == "COURT":
			title = GalaxyCourtPanel.build_court(self, holder)
		elif tab == "TARGET" and not target.is_empty():
			title = GalaxyDukePanel.build_target(self, holder)
		elif tab == "LOG":
			title = GalaxyCourtPanel.build_log(self, holder)
		else:
			title = GalaxyDukePanel.build_system(self, holder)
		_body.add_child(K.text(title, 15, K.GOLD, true))
		if message != "":
			_body.add_child(K.alert(message))
		_body.add_child(holder)
	# The web marks Court with a red dot for a pending offer or a ready decree.
	var alert: bool = not status.is_empty() and (String(status["court"].get("offer", {}).get("status", "")) == "PENDING" or status.get("attention", []).any(func(a: Dictionary) -> bool: return a["kind"] == "DECREE_READY"))
	for button in _court_buttons:
		button.text = "Court ●" if alert else "Court"
	_layout()


func _layout() -> void:
	var view := get_viewport_rect().size
	var phone := view.x < PHONE_WIDTH
	var side := 42.0 if phone else 46.0
	launcher.size = Vector2(side, side)
	launcher.position = Vector2(view.x - side - (8.0 if phone else 16.0), view.y - side - ((NAV_HEIGHT + 8.0 + 164.0) if phone else 320.0))
	if phone and visible:
		launcher.position = Vector2(view.x - side - 12.0, 14)  # .sv-cards-on moves it to the top-right corner
	launcher.text = "⌂" if visible else "✦"
	launcher.tooltip_text = "Return to Sector Contest" if visible else "Open Space View"
	if not visible:
		return
	_bar.visible = not phone  # phones: no bar behind the cards; actions live in the bottom nav
	_nav.visible = phone
	_bar.position = Vector2.ZERO
	_bar.size = Vector2(view.x, 0)
	_nav.size = Vector2(view.x, 0)
	_nav.position = Vector2(0, view.y - _nav.get_combined_minimum_size().y)
	var bottom := _nav.get_combined_minimum_size().y if phone else 0.0
	if not _panel.visible:
		return
	var wanted := _body.get_combined_minimum_size().y + 34.0
	if phone:
		var height := minf(wanted, view.y * 0.55)
		_panel.size = Vector2(view.x - 16.0, height)
		_panel.position = Vector2(8, view.y - bottom - 8.0 - height)
		_close.size = Vector2(40, 40)
		_close.position = Vector2(_panel.position.x + _panel.size.x - 40.0, _panel.position.y - 48.0)
	else:
		var width := minf(360.0, view.x - 32.0)
		_panel.size = Vector2(width, minf(wanted, view.y - 96.0))
		_panel.position = Vector2(view.x - 16.0 - width, 56)
		_close.size = Vector2(32, 32)
		_close.position = Vector2(_panel.position.x - 40.0, _panel.position.y + 8.0)


func _process(delta: float) -> void:
	if not visible:
		return
	_since_refresh += delta
	if _since_refresh >= 30.0:
		refresh()
	if _dirty and not Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		render()
	elif _panel.visible:
		_layout()


func _input(event: InputEvent) -> void:
	if visible and panel_kind == "settings" and event is InputEventMouseButton and not event.pressed:
		_dirty = true  # the sheet asks its own host to redraw; this panel redraws after each press instead
	if visible and event.is_action_pressed("ui_cancel"):
		if _panel.visible:
			close_panel()
		else:
			set_open(false)
		get_viewport().set_input_as_handled()
