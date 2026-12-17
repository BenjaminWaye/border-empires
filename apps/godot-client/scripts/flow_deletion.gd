class_name FlowDeletion
extends FlowDialog
## "Delete your account" (client-account-deletion/client-account-deletion.ts
## and .css): confirms ownership, then asks the gateway to delete the login
## (POST /account/deletion). Password accounts sign in again first; guests
## need no password. Accounts made with Google, Apple, Twitch or Discord
## must be deleted where that sign-in exists.

var _password: LineEdit
var _confirmation: LineEdit
var _status: Label
var _cancel: Button
var _submit: Button
var _retry_token := ""
var _done := false


func _frame() -> void:
	modal.max_width = 480.0
	modal.margins = [16.0, 16.0]
	modal.build(FlowKit.box(Color("171b1d"), Color("b69a5e"), 12, 1, 24, 24), Color(0, 0, 0, 0.73), 0)


func _field(label: String, secret: bool) -> LineEdit:
	var block := FlowKit.column(6)
	block.add_child(FlowKit.text(label, FlowKit.spectral, 16, Color("f0e4ca")))
	var input := LineEdit.new()
	input.secret = secret
	input.add_theme_font_override("font", FlowKit.spectral)
	input.add_theme_font_size_override("font_size", 16)
	input.add_theme_color_override("font_color", Color("f0e4ca"))
	input.add_theme_stylebox_override("normal", FlowKit.box(Color("0a1015"), Color("b69a5e"), 5, 1, 12, 12))
	input.add_theme_stylebox_override("focus", FlowKit.box(Color("0a1015"), Color("e4c983"), 5, 2, 12, 12))
	block.add_child(input)
	modal.body.add_child(FlowKit.pad(block, 0, 16, 0, 16))
	return input


func _button(label: String, on_press: Callable, danger: bool) -> Button:
	var button := FlowKit.panel_button(label, on_press, 16, 44)
	if danger:
		for state: String in ["normal", "hover", "pressed", "disabled"]:
			button.add_theme_stylebox_override(state, FlowKit.box(Color("46281f"), Color("be755a"), 4, 1, 16, 10))
		for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
			button.add_theme_color_override(key, Color("fff0dc"))
	return button


func needs_password() -> bool:
	return FlowStore.entry.get("mode", "") == "account" and not flow.auth.guest and flow.auth.email != ""


func open_dialog() -> void:
	var body := modal.body
	FlowKit.clear(body)
	_done = false
	_retry_token = ""
	body.add_child(FlowKit.pad(FlowKit.wrap(FlowKit.text("Delete your account", FlowKit.spectral_700, 24, Color("e4c983"))), 0, 0, 0, 12))
	for line: String in ["This permanently removes your Border Empires login. Your profile, linked game data and social data will be deleted or anonymised within 30 days. You cannot recover your empire.", "Shared match outcomes may remain anonymously. Backup copies of the game database expire within 15 days after completion, and a backup of a closed hosted sector's world within 30 days. Cosmetics owned by this account are deleted with it and cannot be restored."]:
		var text := FlowKit.wrap(FlowKit.text(line, FlowKit.spectral, 16, Color("f0e4ca")))
		text.add_theme_constant_override("line_spacing", 4)
		body.add_child(FlowKit.pad(text, 0, 0, 0, 12))
	_password = _field("Password", true) if needs_password() else null
	_confirmation = _field("Type DELETE to confirm", false)
	_status = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 16, Color("f0e4ca")))
	_status.visible = false
	body.add_child(FlowKit.pad(_status, 0, 0, 0, 12))
	var actions := HFlowContainer.new()
	actions.alignment = FlowContainer.ALIGNMENT_END
	actions.add_theme_constant_override("h_separation", 12)
	actions.add_theme_constant_override("v_separation", 12)
	_cancel = _button("Cancel", close_dialog, false)
	_submit = _button("Delete account", _confirm, true)
	actions.add_child(_cancel)
	actions.add_child(_submit)
	body.add_child(actions)
	dismissable = true
	_show()


func _say(text: String) -> void:
	_status.text = text
	_status.visible = text != ""


## What the gateway's answer means (requestDeletion): "" when it is done.
static func failure_text(reply: Dictionary) -> String:
	var status := int(reply.get("status", 0))
	var body: Variant = reply.get("json")
	if status == 401:
		return "Sign in again to confirm ownership, then retry deletion."
	if status != 200 and status != 202:
		return "Deletion could not be confirmed. Please retry; keep this window open if your login has already been removed."
	if not (body is Dictionary) or not (body.get("request") is Dictionary):
		return "Invalid deletion response. Please retry."
	if body.get("ok") != true:
		return "Deletion was not confirmed. Please retry."
	return ""


func _confirm() -> void:
	if _done:
		return
	if _confirmation.text != "DELETE" or (_password != null and _password.text == ""):
		# The web's form refuses to submit until both fields are valid.
		(_confirmation if _confirmation.text != "DELETE" else _password).grab_focus()
		return
	dismissable = false
	_cancel.disabled = true
	_submit.disabled = true
	_say("Confirming ownership and submitting deletion…")
	var failed := ""
	if _retry_token == "":
		if FlowStore.entry.get("mode", "args") not in ["account", "guest"]:
			failed = "Sign in with this account on the website to delete it."
		elif _password != null:
			# Signing in again proves ownership and gives the fresh token the gateway asks for.
			var refused := await flow.auth.sign_in(flow.auth.email, _password.text)
			if refused != "":
				failed = "Could not verify ownership. Check your password or sign-in method and try again."
		if failed == "":
			_retry_token = await flow.auth.token_for_server(true)
			if _retry_token == "":
				failed = "Could not verify ownership. Check your password or sign-in method and try again."
	if failed == "":
		var reply := await FlowHttp.json(self, HTTPClient.METHOD_POST, FlowHttp.origin(flow) + "/account/deletion", _retry_token, {"confirmation": "DELETE"}, 20.0)
		failed = failure_text(reply)
		if int(reply["status"]) == 401:
			_retry_token = ""
		if failed == "":
			_finish(reply["json"]["request"])
			return
	dismissable = true
	_cancel.disabled = false
	_submit.disabled = false
	_say(failed)


func _finish(request: Dictionary) -> void:
	_done = true
	if _password != null:
		_password.text = ""
		_password.editable = false
	_confirmation.editable = false
	_submit.visible = false
	var by := Time.get_date_string_from_unix_time(int(float(request.get("completeBy", 0)) / 1000.0)) if request.get("completeBy") is float or request.get("completeBy") is int else String(request.get("completeBy", "")).left(10)
	_say("Your login has been deleted. Associated data deletion is scheduled by %s. Reference: %s. Save this reference if you need support." % [FlowDates.local_date(by), String(request.get("requestId", ""))])
	flow.auth.sign_out()
	_cancel.text = "Close"
	_cancel.disabled = false
	dismissable = true


## After a deletion "Close" leaves for the title screen: the login is gone.
func close_dialog() -> void:
	super.close_dialog()
	if _done:
		FlowStore.entry = {}
		get_tree().reload_current_scene()
