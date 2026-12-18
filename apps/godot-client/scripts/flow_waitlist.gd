class_name FlowWaitlist
extends Node
## The waitlist for the next Sector when this one is full
## (client-sector-waitlist/client-sector-waitlist.ts): GET/POST
## {gateway}/sector/waitlist with the player's token.

signal changed

var ws_url := ""
var auth: FlowAuth
var waiting := 0
var joined := false
var failed := false
var _asked := false


static func label(count: int, is_joined: bool, has_failed: bool) -> String:
	if has_failed:
		return "Couldn't join the waitlist. Tap to try again"
	var houses := "%d %s waiting" % [count, "House" if count == 1 else "Houses"]
	if is_joined:
		return "On the waitlist for the next Sector" + (" · " + houses if count > 0 else "")
	return "Join the waitlist for the next Sector" + (" (%s)" % houses if count > 0 else "")


func _take(reply: Dictionary) -> bool:
	var body: Variant = reply["json"]
	if int(reply["status"]) != 200 or not (body is Dictionary) or body.get("ok") != true:
		return false
	waiting = int(body.get("waitingCount", 0))
	joined = body.get("joined") == true
	return true


## Once, when the full screen first shows: how many Houses are waiting.
func look() -> void:
	if _asked:
		return
	_asked = true
	var token := await auth.token_for_server() if auth != null and auth.signed_in() else ""
	_take(await FlowHttp.json(self, HTTPClient.METHOD_GET, FlowHttp.api_origin(ws_url) + "/sector/waitlist", token))
	changed.emit()


func join() -> void:
	if joined:
		return
	var token := await auth.token_for_server() if auth != null and auth.signed_in() else ""
	failed = token == "" or not _take(await FlowHttp.json(self, HTTPClient.METHOD_POST, FlowHttp.api_origin(ws_url) + "/sector/waitlist", token, {}))
	changed.emit()
