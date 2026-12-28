class_name HudScreenChronicleFinds
extends RefCounted
## Places a Chronicle row can point at beyond its own tile:
## - resource survey clues (client-occupation-survey.ts, read from the
##   player's eventLog OCCUPATION_SURVEY entries; client-hud-v2-chronicle-surveys.ts),
## - a scout report's finds, each its own link (client-hud-v2-chronicle-scout-chips.ts,
##   scoutFindingParts in client-scout-drone-state.ts, reportedPlaces in
##   client-scout-drone-find-places.ts),
## - the pulsing ring markers Show and a find draw on the map
##   (client-map-3d-onboarding-checklist-highlight.ts).

const RESOURCES_HEADING := "RESOURCE SURVEYS"
const TECH_BY_RESOURCE := {"TITANIUM": "masonry", "UMBRITE": "leatherworking", "GEMS": "crystal-lattices"}
const RESOURCE_LABEL := {"TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Crystal"}
## SCOUT_FINDING_HIGHLIGHT_MS; on a phone the ring stays while the bar is up (CHRONICLE_SHOW_RING_MS).
const RING_MS := 8000.0
const PHONE_RING_MS := 10.0 * 60000.0
const RING_INNER := 0.58
const RING_OUTER := 0.7
const HALO_INNER := 0.53
const HALO_OUTER := 0.76
const CHEVRON_TIP := 0.8
const CHEVRON_DEPTH := 0.2
const CHEVRON_HALF := 0.14
const RING_GREEN := Color("7ee08a")
const HALO := Color("0c140e")


# ---- survey clues ----

## The open clues, one per resource (the newest in the log). A researched one stays, marked, until a deposit
## of its resource is known: the Manifest only shows deposits in sight (chronicleReports).
static func surveys(session: LiveSession) -> Array:
	var techs: Array = HudScreenBase.as_array(session.player.get("techIds"))
	var by_resource := {}
	var order: Array = []
	for entry: Variant in HudScreenBase.as_array(session.player.get("eventLog")):
		if not (entry is Dictionary) or String(entry.get("type", "")) != "OCCUPATION_SURVEY":
			continue
		var resource := String(entry.get("surveyResource", ""))
		if not TECH_BY_RESOURCE.has(resource) or String(entry.get("surveySignature", "")) == "":
			continue
		if not (HudScreenTownsData.number(entry.get("surveyX")) and HudScreenTownsData.number(entry.get("surveyY"))):
			continue
		if String(entry.get("bearing", "")) == "" or String(entry.get("distanceBand", "")) == "" or String(entry.get("confidence", "")) == "":
			continue
		if not by_resource.has(resource):
			order.append(resource)
		by_resource[resource] = entry
	var out: Array = []
	for resource: String in order:
		var researched := techs.has(TECH_BY_RESOURCE[resource])
		if not researched or not _deposit_known(session, resource):
			out.append((by_resource[resource] as Dictionary).merged({"researched": researched}))
	return out


static func _deposit_known(session: LiveSession, resource: String) -> bool:
	for index: int in session.tiles:
		if String(session.tiles[index].get("resource", "")) == resource and session.explored.has(index):
			return true
	return false


static func survey_note(report: Dictionary) -> String:
	return "Its Manifest is commissioned: a deposit shows once you see its land. None seen yet." if report.get("researched", false) else "Research its Manifest to reveal deposits."


static func survey_title(report: Dictionary) -> String:
	return "Signs of %s nearby" % RESOURCE_LABEL[String(report["surveyResource"])]


## The Resource surveys group: "Clue", the glyph, what and where, View.
static func survey_rows(s: HudScreenChronicle, list: VBoxContainer, phone: bool) -> void:
	var reports := surveys(s.session)
	if reports.is_empty():
		return
	list.add_child(s.day(RESOURCES_HEADING))
	for report: Dictionary in reports:
		var line := HudKit.row(10)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var time := s.text("Clue", HudKit.mono_font, 11, HudKit.MUTED, false)
		time.custom_minimum_size.x = 36 if phone else 40
		time.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		line.add_child(time)
		var glyph := s.text(String(HudScreenChronicleText.GLYPHS["neutral"]), HudKit.body_regular_font, 10, HudScreenChronicle.TONES["neutral"], false)
		glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		glyph.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		glyph.custom_minimum_size = Vector2(20, 20)
		var boxed := s.pad(glyph, [0, 0, 0, 0], Color.TRANSPARENT, HudScreenChronicle.TONES["neutral"])
		boxed.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		line.add_child(boxed)
		var column := HudKit.column(0)
		column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		column.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		var title := survey_title(report)
		column.add_child(s.text(title, HudKit.body_regular_font, 14, HudKit.TEXT))
		column.add_child(s.text("%s %s" % [String(report.get("text", "")), survey_note(report)], HudKit.mono_font, 10, Color("8f8268")))
		line.add_child(column)
		var at := Vector2i(int(report["surveyX"]), int(report["surveyY"]))
		var press := s.stop("survey", String(report.get("id", "")), title, func() -> void: s.show_tiles([at], title, "", false))
		line.add_child(s.show_button("View", phone, press))
		var row := s.pad(line, [(10 if phone else 14) + 3, 6 if phone else 7, 10 if phone else 14, 6 if phone else 7])
		row.custom_minimum_size.y = 44 if phone else 0
		list.add_child(row)


# ---- scout finds ----

static func _tiles(value: Variant) -> Array:
	var out: Array = []
	for tile: Variant in HudScreenBase.as_array(value):
		if tile is Dictionary and HudScreenTownsData.number(tile.get("x")) and HudScreenTownsData.number(tile.get("y")):
			out.append(Vector2i(int(tile["x"]), int(tile["y"])))
	return out


static func _plural(n: int, one: String) -> String:
	return "%d %s%s" % [n, one, "" if n == 1 else "s"]


## scoutFindingParts: [text, tiles] per find, in the report's order; empty
## when the card is not a scout report carrying sites.
static func scout_parts(s: HudScreenChronicle, card: Dictionary) -> Array:
	if String(card.get("kind", "")) != "SCOUT_REPORT" or not (card.get("sites") is Dictionary):
		return []
	var sites: Dictionary = card["sites"]
	var parts: Array = []
	for pair: Array in [["towns", "town", "towns"], ["docks", "dock", "docks"], ["waystations", "waystation", "waystations"]]:
		var n := int(card.get(pair[0], 0)) if HudScreenTownsData.number(card.get(pair[0])) else 0
		if n > 0:
			parts.append([_plural(n, pair[1]), _tiles(sites.get(pair[2]))])
	var resources := HudScreenBase.as_dict(sites.get("resources"))
	var sighted: Array = HudScreenBase.as_array(card.get("resourcesSighted"))
	if not sighted.is_empty():
		for entry: Variant in sighted:
			if entry is Dictionary and int(entry.get("count", 0)) > 0:
				var resource := String(entry.get("resource", ""))
				parts.append(["%s (%s)" % [HudScreenBase.words(resource), _plural(int(entry["count"]), "tile")], _tiles(resources.get(resource))])
	elif int(card.get("resourceTiles", 0)) > 0:
		var all: Array = []
		for key: String in resources:
			all.append_array(_tiles(resources[key]))
		parts.append([_plural(int(card["resourceTiles"]), "resource tile"), all])
	if int(card.get("planetaryDefenseTiles", 0)) > 0:
		parts.append(["Insurgents (%s)" % _plural(int(card["planetaryDefenseTiles"]), "tile"), _tiles(sites.get("planetaryDefense"))])
	var empires := HudScreenBase.as_dict(sites.get("empires"))
	var sightings: Array = HudScreenBase.as_array(card.get("empiresSighted"))
	for i: int in sightings.size():
		var id := String(sightings[i])
		var named := s.teller.who(id)
		parts.append(["the borders of %s" % named if i == 0 else named, _tiles(empires.get(id))])
	return parts


static func _home(s: HudScreenChronicle, at: Vector2i) -> bool:
	var world := s.session.world
	var index := world.index_of(posmod(at.x, world.width), posmod(at.y, world.height))
	var owner := String(HudScreenBase.as_dict(s.session.tiles.get(index)).get("ownerId", ""))
	return owner != "" and (owner == s.session.self_id or HudScreenBase.as_array(s.session.player.get("allies")).has(owner))


## reportedPlaces: without the player's or allies' tiles, those touching their land last.
static func reported(s: HudScreenChronicle, places: Array) -> Array:
	var ranked: Array = []
	for i: int in places.size():
		var at: Vector2i = places[i]
		if _home(s, at):
			continue
		var touching := 0
		for dy in [-1, 0, 1]:
			for dx in [-1, 0, 1]:
				if (dx != 0 or dy != 0) and _home(s, at + Vector2i(dx, dy)):
					touching = 1
		ranked.append([touching, i, at])
	ranked.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
	return ranked.map(func(entry: Array) -> Vector2i: return entry[2])


## The scout report's text with each find a gold underlined link, or null.
static func scout_text(s: HudScreenChronicle, card: Dictionary) -> Control:
	var parts := scout_parts(s, card)
	if parts.is_empty() and String(card.get("kind", "")) != "SCOUT_REPORT":
		return null
	if not (card.get("sites") is Dictionary):
		return null
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.scroll_active = false
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 20
	label.meta_underlined = true
	label.add_theme_font_override("normal_font", HudScreenChronicle.tight(HudKit.body_regular_font, 14, 1.3))
	label.add_theme_font_size_override("normal_font_size", 14)
	label.add_theme_color_override("default_color", HudKit.TEXT)
	label.add_theme_constant_override("line_separation", 0)
	var finds := PackedStringArray()
	var links := {}
	for i: int in parts.size():
		var words := String(parts[i][0]).replace("[", "[lb]")
		var tiles: Array = parts[i][1]
		if tiles.is_empty():
			finds.append(words)
			continue
		var key := "%s|%d" % [String(card.get("id", "")), i]
		var clear := reported(s, tiles)
		var go: Array = clear if not clear.is_empty() else tiles
		var named := String(parts[i][0])
		links[key] = s.stop("find", key, named, func() -> void: s.show_tiles(go, named, String(card.get("id", ""))))
		finds.append("[color=#%s][url=%s]%s[/url][/color]" % [HudKit.GOLD_HI.to_html(false), key, words])
	var turned := ""
	if String(card.get("blockedByPlayerId", "")) != "":
		turned = " · turned back at %s's border" % s.teller.who(card["blockedByPlayerId"]).replace("[", "[lb]")
	label.text = "Scout drone %s%s" % ["found " + ", ".join(finds) if not finds.is_empty() else "found nothing new", turned]
	label.meta_clicked.connect(func(meta: Variant) -> void:
		if links.has(String(meta)):
			links[String(meta)].call())
	label.mouse_default_cursor_shape = Control.CURSOR_ARROW
	return label


# ---- the map ring ----

static var _ring: Node3D


## Rings `tiles` (Vector2i) on the map for `ms`; an empty list clears it.
static func ring(game: LiveGame, tiles: Array, ms: float) -> void:
	if game == null or game.orders == null or game.orders.map == null:
		return
	if _ring == null or not is_instance_valid(_ring):
		_ring = Ring.new()
		game.orders.map.add_child(_ring)
	(_ring as Ring).show_tiles(game.orders.map, tiles, Time.get_ticks_msec() + ms)


static func clear_ring() -> void:
	if _ring != null and is_instance_valid(_ring):
		(_ring as Ring).show_tiles(null, [], 0.0)


static func _annulus(inner: float, outer: float, segments: int) -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in segments:
		var a := TAU * i / segments
		var b := TAU * (i + 1) / segments
		var p := [Vector3(cos(a) * inner, 0, sin(a) * inner), Vector3(cos(a) * outer, 0, sin(a) * outer), Vector3(cos(b) * outer, 0, sin(b) * outer), Vector3(cos(b) * inner, 0, sin(b) * inner)]
		for v: Vector3 in [p[0], p[1], p[2], p[0], p[2], p[3]]:
			surface.add_vertex(v)
	return surface.commit()


static func _chevrons() -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for d: Vector2 in [Vector2(0, -1), Vector2(1, 0), Vector2(0, 1), Vector2(-1, 0)]:
		var base := CHEVRON_TIP + CHEVRON_DEPTH
		surface.add_vertex(Vector3(d.x * CHEVRON_TIP, 0.002, d.y * CHEVRON_TIP))
		surface.add_vertex(Vector3(d.x * base - d.y * CHEVRON_HALF, 0.002, d.y * base + d.x * CHEVRON_HALF))
		surface.add_vertex(Vector3(d.x * base + d.y * CHEVRON_HALF, 0.002, d.y * base - d.x * CHEVRON_HALF))
	return surface.commit()


static func _material(color: Color, opacity: float, order: int) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.no_depth_test = true
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.albedo_color = Color(color, opacity)
	material.render_priority = order
	return material


## The guide's ring marker: a dark halo, a green ring and four chevrons, pulsing.
class Ring extends Node3D:
	var _halo := MultiMeshInstance3D.new()
	var _band := MultiMeshInstance3D.new()
	var _arrows := MultiMeshInstance3D.new()
	var _places: Array = []
	var _until := 0.0
	var _band_material: StandardMaterial3D

	func _init() -> void:
		_band_material = HudScreenChronicleFinds._material(HudScreenChronicleFinds.RING_GREEN, 0.85, 3)
		var parts := [
			[_halo, HudScreenChronicleFinds._annulus(HudScreenChronicleFinds.HALO_INNER, HudScreenChronicleFinds.HALO_OUTER, 28), HudScreenChronicleFinds._material(HudScreenChronicleFinds.HALO, 0.6, 2)],
			[_band, HudScreenChronicleFinds._annulus(HudScreenChronicleFinds.RING_INNER, HudScreenChronicleFinds.RING_OUTER, 28), _band_material],
			[_arrows, HudScreenChronicleFinds._chevrons(), HudScreenChronicleFinds._material(HudScreenChronicleFinds.RING_GREEN, 0.95, 4)],
		]
		for part: Array in parts:
			var multimesh := MultiMesh.new()
			multimesh.transform_format = MultiMesh.TRANSFORM_3D
			multimesh.mesh = part[1]
			(part[0] as MultiMeshInstance3D).multimesh = multimesh
			(part[0] as MultiMeshInstance3D).material_override = part[2]
			(part[0] as MultiMeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			add_child(part[0])

	func show_tiles(map: OrdersMap, tiles: Array, until: float) -> void:
		_places = []
		if map != null:
			for at: Vector2i in tiles:
				var world := map.world
				_places.append(map.ground(world.index_of(posmod(at.x, world.width), posmod(at.y, world.height)), 0.12))
		_until = until
		_draw()

	func _process(_delta: float) -> void:
		if _places.is_empty():
			return
		if Time.get_ticks_msec() >= _until:
			_places = []
		_draw()

	func _draw() -> void:
		var now := Time.get_ticks_msec()
		var pulse := 1.0 + sin(now / 320.0) * 0.12
		_band_material.albedo_color.a = 0.55 + sin(now / 320.0) * 0.25
		for node: MultiMeshInstance3D in [_halo, _band, _arrows]:
			node.multimesh.instance_count = _places.size()
			for i in _places.size():
				node.multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY.scaled(Vector3(pulse, 1, pulse)), _places[i]))
