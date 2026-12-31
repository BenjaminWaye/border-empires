extends RefCounted
## What the game says when a House falls, a rival's AFC is taken, and our rank
## improves (client-house-fallen, client-alerts and client-rank-notice tests).


static func run(check: Callable) -> void:
	_house_fallen(check)
	_taken_in_banner(check)
	_afc_taken(check)
	_rank(check)
	_badge(check)
	_next_manifest(check)
	_bridge(check)
	_later_tiers(check)
	_marker_label(check)
	_fort_garrison(check)


## client-action-marker-layer.test.ts: a march's result line stays on screen and up long enough to read.
static func _marker_label(check: Callable) -> void:
	check.call(OrdersBattle.pill_left(200, 100, 400) == 150.0 and OrdersBattle.pill_left(380, 200, 400) == 194.0 and OrdersBattle.pill_left(10, 200, 400) == 6.0, "a marker's label near the edge moves back on screen")
	check.call(OrdersBattle.marker_life("+1 tile") < OrdersBattle.marker_life("March: +17 tiles, −690 MP · +17 score once garrisoned"), "a long line stays up longer")
	check.call(OrdersBattle.marker_life("Beaten back · −335 MP") == OrdersBattle.LONG_MARKER_MS, "and so does a lost fight, which reports only there")


static func _battle(session: LiveSession) -> OrdersBattle:
	var battle := OrdersBattle.new()
	battle.session = session
	return battle


## client-battle-warnings.test.ts: a won fight read "4 tiles lost".
static func _taken_in_banner(check: Callable) -> void:
	var session := TownParityTest._session()
	session.self_id = "me"
	var alerts := OrdersBattleAlerts.new()
	alerts.session = session
	var mine := TownParityTest._at(4, 5)
	var theirs := TownParityTest._at(5, 5)
	var other := TownParityTest._at(6, 5)
	var set_owner := func(index: int, id: String) -> void:
		session.tiles[index] = {"ownerId": id}
		alerts._on_tiles(PackedInt32Array([index]))
	set_owner.call(mine, "me")
	set_owner.call(theirs, "p2")
	set_owner.call(other, "p3")
	set_owner.call(mine, "p2")
	check.call(alerts.warning_text().ends_with("1 tile lost"), "the banner counts a lost tile")
	set_owner.call(theirs, "me")
	set_owner.call(other, "me")
	check.call(alerts.warning_text().ends_with("1 taken · 1 lost"), "the banner counts what we take from the attacker, and only from it")
	# Run 9, pt-explorer: a town won and lost again was "1 tile lost".
	var town := TownParityTest._at(7, 5)
	session.tiles[town] = {"ownerId": "me", "town": {"name": "Lothlenvale"}}
	alerts._on_tiles(PackedInt32Array([town]))
	session.tiles[town]["ownerId"] = "p2"
	alerts._on_tiles(PackedInt32Array([town]))
	check.call(alerts.warning_text().ends_with("Lothlenvale and 1 tile lost"), "a lost town is named (%s)" % alerts.warning_text())
	session.tiles[town]["ownerId"] = "me"
	alerts._on_tiles(PackedInt32Array([town]))
	check.call(alerts.warning_text().ends_with("2 lost"), "until it is taken back (%s)" % alerts.warning_text())
	check.call(alerts.warning_text().contains("Lothlenvale and 1 tile taken"), "and then it is named as taken (%s)" % alerts.warning_text())
	alerts.strike.free()
	alerts.free()


static func _house_fallen(check: Callable) -> void:
	var session := TownParityTest._session()
	session.territory = Territory.new()
	session.territory.ids = {"p2": session.territory.names.size()}
	session.territory.names.append("House Thornwald")
	var battle := _battle(session)
	var at := TownParityTest._at(4, 5)
	battle._on_raw("HOUSE_FALLEN", {"fallenPlayerId": "p2", "x": 4, "y": 5})
	battle.mark(at, "")
	check.call(battle._markers.size() == 1 and battle._markers[0]["index"] == at and battle._markers[0]["label"] == "House Thornwald has fallen", "a House's fall is marked on its last tile, and the fight's bare ring leaves it")
	check.call(session.chronicle.size() == 1 and session.chronicle[0]["text"] == "House Thornwald has fallen · You took its last land at (4, 5).", "and told once in the Chronicle")
	battle._on_raw("HOUSE_FALLEN", {"fallenPlayerId": "p9", "x": 6, "y": 5})
	check.call(battle._markers[1]["label"] == "A rival House has fallen", "a House without a name is not shown by raw id")
	battle._on_raw("HOUSE_FALLEN", {"fallenPlayerId": "p2"})
	check.call(battle._markers.size() == 2, "a message without a place is ignored")
	battle.free()
	session.free()


static func _afc_taken(check: Callable) -> void:
	var session := TownParityTest._session()
	session.tiles[TownParityTest._at(4, 5)] = {"ownerId": "p2", "afc": {"ownerId": "p2", "status": "active"}}
	var body := {"attackType": "ATTACK", "attackerWon": true, "defenderOwnerId": "p2", "target": {"x": 4, "y": 5}}
	check.call(OrdersBattle.result_line(session, body) == "Victory · Automated Fabrication Complex (4, 5) was conquered from p2.", "a taken AFC is named")
	body["target"] = {"x": 6, "y": 5}
	check.call(OrdersBattle.result_line(session, body) == "Victory · (6, 5) was conquered from p2.", "other land is not")
	session.tiles[TownParityTest._at(6, 5)] = {"ownerId": "barbarian-1", "ownershipState": "SETTLED"}
	body.merge({"defenderOwnerId": "barbarian-1", "pillagedGold": 35.0, "manpowerDelta": -60.0}, true)
	check.call(OrdersBattle.result_label(session, body) == "Camp taken · +35 coin", "a taken camp says so on its tile, with the coin")
	# Fast playtest run 9, pt-predator: the march's marker lands on that tile too and hid the win.
	var tally := MarchTally.new()
	tally.add({"commandId": "s1", "attackerWon": true, "target": {"x": 7, "y": 5}, "manpowerDelta": -285.0}, "me", Vector2i(4, 5), {}, "Camp taken · +35 coin")
	var told := String(tally.summary(Vector2i(4, 5), Vector2i(7, 5), "reached")["label"])
	check.call(told == "Camp taken · +35 coin · +1 tile, −285 MP" and OrdersBattle.is_prize(told), "a march that took a camp leads with it (%s)" % told)
	var camp: Dictionary = session.tiles[TownParityTest._at(6, 5)]
	session.tiles[TownParityTest._at(6, 5)] = {"ownerId": "p2", "economicStructure": {"type": "RELAY_BEACON", "status": "active"}}
	body.merge({"defenderOwnerId": "p2", "pillagedGold": 0.0}, true)
	check.call(OrdersBattle.result_label(session, body) == "Relay Beacon destroyed", "a destroyed Relay Beacon is named")
	session.tiles[TownParityTest._at(6, 5)] = camp
	body.merge({"defenderOwnerId": "barbarian-1", "pillagedGold": 35.0}, true)
	camp["town"] = {"name": "Lothlenvale", "populationTier": "TOWN"}
	var town_won := OrdersBattle.result_label(session, body)
	check.call(town_won == "Lothlenvale taken · +35 coin" and OrdersBattle.is_prize(town_won), "a taken town is named (%s)" % town_won)
	camp["town"]["populationTier"] = "SETTLEMENT"
	check.call(OrdersBattle.result_label(session, body) == "Victory · +35 coin", "a razed Settlement wins no town")
	camp.erase("town")
	session.tiles[TownParityTest._at(6, 5)]["dockId"] = "d1"
	check.call(OrdersBattle.result_label(session, body) == "Victory · +35 coin", "a dock Insurgents held is no camp")
	session.tiles[TownParityTest._at(6, 5)].erase("dockId")
	body["attackerWon"] = false
	check.call(OrdersBattle.result_label(session, body) == "Beaten back · −60 MP", "a lost fight says what it cost")
	var battle := OrdersBattle.new()
	battle.session = session
	battle.mark(65, "Attack sent")
	battle.resolved(65, {"attackerWon": false})
	check.call(battle._markers.map(func(m: Dictionary) -> String: return m["label"]) == [""], "a finished fight's ring replaces Attack sent")
	battle.mark(65, "Beaten back · −60 MP")
	battle.resolved(65, {"attackerWon": false})
	check.call(battle._markers.map(func(m: Dictionary) -> String: return m["label"]) == ["Beaten back · −60 MP"], "the tile update after a fight keeps what it came to")
	battle.free()
	session.tiles[TownParityTest._at(6, 5)]["town"] = {"name": "Lothbloom"}
	check.call(OrdersWaypoints.waiting_reason(session, TownParityTest._at(6, 5), "(6, 5)") == "Expansion to Lothbloom (6, 5) is waiting: Insurgents hold it, no way there yet.", "a held-up expansion names who holds the place")
	check.call(OrdersWaypoints.waiting_reason(session, TownParityTest._at(7, 7), "(7, 7)") == "Expansion to (7, 7) is waiting: no way there yet.", "with nobody there it says no way there yet")
	check.call(OrdersWaypoints.waiting_reason(session, TownParityTest._at(6, 5), "(6, 5)", "TARGET_TRUCED").ends_with("Insurgents hold it."), "the holder alone when the way is open")
	_route_change(check, session)
	session.free()


static func _standings(rank: int, score := -1.0) -> Dictionary:
	var own := {"id": "me", "rank": rank}
	if score >= 0.0:
		own["score"] = score
	return {"leaderboard": {"overall": [{"id": "p2", "rank": 1}], "selfOverall": own}}


static func _rank(check: Callable) -> void:
	var board_rows: Array = []
	var cap := HudScreenRanksAside.STANDINGS_CAP
	for i in cap + 4:
		board_rows.append({"id": "p%d" % (i + 1), "rank": i + 1})
	check.call(cap >= 24, "rank: every House of a 24-House world is listed")
	var ranks_of := func(at: int) -> Array: return HudScreenRanksAside.around_own(board_rows, board_rows[at]).map(func(row: Dictionary) -> int: return int(row["rank"]))
	check.call(ranks_of.call(cap + 2) == [cap + 2, cap + 3, cap + 4], "rank: the Houses right above and below you are listed")
	check.call(ranks_of.call(cap) == [cap + 1, cap + 2] and ranks_of.call(cap + 3) == [cap + 3, cap + 4], "rank: nobody is listed twice, and last place has nobody below")
	var notice := HudRankNotice.new()
	for step: Array in [[36, 0], [35, 5000], [33, 10000]]:
		notice.take("GLOBAL_STATUS_UPDATE", _standings(step[0]), "me", step[1])
		check.call(notice.text(step[1]) == "", "rank: nothing on the first standings or mid-run")
	check.call(notice.text(22000) == "#36 → #33" and notice.text(31999) == "#36 → #33", "rank: one notice for a run of captures")
	check.call(notice.text(32000) == "" and notice.text(90000) == "", "rank: shown once")
	notice.take("GLOBAL_STATUS_UPDATE", _standings(34), "me", 100000)
	check.call(notice.text(120000) == "", "rank: a drop is quiet")
	notice.take("GLOBAL_STATUS_UPDATE", _standings(33), "me", 121000)
	check.call(notice.text(140000) == "", "rank: two Houses trading places stay quiet")
	notice.take("GLOBAL_STATUS_UPDATE", _standings(35), "me", 141000)
	check.call(notice.text(200000) == "" and notice.text(201000) == "#33 → #35", "rank: a rank we announced is corrected once it is lost")
	notice.take("INIT", {}, "me", 202000)
	notice.take("GLOBAL_STATUS_UPDATE", _standings(20), "me", 203000)
	check.call(notice.text(220000) == "", "rank: a reconnect starts over")
	notice.take("INIT", {}, "me", 300000)
	for step: Array in [[25, 300000, 82.0], [24, 301000, 85.0]]:
		notice.take("GLOBAL_STATUS_UPDATE", _standings(step[0], step[2]), "me", step[1])
	notice.text(313000)
	notice.take("GLOBAL_STATUS_UPDATE", _standings(26, 88.0), "me", 400000)
	check.call(notice.text(460000) == "#24 → #26 · others grew faster", "rank: a fall with a higher score says why")
	check.call(OrdersBattle.is_prize("Relay Beacon destroyed") and not OrdersBattle.is_prize("Victory"), "a destroyed beacon is a prize")


	var board := func(order: Array) -> Dictionary:
		var rows: Array = []
		for i in order.size():
			rows.append({"id": order[i], "name": "House " + String(order[i]), "rank": i + 1})
		return {"leaderboard": {"overall": rows}}
	notice.take("INIT", {}, "me", 230000)
	notice.take("GLOBAL_STATUS_UPDATE", board.call(["Tinmarch", "Umberly", "Gearwick", "me"]), "me", 231000)
	notice.take("GLOBAL_STATUS_UPDATE", board.call(["Tinmarch", "me", "Umberly", "Gearwick"]), "me", 232000)
	check.call(notice.text(244000) == "#4 → #2 · past Umberly", "rank: names the best-placed House passed")


static func _badge(check: Callable) -> void:
	var bubble := HudBubble.new()
	bubble.setup_crest()
	bubble.set_badge("#36 → #33", true)
	check.call(bubble._badge.visible and bubble._badge_text.text == "#36 → #33", "the bubble shows a gained rank")
	bubble.set_compact(true)
	bubble._process(0.0)
	var top := bubble._badge.position.y + bubble._overlay.position.y
	check.call(top + bubble._badge.size.y <= 0.0, "on a phone it sits above the button, clear of its neighbours")
	check.call(bubble._badge.position.x + bubble._badge.size.x <= 0.0, "and left of its button, clear of the manpower orb")
	bubble.set_badge("3")
	bubble._process(0.0)
	check.call(is_equal_approx(bubble._badge.position.y + bubble._overlay.position.y, -3.0), "a count stays on the corner")
	bubble.set_badge("0")
	check.call(not bubble._badge.visible, "no badge for a count of 0")
	bubble.set_badge("")
	check.call(not bubble._badge.visible, "or for no text")
	bubble.free()


static func _bridge(check: Callable) -> void:
	var session := TownParityTest._session()
	var world := TownParityTest._world()
	# Sea at x 5..14; our garrisoned shore at x 4.
	for y in world.height:
		for x in range(5, 15):
			world.terrain[y * world.width + x] = WorldData.TERRAIN_SEA
	session.tiles.clear()
	session.tiles[TownParityTest._at(4, 5)] = {"ownerId": session.self_id, "ownershipState": "FRONTIER"}
	check.call(TileActionAbilities.bridge_coasts(session, world).is_empty(), "bridge: frontier land is no start for one")
	session.tiles[TownParityTest._at(4, 5)]["ownershipState"] = "SETTLED"
	var coasts := TileActionAbilities.bridge_coasts(session, world)
	check.call(TileActionAbilities.bridge_origin(world, TownParityTest._at(15, 5), coasts) == TownParityTest._at(4, 5), "bridge: ten sea tiles is reached")
	check.call(TileActionAbilities.bridge_origin(world, TownParityTest._at(16, 5), coasts) == -1, "bridge: eleven tiles, or land on the way, is not")
	check.call(TileActionAbilities.bridge_origin(world, TownParityTest._at(4, 6), coasts) == -1, "bridge: nothing to cross right beside your shore")
	# How far a tower reaches: 20, plus what was researched, or 50 from the Concordance Resonator.
	var towers := {1: true, 2: true, 3: true}
	session.tiles[1] = {"observatory": {"status": "active"}}
	session.tiles[2] = {"observatory": {"status": "active"}, "naturalWonder": {"type": "WATCHTOWER_ENGINE", "relicVersion": 1}}
	session.tiles[3] = {"observatory": {"status": "active", "suppressedUntil": session.now_ms() + 60000.0}}
	session.domain_catalog = [{"id": "oracle", "effects": {"observatoryRangeBonus": 15}}]
	check.call(AmbientRangeRings.cast_ranges(session, towers) == {1: 20, 2: 50}, "tower reach: the base, the relic, none while suppressed")
	session.player["domainIds"] = ["oracle"]
	check.call(AmbientRangeRings.cast_ranges(session, towers)[1] == 35, "tower reach: an AFC upgrade adds to it")
	# An enemy tower's shield refuses a landing, unless a truce runs.
	var shield := AmbientAetherShield.new()
	shield.session = session
	shield.world = world
	var shore := TownParityTest._at(15, 5)
	session.tiles[shore] = {"ownerId": "foe", "ownershipState": "SETTLED"}
	shield.server_towers = [{"x": 16, "y": 5, "ownerId": "foe"}]
	check.call(shield.refuses_landing().has(shore), "bridge: an enemy tower's shield refuses a landing")
	session.social["activeTruces"] = [{"otherPlayerId": "foe", "endsAt": session.now_ms() + 60000.0}]
	check.call(not shield.refuses_landing().has(shore), "bridge: not under a truce")
	shield.free()
	session.free()


static func _next_manifest(check: Callable) -> void:
	var session := TownParityTest._session()
	session.tech_catalog = [{"id": "geo", "requirements": {"gold": 100}}, {"id": "later", "prereqIds": ["geo"], "requirements": {"gold": 5}}]
	session.tech_choices = ["geo"]
	session.player.merge({"gold": 94.0, "incomePerMinute": 0.2, "upkeepPerMinute": {"gold": 0.1}}, true)
	check.call(is_equal_approx(HudScreenChronicleAhead.manifest_affordable_in(session), 3600000.0), "the coin for the next open Manifest has a time")
	var ahead := HudScreenChronicleAhead.forecast(session, [], null)
	check.call(ahead["reason"] == "you can afford your next Manifest" or float(ahead["return_in"]) < 3600000.0, "and is worth coming back for")
	check.call(ahead["items"].any(func(item: Dictionary) -> bool: return item["text"] == "Coin for your next Manifest in about 1h"), "and it is listed")
	session.player["gold"] = 100.0
	check.call(HudScreenChronicleAhead.manifest_affordable_in(session) < 0.0, "nothing once it is affordable")
	session.free()


static func _later_tiers(check: Callable) -> void:
	var screen := HudScreenAfc.new()
	screen._later_open = {2: true}
	var list: Control = screen._later([{"id": "a", "name": "Near", "tier": 2}, {"id": "b", "name": "Far", "tier": 3}], [2, 3])
	check.call(list.get_child_count() == 3, "a heading and one row per tier ahead")
	check.call(list.get_child(1).get_child_count() == 3 and list.get_child(2).get_child_count() == 1, "an open tier lists its choices, a closed one does not")
	list.free()
	if screen is Object and not (screen is RefCounted):
		screen.free()


## A march whose price jumped says what changed on the route agreed (fast playtest run 10, pt-oldphone).
static func _route_change(check: Callable, session: LiveSession) -> void:
	var ground := {}
	var terrain_at := func(index: int) -> String: return ground.get(index, "")
	var agreed := [{"action": "EXPAND", "origin": 11, "target": 12}, {"action": "EXPAND", "origin": 12, "target": 13}]
	var before: Dictionary = session.tiles.duplicate()
	session.tiles[11] = {"ownerId": session.self_id}
	session.tiles.erase(12)
	session.tiles.erase(13)
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "", "an open route gives no reason")
	session.tiles[13] = {"ownerId": "barbarian-1"}
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "Insurgents hold land on the way", "land taken on the way is named")
	ground[12] = "MOUNTAIN"
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "there is a mountain on the way", "a mountain on the way is named")
	ground.erase(12)
	session.tiles.erase(13)
	session.tiles[11] = {}
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "you lost the land it started from", "lost starting land is named")
	session.tiles.erase(11)
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "", "starting land with no record gives no reason")
	session.tiles[13] = {"ownerId": "p-unknown"}
	check.call(OrdersRouteChange.reason(session, terrain_at, agreed) == "another empire holds land on the way", "never a raw id")
	var wire := [{"origin": {"x": 1, "y": 1}, "target": {"x": 2, "y": 1}, "action": "EXPAND"}]
	check.call(OrdersRouteChange.from_wire(wire, func(point: Dictionary) -> int: return int(point["x"]) + 10 * int(point["y"])) == [agreed[0]], "a march waiting its turn knows the route it was ordered for")
	session.tiles = before


## client-fort-perimeter-garrison.ts: what a finished fort goes on to garrison is on its card.
static func _fort_garrison(check: Callable) -> void:
	var session := TownParityTest._session()
	var at := TownParityTest._at(20, 20)
	for spot: Array in [[20, 20, "SETTLED", ""], [21, 20, "FRONTIER", ""], [22, 22, "FRONTIER", ""], [19, 20, "FRONTIER", "FARM"], [23, 20, "FRONTIER", ""], [20, 21, "FRONTIER", ""]]:
		var tile := {"ownerId": TownParityTest.ME, "ownershipState": spot[2]}
		if spot[3] != "":
			tile["resource"] = spot[3]
		session.tiles[TownParityTest._at(spot[0], spot[1])] = tile
	for key: String in ["21,20", "22,22", "19,20", "23,20"]:  # not 20,21: the server garrisons nothing out of reach
		session.reach[key] = true
	var costs := {}
	for tier: Dictionary in BuildCatalogRules.new(BuildCatalogState.new(session), at).fort_tiers():
		costs[tier["variant"]] = tier["cost"]
	check.call(String(costs.get("FORT", "")).contains("then garrisons 2 tiles around it (40 manpower)"), "a Fort's card says what it garrisons around it")
	check.call(String(costs.get("PALISADE", "")).contains("then garrisons 1 tile around it (20 manpower)"), "a Palisade reaches one tile")
	var batch := {"won": {}}
	for again in 2:
		BattleTally.note_won(batch, 7, "Lothlenvale")
	check.call(int(batch["rewon"]) == 1 and (batch["won"] as Dictionary).size() == 1, "a town won twice is one town")
	session.free()
