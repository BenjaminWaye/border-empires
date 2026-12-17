class_name MinimapRelics
extends RefCounted
## The minimap's relic badges (client-minimap.ts drawRelicHint): an ink disc,
## brass ring and a diamond. One per player.relicMapHints entry, plus one per
## known relic tile (relicVersion 1) whose hint is missing or a survey
## signature. The diamond is the wake owner's colour for a rival's WAKE hint,
## grey for a depleted relic, pale gold otherwise (grey also gets a strike).
## WldRelics keeps `marks` current; Minimap redraws when `revision` moves.

## [x, y, kind, depleted, colour] per badge.
static var marks: Array = []
static var revision := 0


## Rebuilds `marks` from the hint list and the relic tiles (tile index -> true).
static func rebuild(session: LiveSession, world: WorldData, relic_tiles: Dictionary) -> void:
	var out: Array = []
	var hinted := {}
	var list: Variant = session.player.get("relicMapHints")
	if list is Array and list.size() <= 4096:
		for hint: Variant in list:
			if not hint is Dictionary:
				continue
			var x := int(hint.get("x", -1))
			var y := int(hint.get("y", -1))
			if x < 0 or y < 0 or x >= world.width or y >= world.height:
				continue
			var kind := String(hint.get("kind", "RESOURCE"))
			hinted[world.index_of(x, y)] = kind
			var known: Variant = session.tile(world.index_of(x, y)).get("naturalWonder")
			var color := Color("#e7d69c")
			var is_depleted: bool = known is Dictionary and WldRelics.depleted(known)
			if kind == "WAKE" and String(hint.get("ownerId", "")) != "":
				color = AmbientKit.owner_color(session, String(hint["ownerId"]))
			elif is_depleted:
				color = Color("#aba89c")
			out.append([x, y, is_depleted, color])
	for index: int in relic_tiles:
		if String(hinted.get(index, "RESOURCE")) != "RESOURCE":
			continue
		var wonder: Dictionary = WldRelics.relic_of(session.tile(index))
		var is_depleted := WldRelics.depleted(wonder)
		out.append([index % world.width, index / world.width, is_depleted, Color("#aba89c") if is_depleted else Color("#e7d69c")])
	marks = out
	revision += 1


## Draws the badges inside the frame, on the copy of the world nearest its centre.
static func draw(frame: Control, box: Rect2, size: Vector2, world: WorldData) -> void:
	var scale := size / box.size
	var world_size := Vector2(world.width, world.height)
	var centre := box.position + box.size * 0.5
	var ui := maxf(1.0, size.x / 220.0)
	var r := 4.4 * ui
	var d := r * 0.48
	for mark: Array in marks:
		var p := Vector2(float(mark[0]) + 0.5, float(mark[1]) + 0.5)
		p += ((centre - p) / world_size).round() * world_size
		if not box.has_point(p):
			continue
		var at := (p - box.position) * scale
		var width := maxf(1.0, 0.6 * ui)
		frame.draw_circle(at, r, Color("#16130e"), true, -1.0, true)
		frame.draw_arc(at, r, 0.0, TAU, 24, Color("#8a6f35"), width, true)
		var color: Color = mark[3]
		frame.draw_colored_polygon(PackedVector2Array([at + Vector2(0, -d), at + Vector2(d, 0), at + Vector2(0, d), at + Vector2(-d, 0)]), color)
		if bool(mark[2]):
			frame.draw_line(at + Vector2(-r * 0.7, r * 0.7), at + Vector2(r * 0.7, -r * 0.7), Color("#aba89c"), width, true)
