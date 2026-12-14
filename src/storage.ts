// Persistenza locale di Terre Vive: mazzi personalizzati, impostazioni e
// statistiche delle partite. Usa localStorage quando disponibile, altrimenti
// (test Node, browser con storage bloccato) un fallback in memoria: le API
// non lanciano mai per problemi di storage.
import type { Element } from './cards';
import type { Lang } from './i18n';
import type { SavedDeck } from './decks';

const PREFIX = 'terre-vive:';
const DECKS_KEY = `${PREFIX}decks`;
const SETTINGS_KEY = `${PREFIX}settings`;
const STATS_KEY = `${PREFIX}stats`;

const memory = new Map<string, string>();

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // accesso negato (es. cookie/storage bloccati)
  }
}

function readRaw(key: string): string | null {
  const store = localStore();
  if (store) {
    try {
      const value = store.getItem(key);
      if (value !== null) return value;
    } catch {
      /* si ripiega sulla memoria */
    }
  }
  return memory.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  const store = localStore();
  if (store) {
    try {
      store.setItem(key, value);
      memory.delete(key);
      return;
    } catch {
      /* quota piena o storage bloccato: si ripiega sulla memoria */
    }
  }
  memory.set(key, value);
}

function removeRaw(key: string): void {
  const store = localStore();
  if (store) {
    try {
      store.removeItem(key);
    } catch {
      /* ignora */
    }
  }
  memory.delete(key);
}

function readJson<T>(key: string): T | null {
  const raw = readRaw(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null; // dato corrotto: si riparte dai valori di default
  }
}

/** Azzera tutta la persistenza di Terre Vive. Pensato per i test. */
export function __resetStorageForTests(): void {
  memory.clear();
  const store = localStore();
  if (store) {
    try {
      for (const key of [DECKS_KEY, SETTINGS_KEY, STATS_KEY]) store.removeItem(key);
    } catch {
      /* ignora */
    }
  }
}

// ---------- mazzi personalizzati ----------
// I preset (id "preset-*") non vengono mai salvati: solo i personalizzati.
// Qui non si valida la legalità del mazzo (28 carte ecc.): un deckbuilder può
// salvare anche bozze incomplete; la validazione è compito di validateDeck
// al momento di giocare o importare.

const isPreset = (deck: SavedDeck): boolean => deck.id.startsWith('preset-');

const ELEMENTS: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];

function sanitizeDeck(value: unknown): SavedDeck | null {
  const deck = value as Partial<SavedDeck> | null;
  if (
    !deck ||
    typeof deck !== 'object' ||
    typeof deck.id !== 'string' ||
    typeof deck.name !== 'string' ||
    !ELEMENTS.includes(deck.element as Element) ||
    !Array.isArray(deck.cards) ||
    !deck.cards.every((id) => typeof id === 'string')
  ) {
    return null;
  }
  return {
    id: deck.id,
    name: deck.name,
    element: deck.element as Element,
    cards: [...deck.cards],
    updatedAt: typeof deck.updatedAt === 'number' ? deck.updatedAt : 0,
  };
}

/** Mazzi personalizzati salvati, dal più recente al meno recente. */
export function loadDecks(): SavedDeck[] {
  const stored = readJson<unknown[]>(DECKS_KEY);
  if (!Array.isArray(stored)) return [];
  return stored
    .map(sanitizeDeck)
    .filter((deck): deck is SavedDeck => deck !== null && !isPreset(deck))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Salva l'intero elenco (i preset vengono scartati). Restituisce l'elenco salvato. */
export function saveDecks(decks: SavedDeck[]): SavedDeck[] {
  const custom = decks.filter((deck) => !isPreset(deck));
  writeRaw(DECKS_KEY, JSON.stringify(custom));
  return loadDecks();
}

/**
 * Inserisce o aggiorna un mazzo personalizzato (per id).
 * Un preset viene ignorato: per modificarlo va prima copiato con un id nuovo.
 * Restituisce l'elenco aggiornato.
 */
export function upsertDeck(deck: SavedDeck): SavedDeck[] {
  if (isPreset(deck)) return loadDecks();
  const decks = loadDecks();
  const index = decks.findIndex((d) => d.id === deck.id);
  const copy: SavedDeck = { ...deck, cards: [...deck.cards] };
  if (index >= 0) decks[index] = copy;
  else decks.push(copy);
  return saveDecks(decks);
}

/** Elimina un mazzo personalizzato. Restituisce l'elenco aggiornato. */
export function deleteDeck(id: string): SavedDeck[] {
  return saveDecks(loadDecks().filter((deck) => deck.id !== id));
}

// ---------- impostazioni ----------

export interface Settings {
  /** Lingua dell'interfaccia: inglese di default alla prima apertura. */
  language: Lang;
  quality: 'bassa' | 'media' | 'alta';
  animations: boolean;
  audio: boolean;
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  quality: 'media',
  animations: true,
  audio: true,
  tutorialDone: false,
};

export function loadSettings(): Settings {
  const stored = readJson<Partial<Settings>>(SETTINGS_KEY);
  if (!stored || typeof stored !== 'object') return { ...DEFAULT_SETTINGS };
  return {
    language: stored.language === 'it' || stored.language === 'en' ? stored.language : DEFAULT_SETTINGS.language,
    quality: ['bassa', 'media', 'alta'].includes(stored.quality as string)
      ? (stored.quality as Settings['quality'])
      : DEFAULT_SETTINGS.quality,
    animations: typeof stored.animations === 'boolean' ? stored.animations : DEFAULT_SETTINGS.animations,
    audio: typeof stored.audio === 'boolean' ? stored.audio : DEFAULT_SETTINGS.audio,
    tutorialDone:
      typeof stored.tutorialDone === 'boolean' ? stored.tutorialDone : DEFAULT_SETTINGS.tutorialDone,
  };
}

/** Aggiorna solo i campi passati e restituisce le impostazioni complete. */
export function saveSettings(partial: Partial<Settings>): Settings {
  const next: Settings = { ...loadSettings(), ...partial };
  writeRaw(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

// ---------- statistiche partite ----------

export interface MatchRecord {
  at: number;
  mode: 'ai' | '2p';
  winnerName: string;
  /** In vs AI: [elemento del giocatore umano, elemento dell'AI]. In 2p: [giocatore 1, giocatore 2]. */
  elements: [Element, Element];
  turns: number;
  /** Solo vs AI: true se ha vinto il giocatore umano. */
  vsAiWon?: boolean;
  /**
   * Elemento del vincitore. In 2p serve per accreditare la vittoria in
   * byElement (dal solo winnerName non si può risalire all'elemento);
   * se assente in 2p, la partita conta come giocata per entrambi ma
   * nessuna vittoria viene accreditata.
   */
  winnerElement?: Element;
}

export interface StatsSummary {
  total: number;
  aiWins: number;
  aiLosses: number;
  byElement: Record<string, { played: number; won: number }>;
  /** Ultime partite, dalla più recente, al massimo 20. */
  recent: MatchRecord[];
}

const RECENT_LIMIT = 20;

function emptyStats(): StatsSummary {
  const byElement: StatsSummary['byElement'] = {};
  for (const element of ELEMENTS) byElement[element] = { played: 0, won: 0 };
  return { total: 0, aiWins: 0, aiLosses: 0, byElement, recent: [] };
}

export function loadStats(): StatsSummary {
  const stored = readJson<Partial<StatsSummary>>(STATS_KEY);
  if (!stored || typeof stored !== 'object') return emptyStats();
  const stats = emptyStats();
  stats.total = typeof stored.total === 'number' ? stored.total : 0;
  stats.aiWins = typeof stored.aiWins === 'number' ? stored.aiWins : 0;
  stats.aiLosses = typeof stored.aiLosses === 'number' ? stored.aiLosses : 0;
  if (stored.byElement && typeof stored.byElement === 'object') {
    for (const element of ELEMENTS) {
      const entry = stored.byElement[element];
      if (entry && typeof entry.played === 'number' && typeof entry.won === 'number') {
        stats.byElement[element] = { played: entry.played, won: entry.won };
      }
    }
  }
  if (Array.isArray(stored.recent)) {
    stats.recent = stored.recent.slice(0, RECENT_LIMIT);
  }
  return stats;
}

/**
 * Registra una partita finita e restituisce le statistiche aggiornate.
 *
 * Scelta su byElement: conta le "presenze" per elemento.
 * - vs AI: conta solo il lato umano (elements[0]); la vittoria è accreditata
 *   se vsAiWon è true (in alternativa, se manca, si confronta winnerElement
 *   con elements[0]). aiWins/aiLosses si aggiornano solo se l'esito è noto.
 * - 2 giocatori: contano entrambi i lati (in un mirror match lo stesso
 *   elemento prende played +2 e won +1); la vittoria va a winnerElement.
 * Gli aggregati sono salvati a parte: recent è limitato a 20, i totali no.
 * Un record malformato viene ignorato senza lanciare errori.
 */
export function recordMatch(rec: MatchRecord): StatsSummary {
  const stats = loadStats();
  const valid =
    rec &&
    (rec.mode === 'ai' || rec.mode === '2p') &&
    Array.isArray(rec.elements) &&
    rec.elements.length === 2 &&
    rec.elements.every((element) => ELEMENTS.includes(element));
  if (!valid) return stats;

  stats.total += 1;

  if (rec.mode === 'ai') {
    const humanElement = rec.elements[0];
    const humanWon =
      typeof rec.vsAiWon === 'boolean'
        ? rec.vsAiWon
        : rec.winnerElement !== undefined
          ? rec.winnerElement === humanElement
          : undefined;
    stats.byElement[humanElement].played += 1;
    if (humanWon === true) {
      stats.aiWins += 1;
      stats.byElement[humanElement].won += 1;
    } else if (humanWon === false) {
      stats.aiLosses += 1;
    }
  } else {
    for (const element of rec.elements) stats.byElement[element].played += 1;
    if (rec.winnerElement !== undefined && ELEMENTS.includes(rec.winnerElement)) {
      stats.byElement[rec.winnerElement].won += 1;
    }
  }

  stats.recent = [{ ...rec, elements: [...rec.elements] as [Element, Element] }, ...stats.recent].slice(
    0,
    RECENT_LIMIT,
  );
  writeRaw(STATS_KEY, JSON.stringify(stats));
  return loadStats();
}
