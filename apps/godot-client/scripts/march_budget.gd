class_name MarchBudget
extends RefCounted
## How a march shares out its commitment (packages/shared march-budget.ts, client-march-budget.ts): a garrisoned
## tile on the way gets a quarter of it, or double its floor when that is more; the target gets what is left.

const STEP_SHARE := 0.25
const STEP_FLOOR_MULT := 2.0


## marchStepCommit. Undefended frontier just costs its floor.
static func step_commit(tile: Dictionary, commit: float, floor_mp: float, now_ms: float) -> float:
	if String(tile.get("ownershipState", "")) == "SETTLED":
		return maxf(floor_mp, minf(commit, maxf(floor_mp * STEP_FLOOR_MULT, floorf(commit * STEP_SHARE + 0.5))))
	if MarchOdds.eligible(tile, now_ms):
		return maxf(floor_mp, floorf(commit * floor_mp / OrdersState.ATTACK_COST + 0.5))
	return floor_mp


## marchCommitAfterStep: only what the pool can't put back comes off.
static func after_step(commit: float, spent: float, held: float, pool: float, target_floor: float) -> float:
	var before := maxf(0.0, held + pool)
	var lost := minf(commit, before) - minf(commit, maxf(0.0, before - spent))
	return maxf(minf(commit, target_floor), floorf(commit - lost))


## marchBudget. `fights`: tile indexes on the way, the target left out. `pool` below 0 means unknown: enough.
## Returns {ratios: {index: commitment over floor}, fights, spent, left}.
static func plan(fights: Array, target: int, commit: float, held: float, pool: float, tile_of: Callable, floor_of: Callable, now_ms: float) -> Dictionary:
	var ratios := {}
	var left := commit
	var in_pool := pool
	var spent := 0.0
	for index: int in fights:
		var tile: Dictionary = tile_of.call(index)
		var floor_mp := float(floor_of.call(index))
		var step := step_commit(tile, left, floor_mp, now_ms)
		ratios[index] = step / floor_mp if MarchOdds.eligible(tile, now_ms) else 1.0
		spent += step
		if pool >= 0.0:
			left = after_step(left, step, held, in_pool, float(floor_of.call(target)))
			in_pool -= step
	return {"ratios": ratios, "fights": fights.size(), "spent": spent, "left": left}


## marchBudgetLine.
static func line(budget: Dictionary, target_is_fight: bool) -> String:
	var fights := int(budget["fights"])
	if fights == 0:
		return ""
	var way := "On the way: %d %s, ~%d manpower." % [fights, "fight" if fights == 1 else "fights", roundi(budget["spent"])]
	return "%s ~%d left for the target." % [way, roundi(budget["left"])] if target_is_fight else way
