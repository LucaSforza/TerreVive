import { describe, expect, it } from 'vitest';
import { evaluatePosition, takeAiTurn, type Difficulty } from '../src/model/ai';
import { CARD_BY_ID, type Element } from '../src/model/cards';
import { createGame, type GameState } from '../src/model/engine';

function simulate(
  a: Element,
  b: Element,
  seed: number,
  diffA: Difficulty,
  diffB: Difficulty,
  decks?: [string[], string[]],
  turnTimes?: { difficulty: Difficulty; times: number[] },
): GameState {
  const state = createGame(
    [
      { name: 'AI A', element: a, deck: decks?.[0] },
      { name: 'AI B', element: b, deck: decks?.[1] },
    ],
    seed,
  );
  let guard = 0;
  while (state.winner === null && guard < 200) {
    const diff = state.turn === 0 ? diffA : diffB;
    const start = performance.now();
    takeAiTurn(state, diff);
    if (turnTimes && diff === turnTimes.difficulty) turnTimes.times.push(performance.now() - start);
    guard++;
  }
  return state;
}

describe('AI', () => {
  it('completes a full AI vs AI game without hanging', () => {
    const state = simulate('fuoco', 'acqua', 1234, 'normal', 'normal');
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(120);
  }, 60_000);

  it('every element pairing ends within the turn limit', () => {
    const elements: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];
    const durations: number[] = [];
    for (const a of elements) {
      for (const b of elements) {
        if (a === b) continue;
        const state = simulate(a, b, 777, 'normal', 'normal');
        expect(state.winner, `${a} vs ${b}`).not.toBeNull();
        durations.push(state.turnCount);
      }
    }
    const avg = durations.reduce((x, y) => x + y, 0) / durations.length;
    // Total turns (both players): a healthy game lands roughly between 16 and 70.
    expect(avg).toBeGreaterThan(12);
    expect(avg).toBeLessThan(80);
  }, 120_000);

  it('easy and hard difficulty complete the turn and the game', () => {
    for (const diff of ['easy', 'hard'] as Difficulty[]) {
      const state = simulate('natura', 'deserto', 99, diff, diff);
      expect(state.winner).not.toBeNull();
    }
  }, 120_000);

  it('Hard beats Easy in simulation, with contained time per turn', () => {
    // Mirror per element, sides alternated to balance the first-player
    // advantage: 4 elements x 4 seeds x 2 sides = 32 games.
    const elements: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];
    const turnTimes = { difficulty: 'hard' as Difficulty, times: [] as number[] };
    let hardWins = 0;
    let games = 0;
    let totalTurns = 0;
    for (const element of elements) {
      for (const seed of [11, 222, 3333, 44444]) {
        for (const hardFirst of [true, false]) {
          const state = simulate(
            element,
            element,
            seed,
            hardFirst ? 'hard' : 'easy',
            hardFirst ? 'easy' : 'hard',
            undefined,
            turnTimes,
          );
          expect(state.winner, `${element} seed ${seed}`).not.toBeNull();
          games++;
          totalTurns += state.turnCount;
          if ((state.winner === 0) === hardFirst) hardWins++;
        }
      }
    }
    const avgMs = turnTimes.times.reduce((x, y) => x + y, 0) / turnTimes.times.length;
    const maxMs = Math.max(...turnTimes.times);
    // Numbers reported for the development report (real winrate and timings).
    console.log(
      `[ai-bench] Difficile vs Facile: ${hardWins}/${games} vittorie ` +
        `(${Math.round((hardWins / games) * 100)}%), turni medi/partita ${(totalTurns / games).toFixed(1)}, ` +
        `tempo turno Difficile medio ${avgMs.toFixed(1)}ms max ${maxMs.toFixed(1)}ms ` +
        `su ${turnTimes.times.length} turni`,
    );
    expect(hardWins / games).toBeGreaterThanOrEqual(0.6);
    // Thresholds meant for mobile: the AI's internal budget (280ms) falls back
    // to greedy past that limit; here it is checked with margin on Node.
    expect(avgMs).toBeLessThan(200);
    expect(maxMs).toBeLessThan(800);
  }, 300_000);

  it('handles the new cards (Ultimo Respiro, Leggendaria, bounce, shield, aura) without hanging', () => {
    const newIds = [
      'n-alchimista', 'n-bardo', 'n-cacciatore', 'n-regina',
      'f-salamandra', 'f-piromante', 'f-fenice-antica', 'f-vulcano-vivo', 'f-lama-brace',
      'a-sirena', 'a-kraken', 'a-guardiano-marea', 'a-fontana', 'a-ondata',
      'v-cervo', 'v-madre-foresta', 'v-spirito-foglia', 'v-semi', 'v-tasso',
      'd-ginn', 'd-sciacallo', 'd-custode', 'd-miraggio', 'd-obelisco',
      'n-cartografa', 'n-ariete', 'f-minatore', 'f-cometa', 'a-rana', 'a-corrente',
      'v-ape', 'v-germoglio', 'd-rabdomante', 'd-verme',
    ].filter((id) => CARD_BY_ID[id]);
    if (newIds.length === 0) return; // engine/cards without the expansion: nothing to try
    const deck = Array.from({ length: 28 }, (_, i) => newIds[i % newIds.length]);
    const state = simulate('fuoco', 'acqua', 2026, 'hard', 'normal', [deck, [...deck]]);
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(160);
  }, 180_000);

  it('values charged wells above empty ones and does not peek at the opponent hand', () => {
    const state = createGame(
      [
        { name: 'A', element: 'fuoco' },
        { name: 'B', element: 'acqua' },
      ],
      42,
    );
    // Own creature adjacent to the well at (0,2).
    const cell = state.cells.find((c) => c.col === 1 && c.row === 2)!;
    cell.land = 'neutra';
    cell.landOwner = 0;
    cell.occupant = {
      uid: 999,
      defId: 'n-bruto',
      owner: 0,
      atk: 3,
      hp: 4,
      maxHp: 4,
      keywords: [],
      movesLeft: 1,
      attacksLeft: 1,
      shieldUp: false,
    };
    const chargedScore = evaluatePosition(state, 0);

    // Same position but an empty well (defensive field: state.wells).
    const wells = (state as unknown as { wells?: Array<{ col: number; row: number; charged: boolean }> }).wells;
    if (wells) {
      const well = wells.find((w) => w.col === 0 && w.row === 2)!;
      well.charged = false;
      expect(evaluatePosition(state, 0)).toBeLessThan(chargedScore);
      well.charged = true;
      expect(evaluatePosition(state, 0)).toBeCloseTo(chargedScore);
    }

    // Changing the opponent's hand contents (same number of cards)
    // must not change the evaluation: the AI does not know it.
    const before = evaluatePosition(state, 0);
    state.players[1].hand = state.players[1].hand.map((h) => ({ ...h, defId: 'n-colosso' }));
    expect(evaluatePosition(state, 0)).toBeCloseTo(before);
  });

  it('Hard finds lethal when it is available', () => {
    const state = createGame(
      [
        { name: 'A', element: 'fuoco' },
        { name: 'B', element: 'acqua' },
      ],
      7,
    );
    state.players[1].hp = 3;
    state.landActionUsed = true;
    state.players[0].hand = [];
    // Own creature adjacent to the enemy god (3,0), ready to attack.
    const cell = state.cells.find((c) => c.col === 3 && c.row === 1)!;
    cell.land = 'neutra';
    cell.landOwner = 0;
    cell.occupant = {
      uid: 998,
      defId: 'n-bruto',
      owner: 0,
      atk: 3,
      hp: 4,
      maxHp: 4,
      keywords: [],
      movesLeft: 1,
      attacksLeft: 1,
      shieldUp: false,
    };
    takeAiTurn(state, 'hard');
    expect(state.winner).toBe(0);
  }, 60_000);
});
