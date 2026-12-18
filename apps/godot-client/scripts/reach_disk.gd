class_name ReachDisk
extends RefCounted
## Reach geometry the tile panel needs (shared reach-geometry.ts
## landGatedTileKeysInDisk, client-reach-overlay-anchors.ts
## localAnchorsForTile, client-tile-menu-reach-owners.ts
## foreignOwnersReachingTile). Reach spreads over land only: a water tile at
## the edge is included but never stepped through.

## REACH_RADIUS_BY_KIND.
const RADIUS := {"TOWN": 3, "OUTPOST": 5, "DOCK": 1}
## REACH_NEIGHBOR_OFFSETS: the 8 neighbours.
const STEPS := [Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)]


static func chebyshev(world: WorldData, ax: int, ay: int, bx: int, by: int) -> int:
	var dx := absi(ax - bx)
	var dy := absi(ay - by)
	return maxi(mini(dx, world.width - dx), mini(dy, world.height - dy))


## Is `index` land, as the client may know it? A tile the server never sent
## counts as land (the web's isLand: `tile ? tile.terrain === "LAND" : true`),
## so the preview never gives away hidden coast or water.
static func land(session: LiveSession, world: WorldData, index: int) -> bool:
	return not session.tiles.has(index) or world.terrain[index] == WorldData.TERRAIN_LAND


## landGatedTileKeysInDisk: tile index -> ring (Chebyshev distance from the anchor).
static func disk(session: LiveSession, world: WorldData, x: int, y: int, radius: int) -> Dictionary:
	var start := world.index_of(posmod(x, world.width), posmod(y, world.height))
	var out := {start: 0}
	var queue: Array = [start]
	var head := 0
	while head < queue.size():
		var at: int = queue[head]
		head += 1
		var cx := at % world.width
		var cy := at / world.width
		for step: Vector2i in STEPS:
			var nx := posmod(cx + step.x, world.width)
			var ny := posmod(cy + step.y, world.height)
			var ring := chebyshev(world, x, y, nx, ny)
			if ring > radius:
				continue
			var next := world.index_of(nx, ny)
			if out.has(next):
				continue
			out[next] = ring
			if land(session, world, next):
				queue.append(next)
	return out


## localAnchorsForTile: the reach anchors on a tile ([kind, ...]).
static func anchors(state: Dictionary) -> Array:
	var owner := String(state.get("ownerId", ""))
	if owner == "":
		return []
	var out: Array = []
	var settled := String(state.get("ownershipState", "")) == "SETTLED"
	if settled and (state.has("townName") or state.has("town") or state.has("townType")):
		out.append("TOWN")
	var afc: Variant = state.get("afc")
	if settled and afc is Dictionary and String(afc.get("ownerId", owner)) == owner and String(afc.get("status", "")) == "active":
		out.append("TOWN")
	if state.has("dockId"):
		out.append("DOCK")
	var works: Variant = state.get("economicStructure")
	if settled and works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON" and String(works.get("status", "")) == "active" and String(works.get("ownerId", owner)) == owner:
		out.append("OUTPOST")
	return out


## reachOwnerIdsForTile: the server's stamp first, then rivals whose seen
## anchors cover the tile.
static func rival_owners(session: LiveSession, world: WorldData, index: int) -> Array:
	var me := session.self_id
	var target := session.tile(index)
	var out: Array = []
	var stamp := String(target.get("reachOwnerId", ""))
	if stamp != "" and stamp != me and not stamp.begins_with("barbarian"):
		out.append(stamp)
	var tx := index % world.width
	var ty := index / world.width
	var far: int = RADIUS["OUTPOST"]
	for dy in range(-far, far + 1):
		for dx in range(-far, far + 1):
			var at := world.index_of(posmod(tx + dx, world.width), posmod(ty + dy, world.height))
			var state := session.tile(at)
			var owner := String(state.get("ownerId", ""))
			if owner == "" or owner == me or owner in out:
				continue
			for kind: String in anchors(state):
				var radius: int = RADIUS[kind]
				if absi(dx) <= radius and absi(dy) <= radius and disk(session, world, tx + dx, ty + dy, radius).has(index):
					out.append(owner)
					break
	return out
