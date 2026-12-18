class_name ChargeFit
extends RefCounted
## Where "Show on map" puts the camera (client-house-charges-fit.ts): centred
## on the whole goal (both towns of a Charter, a region's explored ground, a
## search circle) and pulled back just enough to hold all of it, never closer
## than the player already is. It frames only what the map draws: an
## unscouted town counts as its rough circle, never its exact tile. The web
## works in zoom steps and a fixed tilt; this works out the camera distance
## from the strategy camera's own tilt and field of view.

const SEEN_RADIUS := 2.0
## The share of the view the goal may fill: the phone HUD covers the top and bottom bands.
const USABLE_WIDTH := 0.8
const USABLE_HEIGHT := 0.55
## With nothing scouted the view is only a search circle in fog, so it never pulls back past this.
const UNSCOUTED_DISTANCE := 30.0
## The web widens to zoom 10 and holds an unscouted view at zoom 28 (30 tiles of camera distance here), so
## the scouted limit is 30 * 28 / 10.
const MAX_DISTANCE := 84.0


## The circles the map draws for this charge: [{x, y, radius}] in world tiles, scouted ones first.
static func discs(st: ChargeState, charge: Dictionary, found: Array) -> Array:
	var world := st.session.world
	if not found.is_empty():
		return found.map(func(at: Vector2) -> Dictionary: return {"x": at.x, "y": at.y, "radius": SEEN_RADIUS})
	if charge.get("areaTileKeys") is Array:
		var seen: Array = []
		for key: Variant in charge["areaTileKeys"]:
			if ChargeGuide.explored_key(st.session, String(key)):
				var parts := String(key).split(",")
				seen.append({"x": float(parts[0]), "y": float(parts[1]), "radius": 1.0})
		return seen if not seen.is_empty() else [charge["searchCircle"]]
	var targets: Array = charge["targets"]
	var kind := String(charge["kind"])
	if targets.is_empty() or kind == "CORRECTION" or kind == "METROPOLIS":
		return [charge["searchCircle"]]
	var near: Array = []
	var far: Array = []
	for target: Dictionary in targets:
		if ChargeGuide.explored(st.session, float(target["x"]), float(target["y"])):
			near.append({"x": float(target["x"]), "y": float(target["y"]), "radius": SEEN_RADIUS})
		else:
			far.append(ChargeGuide.rough_circle(String(charge["id"]), target, float(world.width), float(world.height)))
	return near + far


static func has_scouted_ground(st: ChargeState, charge: Dictionary, found: Array) -> bool:
	if not found.is_empty():
		return true
	if charge.get("areaTileKeys") is Array:
		for key: Variant in charge["areaTileKeys"]:
			if ChargeGuide.explored_key(st.session, String(key)):
				return true
		return false
	var kind := String(charge["kind"])
	if (charge["targets"] as Array).is_empty() or kind == "CORRECTION" or kind == "METROPOLIS":
		return false
	for target: Dictionary in charge["targets"]:
		if ChargeGuide.explored(st.session, float(target["x"]), float(target["y"])):
			return true
	return false


## Half the ground the camera shows either side of the centre at `distance`: x across, y towards the camera.
static func extents(camera: StrategyCamera, distance: float, view: Vector2) -> Vector2:
	var t := inverse_lerp(StrategyCamera.MIN_DISTANCE, StrategyCamera.MAX_DISTANCE, distance)
	var pitch := lerpf(deg_to_rad(38.0), deg_to_rad(74.0), pow(t, 0.6))
	var half := deg_to_rad(camera.camera.fov) / 2.0
	var near_reach := distance * cos(pitch) - distance * sin(pitch) / tan(pitch + half)
	return Vector2(distance * tan(half) * (view.x / maxf(view.y, 1.0)) * USABLE_WIDTH, near_reach * USABLE_HEIGHT)


## Sets the highlight's camera: centre and distance that show the whole charge.
static func frame(st: ChargeState, charge: Dictionary) -> void:
	if st.game == null or st.game.host == null or st.session.world == null:
		return
	var world := st.session.world
	var w := float(world.width)
	var h := float(world.height)
	var found := ChargeGuide.correction_frame_points(st, charge)
	var all := discs(st, charge, found)
	var anchor: Dictionary = all[0]
	var min_x := INF
	var max_x := -INF
	var min_y := INF
	var max_y := -INF
	for disc: Dictionary in all:
		var dx := ChargeGuide.delta(float(anchor["x"]), float(disc["x"]), w)
		var dy := ChargeGuide.delta(float(anchor["y"]), float(disc["y"]), h)
		min_x = minf(min_x, dx - float(disc["radius"]))
		max_x = maxf(max_x, dx + float(disc["radius"]))
		min_y = minf(min_y, dy - float(disc["radius"]))
		max_y = maxf(max_y, dy + float(disc["radius"]))
	var centre := Vector2((min_x + max_x) / 2.0, (min_y + max_y) / 2.0)
	var rig: StrategyCamera = st.game.host.rig
	var view := st.game.host.get_viewport().get_visible_rect().size
	var need := Vector2(maxf(0.5, (max_x - min_x) / 2.0), maxf(0.5, (max_y - min_y) / 2.0))
	var current := rig._goal_distance
	var widest := MAX_DISTANCE if has_scouted_ground(st, charge, found) else maxf(current, UNSCOUTED_DISTANCE)
	var distance := current
	while distance < widest:
		var seen := extents(rig, distance, view)
		if seen.x >= need.x and seen.y >= need.y:
			break
		distance = minf(widest, distance * 1.04)
	var seen_now := extents(rig, distance, view)
	var keep := Vector2(maxf(0.0, seen_now.x - float(anchor["radius"])), maxf(0.0, seen_now.y - float(anchor["radius"])))
	centre = Vector2(clampf(centre.x, -keep.x, keep.x), clampf(centre.y, -keep.y, keep.y))
	var at := Vector2(fposmod(roundf(float(anchor["x"]) + centre.x), w), fposmod(roundf(float(anchor["y"]) + centre.y), h))
	rig.fly_to(Vector3(at.x + 0.5, 0.0, at.y + 0.5), distance)
