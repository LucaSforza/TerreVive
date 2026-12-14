import { describe, expect, it } from 'vitest';
import { evaluatePosition, takeAiTurn, type Difficulty } from '../src/ai';
import { CARD_BY_ID, type Element } from '../src/cards';
import { createGame, type GameState } from '../src/engine';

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
  it('completa una partita intera AI vs AI senza bloccarsi', () => {
    const state = simulate('fuoco', 'acqua', 1234, 'normale', 'normale');
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(120);
  }, 60_000);

  it('tutte le coppie di elementi terminano entro il limite di turni', () => {
    const elements: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];
    const durations: number[] = [];
    for (const a of elements) {
      for (const b of elements) {
        if (a === b) continue;
        const state = simulate(a, b, 777, 'normale', 'normale');
        expect(state.winner, `${a} vs ${b}`).not.toBeNull();
        durations.push(state.turnCount);
      }
    }
    const avg = durations.reduce((x, y) => x + y, 0) / durations.length;
    // Turni totali (entrambi i giocatori): una partita sana sta circa tra 16 e 70.
    expect(avg).toBeGreaterThan(12);
    expect(avg).toBeLessThan(80);
  }, 120_000);

  it('difficoltà facile e difficile completano il turno e la partita', () => {
    for (const diff of ['facile', 'difficile'] as Difficulty[]) {
      const state = simulate('natura', 'deserto', 99, diff, diff);
      expect(state.winner).not.toBeNull();
    }
  }, 120_000);

  it('Difficile batte Facile in simulazione, con tempi per turno contenuti', () => {
    // Specchio per elemento, lati alternati per bilanciare il vantaggio del
    // primo giocatore: 4 elementi x 4 seed x 2 lati = 32 partite.
    const elements: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];
    const turnTimes = { difficulty: 'difficile' as Difficulty, times: [] as number[] };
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
            hardFirst ? 'difficile' : 'facile',
            hardFirst ? 'facile' : 'difficile',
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
    // Numeri riportati per il report di sviluppo (winrate e tempi reali).
    console.log(
      `[ai-bench] Difficile vs Facile: ${hardWins}/${games} vittorie ` +
        `(${Math.round((hardWins / games) * 100)}%), turni medi/partita ${(totalTurns / games).toFixed(1)}, ` +
        `tempo turno Difficile medio ${avgMs.toFixed(1)}ms max ${maxMs.toFixed(1)}ms ` +
        `su ${turnTimes.times.length} turni`,
    );
    expect(hardWins / games).toBeGreaterThanOrEqual(0.6);
    // Soglie pensate per mobile: il budget interno dell'AI (280ms) ripiega
    // sul greedy oltre quel limite; qui si verifica con margine su Node.
    expect(avgMs).toBeLessThan(200);
    expect(maxMs).toBeLessThan(800);
  }, 300_000);

  it('gestisce le carte nuove (Ultimo Respiro, Leggendaria, rimbalzo, scudo, aura) senza bloccarsi', () => {
    const newIds = [
      'n-alchimista', 'n-bardo', 'n-cacciatore', 'n-regina',
      'f-salamandra', 'f-piromante', 'f-fenice-antica', 'f-vulcano-vivo', 'f-lama-brace',
      'a-sirena', 'a-kraken', 'a-guardiano-marea', 'a-fontana', 'a-ondata',
      'v-cervo', 'v-madre-foresta', 'v-spirito-foglia', 'v-semi', 'v-tasso',
      'd-ginn', 'd-sciacallo', 'd-custode', 'd-miraggio', 'd-obelisco',
    ].filter((id) => CARD_BY_ID[id]);
    if (newIds.length === 0) return; // motore/carte senza espansione: nulla da provare
    const deck = Array.from({ length: 28 }, (_, i) => newIds[i % newIds.length]);
    const state = simulate('fuoco', 'acqua', 2026, 'difficile', 'normale', [deck, [...deck]]);
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(160);
  }, 180_000);

  it('valuta i pozzi carichi più di quelli scarichi e non sbircia la mano avversaria', () => {
    const state = createGame(
      [
        { name: 'A', element: 'fuoco' },
        { name: 'B', element: 'acqua' },
      ],
      42,
    );
    // Creatura propria adiacente al pozzo in (0,2).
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

    // Stessa posizione ma pozzo scarico (campo difensivo: state.wells).
    const wells = (state as unknown as { wells?: Array<{ col: number; row: number; charged: boolean }> }).wells;
    if (wells) {
      const well = wells.find((w) => w.col === 0 && w.row === 2)!;
      well.charged = false;
      expect(evaluatePosition(state, 0)).toBeLessThan(chargedScore);
      well.charged = true;
      expect(evaluatePosition(state, 0)).toBeCloseTo(chargedScore);
    }

    // Cambiare il contenuto della mano avversaria (stesso numero di carte)
    // non deve cambiare la valutazione: l'AI non la conosce.
    const before = evaluatePosition(state, 0);
    state.players[1].hand = state.players[1].hand.map((h) => ({ ...h, defId: 'n-colosso' }));
    expect(evaluatePosition(state, 0)).toBeCloseTo(before);
  });

  it('Difficile trova il lethal quando è disponibile', () => {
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
    // Creatura propria adiacente al dio nemico (3,0), pronta ad attaccare.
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
    takeAiTurn(state, 'difficile');
    expect(state.winner).toBe(0);
  }, 60_000);
});
