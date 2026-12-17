extends HudScreenBase
## Settings is the web's own dialog (FlowSettings). This is what the social
## helper's Settings rows (SocialSettings.cosmetics) draw with: the dialog's
## card and switch row.

func _card() -> PanelContainer:
	return FlowKit.panel(FlowKit.card_box())


func _toggle_row(label: String, on: bool, on_change: Callable) -> Control:
	return FlowSettingsKit.toggle_row(label, "", on, on_change)
