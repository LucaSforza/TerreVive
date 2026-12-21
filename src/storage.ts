// Local persistence of Terre Vive: custom decks, settings and match statistics.
// Uses localStorage when available, otherwise (Node tests, browser with blocked
// storage) an in-memory fallback: the APIs never throw because of storage problems.
import type { Element } from './model/cards';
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
    return null; // access denied (e.g. cookies or storage blocked)
  }
}

function readRaw(key: string): string | null {
  const store = localStore();
  if (store) {
    try {
      const value = store.getItem(key);
      if (value !== null) return value;
    } catch {
      /* fall back to memory */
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
      /* quota full or storage blocked: fall back to memory */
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
      /* ignore */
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
    return null; // corrupted data: start from the default values
  }
}

/** Clears all Terre Vive persistence. Meant for tests. */
export function __resetStorageForTests(): void {
  memory.clear();
  const store = localStore();
  if (store) {
    try {
      for (const key of [DECKS_KEY, SETTINGS_KEY, STATS_KEY]) store.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}

// ---------- custom decks ----------
// Presets (ids "preset-*") are never saved: only custom decks are.
// Legality is not validated here (28 cards etc.): a deckbuilder may save even
// incomplete drafts; validation is the job of validateDeck, applied when
// playing or importing.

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

/** Saved custom decks, from most recent to least recent. */
export function loadDecks(): SavedDeck[] {
  const stored = readJson<unknown[]>(DECKS_KEY);
  if (!Array.isArray(stored)) return [];
  return stored
    .map(sanitizeDeck)
    .filter((deck): deck is SavedDeck => deck !== null && !isPreset(deck))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Saves the whole list (presets are discarded). Returns the saved list. */
export function saveDecks(decks: SavedDeck[]): SavedDeck[] {
  const custom = decks.filter((deck) => !isPreset(deck));
  writeRaw(DECKS_KEY, JSON.stringify(custom));
  return loadDecks();
}

/**
 * Inserts or updates a custom deck (by id).
 * A preset is ignored: to edit it, it must first be copied with a new id.
 * Returns the updated list.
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

/** Deletes a custom deck. Returns the updated list. */
export function deleteDeck(id: string): SavedDeck[] {
  return saveDecks(loadDecks().filter((deck) => deck.id !== id));
}

// ---------- settings ----------

export interface Settings {
  /** UI language: English by default on first launch. */
  language: Lang;
  quality: 'bassa' | 'media' | 'alta';
  /** Board renderer: 3D arena, lightweight 3D isles or painted 2D board. */
  board: '3d' | 'isles' | '2d';
  animations: boolean;
  audio: boolean;
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  quality: 'media',
  board: '3d',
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
    board: stored.board === '2d' || stored.board === '3d' || stored.board === 'isles' ? stored.board : DEFAULT_SETTINGS.board,
    animations: typeof stored.animations === 'boolean' ? stored.animations : DEFAULT_SETTINGS.animations,
    audio: typeof stored.audio === 'boolean' ? stored.audio : DEFAULT_SETTINGS.audio,
    tutorialDone:
      typeof stored.tutorialDone === 'boolean' ? stored.tutorialDone : DEFAULT_SETTINGS.tutorialDone,
  };
}

/** Updates only the given fields and returns the complete settings. */
export function saveSettings(partial: Partial<Settings>): Settings {
  const next: Settings = { ...loadSettings(), ...partial };
  writeRaw(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

// ---------- match statistics ----------

export interface MatchRecord {
  at: number;
  mode: 'ai' | '2p' | 'online';
  winnerName: string;
  /** In vs AI: [human player's element, AI's element]. In 2p: [player 1, player 2]. */
  elements: [Element, Element];
  turns: number;
  /** vs AI only: true if the human player won. */
  vsAiWon?: boolean;
  /**
   * Winner's element. In 2p it is needed to credit the win in byElement
   * (the winnerName alone cannot give the element). If it is missing in 2p,
   * the match counts as played for both sides, but no win is credited.
   */
  winnerElement?: Element;
}

export interface StatsSummary {
  total: number;
  aiWins: number;
  aiLosses: number;
  byElement: Record<string, { played: number; won: number }>;
  /** Recent matches, most recent first, at most 20. */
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
 * Records a finished match and returns the updated statistics.
 *
 * Choice on byElement: counts "appearances" per element.
 * - vs AI: counts only the human side (elements[0]); the win is credited
 *   if vsAiWon is true (alternatively, if it is missing, winnerElement is
 *   compared with elements[0]). aiWins/aiLosses are updated only if the result is known.
 * - 2 players: both sides count (in a mirror match the same element gets
 *   played +2 and won +1); the win goes to winnerElement.
 * Aggregates are saved separately: recent is capped at 20, totals are not.
 * A malformed record is ignored without throwing errors.
 */
export function recordMatch(rec: MatchRecord): StatsSummary {
  const stats = loadStats();
  const valid =
    rec &&
    (rec.mode === 'ai' || rec.mode === '2p' || rec.mode === 'online') &&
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
  } else if (rec.mode === 'online') {
    // Online friendly: elements[0] is this device's player.
    stats.byElement[rec.elements[0]].played += 1;
    if (rec.winnerElement === rec.elements[0]) stats.byElement[rec.elements[0]].won += 1;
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
