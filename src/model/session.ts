// GameSession: the controller every frontend shares. It owns the
// authoritative state, applies intents through the single dispatcher,
// hands views a redacted snapshot, and runs AI turns. Scheduling,
// rendering, sound and persistence stay in the view/adapter layer:
// a terminal UI can drive this exact class with a text renderer.
import type { Difficulty } from './ai';
import { createGame, type GameState, type PlayerSetup } from './engine';
import { applyIntent, type Intent } from './intents';
import { playAiTurn, type TurnStep } from './replay';
import { redactState, type Snapshot } from './snapshot';

export class GameSession {
  readonly state: GameState;

  constructor(state: GameState) {
    this.state = state;
  }

  static start(setups: [PlayerSetup, PlayerSetup], seed?: number): GameSession {
    return new GameSession(createGame(setups, seed));
  }

  /** Applies one intent for `player` (throws LocalizedError if illegal). */
  apply(player: number, intent: Intent): void {
    applyIntent(this.state, player, intent);
  }

  /** What `viewer` may see: own hand in full, opponent counts only. */
  snapshot(viewer: number): Snapshot {
    return redactState(this.state, viewer);
  }

  /** Runs a full AI turn for the player to move; returns it move by move. */
  aiTurn(difficulty: Difficulty): TurnStep[] {
    return playAiTurn(this.state, difficulty);
  }

  get winner(): number | null {
    return this.state.winner;
  }

  get turn(): number {
    return this.state.turn;
  }
}
