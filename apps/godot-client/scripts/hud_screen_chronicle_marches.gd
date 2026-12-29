class_name HudScreenChronicleMarches
extends RefCounted
## Marches the player left running that have not reached their target, for the "Since you last looked"
## headline (client-hud-v2-chronicle-open-marches.ts).

## Lines before the headline would crowd out the rest.
const SHOWN := 2


## The player's marches ordered before `since` whose target is not theirs, nearest to done first: flags still
## marching, and flags whose march ended for want of a route after `stopped_after` (those are back on Hold).
static func open(session: LiveSession, since: float, stopped_after: float) -> Array:
	var world := session.world
	if world == null:
		return []
	var targets := {}
	var own := PackedInt32Array()
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) == session.self_id:
			own.append(index)
		var muster := HudScreenBase.as_dict(tile.get("muster"))
		if String(muster.get("ownerId", "")) != session.self_id or not muster.has("setAt") or float(muster["setAt"]) >= since:
			continue
		var target := MarchTally.march_target(muster) if String(muster.get("mode", "")) == "MARCH" else MarchTally.NOWHERE
		var stopped := HudScreenBase.as_dict(muster.get("marchStopped"))
		if target == MarchTally.NOWHERE and float(stopped.get("at", 0)) > stopped_after:
			target = Vector2i(int(stopped["x"]), int(stopped["y"]))
		if target != MarchTally.NOWHERE and String(session.tile(world.index_of(target.x, target.y)).get("ownerId", "")) != session.self_id:
			targets[target] = true
	if own.is_empty():
		return []
	var out: Array = []
	for target: Vector2i in targets:
		var short := 1 << 30
		for index: int in own:
			short = mini(short, ReachDisk.chebyshev(world, index % world.width, index / world.width, target.x, target.y))
		out.append({"x": target.x, "y": target.y, "name": _name(session.tile(world.index_of(target.x, target.y)), target), "short": short})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["short"] < b["short"])
	return out


static func _name(tile: Dictionary, at: Vector2i) -> String:
	var town := String(HudScreenBase.as_dict(tile.get("town")).get("name", ""))
	if town != "":
		return town
	if String(tile.get("ownerId", "")).begins_with("barbarian") and String(tile.get("ownershipState", "")) == "SETTLED":
		return "the Insurgent camp"
	return "(%d, %d)" % [at.x, at.y]


## "March on Aelmere Rise: 3 tiles short · 1,525 manpower spent on all attacks.", as [text, figure] parts.
static func lines(marches: Array, attack_cost: float) -> Array:
	var shown := marches.slice(0, SHOWN)
	var out: Array = []
	for at: int in shown.size():
		var march: Dictionary = shown[at]
		var cost := " · %s manpower spent on all attacks" % HudScreenBase.num(roundf(attack_cost)) if at == shown.size() - 1 and roundf(attack_cost) > 0.0 else ""
		out.append([["March on ", ""], [march["name"], "at:%d,%d" % [march["x"], march["y"]]], [": %d tile%s short%s." % [march["short"], "" if march["short"] == 1 else "s", cost], ""]])
	return out
