// Raise, Push and Wellspring: the mechanics added with the 10 cards of 0.4.0.
import { describe, expect, it } from 'vitest';
import { takeAiTurn } from '../src/model/ai';
import { CARD_BY_ID, type Element } from '../src/model/cards';
import {
  cardPlayable, cellAt, createGame, summonCells, eventTargets, GOD_POS, HAND_LIMIT, hexDistance, moveCreature,
  playCard, SLAM_DAMAGE, type Creature, type GameState, type LandType,
} from '../src/model/engine';
import { CARD_TEXT } from '../src/i18n';

function game(element: Element = 'fuoco', seed = 42): GameState {
  return createGame([{ name: 'A', element }, { name: 'B', element: 'acqua' }], seed);
}
function land(s: GameState, owner: number, type: LandType, ...cells: Array<[number, number]>): void {
  for (const [col, row] of cells) Object.assign(cellAt(s, col, row), { land: type, landOwner: owner });
}
function give(s: GameState, defId: string): number {
  const uid = s.nextUid++;
  s.players[s.turn].hand.push({ uid, defId });
  s.players[s.turn].elixir = 20;
  return uid;
}
function put(s: GameState, col: number, row: number, defId: string, owner: number, over: Partial<Creature> = {}): Creature {
  const def = CARD_BY_ID[defId];
  const c: Creature = {
    uid: s.nextUid++, defId, owner, atk: def.atk, hp: def.hp, maxHp: def.hp, keywords: [...def.keywords],
    movesLeft: 1, attacksLeft: 1, shieldUp: false, ...over,
  };
  cellAt(s, col, row).occupant = c;
  return c;
}
const where = (s: GameState, uid: number) => s.cells.find((c) => c.occupant?.uid === uid);
const keys = (s: GameState) => s.log.map((e) => e.key);

describe('Raise', () => {
  it('a summoned Cartographer creates one own neutral land next to it, toward the enemy', () => {
    const s = game();
    land(s, 0, 'neutra', [3, 7]);
    playCard(s, give(s, 'n-cartografa'), { col: 3, row: 7 });
    const raised = s.cells.filter((c) => c.land !== null && !(c.col === 3 && c.row === 7));
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({ land: 'neutra', landOwner: 0, row: 6 });
    expect(hexDistance(raised[0], { col: 3, row: 7 })).toBe(1);
  });

  it('with no sea around, the creature is summoned and nothing else changes', () => {
    const s = game();
    for (const c of s.cells) if (!c.well && c.god === null) land(s, 1, 'neutra', [c.col, c.row]);
    land(s, 0, 'neutra', [3, 7]);
    const before = s.cells.map((c) => `${c.land}${c.landOwner}`);
    playCard(s, give(s, 'n-cartografa'), { col: 3, row: 7 });
    expect(s.cells.map((c) => `${c.land}${c.landOwner}`)).toEqual(before);
    expect(cellAt(s, 3, 7).occupant?.defId).toBe('n-cartografa');
  });

  it('Sprouting needs a legal land cell, creates two and never touches wells or gods', () => {
    const s = game('natura');
    land(s, 0, 'natura', [0, 7]); // corner, next to the well at (0,6)
    const uid = give(s, 'v-germoglio');
    expect(() => playCard(s, uid, { col: 3, row: 3 })).toThrow();
    expect(s.players[0].elixir).toBe(20); // a rejected target costs nothing
    const hand = s.players[0].hand.length;
    playCard(s, uid, { col: 0, row: 8 });
    expect(s.cells.filter((c) => c.land === 'natura' && c.landOwner === 0)).toHaveLength(3);
    expect(s.cells.some((c) => c.land !== null && (c.well || c.god !== null))).toBe(false);
    expect(s.players[0].hand).toHaveLength(hand); // event spent, one card drawn
  });
});

describe('Push', () => {
  it('moves an enemy one hex away from the caster’s god', () => {
    const s = game('acqua');
    land(s, 0, 'acqua', [2, 7]);
    land(s, 1, 'neutra', [3, 5], [3, 4], [2, 5]);
    const foe = put(s, 3, 5, 'n-bruto', 1);
    playCard(s, give(s, 'a-corrente'), { col: 3, row: 5 });
    expect(where(s, foe.uid)).toMatchObject({ col: 3, row: 4 });
    expect(foe.hp).toBe(foe.maxHp);
    expect(keys(s)).toContain('log.push');
  });

  it('works the same way from the other side of the board', () => {
    const s = game('acqua');
    s.turn = 1;
    land(s, 1, 'acqua', [2, 1]);
    land(s, 0, 'neutra', [3, 3], [3, 4]);
    const foe = put(s, 3, 3, 'n-bruto', 0);
    playCard(s, give(s, 'a-corrente'), { col: 3, row: 3 });
    expect(where(s, foe.uid)).toMatchObject({ col: 3, row: 4 });
  });

  it('with nowhere to go it deals damage, and can kill', () => {
    const s = game('acqua');
    land(s, 0, 'acqua', [2, 7]);
    land(s, 1, 'neutra', [3, 5]);
    const foe = put(s, 3, 5, 'n-bruto', 1);
    playCard(s, give(s, 'a-corrente'), { col: 3, row: 5 });
    expect(foe.hp).toBe(foe.maxHp - SLAM_DAMAGE);
    foe.hp = SLAM_DAMAGE;
    playCard(s, give(s, 'a-corrente'), { col: 3, row: 5 });
    expect(where(s, foe.uid)).toBeUndefined();
  });

  it('flyers are pushed over the sea; at the board edge they are slammed; Shield absorbs it', () => {
    const s = game('acqua');
    land(s, 0, 'acqua', [2, 7]);
    const falcon = put(s, 3, 5, 'n-falco', 1);
    playCard(s, give(s, 'a-corrente'), { col: 3, row: 5 });
    expect(where(s, falcon.uid)!.row).toBe(4);
    const edge = put(s, 0, 0, 'n-falco', 1, { shieldUp: true });
    playCard(s, give(s, 'a-corrente'), { col: 0, row: 0 });
    expect(where(s, edge.uid)).toMatchObject({ col: 0, row: 0 });
    expect(edge).toMatchObject({ hp: edge.maxHp, shieldUp: false });
  });

  it('never targets own creatures, structures or gods', () => {
    const s = game('acqua');
    land(s, 0, 'acqua', [2, 7]);
    put(s, 2, 7, 'n-bruto', 0);
    put(s, 3, 4, 'n-torre', 1);
    const uid = give(s, 'a-corrente');
    expect(cardPlayable(s, 0, CARD_BY_ID['a-corrente'])).toBe(false);
    expect(eventTargets(s, 0, CARD_BY_ID['a-corrente'].effect!)).toEqual([]);
    for (const target of [{ col: 2, row: 7 }, { col: 3, row: 4 }, GOD_POS[1]]) expect(() => playCard(s, uid, target)).toThrow();
  });

  it('the Battle Ram pushes only adjacent enemies', () => {
    const s = game();
    land(s, 0, 'neutra', [3, 6], [3, 7]);
    land(s, 1, 'neutra', [3, 5], [3, 4], [5, 5], [5, 4]);
    const near = put(s, 3, 5, 'n-bruto', 1);
    const far = put(s, 5, 5, 'n-bruto', 1);
    const mine = put(s, 3, 7, 'n-bruto', 0);
    playCard(s, give(s, 'n-ariete'), { col: 3, row: 6 });
    expect(where(s, near.uid)).toMatchObject({ row: 4 });
    expect(where(s, far.uid)).toMatchObject({ col: 5, row: 5 });
    expect(where(s, mine.uid)).toMatchObject({ col: 3, row: 7 });
  });

  it('the Comet does not push a creature it has already killed, nor an own one', () => {
    const s = game();
    land(s, 0, 'fuoco', [2, 7]);
    land(s, 0, 'neutra', [3, 5], [3, 4]);
    const weak = put(s, 3, 5, 'n-recluta', 1);
    playCard(s, give(s, 'f-cometa'), { col: 3, row: 5 });
    expect(where(s, weak.uid)).toBeUndefined();
    expect(keys(s)).not.toContain('log.push');
    const own = put(s, 3, 5, 'n-colosso', 0);
    playCard(s, give(s, 'f-cometa'), { col: 3, row: 5 });
    expect(where(s, own.uid)).toMatchObject({ col: 3, row: 5 });
  });
});

describe('Wellspring', () => {
  it('triggers once per harvested well, and collects before other creatures', () => {
    const s = game('acqua');
    land(s, 0, 'neutra', [2, 6], [1, 6], [1, 7], [0, 7]);
    const frog = put(s, 2, 6, 'a-rana', 0);
    put(s, 0, 7, 'n-bruto', 0);
    const [atk, hp] = [frog.atk, frog.hp];
    moveCreature(s, { col: 2, row: 6 }, { col: 1, row: 6 });
    expect(frog).toMatchObject({ atk: atk + 1, hp: hp + 1, maxHp: hp + 1 });
    frog.movesLeft = 1;
    moveCreature(s, { col: 1, row: 6 }, { col: 2, row: 6 });
    expect(frog.atk).toBe(atk + 1); // the well is spent until next turn
  });

  it('the Dowser draws, respecting the hand limit', () => {
    const s = game('deserto');
    land(s, 0, 'deserto', [1, 6]);
    while (s.players[0].hand.length < HAND_LIMIT) s.players[0].hand.push({ uid: s.nextUid++, defId: 'n-bruto' });
    const deck = s.players[0].deck.length;
    s.players[0].hand.pop();
    playCard(s, give(s, 'd-rabdomante'), { col: 1, row: 6 });
    expect(s.players[0].deck).toHaveLength(deck - 1);
    expect(s.players[0].hand).toHaveLength(HAND_LIMIT);
  });
});

describe('new cards', () => {
  const ids = ['n-cartografa', 'n-ariete', 'f-minatore', 'f-cometa', 'a-rana', 'a-corrente', 'v-ape', 'v-germoglio', 'd-rabdomante', 'd-verme'];
  it('have a name and text in both languages', () => {
    for (const id of ids) for (const lang of ['en', 'it'] as const) expect(CARD_TEXT[lang][id]?.text, `${id} ${lang}`).toBeTruthy();
  });

  it('every one of them gets played by the AI, at every difficulty', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      for (const id of ids) {
        const def = CARD_BY_ID[id];
        let played = false;
        for (let attempt = 0; attempt < 12 && !played; attempt++) {
          // A different match each time: whether a card is the best play depends on the hands.
          const run = game(def.element === 'neutra' ? 'fuoco' : def.element, 42 + attempt);
          const type = run.players[0].element;
          land(run, 0, type, [2, 7], [3, 7], [1, 6], [2, 5]);
          land(run, 1, 'neutra', [3, 5], [3, 4], [2, 4]);
          put(run, 3, 5, 'n-bruto', 1, { hp: 2 }); // easy only uses damage to kill
          run.landActionUsed = true;
          run.players[0].hand = [];
          give(run, id);
          takeAiTurn(run, difficulty);
          played = run.log.some((e) => (e.key === 'log.summon' || e.key === 'log.playEvent') && e.params?.card === id);
        }
        expect(played, `${difficulty} ${id}`).toBe(true);
      }
    }
  }, 60_000);
});

describe('Elemental cards need lands of their element', () => {
  it('a Fire creature is refused on a neutral land, even with the requirement met', () => {
    const s = game();
    land(s, 0, 'neutra', [3, 7]);
    land(s, 0, 'fuoco', [2, 7]);
    const uid = give(s, 'f-imp');
    expect(() => playCard(s, uid, { col: 3, row: 7 })).toThrow('err.summonElementLand');
    expect(s.players[0].elixir).toBe(20);
    expect(summonCells(s, 0, CARD_BY_ID['f-imp']).map((c) => [c.col, c.row])).toEqual([[2, 7]]);
    playCard(s, uid, { col: 2, row: 7 });
    expect(cellAt(s, 2, 7).occupant?.defId).toBe('f-imp');
    // The only Fire land is taken: a second one cannot be played.
    expect(cardPlayable(s, 0, CARD_BY_ID['f-imp'])).toBe(false);
  });

  it('structures follow the same rule; neutral cards go on any own land', () => {
    const s = game();
    land(s, 0, 'neutra', [3, 7]);
    land(s, 0, 'fuoco', [2, 7]);
    expect(() => playCard(s, give(s, 'f-forgia'), { col: 3, row: 7 })).toThrow('err.summonElementLand');
    playCard(s, give(s, 'n-torre'), { col: 3, row: 7 });
    playCard(s, give(s, 'n-bruto'), { col: 2, row: 7 });
    expect(cellAt(s, 2, 7).occupant?.defId).toBe('n-bruto');
  });
});

describe('Wandering Market', () => {
  it('turns an own neutral land into one of the player’s element, even if occupied', () => {
    const s = game();
    land(s, 0, 'neutra', [3, 7], [4, 7]);
    land(s, 1, 'neutra', [3, 1]);
    put(s, 4, 7, 'n-bruto', 0);
    expect(eventTargets(s, 0, CARD_BY_ID['n-mercato'].effect!).map((c) => [c.col, c.row])).toEqual([[3, 7], [4, 7]]);
    playCard(s, give(s, 'n-mercato'), { col: 4, row: 7 });
    expect(cellAt(s, 4, 7)).toMatchObject({ land: 'fuoco', landOwner: 0 });
    expect(cellAt(s, 4, 7).occupant?.defId).toBe('n-bruto');
    expect(s.players[0].elixir).toBe(19);
    expect(() => playCard(s, give(s, 'n-mercato'), { col: 3, row: 1 })).toThrow('err.ownNeutralLand');
    expect(() => playCard(s, give(s, 'n-mercato'), { col: 4, row: 7 })).toThrow('err.ownNeutralLand');
  });

  it('is not playable without a neutral land', () => {
    const s = game();
    land(s, 0, 'fuoco', [3, 7]);
    s.players[0].elixir = 5;
    expect(cardPlayable(s, 0, CARD_BY_ID['n-mercato'])).toBe(false);
  });
});
