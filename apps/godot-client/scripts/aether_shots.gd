class_name AetherShots
extends RefCounted
## Shots left across our working Aether Towers in range of a tile, for the head
## of the Aether list (ownTowerShotsLeftText, client-observatory-cooldown.ts).

## AETHER_TOWER_BASE_SHOTS and AETHER_TOWER_SHOT_REFILL_MS (aether-tower-shots.ts).
const BASE := 3
const REFILL_MS := 24.0 * 60.0 * 60000.0


static func max_shots(session: LiveSession) -> int:
	var table: Dictionary = BuildCatalogState.data().get("afcEffects", {})
	var mult := 1.0
	for id: Variant in HudScreenBase.as_array(session.player.get("domainIds")):
		var effects: Variant = table.get(String(id))
		if effects is Dictionary:
			mult *= float(effects.get("observatoryShotsMult", 1.0))
	return maxi(1, roundi(BASE * mult))


## "5 of 6 shots", or "" with no tower in range.
static func left_text(session: LiveSession, target: int) -> String:
	var most := max_shots(session)
	var now := session.now_ms()
	var left := 0
	var total := 0
	var ranges := AmbientRangeRings.cast_ranges(session, session.observatory_tiles)
	for index: int in session.observatory_tiles:
		var tile := session.tile(index)
		var tower: Variant = tile.get("observatory")
		if not (tower is Dictionary) or String(tile.get("ownerId", "")) != session.self_id or String(tower.get("status", "")) != "active":
			continue
		if tower.get("siphon") is Dictionary or float(tower.get("suppressedUntil", 0)) > now or _distance(session, index, target) > int(ranges.get(index, -1)):
			continue
		var used := HudScreenBase.as_array(tower.get("shotsUsedAt")).filter(func(at: Variant) -> bool: return float(at) + REFILL_MS > now).size()
		left += maxi(0, most - used)
		total += most
	return "%d of %d shots" % [left, total] if total > 0 else ""


static func _distance(session: LiveSession, a: int, b: int) -> int:
	var width := session.world.width
	var height := session.world.height
	var dx := absi(a % width - b % width)
	var dy := absi(a / width - b / width)
	return maxi(mini(dx, width - dx), mini(dy, height - dy))
