import { describe, expect, it } from 'vitest';
import { CARDS, buildDeck, type Element } from '../src/cards';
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
} from '../src/engine';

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

/** Mette una carta precisa in mano al giocatore di turno e gli dà faeria. */
function giveCard(state: GameState, defId: string, faeria = 20): number {
  const uid = state.nextUid++;
  state.players[state.turn].hand.push({ uid, defId });
  state.players[state.turn].faeria = faeria;
  return uid;
}

function giveLand(state: GameState, col: number, row: number, owner: number, type: 'neutra' | Element = 'neutra'): void {
  const cell = cellAt(state, col, row);
  cell.land = type;
  cell.landOwner = owner;
}

describe('carte e mazzi', () => {
  it('pool di 69 carte originali: 17 neutre, 13 per elemento, 5 leggendarie', () => {
    expect(CARDS).toHaveLength(69);
    expect(CARDS.filter((c) => c.element === 'neutra')).toHaveLength(17);
    for (const el of ELEMENTS) {
      expect(CARDS.filter((c) => c.element === el)).toHaveLength(13);
    }
    const ids = new Set(CARDS.map((c) => c.id));
    expect(ids.size).toBe(CARDS.length);
    // Flag e parole chiave coerenti: leggendaria/ultimo-respiro.
    expect(CARDS.filter((c) => c.legendary)).toHaveLength(5);
    for (const card of CARDS) {
      expect(card.keywords.includes('leggendaria')).toBe(Boolean(card.legendary));
      expect(card.keywords.includes('ultimo-respiro')).toBe(Boolean(card.onDeath));
    }
  });

  it('mazzi pre-costruiti da 28 carte con carte dell’espansione, leggendaria max 1', () => {
    for (const el of ELEMENTS) {
      const deck = buildDeck(el);
      expect(deck).toHaveLength(28);
      for (const id of deck) expect(CARDS.some((c) => c.id === id)).toBe(true);
      const counts = new Map<string, number>();
      for (const id of deck) counts.set(id, (counts.get(id) ?? 0) + 1);
      for (const [id, count] of counts) {
        const def = CARDS.find((c) => c.id === id)!;
        expect(count).toBeLessThanOrEqual(def.legendary ? 1 : 3);
        expect(def.element === 'neutra' || def.element === el).toBe(true);
      }
      // Ogni preset include almeno una leggendaria e carte nuove.
      expect(deck.some((id) => CARDS.find((c) => c.id === id)!.legendary)).toBe(true);
    }
  });
});

describe('inizio partita e turno', () => {
  it('mani iniziali, faeria e pesca di inizio turno', () => {
    const s = newGame();
    expect(s.players[0].hand.length).toBe(4); // 3 + pesca inizio turno
    expect(s.players[1].hand.length).toBe(4);
    expect(s.players[0].faeria).toBe(3);
    expect(s.players[0].hp).toBe(20);
    endTurn(s);
    expect(s.turn).toBe(1);
    expect(s.players[1].faeria).toBe(3);
    expect(s.players[1].hand.length).toBe(5);
  });

  it('fatica quando il mazzo finisce', () => {
    const s = newGame();
    s.players[0].deck = [];
    endTurn(s); // turno Anna
    endTurn(s); // torna Luca: pesca a vuoto, fatica 1
    expect(s.players[0].fatigue).toBe(1);
    expect(s.players[0].hp).toBe(19);
  });
});

describe('azione terra', () => {
  it('due terre neutrali adiacenti al dio, poi azione esaurita', () => {
    const s = newGame();
    const legal = legalLandCells(s, 0);
    expect(legal.length).toBeGreaterThan(0);
    chooseLandAction(s, 'due-neutre');
    placeLand(s, legal[0].col, legal[0].row);
    const legal2 = legalLandCells(s, 0).filter((c) => c.land === null);
    placeLand(s, legal2[0].col, legal2[0].row);
    expect(landCount(s, 0)).toBe(2);
    expect(s.pendingLand).toBeNull();
    expect(() => chooseLandAction(s, 'pesca')).toThrow();
  });

  it('terra non adiacente rifiutata; annulla ripristina l\u2019azione', () => {
    const s = newGame();
    chooseLandAction(s, 'elementale');
    expect(() => placeLand(s, 0, 0)).toThrow();
    cancelPendingLand(s);
    expect(s.landActionUsed).toBe(false);
    chooseLandAction(s, 'faeria');
    expect(s.players[0].faeria).toBe(4);
  });

  it('azione pesca', () => {
    const s = newGame();
    const before = s.players[0].hand.length;
    chooseLandAction(s, 'pesca');
    expect(s.players[0].hand.length).toBe(before + 1);
  });
});

describe('evocazione, costi e requisiti', () => {
  it('evoca su terra propria pagando il costo', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-bruto', 5);
    playCard(s, uid, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant?.defId).toBe('n-bruto');
    expect(s.players[0].faeria).toBe(2);
  });

  it('rifiuta senza faeria, senza terra propria o senza requisiti elementali', () => {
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
    expect((caught as LocalizedError).key).toBe('err.notEnoughEnergy');
    setLang('en');
    expect(formatError(caught)).toMatch(/energy/);
    setLang('it');
    expect(formatError(caught)).toMatch(/energia/);
    const imp = giveCard(s, 'f-imp', 10); // richiede 1 terra fuoco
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

  it('effetti evento: danno, pesca, potenziamento', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const buff = giveCard(s, 'n-allenamento');
    playCard(s, buff, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant?.atk).toBe(5);
    expect(cellAt(s, 3, 7).occupant?.hp).toBe(6);
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 0 }); // dio nemico
    expect(s.players[1].hp).toBe(17);
    const before = s.players[0].hand.length;
    const rif = giveCard(s, 'n-rifornimenti');
    playCard(s, rif);
    expect(s.players[0].hand.length).toBe(before + 2); // +1 data in mano, -1 giocata, +2 pescate
  });
});

describe('movimento e combattimento', () => {
  function setupDuel(): GameState {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 3, 6, 0);
    giveLand(s, 3, 5, 1);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    // creatura nemica piazzata a mano
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-recluta', owner: 1, atk: 2, hp: 1, maxHp: 1,
      keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    return s;
  }

  it('niente movimento/attacco nel turno di evocazione senza Scatto', () => {
    const s = setupDuel();
    expect(moveTargets(s, 3, 7)).toHaveLength(0);
    expect(attackTargets(s, 3, 7)).toHaveLength(0);
    endTurn(s);
    endTurn(s);
    expect(moveTargets(s, 3, 7).length).toBeGreaterThan(0);
  });

  it('Scatto può agire subito; movimento su terra libera', () => {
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

  it('danno reciproco simultaneo e morte', () => {
    const s = setupDuel();
    endTurn(s);
    endTurn(s);
    moveCreature(s, { col: 3, row: 7 }, { col: 3, row: 6 });
    attack(s, { col: 3, row: 6 }, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant).toBeNull(); // recluta 1 hp morta
    expect(cellAt(s, 3, 6).occupant?.hp).toBe(2); // bruto 4 - 2 contrattacco
  });

  it('attacco al dio adiacente e vittoria', () => {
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

  it('Provocazione costringe ad attaccare lei', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const cav = giveCard(s, 'n-cavaliere');
    playCard(s, cav, { col: 3, row: 7 });
    cellAt(s, 3, 6).land = 'neutra';
    cellAt(s, 3, 6).landOwner = 1;
    cellAt(s, 3, 6).occupant = {
      uid: s.nextUid++, defId: 'n-guardiano', owner: 1, atk: 1, hp: 4, maxHp: 4,
      keywords: ['provocazione'], movesLeft: 0, attacksLeft: 0, shieldUp: false,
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

  it('Distanza attacca da lontano senza contrattacco; Scudo annulla il primo danno', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const arc = giveCard(s, 'n-arciere');
    playCard(s, arc, { col: 3, row: 7 });
    cellAt(s, 3, 5).land = 'neutra';
    cellAt(s, 3, 5).landOwner = 1;
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'd-golem', owner: 1, atk: 3, hp: 6, maxHp: 6,
      keywords: ['scudo'], movesLeft: 0, attacksLeft: 0, shieldUp: true,
    };
    endTurn(s);
    endTurn(s);
    attack(s, { col: 3, row: 7 }, { col: 3, row: 5 });
    expect(cellAt(s, 3, 5).occupant?.hp).toBe(6); // scudo
    expect(cellAt(s, 3, 7).occupant?.hp).toBe(3); // niente contrattacco
  });
});

describe('pozzi', () => {
  it('creatura adiacente a un pozzo raccoglie a fine turno, una volta per pozzo', () => {
    const s = newGame();
    // pozzo in (0,6): celle adiacenti (0,7) e (1,6)/(1,7) a seconda della parità
    giveLand(s, 0, 7, 0);
    giveLand(s, 1, 7, 0);
    const a = giveCard(s, 'n-recluta');
    playCard(s, a, { col: 0, row: 7 });
    const b = giveCard(s, 'n-recluta');
    playCard(s, b, { col: 1, row: 7 });
    expect(harvestAmount(s, 0)).toBe(1);
    const before = s.players[0].faeria;
    endTurn(s);
    expect(s.players[0].faeria).toBe(before + 1); // max 1 per pozzo anche con 2 creature
    const harvestLogs = s.log.filter((e) => e.key === 'log.harvestWell');
    expect(harvestLogs).toHaveLength(1);
    expect(harvestLogs[0].params).toMatchObject({ player: 'Luca', col: 0, row: 6 });
  });

  it('elisir: pozzo carico raccolto, ricarica a inizio turno successivo, nuova raccolta', () => {
    const s = newGame();
    giveLand(s, 0, 7, 0);
    const a = giveCard(s, 'n-recluta');
    playCard(s, a, { col: 0, row: 7 }); // adiacente al pozzo (0,6)
    expect(wellCharged(s, 0, 6)).toBe(true);
    const before = s.players[0].faeria;
    endTurn(s); // raccoglie, poi inizia il turno di Anna: ricarica
    expect(s.players[0].faeria).toBe(before + 1);
    expect(s.log.some((e) => e.key === 'log.wellsRecharged')).toBe(true);
    expect(wellCharged(s, 0, 6)).toBe(true);
    // Anna mette una creatura adiacente allo stesso pozzo e raccoglie a sua volta.
    giveLand(s, 1, 6, 1);
    const b = giveCard(s, 'n-recluta');
    playCard(s, b, { col: 1, row: 6 });
    expect(harvestAmount(s, 1)).toBe(1);
    const annaBefore = s.players[1].faeria;
    endTurn(s);
    expect(s.players[1].faeria).toBe(annaBefore + 1);
  });

  it('elisir: pozzo scarico non dà energia; la carica resta se nessuno è adiacente', () => {
    const s = newGame();
    // Nessuna creatura adiacente: le cariche restano, niente raccolta.
    expect(s.wells.every((w) => w.charged)).toBe(true);
    endTurn(s);
    expect(s.wells.every((w) => w.charged)).toBe(true);
    expect(s.log.some((e) => e.key === 'log.harvestWell')).toBe(false);
    endTurn(s); // torna Luca
    giveLand(s, 0, 7, 0);
    const a = giveCard(s, 'n-recluta');
    playCard(s, a, { col: 0, row: 7 });
    // Pozzo scarico a mano: niente energia a fine turno.
    s.wells.find((w) => w.col === 0 && w.row === 6)!.charged = false;
    expect(harvestAmount(s, 0)).toBe(0);
    const before = s.players[0].faeria;
    endTurn(s);
    expect(s.players[0].faeria).toBe(before);
    // ...ma a inizio del turno successivo si è ricaricato.
    expect(wellCharged(s, 0, 6)).toBe(true);
    expect(s.log.some((e) => e.key === 'log.wellsRecharged')).toBe(true);
  });
});

describe('espansione: Ultimo Respiro', () => {
  /** Creatura piazzata a mano (come nei test di combattimento esistenti). */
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

  it('morte in combattimento: Alchimista pesca 1', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-alchimista');
    playCard(s, uid, { col: 3, row: 7 });
    placeManual(s, 3, 6, 'n-bruto', 1, 3, 4);
    endTurn(s);
    endTurn(s);
    const handBefore = s.players[0].hand.length;
    attack(s, { col: 3, row: 7 }, { col: 3, row: 6 }); // contrattacco 3: muore
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 6).occupant?.hp).toBe(2);
    expect(s.players[0].hand.length).toBe(handBefore + 1);
    expect(s.log.some((e) => e.key === 'log.lastBreath' && e.params?.card === 'n-alchimista')).toBe(true);
  });

  it('morte da danni ad area con catena: Salamandra uccide Alchimista che pesca', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    const uid = giveCard(s, 'n-alchimista');
    playCard(s, uid, { col: 3, row: 7 });
    cellAt(s, 3, 7).occupant!.hp = 1; // ferito: il danno della Salamandra lo uccide
    placeManual(s, 3, 5, 'f-salamandra', 1, 3, 2);
    giveLand(s, 2, 7, 0, 'fuoco');
    giveLand(s, 4, 7, 0, 'fuoco');
    const handBefore = s.players[0].hand.length;
    const scintille = giveCard(s, 'f-scintille'); // 2 danni ai nemici: Salamandra muore
    playCard(s, scintille);
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toBeNull(); // ucciso dall'Ultimo Respiro
    expect(s.players[0].hand.length).toBe(handBefore + 1); // -1 scintille giocata? no: data in mano, giocata, +1 pesca
    const breaths = s.log.filter((e) => e.key === 'log.lastBreath').map((e) => e.params?.card);
    expect(breaths).toEqual(['f-salamandra', 'n-alchimista']);
  });

  it('morti simultanee ad area: ordine deterministico di plancia (riga per riga)', () => {
    const s = newGame();
    placeManual(s, 3, 7, 'n-alchimista', 0, 2, 3);
    placeManual(s, 3, 5, 'd-custode', 1, 2, 3); // riga 5: muore per primo nell'ordine
    giveLand(s, 2, 7, 0, 'deserto');
    giveLand(s, 4, 7, 0, 'deserto');
    const enemyHand = s.players[1].hand.length;
    const ownHand = s.players[0].hand.length;
    const tempesta = giveCard(s, 'd-tempesta'); // 3 danni a tutti
    playCard(s, tempesta);
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(s.players[1].hand.length).toBe(enemyHand + 2); // Custode: pesca 2
    expect(s.players[0].hand.length).toBe(ownHand + 1); // Alchimista: pesca 1 (tempesta data e giocata)
    const breaths = s.log.filter((e) => e.key === 'log.lastBreath').map((e) => e.params?.card);
    expect(breaths).toEqual(['d-custode', 'n-alchimista']);
  });

  it('Fenice Antica rinasce Fenice Giovane sulla sua casella', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    giveLand(s, 2, 7, 0, 'fuoco');
    giveLand(s, 4, 7, 0, 'fuoco');
    const uid = giveCard(s, 'f-fenice-antica');
    playCard(s, uid, { col: 3, row: 7 });
    placeManual(s, 3, 5, 'n-recluta', 1, 2, 1);
    cellAt(s, 3, 7).occupant!.hp = 3;
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 7 }); // la uccide
    expect(cellAt(s, 3, 7).occupant?.defId).toBe('f-fenice');
    expect(cellAt(s, 3, 5).occupant).toBeNull(); // evocazione Fenice: 1 danno ai nemici
    expect(s.log.some((e) => e.key === 'log.tokenSummon' && e.params?.card === 'f-fenice')).toBe(true);
  });

  it('Fenice Antica su terra nemica: rinascita su terra propria adiacente, o nulla', () => {
    const s = newGame();
    giveLand(s, 2, 7, 0, 'fuoco');
    placeManual(s, 3, 7, 'f-fenice-antica', 0, 6, 3); // terra di Anna (owner 1)
    cellAt(s, 3, 7).landOwner = 1;
    giveLand(s, 3, 6, 0); // terra propria libera adiacente
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 3, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 6).occupant?.defId).toBe('f-fenice');

    const s2 = newGame();
    giveLand(s2, 0, 7, 0, 'fuoco'); // requisito eruzione, non adiacente
    placeManual(s2, 3, 7, 'f-fenice-antica', 0, 6, 3);
    cellAt(s2, 3, 7).landOwner = 1; // nessuna terra propria adiacente libera
    const eruzione2 = giveCard(s2, 'f-eruzione');
    playCard(s2, eruzione2, { col: 3, row: 7 });
    expect(s2.cells.every((c) => c.occupant?.defId !== 'f-fenice')).toBe(true);
  });
});

describe('espansione: evocazioni ed eventi nuovi', () => {
  it('Madre della Foresta evoca 2 Cuccioli su terre proprie adiacenti', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'natura');
    giveLand(s, 2, 7, 0, 'natura');
    giveLand(s, 4, 7, 0, 'natura');
    giveLand(s, 4, 6, 0); // adiacente a (3,7): neighbors row dispari -> (4,7),(4,6),(3,6)...
    giveLand(s, 3, 6, 0);
    const uid = giveCard(s, 'v-madre-foresta');
    playCard(s, uid, { col: 3, row: 7 });
    const cubs = s.cells.filter((c) => c.occupant?.defId === 'v-orso');
    expect(cubs).toHaveLength(2);
    expect(cubs.every((c) => c.occupant!.owner === 0)).toBe(true);
    // Con una sola terra adiacente libera ne evoca uno solo.
    const s2 = newGame();
    giveLand(s2, 3, 7, 0, 'natura');
    giveLand(s2, 0, 7, 0, 'natura'); // requisiti, non adiacenti
    giveLand(s2, 1, 7, 0, 'natura');
    giveLand(s2, 4, 6, 0); // unica terra propria libera adiacente
    const uid2 = giveCard(s2, 'v-madre-foresta');
    playCard(s2, uid2, { col: 3, row: 7 });
    expect(s2.cells.filter((c) => c.occupant?.defId === 'v-orso')).toHaveLength(1);
  });

  it('Cacciatore colpisce il più attacco (pareggio: ordine di plancia); Piromante ferisce il dio', () => {
    const s = newGame();
    const mk = (col: number, row: number, atk: number, hp: number) => {
      giveLand(s, col, row, 1);
      cellAt(s, col, row).occupant = {
        uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk, hp, maxHp: hp,
        keywords: [], movesLeft: 0, attacksLeft: 0, shieldUp: false,
      };
    };
    mk(3, 6, 5, 10);
    mk(3, 5, 5, 10); // stesso attacco, riga prima: bersaglio deterministico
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

  it('Regina potenzia le altre, Ginn pesca 2', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const queen = giveCard(s, 'n-regina');
    playCard(s, queen, { col: 2, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ atk: 4, hp: 5, maxHp: 5 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ atk: 4, hp: 6 }); // non se stessa
    giveLand(s, 4, 7, 0, 'deserto');
    giveLand(s, 5, 7, 0, 'deserto');
    giveLand(s, 4, 6, 0);
    const handBefore = s.players[0].hand.length;
    const djinn = giveCard(s, 'd-ginn');
    playCard(s, djinn, { col: 4, row: 6 });
    expect(s.players[0].hand.length).toBe(handBefore + 2);
  });

  it('rimbalzo: creatura nemica torna in mano perdendo i potenziamenti', () => {
    const s = newGame();
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-bruto', owner: 1, atk: 9, hp: 9, maxHp: 9,
      keywords: ['scudo'], movesLeft: 1, attacksLeft: 1, shieldUp: true,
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

  it('rimbalzo con mano piena: la creatura resta in campo; bersagli invalidi rifiutati', () => {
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
    expect(cellAt(s, 3, 5).occupant?.defId).toBe('n-bruto'); // resta in campo
    expect(s.log.some((e) => e.key === 'log.bounceHandFull')).toBe(true);
    // Bersaglio proprio o struttura nemica: rifiutati.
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

  it('Miraggio dà Scudo e +1/+1; Semi Magici +1/+3 e pesca; Lama di Brace danno+pesca', () => {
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
    expect(occ.keywords).toContain('scudo');
    expect(s.log.some((e) => e.key === 'log.shieldGranted')).toBe(true);
    // Lo scudo concesso annulla il primo danno.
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
    expect(() => playCard(s, blade2, { col: 3, row: 0 })).toThrow(LocalizedError); // solo creature
  });
});

describe('espansione: aura vita e strutture', () => {
  it('Bardo: +0/+1 alle altre, anche evocate dopo; rimozione non uccide i feriti', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0);
    giveLand(s, 2, 7, 0);
    giveLand(s, 4, 7, 0);
    const bruto = giveCard(s, 'n-bruto');
    playCard(s, bruto, { col: 3, row: 7 });
    const bard = giveCard(s, 'n-bardo');
    playCard(s, bard, { col: 2, row: 7 });
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ hp: 5, maxHp: 5 });
    expect(cellAt(s, 2, 7).occupant).toMatchObject({ hp: 3, maxHp: 3 }); // non se stesso
    expect(auraHpBonus(s, cellAt(s, 3, 7).occupant!)).toBe(1);
    const recruit = giveCard(s, 'n-recluta');
    playCard(s, recruit, { col: 4, row: 7 });
    expect(cellAt(s, 4, 7).occupant).toMatchObject({ hp: 2, maxHp: 2 }); // aura subito
    // Bruto ferito a 1: uccidendo il Bardo resta a 1 (non muore), max torna 4.
    cellAt(s, 3, 7).occupant!.hp = 1;
    giveLand(s, 5, 7, 0, 'fuoco');
    const eruzione = giveCard(s, 'f-eruzione');
    playCard(s, eruzione, { col: 2, row: 7 });
    expect(cellAt(s, 2, 7).occupant).toBeNull();
    expect(cellAt(s, 3, 7).occupant).toMatchObject({ hp: 1, maxHp: 4 });
    expect(cellAt(s, 4, 7).occupant).toMatchObject({ hp: 1, maxHp: 1 });
  });

  it('due Bardi si sommano e si potenziano a vicenda', () => {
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

  it('Vulcano Vivo e Obelisco a inizio turno, con Ultimo Respiro innescato', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'fuoco');
    giveLand(s, 2, 7, 0, 'fuoco');
    const volcano = giveCard(s, 'f-vulcano-vivo');
    playCard(s, volcano, { col: 3, row: 7 });
    giveLand(s, 3, 5, 1);
    cellAt(s, 3, 5).occupant = {
      uid: s.nextUid++, defId: 'n-alchimista', owner: 1, atk: 2, hp: 1, maxHp: 3,
      keywords: ['ultimo-respiro'], movesLeft: 0, attacksLeft: 0, shieldUp: false,
    };
    const enemyHand = s.players[1].hand.length;
    endTurn(s); // turno Anna: il vulcano è di Luca, non si attiva
    expect(cellAt(s, 3, 5).occupant).not.toBeNull();
    endTurn(s); // inizio turno Luca: 1 danno ai nemici, Alchimista muore e pesca
    expect(cellAt(s, 3, 5).occupant).toBeNull();
    expect(s.players[1].hand.length).toBe(enemyHand + 2); // pesca di turno + Ultimo Respiro

    const s2 = newGame();
    giveLand(s2, 3, 7, 0, 'deserto');
    giveLand(s2, 2, 7, 0, 'deserto');
    const obelisk = giveCard(s2, 'd-obelisco');
    playCard(s2, obelisk, { col: 3, row: 7 });
    expect(cellAt(s2, 3, 7).occupant?.keywords).toContain('provocazione');
    endTurn(s2);
    expect(s2.players[1].hp).toBe(20);
    endTurn(s2);
    expect(s2.players[1].hp).toBe(19);
  });

  it('Fontana di Luna: +1 energia e cura dio 1 a inizio turno', () => {
    const s = newGame();
    giveLand(s, 3, 7, 0, 'acqua');
    s.players[0].hp = 10;
    const fountain = giveCard(s, 'a-fontana');
    playCard(s, fountain, { col: 3, row: 7 });
    s.players[0].faeria = 0;
    endTurn(s);
    endTurn(s); // inizio turno Luca: +3 turno, +1 fontana, cura 1
    expect(s.players[0].faeria).toBe(4);
    expect(s.players[0].hp).toBe(11);
  });
});

describe('espansione: altri Ultimi Respiri e rimbalzo aura', () => {
  it('Sirena cura il dio, Sciacallo dà energia, Cervo potenzia le altre', () => {
    const s = newGame();
    s.players[0].hp = 10;
    giveLand(s, 3, 7, 0, 'acqua');
    giveLand(s, 2, 7, 0);
    playCard(s, giveCard(s, 'a-sirena'), { col: 3, row: 7 });
    playCard(s, giveCard(s, 'n-bruto'), { col: 2, row: 7 });
    cellAt(s, 3, 7).occupant!.hp = 1;
    giveLand(s, 4, 7, 0, 'fuoco');
    playCard(s, giveCard(s, 'f-eruzione'), { col: 3, row: 7 });
    expect(s.players[0].hp).toBe(13);

    giveLand(s, 4, 6, 0, 'deserto');
    playCard(s, giveCard(s, 'd-sciacallo'), { col: 4, row: 6 });
    cellAt(s, 4, 6).occupant!.hp = 1;
    s.players[0].faeria = 5;
    playCard(s, giveCard(s, 'f-eruzione', 5), { col: 4, row: 6 });
    expect(s.players[0].faeria).toBe(2); // 5 - 4 eruzione + 1 Ultimo Respiro
  });

  it('Cervo Fiorito: alla morte le altre creature +1/+1', () => {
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

  it('rimbalzare il Bardo rimuove l’aura senza uccidere i feriti', () => {
    const s = newGame();
    // Bardo e Bruto di Anna, Bruto ferito a 1 con aura attiva.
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
