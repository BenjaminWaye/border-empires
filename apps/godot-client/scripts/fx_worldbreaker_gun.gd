class_name FxWorldbreakerGun
extends FxEffect
## The Worldbreaker itself firing (poses: WorldbreakerGun). For the length of
## a shot the map's still model is taken off its tile and the gun stands there
## in moving pieces: footing, turning carriage and barrel, all kicked by the
## recoil, with the shell leaving the mouth and the bore glowing hot after.
## An engine the player cannot see is not drawn; one the shot reveals appears
## as soon as its tile arrives.

const MODEL := "structure-sovereign-siege-engine"
const PIECES := ["bld-siege-gun-base", "bld-siege-gun-carriage", "bld-siege-gun-barrel"]
const HEAT := Color(1.0, 0.45, 0.15)
const SHELL_HOT := Color(1.0, 0.72, 0.35)

## Tile index -> guns playing on it; the map leaves the still model off these.
static var _firing := {}

var game: LiveGame
var index := -1
## The target's ground point, from the gun's (tiles).
var to := Vector3.ZERO
## Whether the shell is drawn all the way to the target, settled as the shot was announced.
var arrives := false
var _yaw := 0.0
var _shot := {}
var _body: Node3D
var _carriage: Node3D
var _barrel: Node3D
var _shell: Node3D
var _glow: MeshInstance3D
var _halo: MeshInstance3D
var _light: OmniLight3D
var _standing := false


func _init(live: LiveGame, tile: int, target: Vector3, all_the_way: bool) -> void:
	game = live
	index = tile
	to = target
	arrives = all_the_way


## A new live game: guns cut off mid-shot (a reload) no longer hold their tiles.
static func reset() -> void:
	_firing.clear()


static func hides(tile: int) -> bool:
	return _firing.has(tile)


## Whether the player sees a Worldbreaker on `tile` that can be drawn firing.
static func stands(live: LiveGame, tile: int) -> bool:
	var works: Variant = live.session.tile(tile).get("economicStructure")
	if not (works is Dictionary) or String(works.get("type", "")) != "SOVEREIGN_SIEGE_ENGINE" or String(works.get("status", "active")) == "under_construction":
		return false
	for piece: String in PIECES:
		if not live.sites.library.has(piece):
			return false
	return not ScoutMotionGate.prefers_reduced_motion()


func begin() -> void:
	duration_ms = WorldbreakerGun.END_MS
	_yaw = WorldbreakerGun.yaw_to(Vector2(to.x, to.z))
	_stand()


## Swaps the still model for the moving one, exactly where the map had put it.
func _stand() -> void:
	if _standing or not stands(game, index) or _firing.has(index):
		return
	var placed: Variant = game.sites._placed.get(MODEL, {}).get("econ:%d" % index)
	if not (placed is Transform3D):
		return
	_standing = true
	_firing[index] = true
	var size := (placed as Transform3D).basis.get_scale().x
	_shot = WorldbreakerGun.flight(to, size, arrives)
	var stand := Node3D.new()
	stand.position = (placed as Transform3D).origin - anchor
	stand.scale = Vector3.ONE * size
	root.add_child(stand)
	_body = Node3D.new()
	stand.add_child(_body)
	_carriage = Node3D.new()
	_barrel = Node3D.new()
	_body.add_child(_carriage)
	_carriage.add_child(_barrel)
	var holders := [_body, _carriage, _barrel]
	for i in PIECES.size():
		for part: Array in game.sites.library.live_parts(PIECES[i]):
			var node := MeshInstance3D.new()
			node.mesh = part[0]
			node.transform = part[1]
			(holders[i] as Node3D).add_child(node)
	_light = OmniLight3D.new()
	_light.omni_range = 5.0
	_light.light_energy = 0.0
	_light.shadow_enabled = false
	stand.add_child(_light)
	_glow = kit.billboard(root, HEAT)
	_make_shell(size)
	game.session.tiles_changed.emit(PackedInt32Array([index]))


func _make_shell(size: float) -> void:
	_shell = Node3D.new()
	_shell.visible = false
	root.add_child(_shell)
	var steel := StandardMaterial3D.new()
	steel.albedo_color = Color(0.16, 0.13, 0.12)
	steel.metallic = 0.7
	steel.roughness = 0.4
	steel.emission_enabled = true
	steel.emission = HEAT
	steel.emission_energy_multiplier = 1.4
	var case := CylinderMesh.new()
	case.top_radius = 0.062 * size
	case.bottom_radius = 0.062 * size
	case.height = 0.17 * size
	var nose := CylinderMesh.new()
	nose.top_radius = 0.004 * size
	nose.bottom_radius = 0.062 * size
	nose.height = 0.13 * size
	for piece: Array in [[case, 0.0], [nose, 0.15 * size]]:
		var node := MeshInstance3D.new()
		node.mesh = piece[0]
		node.material_override = steel
		node.position.y = piece[1]
		_shell.add_child(node)
	_halo = kit.billboard(root, SHELL_HOT)


func update(age_ms: float, _now_ms: float) -> bool:
	if not _standing:
		if age_ms < WorldbreakerGun.FIRE_MS:
			_stand()
		if not _standing:
			return age_ms < WorldbreakerGun.FIRE_MS
	_body.transform = WorldbreakerGun.body(age_ms, _yaw)
	_carriage.transform = WorldbreakerGun.carriage(age_ms, _yaw)
	_barrel.transform = WorldbreakerGun.barrel(age_ms)
	var mouth: Vector3 = WorldbreakerGun.muzzle(age_ms, _yaw)[0]
	var stand := _body.get_parent() as Node3D
	_light.position = mouth
	_glow.position = stand.transform * mouth
	var heat := heat_at(age_ms)
	_light.light_energy = heat[0]
	_light.light_color = heat[1]
	FxKit.fade(_glow, heat[2])
	_glow.scale = Vector3.ONE * 0.34 * stand.scale.x
	_fly((age_ms - WorldbreakerGun.FIRE_MS) / 1000.0, stand)
	return true


func _fly(sec: float, stand: Node3D) -> void:
	_shell.visible = sec >= 0.0 and sec < float(_shot["seconds"])
	FxKit.fade(_halo, 0.85 if _shell.visible else 0.0)
	if not _shell.visible:
		return
	var at := stand.position + WorldbreakerGun.shell_at(_shot, sec)
	_shell.position = at
	_shell.basis = Basis(Quaternion(Vector3.UP, WorldbreakerGun.shell_heading(_shot, sec)))
	_halo.position = at
	_halo.scale = Vector3.ONE * 0.75 * stand.scale.x


## [light energy, colour, glow in the bore] `age_ms` into the shot: filling
## with aether light, a white flash as it fires, then cooling iron.
static func heat_at(age_ms: float) -> Array:
	var fire := WorldbreakerGun.FIRE_MS
	if age_ms < fire:
		var full := clampf(age_ms / fire, 0.0, 1.0)
		return [2.5 * full * full, Color(0.55, 0.85, 1.0), 0.0]
	var since := age_ms - fire
	if since < 140.0:
		return [lerpf(12.0, 5.0, since / 140.0), Color(1.0, 0.93, 0.8), 0.9]
	var cool := clampf(1.0 - (since - 140.0) / 3200.0, 0.0, 1.0)
	return [5.0 * cool * cool, HEAT, 0.8 * cool]


func finish() -> void:
	if not _standing:
		return
	_firing.erase(index)
	if is_instance_valid(game):
		game.session.tiles_changed.emit(PackedInt32Array([index]))
