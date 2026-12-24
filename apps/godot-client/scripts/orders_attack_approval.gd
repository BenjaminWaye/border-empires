class_name OrdersAttackApproval
extends RefCounted
## What a yes to "Attack on the way?" covers (client-waypoint-attack-approval.ts):
## the attacks in the approved route, on the Houses that held that land then.
## Any other attack parks the march until the player approves again.


## The approval in a queue entry's steps, read when the entry is first seen or
## approved again. `owner_at`: Callable(step target Dictionary) -> ownerId or "".
static func from_steps(steps: Variant, me: String, owner_at: Callable) -> Dictionary:
	var owners: Array = []
	var remaining := 0
	if steps is Array:
		for step: Variant in steps:
			if not step is Dictionary or String(step.get("action", "")) != "ATTACK":
				continue
			var owner := String(owner_at.call(step.get("target", {})))
			# Already won: that attack is spent.
			if owner == me:
				continue
			remaining += 1
			if owner != "" and owner not in owners:
				owners.append(owner)
	return {"remaining": remaining, "owners": owners}


## waypointStepApproved: claims always go; a chase may hit Insurgents freely.
static func covers(approval: Dictionary, action: String, owner: String, chasing: bool) -> bool:
	if action != "ATTACK" or (chasing and owner.begins_with("barbarian-")):
		return true
	return int(approval.get("remaining", 0)) > 0 and owner in approval.get("owners", [])


static func spend(approval: Dictionary, action: String) -> void:
	if action == "ATTACK":
		approval["remaining"] = maxi(0, int(approval.get("remaining", 0)) - 1)
