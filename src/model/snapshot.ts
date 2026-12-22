// Snapshot: what one viewer may see of a match. This is the model->view
// contract for every frontend (web 3D, web 2D, terminal, online guest):
// the view renders a snapshot, never the authoritative state. The
// opponent's hand/deck contents and the RNG state are dropped.
import type { Element } from './cards';
import type { GameState } from './engine';

/** Public view of one player. `hand` is present only for the viewer. */
export interface SnapshotPlayer {
  name: string;
  element: Element;
  hp: number;
  elixir: number;
  fatigue: number;
  handCount: number;
  deckCount: number;
  hand?: Array<{ uid: number; defId: string }>;
}

export interface Snapshot {
  cells: GameState['cells'];
  players: [SnapshotPlayer, SnapshotPlayer];
  turn: number;
  turnCount: number;
  landActionUsed: boolean;
  pendingLand: GameState['pendingLand'];
  winner: number | null;
  wells: GameState['wells'];
  log: GameState['log'];
  step: number;
  nextUid: number;
}

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * Redacts the authoritative state for `viewer` (0 or 1).
 * The opponent's hand/deck contents and the RNG state are dropped;
 * everything on the board and in the log is public by design.
 */
export function redactState(state: GameState, viewer: number): Snapshot {
  const players = state.players.map((p, i): SnapshotPlayer => {
    const base: SnapshotPlayer = {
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
  }) as [SnapshotPlayer, SnapshotPlayer];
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
    step: state.step,
    nextUid: state.nextUid,
  };
}

/**
 * Rebuilds a GameState-shaped view for the existing UI/scene from a redacted
 * state. The opponent's hand/deck are placeholder entries (count only, empty
 * defId): the UI renders card backs for them and never looks them up.
 * rngState is zeroed: the guest must not be able to predict draws.
 */
export function toViewState(redacted: Snapshot, viewer: number): GameState {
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
    step: redacted.step,
    rngState: 0,
    nextUid: redacted.nextUid,
  };
}

/** Back-compat aliases (wire protocol names). */
export type RedactedPlayer = SnapshotPlayer;
export type RedactedState = Snapshot;
