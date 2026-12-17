class_name AmbientKit
extends RefCounted
## Small shared pieces for the ambient map layers (ambient_*.gd): flat
## unshaded materials, instanced layers, tile ground heights and a few web
## rules several layers read (owner colours, what the player can see).

## MARKER_RISE_ABOVE_HEIGHTFIELD on the web.
const RISE := 0.012


static func material(color: Color, alpha: float, additive := false, no_depth := false, priority := 0) -> StandardMaterial3D:
	var out := StandardMaterial3D.new()
	out.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	out.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	out.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	out.cull_mode = BaseMaterial3D.CULL_DISABLED
	out.albedo_color = Color(color, alpha)
	out.render_priority = priority
	if additive:
		out.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	if no_depth:
		out.no_depth_test = true
	return out


## An instanced layer under `parent`; `colors` turns on per-instance colour.
static func layer(parent: Node, mesh: Mesh, mat: Material, colors := false, custom := false) -> MultiMeshInstance3D:
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = colors
	multimesh.use_custom_data = custom
	multimesh.mesh = mesh
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	instance.material_override = mat
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(instance)
	return instance


## A flat square of `size` tiles lying on the ground.
static func flat(size: Vector2) -> PlaneMesh:
	var plane := PlaneMesh.new()
	plane.size = size
	return plane


## Ground height at a point (sea counts as 0).
static func ground(world: WorldData, x: float, z: float) -> float:
	return maxf(world.height_at(x, z), 0.0)


## A tile's centre on the ground.
static func centre(world: WorldData, index: int, lift := RISE) -> Vector3:
	var x := index % world.width + 0.5
	var z := index / world.width + 0.5
	return Vector3(x, ground(world, x, z) + lift, z)


## Mean height of a tile's four corners (tileCornerMeanY).
static func corner_mean(world: WorldData, x: int, y: int) -> float:
	return (ground(world, x, y) + ground(world, x + 1, y) + ground(world, x, y + 1) + ground(world, x + 1, y + 1)) * 0.25


## A tile in sight right now: known and not fogged (tileVisibilityStateAt "visible").
static func visible_tile(session: LiveSession, index: int) -> bool:
	var state: Variant = session.tiles.get(index)
	return state is Dictionary and not state.is_empty() and not bool(state.get("fogged", false))


static func owner_color(session: LiveSession, owner_id: String) -> Color:
	var territory := session.territory
	return territory.colors[territory.empire_for(owner_id)] if owner_id != "" and territory != null else Color("8a8f98")


static func wrap_index(world: WorldData, x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


## easeOutCubic.
static func ease_out_cubic(t: float) -> float:
	return 1.0 - pow(1.0 - t, 3.0)
