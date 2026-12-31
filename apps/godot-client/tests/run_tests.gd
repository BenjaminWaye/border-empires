extends SceneTree
## Headless test runner: godot --headless --path apps/godot-client -s tests/run_tests.gd
## Exits non-zero when any check fails.

var _failures := 0
var _checks := 0


func _initialize() -> void:
	var world := WorldData.load_from("res://data/world.json", "res://data/world.bin.gz")
	_test_world(world)
	_test_territory(world)
	_test_demo_sim(world)
	await _test_camera_picking(world)
	_test_models()
	RockChunksTest.run(world, _check)
	ForestLayersTest.run(_check)
	WorldWrapTest.run(world, _check)
	WorldShoreTest.run(world, _check)
	RefineryRulesTest.run(_check)
	MarchOddsTest.run(_check)
	MarchOddsTest.run_reach(world, _check)
	MarchParityTest.run(_check)
	MarchPathTest.run(_check)
	MarchRowsTest.run(_check)
	MarchApprovalTest.run(_check)
	SurveySweepTest.run(_check)
	ManifestTreeNameTest.run(_check)
	ChargeCardTapTest.run(_check)
	MarchLateResultTest.run(_check)
	preload("res://tests/region_attack_test.gd").run(_check)
	preload("res://tests/manifest_scroll_test.gd").run(_check)
	preload("res://tests/attack_sheet_notes_test.gd").run(_check)
	GoalsInAheadTest.run(_check)
	FlagMenuTest.run(_check)
	TownParityTest.run(_check)
	BuildingSiteTest.run(_check)
	BeaconSiteTest.run(_check)
	HudDoneTest.run(_check)
	preload("res://tests/scout_report_test.gd").run(_check)
	preload("res://tests/away_land_test.gd").run(_check)
	preload("res://tests/chronicle_figures_test.gd").run(_check)
	preload("res://tests/landmark_tap_test.gd").run(_check)
	preload("res://tests/win_loss_moments_test.gd").run(_check)
	preload("res://tests/charge_found_test.gd").run(world, _check)
	SocialParityTest.run(_check)
	GuideShownSpotTest.run(_check)
	preload("res://tests/worldbreaker_shot_test.gd").run(_check)
	preload("res://tests/worldbreaker_gun_test.gd").run(_check)  # the gun kicks and the shell leaves its barrel (owner, 2026-12-26)
	await SocialParityTest.run_live(self, _check)
	await GoalsInAheadTest.run_live(self, _check)
	await HudDoneTest.run_live(self, _check)
	await TownParityTest.run_live(self, _check)
	await BuildingSiteTest.run_live(self, _check)
	await preload("res://tests/waystation_card_test.gd").run_live(self, _check)
	print("%d checks, %d failures" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(condition: bool, message: String) -> void:
	_checks += 1
	if not condition:
		_failures += 1
		printerr("FAIL: %s" % message)


func _test_world(world: WorldData) -> void:
	var size := world.width * world.height
	_check(world.width == 640 and world.height == 320, "world is the production 640x320 size")
	for layer: PackedByteArray in [world.terrain, world.biome, world.region, world.shade, world.hills, world.resource]:
		_check(layer.size() == size, "every layer covers the whole world")
	_check(world.towns.size() > 50, "towns were exported")
	var towns_on_land := true
	for town in world.towns:
		towns_on_land = towns_on_land and world.is_land(town)
	_check(towns_on_land, "every town sits on land")
	var signs_ok := true
	for index in size:
		var land := world.terrain[index] == WorldData.TERRAIN_LAND or world.terrain[index] == WorldData.TERRAIN_MOUNTAIN
		signs_ok = signs_ok and (world.heights[index] > 0.0) == land
	_check(signs_ok, "land is above sea level and sea below it")
	var town := world.towns[0]
	var town_x := town % world.width + 0.5
	var town_z := town / world.width + 0.5
	_check(is_equal_approx(world.base_height(town_x, town_z), world.heights[town]), "base_height at a tile centre returns that tile's height")
	# Relief must never sink land under water or lift sea above it at tile centres.
	var relief_ok := true
	var highest := 0.0
	for index in range(0, size, 7):
		var surface := world.height_at(index % world.width + 0.5, index / world.width + 0.5)
		highest = maxf(highest, surface)
		relief_ok = relief_ok and (surface > 0.0) == (world.heights[index] > 0.0)
	_check(relief_ok, "noise relief keeps land above and sea below sea level")
	_check(highest > 2.0 and highest < 4.5, "mountains rise well above the plains (peak %.2f)" % highest)
	_check(world.relief(0.25, 0.75) >= 0.0 and world.relief(-3.25, 7.75) <= 1.0, "relief noise wraps and stays in range")
	_check(is_equal_approx(world.relief(0.3, 0.6), world.relief(1.3, -0.4)), "relief noise is periodic")
	_check(world.describe(town)["town"] == true, "describe reports a town")
	_check(not world.is_forest(town) or world.hills[town] == 0, "forest and hills are exclusive")


func _test_territory(world: WorldData) -> void:
	var territory := Territory.new()
	territory.setup(world, 8)
	_check(territory.empire_count() == 8, "requested empire count is created")
	var counted := PackedInt32Array()
	counted.resize(9)
	for owner in territory.owners:
		counted[owner] += 1
	for empire in range(1, 9):
		_check(counted[empire] == territory.tile_counts[empire] and counted[empire] > 0, "tile count matches owned tiles for empire %d" % empire)
	var capital := territory.capitals[Territory.PLAYER]
	_check(territory.owners[capital] == Territory.PLAYER, "player owns its capital")
	_check(not territory.can_claim(capital, Territory.PLAYER), "cannot claim a tile you already own")
	# Far corner tile is polar mountain or sea and nowhere near the player.
	_check(not territory.can_claim(0, Territory.PLAYER), "cannot claim a non-adjacent tile")
	var sea := -1
	var target := -1
	for index in world.width * world.height:
		if territory.owners[index] != Territory.PLAYER:
			continue
		for offset in Territory.NEIGHBORS:
			var neighbor := index + offset.x + offset.y * world.width
			if territory.owners[neighbor] == Territory.PLAYER:
				continue
			if world.is_land(neighbor):
				target = neighbor
			else:
				sea = neighbor
	if sea >= 0:
		_check(not territory.can_claim(sea, Territory.PLAYER), "cannot claim adjacent water or mountain")
	_check(target >= 0 and territory.can_claim(target, Territory.PLAYER), "can claim adjacent land")
	var before := territory.tile_counts[Territory.PLAYER]
	var previous_owner := territory.owners[target]
	var previous_count := territory.tile_counts[previous_owner]
	_check(territory.claim(target, Territory.PLAYER), "claim succeeds on adjacent land")
	_check(territory.tile_counts[Territory.PLAYER] == before + 1, "claim adds one tile")
	if previous_owner != 0:
		_check(territory.tile_counts[previous_owner] == previous_count - 1, "claim removes the tile from its previous owner")
	var pixel := territory.image.get_pixel(target % world.width, target / world.width)
	var key := roundi(pixel.a * 255.0)
	_check(key % Territory.GARRISON_FLAG == Territory.PLAYER, "owner texture encodes the empire id in alpha")
	_check((key >= Territory.GARRISON_FLAG) == territory.is_garrisoned(target, Territory.PLAYER), "owner texture flags garrisoned tiles")
	var seat := territory.capitals[Territory.PLAYER]
	_check(territory.is_garrisoned(seat, Territory.PLAYER), "the capital tile is garrisoned")
	_check(not territory.is_garrisoned(seat + Territory.GARRISON_RADIUS + 1, Territory.PLAYER), "tiles beyond the garrison radius are not garrisoned")


func _test_demo_sim(world: WorldData) -> void:
	var territory := Territory.new()
	territory.setup(world, 10)
	var player_before := territory.tile_counts[Territory.PLAYER]
	for step in 300:
		territory.demo_step(3)
	var only_land := true
	var total := 0
	for index in world.width * world.height:
		if territory.owners[index] != 0:
			total += 1
			only_land = only_land and world.is_land(index)
	_check(only_land, "demo expansion only ever claims land")
	var sum := 0
	for empire in range(1, 11):
		sum += territory.tile_counts[empire]
	_check(sum == total, "tile counts stay consistent through the sim")
	_check(territory.tile_counts[2] > 9, "AI empires expand")
	_check(territory.tile_counts[Territory.PLAYER] <= player_before, "the player empire is not auto-played")


func _test_camera_picking(world: WorldData) -> void:
	await process_frame
	var rig := StrategyCamera.new()
	root.add_child(rig)
	var tile := Vector2i(-1, -1)
	for town in world.towns:
		if world.hills[town] == 0:
			tile = Vector2i(town % world.width, town / world.width)
			break
	rig.setup(world, tile)
	await process_frame
	# Screen points are in the stretched viewport's coordinates, as input events are.
	var centre := root.get_visible_rect().size * 0.5
	_check(rig.tile_at(centre) == tile, "the tile under the screen centre is the camera focus tile")
	var ground := rig.ground_point(centre)
	_check(ground.distance_to(rig.focus) < 0.05, "ground_point under the screen centre is the focus")
	rig._zoom(0.5, centre)
	_check(is_equal_approx(rig._goal_distance, 21.0), "zoom halves the distance")
	rig._zoom(0.0001, centre)
	_check(is_equal_approx(rig._goal_distance, StrategyCamera.MIN_DISTANCE), "zoom is clamped at the minimum")
	rig.queue_free()


func _test_models() -> void:
	var library := ModelLibrary.new()
	if not library.has("town-city"):
		print("models not exported; skipping model checks (run tools/export-models.mts)")
		return
	var manifest: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://models/manifest.json"))
	_check(manifest.size() >= 100, "the manifest lists the production model set")
	var all_load := true
	for model: String in manifest:
		all_load = all_load and not library.parts(model).is_empty()
	_check(all_load, "every exported model loads with at least one mesh")
	for model: String in ["town-city", "forest-temperate-0", "dock", "structure-fort"]:
		var size: Array = manifest[model]["size"]
		_check(float(size[0]) <= 1.1 and float(size[2]) <= 1.1, "%s fits a single tile" % model)
