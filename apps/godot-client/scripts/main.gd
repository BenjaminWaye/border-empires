extends Node3D
## Border Empires Godot client spike: renders one real generated world with
## live territory, a strategy camera and a phone-first HUD.
##
## Command line (after `--`): --showcase=<dir> saves a set of screenshots and
## quits; --ui-scale=<n> overrides the HUD scale; --empires=<n>.

const SIM_INTERVAL := 0.12

var world: WorldData
var territory: Territory
var terrain: Terrain
var props: Props
var grass: Grass
var rig: StrategyCamera
var hud: Hud
var sun: DirectionalLight3D
var selected := -1
var _sim_clock := 0.0
var _sim_paused := false
var _hud_clock := 0.0
var _ui_scale := 0.0
var _args := {}
var fog: FogOfWar
## --live[=ws url] --token=<token>: play on a real game server.
var live: LiveSession
var _built := false
var _notice: Label


func _ready() -> void:
	_parse_args()
	if _args.has("live"):
		_start_live()
		return
	world = WorldData.load_from("res://data/world.json", "res://data/world.bin.gz")
	territory = Territory.new()
	territory.setup(world, int(_args.get("empires", "14")))
	_build_scene()


## Logs in, then builds the scene for the world the server is running.
func _start_live() -> void:
	_notice = Label.new()
	_notice.set_anchors_preset(Control.PRESET_FULL_RECT)
	_notice.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_notice.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_notice.text = "Connecting..."
	add_child(_notice)
	live = LiveSession.new()
	add_child(live)
	live.lost.connect(_on_live_lost)
	var url := String(_args["live"])
	live.start(url if url.contains("://") else "ws://127.0.0.1:3101/ws", String(_args.get("token", "player-1")))
	await live.joined
	var season := live.season()
	var base := "res://data/world-%d-%s" % [int(season.get("worldSeed", 0)), String(season.get("mapStyle", "continents"))]
	if not FileAccess.file_exists(base + ".json"):
		# The game makes its map from the seed; until that is ported, each
		# world has to be exported first with tools/export-world.mts.
		_notice.text = "No map for this world yet (seed %d, %s)." % [int(season.get("worldSeed", 0)), String(season.get("mapStyle", ""))]
		return
	world = WorldData.load_from(base + ".json", base + ".bin.gz")
	territory = Territory.new()
	territory.setup_live(world, live.init.get("playerStyles", []), live.self_id)
	live.bind(world, territory)
	if live.home < 0:
		_notice.text = "This player has no town in this world."
		return
	_notice.queue_free()
	_notice = null
	_build_scene()
	hud.live = true
	live.player_changed.connect(_refresh_live_figures)
	live.rejected.connect(func(text: String) -> void:
		print("server refused: ", text)
		hud.set_stats(text))
	_refresh_live_figures()


func _on_live_lost(reason: String) -> void:
	if _notice == null:
		_notice = Label.new()
		_notice.set_anchors_preset(Control.PRESET_CENTER_TOP)
		add_child(_notice)
	_notice.text = "Disconnected: %s" % reason


func _refresh_live_figures() -> void:
	var player := live.player
	var food: Variant = player.get("strategicResources", {}).get("FOOD", 0)
	hud.set_resources(float(player.get("gold", 0)), float(player.get("incomePerMinute", 0)) * 1440.0, float(food), float(player.get("manpower", 0)), float(player.get("manpowerCap", 0)))


func _build_scene() -> void:
	var started := Time.get_ticks_msec()
	if _args.has("diorama"):
		world.diorama_relief = true
		world.prepare_diorama_ground()
		if not _args.has("no-rock-bake") and world.load_rock_bake("res://baked"):
			var meta := world.rock_meta
			RenderingServer.global_shader_parameter_set("rock_region", Vector4(meta["minX"], meta["minZ"], meta["minX"] + meta["sizeX"], meta["minZ"] + meta["sizeZ"]))
		# The key art's coral for the empire in view.
		if live == null:
			territory.colors[view_empire()] = Color("e2624a")
	_build_environment()
	terrain = Terrain.new()
	terrain.realistic = _args.has("realistic")
	terrain.diorama = _args.has("diorama")
	terrain.live_marks = _args.has("live-marks")
	add_child(terrain)
	terrain.setup(world, territory.texture)
	if _args.has("diorama"):
		# The storm hides what the player has not explored, so territory has to
		# be grown before anything is placed.
		for step in Showcase.WARMUP_SIM_STEPS if _args.has("showcase") else 0:
			territory.demo_step(3, true)
		fog = FogOfWar.new()
		fog.build(world, territory, view_empire())
		terrain.set_explored(fog.texture)
	_build_water()
	props = Props.new()
	add_child(props)
	props.fog = fog
	props.diorama = _args.has("diorama")
	props.leaf_trees = _args.has("diorama") and not _args.has("old-trees")
	props.mountain_models = _args.has("mountain-models")
	props.setup(world, territory)
	_style_rivers()
	if _args.has("diorama"):
		var rocks := Rocks.new()
		add_child(rocks)
		rocks.crags = _args.has("crags")
		# The mountain is the carved massif. --cliff-pieces sets scanned cliff
		# models into it (tried 2026-12-16; the owner preferred the carve);
		# --cliff-detail=<n> sets how soon they simplify (1 = engine default).
		rocks.massif_crags = _args.has("cliff-pieces")
		rocks.crag_detail = float(_args.get("cliff-detail", "1.0"))
		rocks.setup(world, fog)
		if not world.rock_meta.is_empty():
			var massif := RockMassif.new()
			add_child(massif)
			massif.setup(world, fog, sun, Terrain._scan("rock_diff"))
		if props.leaf_trees:
			var trees := LeafTrees.new()
			add_child(trees)
			var capitals: Array = Array(territory.capitals).filter(func(index: int) -> bool: return index >= 0)
			trees.setup(world, fog, sun, capitals, world.town_set.keys() + world.dock_set.keys())
	grass = Grass.new()
	add_child(grass)
	grass.setup(world, terrain.color_texture, terrain.material.get_shader_parameter("detail_tex"))
	var capital := territory.capitals[view_empire()]
	rig = StrategyCamera.new()
	add_child(rig)
	rig.setup(world, Vector2i(capital % world.width, capital / world.width))
	rig.tile_tapped.connect(_select_tile)
	hud = Hud.new()
	add_child(hud)
	_apply_ui_scale()
	hud.setup(world, territory)
	_build_empire_labels()
	rig.ui_blocker = hud.covers
	hud.expand_pressed.connect(_expand_selected)
	hud.home_pressed.connect(_go_home)
	hud.pause_toggled.connect(func(paused: bool) -> void: _sim_paused = paused)
	hud.minimap_picked.connect(func(at: Vector2) -> void: rig.fly_to(Vector3(at.x, 0, at.y), rig.distance))
	get_window().size_changed.connect(_apply_ui_scale)
	print("world ready in %d ms (%dx%d, seed %d)" % [Time.get_ticks_msec() - started, world.width, world.height, world.seed])
	_built = true
	if _args.has("showcase"):
		var showcase := Showcase.new()
		add_child(showcase)
		showcase.run(self, _args["showcase"])


## The empire the camera and the storm follow; --view-empire=<n> for test shots.
func view_empire() -> int:
	if live != null:
		return live.self_empire()
	return clampi(int(_args.get("view-empire", "1")), 1, territory.empire_count())


func _parse_args() -> void:
	for arg in OS.get_cmdline_user_args():
		var parts := arg.trim_prefix("--").split("=", true, 1)
		_args[parts[0]] = parts[1] if parts.size() > 1 else "1"
	# An exported build opens straight into the diorama look at the coastal
	# capital; pass --classic for the earlier look.
	if OS.has_feature("template") and not _args.has("classic"):
		if not _args.has("diorama"):
			_args["diorama"] = "1"
		if not _args.has("view-empire"):
			_args["view-empire"] = "9"


## HUD scale: density-based on phones, so controls keep a physical size.
func _apply_ui_scale() -> void:
	var window := get_window()
	var scale := 1.0
	if _args.has("ui-scale"):
		scale = float(_args["ui-scale"])
	elif OS.has_feature("mobile"):
		scale = clampf(DisplayServer.screen_get_dpi() / 160.0, 1.0, 4.0)
	elif mini(window.size.x, window.size.y) > 1300:
		scale = 1.5
	var logical := Vector2i(Vector2(window.size) / scale)
	if window.content_scale_size != logical:
		window.content_scale_size = logical
	_ui_scale = scale


func _build_environment() -> void:
	var desktop := RenderingServer.get_current_rendering_method() != "mobile"
	var sky_material := ProceduralSkyMaterial.new()
	sky_material.sky_top_color = Color(0.35, 0.55, 0.85)
	sky_material.sky_horizon_color = Color(0.78, 0.82, 0.86)
	sky_material.ground_bottom_color = Color(0.05, 0.12, 0.22)
	sky_material.ground_horizon_color = Color(0.6, 0.72, 0.82)
	sky_material.sun_angle_max = 25.0
	var sky := Sky.new()
	sky.sky_material = sky_material
	var environment := Environment.new()
	environment.background_mode = Environment.BG_SKY
	environment.sky = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	environment.ambient_light_energy = 0.65
	environment.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.tonemap_exposure = 0.78
	environment.glow_enabled = true
	environment.glow_intensity = 0.12
	environment.glow_bloom = 0.06
	environment.fog_enabled = true
	environment.fog_light_color = Color(0.72, 0.8, 0.9)
	environment.fog_density = 0.00015
	environment.fog_sun_scatter = 0.25
	environment.fog_aerial_perspective = 0.15
	environment.adjustment_enabled = true
	environment.adjustment_contrast = 1.07
	environment.adjustment_saturation = 1.1
	# Screen-space effects the mobile renderer does not have.
	if desktop:
		environment.ssao_enabled = true
		environment.ssao_radius = 0.9
		environment.ssao_intensity = 1.6
		environment.ssil_enabled = true
		environment.ssil_radius = 3.0
	if _args.has("realistic"):
		# Natural grading: softer saturation and a filmic shoulder.
		environment.tonemap_mode = Environment.TONE_MAPPER_AGX
		environment.tonemap_exposure = 1.15
		environment.adjustment_saturation = 1.0
		environment.fog_density = 0.0006
		environment.fog_aerial_perspective = 0.4
		environment.glow_intensity = 0.3
	if _args.has("diorama"):
		# Soft, warm, slightly hazy: a lit model on a table, not a satellite view.
		# Beyond the map edge there is only storm.
		environment.background_mode = Environment.BG_COLOR
		environment.background_color = Color(0.07, 0.07, 0.078)
		environment.fog_sky_affect = 0.0
		environment.fog_light_color = Color(0.3, 0.32, 0.36)
		environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		environment.ambient_light_color = Color(0.62, 0.7, 0.76)
		environment.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
		environment.ambient_light_energy = 0.62
		environment.tonemap_mode = Environment.TONE_MAPPER_AGX
		environment.tonemap_exposure = 1.2
		environment.adjustment_contrast = 1.04
		environment.adjustment_saturation = 1.2
		environment.glow_intensity = 0.22
		environment.fog_density = 0.0005
		environment.fog_aerial_perspective = 0.3
		if desktop:
			environment.ssao_radius = 1.6
			environment.ssao_intensity = 3.0
			environment.ssao_power = 1.8
	var world_environment := WorldEnvironment.new()
	world_environment.environment = environment
	add_child(world_environment)
	# A warm afternoon sun: clear shadows without darkening the map.
	sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-46, -52, 0)
	sun.light_color = Color(1.0, 0.96, 0.88)
	sun.light_energy = 1.1
	sun.light_angular_distance = 1.2
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if desktop else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_blend_splits = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.2
	if _args.has("diorama"):
		sun.rotation_degrees = Vector3(-39, -48, 0)
		sun.shadow_opacity = 0.68
		sun.light_color = Color(1.0, 0.95, 0.86)
		sun.light_energy = 1.65
		sun.light_angular_distance = 1.4
	add_child(sun)


## Floating name plates over each capital; fixed screen size, hidden up close.
func _build_empire_labels() -> void:
	for empire in range(1, territory.empire_count() + 1):
		var capital := territory.capitals[empire]
		if capital < 0:
			continue
		var label := Label3D.new()
		label.text = territory.empire_name(empire)
		label.font = load("res://fonts/cinzel-latin-700-normal.woff2")
		label.font_size = 40
		label.outline_size = 12
		label.modulate = territory.colors[empire].lightened(0.45)
		label.outline_modulate = Color(0.03, 0.04, 0.07, 0.9)
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.fixed_size = true
		label.pixel_size = 0.00042
		label.no_depth_test = true
		label.position = Vector3(capital % world.width + 0.5, 2.6, capital / world.width + 0.5)
		add_child(label)


func _water_material(river: float) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = load("res://shaders/water.gdshader")
	material.set_shader_parameter("detail_tex", terrain.material.get_shader_parameter("detail_tex"))
	material.set_shader_parameter("wave_normal_tex", terrain.material.get_shader_parameter("detail_normal_tex"))
	material.set_shader_parameter("river", river)
	if _args.has("diorama"):
		material.set_shader_parameter("diorama_sea", 1.0)
		material.set_shader_parameter("shallow_color", Color(0.14, 0.56, 0.58))
		material.set_shader_parameter("mid_color", Color(0.08, 0.32, 0.44))
		material.set_shader_parameter("deep_color", Color(0.045, 0.18, 0.3))
	if _args.has("realistic"):
		material.set_shader_parameter("shallow_color", Color(0.13, 0.42, 0.42))
		material.set_shader_parameter("mid_color", Color(0.04, 0.22, 0.3))
		material.set_shader_parameter("deep_color", Color(0.015, 0.08, 0.15))
		material.set_shader_parameter("foam_lines", 0.25)
		material.set_shader_parameter("wave_strength", 2.6)
	for parameter: String in ["height_tex", "hill_tex", "relief_tex", "smooth_tex", "facet_tex", "range_tex", "coast_tex", "world_size", "diorama_relief", "explored_tex", "fog_noise_tex", "fog_enabled"]:
		material.set_shader_parameter(parameter, terrain.material.get_shader_parameter(parameter))
	return material


func _build_water() -> void:
	var plane := PlaneMesh.new()
	plane.size = Vector2(world.width + 1600.0, world.height + 1600.0)
	var sea := MeshInstance3D.new()
	sea.mesh = plane
	sea.position = Vector3(world.width * 0.5, 0.0, world.height * 0.5)
	sea.material_override = _water_material(0.0)
	sea.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(sea)


func _style_rivers() -> void:
	props.river_instance().material_override = _water_material(1.0)


## --snap=<file.png>: saves what the app itself shows a few seconds after it
## opens, without moving the camera, to check an exported build as a player
## first sees it.
var _snap_frames := 0


func _snap() -> void:
	_snap_frames += 1
	if _snap_frames == int(_args.get("snap-frames", "240")):
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png(_args["snap"])
		print("snap saved: %d fps, %dk tris" % [Engine.get_frames_per_second(), int(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME) / 1000)])
		if _args.has("snap-quit"):
			get_tree().quit()


## --profile: hides each part of the scene in turn and prints what it costs
## in triangles, draw calls and frame time, then quits.
func _profile() -> void:
	for i in 300:
		await get_tree().process_frame
	var base := await _measure()
	print("profile all: %dk tris, %d draws, %.1f ms" % [base[0] / 1000, base[1], base[2]])
	for child in get_children():
		if not (child is Node3D) or not child.visible or child is Camera3D or child is DirectionalLight3D:
			continue
		child.visible = false
		var without := await _measure()
		child.visible = true
		print("profile %s (%s): %dk tris, %d draws, %.1f ms" % [child.name, child.get_script().resource_path.get_file() if child.get_script() != null else child.get_class(), (base[0] - without[0]) / 1000, base[1] - without[1], base[2] - without[2]])
	get_tree().quit()


func _measure() -> Array:
	for i in 4:
		await get_tree().process_frame
	var started := Time.get_ticks_usec()
	for i in 30:
		await get_tree().process_frame
	return [RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), (Time.get_ticks_usec() - started) / 30000.0]


var _profiling := false


func _process(delta: float) -> void:
	if not _built:
		return
	if live != null:
		live.watch(rig.focus)
		if _args.has("autoplay"):
			_live_autoplay(delta)
	if _args.has("profile") and not _profiling:
		_profiling = true
		_profile()
	if _args.has("snap"):
		_snap()
	if not _sim_paused and live == null:
		_sim_clock += delta
		if _sim_clock >= SIM_INTERVAL:
			_sim_clock = 0.0
			territory.demo_step(3, _args.has("autoplay"))
	terrain.set_grid_strength(0.0 if _args.has("diorama") else clampf(inverse_lerp(45.0, 14.0, rig.distance), 0.0, 1.0) * 0.5)
	if _args.has("grass"):
		grass.update(rig.focus, rig.distance)
	terrain.set_overview(smoothstep(40.0, 200.0, rig.distance))
	sun.directional_shadow_max_distance = clampf(rig.distance * 2.6, 40.0, 420.0)
	_hud_clock += delta
	if _hud_clock >= 0.25:
		_hud_clock = 0.0
		_refresh_hud()


func _refresh_hud() -> void:
	var mine := territory.tile_counts[view_empire()]
	var rank := 1
	for empire in range(1, territory.empire_count() + 1):
		if territory.tile_counts[empire] > mine:
			rank += 1
	var towns := 0
	for town in world.towns:
		if territory.owners[town] == view_empire():
			towns += 1
	hud.set_empire(territory.empire_name(view_empire()), territory.colors[view_empire()], mine, towns, rank, territory.empire_count())
	var rivals: Array = []
	for empire in range(2, territory.empire_count() + 1):
		rivals.append([territory.empire_name(empire), territory.colors[empire], territory.tile_counts[empire]])
	rivals.sort_custom(func(a: Array, b: Array) -> bool: return a[2] > b[2])
	hud.set_rivals(rivals.slice(0, 4))
	hud.set_view(rig.focus, rig.distance * 0.55)
	if _args.has("showcase") and _args.has("diorama"):
		hud.set_stats("")
		return
	hud.set_stats("%d fps · %.1f ms · %d draws · %dk tris\n%s · %s\n%s" % [
		Engine.get_frames_per_second(),
		1000.0 / maxf(Engine.get_frames_per_second(), 1.0),
		Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),
		int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME) / 1000.0),
		RenderingServer.get_current_rendering_method(),
		RenderingServer.get_video_adapter_name(),
		"live server" if live != null else "demo data: territory, figures",
	])


func _select_tile(tile: Vector2i) -> void:
	if not world.in_bounds(tile.x, tile.y):
		return
	selected = world.index_of(tile.x, tile.y)
	terrain.set_selected_tile(tile.x, tile.y)
	_show_selected()


func _show_selected() -> void:
	var owner := territory.owners[selected]
	hud.show_tile(world.describe(selected), territory.empire_name(owner), territory.colors[owner], territory.can_claim(selected, view_empire()), owner == view_empire())


func _expand_selected() -> void:
	if live != null:
		_expand_live()
		return
	if selected >= 0 and territory.claim(selected, view_empire()):
		_show_selected()


var _autoplay_clock := 0.0


## --live --autoplay: claims a free tile beside ours every two seconds, to
## exercise the round trip without a hand on the mouse.
func _live_autoplay(delta: float) -> void:
	_autoplay_clock += delta
	if _autoplay_clock < 2.0:
		return
	_autoplay_clock = 0.0
	var home := Vector2i(live.home % world.width, live.home / world.width)
	for radius in range(1, 12):
		for dy in range(-radius, radius + 1):
			for dx in range(-radius, radius + 1):
				var at := home + Vector2i(dx, dy)
				if maxi(absi(dx), absi(dy)) != radius or not world.in_bounds(at.x, at.y):
					continue
				var index := world.index_of(at.x, at.y)
				if territory.owners[index] == 0 and territory.can_claim(index, view_empire()):
					selected = index
					_expand_live()
					print("autoplay: expand to ", at, " · tiles held ", territory.tile_counts[view_empire()])
					return


## Live: asks the server to claim the selected tile from one of ours beside it.
func _expand_live() -> void:
	if selected < 0 or not territory.can_claim(selected, view_empire()):
		return
	var at := Vector2i(selected % world.width, selected / world.width)
	for offset in Territory.NEIGHBORS:
		var from := at + offset
		if world.in_bounds(from.x, from.y) and territory.owners[world.index_of(from.x, from.y)] == view_empire():
			live.expand(from, at)
			return


func _go_home() -> void:
	var capital := territory.capitals[view_empire()]
	rig.fly_to(Vector3(capital % world.width + 0.5, 0, capital / world.width + 0.5), 42.0)
