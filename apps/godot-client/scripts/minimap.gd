class_name Minimap
extends Control
## The minimap: terrain image, live territory overlay (the same texture the
## terrain shader reads) and the camera's position. Tap to travel. Like the
## web (client-minimap-view-box.ts) it frames the explored land plus 8 tiles,
## at least 50, matched to its own shape and wrapping round the world's edges;
## the whole world until something is explored. Each layer is a direct
## TextureRect child, tiled twice over so a frame past the edge wraps.

signal picked(world_position: Vector2)

const OVERLAY_SHADER := "shader_type canvas_item;\nvoid fragment() {\n\tvec4 o = texture(TEXTURE, UV);\n\tCOLOR = vec4(o.rgb, o.a > 0.0 ? 0.8 : 0.0);\n}\n"

var world: WorldData
var _focus := Vector2.ZERO
var _extent := 20.0
## The framed part of the world, in tiles; x/y in [0, world size), may run past the edge.
var box := Rect2()
## Frames the explored land (the HUD's minimap); off shows the whole world.
var follow_explored := false
var _explored_count := -1
var _relics_seen := -1


func _process(_delta: float) -> void:
	if _relics_seen != MinimapRelics.revision and has_node("Frame"):
		_relics_seen = MinimapRelics.revision
		get_node("Frame").queue_redraw()


func setup(world_data: WorldData, territory: Territory) -> void:
	world = world_data
	clip_contents = true
	var base := TextureRect.new()
	base.texture = ImageTexture.create_from_image(_terrain_image())
	var overlay := TextureRect.new()
	overlay.texture = territory.texture
	var shader := Shader.new()
	shader.code = OVERLAY_SHADER
	var material := ShaderMaterial.new()
	material.shader = shader
	overlay.material = material
	box = Rect2(0, 0, world.width, world.height)
	for rect: TextureRect in [base, overlay]:
		_layer(rect)
		rect.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
		add_child(rect)
	resized.connect(_place_layers)
	var frame := Control.new()
	frame.set_anchors_preset(Control.PRESET_FULL_RECT)
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.draw.connect(func() -> void: _draw_frame(frame))
	frame.name = "Frame"
	add_child(frame)


## Live play: hides what the player has not explored. `explored` is the
## storm texture (red 1 where seen).
func set_storm(explored: Texture2D) -> void:
	var storm := TextureRect.new()
	storm.texture = explored
	var shader := Shader.new()
	shader.code = "shader_type canvas_item;\nvoid fragment() {\n\tCOLOR = vec4(0.09, 0.09, 0.1, 1.0 - texture(TEXTURE, UV).r);\n}\n"
	var material := ShaderMaterial.new()
	material.shader = shader
	storm.material = material
	_layer(storm)
	add_child(storm)
	move_child(storm, get_node("Frame").get_index())
	_place_layers()


## A world-sized layer, tiled 2×2 and scaled into the frame by _place_layers.
func _layer(rect: TextureRect) -> void:
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_TILE
	rect.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _place_layers() -> void:
	if world == null or box.size.x <= 0.0:
		return
	var scale := size / box.size
	for child in get_children():
		if child is TextureRect:
			child.set_anchors_preset(Control.PRESET_TOP_LEFT)
			child.size = Vector2(world.width, world.height) * 2.0
			child.scale = scale
			child.position = -box.position * scale
	get_node("Frame").queue_redraw()


## computeMiniMapViewBox over the explored tiles (indices); only when their count changes.
func frame_explored(explored: Dictionary) -> void:
	if not follow_explored or explored.size() == _explored_count or size.x <= 0.0:
		return
	_explored_count = explored.size()
	box = MinimapBox.compute(explored, world.width, world.height, size.x / maxf(size.y, 1.0))
	_place_layers()


func _terrain_image() -> Image:
	var image := Image.create_empty(world.width, world.height, false, Image.FORMAT_RGB8)
	for index in world.width * world.height:
		var color := Color(0.05, 0.16, 0.3)
		match world.terrain[index]:
			WorldData.TERRAIN_LAND:
				color = (Terrain.BIOME_COLORS.get(world.biome[index], Terrain.BIOME_COLORS[0]) as Color).darkened(0.25)
			WorldData.TERRAIN_MOUNTAIN:
				color = Color(0.5, 0.5, 0.52)
			WorldData.TERRAIN_COASTAL_SEA:
				color = Color(0.09, 0.3, 0.42)
		image.set_pixel(index % world.width, index / world.width, color)
	return image


func set_view(focus: Vector3, extent: float) -> void:
	_focus = Vector2(focus.x, focus.z)
	_extent = extent
	get_node("Frame").queue_redraw()


## The camera's view and a dot at its centre, on the copy nearest the frame's
## centre (client-minimap.ts).
func _draw_frame(frame: Control) -> void:
	var scale := size / box.size
	var world_size := Vector2(world.width, world.height)
	var centre := box.position + box.size * 0.5
	var cam := _focus + ((centre - _focus) / world_size).round() * world_size
	var half := Vector2(_extent, _extent * 0.6)
	var rect := Rect2((cam - half - box.position) * scale, (half * 2.0 * scale).max(Vector2(2, 2)))
	var ui := maxf(1.0, size.x / 220.0)
	MinimapRelics.draw(frame, box, size, world)  # relic badges (M70)
	frame.draw_rect(rect, Color(1.0, 240 / 255.0, 180 / 255.0, 0.95), false, 1.5 * ui)
	frame.draw_circle((cam - box.position) * scale, 2.8 * ui, Color("#ffd166"), true, -1.0, true)


func _gui_input(event: InputEvent) -> void:
	var pressed: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
	if pressed:
		var at: Vector2 = box.position + event.position / size * box.size
		picked.emit(Vector2(fposmod(at.x, world.width), fposmod(at.y, world.height)))
		accept_event()
