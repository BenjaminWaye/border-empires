class_name Showcase
extends Node
## Scripted camera shots saved as PNGs, for review without a device. Also the
## smoke test that the whole scene renders: it exercises selection and a claim.

const WARMUP_SIM_STEPS := 2600


func run(main: Node3D, directory: String) -> void:
	DirAccess.make_dir_recursive_absolute(directory)
	var world: WorldData = main.world
	var territory: Territory = main.territory
	for step in WARMUP_SIM_STEPS:
		territory.demo_step(3, true)
	main._sim_paused = true
	await _settle(40)
	var capital := territory.capitals[Territory.PLAYER]
	var home := Vector3(capital % world.width + 0.5, 0, capital / world.width + 0.5)
	var town := world.towns[0]
	for candidate in world.towns:
		if territory.owners[candidate] != 0 and world.biome[candidate] in [0, 8, 9]:
			town = candidate
			break
	var town_at := Vector3(town % world.width + 0.5, 0, town / world.width + 0.5)
	var shots := [
		["01-empire", home, 46.0, 0.35],
		["02-close", town_at, 11.0, -0.5],
		["03-region", home, 130.0, 0.0],
		["06-capital", home, 12.0, 0.6],
		["07-meadow", _first_forest(world) + Vector3(-3, 0, 2), 7.5, 2.2],
		["08-mountains", _mountain_view(world), 30.0, 0.9],
		["05-forest", _first_forest(world), 16.0, 0.8],
		["04-world", Vector3(world.width * 0.5, 0, world.height * 0.5), 320.0, 0.0],
	]
	# --shots=02-close,06-capital renders only the named shots.
	var wanted := String(main._args.get("shots", "")).split(",", false)
	for shot: Array in shots:
		if not wanted.is_empty() and not wanted.has(shot[0]):
			continue
		main.rig.jump_to(shot[1], shot[2], shot[3])
		if shot[0] == "02-close":
			main._select_tile(Vector2i(town % world.width, town / world.width))
		if main._args.has("grass"):
			main.grass.fill(shot[1], shot[2])
		await _settle(12)
		get_viewport().get_texture().get_image().save_png("%s/%s.png" % [directory, shot[0]])
		print("saved %s" % shot[0])
	get_tree().quit()


func _settle(frames: int) -> void:
	for frame in frames:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw


func _first_forest(world: WorldData) -> Vector3:
	for index in range(world.width * world.height / 2, world.width * world.height):
		if world.is_forest(index) and world.is_forest(index + 1) and world.is_forest(index + world.width) and world.terrain[index + 3] == WorldData.TERRAIN_MOUNTAIN:
			return Vector3(index % world.width + 0.5, 0, index / world.width + 0.5)
	return Vector3(world.width * 0.5, 0, world.height * 0.5)


func _mountain_view(world: WorldData) -> Vector3:
	for index in range(world.width * world.height / 3, world.width * world.height):
		var x := index % world.width
		if x < 8 or x > world.width - 8:
			continue
		var count := 0
		for offset in range(-3, 4):
			if world.terrain[index + offset] == WorldData.TERRAIN_MOUNTAIN and world.terrain[index + offset + world.width] == WorldData.TERRAIN_MOUNTAIN:
				count += 1
		if count >= 6 and world.is_land(index + world.width * 4):
			return Vector3(x + 0.5, 0, index / world.width + 3.5)
	return Vector3(world.width * 0.5, 0, world.height * 0.5)
