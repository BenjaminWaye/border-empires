class_name BldAfcRig
extends Node3D
## The landing AFC of the join drop with its arms and bays able to unfold
## (client-map-3d-afc-drop-fx.ts redraws its AFC with afcJoinDeploymentPose
## each frame after impact). Built from the web's landing model baked in
## rigid parts (tools/bld-bake.mts: bld-afc-rig-*): the core, one bay, one
## cable pair, and each leg's three segments. One MultiMesh per part; set_pose
## moves the eight bays, sixteen cables and four legs. Docked modules appear
## once the bays are more than 0.3 out, as on the web.

const PARTS := ["core", "bay", "cable", "upper", "shin", "toe"]

var _parts := {}  # part -> Array of MultiMesh, one per mesh part
var _base := {}  # part -> Array of Transform3D (the glb node transform of each mesh part)
var _module_nodes: Array = []
var _pose := Vector2(-1, -1)


## Null when the rig parts were not exported (tools/export-models.mts).
static func make(library: ModelLibrary, modules: Array) -> BldAfcRig:
	for part: String in PARTS:
		if not library.has("bld-afc-rig-" + part):
			return null
	var rig := BldAfcRig.new()
	rig._build(library, modules)
	return rig


func _build(library: ModelLibrary, modules: Array) -> void:
	name = "BldAfcRig"
	var counts := {"core": 1, "bay": BldAfc.SOCKET_COUNT, "cable": BldAfc.SOCKET_COUNT, "upper": 4, "shin": 4, "toe": 4}
	for part: String in PARTS:
		var meshes: Array = []
		var bases: Array = []
		for entry: Array in library.parts("bld-afc-rig-" + part):
			var multimesh := MultiMesh.new()
			multimesh.transform_format = MultiMesh.TRANSFORM_3D
			multimesh.mesh = entry[0]
			multimesh.instance_count = counts[part]
			var node := MultiMeshInstance3D.new()
			node.multimesh = multimesh
			node.custom_aabb = AABB(Vector3(-2, -1, -2), Vector3(4, 3, 4))
			add_child(node)
			meshes.append(multimesh)
			bases.append(entry[1])
		_parts[part] = meshes
		_base[part] = bases
	_set_all("core", [Transform3D.IDENTITY])
	for i in mini(modules.size(), BldAfc.SOCKET_COUNT):
		var model := BldAfc.module_model(String(modules[i]))
		var holder := Node3D.new()
		for entry: Array in library.parts(model):
			var mesh := MeshInstance3D.new()
			mesh.mesh = entry[0]
			mesh.transform = entry[1]
			holder.add_child(mesh)
		holder.visible = false
		add_child(holder)
		_module_nodes.append(holder)
	set_pose(0.0, 0.0)


## arms, bays: 0 stowed .. 1 deployed.
func set_pose(arms: float, bays: float) -> void:
	if is_equal_approx(arms, _pose.x) and is_equal_approx(bays, _pose.y):
		return
	_pose = Vector2(arms, bays)
	var bay_at: Array = []
	var cable_at: Array = []
	for k in BldAfc.SOCKET_COUNT:
		bay_at.append(BldAfc.bay(k, bays))
		var cable: Variant = BldAfc.cable(k, bays)
		cable_at.append(cable if cable != null else Transform3D(Basis.from_scale(Vector3.ZERO), Vector3.ZERO))
	_set_all("bay", bay_at)
	_set_all("cable", cable_at)
	var segments := [[], [], []]
	for leg_index in 4:
		var pose := BldAfc.leg(leg_index, arms)
		for s in 3:
			segments[s].append(pose[s])
	_set_all("upper", segments[0])
	_set_all("shin", segments[1])
	_set_all("toe", segments[2])
	for k in _module_nodes.size():
		var holder: Node3D = _module_nodes[k]
		holder.visible = bays > 0.3
		holder.transform = BldAfc.socket(k, bays)


func _set_all(part: String, transforms: Array) -> void:
	var meshes: Array = _parts[part]
	for m in meshes.size():
		var multimesh: MultiMesh = meshes[m]
		for i in transforms.size():
			multimesh.set_instance_transform(i, (transforms[i] as Transform3D) * (_base[part][m] as Transform3D))
