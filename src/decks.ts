// Logica pura di deckbuilder e collezione di Terre Vive.
// Nessuna dipendenza da UI o storage: tutto è testabile in isolamento.
import {
  CARDS,
  CARD_BY_ID,
  buildDeck,
  type CardDef,
  type CardElement,
  type Element,
  type Keyword,
} from './cards';
import {
  LANGS,
  LocalizedError,
  cardName,
  cardTextIn,
  dateLocale,
  t,
  type Message,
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
/** Le carte leggendarie possono stare nel mazzo in al massimo 1 copia. */
export const MAX_LEGENDARY_COPIES = 1;

/** Copie massime di una carta nel mazzo (1 per le leggendarie, 3 per le altre). */
export function maxCopiesOf(card: CardDef): number {
  return card.legendary ? MAX_LEGENDARY_COPIES : MAX_COPIES;
}

const ELEMENTS: Element[] = ['fuoco', 'acqua', 'natura', 'deserto'];

const isElement = (value: unknown): value is Element =>
  typeof value === 'string' && (ELEMENTS as string[]).includes(value);

/** Genera un id univoco per un mazzo personalizzato nuovo. */
export function newDeckId(): string {
  return `mazzo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------- validazione ----------

export interface DeckValidation {
  ok: boolean;
  /** Errori come messaggi {key, params}: la UI li rende nella lingua corrente. */
  errors: Message[];
}

/**
 * Regole di costruzione: esattamente 28 carte, al massimo 3 copie della
 * stessa carta (1 per le leggendarie), solo carte esistenti, solo carte
 * neutre o dell'elemento del mazzo. Gli errori sono messaggi
 * localizzabili (vedi i18n.ts).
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

// ---------- statistiche del mazzo ----------

export interface DeckStats {
  total: number;
  byElement: Record<CardElement, number>;
  byType: Record<CardDef['type'], number>;
  /** Conteggio per costo: indici 0..6 per i costi esatti, indice 7 per costo 7+. */
  curve: number[];
  /** Costo medio delle carte conosciute (0 se il mazzo è vuoto). */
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
  const byType: Record<CardDef['type'], number> = { creatura: 0, evento: 0, struttura: 0 };
  const curve = new Array<number>(8).fill(0);
  let known = 0;
  let costSum = 0;

  for (const id of cards) {
    const def = CARD_BY_ID[id];
    if (!def) continue; // le carte sconosciute contano in total, non nelle statistiche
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

// ---------- codice mazzo condivisibile ----------
// Formato: "TV1." + base64url(JSON { n: nome, e: elemento, c: [id carta...] }).
// Codifica/decodifica base64url e UTF-8 fatte a mano: identiche in browser e Node.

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

/** Esporta un mazzo come codice testuale copiabile (es. "TV1.eyJuIjoi..."). */
export function exportDeckCode(deck: Pick<SavedDeck, 'name' | 'element' | 'cards'>): string {
  const payload = JSON.stringify({ n: deck.name, e: deck.element, c: deck.cards });
  return DECK_CODE_PREFIX + bytesToBase64Url(new TextEncoder().encode(payload));
}

/**
 * Importa un codice mazzo. Il mazzo importato riceve un id nuovo.
 * Lancia un LocalizedError se il codice è malformato o se il mazzo non
 * rispetta le regole di costruzione.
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

// ---------- mazzi pre-costruiti ----------

/**
 * I 4 mazzi pre-costruiti, uno per elemento. updatedAt è 0: sono preset,
 * non vanno salvati nello storage (vedi storage.ts).
 */
export function presetDecks(): SavedDeck[] {
  return ELEMENTS.map((element) => ({
    id: `preset-${element}`,
    name: t('decks.presetName', { element }),
    element,
    cards: buildDeck(element),
    updatedAt: 0,
  }));
}

// ---------- collezione: filtri, ordinamento, rarità ----------

export interface CardFilter {
  /** Testo libero cercato in nome/testo (inglese e italiano) e id (ignora maiuscole e accenti). */
  query?: string;
  element?: CardElement;
  type?: CardDef['type'];
  /** Costo massimo incluso. */
  maxCost?: number;
  keyword?: Keyword;
  /** true = solo leggendarie, false = solo non leggendarie. */
  legendary?: boolean;
}

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Filtra la collezione completa (CARDS). I criteri assenti non filtrano. */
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

export type CardSort = 'costo' | 'nome' | 'attacco' | 'vita';

/**
 * Ordina una copia dell'elenco (l'originale non viene toccato).
 * costo: crescente; nome: alfabetico; attacco/vita: decrescente
 * (le carte più forti prima). A parità, ordine alfabetico.
 */
export function sortCards(cards: CardDef[], sort: CardSort): CardDef[] {
  const byName = (a: CardDef, b: CardDef) => cardName(a).localeCompare(cardName(b), dateLocale());
  const comparators: Record<CardSort, (a: CardDef, b: CardDef) => number> = {
    costo: (a, b) => a.cost - b.cost || byName(a, b),
    nome: byName,
    attacco: (a, b) => b.atk - a.atk || b.hp - a.hp || byName(a, b),
    vita: (a, b) => b.hp - a.hp || b.atk - a.atk || byName(a, b),
  };
  return [...cards].sort(comparators[sort]);
}

export type Rarity = 'comune' | 'rara' | 'epica' | 'leggendaria';

/**
 * Rarità puramente cosmetica per la collezione: leggendaria per le carte
 * leggendarie, altrimenti deterministica da costo e requisito di terre
 * (epica per le più costose/impegnative, rara per la fascia media, comune
 * per le altre). Nessun effetto sul gameplay: la collezione è completa.
 */
export function rarityOf(card: CardDef): Rarity {
  if (card.legendary) return 'leggendaria';
  if (card.cost >= 6 || (card.cost >= 5 && card.req >= 2)) return 'epica';
  if (card.cost >= 4 || card.req >= 2) return 'rara';
  return 'comune';
}
