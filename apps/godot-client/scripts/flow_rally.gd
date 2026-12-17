class_name FlowRally
extends FlowDialog
## "Invite friends": the Rally link card (client-rally-links/client-rally-links.ts).
## Asks the gateway for a link that drops friends in beside the player, and
## offers it to copy.

const PUBLIC_ORIGIN := "https://play.borderempires.com"

var _status: Label
var _output: HBoxContainer
var _link: LineEdit
var _minted := false


func _frame() -> void:
	modal.max_width = 420.0
	modal.margins = [16.0, 16.0]
	var style := FlowKit.panel_box(8, 18, 18)
	style.shadow = Color(0, 0, 0, 0.38)
	style.shadow_size = 27
	style.shadow_offset = Vector2(0, 18)
	modal.build(style, Color.TRANSPARENT, 0)


func open_card() -> void:
	var body := modal.body
	FlowKit.clear(body)
	var head := FlowKit.row(8)
	var title := FlowKit.text("Rally link", FlowKit.spectral_700, 20, FlowKit.PARCH_100)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := Button.new()
	close.text = "✕"
	close.focus_mode = Control.FOCUS_NONE
	close.custom_minimum_size = Vector2(28, 28)
	close.add_theme_font_size_override("font_size", 14)
	close.add_theme_color_override("font_color", FlowKit.PARCH_MUTED)
	close.add_theme_color_override("font_hover_color", FlowKit.BRASS_100)
	close.add_theme_stylebox_override("normal", FlowKit.box(Color.TRANSPARENT, Color.TRANSPARENT, 6, 0))
	close.add_theme_stylebox_override("hover", FlowKit.box(Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.12), Color.TRANSPARENT, 6, 0))
	close.add_theme_stylebox_override("pressed", FlowKit.box(Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.12), Color.TRANSPARENT, 6, 0))
	close.pressed.connect(close_dialog)
	head.add_child(close)
	body.add_child(FlowKit.pad(head, 0, 0, 0, 8))
	_status = FlowKit.wrap(FlowKit.text("Sign in to create a rally link.", FlowKit.spectral, 16, FlowKit.PARCH_300))
	body.add_child(FlowKit.pad(_status, 0, 0, 0, 12))
	_output = FlowKit.row(8)
	_link = LineEdit.new()
	_link.editable = false
	_link.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_link.add_theme_font_override("font", FlowKit.spectral)
	_link.add_theme_font_size_override("font_size", 14)
	_link.add_theme_color_override("font_uneditable_color", FlowKit.PARCH_100)
	_link.add_theme_stylebox_override("read_only", FlowKit.box(Color(12 / 255.0, 9 / 255.0, 6 / 255.0, 0.9), FlowKit.BRASS_700, 6, 1, 10, 10))
	_output.add_child(_link)
	var copy := Button.new()
	copy.text = "Copy"
	copy.focus_mode = Control.FOCUS_NONE
	copy.add_theme_font_override("font", FlowKit.spectral_700)
	copy.add_theme_font_size_override("font_size", 14)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		copy.add_theme_color_override(key, Color("241812"))
	for state: String in ["normal", "hover", "pressed"]:
		copy.add_theme_stylebox_override(state, FlowKit.box(FlowKit.BRASS_300, Color.TRANSPARENT, 6, 0, 12, 0))
	copy.pressed.connect(func() -> void:
		DisplayServer.clipboard_set(_link.text)
		_status.text = "Rally link copied.")
	_output.add_child(copy)
	_output.visible = false
	body.add_child(_output)
	_minted = false
	_show()
	_mint()


## "{origin}/r/{code}" as the native apps build it.
static func share_url(code: String) -> String:
	return "%s/r/%s" % [PUBLIC_ORIGIN, code.uri_encode()]


func _mint() -> void:
	if _minted:
		return
	if FlowStore.entry.get("mode", "args") in ["account", "guest"] and not flow.auth.signed_in():
		_status.text = "Sign in, then this page will create your rally link."
		return
	_minted = true
	_status.text = "Creating rally link..."
	var token := await FlowHttp.token(flow)
	var reply := await FlowHttp.json(self, HTTPClient.METHOD_POST, FlowHttp.api_origin(FlowSettingsPages.ws_url(flow)) + "/rally/links", token, {})
	if not is_open:
		return
	var body: Variant = reply["json"]
	if int(reply["status"]) != 200 or not (body is Dictionary) or String(body.get("code", "")) == "":
		_status.text = String(body["error"]) if body is Dictionary and body.get("error") is String else "Could not create a rally link."
		return
	_link.text = share_url(String(body["code"]))
	_output.visible = true
	_status.text = "Share this link. %d joins remaining." % int(body.get("usesRemaining", 0))


## The invite banner's words for a rally code opened before sign-in
## (renderRallyInvite): the public view of the link, or why there is none.
static func invite_text(reply: Dictionary) -> String:
	if int(reply.get("status", 0)) == 0:
		return "Could not load this rally invite."
	var body: Variant = reply.get("json")
	if int(reply["status"]) != 200 or not (body is Dictionary) or String(body.get("code", "")) == "":
		return "This rally invite is expired or no longer available."
	var expires := ""
	if body.get("expiresAt") != null:
		var when := Time.get_datetime_dict_from_unix_time(int(float(body["expiresAt"]) / 1000.0))
		expires = ", Expires %s %d" % [["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][int(when["month"]) - 1], int(when["day"])]
	return "%s invited you to a rally -- play now or sign in to spawn right next to them. %d joins remaining%s." % [String(body.get("ownerName", "")), int(body.get("usesRemaining", 0)), expires]
