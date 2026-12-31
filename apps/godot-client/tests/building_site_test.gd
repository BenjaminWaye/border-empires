class_name BuildingSiteTest
extends RefCounted
## Where a building stands decides what it gives, against the web's figures
## (packages/shared building-site.test.ts, client-hud-v2-plot-yields.test.ts).

const TOWN := TownParityTest.TOWN


static func run(check: Callable) -> void:
	_rule(check)
	_figures(check)
	_target(check)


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
	var session := _setup({good: 4})
	session.tiles[good].merge(TownParityTest._works("FARM_PLOT"), true)
	var rows := HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), TOWN)
	check.call(rows == [["1 Farm Plot", "FOOD slots +1.5"]], "the town's list counts the ground: %s" % [rows])


## Regression 2026-12-31: Godot named the first plot itself, so the server never got to choose the best one.
static func _target(check: Callable) -> void:
	var good := TownParityTest._at(11, 11)
	var session := _setup({good: 5})
	var farm: Array = BuildCatalog.rows_for_town(session, TOWN).filter(func(row: Dictionary) -> bool: return row["id"] == "build_farm_plot")
	check.call(farm.size() == 1 and not farm[0]["disabled"] and int(farm[0]["target"]) == good, "Place puts a Farm Plot on the best open plot")
