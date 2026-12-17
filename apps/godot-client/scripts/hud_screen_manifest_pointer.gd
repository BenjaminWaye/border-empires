class_name HudScreenManifestPointer
extends RefCounted
## The "Manufactory +10 each →" pointer under a Manifest the player is short of
## coin for (client-hud-v2-manufactory-pointer.ts, fed by the tracker's scan in
## client-hud-v2-next-step-sources.ts): the nearest settled town of ours, past
## Settlement, with an open support plot, once the Manufactory is researched,
## a FOOD slot is free and the manpower for one is in the pool. Tapping it goes
## to the map and selects that town.

const MANUFACTORY_MANPOWER := 150.0
const MAX_RING := 2


## The town's tile index, or -1 when no town can take a Manufactory now.
static func town(session: LiveSession, orders: OrdersState) -> int:
	if session.world == null or not _unlocked(session):
		return -1
	if float(session.player.get("manpower", 0)) < _manpower_cost(session):
		return -1
	var me := session.self_id
	var busy := _busy(session, orders)
	var best := -1
	for index: int in session.own_towns:
		var tile := session.tile(index)
		var tier := String(HudScreenBase.as_dict(tile.get("town")).get("populationTier", ""))
		if bool(tile.get("fogged", false)) or String(tile.get("ownerId", "")) != me or tier == "" or tier == "SETTLEMENT" or String(tile.get("ownershipState", "")) != "SETTLED":
			continue
		if not _has_open_plot(session, index, tier, busy):
			continue
		if best < 0 or _distance(session, index) < _distance(session, best):
			best = index
	return best


## The Manufactory's Manifest is held and a FOOD slot is free for it.
static func _unlocked(session: LiveSession) -> bool:
	for tech: Variant in session.tech_catalog:
		if not (tech is Dictionary) or not session.has_tech(String(tech.get("id", ""))):
			continue
		for unlock: Dictionary in HudScreenManifestData.unlocks(tech):
			if unlock["kind"] == "structure" and unlock["key"] == "MANUFACTORY":
				return not HudScreenManifestData.slot_needs(session, [unlock]).has("MANUFACTORY")
	return false


## structureManpowerCostForState: 150 times every held cost multiplier.
static func _manpower_cost(session: LiveSession) -> float:
	var mult := 1.0
	var held := HudScreenBase.as_array(session.player.get("techIds")) + HudScreenBase.as_array(session.player.get("domainIds"))
	for item: Variant in session.tech_catalog + session.domain_catalog:
		if item is Dictionary and item.get("id") in held:
			var value: Variant = HudScreenBase.as_dict(item.get("effects")).get("structureBuildManpowerCostMult")
			if (value is float or value is int) and float(value) > 0.0:
				mult *= float(value)
	return maxf(0.0, roundf(MANUFACTORY_MANPOWER * mult))


static func _radius(tier: String) -> int:
	return 2 if tier in ["CITY", "GREAT_CITY", "METROPOLIS"] else 1


static func _wrap(session: LiveSession, x: int, y: int) -> int:
	var world := session.world
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


## townTileOpenPlotReason is empty: no known plots, or one open.
## The web's in-progress set: queued builds and garrisons (devQueue),
## garrisons under way (pendingSettlements) and auto-garrison targets, plus
## captures in flight.
static func _busy(session: LiveSession, orders: OrdersState) -> Dictionary:
	var busy := {}
	var width: int = session.world.width
	var mark := func(x: int, y: int) -> void: busy[session.world.index_of(posmod(x, width), posmod(y, session.world.height))] = true
	if orders != null:
		for entry: Variant in orders.dev_queue():
			var key := String(entry.get("tileKey", "")) if entry is Dictionary else ""
			if key.contains(","):
				mark.call(int(key.get_slice(",", 0)), int(key.get_slice(",", 1)))
		for entry: Variant in orders.settles():
			if entry is Dictionary and entry.has("x") and entry.has("y"):
				mark.call(int(entry["x"]), int(entry["y"]))
		for capture: Variant in orders.captures.values():
			if capture is Dictionary and int(capture.get("target", -1)) >= 0:
				busy[int(capture["target"])] = true
	for entry: Variant in HudScreenBase.as_array(session.player.get("autoSettlementQueue")):
		if entry is Dictionary and entry.has("x") and entry.has("y"):
			mark.call(int(entry["x"]), int(entry["y"]))
	for action: Variant in session.actions.values():
		busy[int(action.get("target", -1))] = true
	return busy


static func _has_open_plot(session: LiveSession, town: int, tier: String, busy: Dictionary) -> bool:
	var width: int = session.world.width
	var plots := 0
	var radius := _radius(tier)
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var index := _wrap(session, town % width + dx, town / width + dy)
			var tile := session.tile(index)
			if tile.is_empty() or tile.has("town") or String(tile.get("terrain", "")) != "LAND":
				continue
			var owner := String(tile.get("ownerId", ""))
			if owner != "" and owner != session.self_id:
				continue
			if _landmark_near(session, index) or _assigned_town(session, index) != town:
				continue
			plots += 1
			var built := owner == session.self_id and (tile.has("afc") or tile.has("observatory") or tile.has("siegeBattery") or tile.has("economicStructure"))
			if not built and not busy.has(index) and owner == session.self_id and String(tile.get("ownershipState", "")) == "SETTLED":
				return true
	return plots == 0


## landmarkConstructionBlocker: an AFC or relic in the 3x3 around the tile.
static func _landmark_near(session: LiveSession, index: int) -> bool:
	var width: int = session.world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var tile := session.tile(_wrap(session, index % width + dx, index / width + dy))
			if tile.has("afc") or tile.has("naturalWonder"):
				return true
	return false


## assignedTownForSupportTile: the nearest of our settled towns whose ring
## reaches the tile; ties go to the lower x, then the lower y.
static func _assigned_town(session: LiveSession, index: int) -> int:
	var width: int = session.world.width
	var best := -1
	var best_distance := 99
	for dy in range(-MAX_RING, MAX_RING + 1):
		for dx in range(-MAX_RING, MAX_RING + 1):
			if dx == 0 and dy == 0:
				continue
			var at := _wrap(session, index % width + dx, index / width + dy)
			var tile := session.tile(at)
			var tier := String(HudScreenBase.as_dict(tile.get("town")).get("populationTier", ""))
			if tier == "" or tier == "SETTLEMENT" or String(tile.get("ownerId", "")) != session.self_id or String(tile.get("ownershipState", "")) != "SETTLED":
				continue
			var distance := maxi(absi(dx), absi(dy))
			if distance > _radius(tier):
				continue
			var x := at % width
			var y := at / width
			if best < 0 or distance < best_distance or (distance == best_distance and (x < best % width or (x == best % width and y < best / width))):
				best = at
				best_distance = distance
	return best


## Wrap-aware steps from home, so the nearest town wins.
static func _distance(session: LiveSession, index: int) -> int:
	if session.home < 0:
		return 0
	var world := session.world
	var gap := func(a: int, b: int, size: int) -> int: return mini(absi(a - b), size - absi(a - b))
	return int(gap.call(index % world.width, session.home % world.width, world.width)) + int(gap.call(index / world.width, session.home / world.width, world.height))
