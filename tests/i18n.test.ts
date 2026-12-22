import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS } from '../src/model/cards';
import { filterCards, presetDecks, sortCards, validateDeck } from '../src/decks';
import { createGame } from '../src/model/engine';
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

/** In-memory localStorage, to simulate a first launch and reloads. */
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

describe('language: default, persistence, reload', () => {
  it('on first launch the language is English', () => {
    expect(initI18n()).toBe('en');
    expect(getLang()).toBe('en');
    expect(t('home.playVsAi')).toBe('Play against the AI');
    expect(loadSettings().language).toBe('en');
  });

  it('the choice is saved in localStorage and remembered on reopen', () => {
    const store = mockLocalStorage();
    __resetStorageForTests();
    expect(initI18n()).toBe('en');

    setLang('it');
    expect(getLang()).toBe('it');
    expect(t('home.playVsAi')).toBe('Gioca contro l’AI');
    const raw = store.get('terre-vive:settings');
    expect(raw).toBeDefined();
    expect(JSON.parse(raw!).language).toBe('it');

    // Reopen: initI18n reads the saved settings again.
    expect(initI18n()).toBe('it');
    expect(getLang()).toBe('it');

    setLang('en');
    expect(JSON.parse(store.get('terre-vive:settings')!).language).toBe('en');
    expect(initI18n()).toBe('en');
  });

  it('old settings without a language field: English default', () => {
    const store = mockLocalStorage();
    store.set(
      'terre-vive:settings',
      JSON.stringify({ quality: 'alta', animations: false, audio: true, tutorialDone: true }),
    );
    expect(initI18n()).toBe('en');
    expect(loadSettings()).toMatchObject({ language: 'en', quality: 'alta' });
  });

  it('invalid language values fall back to English', () => {
    const store = mockLocalStorage();
    store.set('terre-vive:settings', JSON.stringify({ language: 'fr' }));
    expect(initI18n()).toBe('en');
  });
});

describe('localized cards', () => {
  it('every number of a card’s effects appears in its text', () => {
    for (const card of CARDS) {
      const effects = [card.effect, card.onSummon, card.onDeath, card.onHarvest, card.onTurnStart].flat().filter((e) => e !== undefined);
      for (const lang of ['en', 'it'] as const) {
        const text = CARD_TEXT[lang][card.id].text;
        for (const effect of effects) {
          const e = effect as { kind: string; amount?: number; draw?: number; atk?: number; hp?: number };
          // Sprouting spells its 2 lands as "1 … and 1".
          if (e.amount && card.id !== 'v-germoglio') expect(text, `${card.id} ${lang}`).toMatch(new RegExp(`(^|[^0-9])${e.amount}([^0-9]|$)`));
          if (e.draw) expect(text, `${card.id} ${lang}`).toContain(String(e.draw));
          if (e.atk !== undefined) expect(text, `${card.id} ${lang}`).toContain(`+${e.atk}/+${e.hp}`);
        }
      }
    }
  });

  it('all 79 cards have a name and text in both languages, with no extras', () => {
    expect(CARDS).toHaveLength(79);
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

  it('natural English names; the placeholder name "faeria" never appears', () => {
    setLang('en');
    expect(cardName('f-fenice')).toBe('Young Phoenix');
    expect(cardName('n-torre')).toBe('Watchtower');
    expect(cardText('n-mercato')).toBe('Turn one of your neutral lands into a land of your element.');
    expect(cardText('f-fenice')).toContain('Flying');
    setLang('it');
    expect(cardName('f-fenice')).toBe('Fenice Giovane');
    expect(cardText('n-mercato')).toBe('Trasforma una tua terra neutrale in una terra del tuo elemento.');
  });

  it('elements and keywords are localized', () => {
    setLang('en');
    expect(elementName('fuoco')).toBe('Fire');
    expect(elementName('neutra')).toBe('Neutral');
    expect(keywordInfo('haste')).toMatch(/^Haste: /);
    expect(keywordInfo('taunt')).toMatch(/^Taunt: /);
    setLang('it');
    expect(elementName('fuoco')).toBe('Fuoco');
    expect(keywordInfo('haste')).toMatch(/^Scatto: /);
    for (const keyword of ALL_KEYWORDS) {
      expect(keywordInfo(keyword)).toContain(': ');
    }
    // Expansion glossary: Ultimo Respiro / Last Breath and Leggendaria.
    setLang('en');
    expect(keywordInfo('last-breath')).toMatch(/^Last Breath: /);
    expect(keywordInfo('legendary')).toMatch(/^Legendary: /);
    expect(cardName('n-regina')).toBe('Queen of the Isles');
    expect(cardText('a-ondata')).toContain('hand is full');
    setLang('it');
    expect(keywordInfo('last-breath')).toMatch(/^Ultimo Respiro: /);
    expect(keywordInfo('legendary')).toMatch(/^Leggendaria: /);
    expect(cardName('n-regina')).toBe('Regina delle Isole');
    expect(cardText('f-fenice-antica')).toContain('Ultimo Respiro');
  });

  it('collection search in both languages, sorting by localized name', () => {
    setLang('en');
    expect(filterCards({ query: 'phoenix' }).map((c) => c.id)).toEqual(['f-fenice', 'f-fenice-antica']);
    expect(filterCards({ query: 'fenice' }).map((c) => c.id)).toEqual(['f-fenice', 'f-fenice-antica']);
    const byName = sortCards(CARDS, 'name');
    expect(byName.map((c) => cardName(c))).toEqual(
      [...CARDS.map((c) => cardName(c))].sort((a, b) => a.localeCompare(b, 'en-GB')),
    );
  });

  it('preset deck names follow the language', () => {
    setLang('en');
    expect(presetDecks().map((d) => d.name)).toEqual([
      'Burning Assault',
      'Heart of the Volcano',
      'Rising Tide',
      'Deep Waters',
      'Wild Pack',
      'Ancient Forest',
      'Desert Raid',
      'Obelisk Siege',
    ]);
    setLang('it');
    expect(presetDecks().map((d) => d.name)).toEqual([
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

describe('localized log and validation', () => {
  it('the engine log renders in both languages without replaying', () => {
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
    expect(state.log.map(formatMessage).join(' ')).toContain('elixir');
    setLang('it');
    expect(formatMessage(state.log[0])).toBe('Partita iniziata: Luca contro Anna.');
    expect(state.log.map(formatMessage).join(' ')).toContain('elisir');
    expect(state.log.map(formatMessage).join(' ').toLowerCase()).not.toContain('faeria');
  });

  it('card names in log messages follow the language', () => {
    const entry = { key: 'log.summon' as const, params: { player: 'Luca', card: 'f-fenice', atk: 4, hp: 2 } };
    setLang('en');
    expect(formatMessage(entry)).toBe('Luca summons Young Phoenix (4/2).');
    setLang('it');
    expect(formatMessage(entry)).toBe('Luca evoca Fenice Giovane (4/2).');
  });

  it('deck validation errors in both languages', () => {
    const cards = [...presetDecks()[0].cards];
    cards[0] = 'a-ondina';
    const { errors } = validateDeck({ element: 'fuoco', cards });
    setLang('en');
    expect(errors.map(formatMessage).join(' ')).toMatch(/Undine is a Water card.*Fire deck/);
    setLang('it');
    expect(errors.map(formatMessage).join(' ')).toMatch(/Ondina è una carta Acqua.*mazzo Fuoco/);
  });

  it('log of the new mechanics in both languages', () => {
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

  it('land and element params are translated once, from raw values', () => {
    setLang('en');
    const text = t('land.place', { remaining: 2, land: 'neutra' });
    expect(text).toContain('neutral');
    expect(text).not.toContain('land.');
  });

  it('parameter interpolation and the main UI keys', () => {
    setLang('en');
    expect(t('game.winner', { player: 'Luca' })).toBe('Luca wins!');
    expect(t('land.oneElement', { element: 'fuoco' })).toBe('1 Fire land');
    setLang('it');
    expect(t('game.winner', { player: 'Luca' })).toBe('Luca vince!');
    expect(t('land.oneElement', { element: 'fuoco' })).toBe('1 terra Fuoco');
  });
});
