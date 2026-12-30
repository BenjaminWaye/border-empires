class_name OrdersScout
extends Node
## The scout drone HUD (renderScoutDroneHud, client-scout-drone-hud.ts): runs
## the flight plan and its dock, the flight pill, the report card and the
## "+1 drone · Town found" notice over OrdersScoutState, draws the drone and
## its routes on the map (OrdersScoutMap), tells the server once a report has
## been on screen (SCOUT_REPORT_SEEN) and, once the guide stops, lets go of
## the guided camp flight's look (SCOUT_CAMP_LEAD_DONE). Times are the
## session's server clock.

const CARD_MS := 90_000.0
const READ_MS := 5_000.0  # SCOUT_REPORT_READ_MS
const OFFER_WINDOW_MS := 3 * 24 * 3_600_000.0
const OFFER_FILE := "user://explore_offer_since.cfg"

var select: OrdersSelect
var session: LiveSession
var state: OrdersScoutState
var plan: OrdersScoutPlan
var range: OrdersScoutRange
var dock := OrdersScoutDock.new()
var hud_parts := OrdersScoutHud.new()
var map := OrdersScoutMap.new()
var _covered_since := -1.0
var _screen_was_over := false
var _clock := 0.0
var _chip_steps := {}
var _card_up := false
## The landing the camp look was last released after; null while the guide runs.
var _released_after: Variant = null


func setup(owner_select: OrdersSelect) -> void:
	select = owner_select
	session = select.session
	state = OrdersScoutState.new(session, select.world)
	plan = OrdersScoutPlan.new(session, select.world)
	range = OrdersScoutRange.new(plan)
	add_child(dock)
	dock.setup(self)
	add_child(hud_parts)
	hud_parts.setup(self)
	add_child(map)
	map.setup(self)
	session.raw.connect(_on_raw)


## The drone in the air or {} (the plan's and the map's view of it).
var flight: Dictionary:
	get:
		return state.flight


func _on_raw(type: String, body: Dictionary) -> void:
	if state.take(type, body):
		if type == "SCOUT_DRONE":
			_chip_steps.clear()
		_refresh()


## The name a report gives another House (state.playerNames on the web).
func name_of(player_id: String) -> String:
	if FlowGame.current != null:
		return FlowGame.current.name_of(player_id, "another empire")
	var name := session.name_of(player_id)
	return "another empire" if name == player_id else name


static func refill_label(count: int) -> String:
	return "+%d charge%s" % [count, "" if count == 1 else "s"]


func tile_sheet_open() -> bool:
	return select.hud._tile.visible


func card_up() -> bool:
	return _card_up


## hudPanelOpen, activeFullscreenCard and isMapUnobstructed: a screen, side
## panel, sheet, full-screen card or blocking overlay over the map.
func _covered() -> bool:
	var hud := select.hud
	var goodbye := hud.get_node_or_null("HudDone") as HudDone
	if hud._screen != "" or FullscreenCards.showing() or (goodbye != null and goodbye.showing != ""):
		return true
	for child in hud.get_children():
		if child is HudScreens and (child as Control).visible:
			return true
	if select.orders.effort.is_open() or select.orders.sheet._card.visible:
		return true
	var social := SocialState.of(session)
	if social != null and social.envoy != null and not social.envoy.current().is_empty():
		return true
	var flow := FlowGame.current
	if flow == null:
		return false
	for dialog: Variant in [flow.afc, flow.confirm, flow.deletion, flow.guest_save, flow.rally, flow.report]:
		if dialog is FlowDialog and (dialog as FlowDialog).is_open:
			return true
	if flow.settings != null and flow.settings.open:
		return true
	if flow.found != null and flow.found.required:
		return true
	if flow.lobby != null and flow.lobby.visible_now():
		return true
	if flow.fallen != null and ((flow.fallen._modal != null and flow.fallen._modal.is_visible_in_tree()) or (flow.fallen._box != null and flow.fallen._box.is_visible_in_tree())):
		return true
	if flow.season_end != null and ((flow.season_end._modal != null and flow.season_end._modal.is_visible_in_tree()) or flow.season_end.recap.open):
		return true
	return false


## A map tap; true when the flight plan took it.
func tap(index: int) -> bool:
	var now := session.now_ms()
	if not plan.active and not plan.tap_starts(index, flight, now):
		return false
	select.drop_selection()
	plan.tap(index, flight, now)
	_refresh()
	return true


func escape() -> bool:
	if not plan.active:
		return false
	dock_cancel()
	return true


func dock_cancel() -> void:
	plan.cancel()
	_refresh()


func dock_undo() -> void:
	plan.undo()
	_refresh()


func dock_go() -> void:
	plan.launch(flight, session.now_ms())
	_refresh()


## The pill: frame the drone in the air, or open a plan from the offer.
func pill_pressed() -> void:
	var now := session.now_ms()
	var air := plan.flying(flight, now)
	if not air.is_empty() and map.drone.pose_at(air, now):
		select.orders.fly_to(select.world.index_of(posmod(roundi(map.drone.pose["x"]), select.world.width), posmod(roundi(map.drone.pose["y"]), select.world.height)))
		return
	open_plan()


## One map pick at a time: a building being placed would take the next tap.
func _end_other_picks() -> void:
	select.place.escape()
	select.many.escape()
	select.orders.targeting.clear()


## A flight plan with no stops yet. One already open keeps its stops.
func open_plan() -> void:
	if not plan.active:
		_end_other_picks()
		plan.active = true
		plan.stops.clear()
	_refresh()


func close_report() -> void:
	state.report = {}
	state.focus = -1
	_refresh()


func _home(index: int) -> bool:
	return plan.is_home_land(index)


## The chip's places; `chips` for the report's main find (its first framable chip).
func _places(chip: Dictionary, chips: Array) -> Array:
	var main := {}
	for item: Dictionary in chips:
		if item.has("find"):
			main = item
			break
	return state.chip_places(String(chip["find"]), String(chip.get("resource", "")), main, _home)


## A chip with places: the camera steps through them in turn.
func frame_chip(chip: Dictionary) -> void:
	var places := _places(chip, state.chips())
	if places.is_empty():
		return
	var key := "%s|%s" % [chip["find"], chip.get("resource", "")]
	var next := int(_chip_steps.get(key, 0)) % places.size()
	_chip_steps[key] = next + 1
	select.orders.fly_to(places[next])
	state.focus = places[next]


## The card's chips, each marked framable when it has places.
func chips() -> Array:
	var list := state.chips()
	for chip: Dictionary in list:
		chip["framable"] = chip.has("find") and not _places(chip, list).is_empty()
	return list


## exploreOfferWindowOpen: the first three days this player sees this season.
func _offer_window_open(now: float) -> bool:
	var season := String(session.season().get("seasonId", ""))
	if session.self_id == "" or season == "":
		return true
	var file := ConfigFile.new()
	file.load(OFFER_FILE)
	var key := session.self_id
	if String(file.get_value(key, "season", "")) != season:
		file.set_value(key, "season", season)
		file.set_value(key, "at", now)
		file.save(OFFER_FILE)
	return now - float(file.get_value(key, "at", now)) < OFFER_WINDOW_MS


func _modes_busy() -> bool:
	return select.place.active or select.many.active or select.orders.targeting.active()


func _process(delta: float) -> void:
	_clock -= delta
	if _clock > 0.0:
		return
	_clock = 0.1
	_refresh()


func _live() -> bool:
	return session.self_id != "" and session.client.is_open()


## syncScoutCampLeadRelease: once the guide is no longer running, say so once
## per page and again after each later landing.
func _release_camp_look() -> void:
	var guide := SocialState.of(session).guide
	if guide == null or guide.status() == "active":
		_released_after = null
		return
	var landing := String(state.report.get("id", ""))
	if not _live() or (_released_after != null and String(_released_after) == landing):
		return
	session.send("SCOUT_CAMP_LEAD_DONE")
	_released_after = landing


static func read_already(report: Dictionary, now: float) -> bool:
	return not report.is_empty() and report.get("viewed") != false and now - float(report.get("at", now)) >= READ_MS


## On a phone the report waits for an open tile sheet: it lay over the sheet's
## title and its ✕ (fast playtest run 16, pt-techtree).
static func report_waits(covered: bool, phone: bool, sheet_open: bool) -> bool:
	return covered or (phone and sheet_open)


func _refresh() -> void:
	var now := session.now_ms()
	var air := plan.flying(flight, now)
	var covered := _covered()
	var held := report_waits(covered, select.phone(), tile_sheet_open())
	var report := state.report
	if plan.active and not plan.can_plan():
		plan.cancel()
	if plan.active and not covered:
		dock.render(now)
	else:
		dock.hide()
	# One read already goes when the player opens a screen: it came back after every one of them.
	if covered and not _screen_was_over and read_already(report, _covered_since if _covered_since >= 0.0 else now) and not FullscreenCards.showing():
		state.report = {}
		report = {}
	_screen_was_over = covered
	if held:
		if _covered_since < 0.0:
			_covered_since = now
	elif _covered_since >= 0.0:
		if not report.is_empty() and report.get("viewed") != false and float(report["at"]) <= _covered_since and _covered_since - float(report["at"]) < CARD_MS:
			report["at"] = float(report["at"]) + now - _covered_since
		_covered_since = -1.0
	var card_can_show := not plan.active and air.is_empty()
	if not report.is_empty() and report.get("viewed") == false and not held and card_can_show:
		state.mark_viewed(now)
	if state.unacked != "" and _live():
		session.send("SCOUT_REPORT_SEEN", {"id": state.unacked})
		state.unacked = ""
	_release_camp_look()
	_card_up = not held and card_can_show and not report.is_empty() and now - float(report["at"]) < CARD_MS
	if _card_up:
		hud_parts.show_card(report, chips())
	else:
		hud_parts.hide_card()
	hud_parts.show_notice("" if covered else state.notice_text(now))
	_render_pill(now, air, covered or _card_up)


func _render_pill(now: float, air: Dictionary, blocked: bool) -> void:
	if blocked or tile_sheet_open() or select.place.active:
		hud_parts.hide_pill()
		return
	if not air.is_empty() and not plan.active:
		hud_parts.show_pill("flight", OrdersScoutPlan.clock(float(air["landsAt"]) - now), state.gain_at(now))
		return
	var slot := not plan.active and not _modes_busy() and air.is_empty() and plan.can_plan() and _offer_window_open(now)
	if slot and plan.charges_ready(now) > 0:
		hud_parts.show_pill("ready", plan.charge_count(now), state.gain_at(now))
	elif slot and plan.refill_in(now) != "":
		hud_parts.show_pill("empty", "next in " + plan.refill_in(now), state.gain_at(now))
	else:
		hud_parts.hide_pill()


## `--orders-do` only: messages as the server sends them, for an account with
## no AFC to fly from (the server answers SCOUT_NO_AFC).
func test_message(step: String, index: int) -> void:
	if step == "sel_scout_chip":
		for chip: Dictionary in chips():
			if bool(chip.get("framable", false)):
				frame_chip(chip)
				return
		return
	var now := session.now_ms()
	var x := index % select.world.width
	var y := index / select.world.width
	var charges := {"max": 8.0, "refillMs": 14400000.0, "usedAt": [now - 60_000.0]}
	var body := {"flight": null, "charges": charges}
	match step:
		"sel_scout_flight", "sel_scout_launch":
			# A launch now (a snapshot 1.5 s on finds it lifting off) or a flight 9 s in.
			var ago := 0.0 if step == "sel_scout_launch" else 9000.0
			var steps: Array = []
			for i in 12:
				steps.append({"x": float(x - i), "y": float(y - i / 2), "at": now - ago + i * OrdersScoutPlan.STEP_MS})
			for i in range(10, -1, -1):
				steps.append({"x": float(x - i), "y": float(y - i / 2), "at": now - ago + (22 - i) * OrdersScoutPlan.STEP_MS})
			body["flight"] = {"launchedAt": now - ago, "landsAt": now - ago + 22 * OrdersScoutPlan.STEP_MS, "targetX": float(x - 11), "targetY": float(y - 5), "turnIndex": 11, "steps": steps, "waypoints": [{"x": float(x - 6), "y": float(y - 3)}, {"x": float(x - 11), "y": float(y - 5)}]}
			_on_raw("SCOUT_DRONE", body)
			_on_raw("SCOUT_FINDS", {"launchedAt": now - ago, "finds": [{"kind": "town", "x": float(x - 3), "y": float(y - 1)}, {"kind": "resource", "resource": "FISH", "x": float(x - 4), "y": float(y - 2)}]})
			# A moment later, so a snapshot 1.5 s on still catches the pill's "+1".
			get_tree().create_timer(1.2).timeout.connect(func() -> void:
				_on_raw("SCOUT_CHARGE_GRANTED", {"charges": {"max": 8.0, "refillMs": 14400000.0, "usedAt": []}, "x": float(x - 3), "y": float(y - 1)}))
		"sel_scout_report":
			_on_raw("SCOUT_DRONE", {"flight": {"launchedAt": now - 66_000.0, "landsAt": now - 10.0, "targetX": float(x - 11), "targetY": float(y - 5), "turnIndex": 0, "steps": [{"x": float(x), "y": float(y), "at": now - 66_000.0}]}, "charges": charges})
			_on_raw("SCOUT_CHARGE_GRANTED", {"charges": charges, "x": float(x - 3), "y": float(y - 1)})
			body["report"] = {"id": "godot-test", "targetX": float(x - 11), "targetY": float(y - 5), "towns": 2.0, "docks": 1.0, "waystations": 1.0, "resourceTiles": 4.0, "resourcesSighted": [{"resource": "FISH", "count": 3.0}, {"resource": "GEMS", "count": 1.0}], "planetaryDefenseTiles": 2.0, "empiresSighted": ["ai-13"], "tilesExplored": 46.0, "sites": {"towns": [{"x": float(x - 3), "y": float(y - 1)}, {"x": float(x - 9), "y": float(y - 4)}]}}
			_on_raw("SCOUT_DRONE", body)
	session.afc.take("SCOUT_DRONE", {"charges": charges})
