import { beforeEach, describe, expect, it } from 'vitest';
import { takeAiTurn } from '../src/ai';
import { playSfx } from '../src/audio';
import { CARD_BY_ID, CARDS } from '../src/cards';
import {
  DECK_SIZE,
  MAX_COPIES,
  deckStats,
  exportDeckCode,
  filterCards,
  importDeckCode,
  maxCopiesOf,
  presetDecks,
  rarityOf,
  sortCards,
  validateDeck,
  type SavedDeck,
} from '../src/decks';
import { createGame } from '../src/engine';
import { LocalizedError, cardName, formatError, formatMessage, setLang } from '../src/i18n';
import {
  __resetStorageForTests,
  deleteDeck,
  loadDecks,
  loadSettings,
  loadStats,
  recordMatch,
  saveDecks,
  saveSettings,
  upsertDeck,
} from '../src/storage';

const preset = (element: SavedDeck['element']): SavedDeck =>
  presetDecks().find((deck) => deck.element === element)!;

const customDeck = (overrides: Partial<SavedDeck> = {}): SavedDeck => ({
  id: 'mazzo-test',
  name: 'Mazzo di prova',
  element: 'fuoco',
  cards: [...preset('fuoco').cards],
  updatedAt: 1000,
  ...overrides,
});

beforeEach(() => {
  __resetStorageForTests();
  setLang('it'); // le asserzioni sui messaggi qui sotto sono in italiano
});

/** Errori di validazione resi nella lingua corrente. */
const errorText = (errors: ReturnType<typeof validateDeck>['errors']): string =>
  errors.map(formatMessage).join(' ');

describe('validateDeck', () => {
  it('accetta i 4 mazzi pre-costruiti', () => {
    for (const deck of presetDecks()) {
      expect(deck.cards).toHaveLength(DECK_SIZE);
      expect(validateDeck(deck)).toEqual({ ok: true, errors: [] });
    }
  });

  it('rifiuta una dimensione diversa da 28', () => {
    const tooFew = validateDeck({ element: 'fuoco', cards: preset('fuoco').cards.slice(0, 27) });
    expect(tooFew.ok).toBe(false);
    expect(errorText(tooFew.errors)).toMatch(/27 carte.*28/);

    const tooMany = validateDeck({
      element: 'fuoco',
      cards: [...preset('fuoco').cards, 'n-recluta'],
    });
    expect(tooMany.ok).toBe(false);
    expect(errorText(tooMany.errors)).toMatch(/29 carte.*28/);
  });

  it(`rifiuta più di ${MAX_COPIES} copie della stessa carta`, () => {
    const cards = [...preset('fuoco').cards];
    // Porta n-recluta a 4 copie sostituendo altre carte neutre/elementali.
    let replaced = 0;
    for (let i = 0; i < cards.length && replaced < 2; i++) {
      if (cards[i] !== 'n-recluta') {
        cards[i] = 'n-recluta';
        replaced++;
      }
    }
    expect(cards.filter((id) => id === 'n-recluta')).toHaveLength(4);
    const result = validateDeck({ element: 'fuoco', cards });
    expect(result.ok).toBe(false);
    expect(errorText(result.errors)).toMatch(/Troppe copie di Recluta Errante/);
  });

  it("rifiuta carte di un altro elemento", () => {
    const cards = [...preset('fuoco').cards];
    cards[0] = 'a-ondina'; // carta Acqua in un mazzo Fuoco
    const result = validateDeck({ element: 'fuoco', cards });
    expect(result.ok).toBe(false);
    expect(errorText(result.errors)).toMatch(/Ondina.*Acqua.*Fuoco/);
  });

  it('leggendaria: al massimo 1 copia, 2 copie rifiutate con errore dedicato', () => {
    expect(maxCopiesOf(CARD_BY_ID['n-regina'])).toBe(1);
    expect(maxCopiesOf(CARD_BY_ID['n-recluta'])).toBe(MAX_COPIES);
    // Il preset Deserto contiene 1 Regina ed è valido.
    expect(preset('deserto').cards.filter((id) => id === 'n-regina')).toHaveLength(1);
    expect(validateDeck(preset('deserto')).ok).toBe(true);
    const cards = [...preset('deserto').cards];
    cards[cards.indexOf('n-colosso')] = 'n-regina'; // seconda copia
    const result = validateDeck({ element: 'deserto', cards });
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.key)).toContain('deckErr.legendaryCopies');
    expect(errorText(result.errors)).toMatch(/Regina delle Isole è leggendaria.*massimo è 1/);
    // Anche una leggendaria elementale: 2 Kraken in un mazzo Acqua.
    const water = [...preset('acqua').cards];
    water[water.indexOf('a-leviatano')] = 'a-kraken';
    expect(validateDeck({ element: 'acqua', cards: water }).ok).toBe(false);
  });

  it('rifiuta carte inesistenti', () => {
    const cards = [...preset('acqua').cards];
    cards[0] = 'carta-che-non-esiste';
    const result = validateDeck({ element: 'acqua', cards });
    expect(result.ok).toBe(false);
    expect(errorText(result.errors)).toMatch(/Carta sconosciuta: "carta-che-non-esiste"/);
  });
});

describe('codice mazzo', () => {
  it('export/import roundtrip, anche con accenti ed emoji nel nome', () => {
    const deck = customDeck({ name: 'Fiamme àèî 🔥' });
    const code = exportDeckCode(deck);
    expect(code.startsWith('TV1.')).toBe(true);

    const imported = importDeckCode(code);
    expect(imported.name).toBe(deck.name);
    expect(imported.element).toBe(deck.element);
    expect(imported.cards).toEqual(deck.cards);
    expect(imported.id).not.toBe(deck.id);
    expect(validateDeck(imported).ok).toBe(true);
  });

  it('rifiuta codici malformati con errore localizzato', () => {
    const grab = (code: string): unknown => {
      try {
        importDeckCode(code);
      } catch (err) {
        return err;
      }
      throw new Error('doveva lanciare');
    };
    expect(grab('')).toBeInstanceOf(LocalizedError);
    expect(formatError(grab(''))).toMatch(/Codice mazzo non valido/);
    expect(formatError(grab('XX1.abc'))).toMatch(/deve iniziare con "TV1\."/);
    expect(formatError(grab('TV1.!!!'))).toMatch(/Codice mazzo non valido/);
    expect(formatError(grab('TV1.aGVsbG8'))).toMatch(/Codice mazzo non valido/); // "hello", non JSON mazzo
  });

  it('rifiuta un codice che contiene un mazzo illegale', () => {
    const illegal = customDeck({ cards: preset('fuoco').cards.slice(0, 10) });
    let caught: unknown;
    try {
      importDeckCode(exportDeckCode(illegal));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LocalizedError);
    expect(formatError(caught)).toMatch(/Codice mazzo non valido.*28/);
  });
});

describe('deckStats', () => {
  it('calcola curva, ripartizioni e costo medio', () => {
    const stats = deckStats(['n-recluta', 'f-golem', 'n-colosso', 'f-eruzione']);
    // costi 1, 5, 6, 4
    expect(stats.total).toBe(4);
    expect(stats.curve).toHaveLength(8);
    expect(stats.curve[1]).toBe(1);
    expect(stats.curve[4]).toBe(1);
    expect(stats.curve[5]).toBe(1);
    expect(stats.curve[6]).toBe(1);
    expect(stats.curve.reduce((a, b) => a + b, 0)).toBe(4);
    expect(stats.avgCost).toBeCloseTo(4);
    expect(stats.byElement).toMatchObject({ neutra: 2, fuoco: 2, acqua: 0 });
    expect(stats.byType).toEqual({ creatura: 3, evento: 1, struttura: 0 });
  });

  it('la curva di un preset somma a 28', () => {
    const stats = deckStats(preset('deserto').cards);
    expect(stats.total).toBe(28);
    expect(stats.curve.reduce((a, b) => a + b, 0)).toBe(28);
    expect(stats.avgCost).toBeGreaterThan(0);
  });
});

describe('collezione: filterCards / sortCards / rarityOf', () => {
  it('filtra per testo, elemento, tipo, costo e parola chiave', () => {
    expect(filterCards({ query: 'falco' }).map((c) => c.id)).toEqual(['n-falco']);
    expect(filterCards({ query: 'FALCO' })).toHaveLength(1);

    const fireEvents = filterCards({ element: 'fuoco', type: 'evento' });
    expect(fireEvents.map((c) => c.id).sort()).toEqual(['f-eruzione', 'f-lama-brace', 'f-scintille']);

    const legendaries = filterCards({ legendary: true });
    expect(legendaries.map((c) => c.id).sort()).toEqual([
      'a-kraken',
      'd-ginn',
      'f-fenice-antica',
      'n-regina',
      'v-madre-foresta',
    ]);
    expect(filterCards({ keyword: 'ultimo-respiro' }).every((c) => c.onDeath)).toBe(true);

    expect(filterCards({ maxCost: 1 }).every((c) => c.cost <= 1)).toBe(true);
    expect(filterCards({ maxCost: 1 }).length).toBeGreaterThan(0);

    const flying = filterCards({ keyword: 'volo' });
    expect(flying.length).toBeGreaterThan(0);
    expect(flying.every((c) => c.keywords.includes('volo'))).toBe(true);

    expect(filterCards()).toHaveLength(CARDS.length);
    expect(filterCards({ query: 'inesistente-xyz' })).toEqual([]);
  });

  it('ordina senza modificare l’elenco originale', () => {
    const original = [...CARDS];
    const byCost = sortCards(CARDS, 'costo');
    for (let i = 1; i < byCost.length; i++) {
      expect(byCost[i].cost).toBeGreaterThanOrEqual(byCost[i - 1].cost);
    }
    expect(CARDS).toEqual(original);

    const byAtk = sortCards(CARDS, 'attacco');
    expect(byAtk[0].atk).toBe(Math.max(...CARDS.map((c) => c.atk)));

    const byHp = sortCards(CARDS, 'vita');
    expect(byHp[0].hp).toBe(Math.max(...CARDS.map((c) => c.hp)));

    const byName = sortCards(CARDS, 'nome');
    expect(byName.map((c) => cardName(c))).toEqual(
      [...CARDS.map((c) => cardName(c))].sort((a, b) => a.localeCompare(b, 'it-IT')),
    );
  });

  it('rarityOf è deterministica e coerente con costo/requisito', () => {
    expect(rarityOf(CARD_BY_ID['n-recluta'])).toBe('comune');
    expect(rarityOf(CARD_BY_ID['n-cavaliere'])).toBe('rara');
    expect(rarityOf(CARD_BY_ID['n-colosso'])).toBe('epica');
    expect(rarityOf(CARD_BY_ID['f-golem'])).toBe('epica');
    expect(rarityOf(CARD_BY_ID['n-regina'])).toBe('leggendaria');
    for (const card of CARDS) {
      expect(['comune', 'rara', 'epica', 'leggendaria']).toContain(rarityOf(card));
      expect(rarityOf(card)).toBe(rarityOf(card));
    }
  });
});

describe('presetDecks', () => {
  it('restituisce i 4 preset con id e nomi attesi', () => {
    const presets = presetDecks();
    expect(presets.map((d) => d.id)).toEqual([
      'preset-fuoco',
      'preset-acqua',
      'preset-natura',
      'preset-deserto',
    ]);
    expect(presets.map((d) => d.name)).toEqual([
      'Mazzo Fuoco',
      'Mazzo Acqua',
      'Mazzo Natura',
      'Mazzo Deserto',
    ]);
  });
});

describe('storage: mazzi', () => {
  it('CRUD con fallback in memoria (ambiente Node senza localStorage)', () => {
    expect(loadDecks()).toEqual([]);

    upsertDeck(customDeck());
    expect(loadDecks()).toHaveLength(1);
    expect(loadDecks()[0]).toMatchObject({ id: 'mazzo-test', name: 'Mazzo di prova' });

    // Aggiornamento dello stesso id: niente duplicati.
    upsertDeck(customDeck({ name: 'Nome nuovo', updatedAt: 2000 }));
    expect(loadDecks()).toHaveLength(1);
    expect(loadDecks()[0].name).toBe('Nome nuovo');

    upsertDeck(customDeck({ id: 'altro-mazzo', updatedAt: 3000 }));
    expect(loadDecks().map((d) => d.id)).toEqual(['altro-mazzo', 'mazzo-test']); // più recente prima

    deleteDeck('mazzo-test');
    expect(loadDecks().map((d) => d.id)).toEqual(['altro-mazzo']);
  });

  it('i preset non vengono mai salvati', () => {
    upsertDeck(preset('fuoco'));
    expect(loadDecks()).toEqual([]);

    saveDecks([...presetDecks(), customDeck()]);
    expect(loadDecks().map((d) => d.id)).toEqual(['mazzo-test']);
  });
});

describe('storage: impostazioni', () => {
  it('default, aggiornamento parziale e persistenza', () => {
    expect(loadSettings()).toEqual({
      language: 'it', // impostata dal beforeEach via setLang
      quality: 'media',
      animations: true,
      audio: true,
      tutorialDone: false,
    });

    const updated = saveSettings({ quality: 'alta', tutorialDone: true });
    expect(updated).toEqual({
      language: 'it',
      quality: 'alta',
      animations: true,
      audio: true,
      tutorialDone: true,
    });
    expect(loadSettings()).toEqual(updated);

    saveSettings({ audio: false });
    expect(loadSettings()).toMatchObject({ quality: 'alta', audio: false, tutorialDone: true });
  });
});

describe('storage: statistiche partite', () => {
  it('vs AI: conta vittorie/sconfitte e solo il lato umano in byElement', () => {
    recordMatch({
      at: 1,
      mode: 'ai',
      winnerName: 'Luca',
      elements: ['fuoco', 'acqua'],
      turns: 24,
      vsAiWon: true,
    });
    const stats = recordMatch({
      at: 2,
      mode: 'ai',
      winnerName: 'AI',
      elements: ['fuoco', 'natura'],
      turns: 30,
      vsAiWon: false,
    });

    expect(stats.total).toBe(2);
    expect(stats.aiWins).toBe(1);
    expect(stats.aiLosses).toBe(1);
    expect(stats.byElement.fuoco).toEqual({ played: 2, won: 1 });
    expect(stats.byElement.acqua).toEqual({ played: 0, won: 0 }); // lato AI non contato
    expect(stats.recent.map((r) => r.at)).toEqual([2, 1]); // più recente prima
    expect(loadStats()).toEqual(stats);
  });

  it('2 giocatori: contano entrambi i lati, vittoria a winnerElement', () => {
    const stats = recordMatch({
      at: 1,
      mode: '2p',
      winnerName: 'Giocatore 2',
      elements: ['natura', 'deserto'],
      turns: 28,
      winnerElement: 'deserto',
    });
    expect(stats.total).toBe(1);
    expect(stats.aiWins).toBe(0);
    expect(stats.byElement.natura).toEqual({ played: 1, won: 0 });
    expect(stats.byElement.deserto).toEqual({ played: 1, won: 1 });
  });

  it('recent è limitato a 20 ma i totali restano completi', () => {
    for (let i = 0; i < 25; i++) {
      recordMatch({
        at: i,
        mode: 'ai',
        winnerName: 'Luca',
        elements: ['acqua', 'fuoco'],
        turns: 20,
        vsAiWon: true,
      });
    }
    const stats = loadStats();
    expect(stats.total).toBe(25);
    expect(stats.aiWins).toBe(25);
    expect(stats.byElement.acqua).toEqual({ played: 25, won: 25 });
    expect(stats.recent).toHaveLength(20);
    expect(stats.recent[0].at).toBe(24);
  });
});

describe('audio', () => {
  it('playSfx è un no-op sicuro senza WebAudio o con audio disattivato', () => {
    expect(() => playSfx('click', false)).not.toThrow();
    expect(() => playSfx('vittoria', true)).not.toThrow(); // Node: nessuna API audio
  });
});

describe('partita con mazzo personalizzato', () => {
  it('AI vs AI con un mazzo personalizzato valido arriva a un vincitore', () => {
    // Mazzo Fuoco aggressivo costruito a mano, diverso dal preset.
    const cards = [
      ...Array(3).fill('f-imp'),
      ...Array(3).fill('f-lanciere'),
      ...Array(2).fill('f-draghetto'),
      ...Array(2).fill('f-fenice'),
      ...Array(2).fill('f-golem'),
      ...Array(2).fill('f-eruzione'),
      'f-scintille',
      'f-forgia',
      ...Array(3).fill('n-recluta'),
      ...Array(2).fill('n-falco'),
      ...Array(2).fill('n-bruto'),
      ...Array(2).fill('n-cavaliere'),
      'n-saggia',
      'n-mercato',
      'n-allenamento',
    ] as string[];
    const deck = customDeck({ name: 'Fiamme su misura', cards });
    expect(cards).toHaveLength(DECK_SIZE);
    expect(validateDeck(deck)).toEqual({ ok: true, errors: [] });

    const state = createGame(
      [
        { name: 'AI personalizzata', element: deck.element, deck: deck.cards },
        { name: 'AI preset', element: 'acqua', deck: preset('acqua').cards },
      ],
      4242,
    );
    let guard = 0;
    while (state.winner === null && guard < 200) {
      takeAiTurn(state, 'normale');
      guard++;
    }
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(120);
  });
});
