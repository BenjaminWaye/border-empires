class_name RockChunks
extends Node3D
## The carved rock of a whole world, streamed in round the camera from baked
## chunks (scripts/rock_chunk_store.gd): only chunks in view that hold explored
## mountain tiles are loaded, at a level of detail set by the camera's height;
## files are read, unpacked and meshed on worker threads (scripts/
## rock_chunk_build.gd), one finished chunk is put on screen per frame, and
## chunks out of view are freed. Painted by shaders/rock_massif.gdshader, the
## same as the demo world's single bake (scripts/rock_massif.gd).
##
## Test flags: --rock-level=<n> pins the level of detail; --rock-lod=<d> is the
## camera distance up to which the finest level is drawn (doubling per level);
## --rock-cam=<x>,<z>,<distance>[,<yaw>] puts the camera over a tile.

const PLAN_SECONDS := 0.2
const MAX_JOBS := 3
const MAX_DOWNLOADS := 4
## Tiles past the edge of the view that still count as in view (rock is tall).
const VIEW_PAD := 5.0
const RETRY_MSEC := 20000
const LOD_DISTANCE := 48.0
const LOD_DISTANCE_MOBILE := 30.0

static var current: RockChunks

var host: Node
var world: WorldData
var store: RockChunkStore
var fog: FogOfWar
var pinned_level := -1
var lod_distance := LOD_DISTANCE
var _shader: Shader
var _scan: Texture2D
## Vector3i(level, cx, cz) -> { node, material, triangles }.
var _chunks := {}
## Vector3i -> request (see RockChunkBuild.run), with "task".
var _jobs := {}
var _downloads := {}
var _failed := {}
## Chunks whose explored tiles changed since their mesh was built.
var _stale := {}
## Per level: Vector2i chunk -> explored tiles that can hold rock.
var _explored: Array[Dictionary] = []
var _counted := PackedByteArray()
var _shown_level := -1
var _clock := 0.0
var _slowest_frame := 0.0
var _build_msec := 0.0
var _built := 0
var _reported := ""
var _camera_at := PackedFloat64Array()
var _warm := ShaderMaterial.new()


## Called by the scene builder once the world has a rock store.
static func spawn(main: Node, args: Dictionary) -> void:
	var chunks := RockChunks.new()
	main.add_child(chunks)
	chunks.host = main
	chunks.world = main.world
	chunks.store = main.world.rock_store
	chunks.fog = main.fog
	chunks.pinned_level = int(args.get("rock-level", "-1"))
	var mobile := OS.has_feature("mobile") or RenderingServer.get_current_rendering_method() != "forward_plus"
	chunks.lod_distance = float(args.get("rock-lod", str(LOD_DISTANCE_MOBILE if mobile else LOD_DISTANCE)))
	chunks._shader = load("res://shaders/rock_massif.gdshader")
	chunks._scan = Terrain._scan("rock_diff")
	# First use of the shader costs a few ms: pay it while the scene is built.
	chunks._warm.shader = chunks._shader
	chunks._warm.set_shader_parameter("scan_tex", chunks._scan)
	for level in chunks.store.levels:
		chunks._explored.append({})
	chunks._counted.resize(chunks.world.width * chunks.world.height)
	var seen := PackedInt32Array()
	for index in chunks.store.rock_tiles.size():
		if chunks.store.rock_tiles[index] == 1 and (chunks.fog == null or chunks.fog.is_explored(index)):
			seen.append(index)
	chunks.reveal(seen)
	if args.has("rock-cam"):
		chunks._camera_at = String(args["rock-cam"]).split_floats(",")
	current = chunks


func _exit_tree() -> void:
	for key: Vector3i in _jobs:
		WorkerThreadPool.wait_for_task_completion(_jobs[key]["task"])
	if current == self:
		current = null


## Tiles the storm has cleared from: their rock may now be drawn.
func reveal(indices: PackedInt32Array) -> void:
	for index in indices:
		if store.rock_tiles[index] == 0 or _counted[index] == 1:
			continue
		_counted[index] = 1
		var x := index % world.width
		var y := index / world.width
		for level in store.levels:
			var size := store.chunk_tiles << level
			var at := Vector2i(x / size, y / size)
			_explored[level][at] = int(_explored[level].get(at, 0)) + 1
			var key := Vector3i(level, at.x, at.y)
			if _chunks.has(key) or _jobs.has(key):
				_stale[key] = true


func _process(delta: float) -> void:
	_finish_one()
	_clock -= delta
	if _clock <= 0.0 and host.rig != null:
		_clock = PLAN_SECONDS
		if _camera_at.size() >= 3:
			host.rig.jump_to(Vector3(_camera_at[0], 0.0, _camera_at[1]), _camera_at[2], _camera_at[3] if _camera_at.size() > 3 else host.rig.yaw)
			_camera_at.clear()
		_plan()


## The level of detail for a camera distance: the finest up to lod_distance,
## one level coarser each time the distance doubles.
func level_for(distance: float) -> int:
	if pinned_level >= 0:
		return mini(pinned_level, store.levels - 1)
	var scaled := distance * 900.0 / maxf(1.0, get_viewport().get_visible_rect().size.y)
	return clampi(ceili(log(maxf(scaled, 1.0) / lod_distance) / log(2.0)), 0, store.levels - 1)


## The ground in view, in tiles: where the screen's corners meet the ground.
func _view() -> Rect2:
	var camera: Camera3D = host.rig.camera
	var screen := get_viewport().get_visible_rect().size
	var view := Rect2(host.rig.focus.x, host.rig.focus.z, 0.0, 0.0)
	for corner: Vector2 in [Vector2.ZERO, Vector2(screen.x, 0.0), Vector2(0.0, screen.y), screen]:
		var from := camera.project_ray_origin(corner)
		var along := camera.project_ray_normal(corner)
		var reach := minf(from.y / maxf(-along.y, 0.05), camera.far)
		view = view.expand(Vector2(from.x + along.x * reach, from.z + along.z * reach))
	return view.grow(VIEW_PAD)


func _plan() -> void:
	var target := level_for(host.rig.distance)
	var size := store.chunk_tiles << target
	var view := _view()
	var wanted := {}
	var missing: Array[Vector3i] = []
	var ready := true
	var now := Time.get_ticks_msec()
	for cz in range(floori(view.position.y / size), floori(view.end.y / size) + 1):
		for cx in range(floori(view.position.x / size), floori(view.end.x / size) + 1):
			# The world wraps: chunks past a seam are the far side's (WorldWrap draws them there).
			var at := Vector2i(posmod(cx, ceili(float(world.width) / size)), posmod(cz, ceili(float(world.height) / size)))
			if not store.chunks[target].has(at) or int(_explored[target].get(at, 0)) == 0:
				continue
			var key := Vector3i(target, at.x, at.y)
			wanted[key] = true
			if _chunks.has(key):
				continue
			if _failed.has(key) and now - int(_failed[key]) < RETRY_MSEC:
				continue
			ready = false
			if not _jobs.has(key) and not _downloads.has(key):
				missing.append(key)
	# A new level takes over only once it covers the view, so the rock never
	# blinks out while the camera pulls back or closes in.
	if _shown_level != target and (ready or not _showing_any()):
		_shown_level = target
		for key: Vector3i in _chunks:
			if _chunks[key]["node"] != null:
				_chunks[key]["node"].visible = key.x == target
	for key: Vector3i in _chunks.keys():
		var span := store.chunk_tiles << key.x
		var gone: bool = key.x != _shown_level if key.x != target else not wanted.has(key) and not WorldWrap.overlaps(view.grow(span * 0.5), Rect2(key.y * span, key.z * span, span, span), Vector2(world.width, world.height))
		if gone and not _jobs.has(key):
			_drop(key)
	for key: Vector3i in _stale.keys():
		if _jobs.has(key):
			continue
		if not _chunks.has(key):
			_stale.erase(key)
		elif _jobs.size() < MAX_JOBS:
			_stale.erase(key)
			_start(key, false)
	var focus := Vector2(host.rig.focus.x, host.rig.focus.z)
	missing.sort_custom(func(a: Vector3i, b: Vector3i) -> bool:
		return (Vector2(a.y + 0.5, a.z + 0.5) * size).distance_squared_to(focus) < (Vector2(b.y + 0.5, b.z + 0.5) * size).distance_squared_to(focus))
	for key in missing:
		if FileAccess.file_exists(store.chunk_file(key.x, Vector2i(key.y, key.z))):
			if _jobs.size() < MAX_JOBS:
				_start(key, true)
		elif store.url != "" and _downloads.size() < MAX_DOWNLOADS:
			_download(key)
		elif store.url == "":
			_failed[key] = now
	_report()


## For scripted screenshots: true while the view is still being filled in.
func busy() -> bool:
	_plan()
	return not _jobs.is_empty() or not _downloads.is_empty() or not _stale.is_empty() or _shown_level != level_for(host.rig.distance)


func _showing_any() -> bool:
	for key: Vector3i in _chunks:
		if key.x == _shown_level:
			return true
	return false


func _start(key: Vector3i, textures: bool) -> void:
	var size := store.chunk_tiles << key.x
	var origin := Vector2i(key.y, key.z) * size
	var flags := PackedByteArray()
	flags.resize(size * size)
	for tz in range(maxi(origin.y, 0), mini(origin.y + size, world.height)):
		for tx in range(maxi(origin.x, 0), mini(origin.x + size, world.width)):
			var index := tz * world.width + tx
			if store.rock_tiles[index] == 1 and (fog == null or fog.is_explored(index)):
				flags[(tz - origin.y) * size + tx - origin.x] = 1
	var request := {"path": store.chunk_file(key.x, Vector2i(key.y, key.z)), "world": world, "height_scale": store.height_scale, "size": size, "origin": origin, "flags": flags, "textures": textures}
	request["task"] = WorkerThreadPool.add_task(RockChunkBuild.run.bind(request), false, "rock chunk")
	_jobs[key] = request


## Puts at most one finished chunk on screen per frame: the mesh and maps were
## made on a worker thread, so this only adds a node.
func _finish_one() -> void:
	for key: Vector3i in _jobs:
		var request: Dictionary = _jobs[key]
		if not WorkerThreadPool.is_task_completed(request["task"]):
			continue
		var started := Time.get_ticks_usec()
		WorkerThreadPool.wait_for_task_completion(request["task"])
		_jobs.erase(key)
		var result: Dictionary = request["result"]
		if not result["ok"]:
			_failed[key] = Time.get_ticks_msec()
			return
		var chunk: Dictionary = _chunks.get(key, {})
		if request["textures"]:
			var material := ShaderMaterial.new()
			material.shader = _shader
			material.set_shader_parameter("shape_tex", result["shape"])
			material.set_shader_parameter("tone_tex", result["tone"])
			material.set_shader_parameter("scan_tex", _scan)
			material.set_shader_parameter("rock_origin", result["origin"])
			material.set_shader_parameter("rock_size", result["size"])
			material.set_shader_parameter("rock_scale", WorldData.ROCK_SCALE)
			material.set_shader_parameter("sun_direction", host.sun.global_transform.basis.z)
			chunk = {"node": null, "material": material, "triangles": 0}
			_chunks[key] = chunk
		elif chunk.is_empty():
			return
		if chunk["node"] == null and result.has("mesh"):
			var node := MeshInstance3D.new()
			node.material_override = chunk["material"]
			node.visible = key.x == _shown_level or not _showing_any()
			add_child(node)
			chunk["node"] = node
		if chunk["node"] != null:
			chunk["node"].mesh = result.get("mesh")
		chunk["triangles"] = result["triangles"]
		_build_msec += result["msec"]
		_built += 1
		var spent := (Time.get_ticks_usec() - started) / 1000.0
		_slowest_frame = maxf(_slowest_frame, spent)
		if OS.has_environment("ROCK_DEBUG"):
			print("rock chunk %s: built in %.0f ms, handed over in %.2f ms" % [key, result["msec"], spent])
		return


func _drop(key: Vector3i) -> void:
	if _chunks[key]["node"] != null:
		_chunks[key]["node"].queue_free()
	_chunks.erase(key)


## Fetches a chunk file into the device's cache; the next plan then builds it.
func _download(key: Vector3i) -> void:
	var at := Vector2i(key.y, key.z)
	var file := store.chunk_file(key.x, at)
	DirAccess.make_dir_recursive_absolute(file.get_base_dir())
	var request := HTTPRequest.new()
	request.timeout = 30.0
	request.download_file = file + ".part"
	add_child(request)
	_downloads[key] = request
	request.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, _body: PackedByteArray) -> void:
		request.queue_free()
		_downloads.erase(key)
		if result == HTTPRequest.RESULT_SUCCESS and code == 200:
			DirAccess.rename_absolute(file + ".part", file)
		else:
			DirAccess.remove_absolute(file + ".part")
			_failed[key] = Time.get_ticks_msec())
	if request.request(store.chunk_url(key.x, at)) != OK:
		request.queue_free()
		_downloads.erase(key)
		_failed[key] = Time.get_ticks_msec()


## Logs what is on screen when it changes (the old one-bake line said
## "rock massif: N triangles").
func _report() -> void:
	if not _jobs.is_empty() or not _downloads.is_empty():
		return
	var triangles := 0
	var shown := 0
	for key: Vector3i in _chunks:
		if key.x == _shown_level:
			shown += 1
			triangles += int(_chunks[key]["triangles"])
	var line := "rock chunks: level %d, %d chunks, %d triangles" % [_shown_level, shown, triangles]
	if line != _reported:
		_reported = line
		print("%s; %d built at %.0f ms each off the main thread, slowest hand-over %.1f ms" % [line, _built, _build_msec / maxf(1.0, _built), _slowest_frame])
