class_name MarchRowsTest
extends RefCounted
## The tile menu's march, attack and Disband rows, and the attack sheet they
## open (split from march_parity_test.gd, whose fixtures it uses).


static func run(check: Callable) -> void:
	var session := MarchParityTest._session()
	MarchParityTest._block(session)
	session.player["manpower"] = 948.0
	session.tiles[MarchParityTest._at(13, 10)]["muster"] = {"ownerId": "me", "amount": 130, "mode": "HOLD", "setAt": 1.0}
	MarchParityTest._enemy(session, 14, 10)
	MarchParityTest._enemy(session, 26, 10)
	var hub := MarchParityTest._hub(session)
	hub.more.orders = hub
	hub.more.session = session
	hub.more.world = session.world
	var disband: Dictionary = hub.more._muster_rows(MarchParityTest._at(13, 10), session.tile(MarchParityTest._at(13, 10))).back()
	check.call(String(disband["detail"]) == "Returns 52 MP · pool near full" and String(disband["description"]).ends_with("so 78 is lost."), "the Disband row shows the capped refund")
	var stuck := [hub.more._row("attack", "Launch Attack", "", "act", TileActionAttack.NO_ORIGIN), hub.more._row("attack_connected_region", "Attack Connected Region (2)", "", "act", TileActionAttack.NO_ORIGIN)]
	var ids: Array = hub.more._with_marches(MarchParityTest._at(26, 10), session.tile(MarchParityTest._at(26, 10)), stuck).map(func(row: Dictionary) -> String: return row["id"])
	check.call("march_from:%d" % MarchParityTest._at(13, 10) in ids and not "attack_connected_region" in ids and not "attack" in ids, "a march replaces the rows with no bordering origin")
	hub.game = LiveGame.new()
	var actions := MarchParityTest.FixedOrigin.new()
	actions.origin = MarchParityTest._at(13, 10)
	hub.game.actions = actions
	hub.select.orders = hub
	hub.select.confirm.select = hub.select
	hub.select.confirm.session = session
	var sheet := hub.launch.single_options(MarchParityTest._at(14, 10), func() -> void: pass)
	var notes := String((sheet["note"] as Callable).call(60, "normal")).split("\n")
	check.call(String(sheet["mode"]) == "slider" and "Spends 60 MP win or lose" in notes and "Flag holds up to 150 MP from your pool" in notes, "Launch Attack has a slider and says what its flag holds")
	session.tiles[MarchParityTest._at(13, 10)]["muster"].merge({"amount": 0, "ratePerMin": 0, "awaitingOrders": {"at": 1}}, true)
	check.call(hub.launch._fill_line(MarchParityTest._at(14, 10), 60) == "Flag fills in ~1m · can be attacked while filling", "a paused flag's fill is quoted at the rate the attack resumes it at")
	hub.game.free()
	MarchParityTest._drop(hub)
