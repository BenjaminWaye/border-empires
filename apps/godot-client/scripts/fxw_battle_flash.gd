class_name FxwBattleFlash
extends Node3D
## Lost-tile flash (client-battle-warnings/client-battle-flash-3d.ts and
## client-battle-warnings.ts recordOwnTileLosses): a red wash on every tile of
## ours a tile-delta batch handed to another owner, plus a ring that widens as
## it fades, pulsing six times over 8 s. Additive, drawn over everything; one
## MultiMesh for the plates and one for the rings, colour per instance.

const FLASH_MS := 8000.0
const CAP := 64
const PLATE := Color("ff3a30")
const RING := Color("ff7a6e")
## FxKitMeshes lie in the XY plane (three.js orientation); the web rotates them flat.
const FLAT := Basis(Vector3(1, 0, 0), Vector3(0, 0, -1), Vector3(0, 1, 0))

var game: LiveGame
## index -> started (ticks ms); insertion order is oldest first.
var _flashes := {}
var _plates := MultiMesh.new()
var _rings := MultiMesh.new()
var _last_count := 0


func _init(live: LiveGame) -> void:
	game = live
	name = "FxwBattleFlash"
	add_child(_instance(_plates, FxKitMeshes.plane(0.94, 0.94)))
	add_child(_instance(_rings, FxKitMeshes.ring(0.4, 0.5, 32)))


func _instance(multimesh: MultiMesh, mesh: Mesh) -> MultiMeshInstance3D:
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = mesh
	multimesh.instance_count = CAP
	multimesh.visible_instance_count = 0
	var node := MultiMeshInstance3D.new()
	node.multimesh = multimesh
	node.material_override = FxwMarks.additive_material(true)
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.custom_aabb = AABB(Vector3(-1e5, -100, -1e5), Vector3(2e5, 200, 2e5))
	return node


## detectOwnTileLosses: our tile now owned by someone else.
func lost(index: int) -> void:
	_flashes.erase(index)
	_flashes[index] = Time.get_ticks_msec()
	while _flashes.size() > CAP:
		_flashes.erase(_flashes.keys()[0])


## battleFlashIntensity: fades over its life while pulsing six times.
static func intensity(age: float) -> float:
	var t := clampf(age / FLASH_MS, 0.0, 1.0)
	return (1.0 - t) * (0.55 + 0.45 * cos(t * PI * 2.0 * 6.0))


func _process(_delta: float) -> void:
	if _flashes.is_empty() and _last_count == 0:
		return
	var now := Time.get_ticks_msec()
	var count := 0
	for index: int in _flashes.keys():
		var age := float(now - int(_flashes[index]))
		if age >= FLASH_MS:
			_flashes.erase(index)
			continue
		var strength := intensity(age)
		if strength <= 0.01:
			continue
		var at := FxwMarks.ground(game, index, 0.02)
		_plates.set_instance_transform(count, Transform3D(FLAT, at))
		_plates.set_instance_color(count, Color(PLATE * (0.55 * strength), 1.0))
		var grow := 1.0 + clampf(age / FLASH_MS, 0.0, 1.0) * 0.7
		_rings.set_instance_transform(count, Transform3D(FLAT.scaled(Vector3(grow, 1.0, grow)), at + Vector3(0, 0.01, 0)))
		_rings.set_instance_color(count, Color(RING * strength, 1.0))
		count += 1
	_plates.visible_instance_count = count
	_rings.visible_instance_count = count
	_last_count = count
