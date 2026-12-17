class_name FlowBusy
extends RefCounted
## The "Securing session" card shown while signing in and connecting (the
## web's #auth-busy-modal: client-dom-markup.ts, client-auth-ui.ts,
## client-steampunk-theme-style.css): spinner, title, what is happening, a
## lore line, "Report bug" after eight seconds, "Retry" after a minute
## offline, and the waitlist when the Sector Contest is full.

const RETRY_BUTTON_AFTER_S := 60.0
const REPORT_AFTER_S := 8.0

var title := ""
var detail := ""
var error := false
## SEASON_FULL: no spinner, no quote, the waitlist button instead.
var season_full := false
var since := 0.0
## When the server first stopped answering; a Retry button comes after a minute.
var offline_since := 0.0
var on_retry := Callable()
var on_back := Callable()
var on_report := Callable()
var waitlist: FlowWaitlist
var _title_label: Label
var _copy_label: Label
var _buttons: BoxContainer
var _shown := ""


## False when the card is not on screen yet and must be built.
func take(next_title: String, next_detail: String, is_error: bool, is_full := false) -> bool:
	var rebuilt := is_error != error or is_full != season_full
	title = next_title
	detail = next_detail
	error = is_error
	season_full = is_full
	if rebuilt or _title_label == null or not is_instance_valid(_title_label):
		return false
	_title_label.text = title
	refresh()
	return true


func refresh() -> void:
	if _copy_label == null or not is_instance_valid(_copy_label):
		return
	var now := Time.get_ticks_msec() / 1000.0
	var elapsed := int(now - since)
	_copy_label.text = detail + ("" if error or season_full or elapsed < 1 else " (%ds elapsed)" % elapsed)
	var wanted := "back" if error else ("full:%s" % FlowWaitlist.label(waitlist.waiting, waitlist.joined, waitlist.failed) if season_full and waitlist != null else "%s|%s" % [now - since >= REPORT_AFTER_S, offline_since > 0.0 and now - offline_since >= RETRY_BUTTON_AFTER_S])
	if wanted == _shown:
		return
	_shown = wanted
	FlowKit.clear(_buttons)
	if error:
		_buttons.add_child(FlowKit.panel_button("Back", on_back))
	elif season_full:
		if waitlist != null:
			var join := FlowKit.panel_button(FlowWaitlist.label(waitlist.waiting, waitlist.joined, waitlist.failed), waitlist.join, 12, 36)
			join.disabled = waitlist.joined
			join.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			join.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			_buttons.add_child(join)
	else:
		if now - since >= REPORT_AFTER_S and on_report.is_valid():
			var report := FlowKit.panel_button("Report bug", on_report, 12, 34)
			report.add_theme_font_override("font", FlowKit.spectral_700)
			_buttons.add_child(report)
		if offline_since > 0.0 and now - offline_since >= RETRY_BUTTON_AFTER_S:
			var retry := FlowKit.panel_button("Retry", on_retry, 12, 34)
			retry.add_theme_font_override("font", FlowKit.spectral_700)
			_buttons.add_child(retry)


func card(view: Vector2) -> Control:
	var narrow := view.x <= 720.0
	var frame := FlowStartParts.auth_panel(16 if view.x <= 480.0 else (18 if narrow else 24), 22 if view.x <= 480.0 else (24 if narrow else 28))
	frame.custom_minimum_size.x = minf(420.0, view.x - 48.0)
	var column := FlowKit.column(10)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	frame.add_child(column)
	var spinner := FlowSpinner.new()
	spinner.custom_minimum_size = Vector2(46, 46)
	spinner.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	spinner.visible = not error and not season_full
	column.add_child(spinner)
	var eyebrow := FlowKit.text("Securing session", FlowKit.spectral, 12, FlowKit.BRASS_300, 0.2, true)
	eyebrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(eyebrow)
	_title_label = FlowKit.wrap(FlowKit.text(title, FlowKit.spectral_700, 22 if view.x <= 480.0 else 26, Color("f4f8ff")), true)
	column.add_child(_title_label)
	_copy_label = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 15, Color("a7b1c2")), true)
	_copy_label.add_theme_constant_override("line_spacing", 4)
	column.add_child(_copy_label)
	if not error and not season_full:
		column.add_child(FlowLore.figure(Color(242 / 255.0, 232 / 255.0, 211 / 255.0, 0.16), Color(242 / 255.0, 232 / 255.0, 211 / 255.0, 0.88), Color(242 / 255.0, 232 / 255.0, 211 / 255.0, 0.55)))
	_buttons = FlowKit.row(8)
	_buttons.alignment = BoxContainer.ALIGNMENT_CENTER
	column.add_child(_buttons)
	_shown = ""
	refresh()
	return frame
