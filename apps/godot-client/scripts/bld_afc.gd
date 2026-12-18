class_name BldAfc
extends RefCounted
## AFC geometry rules shared by the map and the join drop (rows M57, M58):
## the eight module sockets (client-map-3d-fabrication-complex.ts
## moduleSocketAttachments), the deployment pose of the bays and the four
## stabilizer legs (client-map-3d-afc-deployment.ts, -afc-legs.ts), the join
## drop's unfolding timeline (client-afc-join-drop-timeline.ts
## afcJoinDeploymentPose), and which baked module docks for which tech
## (client-map-3d-afc-module-family.ts; anything else gets the generic
## cartridge so an unlocked module is never invisible).

const SOCKET_COUNT := 8
const SOCKET_RING_RADIUS := 1.28
const STOWED_BAY_RADIUS := 0.25
const MODULE_DOCK_HEIGHT := 0.04
const CABLE_START := 0.47
const CABLE_BAKED_LENGTH := 0.68
const SHOULDER := Vector2(0.33, 0.78)
const ELBOW := Vector2(0.64, 0.88)
const WRIST := Vector2(1.14, 0.18)
const MODULE_TECHS := [
	"trade", "masonry", "leatherworking", "crystal-lattices", "workshops", "siegecraft", "logistics", "harborcraft",
	"terrain-engineering", "navigation", "aeronautics", "radar", "matterwright-retort", "alchemy", "fortified-walls",
	"steelworking", "muster-discipline", "muster-command", "global-trade-networks", "conveyor-networks",
	"remade-concordat", "advanced-synthetication",
]


static func module_model(tech: String) -> String:
	return "bld-afc-module-" + (tech if tech in MODULE_TECHS else "generic")


static func bay_radius(deployment: float) -> float:
	return STOWED_BAY_RADIUS + deployment * (SOCKET_RING_RADIUS - STOWED_BAY_RADIUS)


static func bay_height(deployment: float) -> float:
	return 0.25 + deployment * 0.75


## deploymentEase: smoothstep on 0..1.
static func smooth(t: float) -> float:
	var p := clampf(t, 0.0, 1.0)
	return p * p * (3.0 - 2.0 * p)


## [arms, bays] for `landed` ms after impact: arms plant, then the bays slide out.
static func join_pose(landed: float) -> Vector2:
	return Vector2(smooth((landed - 100.0) / 1050.0), smooth((landed - 1150.0) / 1500.0))


## Socket k in AFC-local space: on the bay pad, facing outward.
static func socket(k: int, bays := 1.0) -> Transform3D:
	var a := k * PI / 4.0
	var r := bay_radius(bays)
	return Transform3D(Basis(Vector3.UP, -a), Vector3(cos(a) * r, MODULE_DOCK_HEIGHT * bay_height(bays), sin(a) * r))


static func bay(k: int, bays: float) -> Transform3D:
	var a := k * PI / 4.0
	var r := bay_radius(bays)
	return Transform3D(Basis(Vector3.UP, -a).scaled_local(Vector3(1.0, bay_height(bays), 1.0)), Vector3(cos(a) * r, 0.0, sin(a) * r))


## The pair of conduits behind bay k; they only reel out once the bay clears the base disc.
static func cable(k: int, bays: float) -> Variant:
	var length := bay_radius(bays) - 0.6
	if length <= 0.0:
		return null
	var a := k * PI / 4.0
	return Transform3D(Basis(Vector3.UP, -a).scaled_local(Vector3(length / CABLE_BAKED_LENGTH, 1.0, 1.0)), Vector3(cos(a), 0.0, sin(a)) * CABLE_START)


static func _rotate(from: Vector2, to: Vector2, start: Vector2, angle: float) -> Vector2:
	var d := to - from
	return start + Vector2(d.x * cos(angle) - d.y * sin(angle), d.x * sin(angle) + d.y * cos(angle))


## afcLegPose: transforms of leg `leg`'s upper, shin and toe segments (radius, height hinges).
static func leg(leg_index: int, arms: float) -> Array:
	var fold := 1.0 - arms
	var shoulder_tilt := fold * 1.12
	var shin_tilt := fold * -0.55
	var knee := _rotate(SHOULDER, ELBOW, SHOULDER, shoulder_tilt)
	var ankle := _rotate(ELBOW, WRIST, knee, shin_tilt)
	var yaw := Basis(Vector3.UP, -(PI / 8.0 + leg_index * PI / 2.0))
	var at := func(hinge: Vector2, tilt: float) -> Transform3D:
		return Transform3D(yaw, Vector3.ZERO) * Transform3D(Basis(Vector3.BACK, tilt), Vector3(hinge.x, hinge.y, 0.0))
	return [at.call(SHOULDER, shoulder_tilt), at.call(knee, shin_tilt), at.call(ankle, 0.0)]
