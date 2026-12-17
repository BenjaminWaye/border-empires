class_name ChargeGuide
extends RefCounted
## What the map shows for the focused charge besides its area: the rough dotted
## "where to look" circles around unscouted towns and the dotted link between a
## Charter's two (client-house-charges-search-guide.ts), the rival AFCs a Writ
## of Correction rings (-correction-afcs.ts) and the card hints those give
## (-map.ts houseChargeUnscoutedHint). Geometry is dot positions in world tile
## coordinates (fractional, wrapped). Only ground the player has explored
## (a tile in session.tiles) is ever treated as seen.

const SEARCH_RADIUS := 9.0
const RING_DOT_SPACING := 0.75
const LINK_DOT_SPACING := 1.25
const MIN_OFFSET_SHARE := 0.3
const MAX_OFFSET_SHARE := 0.65
const SEEN_TOWN_CLEARANCE := 1.0
const MAX_FOUND := 8
const COMPASS := ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"]


static func delta(from: float, to: float, size: float) -> float:
	var d := fposmod(to - from, size)
	return d - size if d > size / 2.0 else d


static func explored(session: LiveSession, x: float, y: float) -> bool:
	var world := session.world
	return session.explored.has(posmod(int(y), world.height) * world.width + posmod(int(x), world.width))


static func explored_key(session: LiveSession, key: String) -> bool:
	var parts := key.split(",")
	return parts.size() == 2 and explored(session, float(parts[0]), float(parts[1]))


## A circle that contains `target` but is centred somewhere else near it.
static func rough_circle(charge_id: String, target: Dictionary, w: float, h: float) -> Dictionary:
	var seed := ChargeLetters.hash_of("%s|%s" % [charge_id, target["key"]])
	var angle := float(seed & 0xFFFF) / 65536.0 * TAU
	var share := MIN_OFFSET_SHARE + float(seed >> 16) / 65536.0 * (MAX_OFFSET_SHARE - MIN_OFFSET_SHARE)
	var offset := SEARCH_RADIUS * share
	return {"x": fposmod(float(target["x"]) + cos(angle) * offset, w), "y": fposmod(float(target["y"]) + sin(angle) * offset, h), "radius": SEARCH_RADIUS}


static func ring_dots(circle: Dictionary, w: float, h: float) -> Array:
	var count := maxi(12, int(roundf(TAU * float(circle["radius"]) / RING_DOT_SPACING)))
	var out: Array = []
	for i in count:
		var angle := float(i) / count * TAU
		out.append(Vector2(fposmod(float(circle["x"]) + cos(angle) * float(circle["radius"]), w), fposmod(float(circle["y"]) + sin(angle) * float(circle["radius"]), h)))
	return out


## Dots from the edge of one end to the edge of the other, the shorter way round the wrapped world.
static func link_dots(from: Dictionary, to: Dictionary, w: float, h: float) -> Array:
	var dx := delta(float(from["x"]), float(to["x"]), w)
	var dy := delta(float(from["y"]), float(to["y"]), h)
	var length := Vector2(dx, dy).length()
	var overlap := length - float(from["radius"]) - float(to["radius"]) <= LINK_DOT_SPACING
	var start := 0.0 if overlap else float(from["radius"])
	var gap := length if overlap else length - float(from["radius"]) - float(to["radius"])
	if gap <= LINK_DOT_SPACING:
		return []
	var count := int(floorf(gap / LINK_DOT_SPACING))
	var step := gap / count
	var out: Array = []
	for i in count + 1:
		var along := (start + i * step) / length
		out.append(Vector2(fposmod(float(from["x"]) + dx * along, w), fposmod(float(from["y"]) + dy * along, h)))
	return out


## The focused charge's rough circles and dotted link: {circles, ring_dots, link_dots}.
static func guide(st: ChargeState, charge: Dictionary) -> Dictionary:
	var empty := {"circles": [], "ring_dots": [], "link_dots": []}
	if charge.is_empty():
		return empty
	var world := st.session.world
	var w := float(world.width)
	var h := float(world.height)
	var circle: Dictionary = charge["searchCircle"]
	var kind := String(charge["kind"])
	if charge.get("areaTileKeys") is Array:
		# Landmass or region: the server's circle until any of it has been seen; then the shaded area takes over.
		for key: Variant in charge["areaTileKeys"]:
			if explored_key(st.session, String(key)):
				return empty
		return {"circles": [circle], "ring_dots": ring_dots(circle, w, h), "link_dots": []}
	if search_done(st, charge):
		return empty
	var targets: Array = charge["targets"]
	if targets.is_empty() or kind == "CORRECTION" or kind == "METROPOLIS":
		return {"circles": [circle], "ring_dots": ring_dots(circle, w, h), "link_dots": []}
	var circles: Array = []
	var dots: Array = []
	var ends: Array = []
	for target: Dictionary in targets:
		if explored(st.session, float(target["x"]), float(target["y"])):
			ends.append({"x": float(target["x"]), "y": float(target["y"]), "radius": SEEN_TOWN_CLEARANCE})
		else:
			var rough := rough_circle(String(charge["id"]), target, w, h)
			circles.append(rough)
			dots.append_array(ring_dots(rough, w, h))
			ends.append(rough)
	var link: Array = link_dots(ends[0], ends[1], w, h) if kind == "CHARTER" and ends.size() >= 2 else []
	return {"circles": circles, "ring_dots": dots, "link_dots": link}


## The rival-founded AFCs a Writ of Correction can ring: [{x, y, mine, garrisoned}], the player's own first.
static func correction_afcs(st: ChargeState, charge: Dictionary) -> Array:
	var targets: Array = charge["targets"]
	if String(charge["kind"]) != "CORRECTION" or targets.is_empty() or not String(targets[0]["key"]).begins_with("house:"):
		return []
	var rival := String(targets[0]["key"]).substr(6)
	var me := st.session.self_id
	var world := st.session.world
	var found: Array = []
	for index: int in st.session.afc_tiles:
		var tile: Dictionary = st.session.tile(index)
		var afc: Variant = tile.get("afc")
		if not (afc is Dictionary):
			continue
		var founder := String(afc["foundedBy"]) if afc.get("foundedBy") != null else (String(afc.get("ownerId", "")) if afc.get("capturedAt") == null else "")
		if founder != rival:
			continue
		var mine := String(tile.get("ownerId", "")) == me and String(afc.get("ownerId", "")) == me
		found.append({"x": index % world.width, "y": index / world.width, "mine": mine,
			"garrisoned": mine and String(tile.get("ownershipState", "")) == "SETTLED" and String(afc.get("status", "")) == "active"})
	found.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["mine"] and not b["mine"])
	return found.slice(0, MAX_FOUND)


## Where Show on map frames a Writ: the player's own rival-founded AFCs once it has any, else every one found.
static func correction_frame_points(st: ChargeState, charge: Dictionary) -> Array:
	var found := correction_afcs(st, charge)
	var owned := found.filter(func(afc: Dictionary) -> bool: return afc["mine"])
	return (owned if not owned.is_empty() else found).map(func(afc: Dictionary) -> Vector2: return Vector2(afc["x"], afc["y"]))


## A Writ no longer needs its search circle once held or a rival AFC is in view.
static func search_done(st: ChargeState, charge: Dictionary) -> bool:
	return String(charge["kind"]) == "CORRECTION" and (charge["held"] == true or not correction_afcs(st, charge).is_empty())


## "Taken: garrison it to hold" while the player owns the rival's AFC but has not garrisoned it.
static func correction_hint(st: ChargeState, charge: Dictionary) -> String:
	if String(charge["kind"]) != "CORRECTION" or charge["held"] == true:
		return ""
	for afc: Dictionary in correction_afcs(st, charge):
		if afc["mine"] and not afc["garrisoned"]:
			return "Taken: garrison it to hold"
	return ""


## "Harrowmere: not scouted yet, about 45 tiles east of Elenrest Crossing." for a Charter with one town seen.
static func unscouted_hint(st: ChargeState, charge: Dictionary) -> String:
	var targets: Array = charge["targets"]
	if charge.get("areaTileKeys") is Array or targets.size() < 2:
		return ""
	var seen: Variant = null
	var unseen: Variant = null
	for target: Dictionary in targets:
		if explored(st.session, float(target["x"]), float(target["y"])):
			if seen == null:
				seen = target
		elif unseen == null:
			unseen = target
	if seen == null or unseen == null:
		return ""
	var world := st.session.world
	var dx := delta(float(seen["x"]), float(unseen["x"]), float(world.width))
	var dy := delta(float(seen["y"]), float(unseen["y"]), float(world.height))
	var distance := maxi(5, int(roundf(Vector2(dx, dy).length() / 5.0)) * 5)
	var octant := posmod(int(roundf(atan2(dy, dx) / (PI / 4.0))), 8)
	return "%s: not scouted yet, about %d tiles %s of %s." % [unseen["name"], distance, COMPASS[octant], seen["name"]]
