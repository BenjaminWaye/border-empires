class_name HudDone
extends Control
## Runs the manpower orb's action button (client-hud-v2-done.ts,
## client-hud-v2-done-runtime.ts): the next thing to do, one at a time, then
## "I'm done". Pressing it changes nothing in the game. A suggestion goes to
## its place; "I'm done" lists what is left, or ends on the full-screen recap
## (HudDoneRecap).

const K := preload("res://scripts/hud_screen_town_kit.gd")
const CHECK_MS := 5000
## Towns are asked for a building to start less often still.
const BUILD_CHECK_MS := 30000
## The recap stops waiting for this visit's results after this.
const RESULTS_WAIT_MS := 4000
## Suggestions carried out on the map itself, having no one place to go.
const GO_MAP := {"explore": "Explore", "expand": "Map", "beacon": "Place"}
const GO := {"Towns": "Towns", "Manifest": "Manifest", "AFC": "AFC"}

var game: LiveGame
var face := HudDoneFace.new()
var sheet := PanelContainer.new()
var recap := HudDoneRecap.new()
## "" closed, "todo" the suggestions, "off" the recap.
var showing := ""
## Suggestions already looked at: the button moves on, and says "I'm done" once it has been through them.
const FACE_CHANGE_GRACE_MS := 900
const NO_OFFER := "-"
var _offered := NO_OFFER
var _face_changed_at := -FACE_CHANGE_GRACE_MS
var _seen := {}
## Buildings and garrisons under way at the last look.
var _last_busy := -1
## Relay Beacons standing at the last look: the first ones are up at once, so the busy count never shows them.
var _last_beacons := -1
var _rows: Array = []
var _build_rows: Array = []
var _checked := -CHECK_MS
var _builds_checked := -BUILD_CHECK_MS
var _timeline: Variant = null
var _signed_off := 0
var _shown_key := ""


static func attach(live: LiveGame) -> HudDone:
	var done := HudDone.new()
	done.game = live
	done.name = "HudDone"
	live.host.hud.add_child(done)
	live.host.hud.blockers.append(done.sheet)
	live.host.hud.blockers.append(done.recap)
	return done


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	sheet.mouse_filter = Control.MOUSE_FILTER_STOP
	sheet.visible = false
	sheet.z_index = 70  # over Explore and the other raised buttons at the foot of the screen
	_hud()._orb.add_child(face)
	add_child(sheet)
	recap.visible = false
	add_child(recap)
	recap.stay.connect(close)
	recap.more.connect(_open_ahead)
	face.pressed.connect(_press_face)
	game.session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type == "PERSONAL_ACTIVITY_TIMELINE" and body.get("timeline") is Dictionary:
			_timeline = body["timeline"]
			_shown_key = "")


func _unhandled_input(event: InputEvent) -> void:
	if showing != "" and event.is_action_pressed("ui_cancel"):
		close()
		get_viewport().set_input_as_handled()


func close() -> void:
	showing = ""
	sheet.visible = false
	recap.visible = false
	_hud()._orb.modulate.a = 1.0


func _hud() -> Hud:
	return game.host.hud as Hud


## A screen, the tile panel or no orb on show: the sheet steps aside.
func _covered() -> bool:
	return (game.screens != null and bool(game.screens.call("is_open"))) or _hud()._tile.visible or not _hud()._orb.is_visible_in_tree()


func _process(_delta: float) -> void:
	var orb := _hud()._orb
	face.visible = game.session.self_id != ""
	if face.visible:
		_manifests()
	if (not face.visible or not orb.is_visible_in_tree()) and showing == "":
		return
	if showing != "" and _covered():
		close()
		return
	face.fit(orb)
	_check()
	var next := _next()
	_note_offer("" if next.is_empty() else HudDoneData.key(next))
	var lit := _rows.is_empty() and not _hud()._pending()
	face.show_state({} if next.is_empty() else HudDoneData.face(next, game.session.world.width), lit, "I'm done" if next.is_empty() else String(next["title"]))
	orb.set_mood("attack" if next.get("kind", "") == "attack" else ("lit" if lit else ""))
	if showing != "" and not _hud()._pending():
		if showing == "todo" and _rows.is_empty():
			_sign_off()
		# The recap stays up until the player leaves it, whatever turns up to do meanwhile.
		_render()


## The offer stays until it is done or looked at, whatever turns up ahead of it meanwhile (client-hud-v2-done-runtime.ts).
func _next() -> Dictionary:
	if showing != "":
		return {}
	var unseen := _rows.filter(func(row: Dictionary) -> bool: return not _seen.has(HudDoneData.key(row)))
	for row: Dictionary in unseen:
		if HudDoneData.key(row) == _offered:
			return row
	return {} if unseen.is_empty() else unseen[0]


## True for a press right after the button changed by itself: it was aimed at what the button said before.
func _changed_under_press() -> bool:
	if Time.get_ticks_msec() - _face_changed_at < FACE_CHANGE_GRACE_MS:
		return true
	_offered = NO_OFFER  # what comes next is the answer to this press, not a change under it
	return false


func _note_offer(key: String) -> void:
	if showing == "" and key != _offered:
		if _offered != NO_OFFER:
			_face_changed_at = Time.get_ticks_msec()
		_offered = key


func _forget_seen() -> void:
	var busy := int(game.session.player.get("activeDevelopmentProcessCount", 0))
	_seen = HudDoneData.still_seen(_seen, _rows, _last_busy >= 0 and busy > _last_busy)
	_last_busy = busy


## The button is the middle of the gauge, so wherever it leads the guide's "manpower-open" step is done.
func note_gauge_pressed() -> void:
	HudPanelManpower.ever_opened = true


func _press_face() -> void:
	if _changed_under_press():
		return
	note_gauge_pressed()
	var next := _next()
	if next.is_empty():
		_press()
		return
	_go(next)


## The Manpower panel's "I'm done": the same sheet, whatever is still offered.
func open_sheet() -> void:
	if showing == "":
		_press()


func _check() -> void:
	var now := Time.get_ticks_msec()
	# Something started or finished: the building offered may be the one, or its slot is taken.
	if int(game.session.player.get("activeDevelopmentProcessCount", 0)) != _last_busy and not _hud()._pending():
		_checked = -CHECK_MS
		_builds_checked = -BUILD_CHECK_MS
		_build_rows = []
	if now - _checked < CHECK_MS:
		return
	_checked = now
	_shown_key = ""
	var session := game.session
	var beacons := TileActionCosts.beacon_count(session)
	if beacons != _last_beacons:
		_last_beacons = beacons
		_builds_checked = -BUILD_CHECK_MS
		_build_rows = []
	var towns := HudScreenTownsData.rows(session)
	var needs: Array = game.orders.tracker.needs()
	var fix: Dictionary = game.orders.tracker.rows.food().get("fix", {})
	var incoming: Dictionary = game.orders.state.incoming
	var flags := HudDoneData.flag_totals(game.orders.state, float(session.player.get("manpower", 0)))
	_hud()._orb.set_flags(flags.x, flags.y)
	var cheap := HudDoneData.suggestions(session, towns, needs, incoming, fix, false, _drones())
	if showing != "off" and now - _builds_checked >= BUILD_CHECK_MS and (showing != "" or HudDoneData.build_check_due(cheap, _build_rows, _seen)):
		_builds_checked = now
		_build_rows = HudDoneData.suggestions(session, towns, needs, incoming, fix, true, _drones(), _beacon())
	_rows = HudDoneData.with_build(cheap, _build_rows)
	if not _hud()._pending():
		_forget_seen()


## Where a Relay Beacon would add most reach: {index, manpower, owned}, or {} when none can be built. Scoring sites is
## slow, so what rules every site out is asked first. With no AFC the server refuses every build.
func _beacon() -> Dictionary:
	if not can_build_beacon(game.session):
		return {}
	var beacon := game.orders.select.place.beacon_rules()
	var site := beacon.best_site()
	return {} if site < 0 else {"index": site, "manpower": int(beacon.cost(site)[0]), "owned": _last_beacons}


static func can_build_beacon(session: LiveSession) -> bool:
	return HudDoneData.slot_open(session.player) and not TileActionCosts.afc_offline(session) \
		and float(session.player.get("manpower", 0)) >= float(session.player.get("settleManpowerCost", 20)) \
		and TileActionCosts.beacon_slot_reason(session) == ""


## Scout drones a flight plan could send now; none until the server has said how many are left.
func _drones() -> int:
	var scout := game.orders.select.scout
	return scout.plan.capacity(scout.flight, game.session.now_ms()) if scout.plan.can_plan() and not game.session.afc.charges.is_empty() else 0


func _press() -> void:
	if showing != "":
		close()
		return
	if _hud()._pending():
		return  # figures from before the reconnect would sign off on nothing
	if game.screens != null and bool(game.screens.call("is_open")):
		game.screens.call("close")  # one thing at a time over the map
	_hud().hide_tile()
	_hud()._tile.visible = false
	showing = "todo"
	_checked = -CHECK_MS
	_builds_checked = -BUILD_CHECK_MS
	move_to_front()  # presses too
	_hud()._orb.modulate.a = 0.0 if _hud()._orb.compact else 1.0  # a short sheet would leave its top showing


func _sign_off() -> void:
	showing = "off"
	_shown_key = ""
	_timeline = null
	_signed_off = Time.get_ticks_msec()
	recap.start()
	game.session.send("REQUEST_PERSONAL_ACTIVITY")


func _go(item: Dictionary) -> void:
	_seen[HudDoneData.key(item)] = true
	close()
	if item["kind"] in GO_MAP:
		# What the map shows next hides under a screen, so the press would seem to do nothing.
		if game.screens != null and bool(game.screens.call("is_open")):
			game.screens.call("close")
		_hud().hide_tile()
		match String(item["kind"]):
			"explore":
				game.orders.select.scout.open_plan()
			"beacon":  # a preview: nothing is spent before Confirm
				game.orders.select.place.begin("RELAY_BEACON", int(item["at"]))
				game.fly_to(int(item["at"]))
			"expand":  # the map at home; which tile to take is the player's to work out
				if game.session.home >= 0:
					game.fly_to(game.session.home)
		return
	if item.has("open"):
		game.open_screen(String(item["open"]))
		return
	var at := int(item["focus"])
	var width := game.session.world.width
	game.fly_to(at)
	if String(item.get("kind", "")) == "attack":  # nothing can be ordered there, and its menu covered the fight
		game.orders.battle.mark(at, "Under attack")
		return
	game.host._select_tile(Vector2i(at % width, at / width))


func _render() -> void:
	recap.visible = showing == "off"
	if showing == "off":
		sheet.visible = false
		_render_recap()
		return
	var view := get_viewport_rect().size
	var key := "%s|%d" % [view, int(game.session.player.get("manpower", 0))]
	if key != _shown_key:
		_shown_key = key
		for child in sheet.get_children():
			sheet.remove_child(child)
			child.queue_free()
		sheet.add_child(_body())
	var phone := view.x <= Hud.PHONE_WIDTH
	var wide := view.x if phone else 340.0
	var style := HudKit.box(HudKit.INK_SOLID, HudKit.EDGE, 0, 14 if phone else 0)
	style.content_margin_top = 12
	style.content_margin_bottom = 14
	if phone:
		style.set_border_width_all(0)
		style.border_width_top = 1
		style.corner_radius_bottom_left = 0
		style.corner_radius_bottom_right = 0
	sheet.add_theme_stylebox_override("panel", style)
	sheet.visible = true
	sheet.size = Vector2(wide, 0.0)
	sheet.reset_size()
	sheet.size.x = wide
	sheet.position = Vector2(0.0, view.y - _hud().nav_inset() - sheet.size.y) if phone else Vector2(view.x - 16.0 - wide, view.y - 188.0 - sheet.size.y)


func _manifests() -> int:
	return HudDoneData.manifests_this_visit(HudScreenChronicleLapsed.sitting_started(), HudDoneData.manifest_count(HudScreenBase.as_array(game.session.player.get("techIds"))))


## The forecast reads every tile: only when the last check says something may have changed (`_shown_key` is cleared).
func _render_recap() -> void:
	var key := "off|%d|%s" % [int(game.session.player.get("manpower", 0)), _timeline == null and Time.get_ticks_msec() - _signed_off < RESULTS_WAIT_MS]
	if key == _shown_key:
		return
	_shown_key = key
	var results: Variant = null
	if _timeline is Dictionary:
		results = HudDoneData.results(HudScreenBase.as_array(_timeline.get("cards")), HudScreenChronicleLapsed.sitting_started(), game.session.self_id, _manifests())
	elif Time.get_ticks_msec() - _signed_off >= RESULTS_WAIT_MS:
		results = []
	recap.fill(HudScreenChronicleAhead.forecast(game.session, HudScreenTownsData.rows(game.session), game), results, int(game.session.player.get("manpower", 0)))


func _body() -> Control:
	var column := HudKit.column(0)
	column.add_child(_head("Before you go"))
	column.add_child(_line("%s manpower left" % HudScreenBase.num(float(game.session.player.get("manpower", 0))), HudKit.TEXT))
	for item: Dictionary in _rows.slice(0, HudDoneData.CAP):
		column.add_child(_row(item))
	if _rows.size() > HudDoneData.CAP:
		column.add_child(_line("+%d more" % (_rows.size() - HudDoneData.CAP), HudKit.TAN, 0))
	var anyway := K.label_button("I'm done anyway", HudKit.title_font, 14, HudKit.GOLD_HI, HudKit.CHIP, HudKit.GOLD, HudKit.GOLD_HI)
	anyway.custom_minimum_size.y = 44
	anyway.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	anyway.pressed.connect(func() -> void:
		_sign_off()
		_render())
	column.add_child(K.pad(anyway, [12, 14, 0, 14]))
	return column


func _open_ahead() -> void:
	close()
	game.open_screen("Chronicle")
	var chronicle: Variant = game.screens.get("_current")
	if chronicle is HudScreenChronicle:
		chronicle.call("_pick_tab", "ahead")


func _head(words: String) -> Control:
	var row := HudKit.row(10)
	var title := K.text(words, HudKit.title_font, 17, HudKit.GOLD_HI)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	var shut := K.label_button("✕", HudKit.sans_font(), 14, HudKit.TAN, Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	shut.custom_minimum_size = Vector2(44, 44)
	shut.pressed.connect(close)
	row.add_child(shut)
	return K.pad(row, [0, 4, 0, 14])


func _line(words: String, tint: Color, below := 10) -> Control:
	return K.pad(K.text(words, HudKit.body_regular_font, 14, tint, true), [0, 14, below, 14])


func _row(item: Dictionary) -> Control:
	var button := K.button(HudKit.CHIP, HudKit.LINE, HudKit.GOLD)
	button.custom_minimum_size.y = 52
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	line.offset_left = 14
	line.offset_right = -14
	var words := HudKit.column(2)
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	words.alignment = BoxContainer.ALIGNMENT_CENTER
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for entry: Array in [[item["title"], HudKit.body_font, 14, HudKit.RED_HI if item["kind"] == "attack" else HudKit.TEXT], [item["sub"], HudKit.body_regular_font, 12, HudKit.TAN]]:
		var label := K.text(String(entry[0]), entry[1], entry[2], entry[3])
		label.clip_text = true
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		words.add_child(label)
	line.add_child(words)
	var go := "Show" if item.has("focus") else String(GO_MAP[item["kind"]]) if item["kind"] in GO_MAP else String(GO.get(String(item.get("open", "")), "Open"))
	line.add_child(K.text("%s ›" % go, HudKit.mono_font, 11, HudKit.GOLD_HI))
	button.add_child(line)
	button.pressed.connect(_go.bind(item))
	return button
