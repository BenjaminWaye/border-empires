class_name FullscreenCardsTest
extends RefCounted
## `--cards-test=<case>`: feeds the session the server's real message
## shapes for a card the local server can't trigger on demand, a few seconds
## after the map is up. Client-side only; nothing is sent. Cases:
## toast (an unopened waystation on our tile at home+1), waystation (a GOLD
## WAYSTATION_ACTIVATED event-log entry), capture / capture-mark / razed (a
## rival town handed to us; first card, later mark, leveled settlement),
## celebrate (an achievement), charge (a House Charge held), survey (a town
## survey clue, opened as its pin would; pins: its pin on the map; view:
## View survey pressed), queue (capture + waystation +
## achievement at once).

static func run(cards: FullscreenCards, case: String) -> void:
	await cards.get_tree().create_timer(4.0).timeout
	var session := cards.session
	var world := session.world
	var me := session.self_id
	var home: Dictionary = session.player.get("homeTile", {"x": 0, "y": 0})
	var hx := int(home.get("x", 0))
	var hy := int(home.get("y", 0))
	var now := session.now_ms()
	# "Continue fighting" on an AFC-offline notice, as the web reference shots had.
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.call("_dismiss")
	match case:
		"toast":
			session._on_message("TILE_DELTA_BATCH", {"tiles": [{"x": hx + 1, "y": hy, "ownerId": me, "waystationJson": JSON.stringify({"activated": false})}]})
			cards.game.fly_to(world.index_of(hx + 1, hy))
		"waystation":
			_waystation(cards, hx + 1, hy + 1, now)
		"capture", "capture-mark", "razed":
			cards.write("town-capture", "first-card-shown", case == "capture-mark")
			var taken := _capture(cards, case == "razed")
			if case != "razed":
				await cards.get_tree().create_timer(2.0).timeout
				var labels: Variant = cards.hud.get_node_or_null("MapLabels")
				var marked: bool = labels != null and (labels.get("state") as MapLabelsPlateState).captures.has(taken)
				print("cards-test capture-mark: plate mark=%s unread=%s" % [marked, cards.captures.unread.has(taken)])
				if marked and OS.get_environment("CARDS_OPEN") != "":
					labels.call("_open_capture", taken)  # the mark's press
		"celebrate":
			cards.unlocks.take("PLAYER_UPDATE", {"achievements": {"progress": {}, "earned": {}}})
			cards.unlocks.take("PLAYER_UPDATE", {"achievements": {"progress": {}, "earned": {"WARLORD": now}}})
		"charge":
			var charge := {"id": "godot-test:%d" % int(now), "kind": "CHARTER", "title": "Road of Elenlenbloom and Aelharbor", "rarity": "COMMON", "renown": 2, "difficultyScored": true, "kept": true, "held": false}
			cards.unlocks.take("HOUSE_CHARGES", {"type": "HOUSE_CHARGES", "dealtAt": now, "charges": [charge]})
			var held := charge.duplicate()
			held["held"] = true
			cards.unlocks.take("HOUSE_CHARGES", {"type": "HOUSE_CHARGES", "dealtAt": now, "charges": [held]})
		"survey", "pins", "view":
			var id := "OCCUPATION_SURVEY:%d:godot" % int(now)
			cards.survey.take("PLAYER_UPDATE", {"eventLog": [{"id": id, "type": "OCCUPATION_SURVEY", "text": "Ferrous dust north-east of this town indicates likely Titanium-bearing territory.", "occurredAt": now, "x": hx, "y": hy,
				"surveyResource": "TITANIUM", "surveySignature": "FERROUS_DUST", "surveyX": hx + 6, "surveyY": hy - 4, "bearing": "NORTH-EAST", "distanceBand": "NEAR", "confidence": "MEDIUM"}]})
			if case == "pins":
				cards.game.fly_to(world.index_of(hx + 6, hy - 4))
				await cards.get_tree().create_timer(1.5).timeout
				print("cards-test pins: %d pin(s)" % cards.pins.get_child_count())
			else:
				cards.survey.open(id)
			if case == "view":  # View survey, as pressed
				await cards.get_tree().create_timer(1.0).timeout
				if cards._active is OccupationSurveyCard:
					var card := cards._active as OccupationSurveyCard
					card.survey.view(card.report)
					card.dismiss()
		"queue":
			cards.write("town-capture", "first-card-shown", false)
			_capture(cards, false)
			_waystation(cards, hx + 1, hy + 1, now)
			cards.unlocks.take("PLAYER_UPDATE", {"achievements": {"progress": {}, "earned": {}}})
			cards.unlocks.take("PLAYER_UPDATE", {"achievements": {"progress": {}, "earned": {"PACIFIER": now}}})
	await cards.get_tree().create_timer(1.0).timeout
	print("cards-test %s: active=%s queued=%d" % [case, cards.active_key(), cards.queued()])
	if case == "queue":
		for step in 3:
			if is_instance_valid(cards._active):
				cards._active.dismiss()
			await cards.get_tree().create_timer(1.0).timeout
			print("cards-test queue after close %d: active=%s queued=%d" % [step + 1, cards.active_key(), cards.queued()])
	if OS.get_environment("CARDS_DUMP") != "":
		await cards.get_tree().create_timer(0.5).timeout
		if is_instance_valid(cards._active):
			dump(cards._active.modal)
	# CARDS_SNAP=<file.png>: the screen once the card's entrance has played
	# (inside the celebration's 6 s), then quit.
	var snap := OS.get_environment("CARDS_SNAP")
	if snap != "":
		await cards.get_tree().create_timer(1.5).timeout
		await RenderingServer.frame_post_draw
		cards.get_viewport().get_texture().get_image().save_png(snap)
		print("cards-test snap saved")
		cards.get_tree().quit()


static func _waystation(cards: FullscreenCards, x: int, y: int, now: float) -> void:
	cards.waystations._load()
	cards.waystations._seen.erase("%d,%d" % [x, y])  # shown by an earlier test run
	cards.waystations.take("PLAYER_UPDATE", {"eventLog": [{"id": "WAYSTATION_ACTIVATED:%d:godot" % int(now), "type": "WAYSTATION_ACTIVATED", "text": "A captured waystation handed its coffers to your treasury.",
		"occurredAt": now, "x": x, "y": y, "grantedEffect": "GOLD", "grantedGold": 50, "grantedGoldTier": "MEDIUM"}]})


## The nearest town we know of that is not ours, handed to us by a delta.
static func _capture(cards: FullscreenCards, razed: bool) -> int:
	var session := cards.session
	var best := -1
	var home := session.world.index_of(int(session.player.get("homeTile", {}).get("x", 0)), int(session.player.get("homeTile", {}).get("y", 0)))
	var best_d := INF
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if tile.get("town") is Dictionary and String(tile.get("ownerId", "")) != session.self_id:
			var d := Vector2(index % session.world.width, index / session.world.width).distance_to(Vector2(home % session.world.width, home / session.world.width))
			if d < best_d:
				best_d = d
				best = index
	if best < 0:
		print("cards-test: no rival town in view")
		return -1
	var entry := {"x": best % session.world.width, "y": best / session.world.width, "ownerId": session.self_id, "ownershipState": "FRONTIER"}
	if razed:
		entry["townJson"] = ""
	session._on_message("TILE_DELTA_BATCH", {"tiles": [entry]})
	cards.game.fly_to(best)
	return best


static func dump(node: Node, depth := 0) -> void:
	if node is Control:
		print("  ".repeat(depth), node.get_class(), " ", (node as Control).size, " min ", (node as Control).get_combined_minimum_size(), " ", node.get("text") if node is Label else "")
	for child in node.get_children():
		dump(child, depth + 1)
