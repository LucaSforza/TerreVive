import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS } from '../src/cards';
import { filterCards, presetDecks, sortCards, validateDeck } from '../src/decks';
import { createGame } from '../src/engine';
import {
  ALL_KEYWORDS,
  CARD_TEXT,
  cardName,
  cardText,
  elementName,
  formatMessage,
  getLang,
  initI18n,
  keywordInfo,
  setLang,
  t,
} from '../src/i18n';
import { __resetStorageForTests, loadSettings } from '../src/storage';

/** localStorage in memoria, per simulare prima apertura e ricariche. */
function mockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
  return store;
}

beforeEach(() => {
  mockLocalStorage();
  __resetStorageForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  __resetStorageForTests();
  setLang('en');
});

describe('lingua: default, persistenza, ricarica', () => {
  it('alla prima apertura la lingua è inglese', () => {
    expect(initI18n()).toBe('en');
    expect(getLang()).toBe('en');
    expect(t('home.playVsAi')).toBe('Play against the AI');
    expect(loadSettings().language).toBe('en');
  });

  it('la scelta è salvata in localStorage e ricordata alla riapertura', () => {
    const store = mockLocalStorage();
    __resetStorageForTests();
    expect(initI18n()).toBe('en');

    setLang('it');
    expect(getLang()).toBe('it');
    expect(t('home.playVsAi')).toBe('Gioca contro l’AI');
    const raw = store.get('terre-vive:settings');
    expect(raw).toBeDefined();
    expect(JSON.parse(raw!).language).toBe('it');

    // Riapertura: initI18n rilegge le impostazioni salvate.
    expect(initI18n()).toBe('it');
    expect(getLang()).toBe('it');

    setLang('en');
    expect(JSON.parse(store.get('terre-vive:settings')!).language).toBe('en');
    expect(initI18n()).toBe('en');
  });

  it('impostazioni vecchie senza campo language: default inglese', () => {
    const store = mockLocalStorage();
    store.set(
      'terre-vive:settings',
      JSON.stringify({ quality: 'alta', animations: false, audio: true, tutorialDone: true }),
    );
    expect(initI18n()).toBe('en');
    expect(loadSettings()).toMatchObject({ language: 'en', quality: 'alta' });
  });

  it('valori di lingua non validi ricadono sull’inglese', () => {
    const store = mockLocalStorage();
    store.set('terre-vive:settings', JSON.stringify({ language: 'fr' }));
    expect(initI18n()).toBe('en');
  });
});

describe('carte localizzate', () => {
  it('tutte le 69 carte hanno nome e testo in entrambe le lingue, senza extra', () => {
    expect(CARDS).toHaveLength(69);
    for (const lang of ['en', 'it'] as const) {
      expect(Object.keys(CARD_TEXT[lang]).sort()).toEqual(CARDS.map((c) => c.id).sort());
      for (const card of CARDS) {
        expect(CARD_TEXT[lang][card.id].name.length).toBeGreaterThan(0);
        expect(CARD_TEXT[lang][card.id].text.length).toBeGreaterThan(0);
        expect(CARD_TEXT[lang][card.id].text.toLowerCase()).not.toContain('faeria');
        expect(CARD_TEXT[lang][card.id].name.toLowerCase()).not.toContain('faeria');
      }
    }
  });

  it('nomi inglesi naturali, energia mai "faeria"', () => {
    setLang('en');
    expect(cardName('f-fenice')).toBe('Young Phoenix');
    expect(cardName('n-torre')).toBe('Watchtower');
    expect(cardText('n-mercato')).toBe('Gain 2 energy.');
    expect(cardText('f-fenice')).toContain('Flying');
    setLang('it');
    expect(cardName('f-fenice')).toBe('Fenice Giovane');
    expect(cardText('n-mercato')).toBe('Ottieni 2 energia.');
  });

  it('elementi e parole chiave localizzati', () => {
    setLang('en');
    expect(elementName('fuoco')).toBe('Fire');
    expect(elementName('neutra')).toBe('Neutral');
    expect(keywordInfo('scatto')).toMatch(/^Haste: /);
    expect(keywordInfo('provocazione')).toMatch(/^Taunt: /);
    setLang('it');
    expect(elementName('fuoco')).toBe('Fuoco');
    expect(keywordInfo('scatto')).toMatch(/^Scatto: /);
    for (const keyword of ALL_KEYWORDS) {
      expect(keywordInfo(keyword)).toContain(': ');
    }
    // Glossario espansione: Ultimo Respiro / Last Breath e Leggendaria.
    setLang('en');
    expect(keywordInfo('ultimo-respiro')).toMatch(/^Last Breath: /);
    expect(keywordInfo('leggendaria')).toMatch(/^Legendary: /);
    expect(cardName('n-regina')).toBe('Queen of the Isles');
    expect(cardText('a-ondata')).toContain('hand is full');
    setLang('it');
    expect(keywordInfo('ultimo-respiro')).toMatch(/^Ultimo Respiro: /);
    expect(keywordInfo('leggendaria')).toMatch(/^Leggendaria: /);
    expect(cardName('n-regina')).toBe('Regina delle Isole');
    expect(cardText('f-fenice-antica')).toContain('Ultimo Respiro');
  });

  it('ricerca collezione in entrambe le lingue, ordinamento per nome localizzato', () => {
    setLang('en');
    expect(filterCards({ query: 'phoenix' }).map((c) => c.id)).toEqual(['f-fenice', 'f-fenice-antica']);
    expect(filterCards({ query: 'fenice' }).map((c) => c.id)).toEqual(['f-fenice', 'f-fenice-antica']);
    const byName = sortCards(CARDS, 'nome');
    expect(byName.map((c) => cardName(c))).toEqual(
      [...CARDS.map((c) => cardName(c))].sort((a, b) => a.localeCompare(b, 'en-GB')),
    );
  });

  it('nomi dei mazzi predefiniti seguono la lingua', () => {
    setLang('en');
    expect(presetDecks().map((d) => d.name)).toEqual([
      'Fire Deck',
      'Water Deck',
      'Nature Deck',
      'Desert Deck',
    ]);
    setLang('it');
    expect(presetDecks().map((d) => d.name)).toEqual([
      'Mazzo Fuoco',
      'Mazzo Acqua',
      'Mazzo Natura',
      'Mazzo Deserto',
    ]);
  });
});

describe('log e validazione localizzati', () => {
  it('il log del motore si rende in entrambe le lingue senza rigiocare', () => {
    const state = createGame(
      [
        { name: 'Luca', element: 'fuoco' },
        { name: 'Anna', element: 'acqua' },
      ],
      42,
    );
    expect(state.log[0].key).toBe('log.gameStarted');
    setLang('en');
    expect(formatMessage(state.log[0])).toBe('Match started: Luca against Anna.');
    expect(state.log.map(formatMessage).join(' ')).toContain('energy');
    setLang('it');
    expect(formatMessage(state.log[0])).toBe('Partita iniziata: Luca contro Anna.');
    expect(state.log.map(formatMessage).join(' ')).toContain('energia');
    expect(state.log.map(formatMessage).join(' ').toLowerCase()).not.toContain('faeria');
  });

  it('nomi carta nei messaggi di log seguono la lingua', () => {
    const entry = { key: 'log.summon' as const, params: { player: 'Luca', card: 'f-fenice', atk: 4, hp: 2 } };
    setLang('en');
    expect(formatMessage(entry)).toBe('Luca summons Young Phoenix (4/2).');
    setLang('it');
    expect(formatMessage(entry)).toBe('Luca evoca Fenice Giovane (4/2).');
  });

  it('errori di validazione mazzo in entrambe le lingue', () => {
    const cards = [...presetDecks()[0].cards];
    cards[0] = 'a-ondina';
    const { errors } = validateDeck({ element: 'fuoco', cards });
    setLang('en');
    expect(errors.map(formatMessage).join(' ')).toMatch(/Undine is a Water card.*Fire deck/);
    setLang('it');
    expect(errors.map(formatMessage).join(' ')).toMatch(/Ondina è una carta Acqua.*mazzo Fuoco/);
  });

  it('log delle nuove meccaniche in entrambe le lingue', () => {
    const lastBreath = { key: 'log.lastBreath' as const, params: { card: 'n-alchimista' } };
    const harvest = {
      key: 'log.harvestWell' as const,
      params: { player: 'Luca', col: 0, row: 6 },
    };
    setLang('en');
    expect(formatMessage(lastBreath)).toBe('Wandering Alchemist’s Last Breath triggers.');
    expect(formatMessage(harvest)).toContain('elixir');
    expect(t('log.wellsRecharged', { amount: 1 })).toContain('elixir');
    setLang('it');
    expect(formatMessage(lastBreath)).toBe('Ultimo Respiro di Alchimista Errante.');
    expect(formatMessage(harvest)).toContain('elisir');
    expect(t('log.bounce', { player: 'Anna', card: 'n-bruto' })).toContain('torna in mano');
  });

  it('interpolazione parametri e chiavi UI principali', () => {
    setLang('en');
    expect(t('game.winner', { player: 'Luca' })).toBe('Luca wins!');
    expect(t('land.oneElement', { element: 'fuoco' })).toBe('1 Fire land');
    setLang('it');
    expect(t('game.winner', { player: 'Luca' })).toBe('Luca vince!');
    expect(t('land.oneElement', { element: 'fuoco' })).toBe('1 terra Fuoco');
  });
});
