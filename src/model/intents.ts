// Intents: the model<-view contract. A view (or a remote guest, or a
// terminal UI) never mutates state directly; it sends a serializable
// intent and the model validates and applies it with the engine.
import {
  attack, cancelPendingLand, chooseLandAction, endTurn, moveCreature,
  placeLand, playCard, type GameState, type LandAction,
} from './engine';
import { ELEMENT_INFO, type Element } from './cards';

/** Serializable player intent: exactly the engine actions a human can take. */
export type Intent =
  | { kind: 'land-action'; action: LandAction }
  | { kind: 'place-land'; col: number; row: number }
  | { kind: 'cancel-land' }
  | { kind: 'play-card'; handUid: number; target?: { col: number; row: number } }
  | { kind: 'move'; from: { col: number; row: number }; to: { col: number; row: number } }
  | { kind: 'attack'; from: { col: number; row: number }; target: { col: number; row: number } }
  | { kind: 'end-turn' };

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

