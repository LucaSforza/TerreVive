import './style.css';
import {
  CARDS,
  CARD_BY_ID,
  ELEMENT_INFO,
  type CardDef,
  type CardElement,
  type Element,
} from './model/cards';
import {
  ALL_KEYWORDS,
  LANGS,
  LocalizedError,
  cardName,
  cardText,
  dateLocale,
  elementName,
  elementStyle,
  presetGuide,
  formatMessage,
  getLang,
  initI18n,
  keywordInfo,
  onLangChange,
  setLang,
  t,
  typeName,
  type Lang,
  type Message,
  type MsgKey,
} from './i18n';
import {
  COLS,
  ROWS,
  attack,
  attackTargets,
  cancelPendingLand,
  cardPlayable,
  cellAt,
  chooseLandAction,
  createGame,
  effectiveAtk,
  eventNeedsTarget,
  eventTargets,
  landCount,
  legalLandCells,
  moveCreature,
  moveTargets,
  placeLand,
  playCard,
  summonCells,
  type Cell,
  type GameState,
  type LandAction,
} from './model/engine';
import type { Difficulty } from './model/ai';
import type { TurnStep } from './model/replay';
import { groupHistory, visibleEntries } from './history';
import {
  DECK_SIZE,
  MAX_COPIES,
  maxCopiesOf,
  deckStats,
  exportDeckCode,
  filterCards,
  importDeckCode,
  newDeckId,
  presetDecks,
  sortCards,
  validateDeck,
  type SavedDeck,
} from './decks';
import {
  deleteDeck,
  loadDecks,
  loadSettings,
  loadStats,
  recordMatch,
  saveSettings,
  upsertDeck,
  type Settings,
} from './storage';
import homeTallUrl from './assets/home/home-tall.webp';
import homeWideUrl from './assets/home/home-wide.webp';
import { musicOn, playSfx, setMusicOn, syncMusic, type SfxName } from './audio';
import { createIslesView } from './view/isles';
import type { BoardHighlight, BoardView, ElixirHarvest } from './view/boardView';
import { GameSession } from './model/session';
import { applyIntent } from './model/intents';
import {
  makeRoomCode,
  matchRoomId,
  normalizeRoomCode,
  toViewState,
  LOBBY_ROOM_ID,
  type DeckPayload,
  type Intent,
} from './net/protocol';
import { joinTransport } from './net/transport';
import { GuestSession, HostSession, type SessionEvent } from './net/session';
import { LobbyClient, type LobbyPlayer } from './net/lobby';
import {
  cardArtUrl,
  cardBackEmblemSvg,
  cornerSprigSvg,
  elementIconSvg,
  eventBadgeSvg,
  shieldSvg,
} from './cardart';

type Mode = 'ai' | '2p' | 'online';
type Screen = 'home' | 'setup' | 'game' | 'collection' | 'decks' | 'deck-edit' | 'stats' | 'settings' | 'online';
type Selection =
  | { kind: 'card'; uid: number }
  | { kind: 'creature'; col: number; row: number }
  | { kind: 'info'; col: number; row: number }
  | null;

const app = document.querySelector<HTMLDivElement>('#app')!;
const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

let settings: Settings = loadSettings();
let screen: Screen = 'home';
let showRules = false;
let cardDetailId: string | null = null;
/** Toast as a localizable message: re-localized when the language changes. */
let toast: Message | null = null;

const setup = {
  mode: 'ai' as Mode,
  // Empty = default localized name, resolved at startup.
  names: ['', ''],
  deckIds: ['preset-fuoco', 'preset-acqua'] as [string, string],
  difficulty: 'normal' as Difficulty,
};

let game: GameState | null = null;
let selection: Selection = null;
let passOverlay = false;
let aiThinking = false;
let confirmEnd = false;
let showLog = false;
let matchRecorded = false;
let tutorialStep = -1;
/** Handle of the pending AI turn timeout, so a quit or a new match can cancel it. */
let aiTimer: number | null = null;

// ---------- AI turn, move by move ----------
// The turn is already played in `session.state`; until the player has gone
// through it, `game` is the state of the step on screen.
let replay: { steps: TurnStep[]; index: number } | null = null;
/** Off after "skip for the whole match"; every match starts with it on. */
let replayOn = true;
/** The next board render shows the state at once, without animating the change. */
let jumpCut = false;

// ---------- online (P2P friendly matches, issue #5) ----------
// Host runs the engine (player 0); guest sends intents and renders the
// redacted state it receives (player 1). See src/net/.
interface OnlineState {
  role: 'host' | 'guest' | null;
  myIndex: 0 | 1;
  roomCode: string;
  joinCode: string;
  nickname: string;
  status: Message | null;
  connected: boolean;
  opponentName: string;
  rematchVoted: boolean;
  rematchFromOpponent: boolean;
  ended: Message | null;
  lobby: LobbyClient | null;
  lobbyPlayers: LobbyPlayer[];
  lobbyLooking: boolean;
  incomingChallenge: LobbyPlayer | null;
  host: HostSession | null;
  guest: GuestSession | null;
}
const online: OnlineState = {
  role: null,
  myIndex: 0,
  roomCode: '',
  joinCode: '',
  nickname: '',
  status: null,
  connected: false,
  opponentName: '',
  rematchVoted: false,
  rematchFromOpponent: false,
  ended: null,
  lobby: null,
  lobbyPlayers: [],
  lobbyLooking: false,
  incomingChallenge: null,
  host: null,
  guest: null,
};
const NICKNAME_KEY = 'terre-vive-nickname';
const SESSION_KEY = 'terre-vive-online-session';

const collection = {
  query: '',
  element: 'all' as CardElement | 'all',
  type: 'all' as CardDef['type'] | 'all',
  maxCost: 9,
  sort: 'cost' as 'cost' | 'name' | 'attack' | 'health',
  special: 'all' as 'all' | 'legendary' | 'expansion',
};

/** Special filter for the deckbuilder pool (same options as the collection). */
let deckPoolSpecial: 'all' | 'legendary' | 'expansion' = 'all';

/** Legendary: the `legendary` flag of the card definition (cards.ts). */
function isLegendary(def: CardDef): boolean {
  return def.legendary === true;
}

function matchesSpecial(def: CardDef, special: 'all' | 'legendary' | 'expansion'): boolean {
  if (special === 'legendary') return isLegendary(def);
  if (special === 'expansion') return def.expansion === true;
  return true;
}

let editing: SavedDeck | null = null;
let deckCodeText = '';

function sfx(name: SfxName): void {
  playSfx(name, settings.audio);
}
/** Active UI animations: user setting plus system preference. */
function motionOk(): boolean {
  return settings.animations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function allDecks(): SavedDeck[] {
  return [...presetDecks(), ...loadDecks()];
}
function deckById(id: string): SavedDeck {
  return allDecks().find((d) => d.id === id) ?? presetDecks()[0];
}
const elementColor = (el: CardElement): string => (el === 'neutra' ? '#8a7a5c' : ELEMENT_INFO[el].color);
const elementEmoji = (el: CardElement): string => (el === 'neutra' ? '🏳️' : ELEMENT_INFO[el].emoji);

/** EN/IT language selector (home and settings). */
function langSwitchHtml(): string {
  return `<div class="lang-switch" role="group" aria-label="${esc(t('common.language'))}">
    ${LANGS.map(
      (lang) =>
        `<button type="button" data-action="lang" data-lang="${lang}" class="${getLang() === lang ? 'selected' : ''}" aria-pressed="${getLang() === lang}">${lang.toUpperCase()}</button>`,
    ).join('')}
  </div>`;
}

// ---------- match ----------

function isHumanTurn(): boolean {
  if (!game || game.winner !== null || aiThinking || replay || passOverlay) return false;
  if (setup.mode === 'online') return online.connected && !online.ended && game.turn === online.myIndex;
  return setup.mode === '2p' || game.turn === 0;
}

/** Index of the player whose hand/board side we render. */
function viewPlayerIndex(): number {
  if (!game) return 0;
  if (setup.mode === 'online') return online.myIndex;
  return setup.mode === 'ai' ? 0 : game.turn;
}

function selectedCardDef(): CardDef | null {
  if (!game || selection?.kind !== 'card') return null;
  const uid = selection.uid;
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  return hand ? CARD_BY_ID[hand.defId] : null;
}

type TargetKind = BoardHighlight['kind'];
function currentTargets(): Map<string, TargetKind> {
  const out = new Map<string, TargetKind>();
  if (replay) return replayCells(replay.steps[replay.index]);
  if (!game || !isHumanTurn()) return out;
  const key = (c: { col: number; row: number }) => `${c.col},${c.row}`;
  if (game.pendingLand) {
    for (const c of legalLandCells(game, game.turn)) out.set(key(c), 'land');
    return out;
  }
  if (selection?.kind === 'card') {
    const def = selectedCardDef();
    if (!def) return out;
    if (def.type !== 'event') {
      for (const c of summonCells(game, game.turn, def)) out.set(key(c), 'summon');
    } else if (def.effect) {
      for (const c of eventTargets(game, game.turn, def.effect)) out.set(key(c), 'event');
    }
  }
  if (selection?.kind === 'creature') {
    for (const c of moveTargets(game, selection.col, selection.row)) out.set(key(c), 'move');
    for (const c of attackTargets(game, selection.col, selection.row)) out.set(key(c), 'attack');
  }
  return out;
}

interface BoardSnapshot {
  occupants: Map<number, string>;
  godHp: [number, number];
  logKeys: string[];
}

/** Harvests queued for the next board render (orb-flight animation). */
let pendingHarvests: ElixirHarvest[] = [];

function boardSnapshot(): BoardSnapshot | null {
  if (!game) return null;
  const occupants = new Map<number, string>();
  for (const cell of game.cells) {
    if (cell.occupant) occupants.set(cell.occupant.uid, cell.occupant.defId);
  }
  return { occupants, godHp: [game.players[0].hp, game.players[1].hp], logKeys: game.log.map((e) => JSON.stringify(e)) };
}

/**
 * Sound "juice" inferred from the board diff (like the scene animations):
 * legendary summon, last breath on death, crowd cheer on a kill or a god hit.
 * The engine emits no events, so the occupants are compared before and after the action.
 * (The cheer and death sounds are derived from that diff.)
 */
function playBoardEventSounds(before: BoardSnapshot | null): void {
  if (!before || !game) return;
  const after = boardSnapshot();
  if (!after) return;
  // Immediate elixir harvests: new log.harvestWell entries since the snapshot
  // (log is append-only, capped from the front) queue the orb animation and
  // the elixir sound, whichever action caused the adjacency.
  let overlap = Math.min(before.logKeys.length, after.logKeys.length);
  while (
    overlap > 0 &&
    before.logKeys.slice(before.logKeys.length - overlap).join('\n') !==
      after.logKeys.slice(0, overlap).join('\n')
  ) {
    overlap -= 1;
  }
  const fresh = game.log.slice(overlap);
  for (const entry of fresh) {
    if (entry.key !== 'log.harvestWell' || !entry.params) continue;
    pendingHarvests.push({
      col: Number(entry.params.col),
      row: Number(entry.params.row),
      targetCol: Number(entry.params.targetCol ?? entry.params.col),
      targetRow: Number(entry.params.targetRow ?? entry.params.row),
      owner: Number(entry.params.owner ?? game.turn),
    });
    sfx('elixir');
  }
  let cheer = false;
  for (const [uid, defId] of after.occupants) {
    if (before.occupants.has(uid)) continue;
    const def = CARD_BY_ID[defId];
    if (def && isLegendary(def)) sfx('legendary');
  }
  for (const [uid, defId] of before.occupants) {
    if (after.occupants.has(uid)) continue;
    cheer = true;
    const def = CARD_BY_ID[defId];
    if (def.onDeath !== undefined || def.keywords.includes('last-breath')) sfx('last-breath');
  }
  if (after.godHp[0] < before.godHp[0] || after.godHp[1] < before.godHp[1]) cheer = true;
  if (cheer && game.winner === null) sfx('cheer');
}

function act(fn: () => void, sound?: SfxName): void {
  const before = boardSnapshot();
  try {
    toast = null;
    fn();
    if (sound) sfx(sound);
    playBoardEventSounds(before);
  } catch (err) {
    toast =
      err instanceof LocalizedError
        ? { key: err.key, params: err.params, details: err.details }
        : { key: 'common.invalidAction' };
    sfx('error');
  }
  afterAction();
  render();
}

/**
 * Routes a player action: locally (AI/2P), through the host session
 * (online host: validate + sync guest), or as an intent to the host
 * (online guest: no optimistic update, the host replies with the state).
 */
function actIntent(intent: Intent, sound?: SfxName): void {
  if (setup.mode !== 'online') {
    act(() => applyLocalIntent(intent), sound);
    return;
  }
  const before = boardSnapshot();
  try {
    toast = null;
    if (online.role === 'host' && online.host) {
      online.host.applyOwnIntent(intent); // onState callback updates `game`
    } else if (online.role === 'guest' && online.guest) {
      online.guest.sendIntent(intent);
      selection = null;
      render();
      return;
    } else {
      return;
    }
    if (sound) sfx(sound);
    playBoardEventSounds(before);
  } catch (err) {
    toast =
      err instanceof LocalizedError
        ? { key: err.key, params: err.params, details: err.details }
        : { key: 'common.invalidAction' };
    sfx('error');
  }
  afterAction();
  render();
}

function applyLocalIntent(intent: Intent): void {
  if (!game) return;
  // Single dispatcher (model/intents) via the shared GameSession controller:
  // the same path the online host and any other view use.
  if (!session || session.state !== game) session = new GameSession(game);
  session.apply(game.turn, intent);
}

function afterAction(): void {
  if (!game || game.winner === null || matchRecorded) return;
  matchRecorded = true;
  const winner = game.players[game.winner];
  recordMatch({
    at: Date.now(),
    mode: setup.mode,
    winnerName: winner.name,
    elements:
      setup.mode === 'online'
        ? [game.players[online.myIndex].element, game.players[1 - online.myIndex].element]
        : [game.players[0].element, game.players[1].element],
    turns: game.turnCount,
    vsAiWon: setup.mode === 'ai' ? game.winner === 0 : undefined,
    winnerElement: winner.element,
  });
  sfx('cheer');
  sfx(
    (setup.mode === 'ai' && game.winner !== 0) ||
      (setup.mode === 'online' && game.winner !== online.myIndex)
      ? 'defeat'
      : 'victory',
  );
}

/** Cells involved in a step of the AI turn. */
function replayCells(step: TurnStep): Map<string, TargetKind> {
  const out = new Map<string, TargetKind>();
  const mark = (c: { col: number; row: number }, kind: TargetKind) => out.set(`${c.col},${c.row}`, kind);
  for (const intent of step.intents) {
    if (intent.kind === 'place-land') mark(intent, 'land');
    else if (intent.kind === 'move') {
      mark(intent.from, 'selected');
      mark(intent.to, 'move');
    } else if (intent.kind === 'attack') {
      mark(intent.from, 'selected');
      mark(intent.target, 'attack');
    } else if (intent.kind === 'play-card' && intent.target) {
      mark(intent.target, step.entries[0]?.key === 'log.summon' ? 'summon' : 'event');
    }
  }
  return out;
}

const STEP_SOUNDS: Partial<Record<string, SfxName>> = {
  'log.landCreated': 'land',
  'log.landActionDraw': 'draw',
  'log.landActionElixir': 'elixir',
  'log.summon': 'summon',
  'log.playEvent': 'damage',
  'log.attack': 'attack',
  'log.attackRetaliation': 'attack',
  'log.attackGod': 'attack',
};

/** Starts showing an AI turn already played in the session. */
function startReplay(turn: TurnStep[]): void {
  // Handing the turn over is not a move: its effects show when the replay ends.
  const steps = turn.filter((s) => s.intents[s.intents.length - 1]?.kind !== 'end-turn');
  if (steps.length === 0) {
    finishReplay(false);
    return;
  }
  replay = { steps, index: -1 };
  replayNext();
}

function replayNext(): void {
  if (!replay) return;
  if (replay.index >= replay.steps.length - 1) {
    finishReplay(false);
    return;
  }
  const before = boardSnapshot();
  replay.index += 1;
  const step = replay.steps[replay.index];
  game = step.state;
  const sound = STEP_SOUNDS[step.entries[0]?.key];
  if (sound) sfx(sound);
  playBoardEventSounds(before);
  render();
}

function replayBack(): void {
  if (!replay || replay.index === 0) return;
  replay.index -= 1;
  game = replay.steps[replay.index].state;
  jumpCut = true;
  render();
}

/** Back to the real state; `jump` leaves out the animations of what is skipped. */
function finishReplay(jump: boolean): void {
  if (!session) return;
  const before = boardSnapshot();
  replay = null;
  game = session.state;
  selection = null;
  playBoardEventSounds(before);
  if (jump) {
    jumpCut = true;
    pendingHarvests = [];
  }
  afterAction();
  render();
}

/** Cancels a scheduled AI turn (quit or new match) and clears the thinking state. */
function cancelAiTurn(): void {
  if (aiTimer !== null) window.clearTimeout(aiTimer);
  aiTimer = null;
  aiThinking = false;
  replay = null;
}

function startGame(): void {
  cancelAiTurn();
  const decks: [SavedDeck, SavedDeck] = [deckById(setup.deckIds[0]), deckById(setup.deckIds[1])];
  const names: [string, string] =
    setup.mode === 'ai'
      ? [setup.names[0].trim() || t('setup.player1'), 'AI']
      : [
          setup.names[0].trim() || t('setup.player1'),
          setup.names[1].trim() || t('setup.player2'),
        ];
  session = GameSession.start([
    { name: names[0], element: decks[0].element, deck: [...decks[0].cards] },
    { name: names[1], element: decks[1].element, deck: [...decks[1].cards] },
  ]);
  game = session.state;
  screen = 'game';
  selection = null;
  toast = null;
  passOverlay = false;
  confirmEnd = false;
  matchRecorded = false;
  replayOn = true;
  seenHandUids.clear();
  tutorialStep = settings.tutorialDone ? -1 : 0;
  sfx('draw');
  render();
}

function doEndTurn(): void {
  if (!game) return;
  if (!game.landActionUsed && !game.pendingLand && !confirmEnd) {
    confirmEnd = true;
    toast = { key: 'game.confirmEndTurn' };
    render();
    return;
  }
  confirmEnd = false;
  selection = null;
  if (setup.mode === 'online') {
    actIntent({ kind: 'end-turn' }, 'click');
    return;
  }
  act(() => applyLocalIntent({ kind: 'end-turn' }), 'click');
  if (!game || game.winner !== null) return;
  if (setup.mode === '2p') {
    passOverlay = true;
    render();
  } else if (game.turn === 1) {
    aiThinking = true;
    render();
    const scheduledFor = game;
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      // Same match only: the game may have been quit or replaced meanwhile.
      if (game !== scheduledFor || session?.state !== scheduledFor) return;
      const before = boardSnapshot();
      const steps = session.aiTurn(setup.difficulty);
      aiThinking = false;
      if (replayOn) {
        startReplay(steps);
        return;
      }
      playBoardEventSounds(before);
      pendingHarvests = [];
      jumpCut = true;
      selection = null;
      afterAction();
      render();
    }, settings.animations ? 900 : 250);
  }
}

function onCellClick(col: number, row: number): void {
  if (replay) {
    replayNext();
    return;
  }
  if (!game || !isHumanTurn()) return;
  confirmEnd = false;
  const kind = currentTargets().get(`${col},${row}`);
  if (kind === 'land') {
    actIntent({ kind: 'place-land', col, row }, 'land');
    return;
  }
  if ((kind === 'summon' || kind === 'event') && selection?.kind === 'card') {
    const uid = selection.uid;
    const def = selectedCardDef();
    spawnPlayGhost(uid);
    selection = null;
    actIntent({ kind: 'play-card', handUid: uid, target: { col, row } }, def?.type === 'event' ? 'damage' : 'summon');
    return;
  }
  if ((kind === 'move' || kind === 'attack') && selection?.kind === 'creature') {
    const from = { col: selection.col, row: selection.row };
    actIntent(
      kind === 'move'
        ? { kind: 'move', from, to: { col, row } }
        : { kind: 'attack', from, target: { col, row } },
      kind === 'attack' ? 'attack' : 'click',
    );
    if (game && game.winner === null) {
      const pos = kind === 'move' ? { col, row } : from;
      const occ = cellAt(game, pos.col, pos.row).occupant;
      selection =
        occ && occ.owner === game.turn && (occ.movesLeft > 0 || occ.attacksLeft > 0)
          ? { kind: 'creature', ...pos }
          : null;
      render();
    }
    return;
  }
  const cell = cellAt(game, col, row);
  if (cell.occupant && cell.occupant.owner === game.turn) selection = { kind: 'creature', col, row };
  else if (cell.occupant || cell.god !== null || cell.well) selection = { kind: 'info', col, row };
  else selection = null;
  toast = null;
  sfx('click');
  render();
}


// ---------- online session wiring ----------

function myDeckPayload(): DeckPayload {
  const deck = deckById(setup.deckIds[0]);
  return { name: deck.name, element: deck.element, cards: [...deck.cards] };
}

function myNickname(): string {
  return online.nickname.trim() || setup.names[0].trim() || t('setup.player1');
}

function inviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.set('room', code);
  return url.toString();
}

function persistSession(code: string, token: string): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ code, token }));
  } catch { /* storage unavailable */ }
}

function loadPersistedSession(code: string): string | undefined {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { code?: string; token?: string };
    return parsed.code === code ? parsed.token : undefined;
  } catch {
    return undefined;
  }
}

function leaveOnline(toHome = true): void {
  online.host?.close();
  online.guest?.close();
  online.lobby?.close();
  online.host = null;
  online.guest = null;
  online.lobby = null;
  online.role = null;
  online.connected = false;
  online.ended = null;
  online.rematchVoted = false;
  online.rematchFromOpponent = false;
  online.incomingChallenge = null;
  online.lobbyLooking = false;
  if (toHome) {
    game = null;
    screen = 'home';
  }
}

function onOnlineEvent(event: SessionEvent): void {
  switch (event.kind) {
    case 'guest-joined':
      online.connected = true;
      online.opponentName = event.nickname;
      online.status = { key: 'online.connectedTo', params: { player: event.nickname } };
      break;
    case 'guest-reconnected':
      online.connected = true;
      online.ended = null;
      toast = { key: 'online.guestReconnected', params: { player: event.nickname } };
      break;
    case 'guest-left':
      online.connected = false;
      if (game && game.winner === null) toast = { key: 'online.guestLeft' };
      break;
    case 'host-left':
      online.connected = false;
      online.ended = {
        key:
          event.reason === 'version-mismatch'
            ? 'online.versionMismatch'
            : event.reason === 'invalid-deck'
              ? 'online.invalidDeck'
              : event.reason === 'room-full'
                ? 'online.roomFull'
                : 'online.hostLeft',
      };
      if (screen !== 'game') online.status = online.ended;
      break;
    case 'rejected':
      toast = { key: event.errorKey as MsgKey };
      sfx('error');
      break;
    case 'rematch-vote':
      online.rematchFromOpponent = true;
      break;
    case 'error':
      toast = { key: 'online.connectionError' };
      break;
  }
  render();
}

function startOnlineHost(code: string): void {
  leaveOnline(false);
  setup.mode = 'online';
  online.role = 'host';
  online.myIndex = 0;
  online.roomCode = code;
  online.connected = false;
  online.ended = null;
  online.status = { key: 'online.waitingGuest' };
  screen = 'online';
  online.host = new HostSession(
    joinTransport(matchRoomId(code)),
    { nickname: myNickname(), deck: myDeckPayload() },
    {
      onState: (state) => {
        const before = boardSnapshot();
        const wasInGame = screen === 'game';
        game = state;
        if (!wasInGame) {
          screen = 'game';
          selection = null;
          toast = null;
          matchRecorded = false;
          seenHandUids.clear();
          tutorialStep = -1;
        }
        if (state.winner === null) {
          matchRecorded = false;
          // A new match: without this the host could not vote a second rematch.
          online.rematchVoted = false;
          online.rematchFromOpponent = false;
        }
        playBoardEventSounds(before);
        afterAction();
        render();
      },
      onEvent: onOnlineEvent,
    },
  );
  render();
}

function startOnlineGuest(code: string): void {
  leaveOnline(false);
  setup.mode = 'online';
  online.role = 'guest';
  online.myIndex = 1;
  online.roomCode = code;
  online.connected = false;
  online.ended = null;
  online.status = { key: 'online.connecting' };
  screen = 'online';
  online.guest = new GuestSession(
    joinTransport(matchRoomId(code)),
    { nickname: myNickname(), deck: myDeckPayload() },
    {
      onState: (redacted) => {
        const before = boardSnapshot();
        const wasInGame = screen === 'game';
        game = toViewState(redacted, 1);
        online.connected = true;
        online.ended = null; // the host answered again after a dropped connection
        online.opponentName = redacted.players[0].name;
        if (online.guest?.sessionToken) persistSession(code, online.guest.sessionToken);
        if (!wasInGame) {
          screen = 'game';
          selection = null;
          toast = null;
          matchRecorded = false;
          seenHandUids.clear();
          tutorialStep = -1;
        }
        if (game.winner === null) {
          matchRecorded = false;
          online.rematchVoted = false;
          online.rematchFromOpponent = false;
        }
        if (game.turn !== online.myIndex) selection = null;
        playBoardEventSounds(before);
        afterAction();
        render();
      },
      onEvent: onOnlineEvent,
    },
    loadPersistedSession(code),
  );
  render();
}

function enterLobby(): void {
  if (online.lobby) return;
  online.lobby = new LobbyClient(
    joinTransport(LOBBY_ROOM_ID),
    { nickname: myNickname(), element: myDeckPayload().element },
    {
      onPlayers: (players) => {
        online.lobbyPlayers = players;
        if (screen === 'online') render();
      },
      onChallenge: (from) => {
        online.incomingChallenge = from;
        sfx('click');
        render();
      },
      onAccepted: (roomCode, _from, role) => {
        online.incomingChallenge = null;
        online.lobbyLooking = false;
        if (role === 'host') startOnlineHost(roomCode);
        else startOnlineGuest(roomCode);
      },
      onDeclined: (from) => {
        online.lobbyLooking = false;
        online.lobby?.setStatus('idle');
        toast = { key: 'online.challengeDeclined', params: { player: from?.nickname ?? '' } };
        render();
      },
      onError: () => {
        toast = { key: 'online.connectionError' };
        render();
      },
    },
  );
}

// ---------- UI components ----------

/**
 * Card face as in the approved concept: carved-wood frame with corner leaves, cost gem
 * at the top left (color per element), name on a parchment ribbon, illustration in an
 * arched window with a gold band (all 79 cards have one, see cardart.ts), element icons
 * engraved on the sides = required lands, parchment text box, attack and health shields
 * with the number on a plaque underneath.
 * The same frame serves the hand, the collection, the deckbuilder and the detail view.
 * Sizes use cqw units (style.css), so the face scales with its container.
 */
function cardFaceHtml(
  def: CardDef,
  opts: { count?: number; dimmed?: boolean; unit?: { atk: number; hp: number; maxHp: number } } = {},
): string {
  // A unit on the board shows its current attack and health, coloured if changed.
  const { atk, hp, maxHp } = opts.unit ?? { atk: def.atk, hp: def.hp, maxHp: def.hp };
  const atkTone = atk > def.atk ? 'up' : atk < def.atk ? 'down' : '';
  const hpTone = hp < maxHp ? 'down' : hp > def.hp ? 'up' : '';
  const art = cardArtUrl(def.id);
  const artHtml = art
    ? `<img class="cf-img" src="${art}" alt="" draggable="false" />`
    : `<span class="cf-fallback" aria-hidden="true"><span class="cf-medallion">${def.emoji}</span></span>`;
  // Side icons of the frame: one per required land (neutral: one
  // decorative gem per side). Mirrored to the right, as in the concept.
  const sideIcons = elementIconSvg(def.element).repeat(Math.max(def.req, 1));
  const reqTitle = def.req
    ? t('card.reqTitle', { req: def.req, element: def.element })
    : t('card.noReqTitle', { element: def.element });
  const bottom =
    def.type === 'event'
      ? `<span class="cf-event-badge" title="${esc(t('card.eventPlaque'))}">${eventBadgeSvg()}<span class="cf-plaque">${esc(t('card.eventPlaque'))}</span></span>`
      : `${
          def.type === 'structure'
            ? `<span class="cf-shield cf-structure" title="${esc(t('card.structureTitle'))}">${shieldSvg('structure')}</span>`
            : `<span class="cf-shield cf-atk" title="${esc(t('card.attackTitle', { atk }))}">${shieldSvg('atk')}<span class="cf-plaque ${atkTone}">${atk}</span></span>`
        }
         <span class="cf-shield cf-hp" title="${esc(t('card.healthTitle', { hp }))}">${shieldSvg('hp')}<span class="cf-plaque ${hpTone}">${hp}</span></span>`;
  const legendary = isLegendary(def);
  return `<span class="card-face el-${def.element} type-${def.type} ${art ? 'has-art' : 'no-art'} ${opts.dimmed ? 'dimmed' : ''} ${legendary ? 'legendary' : ''}"
      style="--el:${elementColor(def.element)};--name-chars:${cardName(def).length}">
    ${cornerSprigSvg('tl')}${cornerSprigSvg('tr')}${cornerSprigSvg('bl')}${cornerSprigSvg('br')}
    <span class="cf-head">
      <span class="cf-cost" title="${esc(t('card.costTitle', { cost: def.cost }))}"><span>${def.cost}</span></span>
      <span class="cf-ribbon"><span class="cf-name">${esc(cardName(def))}</span></span>
    </span>
    <span class="cf-arch">
      <span class="cf-art">${artHtml}</span>
      <span class="cf-keystone" aria-hidden="true">${elementIconSvg(def.element, 'cf-keystone-icon')}</span>
      <span class="cf-req left" title="${reqTitle}">${sideIcons}</span>
      <span class="cf-req right" title="${reqTitle}">${sideIcons}</span>
      ${opts.count !== undefined ? `<span class="cf-count" title="${esc(t('card.copiesTitle'))}">×${opts.count}</span>` : ''}
    </span>
    <span class="cf-body">
      <span class="cf-meta">${elementIconSvg(def.element, 'cf-meta-icon')}${esc(elementName(def.element))} · ${esc(typeName(def.type))}${legendary ? ` · 👑 ${esc(t('keyword.legendary.name'))}` : ''}</span>
      <span class="cf-text">${esc(cardText(def))}</span>
    </span>
    ${bottom}
  </span>`;
}

/** Card back (opponent hand, deck, discard): wood and emblem, no revealed content. */
function cardBackHtml(extraClass = ''): string {
  return `<span class="card-back ${extraClass}" aria-hidden="true">
    ${cornerSprigSvg('tl')}${cornerSprigSvg('tr')}${cornerSprigSvg('bl')}${cornerSprigSvg('br')}
    ${cardBackEmblemSvg()}
  </span>`;
}

/** Elixir as filled and empty gems (the number remains the source of truth). */
function gemsHtml(elixir: number): string {
  const slots = Math.min(12, Math.max(10, elixir)); // more would push the number out of the panel
  let pips = '';
  for (let i = 0; i < slots; i++) pips += `<span class="gem ${i < elixir ? 'full' : 'empty'}"></span>`;
  return `<span class="gems" role="img" aria-label="${esc(t('game.elixirAria', { elixir: elixir }))}">${pips}</span><strong class="gems-num">${elixir}</strong>`;
}

function cardDetailHtml(): string {
  if (!cardDetailId) return '';
  const def = CARD_BY_ID[cardDetailId];
  if (!def) return '';
  return `<div class="overlay" role="dialog" aria-label="${esc(t('card.detailAria'))}">
    <div class="sheet card-sheet">
      ${cardFaceHtml(def)}
      ${def.keywords.length ? `<div class="glossary">${def.keywords.map((k) => `<p>${esc(keywordInfo(k))}</p>`).join('')}</div>` : ''}
      <button type="button" class="primary" data-action="close-card">${esc(t('common.close'))}</button>
    </div>
  </div>`;
}

function rulesHtml(): string {
  return `<div class="overlay" role="dialog" aria-label="${esc(t('rules.aria'))}">
    <div class="sheet rules">
      <h2>${esc(t('rules.title'))}</h2>
      <p>${t('rules.objective')}</p>
      <p>${t('rules.turn')}</p>
      <p>${t('rules.cards')}</p>
      <p>${t('rules.creatures')}</p>
      <p>${t('rules.wells')}</p>
      <p>${t('rules.decks', { size: DECK_SIZE, max: MAX_COPIES })}</p>
      <h3>${esc(t('rules.keywords'))}</h3>
      <ul>${ALL_KEYWORDS.map((k) => `<li>${esc(keywordInfo(k))}</li>`).join('')}</ul>
      <p>${esc(t('rules.handFatigue'))}</p>
      <p>${t('rules.controls')}</p>
      <button type="button" class="primary" data-action="tutorial-start">${esc(t('rules.reviewTutorial'))}</button>
      <button type="button" class="ghost" data-action="close-rules">${esc(t('rules.gotIt'))}</button>
    </div>
  </div>`;
}

const TUTORIAL_STEPS: MsgKey[] = [
  'tutorial.step1',
  'tutorial.step2',
  'tutorial.step3',
  'tutorial.step4',
  'tutorial.step5',
];

function tutorialHtml(): string {
  if (tutorialStep < 0 || screen !== 'game' || replay) return '';
  const last = tutorialStep >= TUTORIAL_STEPS.length - 1;
  return `<div class="tutorial" role="dialog" aria-label="${esc(t('tutorial.aria'))}">
    <p class="tutorial-step">${esc(t('tutorial.step', { step: tutorialStep + 1, total: TUTORIAL_STEPS.length }))}</p>
    <p>${esc(t(TUTORIAL_STEPS[tutorialStep]))}</p>
    <div class="tutorial-actions">
      <button type="button" class="ghost small" data-action="tutorial-skip">${esc(t('tutorial.skip'))}</button>
      <button type="button" class="primary small" data-action="tutorial-next">${esc(last ? t('tutorial.start') : t('tutorial.next'))}</button>
    </div>
  </div>`;
}

/** Cards fanned on the home page: one per element, plus a neutral one. */
const HOME_CARDS = ['v-cervo', 'f-fenice', 'n-cavaliere', 'a-leviatano', 'd-sfinge'];

function homeHtml(): string {
  const stats = loadStats();
  const tile = (attrs: string, icon: string, label: string, note = ''): string =>
    `<button type="button" class="home-tile" ${attrs}><span aria-hidden="true">${icon}</span><strong>${esc(label)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</button>`;
  return `<main class="home">
    <section class="home-hero">
      <picture class="home-art" aria-hidden="true">
        <source media="(max-width: 47.99rem)" srcset="${homeTallUrl}" />
        <img src="${homeWideUrl}" alt="" fetchpriority="high" />
      </picture>
      ${langSwitchHtml()}
      <div class="home-pitch">
        <h1 class="logo">Terre <span>Vive</span></h1>
        <p class="tagline">${esc(t('home.tagline'))}</p>
        <div class="home-play">
          <button type="button" class="home-cta" data-action="nav" data-screen="setup" data-mode="ai">${esc(t('home.playVsAi'))}</button>
          <button type="button" class="home-alt" data-action="nav" data-screen="online">${esc(t('home.online'))}</button>
          <button type="button" class="home-alt" data-action="nav" data-screen="setup" data-mode="2p">${esc(t('home.twoPlayers'))}</button>
        </div>
        <p class="home-free">${esc(t('home.free'))}</p>
      </div>
    </section>
    <section class="home-more">
      <button type="button" class="home-fan" data-action="nav" data-screen="collection" aria-label="${esc(t('home.collection'))}">
        ${HOME_CARDS.map((id, i) => `<span class="fan-card" style="--i:${i - 2}">${cardFaceHtml(CARD_BY_ID[id])}</span>`).join('')}
      </button>
      <div class="home-cards">
        <h2>${esc(t('home.cardsTitle', { count: CARDS.length }))}</h2>
        <p>${esc(t('home.cardsText'))}</p>
        <nav class="home-tiles">
          ${tile('data-action="nav" data-screen="collection"', '🃏', t('home.collection'), t('common.cards', { count: CARDS.length }))}
          ${tile('data-action="nav" data-screen="decks"', '🎴', t('home.myDecks'), t('home.customCount', { count: loadDecks().length }))}
          ${tile('data-action="nav" data-screen="stats"', '📊', t('home.statistics'), t('home.matchesCount', { count: stats.total }))}
          ${tile('data-action="rules"', '📖', t('common.rules'))}
          ${tile('data-action="nav" data-screen="settings"', '⚙️', t('common.settings'))}
        </nav>
      </div>
    </section>
    <p class="privacy">${esc(t('home.privacy'))}</p>
  </main>`;
}

function deckPickerHtml(playerIdx: number): string {
  const decks = allDecks();
  const current = deckById(setup.deckIds[playerIdx]);
  return `<label class="name-label">${esc(t('setup.deck'))}
    <select id="deck-${playerIdx}" data-deck-select="${playerIdx}">
      ${decks.map((d) => `<option value="${esc(d.id)}" ${d.id === current.id ? 'selected' : ''}>${elementEmoji(d.element)} ${esc(d.name)} (${esc(elementName(d.element))})</option>`).join('')}
    </select></label>
  ${deckGuideHtml(current)}`;
}

/** What a deck does and how to play it; custom decks only get their element's style. */
function deckGuideHtml(deck: SavedDeck): string {
  const guide = presetGuide(deck.id);
  return `<div class="deck-style" style="--el:${elementColor(deck.element)}">
    <p>${esc(guide?.about ?? elementStyle(deck.element))}</p>
    ${guide ? `<p><strong>${esc(t('decks.strategy'))}</strong> ${esc(guide.plan)}</p>` : ''}
  </div>`;
}

function setupHtml(): string {
  const nameInput = (idx: number) =>
    `<label class="name-label">${esc(t('setup.name'))} <input id="name-${idx}" maxlength="16" autocomplete="off" placeholder="${esc(t(idx === 0 ? 'setup.player1' : 'setup.player2'))}" value="${esc(setup.names[idx])}" /></label>`;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(setup.mode === 'ai' ? t('setup.vsAi') : t('setup.twoPlayers'))}</h1>
    </header>
    <section class="panel">
      <fieldset>
        <legend>${esc(t('setup.mode'))}</legend>
        <div class="choices">
          <button type="button" data-action="mode" data-mode="ai" class="${setup.mode === 'ai' ? 'selected' : ''}">🤖 ${esc(t('setup.vsAi'))}</button>
          <button type="button" data-action="mode" data-mode="2p" class="${setup.mode === '2p' ? 'selected' : ''}">👥 ${esc(t('setup.twoPlayers'))}</button>
        </div>
      </fieldset>
      <fieldset>
        <legend>${esc(setup.mode === 'ai' ? t('setup.you') : t('setup.player1'))}</legend>
        ${nameInput(0)}
        ${deckPickerHtml(0)}
      </fieldset>
      <fieldset>
        <legend>${esc(setup.mode === 'ai' ? t('setup.theAi') : t('setup.player2'))}</legend>
        ${setup.mode === '2p' ? nameInput(1) : ''}
        ${deckPickerHtml(1)}
      </fieldset>
      ${
        setup.mode === 'ai'
          ? `<fieldset><legend>${esc(t('setup.aiDifficulty'))}</legend><div class="choices">
              ${(['easy', 'normal', 'hard'] as Difficulty[])
                .map((d) => `<button type="button" data-action="difficulty" data-difficulty="${d}" class="${setup.difficulty === d ? 'selected' : ''}">${esc(t(`difficulty.${d}` as MsgKey))}</button>`)
                .join('')}
            </div></fieldset>`
          : ''
      }
      <button type="button" class="primary big" data-action="start">⚔️ ${esc(t('setup.startMatch'))}</button>
      <button type="button" class="ghost" data-action="nav" data-screen="decks">🎴 ${esc(t('setup.manageDecks'))}</button>
    </section>
  </main>`;
}


function onlineHtml(): string {
  const decks = allDecks();
  const current = deckById(setup.deckIds[0]);
  const waiting = online.role !== null && !online.connected && !online.ended;
  const statusKey = (p: LobbyPlayer): MsgKey =>
    p.status === 'looking' ? 'online.statusLooking' : p.status === 'busy' ? 'online.statusBusy' : 'online.statusIdle';
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="online-back" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('online.title'))}</h1>
    </header>
    <section class="panel">
      <p class="hint">${esc(t('online.intro'))}</p>
      <label class="name-label">${esc(t('online.nickname'))}
        <input id="online-nickname" maxlength="24" autocomplete="off" placeholder="${esc(t('setup.player1'))}" value="${esc(online.nickname)}" /></label>
      <label class="name-label">${esc(t('online.yourDeck'))}
        <select id="deck-0" data-deck-select="0">
          ${decks.map((d) => `<option value="${esc(d.id)}" ${d.id === current.id ? 'selected' : ''}>${elementEmoji(d.element)} ${esc(d.name)} (${esc(elementName(d.element))})</option>`).join('')}
        </select></label>
      ${deckGuideHtml(current)}
      ${
        waiting
          ? `<p class="status">${esc(online.status ? formatMessage(online.status) : '')}</p>
             ${online.role === 'host' ? `<p class="hint">${esc(t('online.shareLink'))}</p>
             <p class="room-code" data-room-code="${esc(online.roomCode)}">${esc(online.roomCode)}</p>
             <input id="online-invite-link" readonly value="${esc(inviteLink(online.roomCode))}" />
             <button type="button" class="ghost" data-action="online-copy">${esc(t('online.copyLink'))}</button>
             <p class="hint">${esc(t('online.hostNote'))}</p>` : ''}`
          : `<button type="button" class="primary big" data-action="online-create">${esc(t('online.createRoom'))}</button>
             <div class="online-join">
               <input id="online-join-code" maxlength="8" autocomplete="off" placeholder="${esc(t('online.roomCode'))}" value="${esc(online.joinCode)}" />
               <button type="button" class="ghost" data-action="online-join">${esc(t('online.join'))}</button>
             </div>`
      }
      ${online.ended ? `<p class="status toast" role="alert">${esc(formatMessage(online.ended))}</p>` : ''}
      ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    </section>
    <section class="panel">
      <h2>${esc(t('online.lobby'))}</h2>
      <p class="hint">${esc(t('online.lobbyIntro'))}</p>
      ${
        online.lobby
          ? `<p class="status">${esc(t('online.playersOnline', { count: online.lobbyPlayers.length }))}</p>
             ${online.lobbyLooking ? `<p class="status">${esc(t('online.looking'))}</p>` : ''}
             <button type="button" class="primary" data-action="online-quick">${esc(online.lobbyLooking ? t('online.stopLooking') : t('online.quickMatch'))}</button>
             <div class="lobby-list">
               ${online.lobbyPlayers.map((p) => `<div class="deck-row">
                   <div class="deck-row-main"><strong>${elementEmoji(p.element)} ${esc(p.nickname)}</strong>
                   <small>${esc(elementName(p.element))} · ${esc(t(statusKey(p)))}</small></div>
                   <div class="deck-row-actions">
                     <button type="button" class="ghost small" data-action="online-challenge" data-peer="${esc(p.peerId)}" ${p.status === 'busy' ? 'disabled' : ''}>${esc(t('online.challenge'))}</button>
                     <button type="button" class="ghost small danger" data-action="online-block" data-nickname="${esc(p.nickname)}">${esc(t('online.block'))}</button>
                   </div>
                 </div>`).join('') || `<p class="empty">${esc(t('online.nobody'))}</p>`}
             </div>`
          : `<button type="button" class="primary big" data-action="online-enter-lobby">${esc(t('online.lobby'))}</button>`
      }
    </section>
    ${online.incomingChallenge ? `<div class="overlay"><div class="sheet center">
      <p class="pass-emoji">⚔️</p>
      <h2>${esc(t('online.challengeFrom', { player: online.incomingChallenge.nickname, element: elementName(online.incomingChallenge.element) }))}</h2>
      <button type="button" class="primary" data-action="online-accept">${esc(t('online.accept'))}</button>
      <button type="button" class="ghost" data-action="online-decline">${esc(t('online.decline'))}</button>
    </div></div>` : ''}
  </main>`;
}

function collectionHtml(): string {
  const cards = sortCards(
    filterCards({
      query: collection.query,
      element: collection.element === 'all' ? undefined : collection.element,
      type: collection.type === 'all' ? undefined : collection.type,
      maxCost: collection.maxCost >= 9 ? undefined : collection.maxCost,
    }).filter((def) => matchesSpecial(def, collection.special)),
    collection.sort,
  );
  const chip = (value: string, label: string, active: boolean, attr: string) =>
    `<button type="button" class="chip ${active ? 'selected' : ''}" data-action="filter" data-${attr}="${value}">${label}</button>`;
  return `<main class="shell wide">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('collection.title'))}</h1><span class="head-note">${esc(t('collection.shownOfTotal', { shown: cards.length, total: CARDS.length }))}</span>
    </header>
    <div class="filters">
      <input id="collection-query" type="search" placeholder="${esc(t('collection.searchPlaceholder'))}" value="${esc(collection.query)}" autocomplete="off" />
      <div class="chip-row">
        ${chip('all', esc(t('collection.allElements')), collection.element === 'all', 'element')}
        ${(Object.keys(ELEMENT_INFO) as Element[]).map((el) => chip(el, `${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}`, collection.element === el, 'element')).join('')}
        ${chip('neutra', `🏳️ ${esc(t('collection.neutralPlural'))}`, collection.element === 'neutra', 'element')}
      </div>
      <div class="chip-row">
        ${chip('all', esc(t('collection.allTypes')), collection.type === 'all', 'type')}
        ${chip('creature', esc(t('typePlural.creature')), collection.type === 'creature', 'type')}
        ${chip('event', esc(t('typePlural.event')), collection.type === 'event', 'type')}
        ${chip('structure', esc(t('typePlural.structure')), collection.type === 'structure', 'type')}
      </div>
      <div class="chip-row">
        ${chip('all', esc(t('collection.allCards')), collection.special === 'all', 'special')}
        ${chip('legendary', `👑 ${esc(t('collection.legendaryOnly'))}`, collection.special === 'legendary', 'special')}
        ${chip('expansion', `✨ ${esc(t('collection.expansion'))}`, collection.special === 'expansion', 'special')}
        <label class="sort-label">${esc(t('collection.maxCost'))}
          <select id="collection-cost">${[1, 2, 3, 4, 5, 9].map((n) => `<option value="${n}" ${collection.maxCost === n ? 'selected' : ''}>${n >= 9 ? esc(t('collection.anyCost')) : n}</option>`).join('')}</select>
        </label>
        <label class="sort-label">${esc(t('collection.sort'))}
          <select id="collection-sort">
            ${(['cost', 'name', 'attack', 'health'] as const).map((s) => `<option value="${s}" ${collection.sort === s ? 'selected' : ''}>${esc(t(`sort.${s}` as MsgKey))}</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="card-grid">
      ${cards.map((def) => `<button type="button" class="grid-card" data-action="card-detail" data-card="${def.id}">${cardFaceHtml(def)}</button>`).join('') || `<p class="empty">${esc(t('collection.noCards'))}</p>`}
    </div>
    <section class="panel glossary-panel">
      <h2>${esc(t('collection.glossaryTitle'))}</h2>
      ${ALL_KEYWORDS.map((k) => `<p>${esc(keywordInfo(k))}</p>`).join('')}
    </section>
  </main>`;
}

function decksHtml(): string {
  const mine = loadDecks();
  const row = (d: SavedDeck, preset: boolean) => {
    const stats = deckStats(d.cards);
    const valid = validateDeck(d).ok;
    return `<div class="deck-row" style="--el:${elementColor(d.element)}">
      <div class="deck-row-main">
        <strong>${elementEmoji(d.element)} ${esc(d.name)}</strong>
        <small>${esc(t('decks.rowMeta', { element: d.element, count: d.cards.length, size: DECK_SIZE, avg: stats.avgCost.toFixed(1) }))}${valid ? '' : esc(t('decks.rowInvalid'))}</small>
        ${preset ? deckGuideHtml(d) : ''}
      </div>
      <div class="deck-row-actions">
        ${preset ? `<button type="button" class="ghost small" data-action="deck-duplicate" data-deck="${esc(d.id)}">${esc(t('decks.duplicate'))}</button>` : `
        <button type="button" class="ghost small" data-action="deck-edit" data-deck="${esc(d.id)}">${esc(t('decks.edit'))}</button>
        <button type="button" class="ghost small" data-action="deck-duplicate" data-deck="${esc(d.id)}">${esc(t('decks.duplicate'))}</button>
        <button type="button" class="ghost small danger" data-action="deck-delete" data-deck="${esc(d.id)}">${esc(t('decks.delete'))}</button>`}
      </div>
    </div>`;
  };
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('decks.title'))}</h1>
    </header>
    <button type="button" class="primary big" data-action="deck-new">${esc(t('decks.new'))}</button>
    <h2 class="section-title">${esc(t('decks.custom'))}</h2>
    ${mine.length ? mine.map((d) => row(d, false)).join('') : `<p class="empty">${esc(t('decks.noCustom'))}</p>`}
    <h2 class="section-title">${esc(t('decks.presets'))}</h2>
    ${presetDecks().map((d) => row(d, true)).join('')}
    <section class="panel import-panel">
      <h2>${esc(t('decks.importTitle'))}</h2>
      <textarea id="deck-code" rows="3" placeholder="${esc(t('decks.importPlaceholder'))}">${esc(deckCodeText)}</textarea>
      <button type="button" class="primary" data-action="deck-import">${esc(t('decks.import'))}</button>
      ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    </section>
  </main>`;
}

function deckEditHtml(): string {
  if (!editing) return decksHtml();
  const d = editing;
  const counts = new Map<string, number>();
  for (const id of d.cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  const validation = validateDeck(d);
  const stats = deckStats(d.cards);
  const pool = sortCards(
    CARDS.filter((c) => (c.element === 'neutra' || c.element === d.element) && matchesSpecial(c, deckPoolSpecial)),
    'cost',
  );
  const poolChip = (value: typeof deckPoolSpecial, label: string) =>
    `<button type="button" class="chip ${deckPoolSpecial === value ? 'selected' : ''}" data-action="filter" data-deck-special="${value}">${label}</button>`;
  const maxCurve = Math.max(1, ...stats.curve);
  return `<main class="shell wide">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="decks" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('deckEdit.title'))}</h1>
      <span class="head-note ${d.cards.length === DECK_SIZE ? 'ok' : ''}">${d.cards.length}/${DECK_SIZE}</span>
    </header>
    <section class="panel">
      <label class="name-label">${esc(t('deckEdit.name'))} <input id="edit-name" maxlength="28" value="${esc(d.name)}" autocomplete="off" /></label>
      <fieldset><legend>${esc(t('deckEdit.element'))}</legend><div class="choices">
        ${(Object.keys(ELEMENT_INFO) as Element[])
          .map((el) => `<button type="button" data-action="edit-element" data-element="${el}" class="${d.element === el ? 'selected' : ''}">${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}</button>`)
          .join('')}
      </div></fieldset>
      <div class="curve" aria-label="${esc(t('deckEdit.costCurve'))}">
        ${stats.curve.map((n, cost) => `<div class="curve-col"><span>${n || ''}</span><div class="curve-bar" style="height:${(n / maxCurve) * 100}%"></div><small>${cost >= 7 ? '7+' : cost}</small></div>`).join('')}
      </div>
      <p class="deck-summary">${esc(t('deckEdit.summary', { avg: stats.avgCost.toFixed(1), creatures: stats.byType.creature ?? 0, events: stats.byType.event ?? 0, structures: stats.byType.structure ?? 0 }))}</p>
      ${validation.ok ? `<p class="status ok">${esc(t('deckEdit.valid'))}</p>` : `<ul class="errors">${validation.errors.map((e) => `<li>${esc(formatMessage(e))}</li>`).join('')}</ul>`}
      <div class="edit-actions">
        <button type="button" class="primary" data-action="deck-save">${esc(t('deckEdit.save'))}</button>
        <button type="button" class="ghost" data-action="deck-export">${esc(t('deckEdit.export'))}</button>
      </div>
      ${deckCodeText ? `<textarea id="deck-code-out" rows="3" readonly>${esc(deckCodeText)}</textarea>` : ''}
      ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    </section>
    <h2 class="section-title">${esc(t('deckEdit.available'))} <small>${esc(t('deckEdit.availableHint', { max: MAX_COPIES }))}</small></h2>
    <div class="chip-row">
      ${poolChip('all', esc(t('collection.allCards')))}
      ${poolChip('legendary', `👑 ${esc(t('collection.legendaryOnly'))}`)}
      ${poolChip('expansion', `✨ ${esc(t('collection.expansion'))}`)}
    </div>
    <div class="card-grid editable">
      ${pool
        .map((def) => {
          const n = counts.get(def.id) ?? 0;
          return `<div class="grid-card-wrap">
            <button type="button" class="grid-card" data-action="card-detail" data-card="${def.id}">${cardFaceHtml(def, { count: n, dimmed: n === 0 })}</button>
            <div class="copy-controls">
              <button type="button" data-action="deck-remove" data-card="${def.id}" ${n === 0 ? 'disabled' : ''} aria-label="${esc(t('deckEdit.removeCard', { card: def.id }))}">−</button>
              <span>${n}/${maxCopiesOf(def)}</span>
              <button type="button" data-action="deck-add" data-card="${def.id}" ${n >= maxCopiesOf(def) || d.cards.length >= DECK_SIZE ? 'disabled' : ''} aria-label="${esc(t('deckEdit.addCard', { card: def.id }))}">＋</button>
            </div>
          </div>`;
        })
        .join('')}
    </div>
  </main>`;
}

function statsHtml(): string {
  const s = loadStats();
  const aiTotal = s.aiWins + s.aiLosses;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('stats.title'))}</h1>
    </header>
    <section class="panel">
      <div class="stat-grid">
        <div><strong>${s.total}</strong><small>${esc(t('stats.matches'))}</small></div>
        <div><strong>${s.aiWins}</strong><small>${esc(t('stats.winsVsAi'))}</small></div>
        <div><strong>${s.aiLosses}</strong><small>${esc(t('stats.lossesVsAi'))}</small></div>
        <div><strong>${aiTotal ? Math.round((s.aiWins / aiTotal) * 100) : 0}%</strong><small>${esc(t('stats.winRateVsAi'))}</small></div>
      </div>
      <h2>${esc(t('stats.byElement'))}</h2>
      ${(Object.keys(ELEMENT_INFO) as Element[])
        .map((el) => {
          const row = s.byElement[el] ?? { played: 0, won: 0 };
          return `<p class="stat-row"><span>${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}</span><span>${esc(t('stats.winsOf', { won: row.won, played: row.played }))}</span></p>`;
        })
        .join('')}
      <h2>${esc(t('stats.recent'))}</h2>
      ${
        s.recent.length
          ? s.recent
              .map(
                (r) =>
                  `<p class="stat-row"><span>${new Date(r.at).toLocaleDateString(dateLocale())} · ${esc(r.mode === 'ai' ? t('stats.vsAi') : r.mode === 'online' ? t('home.online') : t('stats.twoPlayers'))} · ${elementEmoji(r.elements[0])} vs ${elementEmoji(r.elements[1])}</span><span>🏆 ${esc(r.winnerName)} · ${esc(t('stats.turns', { turns: r.turns }))}</span></p>`,
              )
              .join('')
          : `<p class="empty">${esc(t('stats.none'))}</p>`
      }
    </section>
  </main>`;
}

function settingsHtml(): string {
  const toggle = (key: 'animations' | 'audio', label: string, hint: string) =>
    `<label class="toggle-row"><span><strong>${esc(label)}</strong><small>${esc(hint)}</small></span>
      <input type="checkbox" data-setting="${key}" ${settings[key] ? 'checked' : ''} /></label>`;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('settings.title'))}</h1>
    </header>
    <section class="panel">
      <fieldset><legend>${esc(t('common.language'))}</legend>
        ${langSwitchHtml()}
        <p class="hint">${esc(t('settings.languageHint'))}</p>
      </fieldset>
      <fieldset><legend>${esc(t('settings.quality'))}</legend><div class="choices">
        ${(['bassa', 'media', 'alta'] as const)
          .map((q) => `<button type="button" data-action="quality" data-quality="${q}" class="${settings.quality === q ? 'selected' : ''}">${esc(t(`quality.${q}` as MsgKey))}</button>`)
          .join('')}
      </div><p class="hint">${esc(t('settings.qualityHint'))}</p></fieldset>
      ${toggle('animations', t('settings.animations'), t('settings.animationsHint'))}
      ${toggle('audio', t('settings.sound'), t('settings.soundHint'))}
      <label class="toggle-row"><span><strong>${esc(t('settings.music'))}</strong><small>${esc(t('settings.musicHint'))}</small></span>
        <input type="checkbox" data-setting="music" ${musicOn() ? 'checked' : ''} /></label>
      <button type="button" class="ghost" data-action="tutorial-reset">${esc(t('settings.tutorialAgain'))}</button>
      ${toast ? `<p class="status ok">${esc(formatMessage(toast))}</p>` : ''}
    </section>
  </main>`;
}

// ---------- game screen ----------

const OWNER_COLORS = ['#e8c872', '#b48ce8'];
const LAND_COLORS: Record<string, string> = {
  neutra: '#7d9b5a',
  fuoco: '#a03d22',
  acqua: '#2456a0',
  natura: '#256b3e',
  deserto: '#c9a13b',
};

let boardScene: BoardView | null = null;
let session: GameSession | null = null;
let boardHost: HTMLElement | null = null;
let sceneFailed = false;

function ensureScene(): void {
  if (boardScene || sceneFailed) return;
  try {
    const viewEvents = {
      onCell: (col: number, row: number) => onCellClick(col, row),
      onEmptyTap: () => replayNext(),
      onElixir: (e: { x: number; y: number; owner: number }) => flyElixirToGauge(e.x, e.y, e.owner),
    };
    boardScene = createIslesView(viewEvents, settings.quality);
    boardHost = boardScene?.element ?? null;
  } catch {
    boardScene = null;
    boardHost = null;
  }
  if (!boardScene) sceneFailed = true;
}

/**
 * A drop of elixir flies from the creature that absorbed it to the owner's
 * elixir gauge in the HUD, which pulses when it lands.
 */
function flyElixirToGauge(x: number, y: number, owner: number): void {
  if (!motionOk()) return;
  const gauge = app.querySelector<HTMLElement>(`.player-bar[data-player="${owner}"] .pb-elixir`);
  if (!gauge) return;
  const target = gauge.getBoundingClientRect();
  const tx = target.left + target.width / 2;
  const ty = target.top + target.height / 2;
  const drop = document.createElement('div');
  drop.className = 'elixir-drop';
  drop.style.transform = `translate3d(${x}px, ${y}px, 0) scale(0.6)`;
  document.body.appendChild(drop);
  // Arc: rise a little first, then dive into the gauge.
  const midX = (x + tx) / 2 + (tx > x ? -40 : 40);
  const midY = Math.min(y, ty) - 70;
  const anim = drop.animate(
    [
      { transform: `translate3d(${x}px, ${y}px, 0) scale(0.6)`, opacity: 0 },
      { transform: `translate3d(${midX}px, ${midY}px, 0) scale(1.15)`, opacity: 1, offset: 0.45 },
      { transform: `translate3d(${tx}px, ${ty}px, 0) scale(0.5)`, opacity: 0.9 },
    ],
    { duration: 720, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' },
  );
  anim.onfinish = () => {
    drop.remove();
    const bar = app.querySelector<HTMLElement>(`.player-bar[data-player="${owner}"] .pb-elixir`);
    bar?.classList.remove('gain');
    void bar?.offsetWidth;
    bar?.classList.add('gain');
  };
}

function playerBar(idx: number, label: string): string {
  const p = game!.players[idx];
  const info = ELEMENT_INFO[p.element];
  const active = game!.turn === idx && game!.winner === null;
  return `<div class="player-bar ${active ? 'active' : ''}" data-player="${idx}" style="--owner:${OWNER_COLORS[idx]}">
    <span class="pb-name">${info.emoji} ${esc(p.name)} <small>${label}</small></span>
    <span class="pb-stats"><span title="${esc(t('game.godHealth'))}">❤️ ${p.hp}</span><span class="pb-elixir" title="${esc(t('common.elixir'))}">💎${gemsHtml(p.elixir)}</span></span>
  </div>`;
}

/** Opponent's card backs at the top: count only, never the contents. */
function opponentHandHtml(opponent: number): string {
  const n = game!.players[opponent].hand.length;
  const backs = Array.from({ length: n }, (_, i) => {
    const mid = (n - 1) / 2;
    return `<span class="opp-back" style="--rot:${(i - mid) * 5}deg;--dy:${Math.abs(i - mid) * 0.14}rem;--z:${i}">${cardBackHtml()}</span>`;
  }).join('');
  return `<div class="opp-hand" role="img" aria-label="${esc(t('game.opponentHandAria', { count: n }))}">${backs || `<span class="opp-empty">${esc(t('game.noCards'))}</span>`}<span class="opp-count">🃏 ${n}</span></div>`;
}

function cellHtml2d(cell: Cell, viewPlayer: number, targets: Map<string, TargetKind>): string {
  // Rotate continuous odd-r coords for player 2:
  // flipping indices + re-applying the shift shears hex adjacency.
  const x = cell.col + (cell.row % 2 === 1 ? 0.5 : 0);
  const left = ((viewPlayer === 1 ? COLS - 0.5 - x : x) / 7.5) * 100;
  const top = (viewPlayer === 1 ? ROWS - 1 - cell.row : cell.row) * 10.714;
  const target = targets.get(`${cell.col},${cell.row}`);
  const selected =
    selection &&
    (selection.kind === 'creature' || selection.kind === 'info') &&
    selection.col === cell.col &&
    selection.row === cell.row;
  let bg = '#1d3a44';
  if (cell.land) bg = LAND_COLORS[cell.land];
  if (cell.well) bg = '#14555a';
  if (cell.god !== null) bg = cell.god === 0 ? '#5c4a1e' : '#43305c';
  let inner = '';
  if (cell.well) inner = `<span class="cell-emoji">💎</span>`;
  if (cell.god !== null) inner = `<span class="cell-emoji">👑</span><span class="badge hp-badge">❤️${game!.players[cell.god].hp}</span>`;
  if (cell.occupant) {
    const occ = cell.occupant;
    const def = CARD_BY_ID[occ.defId];
    const ready = occ.owner === game!.turn && (occ.movesLeft > 0 || occ.attacksLeft > 0) && game!.winner === null;
    inner = `<span class="token ${ready ? 'ready' : 'spent'}" style="--owner:${OWNER_COLORS[occ.owner]}">
        <span class="cell-emoji">${def.emoji}</span>
        ${def.type === 'structure' ? '' : `<span class="badge atk-badge">⚔️${effectiveAtk(game!, occ)}</span>`}
        <span class="badge hp-badge">❤️${occ.hp}</span>
        ${occ.shieldUp ? '<span class="badge shield-badge">🛡️</span>' : ''}
      </span>`;
  }
  const ownerDot =
    cell.land && cell.landOwner !== null
      ? `<span class="owner-dot" style="background:${OWNER_COLORS[cell.landOwner]}"></span>`
      : '';
  return `<button type="button" class="hex ${target ? `target target-${target}` : ''} ${selected ? 'selected' : ''}"
    style="left:${left}%;top:${top}%;background:${bg}"
    data-action="cell" data-col="${cell.col}" data-row="${cell.row}"
    aria-label="${esc(t('game.cellAria', { col: cell.col + 1, row: cell.row + 1 }))}">${ownerDot}${inner}</button>`;
}

function detailHtml(): string {
  if (!game || !selection) return '';
  if (selection.kind === 'card') {
    const def = selectedCardDef();
    if (!def) return '';
    const playable = cardPlayable(game, game.turn, def);
    const noTarget = def.type === 'event' && !(def.effect && eventNeedsTarget(def.effect));
    const hint = !playable
      ? def.cost > game.players[game.turn].elixir
        ? t('detail.needElixir', { cost: def.cost })
        : def.req > landCount(game, game.turn, def.element as Element)
          ? t('detail.needLands', { req: def.req, element: def.element })
          : def.type === 'event'
            ? t('detail.noTarget')
            : t(def.element === 'neutra' ? 'detail.noFreeLand' : 'detail.noFreeElementLand', { element: def.element })
      : def.type !== 'event'
        ? t('detail.tapLand')
        : noTarget
          ? ''
          : t('detail.tapTarget');
    return `<div class="detail">
      <div class="detail-main"><strong>${def.emoji} ${esc(cardName(def))}</strong> <span class="detail-cost">💎${def.cost}${def.req ? ` · ${elementEmoji(def.element)}×${def.req}` : ''}${def.type !== 'event' ? ` · ⚔️${def.atk} ❤️${def.hp}` : ''}</span>
      <p>${esc(cardText(def))}</p>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>
      <div class="detail-actions">
        ${noTarget && playable ? `<button type="button" class="primary small" data-action="play-event">${esc(t('detail.play'))}</button>` : ''}
        <button type="button" class="ghost small" data-action="deselect">${esc(t('common.cancel'))}</button>
      </div>
    </div>`;
  }
  const cell = cellAt(game, selection.col, selection.row);
  if (cell.god !== null) {
    const p = game.players[cell.god];
    return `<div class="detail"><div class="detail-main"><strong>${esc(t('detail.godOf', { player: p.name }))}</strong><p>${esc(t('detail.godBody', { hp: p.hp, elixir: p.elixir }))}</p></div>
      <div class="detail-actions"><button type="button" class="ghost small" data-action="deselect">${esc(t('common.close'))}</button></div></div>`;
  }
  if (cell.well) {
    return `<div class="detail"><div class="detail-main"><strong>${esc(t('detail.wellTitle'))}</strong><p>${esc(t('detail.wellBody'))}</p></div>
      <div class="detail-actions"><button type="button" class="ghost small" data-action="deselect">${esc(t('common.close'))}</button></div></div>`;
  }
  if (cell.occupant) {
    const occ = cell.occupant;
    const def = CARD_BY_ID[occ.defId];
    // The card itself, with the unit's current numbers; tapping it opens it large.
    return `<div class="unit-card">
      <button type="button" class="unit-card-face" data-action="card-detail" data-card="${def.id}" aria-label="${esc(cardName(def))}">${cardFaceHtml(def, { unit: { atk: effectiveAtk(game, occ), hp: occ.hp, maxHp: occ.maxHp } })}</button>
      <button type="button" class="hud-btn unit-card-close" data-action="deselect" aria-label="${esc(t('common.close'))}">✕</button>
    </div>`;
  }
  return '';
}

/** Uids already seen in hand: new cards "fly" from the deck only once. */
const seenHandUids = new Set<number>();

function pileHtml(kind: 'deck' | 'discard', count: number, label: string): string {
  return `<div class="pile pile-${kind} ${count === 0 ? 'pile-empty' : ''}" role="img" aria-label="${esc(t('hand.pileAria', { label, count }))}" title="${esc(label)}: ${count}">
    ${kind === 'deck' ? cardBackHtml() : cardBackHtml('discard-back')}
    <span class="pile-count">${count}</span><small>${label}</small>
  </div>`;
}

/**
 * Fan-shaped hand at the bottom, with the deck and discard on the sides. Always shows
 * the hand of the "viewed" player (never the AI's in vs AI; in 2P the player whose turn
 * it is, covered by the pass overlay).
 */
function handHtml(viewPlayer: number): string {
  if (!game) return '';
  const player = game.players[viewPlayer];
  const human = isHumanTurn() && game.turn === viewPlayer;
  const n = player.hand.length;
  const mid = (n - 1) / 2;
  const cards = player.hand
    .map((h, i) => {
      const def = CARD_BY_ID[h.defId];
      const playable = human && cardPlayable(game!, game!.turn, def);
      const selected = selection?.kind === 'card' && selection.uid === h.uid;
      const justDrawn = !seenHandUids.has(h.uid) && !passOverlay;
      seenHandUids.add(h.uid);
      const rot = (i - mid) * (n > 5 ? 3.4 : 4.6);
      const dy = Math.abs(i - mid) * 0.34;
      const dragging = drag?.active && drag.uid === h.uid;
      return `<button type="button" class="hand-card ${playable ? 'playable' : 'unplayable'} ${selected ? 'selected' : ''} ${justDrawn && motionOk() ? 'just-drawn' : ''} ${dragging ? 'drag-source' : ''}"
        style="--i:${i};--rot:${rot}deg;--dy:${dy}rem;--z:${i + 1};--draw-delay:${Math.min(i, 7) * 70}ms"
        data-action="card" data-uid="${h.uid}" ${human ? '' : 'disabled'} aria-label="${esc(cardName(def))}">
        ${cardFaceHtml(def)}
      </button>`;
    })
    .join('');
  // Derived discard pile: the engine does not keep a discard pile.
  const onBoard = game.cells.filter((c) => c.occupant?.owner === viewPlayer).length;
  const discard = Math.max(0, DECK_SIZE - player.deck.length - n - onBoard);
  return `<div class="hand-zone">
    ${pileHtml('deck', player.deck.length, t('hand.deck'))}
    <div class="hand" style="--n:${Math.max(n, 1)}" aria-label="${esc(t('hand.yourHand'))}">${cards || `<p class="empty-hand">${esc(t('hand.empty'))}</p>`}</div>
    ${pileHtml('discard', discard, t('hand.discard'))}
  </div>`;
}

function landActionsHtml(): string {
  if (!game) return '';
  const player = game.players[game.turn];
  if (game.pendingLand) {
    return `<div class="land-actions pending">
      <span>${esc(t('land.place', { remaining: game.pendingLand.remaining, land: game.pendingLand.type }))}</span>
      <button type="button" class="ghost small" data-action="cancel-land">${esc(game.pendingLand.placed ? t('land.giveUpRest') : t('common.cancel'))}</button>
    </div>`;
  }
  if (game.landActionUsed) return `<div class="land-actions done"><span>${esc(t('land.used'))}</span></div>`;
  const el = ELEMENT_INFO[player.element];
  const btn = (action: LandAction, label: string) =>
    `<button type="button" data-action="land" data-land="${action}" ${isHumanTurn() ? '' : 'disabled'}>${esc(label)}</button>`;
  return `<div class="land-actions" aria-label="${esc(t('land.actionAria'))}">
    ${btn('two-neutral', t('land.twoNeutral'))}
    ${btn('element', `${el.emoji} ${t('land.oneElement', { element: player.element })}`)}
    ${btn('draw', t('land.draw'))}
    ${btn('elixir', t('land.plusElixir'))}
  </div>`;
}

/** The match so far, by turn and by action (every mode). */
function historyHtml(state: GameState): string {
  const line = (entry: Message) => esc(formatMessage(entry));
  const list = (entries: Message[]) => (entries.length ? `<ul>${entries.map((e) => `<li>${line(e)}</li>`).join('')}</ul>` : '');
  const turns = groupHistory(state.log)
    .map(
      (turn) => `<section style="--owner:${OWNER_COLORS[turn.player]}">
        <h3>${esc(t('history.turn', { turn: turn.turn, player: state.players[turn.player].name }))}</h3>
        ${list(turn.opening)}
        ${turn.actions.length ? `<ol>${turn.actions.map((a) => `<li>${line(a.lead)}${list(a.effects)}</li>`).join('')}</ol>` : ''}
      </section>`,
    )
    .join('');
  return `<div class="log" role="region" tabindex="0" aria-label="${esc(t('history.title'))}">${turns}</div>`;
}

/** Panel of the AI turn: the move in words, the card played, the controls. */
function replayHtml(): string {
  const { steps, index } = replay!;
  const step = steps[index];
  const [lead, ...effects] = step.entries;
  const opening = step.intents.length === 0;
  const played = step.entries[0]?.key === 'log.summon' || step.entries[0]?.key === 'log.playEvent';
  const card = played ? CARD_BY_ID[String(lead.params?.card)] : undefined;
  const last = index === steps.length - 1;
  const nextLabel = !last ? 'replay.next' : step.state.winner === null ? 'replay.finish' : 'replay.result';
  const shown = visibleEntries(effects);
  return `<section class="replay" aria-label="${esc(t('replay.aria'))}">
    <div class="replay-body">
      ${card ? `<button type="button" class="replay-card" data-action="card-detail" data-card="${card.id}" aria-label="${esc(cardName(card))}">${cardFaceHtml(card)}</button>` : ''}
      <div class="replay-text" id="replay-text">
        <p class="replay-count">${esc(t('replay.counter', { step: index + 1, total: steps.length }))}</p>
        <h2>${esc(opening ? t('replay.opening') : formatMessage(lead))}</h2>
        ${shown.length ? `<ul>${shown.map((e) => `<li>${esc(formatMessage(e))}</li>`).join('')}</ul>` : ''}
      </div>
    </div>
    <div class="replay-nav">
      <button type="button" class="ghost" data-action="replay-back" ${index === 0 ? 'disabled' : ''}>◀ ${esc(t('replay.back'))}</button>
      <button type="button" class="primary" data-action="replay-next" aria-describedby="replay-text">${esc(t(nextLabel))} ▶</button>
    </div>
    <div class="replay-skip">
      <button type="button" class="ghost small" data-action="replay-skip">⏭ ${esc(t('replay.skipTurn'))}</button>
      <button type="button" class="ghost small" data-action="replay-skip-match">⏩ ${esc(t('replay.skipMatch'))}</button>
    </div>
    <p class="replay-hint">${esc(t('replay.hint'))}</p>
  </section>`;
}

function gameHtml(): string {
  const state = game!;
  const viewPlayer = viewPlayerIndex();
  const opponent = 1 - viewPlayer;
  const targets = currentTargets();
  ensureScene();
  const lastLog = state.log[state.log.length - 1];
  const opponentLabel = setup.mode === 'ai' ? 'AI' : setup.mode === 'online' ? '🌐' : t('game.opponent');
  const meLabel = setup.mode === '2p' ? t('game.yourTurnLabel') : t('game.you');
  const onlineStatus =
    setup.mode === 'online' && state.winner === null
      ? `<p class="status online-status">${esc(
          online.ended
            ? formatMessage(online.ended)
            : !online.connected
              ? t('online.guestLeft')
              : state.turn === online.myIndex
                ? t('online.yourTurn')
                : t('online.opponentTurn', { player: state.players[state.turn].name }),
        )}</p>`
      : '';
  const statusHtml = `${aiThinking ? `<p class="status">${esc(t('game.aiThinking'))}</p>` : ''}${onlineStatus}${
    toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''
  }`;
  const endTurnBtn = `<button type="button" class="primary end-turn" data-action="end-turn" ${isHumanTurn() ? '' : 'disabled'}>
        ${esc(t('game.endTurn'))}
      </button>`;
  const logHtml = showLog ? historyHtml(state) : '';
  // Against the AI only: online and pass-and-play have just the history.
  const replayBtn =
    setup.mode === 'ai'
      ? `<button type="button" class="hud-btn ${replayOn ? 'on' : ''}" data-action="replay-toggle" aria-pressed="${replayOn}" aria-label="${esc(t(replayOn ? 'replay.on' : 'replay.off'))}" title="${esc(t(replayOn ? 'replay.on' : 'replay.off'))}">🎬</button>`
      : '';

  if (boardScene) {
    // Full-screen match: the 3D canvas covers the viewport, the HUD floats on top.
    return `<main class="game-full">
    <div id="board-slot"></div>
    <div class="hud">
      <div class="hud-top">
        <button type="button" class="hud-btn back" data-action="quit-game" aria-label="${esc(t('game.quit'))}">←</button>
        <div class="hud-opp">
          ${playerBar(opponent, opponentLabel)}
          ${opponentHandHtml(opponent)}
        </div>
        <div class="hud-menu">
          <button type="button" class="hud-btn" data-action="rules" aria-label="${esc(t('common.rules'))}" title="${esc(t('common.rules'))}">📖</button>
          <button type="button" class="hud-btn ${showLog ? 'on' : ''}" data-action="toggle-log" aria-label="${esc(showLog ? t('game.hideLog') : t('game.showLog'))}" title="${esc(showLog ? t('game.hideLog') : t('game.showLog'))}">📜</button>
          ${replayBtn}
        </div>
      </div>
      <div class="hud-status">${statusHtml}</div>
      ${logHtml ? `<div class="hud-log">${logHtml}</div>` : ''}
      ${replay ? replayHtml() : `<div class="hud-bottom">
        ${detailHtml()}
        ${landActionsHtml()}
        <div class="hud-dock">
          <div class="hud-me">${playerBar(viewPlayer, meLabel)}</div>
          ${handHtml(viewPlayer)}
          <div class="hud-end">${endTurnBtn}</div>
        </div>
        ${showLog ? '' : `<p class="last-log">${esc(lastLog ? formatMessage(lastLog) : '')}</p>`}
      </div>`}
    </div>
  </main>
  ${gameOverlaysHtml()}`;
  }

  // 2D fallback (no WebGL): the classic column layout.
  return `<main class="shell game-shell">
    <div class="game-top">
      <button type="button" class="back" data-action="quit-game" aria-label="${esc(t('game.quit'))}">←</button>
      ${playerBar(opponent, opponentLabel)}
    </div>
    ${opponentHandHtml(opponent)}
    <p class="status toast">${esc(t('game.boardFallback'))}</p>
    <div class="board" role="grid" aria-label="${esc(t('game.boardAria'))}">${state.cells.map((cell) => cellHtml2d(cell, viewPlayer, targets)).join('')}</div>
    ${playerBar(viewPlayer, meLabel)}
    ${replay ? replayHtml() : `${statusHtml}
    ${detailHtml()}
    ${landActionsHtml()}
    ${handHtml(viewPlayer)}`}
    <div class="game-actions">
      <button type="button" class="ghost" data-action="rules">📖 ${esc(t('common.rules'))}</button>
      <button type="button" class="ghost" data-action="toggle-log">${esc(showLog ? t('game.hideLog') : t('game.showLog'))}</button>
      ${replayBtn}
      ${endTurnBtn}
    </div>
    ${showLog ? logHtml : `<p class="last-log">${esc(lastLog ? formatMessage(lastLog) : '')}</p>`}
  </main>
  ${gameOverlaysHtml()}`;
}

function gameOverlaysHtml(): string {
  const state = game!;
  return `  ${tutorialHtml()}
  ${passOverlay ? `<div class="overlay solid"><div class="sheet center">
      <p class="pass-emoji">📱</p><h2>${esc(t('game.passTitle', { player: state.players[state.turn].name }))}</h2>
      <p>${esc(t('game.passBody'))}</p>
      <button type="button" class="primary" data-action="pass-ready">${esc(t('game.passReady', { player: state.players[state.turn].name }))}</button>
    </div></div>` : ''}
  ${state.winner !== null && !replay ? `<div class="overlay"><div class="sheet center">
      <p class="pass-emoji">🏆</p><h2>${esc(t('game.winner', { player: state.players[state.winner].name }))}</h2>
      <p>${esc(t('game.finalScore', { player: state.players[0].name, hp: state.players[0].hp, player2: state.players[1].name, hp2: state.players[1].hp, turns: state.turnCount }))}</p>
      ${setup.mode === 'online'
        ? `<button type="button" class="primary" data-action="online-rematch" ${online.rematchVoted || !online.connected ? 'disabled' : ''}>${esc(t('online.rematchVote'))}</button>
           ${online.rematchVoted ? `<p>${esc(t('online.rematchWaiting', { player: online.opponentName }))}</p>` : ''}
           ${online.rematchFromOpponent && !online.rematchVoted ? `<p>${esc(t('online.rematchFrom', { player: online.opponentName }))}</p>` : ''}
           ${online.ended ? `<p>${esc(formatMessage(online.ended))}</p>` : ''}`
        : `<button type="button" class="primary" data-action="rematch">${esc(t('game.rematch'))}</button>
           <button type="button" class="ghost" data-action="nav" data-screen="setup">${esc(t('game.changeSettings'))}</button>`}
      <button type="button" class="ghost" data-action="nav" data-screen="home">${esc(t('game.mainMenu'))}</button>
    </div></div>` : ''}`;
}

// ---------- main rendering ----------

/**
 * Highlights for the 3D scene (same API as before): legal cells for the
 * current selection, plus the cell under the finger during a drag.
 */
function updateBoardHighlights(hoverCell?: { col: number; row: number } | null): void {
  if (!boardScene || !game) { pendingHarvests = []; jumpCut = false; return; }
  const highlights: BoardHighlight[] = [...currentTargets()].map(([key, kind]) => {
    const [col, row] = key.split(',').map(Number);
    return { col, row, kind };
  });
  if (selection && (selection.kind === 'creature' || selection.kind === 'info')) {
    highlights.push({ col: selection.col, row: selection.row, kind: 'selected' });
  }
  if (hoverCell) highlights.push({ col: hoverCell.col, row: hoverCell.row, kind: 'selected' });
  boardScene.render(game, {
    highlights,
    flipped: viewPlayerIndex() === 1,
    animations: settings.animations && !jumpCut,
    elixirHarvests: pendingHarvests,
  });
  pendingHarvests = [];
  jumpCut = false;
}

/**
 * Tells the scene which screen bands the HUD covers, so the board is framed
 * in the free area: below the top bar, above the hand dock (the cards may
 * overlap the board's near edge a little, as in a real card table).
 */
function updateSceneInsets(resized = false): void {
  // The replay panel takes the place of the hand: keep the same framing.
  if (!boardScene || (replay && !resized)) return;
  const top = app.querySelector('.hud-top')?.getBoundingClientRect();
  const dock = app.querySelector('.hud-dock, .replay')?.getBoundingClientRect();
  const h = window.innerHeight;
  // Keep the whole board clear of the hand, and of the land actions too
  // where they sit above it (narrow screens).
  const land = app.querySelector('.hud-bottom .land-actions');
  const inFlow = !!land && getComputedStyle(land).position !== 'absolute';
  const cover = inFlow ? land.getBoundingClientRect().top : dock ? dock.top + dock.height * 0.12 : h;
  boardScene.setInsets(top ? top.bottom + 22 : 0, Math.max(0, h - cover));
}
window.addEventListener('resize', () => {
  if (screen === 'game') updateSceneInsets(true);
});

function render(): void {
  document.documentElement.classList.toggle('no-motion', !settings.animations);
  const screens: Record<Screen, () => string> = {
    home: homeHtml,
    setup: setupHtml,
    game: gameHtml,
    collection: collectionHtml,
    decks: decksHtml,
    'deck-edit': deckEditHtml,
    stats: statsHtml,
    settings: settingsHtml,
    online: onlineHtml,
  };
  // The history follows the match, unless the player scrolled up to read.
  const oldLog = app.querySelector('.log');
  const readingAt =
    oldLog && oldLog.scrollTop + oldLog.clientHeight < oldLog.scrollHeight - 24 ? oldLog.scrollTop : null;
  app.innerHTML = screens[screen]() + (showRules ? rulesHtml() : '') + cardDetailHtml();
  if (screen === 'game' && boardScene && boardHost && game) {
    const slot = app.querySelector('#board-slot');
    if (slot) {
      slot.replaceWith(boardHost);
      boardScene.resize();
      updateSceneInsets();
      updateBoardHighlights(drag?.active ? drag.hoverCell : null);
    }
  }
  document.documentElement.classList.toggle('in-match', screen === 'game' && !!boardScene);
  const logEl = app.querySelector('.log');
  if (logEl) logEl.scrollTop = readingAt ?? logEl.scrollHeight;
  // Enter / Space go on to the next move.
  if (replay && !showRules && !cardDetailId) {
    app.querySelector<HTMLElement>('[data-action="replay-next"]')?.focus({ preventScroll: true });
  }
}

// ---------- hand: lifting and dragging ----------
//
// Interaction inspired by digital card games: a fan at the bottom, the card lifts
// on touch or hover, and dragging across the board tilts it like a pendulum. The classic
// tap (select, then tap the cell) is unchanged: a drag starts only beyond a movement threshold.
// Dragging is skipped while a land action is pending.
//
// Legal cells and highlights: the existing selection is reused
// (selection = card -> currentTargets() -> updateBoardHighlights()).
// Cell under the finger: with the 3D scene, exact picking is
// boardScene.pickCell (raycasting); with the 2D fallback board the
// pickCellAtPoint geometric preview is used. If the release does not play
// the card, the selection is restored and the card returns to the hand.

interface DragState {
  uid: number;
  def: CardDef;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  lastX: number;
  lastT: number;
  velX: number; // px/ms, damped: drives the pendulum tilt
  tilt: number;
  active: boolean;
  ghost: HTMLDivElement | null;
  ghostW: number;
  legal: Map<string, TargetKind>;
  noTargetEvent: boolean;
  hoverCell: { col: number; row: number } | null;
  raf: number;
}

let drag: DragState | null = null;
let lastDragEndAt = 0;

const clampNum = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function clearLift(): void {
  app.querySelectorAll('.hand-card.lifted, .hand-card.near-left, .hand-card.near-right').forEach((el) => {
    el.classList.remove('lifted', 'near-left', 'near-right');
  });
}

function setLift(cardEl: HTMLElement): void {
  clearLift();
  cardEl.classList.add('lifted');
  const prev = cardEl.previousElementSibling;
  const next = cardEl.nextElementSibling;
  if (prev?.classList.contains('hand-card')) prev.classList.add('near-left');
  if (next?.classList.contains('hand-card')) next.classList.add('near-right');
}

function boardRect(): DOMRect | null {
  if (boardScene && boardHost) return boardHost.getBoundingClientRect();
  return app.querySelector('.board')?.getBoundingClientRect() ?? null;
}

/**
 * Cell under a screen point. With the 3D scene this is the exact raycast
 * (boardScene.pickCell). The 2D fallback board inverts its percentage layout
 * (see cellHtml2d).
 */
function pickCellAtPoint(x: number, y: number): { col: number; row: number } | null {
  if (!game) return null;
  if (boardScene) return boardScene.pickCell(x, y);
  const rect = boardRect();
  if (!rect || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  // 2D fallback board: inverse of the percentage layout of cellHtml2d.
  const viewPlayer = viewPlayerIndex();
  let best: { col: number; row: number } | null = null;
  let bestD = rect.width * 0.1;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = col + (row % 2 === 1 ? 0.5 : 0);
      const dx = viewPlayer === 1 ? COLS - 0.5 - x : x;
      const dy = viewPlayer === 1 ? ROWS - 1 - row : row;
      const cx = rect.left + ((dx / 7.5) * 100 + 6.67) * (rect.width / 100);
      const cy = rect.top + (dy * 10.714 + 5.9) * (rect.height / 100);
      const d = Math.hypot(x - cx, y - cy);
      if (d < bestD) {
        bestD = d;
        best = { col, row };
      }
    }
  }
  return best;
}

function ghostTransform(d: DragState): string {
  const h = (d.ghostW * 7.2) / 5;
  return `translate3d(${d.x - d.ghostW / 2}px, ${d.y - h * 0.75}px, 0) rotate(${d.tilt}deg)`;
}

function dissolveGhost(ghost: HTMLDivElement, d: DragState): void {
  if (!motionOk()) {
    ghost.remove();
    return;
  }
  const h = (d.ghostW * 7.2) / 5;
  ghost.classList.add('dissolving');
  ghost.style.transform = `translate3d(${d.x - d.ghostW / 2}px, ${d.y - h * 0.75 - 56}px, 0) rotate(0deg) scale(0.5)`;
  window.setTimeout(() => ghost.remove(), 460);
}

/** Card played with a tap: a clone that dissolves from its position in the hand. */
function spawnPlayGhost(uid: number): void {
  if (!motionOk() || drag?.active) return;
  const el = app.querySelector<HTMLElement>(`.hand-card[data-uid="${uid}"]`);
  if (!el || !game) return;
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  if (!hand) return;
  const rect = el.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost play-ghost';
  ghost.style.width = `${rect.width}px`;
  ghost.innerHTML = cardFaceHtml(CARD_BY_ID[hand.defId]);
  ghost.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
  document.body.appendChild(ghost);
  requestAnimationFrame(() => {
    ghost.classList.add('dissolving');
    ghost.style.transform = `translate3d(${rect.left + rect.width * 0.25}px, ${rect.top - rect.height * 0.55}px, 0) scale(0.5)`;
  });
  window.setTimeout(() => ghost.remove(), 520);
}

function startDrag(d: DragState, cardEl: HTMLElement): void {
  d.active = true;
  const rect = cardEl.getBoundingClientRect();
  d.ghostW = rect.width * 1.14;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.width = `${d.ghostW}px`;
  ghost.innerHTML = cardFaceHtml(d.def);
  document.body.appendChild(ghost);
  d.ghost = ghost;
  ghost.style.transform = ghostTransform(d);
  // Existing selection: highlights the legal cells on the 3D scene or 2D board.
  // No full render: the layout must not jump under the finger.
  selection = { kind: 'card', uid: d.uid };
  toast = null;
  app.querySelector('.status.toast')?.remove();
  clearLift();
  cardEl.classList.add('drag-source');
  d.legal = currentTargets();
  if (boardScene) {
    updateBoardHighlights(null);
  } else {
    for (const [key, kind] of d.legal) {
      const [col, row] = key.split(',');
      app
        .querySelector(`.hex[data-col="${col}"][data-row="${row}"]`)
        ?.classList.add('target', `target-${kind}`);
    }
  }
  d.noTargetEvent =
    d.def.type === 'event' &&
    !(d.def.effect && eventNeedsTarget(d.def.effect)) &&
    !!game &&
    cardPlayable(game, game.turn, d.def);
  sfx('click');
  const tick = () => {
    if (!drag || drag !== d || !d.active) return;
    const targetTilt = motionOk() ? clampNum(d.velX * 15, -15, 15) : 0;
    d.tilt += (targetTilt - d.tilt) * 0.16; // damped pendulum
    d.velX *= 0.86;
    if (d.ghost) d.ghost.style.transform = ghostTransform(d);
    d.raf = requestAnimationFrame(tick);
  };
  d.raf = requestAnimationFrame(tick);
}

function updateDragHover(d: DragState): void {
  const cell = boardScene ? boardScene.pickCell(d.x, d.y) : pickCellAtPoint(d.x, d.y);
  const changed = cell?.col !== d.hoverCell?.col || cell?.row !== d.hoverCell?.row;
  d.hoverCell = cell;
  const legalHere = !!cell && d.legal.has(`${cell.col},${cell.row}`);
  d.ghost?.classList.toggle('over-legal', legalHere || (d.noTargetEvent && !!cell));
  d.ghost?.classList.toggle('over-board', !!cell);
  if (!changed) return;
  if (boardScene) {
    updateBoardHighlights(legalHere ? cell : null);
  } else {
    app.querySelectorAll('.hex.drag-hover').forEach((el) => el.classList.remove('drag-hover'));
    if (legalHere && cell) {
      app
        .querySelector(`.hex[data-col="${cell.col}"][data-row="${cell.row}"]`)
        ?.classList.add('drag-hover');
    }
  }
}

function returnGhost(d: DragState): void {
  const ghost = d.ghost;
  const finish = () => {
    ghost?.remove();
    if (drag === d) drag = null;
    render();
  };
  if (!ghost || !motionOk()) {
    finish();
    return;
  }
  const source = app.querySelector<HTMLElement>(`.hand-card[data-uid="${d.uid}"]`);
  const rect = source?.getBoundingClientRect();
  const rot = source ? getComputedStyle(source).getPropertyValue('--rot') : '0deg';
  ghost.classList.add('returning');
  if (rect) {
    const h = (d.ghostW * 7.2) / 5;
    ghost.style.transform = `translate3d(${rect.left + rect.width / 2 - d.ghostW / 2}px, ${rect.top + rect.height / 2 - h / 2}px, 0) rotate(${rot}) scale(${rect.width / d.ghostW})`;
  }
  window.setTimeout(finish, 400);
}

function endDrag(d: DragState, dropped: boolean): void {
  clearLift();
  if (!d.active) {
    if (drag === d) drag = null;
    return; // tap: handled by the existing click
  }
  cancelAnimationFrame(d.raf);
  lastDragEndAt = Date.now();
  const ghost = d.ghost!;
  let played = false;
  if (dropped && game && isHumanTurn()) {
    const rect = boardRect();
    const overBoard =
      !!rect && d.x >= rect.left && d.x <= rect.right && d.y >= rect.top && d.y <= rect.bottom;
    if (d.noTargetEvent && overBoard) {
      dissolveGhost(ghost, d);
      selection = null;
      drag = null;
      actIntent({ kind: 'play-card', handUid: d.uid }, 'damage');
      played = true;
    } else if (d.legal.size > 0 && boardScene && overBoard) {
      // Exact scene picking (raycasting): plays only on a legal cell.
      const cell = boardScene.pickCell(d.x, d.y);
      if (cell && d.legal.has(`${cell.col},${cell.row}`)) {
        dissolveGhost(ghost, d);
        selection = null;
        drag = null;
        actIntent(
          { kind: 'play-card', handUid: d.uid, target: cell },
          d.def.type === 'event' ? 'damage' : 'summon',
        );
        played = true;
      } else {
        selection = { kind: 'card', uid: d.uid };
        render();
      }
    } else if (d.legal.size > 0 && !boardScene) {
      const cell = pickCellAtPoint(d.x, d.y);
      if (cell && d.legal.has(`${cell.col},${cell.row}`)) {
        dissolveGhost(ghost, d);
        selection = null;
        drag = null;
        actIntent(
          { kind: 'play-card', handUid: d.uid, target: cell },
          d.def.type === 'event' ? 'damage' : 'summon',
        );
        played = true;
      }
    }
  }
  if (!played) returnGhost(d);
}

app.addEventListener('pointerdown', (event) => {
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (!cardEl || drag || !game || !isHumanTurn()) return;
  if ((cardEl as HTMLButtonElement).disabled) return;
  const uid = Number(cardEl.dataset.uid);
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  if (!hand) return;
  drag = {
    uid,
    def: CARD_BY_ID[hand.defId],
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    lastX: event.clientX,
    lastT: performance.now(),
    velX: 0,
    tilt: 0,
    active: false,
    ghost: null,
    ghostW: 0,
    legal: new Map(),
    noTargetEvent: false,
    hoverCell: null,
    raf: 0,
  };
  setLift(cardEl);
});

window.addEventListener('pointermove', (event) => {
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const now = performance.now();
  const dt = Math.max(1, now - d.lastT);
  d.velX = d.velX * 0.6 + ((event.clientX - d.lastX) / dt) * 0.4;
  d.lastX = event.clientX;
  d.lastT = now;
  d.x = event.clientX;
  d.y = event.clientY;
  if (!d.active) {
    if (Math.hypot(d.x - d.startX, d.y - d.startY) < 12) return;
    if (!game || game.pendingLand || !isHumanTurn()) return;
    const cardEl = app.querySelector<HTMLElement>(`.hand-card[data-uid="${d.uid}"]`);
    if (!cardEl) return;
    startDrag(d, cardEl);
  }
  updateDragHover(d);
});

window.addEventListener('pointerup', (event) => {
  if (drag && event.pointerId === drag.pointerId) endDrag(drag, true);
});
window.addEventListener('pointercancel', (event) => {
  if (drag && event.pointerId === drag.pointerId) endDrag(drag, false);
});

// Lift with mouse or keyboard (touch is handled by pointerdown).
app.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse' || drag?.active) return;
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl && !(cardEl as HTMLButtonElement).disabled) setLift(cardEl);
});
app.addEventListener('pointerout', (event) => {
  if (event.pointerType !== 'mouse' || drag) return;
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl && !cardEl.contains(event.relatedTarget as Node)) clearLift();
});
app.addEventListener('focusin', (event) => {
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl) setLift(cardEl);
});
app.addEventListener('focusout', () => {
  if (!drag) clearLift();
});
app.addEventListener('dragstart', (event) => {
  if ((event.target as HTMLElement).closest('.hand-card')) event.preventDefault();
});

// ---------- events ----------

app.addEventListener('input', (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === 'online-nickname') {
    online.nickname = target.value;
    try { localStorage.setItem(NICKNAME_KEY, target.value); } catch { /* ignore */ }
    online.lobby?.setIdentity(myNickname(), myDeckPayload().element);
  } else if (target.id === 'online-join-code') online.joinCode = target.value;
  else if (target.id === 'name-0') setup.names[0] = target.value;
  else if (target.id === 'name-1') setup.names[1] = target.value;
  else if (target.id === 'collection-query') {
    collection.query = target.value;
    const pos = target.selectionStart;
    render();
    const input = app.querySelector<HTMLInputElement>('#collection-query');
    if (input) {
      input.focus();
      input.setSelectionRange(pos, pos);
    }
  } else if (target.id === 'edit-name' && editing) editing.name = target.value;
  else if (target.id === 'deck-code') deckCodeText = target.value;
});

app.addEventListener('change', (event) => {
  const target = event.target as HTMLSelectElement | HTMLInputElement;
  if (target instanceof HTMLSelectElement && target.dataset.deckSelect !== undefined) {
    setup.deckIds[Number(target.dataset.deckSelect)] = target.value;
    online.lobby?.setIdentity(myNickname(), myDeckPayload().element);
    render();
  } else if (target.id === 'collection-cost') {
    collection.maxCost = Number((target as HTMLSelectElement).value);
    render();
  } else if (target.id === 'collection-sort') {
    collection.sort = (target as HTMLSelectElement).value as typeof collection.sort;
    render();
  } else if (target instanceof HTMLInputElement && target.dataset.setting === 'music') {
    setMusicOn(target.checked, settings.audio);
    render();
  } else if (target instanceof HTMLInputElement && target.dataset.setting) {
    const key = target.dataset.setting as 'animations' | 'audio';
    settings = saveSettings({ [key]: target.checked });
    if (key === 'audio') syncMusic(settings.audio);
    render();
  }
});

app.addEventListener('click', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el) return;
  // The click that follows a finished drag must not (de)select the card.
  if (el.dataset.action === 'card' && Date.now() - lastDragEndAt < 350) return;
  const action = el.dataset.action;
  if (action !== 'cell') sfx('click');
  switch (action) {
    case 'lang':
      // setLang saves the choice and notifies: onLangChange re-renders.
      setLang(el.dataset.lang as Lang);
      settings = loadSettings();
      render();
      break;
    case 'nav': {
      const next = el.dataset.screen as Screen;
      if (setup.mode === 'online' && next !== 'game' && next !== 'online') leaveOnline(false);
      screen = next;
      if (el.dataset.mode) setup.mode = el.dataset.mode as Mode;
      toast = null;
      if (screen !== 'game') tutorialStep = -1;
      render();
      break;
    }
    case 'quit-game':
      // Leaving halfway through the AI's winning turn still records the match.
      if (replay) finishReplay(true);
      cancelAiTurn();
      if (setup.mode === 'online') leaveOnline(false);
      screen = 'home';
      game = null;
      tutorialStep = -1;
      render();
      break;
    case 'online-back':
      leaveOnline(false);
      screen = 'home';
      game = null;
      render();
      break;
    case 'online-create':
      toast = null;
      startOnlineHost(makeRoomCode());
      break;
    case 'online-join': {
      const code = normalizeRoomCode(online.joinCode);
      if (!code) {
        toast = { key: 'online.invalidCode' };
        sfx('error');
        render();
      } else {
        toast = null;
        startOnlineGuest(code);
      }
      break;
    }
    case 'online-copy': {
      const link = inviteLink(online.roomCode);
      if (navigator.clipboard) void navigator.clipboard.writeText(link).catch(() => undefined);
      toast = { key: 'online.linkCopied' };
      render();
      break;
    }
    case 'online-enter-lobby':
      enterLobby();
      render();
      break;
    case 'online-quick': {
      if (!online.lobby) break;
      if (online.lobbyLooking) {
        online.lobbyLooking = false;
        online.lobby.setStatus('idle');
      } else {
        online.lobbyLooking = true;
        online.lobby.setStatus('looking');
        online.lobby.quickMatch();
      }
      render();
      break;
    }
    case 'online-challenge': {
      const peerId = el.dataset.peer!;
      const target = online.lobbyPlayers.find((p) => p.peerId === peerId);
      if (online.lobby?.challenge(peerId)) {
        toast = { key: 'online.challengeSent', params: { player: target?.nickname ?? '' } };
      } else {
        toast = { key: 'online.challengeCooldown' };
        sfx('error');
      }
      render();
      break;
    }
    case 'online-block':
      online.lobby?.block(el.dataset.nickname!);
      render();
      break;
    case 'online-accept': {
      const from = online.incomingChallenge;
      online.incomingChallenge = null;
      if (from && online.lobby) {
        const code = online.lobby.acceptChallenge(from.peerId);
        startOnlineHost(code);
      } else render();
      break;
    }
    case 'online-decline': {
      const from = online.incomingChallenge;
      online.incomingChallenge = null;
      if (from) online.lobby?.declineChallenge(from.peerId);
      render();
      break;
    }
    case 'online-rematch':
      online.rematchVoted = true;
      if (online.role === 'host') online.host?.voteRematch();
      else online.guest?.voteRematch();
      render();
      break;
    case 'mode':
      setup.mode = el.dataset.mode as Mode;
      render();
      break;
    case 'difficulty':
      setup.difficulty = el.dataset.difficulty as Difficulty;
      render();
      break;
    case 'start':
    case 'rematch':
      startGame();
      break;
    case 'rules':
      showRules = true;
      render();
      break;
    case 'close-rules':
      showRules = false;
      render();
      break;
    case 'card-detail':
      cardDetailId = el.dataset.card ?? null;
      render();
      break;
    case 'close-card':
      cardDetailId = null;
      render();
      break;
    case 'filter': {
      if (el.dataset.element) collection.element = el.dataset.element as typeof collection.element;
      if (el.dataset.type) collection.type = el.dataset.type as typeof collection.type;
      if (el.dataset.special) collection.special = el.dataset.special as typeof collection.special;
      if (el.dataset.deckSpecial) deckPoolSpecial = el.dataset.deckSpecial as typeof deckPoolSpecial;
      render();
      break;
    }
    case 'deck-new':
      editing = { id: newDeckId(), name: t('decks.newDeckName'), element: 'fuoco', cards: [], updatedAt: Date.now() };
      deckCodeText = '';
      toast = null;
      screen = 'deck-edit';
      render();
      break;
    case 'deck-edit': {
      const found = loadDecks().find((d) => d.id === el.dataset.deck);
      if (found) {
        editing = { ...found, cards: [...found.cards] };
        deckCodeText = '';
        toast = null;
        screen = 'deck-edit';
        render();
      }
      break;
    }
    case 'deck-duplicate': {
      const source = deckById(el.dataset.deck!);
      editing = {
        id: newDeckId(),
        name: t('decks.copyName', { name: source.name }),
        element: source.element,
        cards: [...source.cards],
        updatedAt: Date.now(),
      };
      deckCodeText = '';
      toast = null;
      screen = 'deck-edit';
      render();
      break;
    }
    case 'deck-delete':
      deleteDeck(el.dataset.deck!);
      render();
      break;
    case 'edit-element':
      if (editing) {
        editing.element = el.dataset.element as Element;
        editing.cards = editing.cards.filter((id) => {
          const def = CARD_BY_ID[id];
          return def && (def.element === 'neutra' || def.element === editing!.element);
        });
        render();
      }
      break;
    case 'deck-add':
      if (editing && editing.cards.length < DECK_SIZE) {
        editing.cards.push(el.dataset.card!);
        render();
      }
      break;
    case 'deck-remove':
      if (editing) {
        const idx = editing.cards.lastIndexOf(el.dataset.card!);
        if (idx >= 0) editing.cards.splice(idx, 1);
        render();
      }
      break;
    case 'deck-save':
      if (editing) {
        const validation = validateDeck(editing);
        if (!validation.ok) {
          toast = { key: 'decks.invalidToast', params: { error: validation.errors[0] } };
          sfx('error');
        } else {
          editing.name = editing.name.trim() || t('decks.unnamed');
          editing.updatedAt = Date.now();
          upsertDeck(editing);
          toast = null;
          screen = 'decks';
        }
        render();
      }
      break;
    case 'deck-export':
      if (editing) {
        deckCodeText = exportDeckCode(editing);
        if (navigator.clipboard) void navigator.clipboard.writeText(deckCodeText).catch(() => undefined);
        toast = { key: 'decks.exportReady' };
        render();
        app.querySelector<HTMLTextAreaElement>('#deck-code-out')?.select();
      }
      break;
    case 'deck-import': {
      const code = app.querySelector<HTMLTextAreaElement>('#deck-code')?.value ?? deckCodeText;
      try {
        const imported = importDeckCode(code.trim());
        imported.updatedAt = Date.now();
        upsertDeck(imported);
        deckCodeText = '';
        toast = null;
      } catch (err) {
        toast =
          err instanceof LocalizedError
            ? { key: err.key, params: err.params, details: err.details }
            : { key: 'decks.invalidCode' };
        sfx('error');
      }
      render();
      break;
    }
    case 'quality':
      settings = saveSettings({ quality: el.dataset.quality as Settings['quality'] });
      boardScene?.setQuality?.(settings.quality);
      render();
      break;
    case 'tutorial-reset':
      settings = saveSettings({ tutorialDone: false });
      toast = { key: 'settings.tutorialReactivated' };
      render();
      break;
    case 'tutorial-start':
      showRules = false;
      settings = saveSettings({ tutorialDone: false });
      if (screen === 'game') tutorialStep = 0;
      else toast = { key: 'settings.tutorialNextMatch' };
      render();
      break;
    case 'tutorial-next':
      tutorialStep += 1;
      if (tutorialStep >= TUTORIAL_STEPS.length) {
        tutorialStep = -1;
        settings = saveSettings({ tutorialDone: true });
      }
      render();
      break;
    case 'tutorial-skip':
      tutorialStep = -1;
      settings = saveSettings({ tutorialDone: true });
      render();
      break;
    case 'toggle-log':
      showLog = !showLog;
      render();
      break;
    case 'replay-next':
      replayNext();
      break;
    case 'replay-back':
      replayBack();
      break;
    case 'replay-skip':
      finishReplay(true);
      break;
    case 'replay-skip-match':
      replayOn = false;
      finishReplay(true);
      break;
    case 'replay-toggle':
      replayOn = !replayOn;
      render();
      break;
    case 'pass-ready':
      passOverlay = false;
      render();
      break;
    case 'cell':
      onCellClick(Number(el.dataset.col), Number(el.dataset.row));
      break;
    case 'card': {
      if (!isHumanTurn()) break;
      const uid = Number(el.dataset.uid);
      selection = selection?.kind === 'card' && selection.uid === uid ? null : { kind: 'card', uid };
      toast = null;
      render();
      break;
    }
    case 'deselect':
      selection = null;
      render();
      break;
    case 'play-event':
      if (selection?.kind === 'card') {
        const uid = selection.uid;
        spawnPlayGhost(uid);
        selection = null;
        actIntent({ kind: 'play-card', handUid: uid }, 'damage');
      }
      break;
    case 'land':
      selection = null;
      confirmEnd = false;
      actIntent({ kind: 'land-action', action: el.dataset.land as LandAction });
      break;
    case 'cancel-land':
      actIntent({ kind: 'cancel-land' });
      break;
    case 'end-turn':
      doEndTurn();
      break;
  }
});

// ---------- keyboard controls (in match only) ----------
// E ends the turn (same land-action confirmation as the button, via
// doEndTurn), 1-8 select the hand card in that position (same toggle as
// tapping it), Esc closes the card detail / rules or cancels the current
// selection. Ignored while typing in a form field and with Ctrl/Cmd/Alt,
// so browser and editing shortcuts keep working.
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, select, textarea'))
  ) {
    return;
  }
  if (screen !== 'game' || !game) return;
  if (event.key === 'Escape') {
    if (cardDetailId) cardDetailId = null;
    else if (showRules) showRules = false;
    else if (replay) {
      finishReplay(true);
      return;
    }
    else if (selection) selection = null;
    else if (confirmEnd) {
      confirmEnd = false;
      toast = null;
    } else return;
    render();
    return;
  }
  if (replay && !showRules && !cardDetailId && (event.key === ' ' || event.key === 'Enter')) {
    // A focused button (usually "Next") handles the key by itself.
    if (target instanceof HTMLElement && target.closest('button')) return;
    event.preventDefault();
    replayNext();
    return;
  }
  // E and 1-8 act on the match: only on the human's turn, and never
  // behind an open rules/card overlay.
  if (!isHumanTurn() || showRules || cardDetailId) return;
  if (event.key === 'e' || event.key === 'E') {
    doEndTurn();
    return;
  }
  if (/^[1-8]$/.test(event.key)) {
    const card = game.players[game.turn].hand[Number(event.key) - 1];
    if (!card) return;
    selection =
      selection?.kind === 'card' && selection.uid === card.uid
        ? null
        : { kind: 'card', uid: card.uid };
    toast = null;
    render();
  }
});

// Language: English by default; the saved choice is remembered when reopening
// the app, and when the language changes the UI re-renders without reloading.
initI18n();
settings = loadSettings();
try {
  online.nickname = localStorage.getItem(NICKNAME_KEY) ?? '';
} catch { /* ignore */ }
{
  const roomParam = new URLSearchParams(window.location.search).get('room');
  const code = roomParam ? normalizeRoomCode(roomParam) : null;
  if (code) {
    online.joinCode = code;
    screen = 'online';
  }
}
onLangChange(() => render());

// Music: starts only after the user's first interaction (autoplay policy).
const startMusicOnGesture = (): void => syncMusic(settings.audio);
window.addEventListener('pointerdown', startMusicOnGesture, { once: true });
window.addEventListener('keydown', startMusicOnGesture, { once: true });

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

render();
