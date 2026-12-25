class_name OrdersAttackApproval
extends RefCounted
## What a yes to "Attack on the way?" covers (client-waypoint-attack-approval.ts):
## the attacks in the approved route, on the Houses that held that land then.
## Any other attack parks the march until the player approves again.


## The approval in a queue entry's steps, read when the entry is first seen or
## approved again. `cursor`: the steps before it are already replayed by the
## server. `owner_at`: Callable(step target Dictionary) -> ownerId or "".
static func from_steps(steps: Variant, me: String, owner_at: Callable, cursor := 0) -> Dictionary:
	var owners: Array = []
	var remaining := 0
	if steps is Array:
		for step: Variant in steps.slice(maxi(0, cursor)):
			if not step is Dictionary or String(step.get("action", "")) != "ATTACK":
				continue
			var owner := String(owner_at.call(step.get("target", {})))
			# Already won: that attack is spent.
			if owner == me:
				continue
			remaining += 1
			# The House the yes named, not whoever took the land since.
			owner = String(step.get("ownerId", owner))
			if owner != "" and owner not in owners:
				owners.append(owner)
	return {"remaining": remaining, "owners": owners}


## waypointStepApproved: claims always go; a chase may hit Insurgents freely.
static func covers(approval: Dictionary, action: String, owner: String, chasing: bool) -> bool:
	if action != "ATTACK" or (chasing and owner.begins_with("barbarian-")):
		return true
	return int(approval.get("remaining", 0)) > 0 and owner in approval.get("owners", [])


## True when it used up an approved attack (a chase's fights with Insurgents don't).
static func spend(approval: Dictionary, action: String, owner := "", chasing := false) -> bool:
	if action != "ATTACK" or (chasing and owner.begins_with("barbarian-")) or int(approval.get("remaining", 0)) <= 0:
		return false
	approval["remaining"] = int(approval["remaining"]) - 1
	return true


## approvedWireSteps: the planned steps up to the first attack the approval
## doesn't cover, so the server never replays one the player didn't approve.
static func covered_steps(steps: Array, approval: Dictionary, chasing: bool) -> Array:
	var budget := approval.duplicate(true)
	var out: Array = []
	for step: Dictionary in steps:
		var owner := String(step.get("ownerId", ""))
		if not covers(budget, String(step["action"]), owner, chasing):
			break
		spend(budget, String(step["action"]), owner, chasing)
		out.append(step)
	return out
