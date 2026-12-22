import { beforeEach, describe, expect, it } from 'vitest';
import { takeAiTurn } from '../src/model/ai';
import { nextTrack, playSfx } from '../src/audio';
import { CARD_BY_ID, CARDS } from '../src/model/cards';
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
import { createGame } from '../src/model/engine';
import { LocalizedError, cardName, formatError, formatMessage, presetGuide, setLang } from '../src/i18n';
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
  setLang('it'); // the message assertions below are in Italian
});

/** Validation errors rendered in the current language. */
const errorText = (errors: ReturnType<typeof validateDeck>['errors']): string =>
  errors.map(formatMessage).join(' ');

describe('validateDeck', () => {
  it('accepts the prebuilt decks', () => {
    for (const deck of presetDecks()) {
      expect(deck.cards).toHaveLength(DECK_SIZE);
      expect(validateDeck(deck)).toEqual({ ok: true, errors: [] });
    }
  });

  it('rejects a size other than 28', () => {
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

  it(`rejects more than ${MAX_COPIES} copies of the same card`, () => {
    const cards = [...preset('fuoco').cards];
    // Brings n-recluta to 4 copies by replacing other neutral/elemental cards.
    let replaced = 0;
    for (let i = 0; i < cards.length && replaced < 4; i++) {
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

  it("rejects cards of another element", () => {
    const cards = [...preset('fuoco').cards];
    cards[0] = 'a-ondina'; // Water card in a Fire deck
    const result = validateDeck({ element: 'fuoco', cards });
    expect(result.ok).toBe(false);
    expect(errorText(result.errors)).toMatch(/Ondina.*Acqua.*Fuoco/);
  });

  it('legendary: at most 1 copy, 2 copies rejected with a dedicated error', () => {
    expect(maxCopiesOf(CARD_BY_ID['n-regina'])).toBe(1);
    expect(maxCopiesOf(CARD_BY_ID['n-recluta'])).toBe(MAX_COPIES);
    // The second Desert preset contains 1 Regina and is valid.
    const siege = presetDecks().find((d) => d.id === 'preset-deserto-2')!;
    expect(siege.cards.filter((id) => id === 'n-regina')).toHaveLength(1);
    expect(validateDeck(siege).ok).toBe(true);
    const cards = [...siege.cards];
    cards[cards.indexOf('n-bruto')] = 'n-regina'; // second copy
    const result = validateDeck({ element: 'deserto', cards });
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.key)).toContain('deckErr.legendaryCopies');
    expect(errorText(result.errors)).toMatch(/Regina delle Isole è leggendaria.*massimo è 1/);
    // An elemental legendary too: 2 Krakens in a Water deck.
    const water = [...presetDecks().find((d) => d.id === 'preset-acqua-2')!.cards];
    water[water.indexOf('a-leviatano')] = 'a-kraken';
    expect(validateDeck({ element: 'acqua', cards: water }).ok).toBe(false);
  });

  it('rejects nonexistent cards', () => {
    const cards = [...preset('acqua').cards];
    cards[0] = 'carta-che-non-esiste';
    const result = validateDeck({ element: 'acqua', cards });
    expect(result.ok).toBe(false);
    expect(errorText(result.errors)).toMatch(/Carta sconosciuta: "carta-che-non-esiste"/);
  });
});

describe('deck code', () => {
  it('export/import roundtrip, including accents and emoji in the name', () => {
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

  it('rejects malformed codes with a localized error', () => {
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
    expect(formatError(grab('TV1.aGVsbG8'))).toMatch(/Codice mazzo non valido/); // "hello", not deck JSON
  });

  it('rejects a code that contains an illegal deck', () => {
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
  it('computes curve, breakdowns and average cost', () => {
    const stats = deckStats(['n-recluta', 'f-golem', 'n-colosso', 'f-eruzione']);
    // costs 1, 5, 6, 4
    expect(stats.total).toBe(4);
    expect(stats.curve).toHaveLength(8);
    expect(stats.curve[1]).toBe(1);
    expect(stats.curve[4]).toBe(1);
    expect(stats.curve[5]).toBe(1);
    expect(stats.curve[6]).toBe(1);
    expect(stats.curve.reduce((a, b) => a + b, 0)).toBe(4);
    expect(stats.avgCost).toBeCloseTo(4);
    expect(stats.byElement).toMatchObject({ neutra: 2, fuoco: 2, acqua: 0 });
    expect(stats.byType).toEqual({ creature: 3, event: 1, structure: 0 });
  });

  it('a preset curve sums to 28', () => {
    const stats = deckStats(preset('deserto').cards);
    expect(stats.total).toBe(28);
    expect(stats.curve.reduce((a, b) => a + b, 0)).toBe(28);
    expect(stats.avgCost).toBeGreaterThan(0);
  });
});

describe('collection: filterCards / sortCards / rarityOf', () => {
  it('filters by text, element, type, cost and keyword', () => {
    expect(filterCards({ query: 'falco' }).map((c) => c.id)).toEqual(['n-falco']);
    expect(filterCards({ query: 'FALCO' })).toHaveLength(1);

    const fireEvents = filterCards({ element: 'fuoco', type: 'event' });
    expect(fireEvents.map((c) => c.id).sort()).toEqual(['f-cometa', 'f-eruzione', 'f-lama-brace', 'f-scintille']);

    const legendaries = filterCards({ legendary: true });
    expect(legendaries.map((c) => c.id).sort()).toEqual([
      'a-kraken',
      'd-ginn',
      'f-fenice-antica',
      'n-regina',
      'v-madre-foresta',
    ]);
    expect(filterCards({ keyword: 'last-breath' }).every((c) => c.onDeath)).toBe(true);

    expect(filterCards({ maxCost: 1 }).every((c) => c.cost <= 1)).toBe(true);
    expect(filterCards({ maxCost: 1 }).length).toBeGreaterThan(0);

    const flying = filterCards({ keyword: 'flying' });
    expect(flying.length).toBeGreaterThan(0);
    expect(flying.every((c) => c.keywords.includes('flying'))).toBe(true);

    expect(filterCards()).toHaveLength(CARDS.length);
    expect(filterCards({ query: 'inesistente-xyz' })).toEqual([]);
  });

  it('sorts without modifying the original list', () => {
    const original = [...CARDS];
    const byCost = sortCards(CARDS, 'cost');
    for (let i = 1; i < byCost.length; i++) {
      expect(byCost[i].cost).toBeGreaterThanOrEqual(byCost[i - 1].cost);
    }
    expect(CARDS).toEqual(original);

    const byAtk = sortCards(CARDS, 'attack');
    expect(byAtk[0].atk).toBe(Math.max(...CARDS.map((c) => c.atk)));

    const byHp = sortCards(CARDS, 'health');
    expect(byHp[0].hp).toBe(Math.max(...CARDS.map((c) => c.hp)));

    const byName = sortCards(CARDS, 'name');
    expect(byName.map((c) => cardName(c))).toEqual(
      [...CARDS.map((c) => cardName(c))].sort((a, b) => a.localeCompare(b, 'it-IT')),
    );
  });

  it('rarityOf is deterministic and consistent with cost/requirement', () => {
    expect(rarityOf(CARD_BY_ID['n-recluta'])).toBe('common');
    expect(rarityOf(CARD_BY_ID['n-cavaliere'])).toBe('rare');
    expect(rarityOf(CARD_BY_ID['n-colosso'])).toBe('epic');
    expect(rarityOf(CARD_BY_ID['f-golem'])).toBe('epic');
    expect(rarityOf(CARD_BY_ID['n-regina'])).toBe('legendary');
    for (const card of CARDS) {
      expect(['common', 'rare', 'epic', 'legendary']).toContain(rarityOf(card));
      expect(rarityOf(card)).toBe(rarityOf(card));
    }
  });
});

describe('presetDecks', () => {
  it('returns two presets per element with the expected ids and names', () => {
    const presets = presetDecks();
    expect(presets.map((d) => d.id)).toEqual([
      'preset-fuoco',
      'preset-fuoco-2',
      'preset-acqua',
      'preset-acqua-2',
      'preset-natura',
      'preset-natura-2',
      'preset-deserto',
      'preset-deserto-2',
    ]);
    expect(presets.map((d) => d.name)).toEqual([
      'Assalto Rovente',
      'Cuore del Vulcano',
      'Marea Montante',
      'Acque Profonde',
      'Branco Selvaggio',
      'Foresta Antica',
      'Razzia nel Deserto',
      'Assedio degli Obelischi',
    ]);
  });
});

describe('preset guides', () => {
  it('every preset has a description and a strategy in both languages', () => {
    for (const lang of ['en', 'it'] as const) {
      setLang(lang);
      for (const deck of presetDecks()) {
        const guide = presetGuide(deck.id)!;
        expect(guide.about.length).toBeGreaterThan(20);
        expect(guide.plan.length).toBeGreaterThan(80);
      }
    }
    expect(presetGuide('mazzo-test')).toBeNull();
  });
});

describe('storage: decks', () => {
  it('CRUD with in-memory fallback (Node environment without localStorage)', () => {
    expect(loadDecks()).toEqual([]);

    upsertDeck(customDeck());
    expect(loadDecks()).toHaveLength(1);
    expect(loadDecks()[0]).toMatchObject({ id: 'mazzo-test', name: 'Mazzo di prova' });

    // Updating the same id: no duplicates.
    upsertDeck(customDeck({ name: 'Nome nuovo', updatedAt: 2000 }));
    expect(loadDecks()).toHaveLength(1);
    expect(loadDecks()[0].name).toBe('Nome nuovo');

    upsertDeck(customDeck({ id: 'altro-mazzo', updatedAt: 3000 }));
    expect(loadDecks().map((d) => d.id)).toEqual(['altro-mazzo', 'mazzo-test']); // most recent first

    deleteDeck('mazzo-test');
    expect(loadDecks().map((d) => d.id)).toEqual(['altro-mazzo']);
  });

  it('presets are never saved', () => {
    upsertDeck(preset('fuoco'));
    expect(loadDecks()).toEqual([]);

    saveDecks([...presetDecks(), customDeck()]);
    expect(loadDecks().map((d) => d.id)).toEqual(['mazzo-test']);
  });
});

describe('storage: settings', () => {
  it('defaults, partial update and persistence', () => {
    expect(loadSettings()).toEqual({
      language: 'it', // set by beforeEach via setLang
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

    // Settings saved when the game had several board views still load.
    saveSettings({ board: '2d' } as Partial<ReturnType<typeof loadSettings>>);
    expect(loadSettings()).toEqual({ ...updated, audio: false });
  });
});

describe('storage: match statistics', () => {
  it('vs AI: counts wins/losses and only the human side in byElement', () => {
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
    expect(stats.byElement.acqua).toEqual({ played: 0, won: 0 }); // AI side not counted
    expect(stats.recent.map((r) => r.at)).toEqual([2, 1]); // most recent first
    expect(loadStats()).toEqual(stats);
  });

  it('2 players: both sides count, win recorded at winnerElement', () => {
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

  it('recent is capped at 20 but the totals stay complete', () => {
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
  it('the playlist plays every track before repeating, never twice in a row', () => {
    const tracks = ['a', 'b', 'c', 'd', 'e'];
    let previous: string | undefined;
    for (let round = 0; round < 40; round++) {
      const played = tracks.map(() => nextTrack(tracks));
      expect([...played].sort()).toEqual(tracks);
      expect(played[0]).not.toBe(previous);
      previous = played[4];
    }
  });

  it('playSfx is a safe no-op without WebAudio or with audio disabled', () => {
    expect(() => playSfx('click', false)).not.toThrow();
    expect(() => playSfx('victory', true)).not.toThrow(); // Node: no audio API
  });
});

describe('match with a custom deck', () => {
  it('AI vs AI with a valid custom deck reaches a winner', () => {
    // Hand-built aggressive Fire deck, different from the preset.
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
      takeAiTurn(state, 'normal');
      guard++;
    }
    expect(state.winner).not.toBeNull();
    expect(state.turnCount).toBeLessThan(120);
  });
});
