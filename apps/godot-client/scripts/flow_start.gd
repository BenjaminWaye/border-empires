class_name FlowStart
extends CanvasLayer
## The title and sign-in screens in front of a live game, and the "Securing
## session" card shown until the map is up. A copy of the web client's
## #auth-overlay (client-dom-markup.ts, client-auth-landing/,
## client-auth-ui.ts, client-auth-flow.ts; native layout from
## client-native-style.css), signing in through FlowAuth.

const ART := "res://title-map.webp"
const POINTS := [
	["Develop", "Build an economy that keeps working while you're away."],
	["Defend", "Hold your borders against a hundred rival Houses."],
	["Negotiate", "Swear fealty, demand it, or gang up on the leader."],
]

## The screen while it is up; FlowLink asks it about connection failures.
static var active: FlowStart

var main: Node
var auth := FlowAuth.new()
var step := "title"
var _root := Control.new()
var _holder := CenterContainer.new()
var _status_text := ""
var _status_error := false
var _email := ""
var _password := ""
var _name := ""
var _busy := false
var _card := FlowBusy.new()
var _attempt := 0
var _retry_at := 0.0
var _refreshed_after_fail := false
var _last_error_code := ""
var _watching: LiveSession
var _server_button: Button
var _report := FlowReport.new()
var _waitlist := FlowWaitlist.new()
var _rally_code := ""
var _rally_text := "Loading rally invite..."


## Called first thing by main: true when this screen takes over the start.
## `--live` on the command line goes straight in, as before.
static func intercept(host: Node, args: Dictionary) -> bool:
	FlowStore.snap = args.has("snap")
	FlowErrorGuard.install(host.get_tree(), args)
	var from_command_line := false
	for arg in OS.get_cmdline_user_args():
		if arg == "--live" or arg.begins_with("--live="):
			from_command_line = true
	if from_command_line:
		FlowStore.entry = {"mode": "args"}
		return false
	var wanted := OS.has_feature("mobile") or args.has("signin") or (OS.has_feature("template") and not args.has("showcase") and not args.has("demo"))
	if not wanted and FlowStore.entry.get("mode", "args") == "args":
		return false
	var screen := FlowStart.new()
	screen.main = host
	host.add_child(screen)
	return true


func _ready() -> void:
	layer = 50
	active = self
	add_child(auth)
	_card.on_retry = _retry_now
	_card.on_back = func() -> void:
		_busy = false
		step = "signin"
		_rebuild()
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(_root)
	_root.add_child(FlowStartParts.backdrop(ART))
	var scroll := FlowKit.scroll(_holder)
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_holder.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_root.add_child(scroll)
	_report.auth = auth
	_root.add_child(_report)
	_report.setup(null)
	_card.on_report = func() -> void: _report.open_dialog("bug")
	_waitlist.auth = auth
	_waitlist.changed.connect(func() -> void: _card.refresh())
	add_child(_waitlist)
	_card.waitlist = _waitlist
	FlowUpdate.check(self)
	# A rally invite (the web's /r/<code>): --rally=<code>, as a deep link would pass it.
	_rally_code = String((main.get("_args") as Dictionary).get("rally", ""))
	if _rally_code != "":
		_load_rally()
	# Before the map is built nothing has sized the interface yet.
	main.call("_apply_ui_scale")
	_root.get_viewport().size_changed.connect(func() -> void:
		main.call("_apply_ui_scale")
		_rebuild())
	# A scene reload (reconnect, new season, sign-out) comes back through here.
	var entry := FlowStore.entry
	# Tests: --signin=signin opens the sign-in step, --signin=local goes in as the local dev player.
	var wanted := String((main.get("_args") as Dictionary).get("signin", ""))
	if wanted == "signin":
		step = "signin"
		_rebuild()
	elif entry.get("mode", "") == "dev" or (wanted == "local" and FlowStore.can_pick_server()):
		_enter_dev()
	elif auth.signed_in():
		if FlowStore.read("auth", "returning", false):
			step = "signin"
		_set_busy("Securing session", "Checking your saved session...")
		_connect_account.call_deferred()
	else:
		if FlowStore.read("auth", "returning", false):
			step = "signin"
		_rebuild()


func _exit_tree() -> void:
	if active == self:
		active = null


func _phone() -> bool:
	return _root.get_viewport_rect().size.x < 600.0


func _rebuild() -> void:
	FlowKit.clear(_holder)
	var view := _root.get_viewport_rect().size
	if _busy:
		_holder.add_child(_card.card(view))
	elif step == "title":
		_holder.add_child(_title_step(view))
	else:
		_holder.add_child(_signin_step(view))


func _set_status(message: String, error := false) -> void:
	_status_text = message
	_status_error = error
	if not _busy:
		_rebuild()


func _status_label() -> Label:
	var label := FlowKit.wrap(FlowKit.text(_status_text, FlowKit.spectral, 15, Color("ff9f9f") if _status_error else Color("9ca3af")), true)
	label.custom_minimum_size.y = 20
	label.visible = _status_text != ""
	return label


func _title_step(view: Vector2) -> Control:
	var phone := _phone()
	var column := FlowKit.column(20 if phone else 32)
	column.custom_minimum_size = Vector2(minf(view.x - (24 if phone else 80), 1040.0 - 80.0), 0)
	var hero := FlowKit.column(10 if phone else 14)
	var eyebrow := FlowKit.text("A month-long Sector Contest", FlowKit.cinzel, 13, FlowKit.BRASS_300, 0.12 if view.x <= 400.0 else 0.22, true)
	var heading := FlowKit.text("Border Empires", FlowKit.cinzel, int(clampf(view.x * 0.1, 34, 48)) if phone else int(clampf(view.x * 0.11, 40, 76)), FlowKit.BRASS_100, 0.02)
	heading.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.55))
	heading.add_theme_constant_override("shadow_offset_y", 2)
	var pitch := FlowKit.wrap(FlowKit.text("Land your AFC on a frontier planet and grow your House from a single AFC to a multiplanetary dukedom and lead the rebellion against the Court.", FlowKit.spectral, 17 if phone else int(clampf(view.x * 0.046, 18, 22)), FlowKit.PARCH_100), not phone)
	pitch.custom_minimum_size.x = minf(column.custom_minimum_size.x, 17 * 0.5 * 36 if phone else 480.0)
	pitch.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN if phone else Control.SIZE_SHRINK_CENTER
	if not phone:
		eyebrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hero.add_child(eyebrow)
	hero.add_child(heading)
	hero.add_child(pitch)
	column.add_child(hero)
	# The three points: a column of rows on phones, three cards on desktop.
	if not (phone and view.y <= 640.0):
		var points: BoxContainer = FlowKit.column(10) if phone else FlowKit.row(10)
		for point: Array in POINTS:
			var card := FlowKit.panel(FlowKit.box(Color(14 / 255.0, 11 / 255.0, 7 / 255.0, 0.72), Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.22), 6, 1, 12 if phone else 18, 8 if phone else 16))
			card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			var inner: BoxContainer = FlowKit.row(8) if phone else FlowKit.column(6)
			var strong := FlowKit.text(point[0], FlowKit.cinzel, 12 if phone else 14, FlowKit.BRASS_300, 0.08, true)
			if phone:
				strong.custom_minimum_size.x = 96
			inner.add_child(strong)
			inner.add_child(FlowKit.wrap(FlowKit.text(point[1], FlowKit.spectral, 14 if phone else 15, FlowKit.PARCH_300)))
			card.add_child(inner)
			points.add_child(card)
		if phone:
			points.custom_minimum_size.x = minf(column.custom_minimum_size.x, 420.0)
			points.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		column.add_child(points)
	var actions := FlowKit.column(12)
	actions.custom_minimum_size.x = minf(column.custom_minimum_size.x, 420.0)
	actions.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	actions.add_child(FlowStartParts.play_now(true, 60, 20, _on_play_now))
	actions.add_child(FlowKit.wrap(FlowKit.text("Free to play. No sign-up needed.", FlowKit.spectral, 14, FlowKit.PARCH_MUTED), true))
	var sign_in := FlowKit.panel_button("Sign in or create an account", func() -> void:
		step = "signin"
		_status_text = ""
		_rebuild(), 16, 52)
	var outline := FlowKit.box(Color(14 / 255.0, 11 / 255.0, 7 / 255.0, 0.78), Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.45), 6, 1, 10, 8)
	for state: String in ["normal", "hover", "pressed"]:
		sign_in.add_theme_stylebox_override(state, outline)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		sign_in.add_theme_color_override(key, FlowKit.BRASS_100)
	actions.add_child(sign_in)
	_add_dev_rows(actions)
	actions.add_child(_status_label())
	actions.add_child(FlowStartParts.legal(view.x))
	column.add_child(actions)
	return FlowKit.pad(column, 20, 16 if phone else 48, 20, 16 if phone else 48)


func _signin_step(view: Vector2) -> Control:
	var narrow := view.x <= 720.0
	var frame := FlowStartParts.auth_panel(20 if narrow else 36, 24 if narrow else 36)
	frame.custom_minimum_size.x = minf(760.0, view.x - (24 if narrow else 32))
	var column := FlowKit.column(18 if narrow else 26)
	frame.add_child(column)
	var back := FlowKit.link_button("‹  Back", FlowKit.PARCH_MUTED, 15, func() -> void:
		step = "title"
		_status_text = ""
		_rebuild())
	back.underline = LinkButton.UNDERLINE_MODE_NEVER
	back.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	column.add_child(back)
	if _rally_code != "" and not auth.signed_in():
		column.add_child(FlowStartParts.rally_banner(_rally_text))
	var head := FlowKit.column(8)
	var title := FlowKit.wrap(FlowKit.text("Sign in to your empire", FlowKit.cinzel, 22 if view.x <= 480.0 else (26 if narrow else int(clampf(view.x * 0.04, 32, 48))), FlowKit.BRASS_100, 0.01), true)
	head.add_child(title)
	head.add_child(FlowKit.wrap(FlowKit.text("Choose your preferred method", FlowKit.spectral, 14 if view.x <= 480.0 else (15 if narrow else 20), FlowKit.PARCH_MUTED), true))
	column.add_child(head)
	var list := FlowKit.column(12)
	column.add_child(list)
	list.add_child(FlowStartParts.sso("Continue with Google", Color(44 / 255.0, 30 / 255.0, 18 / 255.0, 0.92), FlowKit.PARCH_300, view.x, _on_sso.bind("Google")))
	if OS.get_name() == "iOS":
		list.add_child(FlowStartParts.sso("Continue with Apple", Color.BLACK, Color.WHITE, view.x, _on_sso.bind("Apple")))
	list.add_child(FlowStartParts.sso("Continue with Twitch", Color("9146ff"), Color.WHITE, view.x, _on_sso.bind("Twitch")))
	list.add_child(FlowStartParts.sso("Continue with Discord", Color("5865f2"), Color.WHITE, view.x, _on_sso.bind("Discord")))
	list.add_child(FlowStartParts.divider("Or", narrow))
	# The native app's email + password block (client-native-shell.ts).
	var email := FlowStartParts.native_field("your@email.com", _email, false, func(value: String) -> void: _email = value)
	email.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	list.add_child(email)
	list.add_child(FlowStartParts.native_field("Password", _password, true, func(value: String) -> void: _password = value))
	list.add_child(FlowStartParts.native_field("Display name (new accounts)", _name, false, func(value: String) -> void: _name = value))
	var pair := FlowKit.row(10)
	for entry: Array in [["Log In", "login"], ["Create Account", "register"]]:
		var button := FlowKit.panel_button(entry[0], _on_email_password.bind(entry[1]), 16, 44)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pair.add_child(button)
	list.add_child(pair)
	var forgot := FlowKit.link_button("Forgot password?", FlowKit.PARCH_MUTED, 14, _on_forgot)
	forgot.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	list.add_child(forgot)
	# On the sign-in step "Play now" is the outlined last choice (client-auth-landing-style.css).
	list.add_child(FlowStartParts.play_now(false, 68 if view.x > 900.0 else 36, 17, _on_play_now))
	_add_dev_rows(list)
	column.add_child(FlowStartParts.legal(view.x))
	column.add_child(_status_label())
	return FlowKit.pad(frame, 0, 12, 0, 20)


## Development builds only (not on the web): which gateway to use, and the
## local dev login.
func _add_dev_rows(list: Control) -> void:
	if not FlowStore.can_pick_server():
		return
	var line := FlowKit.row(8)
	_server_button = FlowKit.panel_button("Server: %s" % FlowStore.chosen_server()["label"], _cycle_server, 12, 36)
	_server_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(_server_button)
	var dev := FlowKit.panel_button("Local dev server", _enter_dev, 12, 36)
	dev.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(dev)
	list.add_child(line)


func _cycle_server() -> void:
	var ids := FlowStore.SERVERS.map(func(server: Dictionary) -> String: return server["id"])
	var next: String = ids[(ids.find(FlowStore.chosen_server()["id"]) + 1) % ids.size()]
	FlowStore.write("server", "id", next)
	_server_button.text = "Server: %s" % FlowStore.chosen_server()["label"]


# -- Signing in --------------------------------------------------------------

func _on_play_now() -> void:
	if _busy:
		return
	_set_busy("Starting your empire...", "Setting up a guest session.")
	if not auth.signed_in():
		var failed := await auth.sign_in_guest()
		if failed != "":
			_busy = false
			# The web shows this for a refused guest sign-up, else the SDK error.
			_set_status("Guest spots are full. Sign in to claim an empire." if failed == "auth/admin-restricted-operation" else FlowAuth.error_text(failed), true)
			return
	_connect_account()


func _on_email_password(mode: String) -> void:
	if _busy:
		return
	if _email.strip_edges() == "" or _password == "":
		_set_status("Email and password are required.", true)
		return
	if mode == "register" and _name.strip_edges() == "":
		_set_status("Display name is required for new accounts.", true)
		return
	_set_status("Signing in..." if mode == "login" else "Creating account...")
	_set_busy("Securing session", "Signing in..." if mode == "login" else "Creating account...")
	var failed: String = await auth.sign_in(_email, _password) if mode == "login" else await auth.sign_up(_email, _password, _name)
	if failed != "":
		_busy = false
		_set_status(FlowAuth.error_text(failed), true)
		return
	FlowStore.write("auth", "returning", true)
	_password = ""
	_connect_account()


## Provider sign-in in the system browser (FlowSso); pressing again restarts it.
func _on_sso(label: String) -> void:
	if _busy:
		return
	_set_status("Finish signing in with %s in your browser." % label)
	var failed := await FlowSso.sign_in(self, auth, label, String(FlowStore.chosen_server().get("web", "")))
	if failed == "cancelled":
		return
	if failed != "":
		_set_status(failed, true)
		return
	FlowStore.write("auth", "returning", true)
	_connect_account()


func _on_forgot() -> void:
	if _email.strip_edges() == "":
		_set_status("Enter your email first.", true)
		return
	var failed := await auth.send_password_reset(_email)
	_set_status("Could not send reset instructions. Check your email and connection." if failed != "" else "Check your email for password reset instructions, then return to the app.", failed != "")


func _enter_dev() -> void:
	FlowStore.entry = {"mode": "dev", "url": FlowStore.server("local")["url"], "token": "player-1"}
	_set_busy("Connecting your empire...", "Please wait while we finish sign-in and sync your starting state.")
	_start_live()


func _connect_account(force_refresh := false) -> void:
	_set_busy("Securing session", "Loading your %s session and waiting for the realtime server connection." % ("guest" if auth.guest else "account"))
	var token := await auth.token_for_server(force_refresh)
	if token == "":
		if auth.signed_in():
			# Offline: the saved session is fine, the network is not.
			_wait_and_retry()
			return
		_busy = false
		step = "signin"
		_set_status(FlowAuth.error_text(auth.last_error) if auth.last_error != "" else "", true)
		return
	var url: String = FlowStore.entry.get("url", FlowStore.chosen_server()["url"])
	FlowStore.entry = {"mode": "guest" if auth.guest else "account", "url": url, "token": token, "ticket": FlowStore.entry.get("ticket", "")}
	_start_live()


## Hands over to main's live start, then follows the login from the side.
func _start_live() -> void:
	var entry := FlowStore.entry
	main.set("_args", (main.get("_args") as Dictionary).merged({"live": entry["url"], "token": entry["token"]}, true))
	_last_error_code = ""
	main.call("_start_live")
	_watching = main.get("live")
	if _watching == null:
		return
	if String(entry.get("ticket", "")) != "":
		FlowLink.add_sector_ticket(_watching, String(entry["ticket"]))
	if _rally_code != "":
		_watching.client.auth_extra["rallyCode"] = _rally_code
	_watching.raw.connect(_on_raw)
	_watching.joined.connect(func() -> void:
		_attempt = 0
		_card.offline_since = 0.0
		_set_busy("Building your map...", "World downloaded. Laying out your territory..."))


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"LOGIN_PHASE":
			_set_busy(String(body.get("title", "Connecting your empire...")), String(body.get("detail", "Waiting for the game server to finish preparing your session.")))
		"LOGIN_QUEUED", "LOGIN_QUEUE_PROGRESS":
			var wait_s := ceili(float(body.get("estimatedWaitMs", 0)) / 1000.0)
			_set_busy("Login queue", "You are #%d in the login queue%s. Your session will start automatically when a slot opens." % [int(body.get("position", 1)), " (~%ds)" % wait_s if wait_s > 0 else ""])
		"ERROR":
			_last_error_code = String(body.get("code", ""))


## The connection failed before the map was up (FlowLink passes it on).
func on_lost(reason: String) -> void:
	_drop_live()
	match _last_error_code:
		"AUTH_FAIL":
			if FlowStore.entry.get("mode", "") != "dev" and not _refreshed_after_fail:
				_refreshed_after_fail = true
				_set_busy("Securing session", "Refreshing your Firebase session after a server auth failure.")
				_connect_account(true)
				return
			_fail(reason)
		"SEASON_FULL":
			_waitlist.ws_url = String(FlowStore.entry.get("url", ""))
			_waitlist.look()
			_set_busy("This Sector Contest is full", "This Sector Contest is full. Sign in with an account to join the waitlist for the next Sector." if auth.guest else "Every House slot in this Sector is taken.", false, true)
		"SERVER_STARTING":
			_set_busy("Securing session", "The game server is still starting. Sign-in will retry automatically.")
			_wait_and_retry(false)
		"", "AUTH_UNAVAILABLE", "SERVER_BUSY":
			_wait_and_retry()
		_:
			_fail(reason)


func _fail(reason: String) -> void:
	_busy = false
	step = "signin"
	_set_status(reason, true)


func _drop_live() -> void:
	var session: Variant = main.get("live")
	if session is LiveSession and is_instance_valid(session):
		session.queue_free()
	main.set("live", null)
	var notice: Variant = main.get("_notice")
	if notice is Label and is_instance_valid(notice):
		notice.queue_free()
	main.set("_notice", null)
	_watching = null


## The web's deploy wait: "Server updating", retried with a growing delay.
func _wait_and_retry(retitle := true) -> void:
	if _card.offline_since == 0.0:
		_card.offline_since = Time.get_ticks_msec() / 1000.0
	if retitle:
		_set_busy("Server updating", "Reconnecting…")
	_attempt += 1
	_retry_at = Time.get_ticks_msec() / 1000.0 + FlowLink.backoff_s(_attempt)


func _retry_now() -> void:
	_retry_at = 0.0
	if FlowStore.entry.get("mode", "") == "dev":
		_start_live()
	else:
		_connect_account()


func _set_busy(title: String, detail: String, error := false, full := false) -> void:
	if not _busy:
		_card.since = Time.get_ticks_msec() / 1000.0
	_busy = true
	if not _card.take(title, detail, error, full):
		_rebuild()


func _load_rally() -> void:
	var origin := FlowHttp.api_origin(FlowStore.chosen_server()["url"])
	_rally_text = FlowRally.invite_text(await FlowHttp.json(self, HTTPClient.METHOD_GET, "%s/rally/links/%s" % [origin, _rally_code.uri_encode()]))
	if not _busy:
		_rebuild()


var _copy_clock := 0.0


func _process(delta: float) -> void:
	# The map is up: this screen is done.
	if bool(main.get("_built")):
		queue_free()
		return
	if (main.get("_args") as Dictionary).has("snap"):
		main.call("_snap")
	if not _busy:
		return
	_copy_clock += delta
	if _copy_clock >= 0.5:
		_copy_clock = 0.0
		# Map download and build steps come through main's own notice line.
		var notice: Variant = main.get("_notice")
		if _watching != null and is_instance_valid(_watching) and not _watching.init.is_empty() and notice is Label and is_instance_valid(notice) and String(notice.text) != "":
			_card.detail = String(notice.text)
		_card.refresh()
	if _retry_at > 0.0 and Time.get_ticks_msec() / 1000.0 >= _retry_at:
		_retry_now()
