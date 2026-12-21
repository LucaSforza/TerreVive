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
import { createGame, type GameState, type PlayerSetup } from '../model/engine';
import type { Element } from '../model/cards';
import { validateDeck } from '../decks';
import type { Message } from '../model/messages';
import { isElement, type Intent } from '../model/intents';
import type { Snapshot } from '../model/snapshot';

export { applyIntent, isElement, isValidIntent, type Intent } from '../model/intents';
export {
  redactState,
  toViewState,
  type RedactedPlayer,
  type RedactedState,
} from '../model/snapshot';

/** Bump on any incompatible wire change. Mismatch = no match, clear message. */
export const PROTOCOL_VERSION = 3;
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

/** Board renderer preference. Purely local: each player renders the same
 *  model with their own view; it is declared in the handshake for
 *  information only and never imposed, synchronized or blocking. */
export type BoardViewPref = '3d' | 'isles' | '2d';

export function boardViewPref(value: unknown): BoardViewPref | undefined {
  return value === '3d' || value === 'isles' || value === '2d' ? value : undefined;
}

export interface Hello {
  protocol: number;
  gameVersion: string;
  nickname: string;
  deck: DeckPayload;
  /** Informative only: the guest's local board view. Never validated. */
  boardView?: BoardViewPref;
  /** Reconnection token (guest only): proves "I am the same guest as before". */
  sessionToken?: string;
}

export type NetMessage =
  | { type: 'hello'; hello: Hello }
  | { type: 'welcome'; hostNickname: string; hostElement: Element; yourIndex: 1; sessionToken: string; hostBoardView?: BoardViewPref }
  | { type: 'state'; state: Snapshot }
  | { type: 'intent'; intent: Intent }
  | { type: 'rejected'; error: Message }
  | { type: 'rematch-vote' }
  | { type: 'leave'; reason: 'quit' | 'host-left' | 'version-mismatch' | 'invalid-deck' | 'room-full' }
  | { type: 'ping' }
  | { type: 'pong' };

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

export function makeHello(
  nickname: string,
  deck: DeckPayload,
  sessionToken?: string,
  boardView?: BoardViewPref,
): Hello {
  return {
    protocol: PROTOCOL_VERSION,
    gameVersion: GAME_VERSION,
    nickname: nickname.slice(0, 24),
    deck,
    ...(sessionToken ? { sessionToken } : {}),
    ...(boardViewPref(boardView) ? { boardView } : {}),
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
