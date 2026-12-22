// The AI turn as a list of steps, so that a view can show one move at a time.
import { planAiTurn, type Difficulty } from './ai';
import { endTurn, type GameState, type LogEntry } from './engine';
import { applyIntent, type Intent } from './intents';
import { clone } from './snapshot';

/** One visible move: what was done, what the log says, the match right after. */
export interface TurnStep {
  /** Empty for the start of the turn (wells, structures, fatigue). */
  intents: Intent[];
  /** The first entry is the move, the others are its consequences. */
  entries: LogEntry[];
  state: GameState;
}

/** Lines present in nearly every turn start: not worth a step of their own. */
const ROUTINE = new Set(['log.turnOf', 'log.wellsRecharged', 'log.draw']);

/**
 * Plays the AI turn on `state` and returns its steps. The last one is the end
 * of the turn (its entries are the start of the opponent's), unless the AI won.
 * Intents that log nothing by themselves (choosing to place lands) are merged
 * into the next step.
 */
export function playAiTurn(state: GameState, difficulty: Difficulty): TurnStep[] {
  const owner = state.turn;
  const steps: TurnStep[] = [];
  const entriesSince = (step: number): LogEntry[] => state.log.filter((e) => e.step > step);
  const push = (intents: Intent[], entries: LogEntry[]): void => {
    steps.push(clone({ intents, entries, state }));
  };

  const opening = entriesSince(state.step - 1);
  if (opening[0]?.key === 'log.turnOf' && opening.some((e) => !ROUTINE.has(e.key))) push([], opening);

  const plan = planAiTurn(state, difficulty);
  let silent: Intent[] = [];
  try {
    for (const intent of plan.intents) {
      const before = state.step;
      applyIntent(state, owner, intent);
      const entries = entriesSince(before);
      silent.push(intent);
      if (entries.length === 0) continue;
      push(silent, entries);
      silent = [];
    }
  } catch {
    // The plan was made on an equal state, so this should not happen; if it
    // does, the match must not stay stuck on the AI's turn.
    if (state.winner === null && state.turn === owner) {
      const before = state.step;
      endTurn(state);
      push([{ kind: 'end-turn' }], entriesSince(before));
    }
  }
  // Without this the AI would draw the same random numbers every turn.
  state.rngState = plan.rngState;
  return steps;
}
