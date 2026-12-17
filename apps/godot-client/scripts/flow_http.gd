class_name FlowHttp
extends RefCounted
## One JSON request to the game's own HTTP API (the gateway beside the
## websocket), awaited: {status, json}. Status 0 means it never arrived.

static func json(owner: Node, method: int, url: String, token := "", payload: Variant = null, timeout := 10.0) -> Dictionary:
	var http := HTTPRequest.new()
	http.timeout = timeout
	owner.add_child(http)
	var headers := PackedStringArray(["Accept: application/json"])
	if token != "":
		headers.append("Authorization: Bearer %s" % token)
	var text := ""
	if payload != null:
		headers.append("Content-Type: application/json")
		text = JSON.stringify(payload)
	if http.request(url, headers, method, text) != OK:
		http.queue_free()
		return {"status": 0, "json": null}
	var result: Array = await http.request_completed
	http.queue_free()
	if int(result[0]) != HTTPRequest.RESULT_SUCCESS:
		return {"status": 0, "json": null}
	var body := (result[3] as PackedByteArray).get_string_from_utf8()
	var parsed: Variant = null
	if body.strip_edges().begins_with("{") or body.strip_edges().begins_with("["):
		parsed = JSON.parse_string(body)
	return {"status": int(result[1]), "json": parsed}


## The gateway's HTTP origin for this game ("https://api.borderempires.com").
static func origin(flow: FlowGame) -> String:
	return FlowStore.http_origin(FlowSettingsPages.ws_url(flow))


## The signed-in player's token for the API: a fresh Firebase ID token, or
## the development token of a local run.
static func token(flow: FlowGame) -> String:
	if FlowStore.entry.get("mode", "args") in ["account", "guest"]:
		return await flow.auth.token_for_server()
	return String(flow.host.get("_args").get("token", "player-1"))


## The web's rallyApiOrigin: where rally links, the waitlist and House Charges live.
static func api_origin(ws_url: String) -> String:
	return FlowStore.http_origin(ws_url)
