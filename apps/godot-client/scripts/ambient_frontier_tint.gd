class_name AmbientFrontierTint
extends Node3D
## Two animated recolours of frontier ground the territory texture cannot do
## on its own, drawn as tile planes over it:
## M27 (client-map-3d-frontier-decay-pulse.ts): an ENCIRCLEMENT-decaying
##   frontier tile in its last 60 s blinks toward white on a 2 s sine (up to
##   35% of the way).
## M28 (client-map-3d-barbarian-frontier-tint.ts): a tile that just became
##   Insurgent (barbarian-1) frontier fades from the neutral ground colour to
##   theirs over 1.5 s (easeOutCubic) instead of popping.
## The web lerps the frontier fill's colour; here a plane of the target colour
## sits over the fill at the matching share of the fill's opacity.
## Cost: tiles are tracked from tiles_changed; frames do work only while a
## tile is pulsing or fading, writing just those instances.

const ENCIRCLEMENT_PULSE_WINDOW_MS := 60000.0
const PULSE_PERIOD_MS := 2000.0
const PULSE_TOWARD_WHITE := 0.35
const TINT_EXPANSION_MS := 1500.0
const NEUTRAL_BASE := Color("8f9a84")
## Roughly how strongly the frontier fill covers the ground (terrain_overlay).
const FILL_SHARE := 0.25
const MAX_FADES := 512
const LIFT := 0.016

var game: LiveGame
var session: LiveSession
var world: WorldData
## index -> frontierDecayAt (epoch ms), ENCIRCLEMENT frontier only.
var decaying := {}
## Tiles that are Insurgent frontier now (the web's previous-rebuild set).
var _barbarian := {}
## index -> fade start (epoch ms).
var fading := {}
var _planes: MultiMeshInstance3D


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientFrontierTint"
	_planes = AmbientKit.layer(self, AmbientKit.flat(Vector2.ONE), AmbientKit.material(Color.WHITE, 1.0, false, false, 1), true)
	_planes.material_override.vertex_color_use_as_albedo = true
	_planes.material_override.vertex_color_is_srgb = true
	session.tiles_changed.connect(_on_tiles_changed)


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	var now := session.now_ms()
	for index in indices:
		if index < 0:
			continue
		var state := session.tile(index)
		var frontier := String(state.get("ownershipState", "")) == "FRONTIER"
		if frontier and String(state.get("frontierDecayKind", "")) == "ENCIRCLEMENT" and float(state.get("frontierDecayAt", 0)) > now:
			decaying[index] = float(state["frontierDecayAt"])
		else:
			decaying.erase(index)
		if frontier and String(state.get("ownerId", "")) == "barbarian-1":
			if not _barbarian.has(index) and fading.size() < MAX_FADES and AmbientKit.visible_tile(session, index):
				fading[index] = now
			_barbarian[index] = true
		else:
			_barbarian.erase(index)
			fading.erase(index)


func _process(_delta: float) -> void:
	if decaying.is_empty() and fading.is_empty():
		if _planes.multimesh.instance_count > 0:
			_planes.multimesh.instance_count = 0
		return
	var now := session.now_ms()
	var shown: Array = []
	for index: int in decaying.keys():
		var remaining: float = decaying[index] - now
		if remaining <= 0.0:
			decaying.erase(index)
			continue
		if remaining > ENCIRCLEMENT_PULSE_WINDOW_MS:
			continue
		var blink := 0.5 + 0.5 * sin(now / PULSE_PERIOD_MS * TAU)
		shown.append([index, Color(1, 1, 1, blink * PULSE_TOWARD_WHITE * FILL_SHARE)])
	for index: int in fading.keys():
		var t: float = (now - fading[index]) / TINT_EXPANSION_MS
		if t >= 1.0:
			fading.erase(index)
			continue
		shown.append([index, Color(NEUTRAL_BASE, (1.0 - AmbientKit.ease_out_cubic(clampf(t, 0.0, 1.0))) * FILL_SHARE)])
	var multimesh := _planes.multimesh
	if multimesh.instance_count != shown.size():
		multimesh.instance_count = shown.size()
	for i in shown.size():
		var index: int = shown[i][0]
		var x := index % world.width
		var y := index / world.width
		multimesh.set_instance_transform(i, Transform3D(Basis(), Vector3(x + 0.5, AmbientKit.corner_mean(world, x, y) + LIFT, y + 0.5)))
		multimesh.set_instance_color(i, shown[i][1])
