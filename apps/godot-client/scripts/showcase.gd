class_name Showcase
extends Node
## Scripted camera shots saved as PNGs, for review without a device. Also the
## smoke test that the whole scene renders: it exercises selection and a claim.

const WARMUP_SIM_STEPS := 2600


func run(main: Node3D, directory: String) -> void:
	DirAccess.make_dir_recursive_absolute(directory)
	var world: WorldData = main.world
	var territory: Territory = main.territory
	if not main._args.has("diorama"):
		for step in WARMUP_SIM_STEPS:
			territory.demo_step(3, true)
	main._sim_paused = true
	await _settle(40)
	var capital := territory.capitals[main.view_empire()]
	var home := Vector3(capital % world.width + 0.5, 0, capital / world.width + 0.5)
	var town := world.towns[0]
	for candidate in world.towns:
		if territory.owners[candidate] != 0 and world.biome[candidate] in [0, 8, 9]:
			town = candidate
			break
	var town_at := Vector3(town % world.width + 0.5, 0, town / world.width + 0.5)
	var shots := [
		["01-empire", home + Vector3(6.0, 0, 4.0), 36.0, 0.35],
		["02-close", town_at, 11.0, -0.5],
		["03-region", home, 130.0, 0.0],
		["12-hills", home + Vector3(-2.0, 0, 3.5), 9.0, 0.4],
		["13-hills-wide", home + Vector3(8.0, 0, 6.0), 22.0, 0.4],
		["06-capital", home + Vector3(1.0, 0, 0.5), 14.0, 0.6],
		["07-meadow", _first_forest(world) + Vector3(-3, 0, 2), 7.5, 2.2],
		["08-mountains", _reference_view(world, main) + Vector3(1.0, 0, -1.5), 17.0, 0.2],
		["11-rock-close", _reference_view(world, main) + Vector3(0.0, 0, -3.6), 7.0, 0.2],
		["05-forest", _first_forest(world), 16.0, 0.8],
		["09-reference", _reference_view(world, main) + Vector3(-5.0, 0, 1.0), 26.0, 0.25],
		["10-storm", _storm_edge(world, main), 26.0, 0.3],
		["04-world", Vector3(world.width * 0.5, 0, world.height * 0.5), 320.0, 0.0],
	]
	# --survey: mountains around the capital from both sides and several
	# zooms, to catch faults the fixed shots miss.
	if main._args.has("survey"):
		shots = [["s0-far", home, 70.0, 0.3], ["s0-mid", home, 40.0, 0.3]]
		var picked: Array[Vector3] = []
		for radius in range(2, 46):
			for dy in range(-radius, radius + 1):
				for dx in range(-radius, radius + 1):
					if maxi(absi(dx), absi(dy)) != radius or picked.size() >= 6:
						continue
					var x := capital % world.width + dx
					var y := capital / world.width + dy
					if x < 2 or y < 2 or x >= world.width - 2 or y >= world.height - 2 or world.terrain[y * world.width + x] != WorldData.TERRAIN_MOUNTAIN:
						continue
					var at := Vector3(x + 0.5, 0, y + 0.5)
					var apart := true
					for other in picked:
						if other.distance_to(at) < 9.0:
							apart = false
					if apart:
						picked.append(at)
		for i in picked.size():
			shots.append(["s%d-near" % (i + 1), picked[i], 11.0, 0.3])
			shots.append(["s%d-back" % (i + 1), picked[i], 11.0, 3.4])
			shots.append(["s%d-wide" % (i + 1), picked[i], 26.0, 1.6])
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


## The key-art view: explored grass with forest beside a mountain range.
func _reference_view(world: WorldData, main: Node3D) -> Vector3:
	var best := -1
	var best_score := 0
	for index in world.width * world.height:
		if main.fog == null or not main.fog.is_explored(index) or world.terrain[index] != WorldData.TERRAIN_MOUNTAIN:
			continue
		var x := index % world.width
		var y := index / world.width
		var score := 0
		for dy in range(-4, 7):
			for dx in range(-5, 6):
				if not world.in_bounds(x + dx, y + dy):
					continue
				var near := world.index_of(x + dx, y + dy)
				if not main.fog.is_explored(near):
					continue
				if world.terrain[near] == WorldData.TERRAIN_MOUNTAIN and dy < 1:
					score += 2
				elif world.is_forest(near):
					score += 2
				elif world.is_land(near) and world.biome[near] in [0, 8, 9] and dy > 0:
					score += 1
				if main.territory.owners[near] == main.view_empire() and dy > 0:
					score += 1
		if score > best_score:
			best_score = score
			best = index
	print("reference view score %d" % best_score)
	if best < 0:
		return Vector3(world.width * 0.5, 0, world.height * 0.5)
	return Vector3(best % world.width + 0.5, 0, best / world.width + 3.0)


## Where explored land meets the storm, east of the capital.
func _storm_edge(world: WorldData, main: Node3D) -> Vector3:
	var capital: int = main.territory.capitals[main.view_empire()]
	var y := capital / world.width
	for x in range(capital % world.width, world.width):
		if main.fog != null and not main.fog.is_explored(world.index_of(x, y)):
			return Vector3(x - 4.5, 0, y + 0.5)
	return Vector3(capital % world.width + 0.5, 0, y + 0.5)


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
