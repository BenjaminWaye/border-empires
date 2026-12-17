class_name LensOverlay
extends RefCounted
## The map lenses in the renderer (web: client-diplomacy-overlay.ts,
## client-resource-lens.ts). Terrain is the plain territory texture. The
## Diplomacy and Resources lenses swap the terrain shader's and the minimaps'
## `owner_tex` for a texture of the same layout (rgb = paint, alpha = owner
## key, +128 garrisoned) built here:
## - Diplomacy: every empire's land in your stance colour (your own in a fixed
##   blue); borders and fill follow, as the web swaps the owner colour itself.
## - Resources: no territory at all; each resource tile in sight is painted
##   settled-style in its resource's colour under a per-resource key.
## Cost: a full rebuild only when the lens or a stance changes; tile updates
## repaint just the changed tiles, one texture upload per batch.

const SELF_COLOR := Color("#5b8fd6")
const STANCE_COLORS := {"ally": Color("#6fbf73"), "truce": Color("#e0a845"), "hostile": Color("#d06a5a")}
## The resource lens key, in the web legend's order (client-hud-v2-resource-legend.ts).
const RESOURCES := [
	["FARM", "Grain", "#e9f27b"],
	["FISH", "Fish", "#6ec9ff"],
	["TITANIUM", "Titanium", "#c9c9c9"],
	["GEMS", "Crystal", "#b175ff"],
	["UMBRITE", "Umbrite", "#4d2a86"],
	["LUXURY_BIOTA", "Sedative biota", "#e88eae"],
	["PRECURSOR_SALVAGE", "Precursor salvage", "#97aec7"],
]
const GARRISON := 128

signal changed(mode: String)

var session: LiveSession
var territory: Territory
var material: ShaderMaterial
var minimaps: Array[Minimap] = []
var mode := "terrain"
var image: Image
var texture: ImageTexture
var _palette := PackedColorArray()
## "Show weak tiles" (Integrity panel): drawn by weak_overlay.gd.
var weak: WeakOverlay
var _resource_keys := {}


func setup(live: LiveSession, owners: Territory, terrain_material: ShaderMaterial) -> void:
	session = live
	territory = owners
	material = terrain_material
	image = Image.create_empty(territory.world.width, territory.world.height, false, Image.FORMAT_RGBA8)
	texture = ImageTexture.create_from_image(image)
	for i in RESOURCES.size():
		_resource_keys[RESOURCES[i][0]] = i
	session.tiles_changed.connect(_on_tiles)
	session.social_changed.connect(_on_social)


## Also repaints this minimap's territory layer while a lens is on.
func add_minimap(map: Minimap) -> void:
	minimaps.append(map)
	_apply()


func show_weak() -> void:
	if weak != null:
		weak.set_on(true)


func hide_weak() -> void:
	if weak != null:
		weak.set_on(false)


func set_mode(next: String) -> void:
	if next == mode:
		return
	mode = next
	if mode != "terrain":
		_rebuild()
	_apply()
	changed.emit(mode)


func _apply() -> void:
	var source: Texture2D = territory.texture if mode == "terrain" else texture
	if material != null:
		material.set_shader_parameter("owner_tex", source)
	for map in minimaps:
		if not is_instance_valid(map):
			continue
		for child in map.get_children():
			if child is TextureRect and (child.texture == territory.texture or child.texture == texture):
				child.texture = source


## Your stance with each empire number's player (client-diplomacy-overlay.ts).
func _stance_palette() -> PackedColorArray:
	var social := SocialState.of(session)
	var allies := {}
	for id: Variant in social.allies():
		allies[String(id)] = true
	var palette := PackedColorArray()
	palette.resize(territory.colors.size())
	for id: String in territory.ids:
		var empire := int(territory.ids[id])
		if empire >= palette.size():
			continue
		var color: Color = STANCE_COLORS["hostile"]
		if id == session.self_id:
			color = SELF_COLOR
		elif id.begins_with("barbarian"):
			color = STANCE_COLORS["hostile"]
		elif allies.has(id):
			color = STANCE_COLORS["ally"]
		elif not social.truce_with(id).is_empty():
			color = STANCE_COLORS["truce"]
		palette[empire] = color
	return palette


func _rebuild() -> void:
	image.fill(Color(0, 0, 0, 0))
	if mode == "diplomacy":
		_palette = _stance_palette()
		for index in territory.owners.size():
			if territory.owners[index] != 0:
				_paint(index)
	elif mode == "resources":
		for index: int in session.tiles:
			_paint(index)
	texture.update(image)


func _paint(index: int) -> void:
	var at := Vector2i(index % image.get_width(), index / image.get_width())
	if mode == "diplomacy":
		var empire := territory.owners[index]
		if empire == 0:
			image.set_pixelv(at, Color(0, 0, 0, 0))
			return
		if empire >= _palette.size():
			_palette = _stance_palette()
		var color := _palette[empire]
		var key := empire + (GARRISON if territory.settled.size() > index and territory.settled[index] == 1 else 0)
		image.set_pixelv(at, Color(color.r, color.g, color.b, key / 255.0))
		return
	var state: Variant = session.tiles.get(index)
	var slot := -1
	if state is Dictionary and not bool(state.get("fogged", false)) and String(state.get("terrain", "LAND")) == "LAND":
		slot = int(_resource_keys.get(String(state.get("resource", "")), -1))
	if slot < 0:
		image.set_pixelv(at, Color(0, 0, 0, 0))
		return
	var paint := Color(String(RESOURCES[slot][2]))
	image.set_pixelv(at, Color(paint.r, paint.g, paint.b, (slot + 1 + GARRISON) / 255.0))


func _on_tiles(indices: PackedInt32Array) -> void:
	if mode == "terrain":
		return
	for index in indices:
		if index >= 0 and index < territory.owners.size():
			_paint(index)
	texture.update(image)


func _on_social() -> void:
	if mode != "diplomacy":
		return
	var palette := _stance_palette()
	if palette == _palette:
		return
	_rebuild()
