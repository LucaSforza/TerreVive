import { describe, expect, it } from 'vitest';
import { CARDS, PREBUILT_DECKS, type Element } from '../src/model/cards';
import { LocalizedError, formatError, setLang } from '../src/i18n';
import {
  attack,
  attackTargets,
  auraHpBonus,
  cancelPendingLand,
  cellAt,
  chooseLandAction,
  createGame,
  endTurn,
  harvestAmount,
  landCount,
  legalLandCells,
  moveCreature,
  moveTargets,
  placeLand,
  playCard,
  wellCharged,
  type GameState,
} from '../src/model/engine';

const ELEMENTS: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];

function newGame(seed = 42): GameState {
  return createGame(
    [
      { name: 'Luca', element: 'fuoco' },
      { name: 'Anna', element: 'acqua' },
    ],
    seed,
  );
}

/** Puts a specific card in the current player's hand and gives them elixir. */
function giveCard(state: GameState, defId: string, elixir = 20): number {
  const uid = state.nextUid++;
  state.players[state.turn].hand.push({ uid, defId });
  state.players[state.turn].elixir = elixir;
  return uid;
}

function giveLand(state: GameState, col: number, row: number, owner: number, type: 'neutra' | Element = 'neutra'): void {
  const cell = cellAt(state, col, row);
  cell.land = type;
  cell.landOwner = owner;
}

describe('cards and decks', () => {
  it('pool of 79 original cards: 19 neutral, 15 per element, 5 legendary', () => {
    expect(CARDS).toHaveLength(79);
    expect(CARDS.filter((c) => c.element === 'neutra')).toHaveLength(19);
    for (const el of ELEMENTS) {
      expect(CARDS.filter((c) => c.element === el)).toHaveLength(15);
    }
    const ids = new Set(CARDS.map((c) => c.id));
    expect(ids.size).toBe(CARDS.length);
    // Flags and keywords consistent: legendary/last-breath.
    expect(CARDS.filter((c) => c.legendary)).toHaveLength(5);
    for (const card of CARDS) {
      expect(card.keywords.includes('legendary')).toBe(Boolean(card.legendary));
      expect(card.keywords.includes('last-breath')).toBe(Boolean(card.onDeath));
      expect(card.keywords.includes('wellspring')).toBe(Boolean(card.onHarvest));
    }
  });

  it('prebuilt 28-card decks: legal copies, one element, two different decks each', () => {
    for (const el of ELEMENTS) {
      const own = PREBUILT_DECKS.filter((d) => d.element === el);
      expect(own).toHaveLength(2);
      expect([...own[0].cards].sort()).not.toEqual([...own[1].cards].sort());
      // Each element shows a legendary in at least one of its decks.
      expect(own.some((d) => d.cards.some((id) => CARDS.find((c) => c.id === id)!.legendary))).toBe(true);
    }
    for (const { element: el, cards: deck } of PREBUILT_DECKS) {
      expect(deck).toHaveLength(28);
      for (const id of deck) expect(CARDS.some((c) => c.id === id)).toBe(true);
      const counts = new Map<string, number>();
      for (const id of deck) counts.set(id, (counts.get(id) ?? 0) + 1);
      for (const [id, count] of counts) {
        const def = CARDS.find((c) => c.id === id)!;
        expect(count).toBeLessThanOrEqual(def.legendary ? 1 : 3);
        expect(def.element === 'neutra' || def.element === el).toBe(true);
      }
    }
  });
});

describe('match start and turn', () => {
  it('opening hands, elixir and the start-of-turn draw', () => {
    const s = newGame();
    expect(s.players[0].hand.length).toBe(4); // 3 + start-of-turn draw
    expect(s.players[1].hand.length).toBe(4);
    expect(s.players[0].elixir).toBe(3);
    expect(s.players[0].hp).toBe(20);
    endTurn(s);
    expect(s.turn).toBe(1);
    expect(s.players[1].elixir).toBe(3);
    expect(s.players[1].hand.length).toBe(5);
  });

  it('fatigue when the deck runs out', () => {
    const s = newGame();
    s.players[0].deck = [];
    endTurn(s); // turno Anna
    endTurn(s); // back to Luca: empty draw, fatigue 1
    expect(s.players[0].fatigue).toBe(1);
    expect(s.players[0].hp).toBe(19);
  });
});

describe('land action', () => {
  it('two neutral lands adjacent to the god, then the action is spent', () => {
    const s = newGame();
    const legal = legalLandCells(s, 0);
    expect(legal.length).toBeGreaterThan(0);
    chooseLandAction(s, 'two-neutral');
    placeLand(s, legal[0].col, legal[0].row);
    const legal2 = legalLandCells(s, 0).filter((c) => c.land === null);
    placeLand(s, legal2[0].col, legal2[0].row);
    expect(landCount(s, 0)).toBe(2);
    expect(s.pendingLand).toBeNull();
    expect(() => chooseLandAction(s, 'draw')).toThrow();
  });

  it('terra non adiacente rifiutata; annulla ripristina l\u2019azione', () => {
    const s = newGame();
    chooseLandAction(s, 'element');
    expect(() => placeLand(s, 0, 0)).toThrow();
    cancelPendingLand(s);
    expect(s.landActionUsed).toBe(false);
    chooseLandAction(s, 'elixir');
    expect(s.players[0].elixir).toBe(4);
  });

  it('draw action', () => {
    const s = newGame();
    const before = s.players[0].hand.length;
    chooseLandAction(s, 'draw');
    expect(s.players[0].hand.length).toBe(before + 1);
  });
});

describe('summoning, costs and requirements', () => {
  it('summons on an own land by paying the cost', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-bruto', 5);
    playCard(s, uid, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant?.defId).toBe('n-bruto');
    expect(s.players[0].elixir).toBe(2);
  });

  it('rejects without elixir, without an own land or without elemental requirements', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const expensive = giveCard(s, 'n-colosso', 3);
    let caught: unknown;
    try {
      playCard(s, expensive, { col: 3, row: 7 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LocalizedError);
    expect((caught as LocalizedError).key).toBe('err.notEnoughElixir');
    setLang('en');
    expect(formatError(caught)).toMatch(/elixir/);
    setLang('it');
    expect(formatError(caught)).toMatch(/elisir/);
    const imp = giveCard(s, 'f-imp', 10); // requires 1 fire land
    expect(() => playCard(s, imp, { col: 3, row: 7 })).toThrow(LocalizedError);
    try {
      playCard(s, imp, { col: 3, row: 7 });
    } catch (err) {
      expect(formatError(err)).toMatch(/terre Fuoco/);
    }
    giveLand(s, 2, 7, 0, 'fuoco');
    try {
      playCard(s, imp, { col: 2, row: 6 });
    } catch (err) {
      expect(formatError(err)).toMatch(/terra libera/);
    }
    playCard(s, imp, { col: 2, row: 7 });
    expect(cellAt(s, 2, 7).occupant?.defId).toBe('f-imp');
  });

  it('event effects: damage, draw, empower', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const buff = giveCard(s, 'n-allenamento');
    playCard(s, buff, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant?.atk).toBe(5);
    expect(cellAt(s, 3, 7).occupant?.hp).toBe(6);
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 0 }); // enemy god
    expect(s.players[1].hp).toBe(17);
    const before = s.players[0].hand.length;
    const rif = giveCard(s, 'n-rifornimenti');
    playCard(s, rif);
    expect(s.players[0].hand.length).toBe(before + 2); // +1 given to hand, -1 played, +2 drawn
  });
});

describe('movement and combat', () => {
  function setupDuel(): GameState {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 3, 6, 0);
    giveLand(s, 3, 5, 1);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    // enemy creature placed by hand
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-recluta', owner: 1, atk: 2, hp: 1, maxHp: 1,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    return s;
  }

  it('no movement/attack on the summoning turn without Haste', () => {
    const s = setupDuel();
    expect(moveTargets(s, 3, 7)).toHaveLength(0);
    expect(attackTargets(s, 3, 7)).toHaveLength(0);
    endTurn(s);
    endTurn(s);
    expect(moveTargets(s, 3, 7).length).toBeGreaterThan(0);
  });

  it('Haste can act immediately; movement onto free land', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 3, 6, 0);
    const cav = giveCard(s, 'n-cavaliere');
    playCard(s, cav, { col: 3, row: 7 });
    expect(moveTargets(s, 3, 7).some((c) => c.col === 3 && c.row === 6)).toBe(true);
    moveCreature(s, { col: 3, row: 7 }, { col: 3, row: 6 });
    expect(cellAt(s, 3, 6).occupant?.defId).toBe('n-cavaliere');
    expect(moveTargets(s, 3, 6)).toHaveLength(0);
  });

  it('simultaneous mutual damage and death', () => {
    const s = setupDuel();
    endTurn(s);
    endTurn(s);
    moveCreature(s, { col: 3, row: 7 }, { col: 3, row: 6 });
    attack(s, { col: 3, row: 6 }, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant).toBeNull(); // recluta with 1 hp dies
    expect(cellAt(s, 3, 6).occupant?.hp).toBe(2); // bruto 4 - 2 counterattack
  });

  it('attack on the adjacent god and victory', () => {
    const s = newGame();
    giveLand(s, 3, 1, 0);
    const cav = giveCard(s, 'n-cavaliere');
    playCard(s, cav, { col: 3, row: 1 });
    s.players[1].hp = 4;
    attack(s, { col: 3, row: 1 }, { col: 3, row: 0 });
    expect(s.players[1].hp).toBe(0);
    expect(s.winner).toBe(0);
    expect(() => endTurn(s)).toThrow();
  });

  it('Taunt forces attacks onto it', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const cav = giveCard(s, 'n-cavaliere');
    playCard(s, cav, { col: 3, row: 7 });
    cellAt(s, 3, 6).land = 'neutra';
    cellAt(s, 3, 6).landOwner = 1;
    cellAt(s, 3, 6).occupant = {
      uid: s.nextUid++, defId: 'n-guardiano', owner: 1, atk: 1, hp: 4, maxHp: 4,
      keywords: ['taunt'], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    cellAt(s, 2, 7).land = 'neutra';
    cellAt(s, 2, 7).landOwner = 1;
    cellAt(s, 2, 7).occupant = {
      uid: s.nextUid++, defId: 'n-recluta', owner: 1, atk: 2, hp: 1, maxHp: 1,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    const targets = attackTargets(s, 3, 7);
    expect(targets).toHaveLength(1);
    expect(targets[0].occupant?.defId).toBe('n-guardiano');
  });

  it('Ranged attacks from afar with no counterattack; Shield cancels the first damage', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const arc = giveCard(s, 'n-arciere');
    playCard(s, arc, { col: 3, row: 7 });
    cellAt(s, 3, 5).land = 'neutra';
    cellAt(s, 3, 5).landOwner = 1;
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'd-golem', owner: 1, atk: 3, hp: 6, maxHp: 6,
      keywords: ['shield'], movesLeft: 0, attacksLeft: 0, shieldUp: true,
    };
    endTurn(s);
    endTurn(s);
    attack(s, { col: 3, row: 7 }, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant?.hp).toBe(6); // shield
    expect(cellAt(s, 3, 7).occupant?.hp).toBe(3); // no counterattack
  });
});

describe('wells', () => {
  it('summoning adjacent to a charged well harvests immediately, once per well', () => {
    const s = newGame();
    // well at (0,6): adjacent cells include (0,7) and (1,7)
    giveLand(s, 0, 7, 0);
    giveLand(s, 1, 6, 0);
    const a = giveCard(s, 'n-recluta', 10);
    playCard(s, a, { col: 0, row: 7 });
    // Collected at once, not at end of turn: cost paid, +1 back, well spent.
    expect(s.players[0].elixir).toBe(10 - 1 + 1);
    expect(wellCharged(s, 0, 6)).toBe(false);
    const b = giveCard(s, 'n-recluta', s.players[0].elixir);
    playCard(s, b, { col: 1, row: 6 });
    // Second creature on the same (now spent) well: no double harvest.
    expect(s.players[0].elixir).toBe(10 - 1);
    const harvestLogs = s.log.filter((e) => e.key === 'log.harvestWell');
    expect(harvestLogs).toHaveLength(1);
    expect(harvestLogs[0].params).toMatchObject({
      player: 'Luca', owner: 0, col: 0, row: 6, targetCol: 0, targetRow: 7,
    });
    // End of turn harvests nothing more.
    const before = s.players[0].elixir;
    endTurn(s);
    expect(s.players[0].elixir).toBe(before);
  });

  it('moving adjacent to a charged well harvests immediately and is spendable', () => {
    const s = newGame();
    giveLand(s, 2, 6, 0);
    giveLand(s, 1, 6, 0);
    const a = giveCard(s, 'n-recluta', 10);
    playCard(s, a, { col: 2, row: 6 }); // not adjacent to the well at (0,6)
    expect(wellCharged(s, 0, 6)).toBe(true);
    endTurn(s);
    endTurn(s); // back to Luca, creature can move
    s.players[0].elixir = 0;
    moveCreature(s, { col: 2, row: 6 }, { col: 1, row: 6 });
    expect(wellCharged(s, 0, 6)).toBe(false);
    expect(s.players[0].elixir).toBe(1); // spendable right away
    const b = giveCard(s, 'n-recluta', s.players[0].elixir);
    playCard(s, b, { col: 2, row: 6 });
    expect(s.players[0].elixir).toBe(0);
  });

  it('turn start: wells recharge and an already-adjacent creature collects at once', () => {
    const s = newGame();
    giveLand(s, 0, 7, 0);
    const a = giveCard(s, 'n-recluta');
    playCard(s, a, { col: 0, row: 7 }); // harvests immediately, well spent
    expect(wellCharged(s, 0, 6)).toBe(false);
    endTurn(s); // Anna: recharge, but her creatures are not adjacent
    expect(wellCharged(s, 0, 6)).toBe(true);
    expect(s.log.some((e) => e.key === 'log.wellsRecharged')).toBe(true);
    // Anna summons adjacent to the same well and collects on her turn.
    giveLand(s, 1, 6, 1);
    const annaBefore = s.players[1].elixir;
    const b = giveCard(s, 'n-recluta', annaBefore);
    playCard(s, b, { col: 1, row: 6 });
    expect(s.players[1].elixir).toBe(annaBefore - 1 + 1);
    expect(wellCharged(s, 0, 6)).toBe(false);
    // Luca's next turn: recharge + his creature still adjacent collects at once.
    const lucaBefore = s.players[0].elixir;
    endTurn(s);
    expect(s.players[0].elixir).toBe(lucaBefore + 3 + 1);
    expect(wellCharged(s, 0, 6)).toBe(false);
  });

  it('no adjacent creature: charge stays; spent well gives nothing until recharge', () => {
    const s = newGame();
    expect(s.wells.every((w) => w.charged)).toBe(true);
    endTurn(s);
    expect(s.wells.every((w) => w.charged)).toBe(true);
    expect(s.log.some((e) => e.key === 'log.harvestWell')).toBe(false);
    endTurn(s); // back to Luca
    giveLand(s, 0, 7, 0);
    // Spent well by hand: summoning adjacent gives nothing this turn.
    s.wells.find((w) => w.col === 0 && w.row === 6)!.charged = false;
    const a = giveCard(s, 'n-recluta', 10);
    playCard(s, a, { col: 0, row: 7 });
    expect(s.players[0].elixir).toBe(9);
    expect(harvestAmount(s, 0)).toBe(0);
    endTurn(s); // Anna's turn start recharges it
    expect(wellCharged(s, 0, 6)).toBe(true);
    expect(s.log.some((e) => e.key === 'log.wellsRecharged')).toBe(true);
  });
});

describe('expansion: Ultimo Respiro', () => {
  /** Creature placed by hand (as in the existing combat tests). */
  function placeManual(
    s: GameState,
    col: number,
    row: number,
    defId: string,
    owner: number,
    atk: number,
    hp: number,
  ): void {
    giveLand(s, col, row, owner);
    cellAt(s, col, row).occupant = {
      uid: s.nextUid++, defId, owner, atk, hp, maxHp: hp,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
  }

  it('death in combat: Alchimista draws 1', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-alchimista');
    playCard(s, uid, { col: 3, row: 7 });
    placeManual(s, 3, 6, 'n-bruto', 1, 3, 4);
    endTurn(s);
    endTurn(s);
    const handBefore = s.players[0].hand.length;
    attack(s, { col: 3, row: 7 }, { col: 3, row: 6 }); // counterattack 3: dies
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 6).occupant?.hp).toBe(2);
    expect(s.players[0].hand.length).toBe(handBefore + 1);
    expect(s.log.some((e) => e.key === 'log.lastBreath' && e.params?.card === 'n-alchimista')).toBe(true);
  });

  it('death from area damage in a chain: Salamandra kills the Alchimista who draws', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-alchimista');
    playCard(s, uid, { col: 3, row: 7 });
    cellAt(s, 3, 7).occupant!.hp = 1; // wounded: Salamandra's damage kills it
    placeManual(s, 3, 5, 'f-salamandra', 1, 3, 2);
    giveLand(s, 2, 7, 0, 'fuoco');
    giveLand(s, 4, 7, 0, 'fuoco');
    const handBefore = s.players[0].hand.length;
    const scintille = giveCard(s, 'f-scintille'); // 2 danni ai nemici: Salamandra muore
    playCard(s, scintille);
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toBeNull(); // killed by Ultimo Respiro
    expect(s.players[0].hand.length).toBe(handBefore + 1); // -1 scintille played? no: given to hand, played, +1 draw
    const breaths = s.log.filter((e) => e.key === 'log.lastBreath').map((e) => e.params?.card);
    expect(breaths).toEqual(['f-salamandra', 'n-alchimista']);
  });

  it('simultaneous area deaths: deterministic board order (row by row)', () => {
    const s = newGame();
    placeManual(s, 3, 7, 'n-alchimista', 0, 2, 3);
    placeManual(s, 3, 5, 'd-custode', 1, 2, 3); // row 5: dies first in the order
    giveLand(s, 2, 7, 0, 'deserto');
    giveLand(s, 4, 7, 0, 'deserto');
    const enemyHand = s.players[1].hand.length;
    const ownHand = s.players[0].hand.length;
    const tempesta = giveCard(s, 'd-tempesta'); // 3 damage to everyone
    playCard(s, tempesta);
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(s.players[1].hand.length).toBe(enemyHand + 1); // Custode: draws 1
    expect(s.players[0].hand.length).toBe(ownHand + 1); // Alchimista: draws 1 (tempesta given and played)
    const breaths = s.log.filter((e) => e.key === 'log.lastBreath').map((e) => e.params?.card);
    expect(breaths).toEqual(['d-custode', 'n-alchimista']);
  });

  it('Fenice Antica rebirths a Fenice Giovane on its own tile', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    giveLand(s, 2, 7, 0, 'fuoco');
    giveLand(s, 4, 7, 0, 'fuoco');
    const uid = giveCard(s, 'f-fenice-antica');
    playCard(s, uid, { col: 3, row: 7 });
    placeManual(s, 3, 5, 'n-recluta', 1, 2, 1);
    cellAt(s, 3, 7).occupant!.hp = 3;
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 7 }); // kills it
    expect(cellAt(s, 3, 7).occupant?.defId).toBe('f-fenice');
    expect(cellAt(s, 3, 5).occupant).toBeNull(); // Fenice summon: 1 damage to enemies
    expect(s.log.some((e) => e.key === 'log.tokenSummon' && e.params?.card === 'f-fenice')).toBe(true);
  });

  it('Fenice Antica on an enemy land: rebirth on an adjacent own land, or nothing', () => {
    const s = newGame();
    giveLand(s, 2, 7, 0, 'fuoco');
    placeManual(s, 3, 7, 'f-fenice-antica', 0, 6, 3); // Anna's land (owner 1)
    cellAt(s, 3, 7).landOwner = 1;
    giveLand(s, 3, 6, 0, 'fuoco'); // free adjacent own land
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 6).occupant?.defId).toBe('f-fenice');

    const s2 = newGame();
    giveLand(s2, 0, 7, 0, 'fuoco'); // eruption requirement, not adjacent
    placeManual(s2, 3, 7, 'f-fenice-antica', 0, 6, 3);
    cellAt(s2, 3, 7).landOwner = 1; // no free adjacent own land
    const eruzione2 = giveCard(s2, 'f-eruzione');
    playCard(s2, eruzione2, { col: 3, row: 7 });
    expect(s2.cells.every((c) => c.occupant?.defId !== 'f-fenice')).toBe(true);
  });
});

describe('expansion: new summons and events', () => {
  it('Madre della Foresta summons 2 Cuccioli on adjacent own lands', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'natura');
    giveLand(s, 2, 7, 0, 'natura');
    giveLand(s, 4, 7, 0, 'natura');
    giveLand(s, 4, 6, 0, 'natura'); // adjacent to (3,7): neighbors on an odd row -> (4,7),(4,6),(3,6)...
    giveLand(s, 3, 6, 0, 'natura');
    const uid = giveCard(s, 'v-madre-foresta');
    playCard(s, uid, { col: 3, row: 7 });
    const cubs = s.cells.filter((c) => c.occupant?.defId === 'v-orso');
    expect(cubs).toHaveLength(2);
    expect(cubs.every((c) => c.occupant!.owner === 0)).toBe(true);
    // With only one free adjacent land, it summons just one.
    const s2 = newGame();
    giveLand(s2, 3, 7, 0, 'natura');
    giveLand(s2, 0, 7, 0, 'natura'); // requirements, not adjacent
    giveLand(s2, 1, 7, 0, 'natura');
    giveLand(s2, 4, 6, 0, 'natura'); // only free adjacent Nature land
    giveLand(s2, 3, 6, 0); // neutral: not for a Bear Cub
    const uid2 = giveCard(s2, 'v-madre-foresta');
    playCard(s2, uid2, { col: 3, row: 7 });
    expect(s2.cells.filter((c) => c.occupant?.defId === 'v-orso')).toHaveLength(1);
  });

  it('Cacciatore hits the highest attack (tie: board order); Piromante wounds the god', () => {
    const s = newGame();
    const mk = (col: number, row: number, atk: number, hp: number) => {
      giveLand(s, col, row, 1);
      cellAt(s, col, row).occupant = {
        uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk, hp, maxHp: hp,
        keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
      };
    };
    mk(3, 6, 5, 10);
    mk(3, 5, 5, 10); // same attack, earlier row: deterministic target
    mk(2, 5, 2, 10);
    giveLand(s, 3, 7, 0);
    const hunter = giveCard(s, 'n-cacciatore');
    playCard(s, hunter, { col: 3, row: 7 });
    expect(cellAt(s, 3, 5).occupant?.hp).toBe(8);
    expect(cellAt(s, 3, 6).occupant?.hp).toBe(10);
    giveLand(s, 2, 7, 0, 'fuoco');
    const pyro = giveCard(s, 'f-piromante');
    playCard(s, pyro, { col: 2, row: 7 });
    expect(s.players[1].hp).toBe(19);
  });

  it('Regina empowers the others, Ginn draws 2', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const queen = giveCard(s, 'n-regina');
    playCard(s, queen, { col: 2, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ atk: 4, hp: 5, maxHp: 5 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ atk: 4, hp: 6 }); // not itself
    giveLand(s, 4, 7, 0, 'deserto');
    giveLand(s, 5, 7, 0, 'deserto');
    giveLand(s, 4, 6, 0, 'deserto');
    const handBefore = s.players[0].hand.length;
    const djinn = giveCard(s, 'd-ginn');
    playCard(s, djinn, { col: 4, row: 6 });
    expect(s.players[0].hand.length).toBe(handBefore + 2);
  });

  it('bounce: enemy creature returns to hand, losing its buffs', () => {
    const s = newGame();
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk: 9, hp: 9, maxHp: 9,
      keywords: ['shield'], movesLeft: 1, attacksLeft: 1, shieldUp: true,
    };
    giveLand(s, 3, 7, 0, 'acqua');
    const enemyHand = s.players[1].hand.length;
    const surge = giveCard(s, 'a-ondata');
    playCard(s, surge, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(s.players[1].hand).toHaveLength(enemyHand + 1);
    expect(s.players[1].hand.some((h) => h.defId === 'n-bruto')).toBe(true);
    expect(s.log.some((e) => e.key === 'log.bounce')).toBe(true);
  });

  it('bounce with a full hand: the creature stays on the field; invalid targets rejected', () => {
    const s = newGame();
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk: 3, hp: 4, maxHp: 4,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    while (s.players[1].hand.length < 8) {
      s.players[1].hand.push({ uid: s.nextUid++, defId: 'n-recluta' });
    }
    giveLand(s, 3, 7, 0, 'acqua');
    const surge = giveCard(s, 'a-ondata');
    playCard(s, surge, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant?.defId).toBe('n-bruto'); // stays on the field
    expect(s.log.some((e) => e.key === 'log.bounceHandFull')).toBe(true);
    // Own target or enemy structure: rejected.
    giveLand(s, 2, 7, 0);
    const own = giveCard(s, 'n-recluta');
    playCard(s, own, { col: 2, row: 7 });
    const surge2 = giveCard(s, 'a-ondata');
    let caught: unknown;
    try {
      playCard(s, surge2, { col: 2, row: 7 });
    } catch (err) {
      caught = err;
    }
    expect((caught as LocalizedError).key).toBe('err.enemyCreatureOnly');
  });

  it('Miraggio gives Shield and +1/+1; Semi Magici +1/+3 and draw; Lama di Brace damage+draw', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0, 'deserto');
    giveLand(s, 4, 7, 0, 'natura');
    giveLand(s, 5, 7, 0, 'fuoco');
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const mirage = giveCard(s, 'd-miraggio');
    playCard(s, mirage, { col: 3, row: 7 });
    const occ = cellAt(s, 3, 7).occupant!;
    expect(occ).toMatchObject({ atk: 4, hp: 5, maxHp: 5, shieldUp: true });
    expect(occ.keywords).toContain('shield');
    expect(s.log.some((e) => e.key === 'log.shieldGranted')).toBe(true);
    // The granted shield cancels the first damage.
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 7 });
    expect(occ.hp).toBe(5);
    expect(occ.shieldUp).toBe(false);
    const handBefore = s.players[0].hand.length;
    const seeds = giveCard(s, 'v-semi');
    playCard(s, seeds, { col: 3, row: 7 });
    expect(occ).toMatchObject({ atk: 5, hp: 8, maxHp: 8 });
    expect(s.players[0].hand.length).toBe(handBefore + 1);
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk: 3, hp: 4, maxHp: 4,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    const hand2 = s.players[0].hand.length;
    const blade = giveCard(s, 'f-lama-brace');
    playCard(s, blade, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant?.hp).toBe(1);
    expect(s.players[0].hand.length).toBe(hand2 + 1);
    const blade2 = giveCard(s, 'f-lama-brace');
    expect(() => playCard(s, blade2, { col: 3, row: 0 })).toThrow(LocalizedError); // creatures only
  });
});

describe('expansion: health aura and structures', () => {
  it('Bardo: +0/+1 to the others, including those summoned later; removal does not kill the wounded', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0);
    giveLand(s, 4, 7, 0);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const bard = giveCard(s, 'n-bardo');
    playCard(s, bard, { col: 2, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ hp: 5, maxHp: 5 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ hp: 3, maxHp: 3 }); // not itself
    expect(auraHpBonus(s, cellAt(s, 3, 7).occupant!)).toBe(1);
    const recruit = giveCard(s, 'n-recluta');
    playCard(s, recruit, { col: 4, row: 7 });
    expect(cellAt(s, 4, 7).occupant).toMatchObject({ hp: 2, maxHp: 2 }); // aura at once
    // Bruto wounded to 1: killing the Bardo leaves it at 1 (it does not die), max returns to 4.
    cellAt(s, 3, 7).occupant!.hp = 1;
    giveLand(s, 5, 7, 0, 'fuoco');
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 2, row: 7 });
    expect(cellAt(s, 2, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ hp: 1, maxHp: 4 });
    expect(cellAt(s, 4, 7).occupant).toMatchObject({ hp: 1, maxHp: 1 });
  });

  it('two Bardi stack and empower each other', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0);
    giveLand(s, 4, 7, 0);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    playCard(s, giveCard(s, 'n-bardo'), { col: 2, row: 7 });
    playCard(s, giveCard(s, 'n-bardo'), { col: 4, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ hp: 6, maxHp: 6 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ hp: 4, maxHp: 4 });
    expect(cellAt(s, 4, 7).occupant).toMatchObject({ hp: 4, maxHp: 4 });
  });

  it('Vulcano Vivo and Obelisco at turn start, with Ultimo Respiro triggered', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    giveLand(s, 2, 7, 0, 'fuoco');
    const volcano = giveCard(s, 'f-vulcano-vivo');
    playCard(s, volcano, { col: 3, row: 7 });
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-alchimista', owner: 1, atk: 2, hp: 1, maxHp: 3,
      keywords: ['last-breath'], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    const enemyHand = s.players[1].hand.length;
    endTurn(s); // Anna's turn: the volcano belongs to Luca, it does not activate
    expect(cellAt(s, 3, 5).occupant).not.toBeNull();
    endTurn(s); // Luca's turn start: 1 damage to enemies, the Alchimista dies and draws
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(s.players[1].hand.length).toBe(enemyHand + 2); // turn draw + Ultimo Respiro

    const s2 = newGame();
    giveLand(s2, 3, 7, 0, 'deserto');
    giveLand(s2, 2, 7, 0, 'deserto');
    const obelisk = giveCard(s2, 'd-obelisco');
    playCard(s2, obelisk, { col: 3, row: 7 });
    expect(cellAt(s2, 3, 7).occupant?.keywords).toContain('taunt');
    endTurn(s2);
    expect(s2.players[1].hp).toBe(20);
    endTurn(s2);
    expect(s2.players[1].hp).toBe(19);
  });

  it('Fontana di Luna: +1 elixir and heals the god 1 at turn start', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'acqua');
    s.players[0].hp = 10;
    const fountain = giveCard(s, 'a-fontana');
    playCard(s, fountain, { col: 3, row: 7 });
    s.players[0].elixir = 0;
    endTurn(s);
    endTurn(s); // Luca's turn start: +3 turn, +1 fountain, heal 1
    expect(s.players[0].elixir).toBe(4);
    expect(s.players[0].hp).toBe(11);
  });
});

describe('expansion: more Ultimi Respiri and aura bounce', () => {
  it('Sirena heals the god, Sciacallo gives elixir, Cervo empowers the others', () => {
    const s = newGame();
    s.players[0].hp = 10;
    giveLand(s, 3, 7, 0, 'acqua');
    giveLand(s, 2, 7, 0);
    playCard(s, giveCard(s, 'a-sirena'), { col: 3, row: 7 });
    playCard(s, giveCard(s, 'n-bruto'), { col: 2, row: 7 });
    cellAt(s, 3, 7).occupant!.hp = 1;
    giveLand(s, 4, 7, 0, 'fuoco');
    playCard(s, giveCard(s, 'f-eruzione'), { col: 3, row: 7 });
    expect(s.players[0].hp).toBe(14);

    giveLand(s, 4, 6, 0, 'deserto');
    playCard(s, giveCard(s, 'd-sciacallo'), { col: 4, row: 6 });
    cellAt(s, 4, 6).occupant!.hp = 1;
    s.players[0].elixir = 5;
    playCard(s, giveCard(s, 'f-eruzione', 5), { col: 4, row: 6 });
    expect(s.players[0].elixir).toBe(2); // 5 - 4 eruzione + 1 Ultimo Respiro
  });

  it('Cervo Fiorito: on death, the other creatures get +1/+1', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'natura');
    giveLand(s, 2, 7, 0);
    playCard(s, giveCard(s, 'v-cervo'), { col: 3, row: 7 });
    playCard(s, giveCard(s, 'n-bruto'), { col: 2, row: 7 });
    cellAt(s, 3, 7).occupant!.hp = 1;
    giveLand(s, 4, 7, 0, 'fuoco');
    playCard(s, giveCard(s, 'f-eruzione'), { col: 3, row: 7 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ atk: 4, hp: 5, maxHp: 5 });
  });

  it('bouncing the Bardo removes the aura without killing the wounded', () => {
    const s = newGame();
    // Anna's Bardo and Bruto, Bruto wounded to 1 with the aura active.
    giveLand(s, 3, 5, 1);
    giveLand(s, 2, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk: 3, hp: 1, maxHp: 5,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false, auraHpApplied: 1,
    };
    cellAt(s, 2, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bardo', owner: 1, atk: 1, hp: 3, maxHp: 3,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false, auraHpApplied: 0,
    };
    giveLand(s, 3, 7, 0, 'acqua');
    playCard(s, giveCard(s, 'a-ondata'), { col: 2, row: 5 });
    expect(cellAt(s, 2, 5).occupant).toBeNull();
    expect(s.players[1].hand.some((h) => h.defId === 'n-bardo')).toBe(true);
    expect(cellAt(s, 3, 5).occupant).toMatchObject({ hp: 1, maxHp: 4 });
  });
});
