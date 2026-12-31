extends RefCounted
## "Since you last looked": each figure shows where it happened (client-hud-v2-chronicle-headline-figures.test.ts).


static func _flip(id: String, at: float, direction: String, tiles: int, x: int) -> Dictionary:
	return {"kind": "TERRITORY_FLIP_GROUP", "id": id, "occurredAt": at, "direction": direction, "tileCount": tiles, "x": x, "y": 7}


static func run(check: Callable) -> void:
	var session := LiveSession.new()
	session.self_id = "me"
	session.player["respawnNotice"] = {"at": 700, "reasonCode": "eliminated", "spawnTileKey": "12,40"}
	var screen := HudScreenChronicle.new()
	screen.session = session
	screen.away_since = 500.0
	var timeline := {"from": 0, "to": 1000, "cards": [_flip("g1", 600, "GAINED", 20, 10), _flip("l1", 610, "LOST", 15, 20),
		_flip("g2", 620, "GAINED", 3, 30), _flip("l2", 630, "LOST", 12, 40), _flip("old", 400, "LOST", 9, 50)]}
	var told := HudScreenChronicleAway.events(screen, timeline)
	check.call(told.map(HudScreenChronicleFigures.line_text) == ["Gained 23 tiles.", "Lost 27 tiles.", "Wiped out · new start at (12, 40)."], "the headline reads as before: %s" % str(told))
	var behind := HudScreenChronicleFigures.cards_behind(timeline, "me", 500.0)
	var ids := func(figure: String) -> Array: return behind[figure].map(func(card: Dictionary) -> String: return card["id"])
	check.call(ids.call("lost") == ["l2", "l1"] and ids.call("gained") == ["g2", "g1"], "each figure leads to its own unread events, newest first")
	for parts: Array in told:
		var line := HudScreenChronicleFigures.line(screen, parts, behind)
		check.call(line is RichTextLabel and (line as RichTextLabel).text.contains("[url="), "'%s' has a figure to press" % HudScreenChronicleFigures.line_text(parts))
		line.free()
	var plain := HudScreenChronicleFigures.line(screen, told[0], {})
	check.call(plain is Label, "a figure with no listed event stays plain text")
	plain.free()
	screen.stops = {"show": ["g1", "l1", "g2", "l2"].map(func(id: String) -> Dictionary: return {"key": id, "label": id})}
	screen.shown_kind = "show"
	screen.shown_key = "l1"
	screen.only = ["l2", "l1"]
	check.call(screen.shown_index() == 0 and String(screen.neighbour(1)["key"]) == "l2" and screen.neighbour(-1) == null, "the arrows keep to the figure's events")
	screen.back_to_list(false)
	screen.stops = {}
	# The list's own order: a loss while away before a newer one from this visit.
	for id: String in ["g2", "g1", "l1", "l2"]:
		screen.stop("show", id, id, func() -> void: screen.selected_id = id)
	var losses := ["l2", "l1"]
	var shown := []
	for press: int in 3:
		HudScreenChronicleFigures.press_in_run(screen, HudScreenChronicleFigures.pick(screen, losses, true), losses)
		shown.append(screen.shown_key)
	check.call(shown == ["l1", "l2", "l1"], "a figure starts at its first listed event; pressed again, the next: %s" % str(shown))
	HudScreenChronicleFigures.press_in_run(screen, screen.neighbour(1), screen.only)
	check.call(screen.shown_key == "l2" and screen.only == losses and screen.neighbour(1) == null, "an arrow keeps the run")
	(screen.stops["show"][0]["press"] as Callable).call()
	check.call(screen.only.is_empty(), "a row's own Show ends it")
	_camps_and_marches(check, screen, session)
	session.free()


## Fast playtest run 9: a camp taken was "1 tile", and a march that stalled overnight was not mentioned.
static func _camps_and_marches(check: Callable, screen: HudScreenChronicle, session: LiveSession) -> void:
	session.player.erase("respawnNotice")
	session.world = WorldData.new()
	session.world.width = 450
	session.world.height = 450
	screen.started_at = 900.0
	var at := func(x: int) -> int: return 5 * 450 + x
	session.tiles = {
		at.call(10): {"ownerId": "me", "muster": {"ownerId": "me", "mode": "MARCH", "targetX": 20, "targetY": 5, "setAt": 100}},
		at.call(12): {"ownerId": "me", "muster": {"ownerId": "me", "mode": "MARCH", "targetX": 40, "targetY": 5, "setAt": 950}},
		at.call(20): {"ownerId": "konrad", "town": {"name": "Aelmere Rise"}}}
	var timeline := {"from": 0, "to": 1000, "cards": [
		{"kind": "COMBAT", "id": "camp", "occurredAt": 600, "attackerId": "me", "defenderId": "barbarian-1", "attackerWon": true, "targetWasSettled": true, "manpowerLoss": 240, "x": 6, "y": 6},
		{"kind": "COMBAT_GROUP", "id": "push", "occurredAt": 610, "role": "ATTACKER", "captures": 3, "campsTaken": 1, "manpowerLoss": 1285, "x": 5, "y": 5},
		{"kind": "TOWN_CAPTURED", "id": "town", "occurredAt": 620, "townName": "Lothglen Crossing", "x": 7, "y": 7}]}
	var said: Array = HudScreenChronicleAway.events(screen, timeline).map(HudScreenChronicleFigures.line_text)
	check.call(said == ["Took 2 Insurgent camps · gained 4 tiles and Lothglen Crossing.", "March on Aelmere Rise: 8 tiles short · 1,525 manpower spent on all attacks."], "camps and the march that fell short lead the headline: %s" % str(said))
	# A march with no route left goes back on Hold: it is the one that did fall short.
	session.tiles[at.call(10)]["muster"] = {"ownerId": "me", "mode": "HOLD", "setAt": 100, "marchStopped": {"x": 20, "y": 5, "at": 600}}
	check.call(HudScreenChronicleMarches.open(session, 900.0, 500.0).map(func(march: Dictionary) -> int: return march["short"]) == [8], "a march that ended short is listed")
	check.call(HudScreenChronicleMarches.open(session, 900.0, 700.0).is_empty(), "but not one that ended before the player last looked")
	check.call(HudScreenChronicleFigures.cards_behind(timeline, "me", 500.0)["camps"].size() == 2, "the camps figure leads to both fights")
