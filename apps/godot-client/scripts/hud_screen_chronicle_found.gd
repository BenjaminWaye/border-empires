class_name HudScreenChronicleFound
extends RefCounted
## The Ahead tab's unclaimed towns we already found (client-found-towns.ts),
## those back under fog included. It only remembers: no distance, direction or
## route, and nothing about towns not found (owner, 2026-12-27).

const CAP := 3


## {towns: [{index, name, fogged}], more}, nearest our land first.
static func towns(session: LiveSession) -> Dictionary:
	var world := session.world
	var known: Array = []
	# town_set also holds towns known by name only (town_tiles needs the full record);
	# neutral_town leaves out any tile the server never sent us.
	for index: int in world.town_set:
		if HudScreenTownsEmpty.neutral_town(session, world, index):
			known.append([0, index])
	if known.is_empty():
		return {"towns": [], "more": 0}
	var edge := _edge(session)
	if not edge.is_empty():
		for entry: Array in known:
			entry[0] = HudScreenTownsEmpty._distance(world, edge, entry[1])
	known.sort()
	var rows: Array = []
	for entry: Array in known.slice(0, CAP):
		var index: int = entry[1]
		rows.append({"index": index, "name": HudScreenTownsEmpty._name(session, world, index), "fogged": String(session.tile(index).get("visibilityState", "")) == "FOG"})
	return {"towns": rows, "more": maxi(0, known.size() - CAP)}


## Our land's edge: a tile with our land on all four sides is never the
## nearest to a town outside it.
static func _edge(session: LiveSession) -> PackedInt32Array:
	var world := session.world
	var out := PackedInt32Array()
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) != session.self_id:
			continue
		for by: Vector2i in OrdersRoute.CARDINALS:
			var near := world.index_of(posmod(index % world.width + by.x, world.width), posmod(index / world.width + by.y, world.height))
			if String(session.tile(near).get("ownerId", "")) != session.self_id:
				out.append(index)
				break
	return out


static func line(town: Dictionary) -> String:
	return String(town["name"]) + (" · last seen unclaimed" if town["fogged"] else "")


static func fill(s: HudScreenChronicle, list: VBoxContainer, phone: bool) -> void:
	if s.session.world == null:
		return
	var found := towns(s.session)
	list.add_child(s.day("UNCLAIMED TOWNS YOU FOUND"))
	for town: Dictionary in found["towns"]:
		var index := int(town["index"])
		HudScreenChronicleTabs.show_row(s, list, line(town), index, phone)
	if found["towns"].is_empty():
		list.add_child(_note(s, "No unclaimed towns found."))
	elif int(found["more"]) > 0:
		list.add_child(_note(s, "%d more on your map" % found["more"]))


static func _note(s: HudScreenChronicle, words: String) -> Control:
	return s.pad(s.text(words, HudKit.body_regular_font, 13, HudKit.TAN), [14, 8, 14, 10])
