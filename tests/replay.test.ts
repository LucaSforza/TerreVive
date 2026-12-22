import { describe, expect, it } from 'vitest';
import { groupHistory, visibleEntries } from '../src/history';
import { formatMessage, setLang } from '../src/i18n';
import { planAiTurn, takeAiTurn, type Difficulty } from '../src/model/ai';
import { buildDeck, type Element } from '../src/model/cards';
import { LOG_LIMIT, createGame, endTurn, type GameState } from '../src/model/engine';
import { playAiTurn } from '../src/model/replay';
import { redactState, toViewState } from '../src/model/snapshot';

const newGame = (a: Element, b: Element, seed: number): GameState =>
  createGame([{ name: 'Same', element: a }, { name: 'Same', element: b }], seed);
const withoutLog = (s: GameState) => ({ ...s, log: null });

/** Whole match played step by step; `each` sees the steps of every turn. */
function playMatch(
  seed: number,
  difficulty: Difficulty,
  each: (steps: ReturnType<typeof playAiTurn>, before: GameState, after: GameState) => void = () => undefined,
): GameState {
  const state = newGame('fuoco', 'natura', seed);
  while (state.winner === null && state.turnCount < 200) {
    const before = structuredClone(state);
    each(playAiTurn(state, difficulty), before, state);
  }
  return state;
}

describe('AI turn step by step', () => {
  it('planning leaves the state untouched and lists only the moves of the turn', () => {
    const state = newGame('fuoco', 'acqua', 3);
    const before = structuredClone(state);
    const { intents } = planAiTurn(state, 'hard');
    expect(state).toEqual(before);
    expect(intents[0].kind).toBe('land-action');
    expect(intents.filter((i) => i.kind === 'land-action')).toHaveLength(1);
    expect(intents.filter((i) => i.kind === 'end-turn')).toHaveLength(1);
    expect(intents[intents.length - 1].kind).toBe('end-turn');
  });

  // Easy has no time budget, so the same turn can be played twice and compared.
  it('plays exactly the turn takeAiTurn would play, random numbers included', () => {
    for (const seed of [1, 2, 3]) {
      playMatch(seed, 'easy', (_steps, before, after) => {
        takeAiTurn(before, 'easy');
        expect(withoutLog(after)).toEqual(withoutLog(before));
      });
    }
  });

  it('every step has a main line, and the steps cover the whole log of the turn', () => {
    const opening = new Set<string>();
    for (const difficulty of ['easy', 'normal'] as Difficulty[]) {
      playMatch(5, difficulty, (steps, before, after) => {
        const moves = steps.filter((s) => s.intents.length > 0);
        for (const step of moves) {
          expect(new Set(step.entries.map((e) => e.step)).size).toBe(1);
          expect(step.entries.at(-1)).toEqual(step.state.log.at(-1));
        }
        for (const s of steps) if (s.intents.length === 0) s.entries.forEach((e) => opening.add(e.key));
        expect(moves.flatMap((s) => s.entries)).toEqual(after.log.filter((e) => e.step > before.step));
        expect(withoutLog(steps.at(-1)!.state)).toEqual({ ...withoutLog(after), rngState: steps.at(-1)!.state.rngState });
        if (after.winner === null) expect(steps.at(-1)!.intents.at(-1)!.kind).toBe('end-turn');
      });
    }
    expect(opening.size).toBeGreaterThan(1);
  }, 60_000);
});

describe('match log and history', () => {
  it('keeps a whole match and groups it by turn and action', () => {
    const state = playMatch(7, 'easy');
    expect(state.log.length).toBeLessThan(LOG_LIMIT);
    const turns = groupHistory(state.log);
    expect(turns.map((x) => x.turn)).toEqual(Array.from({ length: state.turnCount }, (_, i) => i + 1));
    // Players share a name here: only the index tells them apart.
    turns.forEach((x, i) => expect(x.player).toBe(i % 2));
    const grouped = turns.flatMap((x) => [...x.opening, ...x.actions.flatMap((a) => [a.lead, ...a.effects])]);
    expect(grouped).toEqual(visibleEntries(state.log));
  });

  it('a log cut at the front still groups', () => {
    const state = playMatch(7, 'easy');
    const turns = groupHistory(state.log.slice(37));
    expect(turns.at(-1)!.turn).toBe(state.turnCount);
  });

  it('says how many cards are drawn, never which', () => {
    const state = createGame([{ name: 'A', element: 'fuoco', deck: buildDeck('fuoco') }, { name: 'B', element: 'acqua' }], 9);
    endTurn(state);
    const draws = state.log.filter((e) => e.key === 'log.draw');
    expect(draws).toHaveLength(2);
    for (const e of draws) expect(Object.keys(e.params!).sort()).toEqual(['amount', 'player']);
  });

  it('every line of a match renders in both languages with no gaps', () => {
    const logs = [playMatch(5, 'easy'), playMatch(11, 'easy')].flatMap((s) => s.log);
    for (const lang of ['en', 'it'] as const) {
      setLang(lang);
      for (const entry of logs) expect(formatMessage(entry), entry.key).not.toMatch(/[{}]|^log\./);
    }
    setLang('en');
  });

  it('the online guest receives the same history', () => {
    const state = playMatch(5, 'easy');
    const guest = toViewState(JSON.parse(JSON.stringify(redactState(state, 1))), 1);
    expect(groupHistory(guest.log)).toEqual(groupHistory(state.log));
    expect(guest.step).toBe(state.step);
  });
});
