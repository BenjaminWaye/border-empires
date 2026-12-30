class_name BeaconPlace
extends RefCounted
## Relay Beacon placement inside the placement bar (OrdersPlace with
## structure "RELAY_BEACON"): which tiles take a beacon, what Confirm costs
## and runs, the label and confirm-pill text, and the reach it would add,
## drawn by BeaconReachOverlay. Ports client-relay-beacon-placement.ts
## (isRelayBeaconPlacementTarget, relayBeaconPlacementCost(Label),
## startRelayBeaconChain), client-building-placement.ts (the Relay Beacon
## branch), client-beacon-reach-expansion.ts and client-relay-beacon-toward.ts.

const PICK := "pick a highlighted tile"
const NO_SITE := "No beacon site in reach"
const TOWARD_LABEL := "Relay Beacon toward here"
## client-relay-beacon-site.ts scoring.
const VALUABLE_WEIGHT := 8
const REVEAL_WEIGHT := 1
const TARGET_WEIGHT := 1000
const MAX_EVALUATED := 400
const SITE_LIMIT := 5

var actions: TileActions
var session: LiveSession
var world: WorldData
var overlay := BeaconReachOverlay.new()
var _cache_key := ""
var _cache: Array = []


func setup(tile_actions: TileActions, host: Node) -> void:
	actions = tile_actions
	session = actions.session
	world = actions.world
	overlay.setup(world)
	host.add_child(overlay)


## landmarkConstructionBlocker: on or beside an AFC or a relic.
func _beside_landmark(index: int) -> bool:
	var x := index % world.width
	var y := index / world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var near := session.tile(world.index_of(posmod(x + dx, world.width), posmod(y + dy, world.height)))
			if near.has("afc") or near.has("naturalWonder"):
				return true
	return false


static func _clear(world: WorldData, index: int, state: Dictionary) -> bool:
	return world.terrain[index] == WorldData.TERRAIN_LAND and not state.has("economicStructure") and not state.has("siegeBattery") and not state.has("observatory")


## isRelayBeaconPlacementTarget (and not beside an AFC or relic).
func valid(index: int) -> bool:
	if index < 0 or not session.explored.has(index) or _beside_landmark(index):
		return false
	var state := session.tile(index)
	if not _clear(world, index, state):
		return false
	var owner := String(state.get("ownerId", ""))
	var reach := TileActionCosts.in_reach(session, world, index)
	if owner == session.self_id:
		var standing := String(state.get("ownershipState", ""))
		return standing == "SETTLED" or (standing == "FRONTIER" and (reach or TileActionCosts.ignores_reach(state)))
	if owner != "" or bool(state.get("fogged", false)) or not reach:
		return false
	if state.has("townName") or state.has("town") or state.has("dockId"):
		return false
	var rival := String(state.get("reachOwnerId", ""))
	return rival == "" or rival == session.self_id


func _step(index: int) -> String:
	var state := session.tile(index)
	if String(state.get("ownerId", "")) != session.self_id:
		return "expand"
	return "build" if String(state.get("ownershipState", "")) == "SETTLED" else "garrison"


## relayBeaconPlacementCost: [whole chain, what Confirm spends now].
func cost(index: int) -> Array:
	var build := TileActionCosts.beacon_manpower(session)
	match _step(index):
		"build":
			return [build, build]
		"garrison":
			var settle := TileActionCosts.settle_manpower(session)
			return [settle + build, settle]
	var expand := TileActionCosts.expand_cost(session, world, index)
	return [expand + TileActionCosts.settle_manpower(session) + build, expand]


## relayBeaconPlacementCostLabel: "80 m.p. (10 now)".
func cost_label(index: int) -> String:
	if not valid(index):
		return PICK
	var price := cost(index)
	return "%d m.p. (%d now)" % price if price[1] < price[0] else "%d m.p." % price[0]


## beaconReachExpansion: [index, ring] of every tile a beacon here would
## newly bring into reach (cached per spot and reach).
func new_reach(index: int) -> Array:
	var key := "%d|%d|%d" % [index, session.reach.size(), session.reach.hash()]
	if key == _cache_key:
		return _cache
	_cache_key = key
	_cache = []
	var disk := ReachDisk.disk(session, world, index % world.width, index / world.width, ReachDisk.RADIUS["OUTPOST"])
	for at: int in disk:
		if not TileActionCosts.in_reach(session, world, at):
			_cache.append([at, int(disk[at])])
	return _cache


## beaconNewReachLabel.
static func reach_label(count: int) -> String:
	return "no new reach" if count == 0 else "+%d %s into reach" % [count, "tile" if count == 1 else "tiles"]


## The bar's text: "Placing Relay Beacon (80 m.p. (10 now)) · +23 tiles into reach — click a tile to move, then confirm".
func label(index: int) -> String:
	var price := cost_label(index)
	var reach := reach_label(new_reach(index).size()) if valid(index) else ""
	return "Placing Relay Beacon (%s)%s — click a tile to move, then confirm" % [price, " · " + reach if reach != "" else ""]


## The confirm pill at the tile.
func offer(index: int) -> Dictionary:
	if not valid(index):
		return {"label": "Pick a highlighted tile", "disabled": true}
	return {"label": "Build Relay Beacon", "cost": "%s · %s" % [cost_label(index), reach_label(new_reach(index).size())]}


## Shows the growing reach at `index` while placing there (else hides it).
func show(index: int) -> void:
	if index >= 0 and valid(index) and not bool(session.tile(index).get("fogged", false)):
		overlay.show_at(index, new_reach(index))
	else:
		overlay.hide_all()


## confirmBuildingPlacement + startRelayBeaconChain. Returns a warning
## [title, text] or [] when the chain started.
func confirm(index: int) -> Array:
	if not valid(index):
		return ["", "Cannot build here. The tile is no longer valid."]
	var step := _step(index)
	if step == "build":
		session.tile_command("BUILD_ECONOMIC_STRUCTURE", index, {"structureType": "RELAY_BEACON"})
		return []
	var total: int = cost(index)[0]
	if TileActionCosts.manpower(session) < total:
		return ["Relay Beacon unaffordable", "Need %d manpower" % total]
	var slot := TileActionCosts.beacon_slot_reason(session)
	if slot != "":
		return ["Relay Beacon blocked", slot]
	var x := index % world.width
	var y := index / world.width
	if step == "expand":
		actions.run(index, "expand" if actions._own_neighbor(index) >= 0 else "expand_to")
	session.send("CLAIM_CONTINUATION_SET", {"x": x, "y": y, "structureType": "RELAY_BEACON"})
	return []


## relayBeaconStartTile: the best of bestRelayBeaconSites (limit 5) that
## placement accepts, else the accepted tile nearest `toward`.
func start_tile(toward: int) -> int:
	var best := best_site(toward)
	if best >= 0:
		return best
	var tx := toward % world.width
	var ty := toward / world.width
	var fallback := -1
	var near := 0
	for at: int in session.tiles:
		if not valid(at):
			continue
		var distance := ReachDisk.chebyshev(world, at % world.width, at / world.width, tx, ty)
		if fallback < 0 or distance < near:
			fallback = at
			near = distance
	return fallback


## The best site that would add reach, near `toward` when there is one, or -1 (start_tile falls back to any accepted tile).
func best_site(toward := -1) -> int:
	for site: Array in _best_sites(toward):
		if valid(int(site[0])):
			return int(site[0])
	return -1


## isRelayBeaconSiteCandidate: placement's rule, except an own town or dock
## not garrisoned yet is the target, not a site.
func _candidate(at: int) -> bool:
	var state := session.tile(at)
	if not _clear(world, at, state) or bool(state.get("fogged", false)):
		return false
	var settled := String(state.get("ownerId", "")) == session.self_id and String(state.get("ownershipState", "")) == "SETTLED"
	if (state.has("townName") or state.has("town") or state.has("dockId")) and not settled:
		return false
	var owner := String(state.get("ownerId", ""))
	var reach := TileActionCosts.in_reach(session, world, at)
	if owner == session.self_id:
		return settled or (String(state.get("ownershipState", "")) == "FRONTIER" and reach)
	var rival := String(state.get("reachOwnerId", ""))
	return owner == "" and reach and (rival == "" or rival == session.self_id)


## reachWithPendingBeacons: our reach plus the disks of beacons being built.
func _pending_reach() -> Dictionary:
	var out := {}
	for at: int in session.tiles:
		var state := session.tile(at)
		var works: Variant = state.get("economicStructure")
		if String(state.get("ownerId", "")) == session.self_id and works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON" and String(works.get("status", "")) == "under_construction":
			for tile: int in ReachDisk.disk(session, world, at % world.width, at / world.width, ReachDisk.RADIUS["OUTPOST"]):
				out[tile] = true
	return out


func _reached(at: int, pending: Dictionary) -> bool:
	return pending.has(at) or TileActionCosts.in_reach(session, world, at)


## bestRelayBeaconSites with one target, or none (-1): [[index, score, covers]], best first.
func _best_sites(toward: int) -> Array:
	var tx := toward % world.width
	var ty := toward / world.width
	var pending := _pending_reach()
	var candidates: Array = []
	for at: int in session.tiles:
		if _candidate(at) and _may_add(at % world.width, at / world.width, pending):
			candidates.append([at, ReachDisk.chebyshev(world, at % world.width, at / world.width, tx, ty) if toward >= 0 else 0])
	# The nearest ones, not the first in map order: a big empire was sent to its far side whichever way it pointed.
	if candidates.size() > MAX_EVALUATED and toward < 0:  # no direction: a sample from all over
		var step := float(candidates.size()) / MAX_EVALUATED
		candidates = range(MAX_EVALUATED).map(func(i: int) -> Array: return candidates[int(i * step)])
	elif candidates.size() > MAX_EVALUATED:
		candidates.sort_custom(func(a: Array, b: Array) -> bool: return a[1] < b[1])
		candidates.resize(MAX_EVALUATED)
	var scored: Array = []
	for candidate: Array in candidates:
		var at: int = candidate[0]
		var result := _score(at, toward, pending)
		if int(result[0]) <= 0:
			continue
		scored.append([at, int(result[0]), bool(result[1]), int(candidate[1])])
	scored.sort_custom(func(a: Array, b: Array) -> bool:
		if a[2] != b[2]:
			return a[2]
		if not a[2] and a[3] != b[3]:
			return a[3] < b[3]
		if a[1] != b[1]:
			return a[1] > b[1]
		var ay: int = int(a[0]) / world.width
		var by: int = int(b[0]) / world.width
		return ay < by if ay != by else int(a[0]) % world.width < int(b[0]) % world.width)
	var picked: Array = []
	for site: Array in scored:
		if picked.size() >= SITE_LIMIT:
			break
		var close := false
		for other: Array in picked:
			if ReachDisk.chebyshev(world, int(other[0]) % world.width, int(other[0]) / world.width, int(site[0]) % world.width, int(site[0]) / world.width) <= ReachDisk.RADIUS["OUTPOST"]:
				close = true
				break
		if not close:
			picked.append(site)
	return picked


## scoreSite: [score, covers target]. Land the beacon's vision would newly
## show, plus each tile it would bring into reach (towns, resources, docks
## weigh more; the target most).
func _score(at: int, toward: int, pending: Dictionary) -> Array:
	var x := at % world.width
	var y := at / world.width
	var score := 0
	var vision := TileActionCosts.BEACON_VISION_BONUS
	for dy in range(-vision, vision + 1):
		for dx in range(-vision, vision + 1):
			var near := world.index_of(posmod(x + dx, world.width), posmod(y + dy, world.height))
			if not session.tiles.has(near) or (bool(session.tile(near).get("fogged", false)) and world.terrain[near] == WorldData.TERRAIN_LAND):
				score += REVEAL_WEIGHT
	var covers := false
	for tile: int in ReachDisk.disk(session, world, x, y, ReachDisk.RADIUS["OUTPOST"]):
		if _reached(tile, pending):
			continue
		if tile == toward:
			covers = true
			score += TARGET_WEIGHT
		if not session.tiles.has(tile):
			score += 1
			continue
		var state := session.tile(tile)
		var owner := String(state.get("ownerId", ""))
		if world.terrain[tile] != WorldData.TERRAIN_LAND or owner == session.self_id:
			continue
		var rival := String(state.get("reachOwnerId", ""))
		if rival != "" and rival != session.self_id:
			continue
		score += VALUABLE_WEIGHT if state.has("townName") or state.has("town") or state.has("townType") or state.has("resource") or state.has("dockId") else 1
	return [score, covers]


## mayAddReach: some point a full beacon radius away is outside reach.
func _may_add(x: int, y: int, pending: Dictionary) -> bool:
	var r: int = ReachDisk.RADIUS["OUTPOST"]
	for step: Vector2i in ReachDisk.STEPS:
		if not _reached(world.index_of(posmod(x + step.x * r, world.width), posmod(y + step.y * r, world.height)), pending):
			return true
	return false


func _any_site() -> bool:
	for at: int in session.tiles:
		if valid(at):
			return true
	return false


## relayBeaconTowardAction: on land outside reach (neutral, or our frontier
## Garrison refuses), a beacon site that walks reach toward it.
func toward_row(index: int) -> Dictionary:
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return {}
	var state := session.tile(index)
	var owner := String(state.get("ownerId", ""))
	var own_frontier := owner == session.self_id and String(state.get("ownershipState", "")) == "FRONTIER"
	if (owner != "" and not own_frontier) or TileActionCosts.ignores_reach(state) or TileActionCosts.in_reach(session, world, index):
		return {}
	if String(state.get("reachOwnerId", "")) not in ["", session.self_id] and not String(state["reachOwnerId"]).begins_with("barbarian"):
		return {}  # no beacon takes ground a rival's reach holds
	var slot := TileActionCosts.beacon_slot_reason(session)
	var row := actions._row("relay_beacon_toward", TOWARD_LABEL, "", "act", NO_SITE if not _any_site() else slot)
	row["description"] = "Widens your reach toward this tile"
	return row
