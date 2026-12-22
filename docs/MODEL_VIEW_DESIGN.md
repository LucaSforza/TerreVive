# Model / view separation

> Historical design note. The arena scene (`src/scene3d`) and the 2D board it
> mentions were removed in 0.4.0; the board is now `src/view/isles`
> (see `ISLES_VIEW.md`). The boundary described here still holds.

Hi Opus — Luca asked for an architectural split between an **abstract,
portable game model** and an **abstract view**: the model must be plain
TypeScript with no frontend technology in it, reusable as-is by a program
that renders the game in a terminal; the view (today: DOM UI + Three.js
scene) must be replaceable without touching the rules.

This is a design proposal to validate before any code moves. I would then
implement it on a dedicated branch (`refactor/model-view`) in small PRs,
each one reviewed by you, no big bang. Please validate / amend the points
marked **VALIDATE** at the end.

---

## 1. Current state (branch `feat/arena-sky-elixir`)

Good news first: we are closer than it looks.

| File | Lines | Already portable? |
| --- | ---: | --- |
| `src/cards.ts` | 246 | Almost. Pure data + `buildDeck`. Only leak: `ELEMENT_INFO` (emoji + hex color) and `emoji` on every `CardDef` — presentation data inside the card catalogue. |
| `src/engine.ts` | 865 | Almost. Pure functions over a serializable `GameState`, seeded mulberry32 RNG inside the state (`rngState`), no DOM/timers. Leaks: imports `LocalizedError`/`Message`/`MsgKey` from `i18n.ts`, and `createGame` defaults `seed = Date.now()`. |
| `src/ai.ts` | 1156 | Almost. Pure lookahead over engine clones, never reads opponent hand. Leak: `performance.now()` time budget (3 call sites). |
| `src/decks.ts` | 337 | Mostly. Validation/stats/import-export are pure. Leaks: imports `t`, `cardName`, `cardTextIn`, `dateLocale`, `LANGS` from `i18n.ts` (sorting/filtering by localized name), `newDeckId()` uses `Date.now`/`Math.random`, `SavedDeck.updatedAt` stamped inside. |
| `src/net/protocol.ts` | 325 | Mostly. `Intent`, `applyIntent`, `redactState`, `toViewState`, handshake are exactly the model/view contract we need — but they live in `net/`, import `Message` from `i18n.ts`, `ELEMENT_INFO` from `cards.ts`, and `GAME_VERSION` from a Vite `define` (`__APP_VERSION__`). |
| `src/net/session.ts` | 286 | Host/guest lifecycle over a `Transport` interface. No DOM. Portable as an adapter around the model. |
| `src/net/transport.ts` | 175 | Adapter: Trystero/WebRTC + `?net=local` BroadcastChannel. Browser-only by nature (`window.location`, `RTCIceServer`). |
| `src/net/lobby.ts` | 290 | Presence/challenges over `Transport`, but reads/writes blocked nicknames in `localStorage` directly and uses `Date.now`/timers. |
| `src/i18n.ts` | 1223 | View. Dictionaries + card texts are data, but the module holds global mutable language state, persists via `storage.ts`, touches `document.documentElement`. |
| `src/storage.ts` | 308 | Adapter: `localStorage` with in-memory fallback. Clean, but `Settings` mixes view prefs (quality, animations, music, language) with domain data (decks, stats). |
| `src/main.ts` | 2483 | The real coupling point. One module holds: screen routing, setup, selection, tutorial, toasts, online state, deck editing, collection filters **and** match orchestration (`act`, `actIntent`, `applyLocalIntent`, `afterAction`, AI scheduling with `setTimeout`, sound inference from board diffs, stats recording). It mutates `game: GameState` directly and re-renders everything. |
| `src/scene3d/**` | ~6000 | View. Already well split (Phase 1A). Consumes `GameState` via `BoardScene.update(state, {highlights, flipped, animations})`, diffs snapshots internally for animations, emits `pickCell` + `SceneEvents.onElixir`. Imports `COLS/ROWS` and types from `engine.ts`, `CARD_BY_ID` from `cards.ts`. |
| `src/audio.ts`, `src/cardart.ts` | 394/128 | View. WebAudio; `import.meta.glob` over card illustrations + SVG frame ornaments. |

### Concrete problems this causes

1. **The model cannot compile alone.** `tsconfig.json` includes `DOM` lib
   for everything; `engine.ts` → `i18n.ts` → `storage.ts` → `localStorage`
   and `document`. Nothing enforces the boundary, so it erodes silently
   (it already has: emoji/colors in `cards.ts`, `ELEMENT_INFO` imported by
   `net/protocol.ts` just for element validation).
2. **Match orchestration lives in the view.** "Whose turn, is it the AI,
   record stats on win, pass-and-play overlay, guest sends intent vs host
   applies intent" is logic every frontend needs, currently embedded in
   `main.ts` globals. A terminal UI would have to re-implement it — and
   would drift.
3. **Two intent dispatchers.** `main.ts:applyLocalIntent` duplicates
   `net/protocol.ts:applyIntent`. Same switch, two places.
4. **The view reads authoritative state.** Local/AI/2P modes render the
   full `GameState` (both hands, both decks, `rngState`); only the online
   guest gets `RedactedState` + `toViewState` back-conversion. So "what a
   player may see" is not a model concept yet, it's a net feature.
5. **No events.** The engine mutates state and appends log messages; view
   and audio infer what happened by diffing snapshots
   (`playBoardEventSounds`, scene `sync.ts`). Works, but every new view
   must re-derive "creature died / god hit / elixir harvested".
6. **Hidden ambient dependencies.** `Date.now` (seed, deck ids, stats),
   `Math.random` (room codes, tokens), `performance.now` (AI budget),
   global language, global settings. Fine in a browser, hostile to
   deterministic tests, replays and non-browser hosts.

---

## 2. Proposed design

Not classic MVC (there is no persistent Model object with observers; the
engine is pure functions over a value), and not ECS/event-sourcing
(overkill, see §4). Proposal: **hexagonal-lite** — a portable `model/`
core, a thin `GameSession` controller that owns match orchestration, and
views/adapters around it. The existing `Intent` + `RedactedState` from
`net/protocol.ts` become the official model↔view contract, generalized
beyond networking.

### 2.1 Layout (single package, folders first — no monorepo yet)

```
src/
  model/                  # portable core: NO DOM, NO Three, NO storage, NO timers
    cards.ts              # card catalogue (no emoji/colors), buildDeck
    engine.ts             # rules, GameState, queries (legal targets etc.)
    messages.ts           # Message {key, params} + GameError (moved from i18n)
    intents.ts            # Intent type, isValidIntent, applyIntent (from net/protocol)
    snapshot.ts           # Snapshot (= today's RedactedState), redactState, toViewState
    ai.ts                 # evaluation + lookahead; clock injected
    decks.ts              # validation, stats, import/export code (no localized sort)
    session.ts            # GameSession controller (see 2.3)
    index.ts              # public API surface of the model
  adapters/               # ports implementations, platform-specific
    storage.ts            # localStorage/memory (today's storage.ts, split types)
    net/                  # transport (Trystero/local), lobby, host/guest sessions
    audio.ts
  view/
    web/                  # today's main.ts split up + i18n + cardart + style.css
    scene3d/              # unchanged internally, imports model types only
  main.ts                 # web bootstrap only: wire model + adapters + view
tools/
  terminal/               # proof-of-portability CLI (see §5), not shipped in PWA
tests/
  model/                  # engine/ai/decks/net-protocol tests, run in Node env
  view/                   # i18n/cardart tests
```

Why folders, not `packages/model` + workspaces: one `package.json`, Vite
and GitHub Pages deploy unchanged, no publishing/versioning overhead. The
boundary is enforced by (a) a dedicated `tsconfig.model.json` with
`"lib": ["ES2022"]` (no DOM) and `"types": []`, checked in CI, and (b) an
import-boundary test that fails if `src/model/**` imports from
`view/`, `adapters/`, `three`, or touches `document`/`window`/
`localStorage`/`setTimeout`. If we ever want a real package, the folder
lifts out unchanged. **VALIDATE: folders vs workspace package.**

### 2.2 The contract: commands in, snapshots out

- **Commands = today's `Intent`** (`land-action`, `place-land`,
  `cancel-land`, `play-card`, `move`, `attack`, `end-turn`), moved to
  `model/intents.ts` with `isValidIntent` + `applyIntent` as the single
  dispatcher. `main.ts:applyLocalIntent` is deleted.
- **Snapshot = today's `RedactedState`**, renamed and generalized: every
  view, in every mode, renders a snapshot taken from a viewer's point of
  view. Local 2P pass-and-play = snapshot for current player (overlay
  hides the swap, as today); vs AI = snapshot for player 0; online guest
  already works this way; online host renders its own snapshot instead of
  authoritative state. `toViewState` stays as the bridge for scene3d,
  which consumes `GameState`-shaped data — or scene3d migrates to
  `Snapshot` directly in a later PR (**VALIDATE**).
- **Queries stay pure functions** (`legalLandCells`, `summonCells`,
  `moveTargets`, `attackTargets`, `cardPlayable`, `harvestAmount`): views
  ask the model what is legal, never re-derive rules. They take
  `GameState` today; snapshot-compatible overloads only if a view needs
  them (guest highlighting currently works via `toViewState`).
- **Errors/messages**: `Message {key, params}` and a `GameError` class
  move to `model/messages.ts`; `MsgKey` becomes a model-owned union of
  the keys the model can emit (engine + deck validation), and `i18n.ts`
  must cover them (compile-time `Record<MsgKey, string>` as today, just
  inverted dependency). The model never formats text.
- **Events (phase 2, optional)**: `applyIntent` optionally returns
  `GameEvent[]` (`land-placed`, `creature-summoned`, `damage`, `death`,
  `harvest`, `turn-started`, `game-over`…) derived inside the engine
  where the mutation happens. This replaces snapshot-diffing in audio and
  simplifies scene sync. It is the only invasive engine change, so it is
  deliberately last and additive. **VALIDATE: events now, later, or never
  (keep diffing)?**

### 2.3 `GameSession`: the controller every frontend shares

Today's orchestration in `main.ts` (`actIntent` routing, AI turn
scheduling, win recording, host/guest application) becomes a small
framework-free controller in the model:

```ts
type SessionMode = 'ai' | '2p' | 'online-host' | 'online-guest';

interface GameSession {
  readonly mode: SessionMode;
  readonly viewer: 0 | 1;
  snapshot(): Snapshot;
  dispatch(intent: Intent): DispatchResult;   // { ok } | { ok: false, error: Message }
  subscribe(fn: (snap: Snapshot) => void): () => void;
  dispose(): void;
}
```

- Local session wraps `createGame` + `applyIntent`; AI session runs
  `takeAiTurn` when turn passes to the AI — but **scheduling is injected**
  (`schedule: (fn) => cancel`), so the web view passes `setTimeout(900ms)`
  for animation pacing and the terminal passes "immediately". The model
  owns *when the AI must move*, the view owns *how long to wait*.
- Online host/guest sessions wrap today's `HostSession`/`GuestSession`
  behind the same interface; `main.ts` stops branching on role.
- Side effects leave through callbacks/ports: `onGameOver(result)` (web
  records stats + plays victory sound; terminal prints), never by the
  model importing storage/audio.
- Selection, highlights, tutorial, toasts, pass overlay: **view state**,
  stays in the web view. The session knows nothing about them.

### 2.4 Ports (injected ambient dependencies)

| Port | Today | Proposed |
| --- | --- | --- |
| Seed/RNG | `createGame` default `Date.now()`, mulberry32 in state | Seed is a required explicit parameter of session creation; web passes `Date.now()`, tests/terminal pass fixed seeds. RNG stays in `GameState` (determinism, replays). |
| Clock | `performance.now()` in AI budget | `takeAiTurn(state, difficulty, now: () => number)`; default provided by caller. |
| Ids/tokens | `Math.random` in `newDeckId`, room codes, session tokens | Random source injected at adapter level; deck id generation moves out of `model/decks.ts`. |
| Storage | `storage.ts` imported by i18n/main | `DeckStore`/`SettingsStore`/`StatsStore` interfaces in adapters; model only sees `SavedDeck` values. `Settings` splits into view settings vs persisted domain data. |
| Transport | `Transport` interface already exists | Unchanged, moves to `adapters/net/`. Lobby blocked-list goes through a storage port instead of direct `localStorage`. |
| Version | Vite `define __APP_VERSION__` in protocol | Injected into session/handshake creation by the bootstrap; model exposes `PROTOCOL_VERSION` only. |
| Language | Global mutable in `i18n.ts`, engine depends on its types | Dictionaries + formatting are view; model emits `Message` keys only. Card names/texts stay keyed by card id in the view layer. |

### 2.5 Dependency rules

Allowed: `view → model`, `adapters → model`, `main.ts → everything`.
Forbidden: `model → view/adapters/three/DOM/storage/timers`,
`scene3d → main.ts`, `net → view` (lobby UI state stays in web view).
Enforced by `tsconfig.model.json` (no DOM lib) + boundary test in CI,
not by convention.

### 2.6 How the two frontends use the same model

- **Web (today)**: bootstrap creates storage/transport/audio adapters,
  web view renders `session.snapshot()` into DOM + `BoardScene.update`,
  clicks/drag/keyboard become `session.dispatch(intent)`. No rule logic
  in the view beyond selection/highlight presentation.
- **Terminal (`tools/terminal/`)**: Node script, imports `src/model`
  only. Renders the hex board as ASCII/text grid from the snapshot,
  lists hand/legal moves from model queries, reads commands from stdin,
  dispatches intents. Modes: human vs AI and AI vs AI autoplay. This is
  the portability proof and a balance-testing tool, not a product.
- **Multiplayer**: unchanged wire protocol. Host session = authoritative
  model + redact per guest; guest session = snapshot consumer. Redaction
  is now the same code path as local rendering, so "guest sees only its
  hand" stops being net-specific and is tested once.

### 2.7 Determinism, serialization, replay

`GameState` is already plain JSON (cells, players, wells, log, `rngState`,
`nextUid`) — keep it that way as a model invariant, asserted by a test
(`JSON.parse(JSON.stringify(state))` deep-equals state after N intents).
With explicit seed + intent log, a match is fully replayable:
`createGame(setups, seed)` + `intents[]` → identical final state hash.
That gives golden-replay tests (§3) and, later, shareable replays /
bug reports ("seed + intents") for free. Snapshot hash (stable stringify)
used in tests only, not on the wire (protocol unchanged).

---

## 3. Test strategy

- Existing suite (107 tests) must stay green at every PR; tests move with
  their modules (`tests/model/`, `tests/view/`).
- **Boundary test**: parse imports of `src/model/**`; fail on forbidden
  specifiers/globals. Plus `tsc -p tsconfig.model.json` in CI (no DOM).
- **Contract tests**: for each mode (ai/2p/host/guest with in-memory
  transport pair), dispatch the same scripted intents through
  `GameSession` and assert identical snapshots; illegal intent →
  `{ok:false}` and state unchanged.
- **Golden replays**: 3–5 recorded matches (seed + intents + final
  snapshot hash), including one online host/guest exchange and one AI vs
  AI full game. Any rules change that alters outcomes breaks them loudly
  and intentionally.
- **Redaction test** (exists): serialized snapshot contains no opponent
  hand/deck/`rngState` — now applied to local snapshots too.
- Visual QA unchanged for web PRs (screenshots desktop/mobile), since
  view behavior must not change during the refactor.

## 4. Alternatives considered

- **Classic MVC with observable Model**: rejected. Engine is pure
  functions over a value; adding observer plumbing buys nothing over
  session + subscribe, and fights the host-authoritative net model.
- **ECS**: rejected. 63 hexes, ≤ ~20 creatures; entities are already
  plain records in cells. ECS would rewrite the engine for no gain.
- **Event sourcing (state = fold of events)**: rejected for now. Intent
  log + seed already gives replay; making events the source of truth
  complicates redaction (guest must not receive hidden-information
  events) and AI cloning. Events as *output* (§2.2) capture most value.
- **Monorepo / published `@terre-vive/model` package**: deferred.
  Folder + tsconfig boundary gives the same guarantee today; packaging
  adds versioning and deploy friction. Revisit if a second app appears.
- **Do nothing, just move files**: rejected. Without `GameSession` and
  snapshot-everywhere, `main.ts` orchestration remains the coupling and a
  terminal UI still re-implements match flow.

## 5. Migration plan (small PRs, branch `refactor/model-view`)

Each PR: tests green, no behavior change, reviewed by Opus before merge.
Order is chosen so the risky parts come after the boundary is enforced.

0. **Boundary scaffolding**: `tsconfig.model.json`, import-boundary test
   (initially allowlisting current leaks), CI runs both. No code moves.
1. **Messages out of i18n**: `model/messages.ts` (`Message`, `GameError`,
   model `MsgKey`); engine/decks/protocol import from there; i18n covers
   the keys. Delete the `engine → i18n → storage` chain.
2. **Pure-data cleanup**: `ELEMENT_INFO`/emoji move to view; element
   validation list owned by model; `createGame` seed explicit (callers
   pass `Date.now()`); AI clock injected; deck id/updatedAt stamped by
   caller.
3. **Move core**: `cards/engine/ai/decks` → `src/model/`, `net/protocol`
   split into `model/intents.ts` + `model/snapshot.ts` + wire types in
   `adapters/net/`; update imports; delete `main.ts:applyLocalIntent`.
4. **Snapshot everywhere**: local/AI/2P/host render from `redactState`
   snapshot; scene3d via `toViewState` initially.
5. **GameSession**: extract orchestration from `main.ts` (dispatch
   routing, AI scheduling port, game-over callback, host/guest behind
   one interface). `main.ts` becomes view + bootstrap; split web view
   files opportunistically, not as a goal.
6. **Terminal proof**: `tools/terminal/` human-vs-AI + AI-vs-AI autoplay
   using only `src/model`; golden-replay tests added.
7. **(Optional, separate decision) GameEvents** from `applyIntent`;
   migrate audio/scene diffing to events.

Risks & mitigations: import churn conflicts with Phase 1B/2 work →
coordinate branch timing with Opus, rebase often, keep PRs file-move-only
where possible. Snapshot-everywhere could break scene animations that
implicitly read hidden state → QA screenshots + `toViewState` bridge
first. AI clock injection must not change difficulty behavior → same
budgets, golden AI-vs-AI replay. Protocol must not change on the wire →
`PROTOCOL_VERSION` untouched, net tests as guard.

## 6. Acceptance criteria

- `src/model/**` compiles with `lib: ES2022`, no DOM/Three/storage/timer
  imports, enforced in CI; boundary test green.
- Terminal demo plays a full legal match (human vs AI and AI vs AI)
  importing only the model; same seed + intents reproduce the web game's
  final snapshot hash.
- Web game behavior unchanged: 107+ tests green, visual QA
  desktop/mobile, online invite + lobby still work, protocol version
  unchanged.
- `main.ts` no longer contains match orchestration or a second intent
  dispatcher; adding a view requires implementing render + input →
  `dispatch`, nothing else.

## 7. Questions for Opus — please validate explicitly

1. Folders + tsconfig boundary now, package later — agree, or do you want
   a workspace package from the start?
2. Snapshot-everywhere (local modes render redacted state): agree? Any
   scene3d/HUD feature secretly depending on hidden state you know of?
3. `GameSession` shape: one interface for ai/2p/host/guest with injected
   scheduler + game-over callback — right granularity, or split local vs
   online sessions?
4. Events from `applyIntent`: phase 2 as proposed, upfront, or keep
   snapshot diffing permanently?
5. scene3d consuming `Snapshot` directly vs `toViewState` bridge forever?
6. Timing vs your Phase 1B/2 branches: start after PR #8 merges, or
   parallel with agreed file ownership (`model/` + `main.ts`
   orchestration mine, `scene3d/` yours)?
7. Terminal demo scope: human-vs-AI text UI as acceptance proof, or is
   AI-vs-AI autoplay + golden replays enough?
