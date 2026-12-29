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
	session.free()
