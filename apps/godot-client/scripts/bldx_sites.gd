class_name BldxSites
extends Node
## Row M34: structures under construction, phase-gated as on the web. A
## structure going up (or coming down) shows only the part of its finished
## model below the current band of CONSTRUCTION_PHASES: the web's district
## shader discards everything above `cut = height * bands / 4`
## (district-overlay.ts, district-materials.ts), so each model part here is
## drawn with bldx_cut.gdshader and a per-instance cut. Bands follow the
## server's construction window as clientConstructionPhase does (build adds a
## band per phase, removal takes them away top-down; a paused build holds); the
## tile is redrawn on schedule when the next band is due.
##
## Which buildings the web phases: economic structures (the district kit,
## mines, resource networks). A Relay Beacon and a Fort have their own bands
## (BldSites, BldForts); the Aether Tower, Siege Battery and the Trade Nexus /
## Umbrite Weapons Factory are drawn whole on the web while under construction
## (a tower or battery only gets the crew and crates), so they stand at full
## size here too. A structure whose window is unknown or instant is drawn whole.

const PHASES := 4
## district-overlay.ts: a district model stands this far above its tile.
const BASE_LIFT := 0.016
const WHOLE := ["RELAY_BEACON", "TRADE_NEXUS", "UMBRITE_WEAPONS_FACTORY"]
const FALLBACK_DURATION_MS := 300000.0

var game: LiveGame
## model -> {parts: Array of [MultiMeshInstance3D, Transform3D], top: float, keys: {key -> [Transform3D, cut]}}
var _models := {}
## key -> model
var _model_at := {}
var _dirty := {}
var _flush_queued := false
## Tile index -> wall-clock ms of its next band.
var _due := {}
## Tile index -> pieces of a Hydrogarden drawn for it.
var _hydro := {}
## Tile index -> the finished model's height, for the scaffold cage (the web sizes it by the structure).
var _heights := {}
static var current: BldxSites
var _clock := 0.0
var _opaque := load("res://shaders/bldx_cut.gdshader") as Shader
var _alpha := load("res://shaders/bldx_cut_alpha.gdshader") as Shader


func _init(live: LiveGame) -> void:
	game = live
	current = self
	set_process(false)


## Hook from BldSites.adjust, run on a tile's wanted models before they are
## crowded together. Takes over a phased structure's drawing (blanks its model
## in `wanted`) and stands the whole-size ones at full height.
func adjust(index: int, state: Dictionary, wanted: Dictionary) -> void:
	for slot: String in ["tower", "siege"]:
		if wanted.has(slot):
			wanted[slot][2] = 1.0  # drawn whole on the web while under construction
	_due.erase(index)
	_heights.erase(index)
	var key := "bldxc:%d" % index
	var works: Variant = state.get("economicStructure")
	if not wanted.has("econ") or not (works is Dictionary) or String(works.get("type", "")) in WHOLE:
		if wanted.has("econ") and works is Dictionary and String(works.get("type", "")) != "RELAY_BEACON":
			wanted["econ"][2] = 1.0  # Trade Nexus / Umbrite Weapons Factory: whole on the web
		_hydrogarden(index, Transform3D.IDENTITY, PHASES)
		_put(key, "", Transform3D.IDENTITY, 0.0)
		_pace()
		return
	var status := String(works.get("status", ""))
	var model := String(wanted["econ"][0])
	var bands := _bands(index, works, status)
	if (status != "under_construction" and status != "removing") or bands >= PHASES or not game.sites.library.has(model):
		wanted["econ"][2] = 1.0
		_hydrogarden(index, Transform3D.IDENTITY, PHASES)
		_put(key, "", Transform3D.IDENTITY, 0.0)
		_pace()
		return
	# Drawn here: Sites gets an empty model but the slot still counts in the crowd.
	var crowd := wanted.size()
	var place := 0
	for slot: String in LiveGame.SLOTS:
		if slot == "econ":
			break
		if wanted.has(slot):
			place += 1
	var offset := Vector2.ZERO
	var scale := 1.0
	if crowd > 1:
		var angle := TAU * place / crowd + 0.6
		offset = Vector2(cos(angle), sin(angle)) * 0.24
		scale = 0.58
	var world := game.world
	var x := index % world.width + 0.5 + offset.x
	var z := index / world.width + 0.5 + offset.y
	var placed := Transform3D(Basis(Vector3.UP, float(wanted["econ"][1])).scaled(Vector3.ONE * scale), Vector3(x, maxf(world.height_at(x, z), 0.0), z))
	if String(works.get("type", "")) == "HYDROGARDEN":
		_heights[index] = 0.75  # the Hydrogarden's measured height
		_hydrogarden(index, placed, bands)  # the web's piece-by-piece gate, not the district shader cut
		_put(key, "", Transform3D.IDENTITY, 0.0)
		wanted["econ"][0] = ""
		_pace()
		return
	_hydrogarden(index, placed, PHASES)
	var top := _top(model)
	_heights[index] = top
	_put(key, model, placed, BASE_LIFT + (top - BASE_LIFT) * float(bands) / PHASES)
	wanted["econ"][0] = ""
	_pace()


## A Hydrogarden going up: the pieces the web's structure builder keeps at this
## band (BldxHydroCuts, baked from that builder), each its own model. Fewer than
## PHASES bands is the only time pieces are drawn here; clears them otherwise.
func _hydrogarden(index: int, placed: Transform3D, bands: int) -> void:
	var rows: Array = BldxHydroCuts.BANDS.get(bands, [])
	var had: int = _hydro.get(index, 0)
	for i in rows.size():
		var row: Array = rows[i]
		var piece := Transform3D(Basis(Quaternion(row[4], row[5], row[6], row[7])) * Basis.from_scale(Vector3(row[8], row[9], row[10])), Vector3(row[1], row[2], row[3]))
		_put("bldxc:%d:h%d" % [index, i], "bldx-hyd-" + String(row[0]), placed * piece, 1000.0)
	for i in range(rows.size(), had):
		_put("bldxc:%d:h%d" % [index, i], "", Transform3D.IDENTITY, 0.0)
	if rows.is_empty():
		_hydro.erase(index)
	else:
		_hydro[index] = rows.size()


## Bands standing (1..PHASES) while building or removing; PHASES otherwise. A
## build with no window (unknown, instant) is whole.
func _bands(index: int, works: Dictionary, status: String) -> int:
	if (status != "under_construction" and status != "removing") or works.get("completesAt") == null:
		return PHASES
	var completes := float(works["completesAt"])
	var started := float(works["startedAt"]) if works.get("startedAt") != null else completes - FALLBACK_DURATION_MS
	if completes <= started:
		return PHASES
	var paused: bool = status == "under_construction" and works.get("pausedAt") != null
	var at := float(works["pausedAt"]) if paused else game.session.now_ms()
	var raw := (at - started) / (completes - started)
	var phase := mini(PHASES - 1, int(floor(clampf(raw, 0.0, 1.0) * PHASES)))
	if raw < 1.0 and not paused:
		_due[index] = started + (phase + 1.0) / PHASES * (completes - started)
	return phase + 1 if status == "under_construction" else PHASES - phase


func _pace() -> void:
	set_process(not _due.is_empty())


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var now := game.session.now_ms()
	for index: int in _due.keys():
		if float(_due[index]) <= now:
			_due.erase(index)
			game.session.tiles_changed.emit(PackedInt32Array([index]))
	_pace()


## Top of the model in its own space (the web's slot.geometry.height, plus the lift).
func _top(model: String) -> float:
	_load(model)
	return _models[model]["top"]


func _load(model: String) -> void:
	if _models.has(model):
		return
	var top := BASE_LIFT
	var parts: Array = []
	for part: Array in game.sites.library.parts(model):
		var mesh: Mesh = part[0]
		var xf: Transform3D = part[1]
		top = maxf(top, (xf * mesh.get_aabb()).end.y)
		var multimesh := MultiMesh.new()
		multimesh.transform_format = MultiMesh.TRANSFORM_3D
		multimesh.use_custom_data = true
		multimesh.mesh = mesh
		var node := MultiMeshInstance3D.new()
		node.multimesh = multimesh
		node.material_override = _material(mesh, xf)
		node.custom_aabb = AABB(Vector3(-4, -2, -4), Vector3(game.world.width + 8, 12, game.world.height + 8))
		add_child(node)
		parts.append([node, xf])
	_models[model] = {"parts": parts, "top": top, "keys": {}}


## The glb surface's look as a cut shader material.
func _material(mesh: Mesh, xf: Transform3D) -> ShaderMaterial:
	var source := mesh.surface_get_material(0) as BaseMaterial3D if mesh.get_surface_count() > 0 else null
	var translucent := source != null and source.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED
	var material := ShaderMaterial.new()
	material.shader = _alpha if translucent else _opaque
	material.set_shader_parameter("part_xform", xf)
	if source != null:
		material.set_shader_parameter("base_color", source.albedo_color)
		material.set_shader_parameter("roughness_value", source.roughness)
		material.set_shader_parameter("metallic_value", source.metallic)
		if source.emission_enabled:
			material.set_shader_parameter("emission_color", source.emission)
			material.set_shader_parameter("emission_energy", source.emission_energy_multiplier)
	return material


func _put(key: String, model: String, transform: Transform3D, cut: float) -> void:
	var previous: String = _model_at.get(key, "")
	if previous == "" and model == "":
		return
	if model != "":
		_load(model)
	if previous != "" and previous != model:
		(_models[previous]["keys"] as Dictionary).erase(key)
		_mark(previous)
	if model == "":
		_model_at.erase(key)
		return
	var keys: Dictionary = _models[model]["keys"]
	var held: Variant = keys.get(key)
	if previous == model and held != null and (held[0] as Transform3D).is_equal_approx(transform) and is_equal_approx(float(held[1]), cut):
		return
	keys[key] = [transform, cut]
	_model_at[key] = model
	_mark(model)


func _mark(model: String) -> void:
	_dirty[model] = true
	if not _flush_queued:
		_flush_queued = true
		_flush.call_deferred()


func _flush() -> void:
	_flush_queued = false
	for model: String in _dirty:
		var entries: Array = (_models[model]["keys"] as Dictionary).values()
		for part: Array in _models[model]["parts"]:
			var multimesh: MultiMesh = (part[0] as MultiMeshInstance3D).multimesh
			multimesh.instance_count = entries.size()
			for i in entries.size():
				multimesh.set_instance_transform(i, (entries[i][0] as Transform3D) * (part[1] as Transform3D))
				multimesh.set_instance_custom_data(i, Color(float(entries[i][1]), 0.0, 0.0, 0.0))
	_dirty.clear()


## Height of the structure going up on `index` for its scaffold, or `fallback`.
static func height_at(index: int, fallback: float) -> float:
	return fallback if current == null else float(current._heights.get(index, fallback))
