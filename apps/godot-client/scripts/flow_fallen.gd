class_name FlowFallen
extends Control
## Losing everything and starting again: the "Your empire fell / Redeploy"
## notice while the House holds no land (client-landing-wait/), and the
## notice shown once after the server gave a new start
## (client-respawn-overlay.ts, client-respawn-notice/). REDEPLOY_HOUSE asks
## the server for a new AFC; it decides where, or refuses.

const LANDLESS_DELAY_S := 2.0
const REDEPLOY_RETRY_S := 5.0

var flow: FlowGame
var session: LiveSession
var notice := {}
var notice_open := false
var _box: PanelContainer
var _cause: Label
var _redeploy: Button
var _landless_since := -1.0
var _redeploy_at := -100.0
var _modal := FlowModal.new()
var _rendered := ""


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_landless()
	var style := FlowKit.box(Color(31 / 255.0, 24 / 255.0, 15 / 255.0, 0.97), FlowKit.BRASS_700, 10, 1, 10, 10)
	style.shadow_color = Color(0, 0, 0, 0.42)
	style.shadow_size = 40
	_modal.margins = [32.0, 12.0]
	_modal.bottom_on_phone = true
	_modal.build(style, Color(6 / 255.0, 4 / 255.0, 2 / 255.0, 0.76), 20)
	_modal.backdrop_pressed.connect(_close_notice)
	_modal.visible = false
	add_child(_modal)
	flow.block(_modal.backdrop)
	session.raw.connect(_on_raw)
	take_init()


func _on_raw(type: String, body: Dictionary) -> void:
	if type != "PLAYER_UPDATE" or not body.has("respawnNotice"):
		return
	_go_to_landing(body["respawnNotice"])
	_take_notice(body["respawnNotice"], true)


## A redeploy's landing: the camera was left on the old, now unexplored, spot.
## Only the landing's own update carries the notice; INIT, which repeats it
## (take_init), leaves the camera alone.
func _go_to_landing(value: Variant) -> void:
	if session.world == null or not (value is Dictionary) or spawn_label(value.get("spawnTileKey")) == "":
		return
	var at := String(value["spawnTileKey"]).split(",")
	session.home = session.world.index_of(int(at[0]), int(at[1]))
	flow.game.fly_to(session.home)


func take_init() -> void:
	_take_notice(session.player.get("respawnNotice"))


## A notice is shown once per device (be.lastSeenRespawnNoticeId on the web).
## `landing`: they just pressed Redeploy on the screen that said why, so it must not cover the landing.
func _take_notice(value: Variant, landing := false) -> void:
	if not (value is Dictionary) or not (value.get("id") is String) or not (value.get("reasonCode") is String):
		return
	notice = value
	if String(FlowStore.read("respawn", "seen", "")) == String(value["id"]):
		return
	FlowStore.write("respawn", "seen", String(value["id"]))
	notice_open = not landing
	_rendered = ""
	flow.toast("New start" if value.get("withdrawn") == true else ("Your empire fell" if String(value["reasonCode"]) == "eliminated" else "House redeployed"))


static func spawn_label(key: Variant) -> String:
	var parts := String(key).split(",") if key is String else PackedStringArray()
	return "(%d, %d)" % [int(parts[0]), int(parts[1])] if parts.size() == 2 and parts[0].strip_edges().is_valid_int() and parts[1].strip_edges().is_valid_int() else ""


## fellAgoText (client-empire-fell-message.ts): "5h ago", "just now", or "" when
## the time is missing or ahead of the server clock.
static func fell_ago(at: Variant, now: float) -> String:
	if not (at is float or at is int) or not is_finite(float(at)) or now < 0.0 or float(at) > now + 60000.0:
		return ""
	var ms := maxf(0.0, now - float(at))
	if ms < 60000.0:
		return "just now"
	var minutes := maxi(1, roundi(ms / 60000.0))
	if minutes < 60:
		return "%dm ago" % minutes
	if minutes < 1440:
		return "%dh ago" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm ago" % [minutes / 60, minutes % 60]
	var hours := roundi(ms / 3600000.0)
	return "%dd ago" % (hours / 24) if hours % 24 == 0 else "%dd %dh ago" % [hours / 24, hours % 24]


## landlessCauseText: who took the most and when, on the Redeploy card; "" when neither is known.
static func cause_text(cause: Variant, captor: String, now: float) -> String:
	if not (cause is Dictionary) or cause.get("withdrawn") == true:
		return ""
	var ago := fell_ago(cause.get("fellAt"), now)
	if captor != "":
		return "Your empire fell to %s%s." % [captor, " " + ago if ago != "" else ""]
	return "Fell %s." % ago if ago != "" else ""


## empireFellMessage: `captor` is the name of who took the land, or ""; `now`
## is the server clock, for how long ago it was (-1: say no time).
static func fell_message(record: Dictionary, captor: String, now := -1.0) -> String:
	var at := spawn_label(record.get("spawnTileKey"))
	var new_start := "You've been given a new start at %s." % at if at != "" else "You've been given a new start."
	if record.get("withdrawn") == true:
		return "You withdrew your House. %s" % new_start
	# A notice rebuilt after a restart carries the Redeploy press, not the knock-out.
	var ago := "" if record.get("fellAtUnknown") == true else fell_ago(record.get("at"), now)
	return "Your empire fell%s%s. %s" % [" to %s" % captor if captor != "" else "", " " + ago if ago != "" else "", new_start]


func _captor(record: Variant) -> String:
	var id := String(record.get("fellToPlayerId", "")) if record is Dictionary else ""
	return "" if id == "" else known_name(id, flow.name_of(id))


## A player we have no name for is left out rather than shown by raw id.
static func known_name(id: String, named: String) -> String:
	return "" if named == id else named


func landless() -> bool:
	return session.player.get("landless") == true and not flow.lobby.needs_join and not flow.lobby.season_pending and session.season_winner == null and flow.link.state == "initialized"


func _build_landless() -> void:
	_box = FlowKit.panel(FlowKit.box(Color("1b140d"), FlowKit.BRASS_700, 8, 1, 24, 20))
	_box.visible = false
	add_child(_box)
	flow.block(_box)
	var column := FlowKit.column(14)
	_box.add_child(column)
	var title := FlowKit.text("Your empire fell", FlowKit.cinzel, 20, FlowKit.PARCH_MUTED)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(title)
	_cause = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 14, FlowKit.PARCH_MUTED), true)
	column.add_child(_cause)
	_redeploy = FlowKit.panel_button("Redeploy", func() -> void:
		session.send("REDEPLOY_HOUSE")
		_redeploy_at = Time.get_ticks_msec() / 1000.0, 14)
	_redeploy.custom_minimum_size = Vector2(140, 0)
	_redeploy.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var fill := FlowKit.box(FlowKit.BRASS_700, FlowKit.BRASS_700, 6, 1, 18, 10)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		_redeploy.add_theme_stylebox_override(state, fill)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		_redeploy.add_theme_color_override(state, Color("1b140d"))
	column.add_child(_redeploy)
	var effect := FlowKit.wrap(FlowKit.text("Calls down a new AFC on free land, if any is left.", FlowKit.spectral, 12, Color(FlowKit.PARCH_MUTED, 0.8)), true)
	column.add_child(effect)


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec() / 1000.0
	if landless():
		if _landless_since < 0.0:
			_landless_since = now
	else:
		_landless_since = -1.0
	_box.visible = _landless_since >= 0.0 and now - _landless_since >= LANDLESS_DELAY_S
	if _box.visible:
		var cause: Variant = session.player.get("landlessCause")
		_cause.text = cause_text(cause, _captor(cause), session.now_ms())
		_cause.visible = _cause.text != ""
		_redeploy.disabled = now - _redeploy_at < REDEPLOY_RETRY_S
		var view := get_viewport_rect().size
		var width := clampf(_box.get_combined_minimum_size().x, minf(view.x * 0.92, 280.0), minf(view.x * 0.92, 420.0))
		_box.custom_minimum_size.x = width
		_box.size = Vector2(width, 0)
		_box.position = ((view - _box.size) * 0.5).floor()
	_modal.visible = notice_open and not notice.is_empty()
	if _modal.visible and _rendered != String(notice.get("id", "")):
		_rendered = String(notice.get("id", ""))
		_render_notice()


func _close_notice() -> void:
	notice_open = false


func _center() -> void:
	if session.home >= 0:
		flow.game.fly_to(session.home)


func _heading(text: String) -> Label:
	return FlowKit.text(text, FlowKit.cinzel, 15, Color(201 / 255.0, 220 / 255.0, 194 / 255.0, 0.86), 0.08, true)


func _line(text: String, size := 13) -> Label:
	return FlowKit.wrap(FlowKit.text(text, FlowKit.spectral, size, FlowKit.PARCH_MUTED))


func _render_notice() -> void:
	var view := get_viewport_rect().size
	var phone := view.x <= FlowKit.PHONE_WIDTH
	_modal.max_width = 560.0 if phone else minf(920.0, view.x - 64.0)
	var style := _modal.frame.get_theme_stylebox("panel") as StyleBoxFlat
	style.content_margin_left = 18 if phone else 10
	style.content_margin_right = 58 if phone else 10
	style.content_margin_top = 20 if phone else 10
	style.content_margin_bottom = 18 if phone else 10
	var body := _modal.body
	FlowKit.clear(body)
	_modal.remove_close()
	_modal.add_close(_close_notice, true)
	var title_size := int(clampf(view.x * 0.04, 36, 54))
	if String(notice.get("reasonCode", "")) == "eliminated":
		body.add_child(FlowKit.wrap(FlowKit.text("New start" if notice.get("withdrawn") == true else "Your empire fell", FlowKit.cinzel, title_size, Color("fbfdf9"), -0.05)))
		body.add_child(_line(fell_message(notice, _captor(notice), session.now_ms()), 17))
		var show := FlowKit.panel_button("Show on map", func() -> void:
			_center()
			_close_notice())
		show.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		body.add_child(show)
		return
	body.add_child(FlowKit.text("Empire recovery notice", FlowKit.spectral_600, 14, Color(201 / 255.0, 208 / 255.0, 201 / 255.0, 0.74)))
	body.add_child(FlowKit.wrap(FlowKit.text(String(notice.get("title", "")), FlowKit.cinzel, title_size, Color("fbfdf9"), -0.05)))
	body.add_child(_line(String(notice.get("summary", "")), 17))
	var reason := "Server recovery found your empire in a non-playable state during bootstrap."
	if String(notice.get("reasonCode", "")) == "auth_recovery":
		reason = "Your saved empire loaded without any playable territory."
	var card := FlowKit.panel(FlowKit.box(Color(70 / 255.0, 51 / 255.0, 21 / 255.0, 0.16), Color(214 / 255.0, 191 / 255.0, 124 / 255.0, 0.22), 18, 1, 18, 16))
	var reason_column := FlowKit.column(10)
	card.add_child(reason_column)
	reason_column.add_child(_heading("Reason for redeployment"))
	reason_column.add_child(_line(reason))
	reason_column.add_child(_line(String(notice.get("detail", ""))))
	body.add_child(card)
	var happened := FlowKit.column(10)
	happened.add_child(_heading("What happened"))
	happened.add_child(_line("A House without a surviving foothold redeploys with a fresh AFC landing."))
	happened.add_child(_line("This can be expected after a real elimination, but it can also happen during account recovery or startup repair when saved ownership data does not match a playable empire state."))
	body.add_child(happened)
	var diagnostics := FlowKit.column(6)
	diagnostics.add_child(_heading("Diagnostics"))
	var lines := [
		"Trigger: %s" % String(notice.get("triggerEvent", "")),
		"Previous territory: %d tiles" % int(notice.get("previousTerritoryTiles", 0)),
		"Previous T/E: %s/%s" % [str(notice.get("previousTerritoryStrength", 0)), str(notice.get("previousExposure", 0))],
		"Eliminated flag: %s" % ("true" if notice.get("wasEliminated") == true else "false"),
		"Respawn pending: %s" % ("true" if notice.get("respawnPending") == true else "false"),
	]
	if notice.get("previousHomeTileKey") is String:
		lines.append("Previous home: %s" % notice["previousHomeTileKey"])
	if notice.get("spawnTileKey") is String:
		lines.append("New spawn: %s" % notice["spawnTileKey"])
	for line: String in lines:
		diagnostics.add_child(_line("•  " + line))
	body.add_child(diagnostics)
	var bug := FlowKit.column(10)
	bug.add_child(_heading("If you think this was a bug"))
	bug.add_child(_line("The reason for the redeployment is written above. If it still looks wrong, download one recovery report with the written reason, the recent client and server event stream, and the debug log bundled together."))
	var center := FlowKit.panel_button("Center on your new AFC", func() -> void:
		_center()
		flow.toast("Centered on your new AFC.", "", "success"))
	center.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	bug.add_child(center)
	body.add_child(bug)
