class_name SocialPress
extends RefCounted
## Test help: --press=Accept|Decline presses, six seconds after the world is
## up and then every three seconds, the first visible button whose text
## starts with each label. Lets a headless run press the real buttons.


static func run(state: SocialState, labels: String) -> void:
	if labels == "":
		return
	var delay := 6.0
	for label: String in labels.split("|", false):
		state.get_tree().create_timer(delay).timeout.connect(func() -> void:
			var button := _find(state.get_tree().root, label.to_lower())
			print("press ", label, ": ", "pressed" if button != null else "not found")
			if button != null:
				if button.toggle_mode:
					button.button_pressed = not button.button_pressed
				button.pressed.emit())
		delay += 3.0


static func _find(node: Node, label: String) -> Button:
	if node is Button and (node as Button).is_visible_in_tree() and not (node as Button).disabled and (node as Button).text.to_lower().begins_with(label):
		return node
	for child in node.get_children():
		var found := _find(child, label)
		if found != null:
			return found
	return null
