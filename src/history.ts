// Groups the flat match log for the history panel: turns, then actions with
// their consequences. Pure, shared by every game mode.
import type { LogEntry } from './model/engine';

export interface HistoryAction {
  lead: LogEntry;
  effects: LogEntry[];
}

export interface HistoryTurn {
  turn: number;
  player: number;
  /** What happened at the start of the turn, before any action. */
  opening: LogEntry[];
  actions: HistoryAction[];
}

// Repeated by other lines (the panel's turn heading, one line per well).
const HIDDEN = new Set(['log.turnOf', 'log.wellsRecharged', 'log.harvest']);

export const visibleEntries = (entries: LogEntry[]): LogEntry[] => entries.filter((e) => !HIDDEN.has(e.key));

export function groupHistory(log: LogEntry[]): HistoryTurn[] {
  const turns: HistoryTurn[] = [];
  let step = -1;
  let opening = false;
  for (const entry of log) {
    let turn = turns[turns.length - 1];
    if (!turn || turn.turn !== entry.turn) {
      turn = { turn: entry.turn, player: entry.player, opening: [], actions: [] };
      turns.push(turn);
    }
    const first = entry.step !== step;
    step = entry.step;
    if (first) opening = entry.key === 'log.turnOf' || entry.key === 'log.gameStarted';
    if (HIDDEN.has(entry.key)) continue;
    if (opening) turn.opening.push(entry);
    else if (first || turn.actions.length === 0) turn.actions.push({ lead: entry, effects: [] });
    else turn.actions[turn.actions.length - 1].effects.push(entry);
  }
  return turns;
}
