extends SceneTree
## Checks for the sign-in, join and reconnect code that need no server:
## godot --headless --path apps/godot-client -s tests/flow_tests.gd
## Firebase is never called: the account code is given a stand-in transport.

var _failures := 0
var _checks := 0
var _calls: Array = []
var _replies: Array = []


func _initialize() -> void:
	FlowStore.reset_for_tests("user://flow-tests.cfg")
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://flow-tests.cfg"))
	_test_store()
	_test_requests()
	await _test_account()
	_test_words()
	_test_link()
	_test_sso_parts()
	await _test_sso_round_trip()
	await _test_adopt()
	_test_landing()
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://flow-tests.cfg"))
	print("%d checks, %d failures" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(condition: bool, message: String) -> void:
	_checks += 1
	if not condition:
		_failures += 1
		printerr("FAIL: %s" % message)


func _fake(url: String, headers: PackedStringArray, body: String) -> Dictionary:
	_calls.append({"url": url, "headers": headers, "body": body})
	return _replies.pop_front()


func _test_store() -> void:
	_check(is_equal_approx(FlowStore.volume(), 0.35), "volume starts at the web's 0.35")
	_check(not FlowStore.muted(), "sound starts on")
	FlowStore.snap = true
	_check(FlowStore.muted(), "a --snap run is muted")
	FlowStore.snap = false
	FlowStore.write("audio", "muted", true)
	FlowStore.reset_for_tests("user://flow-tests.cfg")
	_check(FlowStore.muted(), "mute is remembered")
	FlowStore.write("audio", "muted", false)
	_check(FlowStore.http_origin("wss://api-staging.borderempires.com/ws") == "https://api-staging.borderempires.com", "https origin of a wss address")
	_check(FlowStore.http_origin("ws://127.0.0.1:3101/ws") == "http://127.0.0.1:3101", "http origin of a local address")
	_check(is_equal_approx(FlowAudio.linear(false, 0.5, 0.32), 0.16) and FlowAudio.linear(true, 0.5) == 0.0, "gain follows volume and mute")
	_check(FlowAudio.mode_for(true, true) == "combat" and FlowAudio.mode_for(false, true) == "tension" and FlowAudio.mode_for(false, false) == "calm", "music mode order")


func _test_requests() -> void:
	var sign_in := FlowAuth.request_for("sign_in", "KEY", {"email": "a@b.c", "password": "pw"})
	_check(String(sign_in["url"]).ends_with("accounts:signInWithPassword?key=KEY"), "sign-in address")
	var body: Dictionary = JSON.parse_string(sign_in["body"])
	_check(body["email"] == "a@b.c" and body["password"] == "pw" and body["returnSecureToken"] == true, "sign-in body")
	var guest := FlowAuth.request_for("guest", "KEY")
	_check(String(guest["url"]).ends_with("accounts:signUp?key=KEY") and not (JSON.parse_string(guest["body"]) as Dictionary).has("email"), "guest sign-up carries no email")
	var refresh := FlowAuth.request_for("refresh", "KEY", {"refresh_token": "r/1 2"})
	_check(String(refresh["url"]).begins_with("https://securetoken.googleapis.com/v1/token") and refresh["body"] == "grant_type=refresh_token&refresh_token=r%2F1%202", "refresh is a form post with the token escaped")
	_check(FlowAuth.error_code({"status": 200, "json": {}}) == "", "200 is a success")
	_check(FlowAuth.error_code({"status": 0, "json": null}) == "auth/network-request-failed", "no answer is a network error")
	_check(FlowAuth.error_code({"status": 400, "json": {"error": {"message": "WEAK_PASSWORD : Password should be at least 6 characters"}}}) == "auth/weak-password", "codes with a tail are read")
	_check(FlowAuth.error_text("auth/wrong-password") == "Firebase: Error (auth/wrong-password).", "error sentence as the SDK words it")
	var session := FlowAuth.session_from({"id_token": "i", "refresh_token": "r", "user_id": "u", "expires_in": "3600"}, 100.0)
	_check(session["id_token"] == "i" and session["uid"] == "u" and is_equal_approx(session["expires_at"], 3700.0), "secure-token reply is read")


func _test_account() -> void:
	var auth := FlowAuth.new()
	auth.api_key = "KEY"
	auth.transport = _fake
	root.add_child(auth)
	_check(not auth.signed_in(), "starts signed out")
	_replies = [{"status": 400, "json": {"error": {"message": "INVALID_LOGIN_CREDENTIALS"}}}]
	var failed: String = await auth.sign_in("a@b.c", "bad")
	_check(failed != "" and not auth.signed_in(), "a refused sign-in leaves the player signed out (%s)" % failed)
	_replies = [{"status": 200, "json": {"idToken": "id-1", "refreshToken": "ref-1", "localId": "uid-1", "expiresIn": "3600", "email": "a@b.c"}}]
	_check(await auth.sign_in("a@b.c", "good") == "" and auth.signed_in() and auth.email == "a@b.c" and not auth.guest, "sign-in is kept")
	_calls.clear()
	_check(await auth.token_for_server() == "id-1" and _calls.is_empty(), "a fresh token is reused without a call")
	auth.expires_at = Time.get_unix_time_from_system() + 60.0
	_replies = [{"status": 200, "json": {"id_token": "id-2", "refresh_token": "ref-2", "user_id": "uid-1", "expires_in": "3600"}}]
	_check(await auth.token_for_server() == "id-2" and _calls.size() == 1 and String(_calls[0]["body"]).contains("ref-1"), "a token near expiry is renewed")
	_replies = [{"status": 200, "json": {"id_token": "id-3", "refresh_token": "ref-3", "user_id": "uid-1", "expires_in": "3600"}}]
	_check(await auth.token_for_server(true) == "id-3", "a forced renewal (reconnect, AUTH_FAIL) asks again")
	var again := FlowAuth.new()
	again.transport = _fake
	root.add_child(again)
	again.restore()
	_check(again.signed_in() and again.refresh_token == "ref-3" and again.email == "a@b.c", "the session is restored from user://")
	_replies = [{"status": 0, "json": null}]
	_check(await auth.token_for_server(true) == "" and auth.signed_in(), "a network failure keeps the session")
	_replies = [{"status": 400, "json": {"error": {"message": "TOKEN_EXPIRED"}}}]
	_check(await auth.token_for_server(true) == "" and not auth.signed_in(), "a dead session signs the player out")
	_replies = [{"status": 200, "json": {"idToken": "g", "refreshToken": "gr", "localId": "gu", "expiresIn": "3600"}}]
	_check(await auth.sign_in_guest() == "" and auth.guest and auth.label() == "Guest", "guest session")
	auth.sign_out()
	_check(not auth.signed_in() and String(FlowStore.read("auth", "refresh_token", "")) == "", "sign out forgets the saved session")
	auth.queue_free()
	again.queue_free()


func _test_words() -> void:
	_check(FlowLobbyWords.countdown(5025000.0) == "1:23:45" and FlowLobbyWords.countdown(65000.0) == "1:05" and FlowLobbyWords.countdown(-5.0) == "0:00", "countdown text")
	_check(FlowLobbyWords.wait_hint(3) == "Usually takes just a few seconds... 3s" and FlowLobbyWords.wait_hint(12).begins_with("Taking longer than usual"), "joining hint")
	_check(FlowLobbyWords.difficulty(1, 600.0) == "high" and FlowLobbyWords.difficulty(9, 10.0) == "moderate" and FlowLobbyWords.difficulty(2, 10.0) == "low" and FlowLobbyWords.difficulty(4, -1.0) == "moderate", "difficulty bands")
	var lines := FlowLobbyWords.warning_lines(FlowLobbyWords.DAY_MS * 2.0 + 1000.0, 1000.0, false, 200.0)
	_check(lines[0] == "This Sector Contest is on **day 3**.", "day line")
	_check(lines[1] == "You land with **3,152 extra manpower** (2,000 landing reserve plus 1,152 for the time you missed).", "manpower line: %s" % lines[1])
	_check(String(lines[2]).ends_with("Expect border fights. You can wait for the next Sector Contest instead."), "difficulty line")
	var row := FlowLobbyWords.board_row("public", "Imperial Sector", {"sectorNumber": 7.0, "houses": 3.0, "maxHouses": 120.0, "aiHouses": 20.0, "full": false}, true, "land")
	_check(row["title"] == "Sector #007 · Imperial Sector" and row["detail"] == "3 of 120 player Houses + 20 AI", "sector row")
	_check(FlowSeasonEndTabs.readable("Need 55979 tiles, 1234.5 or 1,000") == "Need 55,979 tiles, 1,234.5 or 1,000", "victory label digits: %s" % FlowSeasonEndTabs.readable("Need 55979 tiles, 1234.5 or 1,000"))
	_check(FlowSeasonEnd.button_label(false, false, false, 3, 10) == "Join the next Sector Contest (3/10)" and FlowSeasonEnd.button_label(false, true, false, 4, 10) == "You're in · 4/10 Houses committed" and FlowSeasonEnd.button_label(true, true, false, 10, 10) == "Starting the next Sector Contest…", "next-contest button")
	_check(FlowSeasonEnd.progress_line(65.0, -INF) == "Building the next world · 1:05" and FlowSeasonEnd.progress_line(95.0, -INF).ends_with("taking longer than usual") and FlowSeasonEnd.progress_line(95.0, 2.2) == "World ready · joining in 3s", "next-world progress line")
	_check(FlowFallen.fell_message({"spawnTileKey": "12,34", "fellToPlayerId": "x"}, "House Rook") == "Your empire fell to House Rook. You've been given a new start at (12, 34).", "fell message")
	_check(FlowFallen.fell_message({"withdrawn": true}, "") == "You withdrew your House. You've been given a new start.", "withdrawn message")


func _test_link() -> void:
	for attempt in [1, 2, 3, 4, 9]:
		var base := minf(16.0, 2.0 * pow(2.0, mini(3, attempt - 1)))
		var wait := FlowLink.backoff_s(attempt)
		_check(wait >= base * 0.5 and wait <= base * 1.5, "backoff for attempt %d" % attempt)
	var live := LiveSession.new()
	live.actions["old"] = {"target": 1, "type": "EXPAND"}
	var adopted := FlowLink.adopt_pending(live, {"recovery": {"nextClientSeq": 9, "pendingCommands": [
		{"commandId": "a", "type": "ATTACK", "status": "ACCEPTED", "payload": {"fromX": 1, "fromY": 1, "toX": 2, "toY": 1}},
		{"commandId": "b", "type": "EXPAND", "status": "QUEUED", "payload": {"fromX": 1, "fromY": 1, "toX": 1, "toY": 2}},
		{"commandId": "c", "type": "BUILD", "status": "ACCEPTED", "payload": {}},
	]}})
	_check(adopted == 1 and live.actions.has("a") and not live.actions.has("old") and not live.actions.has("b"), "after a reconnect only accepted claims and attacks are tracked; the rest is dropped")
	live.free()


func _test_sso_parts() -> void:
	var url := FlowSso.page_url("https://staging.borderempires.com/", "oidc.twitch", 49200, "ab12")
	_check(url == "https://staging.borderempires.com/native-signin.html?provider=oidc.twitch&port=49200&state=ab12", "sign-in page address")
	var site := "https://staging.borderempires.com"
	var head := "POST /callback HTTP/1.1\r\nHost: 127.0.0.1:49200\r\nOrigin: %s\r\nContent-Length: 34\r\n\r\n" % site
	_check(FlowSso.parse_request(head.to_utf8_buffer()).is_empty(), "a request waits for its whole body")
	var request := FlowSso.parse_request((head + "state=ab12&refresh_token=r%2F1%2B2").to_utf8_buffer())
	_check(request["method"] == "POST" and request["path"] == "/callback", "request line is read")
	var taken := FlowSso.respond(request, "ab12", site + "/")
	_check(taken["token"] == "r/1+2" and String(taken["reply"]).begins_with("HTTP/1.1 200") and String(taken["reply"]).contains("Signed in"), "the matching state from the web client hands over the token")
	_check(FlowSso.respond(request, "other", site)["token"] == "", "a wrong state is refused")
	_check(FlowSso.respond(request, "ab12", "https://play.borderempires.com")["token"] == "", "a post from another web client is refused")
	request["headers"]["origin"] = "https://evil.example"
	_check(FlowSso.respond(request, "ab12", site)["token"] == "", "a post from another site is refused")
	var get := FlowSso.parse_request("GET /callback?state=ab12&refresh_token=x HTTP/1.1\r\n\r\n".to_utf8_buffer())
	_check(String(FlowSso.respond(get, "ab12", site)["reply"]).begins_with("HTTP/1.1 404"), "a token in a URL is never taken")
	_check(FlowStore.server("staging")["web"] == "https://staging.borderempires.com", "staging signs in on the staging web client")


## The listener end to end: the page address, then the browser's form POST.
func _test_sso_round_trip() -> void:
	var run := FlowSso.new()
	var opened: Array[String] = []
	run.open_url = func(address: String) -> int:
		opened.append(address)
		return OK
	root.add_child(run)
	var result: Array = []
	run.done.connect(func(token: String, error: String) -> void: result.append_array([token, error]))
	_check(run.begin("google.com", "http://localhost:5173") == "" and opened.size() == 1, "the browser is sent to the page")
	var query := FlowSso.parse_form(opened[0].split("?")[1])
	var port := int(query["port"])
	var peer := StreamPeerTCP.new()
	peer.connect_to_host("127.0.0.1", port)
	var body := "state=%s&refresh_token=tok-9" % query["state"]
	var sent := false
	for i in 300:
		await process_frame
		peer.poll()
		if not sent and peer.get_status() == StreamPeerTCP.STATUS_CONNECTED:
			peer.put_data(("POST /callback HTTP/1.1\r\nOrigin: http://localhost:5173\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: %d\r\n\r\n%s" % [body.length(), body]).to_utf8_buffer())
			sent = true
		if not result.is_empty():
			break
	_check(result == ["tok-9", ""], "the listener takes the token from the browser (%s)" % [result])
	run.queue_free()
	_check(FlowSso.available(), "desktop builds offer browser sign-in")


func _test_adopt() -> void:
	var auth := FlowAuth.new()
	auth.api_key = "KEY"
	auth.transport = _fake
	root.add_child(auth)
	_calls.clear()
	_replies = [
		{"status": 200, "json": {"id_token": "id-s", "refresh_token": "ref-s", "user_id": "uid-s", "expires_in": "3600"}},
		{"status": 200, "json": {"users": [{"localId": "uid-s", "email": "t@twitch.tv", "displayName": "Streamer"}]}},
	]
	_check(await auth.adopt("ref-s") == "" and auth.signed_in() and not auth.guest and auth.uid == "uid-s", "a browser session is taken over")
	_check(auth.email == "t@twitch.tv" and auth.label() == "Streamer", "its email and name are read")
	_check(String(_calls[1]["url"]).contains("accounts:lookup") and String(_calls[1]["body"]).contains("id-s"), "lookup sends the new ID token")
	_replies = [{"status": 400, "json": {"error": {"message": "INVALID_REFRESH_TOKEN"}}}]
	_check(await auth.adopt("bad") != "", "a bad token is refused")
	auth.sign_out()
	auth.queue_free()


## Stands in for the live game: remembers where the camera was sent.
class CameraGame extends LiveGame:
	var flown: Array[int] = []

	func fly_to(index: int) -> void:
		flown.append(index)


class QuietFlow extends FlowGame:
	func toast(_text: String, _title := "", _kind := "") -> void:
		pass


## Playtest 2026-12: Redeploy left the camera on the old, now unexplored, spot.
func _test_landing() -> void:
	var session := LiveSession.new()
	session.world = TownParityTest._world()
	var game := CameraGame.new()
	var flow := QuietFlow.new()
	flow.session = session
	flow.game = game
	var fallen := FlowFallen.new()
	fallen.flow = flow
	fallen.session = session
	var notice := {"id": "landing-1", "reasonCode": "eliminated", "spawnTileKey": "12,34"}
	FlowStore.write("respawn", "seen", "landing-1")
	session.player = {"respawnNotice": notice}
	fallen.take_init()
	fallen._on_raw("PLAYER_UPDATE", {"gold": 5})
	_check(game.flown.is_empty(), "signing in and ordinary updates leave the camera alone")
	fallen._on_raw("PLAYER_UPDATE", {"respawnNotice": notice})
	var landing := TownParityTest._at(12, 34)
	_check(game.flown == [landing] and session.home == landing, "a redeploy's landing moves the camera and home")
	fallen._take_notice({"id": "landing-2", "reasonCode": "eliminated"}, true)
	_check(not fallen.notice_open, "and the old notice does not cover it")

	var afc := FlowAfc.new()
	afc.flow = flow
	afc.session = session
	session.leaderboard = {"overall": [{"id": "p2", "name": "House Kara", "rank": 2}]}
	session.player = {"afcRecovery": {"requiredSince": 1, "lostAt": {"x": 5, "y": 6, "captorId": "p2"}}}
	_check(afc._loss() == "Captured by House Kara · (5, 6)", "the lost AFC card names the captor and the place")
	afc._show_loss()
	_check(game.flown.back() == TownParityTest._at(5, 6), "Show on map goes there")
	session.player["afcRecovery"]["lostAt"]["captorId"] = "p9"
	_check(afc._loss() == "Captured · (5, 6)", "a captor without a name is left out")
	session.player["afcRecovery"].erase("lostAt")
	_check(afc._loss() == "", "a loss saved without a place says nothing")
	_check(FlowAfc.loss_line({"x": 5, "y": 6}, "") == "Destroyed · (5, 6)", "a destroyed AFC has no captor")
	for node: Node in [afc, fallen, flow, game, session]:
		node.free()
