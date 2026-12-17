class_name FxwScorchMarks
extends MultiMeshInstance3D
## Burnt ground left by Sky Dock bombardments and Siege Engine strikes, seen by
## every player for 24 h (client-scorch-marks.ts owns the data,
## client-map-3d-scorch-marks.ts draws it): flat decals on their tiles, each
## with its own ragged procedural shape, turn and size from a hash of its tile,
## glowing with embers for its first 4 minutes and weathering away over its
## last 3 hours. Live marks arrive in SCORCH_MARKS; marks burnt while we were
## away are fetched from the gateway's /world-events/scorch-marks on every
## INIT. One draw call for all; rebuilt a few times a second, only within 48
## tiles of the camera.

const LIFETIME_MS := 24.0 * 60.0 * 60000.0
const FADE_MS := 3.0 * 60.0 * 60000.0
const EMBER_MS := 4.0 * 60000.0
const MAX_MARKS := 4000
const MAX_DECALS := 1024
const VIEW_RADIUS := 48
const LIFT := 0.006
const REBUILD_S := 0.25

const SHADER := """
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;
varying float v_fade;
varying float v_heat;
varying float v_seed;
uint mix_hash(uint h) {
	h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
	return h;
}
float lattice2(vec2 p) {
	uvec2 q = uvec2(ivec2(p));
	return float(mix_hash(q.x * 1597334677u ^ q.y * 3812015801u) >> 8u) * (1.0 / 16777216.0);
}
float hash(vec2 p) { return lattice2(p + vec2(floor(v_seed * 97.0), 0.0)); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void vertex() {
	v_fade = INSTANCE_CUSTOM.r; v_heat = INSTANCE_CUSTOM.g; v_seed = INSTANCE_CUSTOM.b;
}
void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float angle = atan(p.y, p.x);
	float edge = 0.82 + 0.08 * sin(angle * 3.0 + v_seed * 6.28) + 0.05 * sin(angle * 7.0 - v_seed * 11.0) + 0.16 * (noise(p * 2.6 + v_seed * 7.0) - 0.5);
	float r = length(p) / edge;
	float grain = noise(p * 7.0 + v_seed * 13.0);
	float body = 1.0 - smoothstep(0.62, 1.0, r + (grain - 0.5) * 0.22);
	float streaks = smoothstep(0.66, 0.9, noise(vec2(cos(angle), sin(angle)) * 3.5 + v_seed * 3.0)) * (1.0 - smoothstep(0.95, 1.25, length(p)));
	float alpha = max(body, streaks * 0.6) * v_fade;
	if (alpha <= 0.004) discard;
	float t = mod(TIME, 3600.0);
	vec3 char_col = mix(vec3(0.006, 0.005, 0.004), vec3(0.07, 0.035, 0.016), smoothstep(0.3, 1.0, r) * 0.85 + grain * 0.15);
	float flecks = smoothstep(0.7, 0.95, noise(p * 11.0 + v_seed * 5.0 + vec2(0.0, t * 0.35))) * (1.0 - smoothstep(0.2, 0.85, r));
	ALBEDO = char_col + vec3(1.0, 0.38, 0.08) * flecks * v_heat * (0.75 + 0.25 * sin(t * 5.0 + v_seed * 20.0));
	ALPHA = alpha * 0.9;
}
"""

var game: LiveGame
## "x,y" -> {x, y, occurredAt (epoch ms), source}; insertion order is oldest first.
var marks := {}
var _clock := 0.0
var _last_count := 0


func _init(live: LiveGame) -> void:
	game = live
	name = "FxwScorchMarks"
	var plane := PlaneMesh.new()
	plane.size = Vector2.ONE
	var material := ShaderMaterial.new()
	material.shader = Shader.new()
	material.shader.code = SHADER
	material.render_priority = 1
	plane.material = material
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_custom_data = true
	multimesh.mesh = plane
	multimesh.instance_count = MAX_DECALS
	multimesh.visible_instance_count = 0
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	custom_aabb = AABB(Vector3(-1e5, -100, -1e5), Vector3(2e5, 200, 2e5))


## parseScorchMark: an untrusted entry, or an empty Dictionary.
static func parse(raw: Variant) -> Dictionary:
	if not (raw is Dictionary):
		return {}
	var x: Variant = raw.get("x")
	var y: Variant = raw.get("y")
	var at: Variant = raw.get("occurredAt")
	if not (x is float or x is int) or not (y is float or y is int) or float(x) != floorf(float(x)) or float(y) != floorf(float(y)) or float(x) < 0 or float(y) < 0:
		return {}
	if not (at is float or at is int):
		return {}
	return {"x": int(x), "y": int(y), "occurredAt": float(at), "source": "siege_engine" if raw.get("source") == "siege_engine" else "bombard"}


## applyScorchMarks: adds marks from SCORCH_MARKS or the history fetch; true when anything changed.
func apply(raw_marks: Variant, now_ms: float) -> bool:
	if not (raw_marks is Array):
		return false
	var changed := false
	for raw: Variant in raw_marks:
		var mark := parse(raw)
		if mark.is_empty() or now_ms - float(mark["occurredAt"]) >= LIFETIME_MS:
			continue
		var key := "%d,%d" % [mark["x"], mark["y"]]
		if marks.has(key) and float(marks[key]["occurredAt"]) >= float(mark["occurredAt"]):
			continue
		marks.erase(key)
		marks[key] = mark
		changed = true
	_prune(now_ms)
	return changed


func _prune(now_ms: float) -> void:
	for key: String in marks.keys():
		if now_ms - float(marks[key]["occurredAt"]) >= LIFETIME_MS:
			marks.erase(key)
	while marks.size() > MAX_MARKS:
		marks.erase(marks.keys()[0])


## backfillScorchMarks: marks burnt while this client was away (public gateway route).
func backfill() -> void:
	var url := String(game.session.get_meta("url", ""))
	if url == "":
		return
	var reply := await FlowHttp.json(self, HTTPClient.METHOD_GET, FlowStore.http_origin(url) + "/world-events/scorch-marks")
	var body: Variant = reply.get("json")
	if int(reply.get("status", 0)) == 200 and body is Dictionary and bool(body.get("ok", false)):
		apply(body.get("marks"), game.session.now_ms())


## scorchMarkStrength: 1 for most of a mark's life, easing to 0 over its last FADE_MS.
static func strength(occurred_at: float, now_ms: float) -> float:
	var remaining := LIFETIME_MS - (now_ms - occurred_at)
	return 0.0 if remaining <= 0.0 else minf(1.0, remaining / FADE_MS)


## scorchMarkHash: stable per-tile 0..1, so each burn keeps its own shape and turn.
static func tile_hash(x: int, y: int, salt := 0) -> float:
	var h := (x * 374761393 + y * 668265263 + salt * 2246822519) & 0xffffffff
	h = _imul(h ^ (h >> 13), 1274126177)
	return float((h ^ (h >> 16)) & 0xffffffff) / 4294967296.0


## Math.imul on 32-bit unsigned values.
static func _imul(a: int, b: int) -> int:
	return ((a & 0xffffffff) * (b & 0xffffffff)) & 0xffffffff


func _process(delta: float) -> void:
	_clock -= delta
	if _clock > 0.0 or (marks.is_empty() and _last_count == 0):
		return
	_clock = REBUILD_S
	var now := game.session.now_ms()
	_prune(now)
	var focus: Vector3 = game.host.rig.focus
	var size := Vector2(game.world.width, game.world.height)
	var count := 0
	for mark: Dictionary in marks.values():
		if count >= MAX_DECALS:
			break
		var power := strength(float(mark["occurredAt"]), now)
		var x := int(mark["x"])
		var y := int(mark["y"])
		if power <= 0.0 or not game.session.tiles.has(game.world.index_of(x, y)):
			continue
		var off := WorldWrap.delta(Vector2(focus.x, focus.z), Vector2(x + 0.5, y + 0.5), size)
		if absf(off.x) > VIEW_RADIUS or absf(off.y) > VIEW_RADIUS:
			continue
		var at := Vector3(focus.x + off.x, 0.0, focus.z + off.y)
		at.y = FxwMarks.height(game, x + 0.5, y + 0.5) + 0.012 + LIFT
		var big := String(mark["source"]) == "siege_engine"
		var scale := (1.25 if big else 0.85) + tile_hash(x, y, 1) * 0.25
		var yaw := tile_hash(x, y, 2) * TAU
		multimesh.set_instance_transform(count, Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3.ONE * scale), at))
		var heat := maxf(0.0, 1.0 - (now - float(mark["occurredAt"])) / EMBER_MS)
		multimesh.set_instance_custom_data(count, Color(power, heat, tile_hash(x, y, 3), 0.0))
		count += 1
	multimesh.visible_instance_count = count
	_last_count = count
