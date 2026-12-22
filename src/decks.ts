// Pure logic for the deckbuilder and the collection of Terre Vive.
// No dependency on the UI or on storage: everything is testable in isolation.
import {
  CARDS,
  CARD_BY_ID,
  PREBUILT_DECKS,
  type CardDef,
  type CardElement,
  type Element,
  type Keyword,
} from './model/cards';
import {
  LANGS,
  LocalizedError,
  cardName,
  cardTextIn,
  dateLocale,
  t,
  type Message,
  type MsgKey,
} from './i18n';

export interface SavedDeck {
  id: string;
  name: string;
  element: Element;
  cards: string[];
  updatedAt: number;
}

export const DECK_SIZE = 28;
export const MAX_COPIES = 3;
/** Legendary cards can be in a deck in at most 1 copy. */
export const MAX_LEGENDARY_COPIES = 1;

/** Maximum copies of a card in a deck (1 for legendaries, 3 for the others). */
export function maxCopiesOf(card: CardDef): number {
  return card.legendary ? MAX_LEGENDARY_COPIES : MAX_COPIES;
}

const ELEMENTS: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];

const isElement = (value: unknown): value is Element =>
  typeof value === 'string' && (ELEMENTS as string[]).includes(value);

/** Generates a unique id for a new custom deck. The "mazzo-" prefix is persisted, so it is kept. */
export function newDeckId(): string {
  return `mazzo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------- validation ----------

export interface DeckValidation {
  ok: boolean;
  /** Errors as {key, params} messages: the UI renders them in the current language. */
  errors: Message[];
}

/**
 * Construction rules: exactly 28 cards, at most 3 copies of the same card
 * (1 for legendaries), only existing cards, only neutral cards or cards of
 * the deck's element. Errors are localizable messages
 * (see i18n.ts).
 */
export function validateDeck(deck: { element: Element; cards: string[] }): DeckValidation {
  const errors: Message[] = [];
  const cards = Array.isArray(deck?.cards) ? deck.cards : [];

  if (!isElement(deck?.element)) {
    errors.push({ key: 'deckErr.invalidElement' });
  }

  if (cards.length !== DECK_SIZE) {
    errors.push(
      cards.length < DECK_SIZE
        ? {
            key: 'deckErr.tooFew',
            params: { count: cards.length, size: DECK_SIZE, missing: DECK_SIZE - cards.length },
          }
        : {
            key: 'deckErr.tooMany',
            params: { count: cards.length, size: DECK_SIZE, extra: cards.length - DECK_SIZE },
          },
    );
  }

  const counts = new Map<string, number>();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);

  for (const [id, count] of counts) {
    const def = CARD_BY_ID[id];
    if (!def) {
      errors.push({ key: 'deckErr.unknownCard', params: { id } });
      continue;
    }
    const maxCopies = maxCopiesOf(def);
    if (count > maxCopies) {
      errors.push({
        key: def.legendary ? 'deckErr.legendaryCopies' : 'deckErr.tooManyCopies',
        params: { card: def.id, count, max: maxCopies },
      });
    }
    if (isElement(deck.element) && def.element !== 'neutra' && def.element !== deck.element) {
      errors.push({
        key: 'deckErr.wrongElement',
        params: { card: def.id, element: def.element, element2: deck.element },
      });
    }
  }

  return { ok: errors.length === 0, errors };
}

// ---------- deck statistics ----------

export interface DeckStats {
  total: number;
  byElement: Record<CardElement, number>;
  byType: Record<CardDef['type'], number>;
  /** Count per cost: indexes 0..6 for exact costs, index 7 for cost 7+. */
  curve: number[];
  /** Average cost of the known cards (0 if the deck is empty). */
  avgCost: number;
}

export function deckStats(cards: string[]): DeckStats {
  const byElement: Record<CardElement, number> = {
    fuoco: 0,
    acqua: 0,
    natura: 0,
    deserto: 0,
    neutra: 0,
  };
  const byType: Record<CardDef['type'], number> = { creature: 0, event: 0, structure: 0 };
  const curve = new Array<number>(8).fill(0);
  let known = 0;
  let costSum = 0;

  for (const id of cards) {
    const def = CARD_BY_ID[id];
    if (!def) continue; // unknown cards count in total, not in the statistics
    known += 1;
    costSum += def.cost;
    byElement[def.element] += 1;
    byType[def.type] += 1;
    curve[Math.min(def.cost, 7)] += 1;
  }

  return {
    total: cards.length,
    byElement,
    byType,
    curve,
    avgCost: known === 0 ? 0 : costSum / known,
  };
}

// ---------- shareable deck code ----------
// Format: "TV1." + base64url(JSON { n: name, e: element, c: [card ids...] }).
// Base64url and UTF-8 encoding/decoding written by hand: identical in browser and Node.

const DECK_CODE_PREFIX = 'TV1.';
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_ALPHABET[a >> 2];
    out += B64_ALPHABET[((a & 0x03) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) out += B64_ALPHABET[((b & 0x0f) << 2) | (c >> 6)];
    if (i + 2 < bytes.length) out += B64_ALPHABET[c & 0x3f];
  }
  return out;
}

function base64UrlToBytes(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) {
    throw new LocalizedError('deckErr.codeUnreadable');
  }
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of text) {
    buffer = (buffer << 6) | B64_ALPHABET.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

/** Exports a deck as a copyable text code (e.g. "TV1.eyJuIjoi..."). */
export function exportDeckCode(deck: Pick<SavedDeck, 'name' | 'element' | 'cards'>): string {
  const payload = JSON.stringify({ n: deck.name, e: deck.element, c: deck.cards });
  return DECK_CODE_PREFIX + bytesToBase64Url(new TextEncoder().encode(payload));
}

/**
 * Imports a deck code. The imported deck receives a new id.
 * Throws a LocalizedError if the code is malformed or the deck does not
 * follow the construction rules.
 */
export function importDeckCode(code: string): SavedDeck {
  const trimmed = typeof code === 'string' ? code.trim() : '';
  if (!trimmed.startsWith(DECK_CODE_PREFIX)) {
    throw new LocalizedError('deckErr.codePrefix', { prefix: DECK_CODE_PREFIX });
  }

  let parsed: unknown;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(trimmed.slice(DECK_CODE_PREFIX.length)));
    parsed = JSON.parse(json);
  } catch (err) {
    if (err instanceof LocalizedError) throw err;
    throw new LocalizedError('deckErr.codeUnreadable');
  }

  const data = parsed as { n?: unknown; e?: unknown; c?: unknown } | null;
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.n !== 'string' ||
    !isElement(data.e) ||
    !Array.isArray(data.c) ||
    !data.c.every((id) => typeof id === 'string')
  ) {
    throw new LocalizedError('deckErr.codeIncomplete');
  }

  const deck: SavedDeck = {
    id: newDeckId(),
    name: data.n.trim() || t('decks.importedName'),
    element: data.e,
    cards: [...(data.c as string[])],
    updatedAt: Date.now(),
  };

  const validation = validateDeck(deck);
  if (!validation.ok) {
    throw new LocalizedError('deckErr.codeInvalid', undefined, validation.errors);
  }
  return deck;
}

// ---------- prebuilt decks ----------

/**
 * The prebuilt decks, two per element. updatedAt is 0: they are presets and
 * must not be saved in storage (see storage.ts).
 */
export function presetDecks(): SavedDeck[] {
  return PREBUILT_DECKS.map(({ id, element, cards }) => ({
    id,
    name: t(`${id}.name` as MsgKey),
    element,
    cards: [...cards],
    updatedAt: 0,
  }));
}

// ---------- collection: filters, sorting, rarity ----------

export interface CardFilter {
  /** Free text searched in name/text (English and Italian) and in the id (ignores case and accents). */
  query?: string;
  element?: CardElement;
  type?: CardDef['type'];
  /** Maximum cost, included. */
  maxCost?: number;
  keyword?: Keyword;
  /** true = only legendaries, false = only non-legendaries. */
  legendary?: boolean;
}

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Filters the full collection (CARDS). Absent criteria do not filter. */
export function filterCards(filter: CardFilter = {}): CardDef[] {
  const query = filter.query ? normalize(filter.query.trim()) : '';
  return CARDS.filter((card) => {
    if (filter.element !== undefined && card.element !== filter.element) return false;
    if (filter.type !== undefined && card.type !== filter.type) return false;
    if (filter.maxCost !== undefined && card.cost > filter.maxCost) return false;
    if (filter.keyword !== undefined && !card.keywords.includes(filter.keyword)) return false;
    if (filter.legendary !== undefined && Boolean(card.legendary) !== filter.legendary) return false;
    if (query) {
      const texts = LANGS.map((lang) => cardTextIn(lang, card))
        .filter((entry) => entry !== undefined)
        .map((entry) => `${entry.name} ${entry.text}`)
        .join(' ');
      const haystack = normalize(`${texts} ${card.id}`);
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export type CardSort = 'cost' | 'name' | 'attack' | 'health';

/**
 * Sorts a copy of the list (the original is not touched).
 * cost: ascending; name: alphabetical; attack/health: descending
 * (the strongest cards first). Ties: alphabetical order.
 */
export function sortCards(cards: CardDef[], sort: CardSort): CardDef[] {
  const byName = (a: CardDef, b: CardDef) => cardName(a).localeCompare(cardName(b), dateLocale());
  const comparators: Record<CardSort, (a: CardDef, b: CardDef) => number> = {
    cost: (a, b) => a.cost - b.cost || byName(a, b),
    name: byName,
    attack: (a, b) => b.atk - a.atk || b.hp - a.hp || byName(a, b),
    health: (a, b) => b.hp - a.hp || b.atk - a.atk || byName(a, b),
  };
  return [...cards].sort(comparators[sort]);
}

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

/**
 * Purely cosmetic rarity for the collection: legendary for legendary cards,
 * otherwise deterministic from cost and land requirement (epic for the most
 * expensive/demanding, rare for the mid range, common for the rest). No gameplay
 * effect: the collection is complete.
 */
export function rarityOf(card: CardDef): Rarity {
  if (card.legendary) return 'legendary';
  if (card.cost >= 6 || (card.cost >= 5 && card.req >= 2)) return 'epic';
  if (card.cost >= 4 || card.req >= 2) return 'rare';
  return 'common';
}
