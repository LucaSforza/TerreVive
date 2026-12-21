# Per-player board view

Each player chooses their own board view — 3D arena, 3D isles
([ISLES_VIEW.md](ISLES_VIEW.md)) or 2D painted board —
and two online players can play the same match with different views
(host 3D + guest 2D, or vice versa). This is the model/view separation
doing its job: the wire carries intents and redacted state, never pixels.

## How it works

- The preference lives only in local settings (`settings.board`, persisted
  on the device). It is never part of the game state, the redacted
  snapshot, or any intent.
- The handshake declares it for information only: `hello.boardView`
  (guest) and `welcome.hostBoardView` (host), type `BoardViewPref`.
  `checkHello` does not validate it — a missing or bogus value is ignored
  and can never block a match. Neither side applies the other's value;
  sessions only expose it (`guestBoardView` / `hostBoardView`) so the UI
  could mention it.
- Protocol version is unchanged: the fields are optional and additive,
  old clients simply omit them.
- UI: the choice is on the Online screen before creating/joining a room
  (with a hint that the opponent may use a different view), in Settings,
  and as a button in the match HUD that cycles through the views. Switching mid-match disposes
  the current `BoardView` and mounts the other one over the same state:
  no reconnect, no state loss, online session untouched.

## Verification

- Unit tests (`tests/net.test.ts`): host 3D + guest 2D and vice versa over
  the fake transport — handshake, redaction unchanged (no `boardView` in
  the state payload), intents flow both ways; bogus `boardView` in hello
  does not block.
- Browser QA (`?net=local`, two pages): host rendered the 3D canvas while
  the guest rendered the 2D board in the same match. Mid-match switch
  under headless SwiftShader was too slow to screenshot (two software 3D
  scenes); the switch path is the same dispose/recreate used by Settings.
