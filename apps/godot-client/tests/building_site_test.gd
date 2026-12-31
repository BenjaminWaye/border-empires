class_name BuildingSiteTest
extends RefCounted
## Where a building stands decides what it gives, against the web's figures
## (packages/shared building-site.test.ts, client-hud-v2-plot-yields.test.ts).

const TOWN := TownParityTest.TOWN


static func run(check: Callable) -> void:
	_rule(check)
	_figures(check)
	_weapons(check)
	_reach(check)
	_target(check)
	_sweep(check)


static func _setup(ground := {}) -> LiveSession:
	var world := TownParityTest._world()
	world.site_ground.resize(world.width * world.height)
	for index: int in ground:
		world.site_ground[index] = ground[index]
	var session := TownParityTest._session()
	session.world = world
	session.tiles[TOWN]["town"].merge({"goldPerMinute": 100.0 / 1440.0, "manufactoryCount": 1, "supportCurrent": 8, "supportMax": 8, "terrainProfile": "GRASS"}, true)
	return session


static func _site(session: LiveSession) -> BuildingSite:
	return BuildingSite.new(BuildCatalogState.new(session), TOWN)


static func _rule(check: Callable) -> void:
	var good := TownParityTest._at(11, 10)
	var plain := TownParityTest._at(9, 10)
	var session := _setup({good: 1})
	check.call(is_equal_approx(_site(session).strength(good, "MANUFACTORY", {}), 1.5), "a Manufactory on ore ground is worth half more")
	check.call(is_equal_approx(_site(session).strength(plain, "MANUFACTORY", {}), 1.0), "a Manufactory on plain ground is worth one")
	session.tiles[TownParityTest._at(8, 10)] = {"resource": "TITANIUM", "terrain": "LAND"}
	check.call(is_equal_approx(_site(session).strength(plain, "MANUFACTORY", {}), 1.5), "an ore deposit beside it counts too")
	var row := {TownParityTest._at(9, 9): "MANUFACTORY", TownParityTest._at(10, 9): "MANUFACTORY", TownParityTest._at(11, 9): "MANUFACTORY", TownParityTest._at(9, 11): "FARM_PLOT"}
	check.call(is_equal_approx(_site(_setup()).totals(row)["copies"], 4.0), "neighbours of its kind give a quarter each, two at most")
	check.call(is_equal_approx(_site(_setup({good: 2})).totals({good: "TRADE_NEXUS"})["nexus"], 3.0), "a Trade Nexus by the water earns 3 coin a day")


static func _figures(check: Callable) -> void:
	var good := TownParityTest._at(11, 10)
	var plain := TownParityTest._at(9, 10)
	var site := _site(_setup({good: 5}))
	check.call(site.figure("MANUFACTORY", plain)["text"] == "+3", "plain plot: 2 coin and 10 % of the town's plain 10")
	check.call(site.figure("MANUFACTORY", good)["text"] == "+4.5", "ore plot: half more coin")
	check.call(site.figure("FARM_PLOT", good)["text"] == "+1.5" and site.figure("FARM_PLOT", plain)["text"] == "+1", "a Farm Plot gives half a slot more on grass")
	check.call(site.best("MANUFACTORY", [plain, good]) == good and site.best("CENSUS_HALL", [plain, good]) == plain, "the best plot, or the first when all are equal")
	var idle := _setup()
	idle.tiles[TOWN]["town"].merge({"goldPerMinute": 0.0, "manufactoryCount": 0}, true)
	check.call(_site(idle).figure("MANUFACTORY", plain)["text"] == "+13", "the first Manufactory starts the town's coin")
	idle.tiles[TownParityTest._at(9, 9)].merge(TownParityTest._works("MANUFACTORY", "under_construction"), true)
	check.call(_site(idle).figure("MANUFACTORY", plain)["text"] == "+4.5", "a second does not promise it again while the first goes up")
	var session := _setup({good: 4})
	session.tiles[good].merge(TownParityTest._works("FARM_PLOT"), true)
	var rows := HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN)
	check.call(rows == [["1 Farm Plot", "FOOD slots +1.5"]], "the town's list counts the ground: %s" % [rows])


## Owner rule 2026-12-31: half more on hills or beside a mountain, 15 % for each one of either kind it touches.
static func _weapons(check: Callable) -> void:
	var beside := TownParityTest._at(11, 10)
	var far := TownParityTest._at(9, 10)
	var session := _setup()
	var site := _site(session)
	check.call(site.figure("UMBRITE_WEAPONS_FACTORY", far)["text"] == "+3%", "an Umbrite Weapons Factory on plain ground adds 3 % attack")
	session.world.hills[far] = 1
	check.call(is_equal_approx(site.strength(far, "UMBRITE_WEAPONS_FACTORY", {}), 1.5), "half more on hills")
	session.world.hills[far] = 0
	session.world.terrain[TownParityTest._at(12, 10)] = WorldData.TERRAIN_MOUNTAIN
	check.call(site.figure("TITANIUM_WEAPONS_FACTORY", beside)["text"] == "+4.5%", "half more defense beside a mountain: %s" % [site.figure("TITANIUM_WEAPONS_FACTORY", beside)])
	session.world.terrain[TownParityTest._at(12, 10)] = WorldData.TERRAIN_LAND
	var row := {TownParityTest._at(9, 9): "UMBRITE_WEAPONS_FACTORY", TownParityTest._at(10, 9): "TITANIUM_WEAPONS_FACTORY", TownParityTest._at(11, 9): "UMBRITE_WEAPONS_FACTORY", TownParityTest._at(10, 11): "UMBRITE_WEAPONS_FACTORY"}
	check.call(is_equal_approx(site.strength(TownParityTest._at(10, 9), "TITANIUM_WEAPONS_FACTORY", row), 1.3) and is_equal_approx(site.strength(TownParityTest._at(10, 11), "UMBRITE_WEAPONS_FACTORY", row), 1.0), "15 % for each beside it, none for one across the town")
	check.call(site.figure("ANCILLARY_DEPOT", far, "build_ancillary_depot")["text"] == "+600", "a Depot shows its manpower on every plot")
	check.call(site.figure("CLEARING_HOUSE", far, "build_clearing_house").is_empty(), "one whose worth hangs on other buildings shows none")


## Owner rule 2026-12-31: Hydroworks and Ministry Hall go on town plots, one each, and reach 20 tiles.
static func _reach(check: Callable) -> void:
	var west := TownParityTest._at(9, 10)
	var east := TownParityTest._at(11, 10)
	var session := _setup()
	session.world.height = 120  # 40 tiles tall wraps round within 20
	for layer: String in ["terrain", "biome", "region", "shade", "hills", "resource", "site_ground"]:
		var bytes: PackedByteArray = session.world.get(layer)
		bytes.resize(TownParityTest.W * 120)
		session.world.set(layer, bytes)
	session.player["techIds"] = (session.player["techIds"] as Array) + ["irrigation", "civil-service"]
	for spot: Array in [[TownParityTest._at(11, 30), "HYDROGARDEN"], [TownParityTest._at(11, 31), "HYDROGARDEN_PLOT"]]:
		session.tiles[spot[0]] = TownParityTest._mine(TownParityTest._works(spot[1]))
		LiveTileBooks.take(session, spot[0], session.tiles[spot[0]], true)
	var low := TownParityTest._at(10, 11)
	var site := _site(session)
	check.call(site.figure("HYDROWORKS", low)["text"] == "+4" and site.figure("HYDROWORKS", low)["line"] == "+4 food · 2 Hydrogardens in reach", "a Hydroworks gives 2 FOOD for each Hydrogarden within 20 tiles")
	check.call(site.figure("HYDROWORKS", west)["text"] == "+2" and site.best("HYDROWORKS", [west, east, low]) == low, "the plot that reaches most is best")
	check.call(BuildCatalog.rows_for_tile(session, TownParityTest._at(11, 30)).all(func(row: Dictionary) -> bool: return row["id"] != "build_hydroworks"), "not on land outside a town")
	session.tiles[west] = TownParityTest._mine(TownParityTest._works("HYDROWORKS"))
	LiveTileBooks.take(session, west, session.tiles[west], true)
	var second: Array = BuildCatalog.rows_for_town(session, TOWN).filter(func(row: Dictionary) -> bool: return row["id"] == "build_hydroworks")
	check.call(second.size() == 1 and second[0]["disabled"] and second[0]["reason"] == "Nearby town already has Hydroworks", "one Hydroworks a town: %s" % [second])
	check.call(_site(session).figure("HYDROWORKS", low)["text"] == "+2", "a garden the first reaches is not counted again")
	check.call(_site(session).figure("MINISTRY_HALL", low)["line"] == "No City or bigger in reach", "a Town saves no FOOD")
	session.tiles[TOWN]["town"]["populationTier"] = "GREAT_CITY"
	check.call(_site(session).figure("MINISTRY_HALL", low)["line"] == "+2 food · 1 town in reach", "a Great City needs 2 FOOD less")


## Regression 2026-12-31: Godot named the first plot itself, so the server never got to choose the best one.
static func _target(check: Callable) -> void:
	var good := TownParityTest._at(11, 11)
	var session := _setup({good: 5})
	var farm: Array = BuildCatalog.rows_for_town(session, TOWN).filter(func(row: Dictionary) -> bool: return row["id"] == "build_farm_plot")
	check.call(farm.size() == 1 and not farm[0]["disabled"] and int(farm[0]["target"]) == good, "Place puts a Farm Plot on the best open plot")


## Regression 2026-12-31 (fast playtest runs 16 and 17): the bought Survey Sweep was never found.
static func _sweep(check: Callable) -> void:
	var session := _setup()
	var tower := TownParityTest._at(12, 10)
	session.tiles[tower] = TownParityTest._mine({"observatory": {"ownerId": TownParityTest.ME, "status": "active"}})
	check.call(HudScreenManifestData.sweep_tower(session, Vector2(10, 10)) == -1, "no sweep before Augury Office")
	session.player["techIds"] = (session.player.get("techIds", []) as Array) + ["beacon-towers"]
	check.call(HudScreenManifestData.sweep_tower(session, Vector2(10, 10)) == tower, "Augury Office leads to your Aether Tower")


class FlatWorld extends WorldData:
	func height_at(_wx: float, _wz: float, _with_rock := true) -> float:
		return 0.0


class FakeHud extends Control:
	var blockers: Array = []
	var said: Array = []

	func toast(text: String, _title := "", _kind := "") -> void:
		said.append(text)


class FakeRig extends Node3D:
	var camera := Camera3D.new()
	var flown := []

	func fly_to(at: Vector3, _extent: float) -> void:
		flown.append(at)


class FakeHost extends Node:
	var hud := FakeHud.new()
	var rig := FakeRig.new()


## Place steps aside for the map, a tap moves the choice, and each build frames the next best plot.
static func run_live(tree: SceneTree, check: Callable) -> void:
	var good := TownParityTest._at(11, 10)
	var plain := TownParityTest._at(9, 10)
	var session := _setup({good: 4})
	var world := FlatWorld.new()
	for part: String in ["width", "height", "terrain", "biome", "region", "shade", "hills", "resource", "site_ground"]:
		world.set(part, session.world.get(part))
	session.world = world
	await tree.process_frame
	session.player["manpower"] = 50000
	var host := FakeHost.new()
	tree.root.add_child(session)
	tree.root.add_child(host)
	host.add_child(host.rig)
	host.rig.add_child(host.rig.camera)
	host.add_child(host.hud)
	host.rig.camera.position = Vector3(10, 20, 20)
	host.rig.camera.look_at(Vector3(10, 0, 10))
	var game := LiveGame.new()
	game.host = host
	game.session = session
	game.world = world
	var screens := HudScreens.new()
	host.hud.add_child(screens)
	screens.setup(session, null)
	screens.game = game
	var row: Dictionary = BuildCatalog.rows_for_town(session, TOWN).filter(func(r: Dictionary) -> bool: return r["id"] == "build_farm_plot")[0]
	check.call(not TownPlotPick.begin(screens, TOWN, {"id": "build_census_hall", "structure": "CENSUS_HALL"}), "a building without a figure needs no pick")
	check.call(TownPlotPick.begin(screens, TOWN, row), "a Farm Plot is placed on the map")
	var pick := game.orders.select.plot_pick
	for i in 3:
		await tree.process_frame
	check.call(pick != null and pick.chosen == good and pick.effect_text() == "+1.5 food · halves add up", "the best plot is framed with what it gives")
	check.call(pick._pills.size() == pick._plots.size() and pick._plots.size() == 8, "every open plot has its figure")
	var spot := host.rig.camera.unproject_position(Vector3(good % world.width + 0.5, world.height_at(11.5, 10.5), 10.5))
	check.call((pick._pills[good] as Control).get_global_rect().has_point(spot), "the figure sits on its own plot")
	check.call(pick.tap(plain) and pick.chosen == plain and pick.effect_text() == "+1 food", "a tap moves the choice")
	pick.tap(good)
	pick.confirm()
	check.call(pick.built == 1 and good not in pick._plots and pick.effect_text() == "+1.5 food · halves add up", "the next plot counts the farm just ordered beside it: %s" % pick.effect_text())
	session.tiles_changed.emit(PackedInt32Array([plain]))
	await tree.process_frame
	check.call(good not in pick._plots, "an ordered plot is not offered again before the server shows it")
	pick.stop(false)
	check.call(game.orders.select.plot_pick == null, "Done gives the map its taps back")
	await tree.process_frame
	check.call(host.hud.blockers.is_empty() or not host.hud.blockers.any(func(c: Variant) -> bool: return is_instance_valid(c) and (c as Node).get_parent() is TownPlotPick), "and leaves nothing over the map")
	host.free()
	game.free()
	session.free()
