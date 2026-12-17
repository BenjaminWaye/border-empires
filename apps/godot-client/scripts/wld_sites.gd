class_name WldSites
extends Node
## Map-layer sites the web's true-3D tile loop draws from server tile state
## (packages/client/src/client-map-3d/client-map-3d.ts):
##   - watchtowers, dormant or lit (client-map-3d-watchtower-overlay.ts), with
##     the amber reveal ring for the ~10 s after one is activated;
##   - waystations, sealed under their orb or opened
##     (client-map-3d-waystation-overlay.ts);
##   - the frontier deposits' raw sites, hidden once their own building stands
##     on the tile (client-map-3d-resource-overlay.ts, network-resource-3d.ts).
## Models are the web factories baked by tools/export-models.mts and drawn
## through Sites (one MultiMesh per part). Remembered (fogged) tiles keep the
## site as last seen, standing still, as on the web.

## Frontier deposits and the building that replaces each raw site
## (packages/shared/src/resource-networks/resource-networks.ts).
const NETWORK_BUILDINGS := {"LUXURY_BIOTA": "CULTIVATION_ESTATE", "PRECURSOR_SALVAGE": "RECLAMATION_WORKS"}
## Watchtower reveal ring (PULSE_SPEED and the ring's radius and opacity on the web).
const PULSE_SPEED := 1.8
const RING_COLOR := Color("#ffb347")

var game: LiveGame
## Tile index -> revealUntil (ms) of watchtowers still flaring.
var _flaring := {}
var _rings := {}
var _ring_mesh: PlaneMesh
var _ring_material: StandardMaterial3D


static func attach(live_game: LiveGame) -> WldSites:
	var node := WldSites.new()
	node.name = "WldSites"
	node.game = live_game
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	return node


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index >= 0:
			draw(index)
	game.sites.flush()


func draw(index: int) -> void:
	var state: Dictionary = game.session.tiles.get(index, {})
	var land := game.world.terrain[index] == WorldData.TERRAIN_LAND
	var x := index % game.world.width
	var y := index / game.world.width
	var watch: Variant = state.get("watchtower")
	var model := ""
	if watch is Dictionary and land:
		model = "watchtower-active" if bool(watch.get("activated", false)) else "watchtower"
		var until := float(watch.get("revealUntil", 0.0)) if watch.get("revealUntil") != null else 0.0
		if until > game.session.now_ms() and not _fogged(state):
			_flaring[index] = until
			set_process(true)
	game.sites.put("watch", index, model)
	var way: Variant = state.get("waystation")
	game.sites.put("way", index, ("waystation-open" if bool(way.get("activated", false)) else "waystation") if way is Dictionary and land else "")
	game.sites.put("deposit", index, network_site(state, x, y))
	if (watch is Dictionary or way is Dictionary) and land and game.host.trees != null:
		game.host.trees.open_site(index)


## The raw-site model of a frontier deposit, or "" (none, or built over).
static func network_site(state: Dictionary, x: int, y: int) -> String:
	var resource := String(state.get("resource", ""))
	if not NETWORK_BUILDINGS.has(resource):
		return ""
	var built: Variant = state.get("economicStructure")
	if built is Dictionary and String(built.get("type", "")) == NETWORK_BUILDINGS[resource]:
		return ""
	return "%s-%d" % [resource.to_lower().replace("_", "-"), network_variant(x, y)]


## networkVariantForTile (client-resource-networks/network-variants.ts).
static func network_variant(x: int, y: int) -> int:
	var a := ((x + 1) * 374761393) & 0xFFFFFFFF
	var b := ((y + 1) * 668265263) & 0xFFFFFFFF
	return (a ^ b) % 3


## A delta that does not say FOG makes the tile visible again (client-gateway-sync.ts).
static func _fogged(state: Dictionary) -> bool:
	return String(state.get("visibilityState", "")) == "FOG"


func _process(_delta: float) -> void:
	var now := game.session.now_ms()
	for index: int in _flaring.keys():
		var state: Dictionary = game.session.tiles.get(index, {})
		if float(_flaring[index]) <= now or not (state.get("watchtower") is Dictionary) or _fogged(state):
			_flaring.erase(index)
			if _rings.has(index):
				(_rings[index] as Node).queue_free()
				_rings.erase(index)
			continue
		var ring: MeshInstance3D = _rings.get(index)
		if ring == null:
			ring = _new_ring(index)
			_rings[index] = ring
		# The web's pulse: radius 0.5..1 tile and opacity 0.35..0.6, phase per tower.
		var phase := WorldData.hash01(index % game.world.width, index / game.world.width, 7) * TAU
		var pulse := 0.5 + 0.5 * sin(now * 0.001 * PULSE_SPEED + phase)
		var radius := 0.5 + pulse * 0.5
		ring.scale = Vector3(radius * 2.0, 1.0, radius * 2.0)
		ring.transparency = 1.0 - (0.35 + pulse * 0.25)
	if _flaring.is_empty():
		set_process(false)


func _new_ring(index: int) -> MeshInstance3D:
	if _ring_mesh == null:
		_ring_mesh = PlaneMesh.new()
		_ring_mesh.size = Vector2.ONE
		_ring_material = StandardMaterial3D.new()
		_ring_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_ring_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_ring_material.albedo_color = RING_COLOR
		_ring_material.albedo_texture = _disc_texture()
		_ring_material.no_depth_test = false
		_ring_material.disable_receive_shadows = true
	var ring := MeshInstance3D.new()
	ring.mesh = _ring_mesh
	ring.material_override = _ring_material
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	ring.position = Vector3(x, maxf(game.world.height_at(x, z), 0.0) + 0.015, z)
	add_child(ring)
	return ring


## A filled disc (the web's CircleGeometry) on a square plane.
func _disc_texture() -> Texture2D:
	var size := 64
	var image := Image.create_empty(size, size, false, Image.FORMAT_RGBA8)
	for py in size:
		for px in size:
			var d := Vector2(px + 0.5 - size * 0.5, py + 0.5 - size * 0.5).length() / (size * 0.5)
			image.set_pixel(px, py, Color(1, 1, 1, clampf((1.0 - d) * 24.0, 0.0, 1.0)))
	return ImageTexture.create_from_image(image)
