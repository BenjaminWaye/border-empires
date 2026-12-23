class_name FxwTownGrowth
extends Node3D
## A town of ours stepping up a population tier (client-town-tier-upgrade-fx/):
## the old town flattens down into its plate over 0.7 s while the new tier's
## buildings rise out of it, centre first and rippling out to the rim, each
## springing a little past full height, the new marble plate spreading from
## 70% to full size; dust billows round the base. The web does the growth in
## the town shaders (town-growth-shader.ts); here the same vertex maths runs in
## a growth copy of each part's material, on temporary meshes that stand in
## for the town while the map's own instance is held back (hides()).
## Feed line: "<Town> has grown into a <Tier>!" (townTierUpgradeFeedMessage).

const SINK_MS := 700.0
const START_MS := 450.0
const SPREAD_MS := 1500.0
const RISE_MS := 900.0
const TRANSITION_MS := START_MS + SPREAD_MS + RISE_MS
const DUST_MS := TRANSITION_MS + 600.0
const MAX_ACTIVE := 8
const DUST_COLORS := [Color("c9b28f"), Color("b39c7a"), Color("d8c7a8")]
const TIER_RANK := {"SETTLEMENT": 0, "TOWN": 1, "CITY": 2, "GREAT_CITY": 3, "METROPOLIS": 4}
## displayTownPopulationTierLabel.
const TIER_LABEL := {"SETTLEMENT": "Settlement", "TOWN": "Town", "CITY": "City", "GREAT_CITY": "Great City", "METROPOLIS": "Monumental City"}

const SHADER := """
shader_type spatial;
render_mode %s;
uniform vec4 albedo : source_color = vec4(1.0);
uniform float metallic = 0.0;
uniform float roughness = 1.0;
uniform bool srgb_vertex = false;
uniform float age = 0.0;
uniform int mode = 1;
uniform bool plinth = false;
float back_out(float p) { float q = p - 1.0; return 1.0 + 2.0 * q * q * q + q * q; }
void vertex() {
	if (mode == 1) {
		if (plinth) {
			VERTEX.xz *= mix(0.7, 1.0, smoothstep(0.0, %f, age));
		} else {
			float r = clamp(length(VERTEX.xz) / 0.5, 0.0, 1.0);
			float p = clamp((age - %f - r * %f) / %f, 0.0, 1.0);
			if (p <= 0.0) { VERTEX = vec3(0.0); }
			else if (p < 1.0) {
				VERTEX.y *= back_out(p);
				VERTEX.xz += vec2(sin(age * 23.0 + r * 9.0), cos(age * 19.0 + r * 7.0)) * 0.006 * (1.0 - p);
			}
		}
	} else {
		float sp = clamp(age / %f, 0.0, 1.0);
		float sink = 1.0 - sp * sp;
		if (plinth || sink <= 0.0) { VERTEX = vec3(0.0); }
		else {
			VERTEX.y *= sink;
			VERTEX.xz += vec2(sin(age * 41.0), cos(age * 37.0)) * 0.008 * sp;
		}
	}
}
void fragment() {
	vec3 c = COLOR.rgb;
	if (srgb_vertex) { c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
	ALBEDO = albedo.rgb * c;
	METALLIC = metallic;
	ROUGHNESS = roughness;
	%s
}
"""

static var _shaders := {}
static var current: FxwTownGrowth

var game: LiveGame
## index -> {from, to, started (ticks ms), root, materials: Array, puffs: MultiMesh, seed}.
var _active := {}


func _init(live: LiveGame) -> void:
	game = live
	name = "FxwTownGrowth"
	current = self


func _exit_tree() -> void:
	if current == self:
		current = null


## True while the growth stands in for the town at `index`: the map must not draw its own.
static func hides(index: int) -> bool:
	return current != null and current._active.has(index)


static func tier_of(state: Dictionary) -> String:
	var town: Variant = state.get("town")
	if town is Dictionary and town.get("populationTier") != null:
		return String(town["populationTier"])
	return String(state.get("townPopulationTier", ""))


## townTierUpgradeStep: same owner (us) before and after, a strictly higher tier.
static func step(previous: Dictionary, resolved: Dictionary, me: String) -> Array:
	if previous.is_empty() or resolved.is_empty() or me == "":
		return []
	if String(resolved.get("ownerId", "")) != me or String(previous.get("ownerId", "")) != me:
		return []
	var from := String(previous.get("tier", ""))
	var to := tier_of(resolved)
	if not TIER_RANK.has(from) or not TIER_RANK.has(to):
		return []
	return [from, to] if int(TIER_RANK[to]) > int(TIER_RANK[from]) else []


static func feed_line(town_name: String, tier: String) -> String:
	var label := String(TIER_LABEL.get(tier, tier))
	return "%s has grown into a %s!" % [town_name, label] if town_name != "" else "Your town has grown into a %s!" % label


## Starts the growth at `index` (the map has just drawn the new tier there).
func start(index: int, from: String, to: String) -> void:
	finish(index)
	# The result, said on the map and on the Town screen (announceTownTierUpgrade).
	if game.orders.battle.orders != null:
		game.orders.battle.mark(index, HudScreenTownUpgradeConfirm.announce(game.session, index, to))
	var key := "town:%d" % index
	var sites := game.sites
	var to_model := String(LiveGame.TOWN_MODELS.get(to, ""))
	var from_model := String(LiveGame.TOWN_MODELS.get(from, ""))
	if to_model == "" or not sites._placed.has(to_model) or not (sites._placed[to_model] as Dictionary).has(key):
		return
	var placed: Transform3D = sites._placed[to_model][key]
	var root := Node3D.new()
	root.transform = placed
	root.position = WorldWrap.near(placed.origin)
	add_child(root)
	var materials: Array = []
	_add_model(root, from_model, 2, materials)
	_add_model(root, to_model, 1, materials)
	var x := index % game.world.width
	var y := index / game.world.width
	var seed := x * 131 + y * 17  # townGrowthDustSeed
	var puffs := _dust(root, int(TIER_RANK[to]), placed.basis.get_scale().x)
	_active[index] = {"from": from, "to": to, "started": Time.get_ticks_msec(), "root": root, "materials": materials, "puffs": puffs, "seed": seed, "unscale": 1.0 / maxf(placed.basis.get_scale().x, 0.001)}
	while _active.size() > MAX_ACTIVE:
		finish(int(_active.keys()[0]))
	game._draw_site(index)
	game.sites.flush()


func _add_model(root: Node3D, model: String, mode: int, materials: Array) -> void:
	if model == "":
		return
	for part: Array in game.sites.library.parts(model):
		var mesh: Mesh = part[0]
		var node := MeshInstance3D.new()
		node.mesh = mesh
		node.transform = part[1]
		var flat := mesh.get_aabb().end.y <= 0.03
		for surface in mesh.get_surface_count():
			var material := _growth_material(mesh.surface_get_material(surface) as BaseMaterial3D, mode, flat)
			node.set_surface_override_material(surface, material)
			materials.append(material)
		root.add_child(node)


func _growth_material(source: BaseMaterial3D, mode: int, flat: bool) -> ShaderMaterial:
	var see_through := source != null and source.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED
	var key := "see" if see_through else "solid"
	if not _shaders.has(key):
		var shader := Shader.new()
		var modes := "blend_mix, depth_draw_opaque, cull_back" if see_through else "cull_back"
		var alpha := "ALPHA = albedo.a * COLOR.a;" if see_through else ""
		shader.code = SHADER % [modes, (START_MS + 300.0) / 1000.0, START_MS / 1000.0, SPREAD_MS / 1000.0, RISE_MS / 1000.0, SINK_MS / 1000.0, alpha]
		_shaders[key] = shader
	var material := ShaderMaterial.new()
	material.shader = _shaders[key]
	if source != null:
		material.set_shader_parameter("albedo", source.albedo_color)
		material.set_shader_parameter("metallic", source.metallic)
		material.set_shader_parameter("roughness", source.roughness)
		material.set_shader_parameter("srgb_vertex", source.vertex_color_is_srgb)
	material.set_shader_parameter("mode", mode)
	material.set_shader_parameter("plinth", flat)
	return material


## townGrowthDustPuffs: more dust for a bigger jump; one lit icosphere per puff, fading on its own.
func _dust(root: Node3D, rank: int, scale: float) -> MultiMesh:
	var sphere := SphereMesh.new()
	sphere.radius = 1.0
	sphere.height = 2.0
	sphere.radial_segments = 8
	sphere.rings = 4
	var material := StandardMaterial3D.new()
	material.vertex_color_use_as_albedo = true
	material.roughness = 1.0
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	sphere.material = material
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = sphere
	multimesh.instance_count = 8 + maxi(1, rank) * 5
	var node := MultiMeshInstance3D.new()
	node.multimesh = multimesh
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.scale = Vector3.ONE / maxf(scale, 0.001)  # puffs are laid out in tiles, not model units
	root.add_child(node)
	return multimesh


## dustNoise.
static func noise(seed: int, i: int) -> float:
	var v := sin(seed * 12.9898 + i * 78.233) * 43758.5453
	return v - floorf(v)


## townGrowthDustPuffAt: [angle, distance, rise, radius, alpha]; radius 0 while not showing.
static func puff_at(seed: int, i: int, age: float) -> Array:
	var r := 0.25 + noise(seed, i * 4) * 0.75
	var born := START_MS * 0.5 + r * SPREAD_MS + noise(seed, i * 4 + 1) * 300.0
	var life := 1100.0 + noise(seed, i * 4 + 2) * 700.0
	var p := (age - born) / life
	var angle := noise(seed, i * 4 + 3) * TAU
	if p <= 0.0 or p >= 1.0:
		return [angle, 0.0, 0.0, 0.0, 0.0]
	var out := 1.0 - pow(1.0 - p, 2.0)
	var alpha := (p / 0.15 if p < 0.15 else 1.0 - (p - 0.15) / 0.85) * 0.5
	return [angle + p * 0.4, 0.2 + r * 0.3 + out * 0.2, out * 0.16, 0.03 + out * 0.055, alpha]


func finish(index: int) -> void:
	if not _active.has(index):
		return
	(_active[index]["root"] as Node).queue_free()
	_active.erase(index)
	game._draw_site(index)
	game.sites.flush()


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	for index: int in _active.keys():
		var entry: Dictionary = _active[index]
		var age := float(now - int(entry["started"]))
		# The models stand back in the map once the last building stands; the dust settles a little after.
		if age >= DUST_MS or tier_of(game.session.tile(index)) != String(entry["to"]):
			finish(index)
			continue
		for material: ShaderMaterial in entry["materials"]:
			material.set_shader_parameter("age", minf(age, TRANSITION_MS) / 1000.0)
		var puffs: MultiMesh = entry["puffs"]
		for i in puffs.instance_count:
			var dust := puff_at(int(entry["seed"]), i, age)
			var radius: float = dust[3]
			if radius <= 0.0:
				puffs.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * 0.0001), Vector3.ZERO))
				continue
			var at := Vector3(cos(dust[0]) * float(dust[1]), 0.03 + float(dust[2]), sin(dust[0]) * float(dust[1]))
			puffs.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3(radius, radius * 0.8, radius)), at))
			puffs.set_instance_color(i, Color(DUST_COLORS[i % DUST_COLORS.size()], float(dust[4])))
