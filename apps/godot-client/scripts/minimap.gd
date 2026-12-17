class_name Minimap
extends Control
## Whole-world overview: terrain image, live territory overlay (the same
## texture the terrain shader reads) and the camera's position. Tap to travel.

signal picked(world_position: Vector2)

const OVERLAY_SHADER := "shader_type canvas_item;\nvoid fragment() {\n\tvec4 o = texture(TEXTURE, UV);\n\tCOLOR = vec4(o.rgb, o.a > 0.0 ? 0.8 : 0.0);\n}\n"

var world: WorldData
var _focus := Vector2.ZERO
var _extent := 20.0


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
	for rect: TextureRect in [base, overlay]:
		rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		rect.stretch_mode = TextureRect.STRETCH_SCALE
		rect.set_anchors_preset(Control.PRESET_FULL_RECT)
		rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
		rect.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
		add_child(rect)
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
	storm.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	storm.stretch_mode = TextureRect.STRETCH_SCALE
	storm.set_anchors_preset(Control.PRESET_FULL_RECT)
	storm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(storm)
	move_child(storm, get_node("Frame").get_index())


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


func _draw_frame(frame: Control) -> void:
	var scale := size / Vector2(world.width, world.height)
	var half := Vector2(_extent, _extent * 0.6)
	var rect := Rect2((_focus - half) * scale, half * 2.0 * scale)
	frame.draw_rect(rect, Color(1, 1, 1, 0.95), false, 1.5)
	frame.draw_rect(Rect2(Vector2.ZERO, size), Color(1, 1, 1, 0.25), false, 1.0)


func _gui_input(event: InputEvent) -> void:
	var pressed: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
	if pressed:
		picked.emit(event.position / size * Vector2(world.width, world.height))
		accept_event()
