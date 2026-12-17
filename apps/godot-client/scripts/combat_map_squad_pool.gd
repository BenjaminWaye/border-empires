class_name CombatMapSquadPool
extends Node3D
## Pooled marine soldiers for the battle and march overlays
## (popup-marine-pools.ts, popup-marine-material.ts): one pool per model,
## each soldier the rigged GLB tinted with its owner's colour (the baked
## vertex paint multiplied by a 0.4 rough / 0.4 metal material), a muzzle
## flash at its pistol. A frame calls begin(), place() per soldier, end();
## soldiers not placed that frame hide. Grows only as far as it is used.

const MODELS := {
	"standard": "res://models/popup-marine-titan-24bone.glb",
	"heavy": "res://models/popup-marine-heavy-24bone.glb",
	"planetaryDefense": "res://models/popup-marine-planetary-defense-24bone.glb",
}
const CLIPS := {"stand": "PistolIdle", "kneel": "PistolKneelingIdle", "run": "PistolRun", "walk": "PistolWalk", "dead": "Dead"}
const LOOPED := ["PistolIdle", "PistolKneelingIdle", "PistolRun", "PistolWalk"]
const MODEL_SCALE := 3.5
const FLASH := Color("ffd27a")

## Reduced motion: soldiers hold their pose instead of cycling a clip.
var still := false
var _scenes := {}
var _pools := {}
var _used := {}
var _materials := {}
var _flash_mesh := SphereMesh.new()


func _init() -> void:
	_flash_mesh.radius = 0.004
	_flash_mesh.height = 0.008
	var flash_material := StandardMaterial3D.new()
	flash_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	flash_material.albedo_color = FLASH
	_flash_mesh.material = flash_material


## marineModelFor: Planetary Defense armour for Insurgents, heavy armour with titanium gear.
static func model_for(gear: Variant, owner: String) -> String:
	if owner.begins_with("barbarian") or (gear is Dictionary and bool(gear.get("planetaryDefense", false))):
		return "planetaryDefense"
	return "heavy" if gear is Dictionary and bool(gear.get("titanium", false)) else "standard"


func begin() -> void:
	_used.clear()


func end() -> void:
	for model: String in _pools:
		var pool: Array = _pools[model]
		for i in range(int(_used.get(model, 0)), pool.size()):
			(pool[i]["root"] as Node3D).visible = false


func place(model: String, color: Color, at: Vector3, yaw: float, scale: float, stance: String, fall := 0.0, flash := 0.0, phase := 0.0) -> void:
	if scale <= 0.0:
		return
	var soldier := _soldier(model)
	if soldier.is_empty():
		return
	var root: Node3D = soldier["root"]
	root.position = at
	root.rotation.y = yaw
	root.scale = Vector3.ONE * MODEL_SCALE * scale
	root.visible = true
	if soldier["color"] != color:
		soldier["color"] = color
		for mesh: MeshInstance3D in soldier["meshes"]:
			mesh.material_override = _material(color)
	(soldier["flash"] as Node3D).visible = flash > 0.05
	_play(soldier, stance, fall, phase)


func _play(soldier: Dictionary, stance: String, fall: float, phase: float) -> void:
	var player: AnimationPlayer = soldier["player"]
	if player == null:
		return
	var clip: String = CLIPS[stance]
	if not player.has_animation(clip):
		return
	if soldier["clip"] != clip:
		soldier["clip"] = clip
		player.play(clip, 0.2)
		if stance != "dead":
			player.seek(fmod(phase, player.get_animation(clip).length), true)
	if stance == "dead":
		player.seek(fall * player.get_animation(clip).length, true)
		player.pause()
	elif still:
		player.pause()
	elif not player.is_playing():
		player.play(clip)


func _material(color: Color) -> StandardMaterial3D:
	if not _materials.has(color):
		var material := StandardMaterial3D.new()
		material.albedo_color = color
		material.vertex_color_use_as_albedo = true
		material.roughness = 0.4
		material.metallic = 0.4
		_materials[color] = material
	return _materials[color]


func _soldier(model: String) -> Dictionary:
	var pool: Array = _pools.get(model, [])
	_pools[model] = pool
	var used: int = _used.get(model, 0)
	_used[model] = used + 1
	if used < pool.size():
		return pool[used]
	if not _scenes.has(model):
		_scenes[model] = load(MODELS[model]) if ResourceLoader.exists(MODELS[model]) else null
	if _scenes[model] == null:
		return {}
	var root := (_scenes[model] as PackedScene).instantiate() as Node3D
	add_child(root)
	var player := root.find_child("AnimationPlayer", true, false) as AnimationPlayer
	if player != null:
		for clip: String in LOOPED:
			if player.has_animation(clip):
				player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	var flash := MeshInstance3D.new()
	flash.mesh = _flash_mesh
	flash.position = Vector3(0, 0.034, 0.014)  # at the pistol, in model units (the marine is 0.052 tall)
	flash.visible = false
	root.add_child(flash)
	var soldier := {"root": root, "meshes": root.find_children("*", "MeshInstance3D", true, false), "player": player, "clip": "", "color": Color.TRANSPARENT, "flash": flash}
	soldier["meshes"].erase(flash)
	pool.append(soldier)
	return soldier
