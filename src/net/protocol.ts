// Wire protocol for P2P friendly matches (issue #5).
//
// Model: the host browser runs the pure engine and is authoritative.
// The guest only sends *intents*; the host validates them with the engine
// (illegal intents throw and are rejected) and replies with a *redacted*
// state: the guest sees its own hand in full, and of the host only the
// public information (board, god health, elixir, hand/deck counts, log).
// The opponent's hand and deck contents, and the RNG state, never leave
// the host. Friendly matches only: the host could in principle cheat by
// modifying its client, there is no ranking at stake (see README).
import {
  attack,
  cancelPendingLand,
  chooseLandAction,
  createGame,
  endTurn,
  moveCreature,
  placeLand,
  playCard,
  type GameState,
  type LandAction,
  type PlayerSetup,
} from '../engine';
import { ELEMENT_INFO, type Element } from '../cards';
import { validateDeck } from '../decks';
import type { Message } from '../i18n';

/** Bump on any incompatible wire change. Mismatch = no match, clear message. */
export const PROTOCOL_VERSION = 2;
/**
 * Game version from package.json, injected at build time by Vite (`define`).
 * Both sides must run the same build: rules or card changes between versions
 * would make the host's engine disagree with what the guest renders.
 */
export const GAME_VERSION: string = __APP_VERSION__;

export interface DeckPayload {
  name: string;
  element: Element;
  cards: string[];
}

export interface Hello {
  protocol: number;
  gameVersion: string;
  nickname: string;
  deck: DeckPayload;
  /** Reconnection token (guest only): proves "I am the same guest as before". */
  sessionToken?: string;
}

/** Serializable player intent: exactly the engine actions a human can take. */
export type Intent =
  | { kind: 'land-action'; action: LandAction }
  | { kind: 'place-land'; col: number; row: number }
  | { kind: 'cancel-land' }
  | { kind: 'play-card'; handUid: number; target?: { col: number; row: number } }
  | { kind: 'move'; from: { col: number; row: number }; to: { col: number; row: number } }
  | { kind: 'attack'; from: { col: number; row: number }; target: { col: number; row: number } }
  | { kind: 'end-turn' };

export type NetMessage =
  | { type: 'hello'; hello: Hello }
  | { type: 'welcome'; hostNickname: string; hostElement: Element; yourIndex: 1; sessionToken: string }
  | { type: 'state'; state: RedactedState }
  | { type: 'intent'; intent: Intent }
  | { type: 'rejected'; error: Message }
  | { type: 'rematch-vote' }
  | { type: 'leave'; reason: 'quit' | 'host-left' | 'version-mismatch' | 'invalid-deck' | 'room-full' }
  | { type: 'ping' }
  | { type: 'pong' };

/** Public view of one player. `hand` is present only for the viewer. */
export interface RedactedPlayer {
  name: string;
  element: Element;
  hp: number;
  elixir: number;
  fatigue: number;
  handCount: number;
  deckCount: number;
  hand?: Array<{ uid: number; defId: string }>;
}

export interface RedactedState {
  cells: GameState['cells'];
  players: [RedactedPlayer, RedactedPlayer];
  turn: number;
  turnCount: number;
  landActionUsed: boolean;
  pendingLand: GameState['pendingLand'];
  winner: number | null;
  wells: GameState['wells'];
  log: GameState['log'];
  nextUid: number;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * Redacts the authoritative state for `viewer` (0 or 1).
 * The opponent's hand/deck contents and the RNG state are dropped;
 * everything on the board and in the log is public by design.
 */
export function redactState(state: GameState, viewer: number): RedactedState {
  const players = state.players.map((p, i): RedactedPlayer => {
    const base: RedactedPlayer = {
      name: p.name,
      element: p.element,
      hp: p.hp,
      elixir: p.elixir,
      fatigue: p.fatigue,
      handCount: p.hand.length,
      deckCount: p.deck.length,
    };
    if (i === viewer) base.hand = clone(p.hand);
    return base;
  }) as [RedactedPlayer, RedactedPlayer];
  return {
    cells: clone(state.cells),
    players,
    turn: state.turn,
    turnCount: state.turnCount,
    landActionUsed: state.landActionUsed,
    pendingLand: clone(state.pendingLand),
    winner: state.winner,
    wells: clone(state.wells),
    log: clone(state.log),
    nextUid: state.nextUid,
  };
}

/**
 * Rebuilds a GameState-shaped view for the existing UI/scene from a redacted
 * state. The opponent's hand/deck are placeholder entries (count only, empty
 * defId): the UI renders card backs for them and never looks them up.
 * rngState is zeroed: the guest must not be able to predict draws.
 */
export function toViewState(redacted: RedactedState, viewer: number): GameState {
  const players = redacted.players.map((p, i) => ({
    name: p.name,
    element: p.element,
    hp: p.hp,
    elixir: p.elixir,
    fatigue: p.fatigue,
    deck: Array.from({ length: p.deckCount }, () => ''),
    hand:
      i === viewer && p.hand
        ? clone(p.hand)
        : Array.from({ length: p.handCount }, (_, n) => ({ uid: -1 - n, defId: '' })),
  })) as GameState['players'];
  return {
    cells: clone(redacted.cells),
    players,
    turn: redacted.turn,
    turnCount: redacted.turnCount,
    landActionUsed: redacted.landActionUsed,
    pendingLand: clone(redacted.pendingLand),
    winner: redacted.winner,
    wells: clone(redacted.wells),
    log: clone(redacted.log),
    rngState: 0,
    nextUid: redacted.nextUid,
  };
}

const LAND_ACTIONS: readonly LandAction[] = ['two-neutral', 'element', 'draw', 'elixir'];

/** True for one of the four player elements (wire input is untrusted). */
export const isElement = (value: unknown): value is Element =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(ELEMENT_INFO, value);

const isInt = (value: unknown): value is number => Number.isInteger(value);
const isCoord = (value: unknown): value is { col: number; row: number } =>
  !!value &&
  typeof value === 'object' &&
  isInt((value as { col: unknown }).col) &&
  isInt((value as { row: unknown }).row);

/**
 * Shape check of an intent received over the wire, before it reaches the
 * engine: the engine assumes well-typed arguments (e.g. any unknown land
 * action string would fall through to "element land").
 */
export function isValidIntent(intent: unknown): intent is Intent {
  if (!intent || typeof intent !== 'object') return false;
  const i = intent as Record<string, unknown>;
  switch (i.kind) {
    case 'land-action':
      return LAND_ACTIONS.includes(i.action as LandAction);
    case 'place-land':
      return isInt(i.col) && isInt(i.row);
    case 'cancel-land':
    case 'end-turn':
      return true;
    case 'play-card':
      return isInt(i.handUid) && (i.target === undefined || isCoord(i.target));
    case 'move':
      return isCoord(i.from) && isCoord(i.to);
    case 'attack':
      return isCoord(i.from) && isCoord(i.target);
    default:
      return false;
  }
}

/**
 * Applies an intent on the authoritative state for `playerIdx`.
 * Throws (LocalizedError from the engine, or a plain Error for turn/phase
 * violations) if the intent is illegal: the host turns that into a
 * 'rejected' message and the state is left to the engine's own atomicity
 * (engine actions validate before mutating).
 */
export function applyIntent(state: GameState, playerIdx: number, intent: Intent): void {
  if (state.winner !== null) throw new Error('match-over');
  if (state.turn !== playerIdx) throw new Error('not-your-turn');
  if (!isValidIntent(intent)) throw new Error('malformed-intent');
  switch (intent.kind) {
    case 'land-action':
      chooseLandAction(state, intent.action);
      return;
    case 'place-land':
      placeLand(state, intent.col, intent.row);
      return;
    case 'cancel-land':
      cancelPendingLand(state);
      return;
    case 'play-card':
      playCard(state, intent.handUid, intent.target);
      return;
    case 'move':
      moveCreature(state, intent.from, intent.to);
      return;
    case 'attack':
      attack(state, intent.from, intent.target);
      return;
    case 'end-turn':
      endTurn(state);
      return;
    default:
      throw new Error('unknown-intent');
  }
}

/** Validates a deck received over the wire (same rules as the deckbuilder). */
export function validateDeckPayload(deck: unknown): deck is DeckPayload {
  if (!deck || typeof deck !== 'object') return false;
  const d = deck as DeckPayload;
  if (typeof d.name !== 'string' || !Array.isArray(d.cards)) return false;
  if (!isElement(d.element) || !d.cards.every((c) => typeof c === 'string')) return false;
  return validateDeck({ element: d.element, cards: d.cards }).ok;
}

export type HandshakeResult =
  | { ok: true }
  | { ok: false; reason: 'version-mismatch' | 'invalid-deck' | 'malformed' };

/** Host-side handshake check of a guest hello. */
export function checkHello(hello: unknown): HandshakeResult {
  if (!hello || typeof hello !== 'object') return { ok: false, reason: 'malformed' };
  const h = hello as Hello;
  if (typeof h.protocol !== 'number' || typeof h.nickname !== 'string') {
    return { ok: false, reason: 'malformed' };
  }
  if (h.protocol !== PROTOCOL_VERSION || h.gameVersion !== GAME_VERSION) {
    return { ok: false, reason: 'version-mismatch' };
  }
  if (!validateDeckPayload(h.deck)) return { ok: false, reason: 'invalid-deck' };
  return { ok: true };
}

export function makeHello(nickname: string, deck: DeckPayload, sessionToken?: string): Hello {
  return {
    protocol: PROTOCOL_VERSION,
    gameVersion: GAME_VERSION,
    nickname: nickname.slice(0, 24),
    deck,
    ...(sessionToken ? { sessionToken } : {}),
  };
}

/** Creates the authoritative match from the two validated decks. Host is player 0. */
export function createMatch(
  host: { nickname: string; deck: DeckPayload },
  guest: { nickname: string; deck: DeckPayload },
  seed?: number,
): GameState {
  const setups: [PlayerSetup, PlayerSetup] = [
    { name: host.nickname, element: host.deck.element, deck: [...host.deck.cards] },
    { name: guest.nickname, element: guest.deck.element, deck: [...guest.deck.cards] },
  ];
  return createGame(setups, seed);
}

// ---------- room codes and session tokens ----------

// Unambiguous alphabet (no 0/O, 1/I/L) for codes read aloud or typed.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export function makeRoomCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string | null {
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== ROOM_CODE_LENGTH) return null;
  if (![...code].every((ch) => CODE_ALPHABET.includes(ch))) return null;
  return code;
}

/** Trystero room id for a match code (namespaced, versioned). */
export const matchRoomId = (code: string): string => `terre-vive-match-v${PROTOCOL_VERSION}-${code}`;
/** Trystero room id of the public lobby. */
export const LOBBY_ROOM_ID = `terre-vive-lobby-v${PROTOCOL_VERSION}`;

export function makeSessionToken(random: () => number = Math.random): string {
  let token = '';
  for (let i = 0; i < 24; i++) token += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return token;
}
