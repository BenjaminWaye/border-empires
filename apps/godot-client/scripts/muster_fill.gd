class_name MusterFill
extends RefCounted
## What a muster flag gives back, holds and still needs, as the web says it:
## Disband's refund after the pool's cap (client-muster-disband-refund.ts),
## the fill time on a refused attack (client-muster-blocked-fill.ts) and what
## an attack's flag holds from the pool (client-muster-fill-eta.ts
## attackFlagHoldsNote). A flag that stopped short or awaits orders draws
## nothing until it gets new orders (the server's muster-fill-pause.ts).


static func paused(muster: Dictionary) -> bool:
	return muster.get("marchStopped") is Dictionary or muster.get("awaitingOrders") is Dictionary


## Manpower a minute a flag draws: the server's figure, else its share of the base rate.
static func rate(muster: Dictionary, flag_count: int, base := MarchNotes.MUSTER_BASE_RATE_PER_MIN) -> float:
	return float(muster.get("ratePerMin", base / maxf(1.0, flag_count)))


## The rate once an attack has reused the flag: that resumes a paused one, whose own rate reads 0.
static func attack_rate(muster: Dictionary, flag_count: int, base := MarchNotes.MUSTER_BASE_RATE_PER_MIN) -> float:
	return rate({} if paused(muster) else muster, flag_count, base)


## musterDisbandRefund: the server credits up to the pool's ceiling, max(cap, pool).
static func disband_refund(staged: int, pool: float, pool_cap: float) -> int:
	return int(floor(maxf(0.0, minf(staged, maxf(pool_cap, pool) - pool))))


static func disband_cost(staged: int, refund: int) -> String:
	if refund >= staged:
		return "Returns %d MP" % refund
	return "Returns %d MP · pool %s" % [refund, "near full" if refund > 0 else "full"]


static func disband_detail(staged: int, refund: int) -> String:
	if refund >= staged:
		return "Return %d manpower to your pool and remove the flag." % refund
	return "Return %d of %d manpower and remove the flag. Your pool is %s its cap, so %d is lost." % [refund, staged, "near" if refund > 0 else "at", staged - refund]


## blockedAttackFillNote: `muster` is the flag the refused attack would use ({} when none), `available` what it can spend.
static func blocked_note(muster: Dictionary, available: int, needed: int, flag_count: int, pool: float, base := MarchNotes.MUSTER_BASE_RATE_PER_MIN) -> String:
	if muster.is_empty() or available >= needed:
		return ""
	if paused(muster):
		return "Flag paused: give it orders"
	var short := float(needed - available)
	var per_min := rate(muster, flag_count, base)
	if per_min <= 0.0 or pool < short:
		return "Flag waits for manpower"
	return "Flag fills in ~%s" % MarchNotes.duration_text(int(ceil(short / per_min)))


## explainActionFailureFromServer's INSUFFICIENT_MUSTER: the server says "need 120 mustered manpower…".
static func needed_in(message: String) -> int:
	var found := RegEx.create_from_string("need (\\d+)").search(message)
	return int(found.get_string(1)) if found != null else 0


static func blocked_text(needed: int, fill: String) -> String:
	return "Attack blocked: %s manpower mustered on a flag within 10 tiles.%s" % ["needs %d" % needed if needed > 0 else "not enough", " %s." % fill if fill != "" else ""]


## attackFlagHoldsNote: the flag's cap grown to fit the commitment, or its
## spending limit when lower (musterFillCeiling; a march ignores the limit).
static func holds_line(manpower_cap: float, muster: Dictionary, commit: float) -> String:
	var ceiling := float(MarchNotes.flag_fill(manpower_cap, float(muster.get("capLevel", 0)), commit))
	var limit := float(muster.get("spendCap", 0))
	if String(muster.get("mode", "HOLD")) != "MARCH":
		ceiling = maxf(float(muster.get("amount", 0)), minf(ceiling, limit) if limit > 0.0 else ceiling)
	return "Flag holds up to %d MP from your pool" % int(floor(ceiling)) if ceiling >= 1.0 else ""
