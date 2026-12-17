class_name HudScreenRanksTight
extends Container
## Gives one single-line label the height its CSS line box has on the web
## (Godot's label is the font's full height, a few pixels more), keeping
## the text centred in it. Used by the Ranks and Profile screens.

static var _mono: FontFile

var css_height := 0.0


## Space Mono placed at fractions of a pixel, as a browser sets it, so a
## wrapped line breaks where the web's does (6.6px a letter at 11px, not 7).
static func mono() -> FontFile:
	if _mono == null:
		_mono = FontFile.new()
		_mono.data = HudKit.mono_font.data
		_mono.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_ONE_QUARTER
	return _mono


static func mono_label(text: String, color: Color, size: int) -> Label:
	return HudKit.label(text, mono(), size, color)


static func of(label: Control, height: float) -> HudScreenRanksTight:
	var box := HudScreenRanksTight.new()
	box.css_height = height
	box.size_flags_horizontal = label.size_flags_horizontal
	box.size_flags_vertical = label.size_flags_vertical
	box.size_flags_stretch_ratio = label.size_flags_stretch_ratio
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(label)
	return box


func _get_minimum_size() -> Vector2:
	var child := get_child(0) as Control if get_child_count() > 0 else null
	return Vector2(child.get_combined_minimum_size().x if child != null else 0.0, css_height)


func _notification(what: int) -> void:
	if what == NOTIFICATION_SORT_CHILDREN and get_child_count() > 0:
		var child := get_child(0) as Control
		var tall := maxf(child.get_combined_minimum_size().y, css_height)
		fit_child_in_rect(child, Rect2(0, roundf((css_height - tall) * 0.5), size.x, tall))
