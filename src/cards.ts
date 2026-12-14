// Carte originali di Terre Vive. Nessun nome/testo è tratto da altri giochi.
// Nomi e testi NON stanno qui: sono localizzati in i18n.ts (CARD_TEXT, per
// id carta), così la stessa definizione serve inglese e italiano e gli id
// restano invariati per mazzi salvati e codici import/export.

export type Element = 'fuoco' | 'acqua' | 'natura' | 'deserto';
export type CardElement = Element | 'neutra';
export type Keyword =
  | 'scatto' // può muovere e attaccare nel turno di evocazione
  | 'volo' // può muovere su celle senza terra
  | 'provocazione' // i nemici adiacenti possono attaccare solo lei
  | 'distanza' // attacca fino a 3 esagoni; subisce contrattacco solo se adiacente
  | 'carica' // può muovere 2 volte per turno
  | 'scudo' // annulla il primo danno subito
  | 'struttura' // immobile, non attacca
  | 'ultimo-respiro' // effetto quando la creatura muore (vedi onDeath)
  | 'leggendaria'; // al massimo 1 copia nel mazzo (vedi legendary)

export type Effect =
  | { kind: 'danno'; amount: number; onlyCreature?: boolean; draw?: number } // creatura o dio
  | { kind: 'cura'; amount: number } // creatura o dio
  | { kind: 'pesca'; amount: number }
  // Creatura propria; draw/shield opzionali (Semi Magici, Miraggio).
  | { kind: 'potenzia'; atk: number; hp: number; draw?: number; shield?: boolean }
  | { kind: 'area-nemici'; amount: number }
  | { kind: 'area-tutti'; amount: number }
  | { kind: 'faeria'; amount: number }
  | { kind: 'cura-e-pesca'; amount: number }
  // Rimbalzo: una creatura nemica torna in mano al proprietario (Ondata).
  | { kind: 'rimbalzo' };

export type SummonEffect =
  | { kind: 'pesca'; amount: number }
  | { kind: 'faeria'; amount: number }
  | { kind: 'cura-dio'; amount: number }
  | { kind: 'danno-dio'; amount: number } // al dio nemico
  | { kind: 'danno-area-nemici'; amount: number }
  // Danni alla creatura nemica con più attacco (pareggio: ordine di plancia).
  | { kind: 'danno-creatura-piu-forte'; amount: number }
  | { kind: 'potenzia-altre'; atk: number; hp: number }
  // Evoca copie di una carta su terre proprie libere adiacenti (Madre della Foresta).
  | { kind: 'evoca-adiacenti'; cardId: string; amount: number };

/**
 * Ultimo Respiro: effetto alla morte della creatura, comunque avvenga
 * (combattimento, danni ad area, effetti di inizio turno...). Le morti
 * simultanee si risolvono in ordine di plancia (riga per riga): vedi
 * cleanup() in engine.ts.
 */
export type DeathEffect =
  | { kind: 'pesca'; amount: number }
  | { kind: 'faeria'; amount: number }
  | { kind: 'cura-dio'; amount: number }
  | { kind: 'danno-area-nemici'; amount: number }
  | { kind: 'potenzia-altre'; atk: number; hp: number }
  // Evoca una carta sulla casella della creatura morta se legale, altrimenti
  // su una terra propria libera adiacente, altrimenti nulla (Fenice Antica).
  | { kind: 'evoca-rinascita'; cardId: string };

export type TurnEffect =
  | { kind: 'faeria'; amount: number }
  | { kind: 'cura-dio'; amount: number }
  | { kind: 'cura-creature'; amount: number }
  | { kind: 'potenzia-creature'; atk: number; hp: number }
  | { kind: 'danno-area-nemici'; amount: number }
  | { kind: 'danno-dio'; amount: number }; // al dio nemico

export interface CardDef {
  id: string;
  /**
   * Non usato per la resa: nome e testo localizzati vengono da i18n.ts
   * (cardName/cardText). Campi opzionali mantenuti solo perché scene3d.ts
   * costruisce una CardDef di fallback con name/text.
   */
  name?: string;
  element: CardElement;
  type: 'creatura' | 'evento' | 'struttura';
  cost: number;
  /** Terre del proprio elemento richieste. */
  req: number;
  atk: number;
  hp: number;
  keywords: Keyword[];
  emoji: string;
  /** Vedi name: il testo localizzato è in i18n.ts. */
  text?: string;
  effect?: Effect;
  onSummon?: SummonEffect;
  /** Ultimo Respiro: effetto alla morte (parola chiave 'ultimo-respiro'). */
  onDeath?: DeathEffect;
  /** Uno o più effetti di inizio turno (strutture). */
  onTurnStart?: TurnEffect | TurnEffect[];
  /** Aura: +attacco alle creature proprie finché è in campo. */
  auraAtk?: number;
  /**
   * Aura: +vita alle ALTRE creature proprie finché è in campo (Bardo).
   * Applicata/rimossa da refreshAuras() in engine.ts: la rimozione non
   * uccide mai una creatura ferita (la vita scende al minimo a 1).
   */
  auraHp?: number;
  /** Leggendaria: al massimo 1 copia nel mazzo (validazione in decks.ts). */
  legendary?: boolean;
}

export const ELEMENT_INFO: Record<Element, { emoji: string; color: string }> = {
  fuoco: { emoji: '🔥', color: '#c94f2e' },
  acqua: { emoji: '💧', color: '#2e6fc9' },
  natura: { emoji: '🌿', color: '#2e8b4f' },
  deserto: { emoji: '🏜️', color: '#c9a13b' },
};

const c = (def: Partial<CardDef> & Pick<CardDef, 'id' | 'element' | 'type' | 'cost' | 'emoji'>): CardDef => ({
  req: 0,
  atk: 0,
  hp: 0,
  keywords: [],
  ...def,
});

export const CARDS: CardDef[] = [
  // ---- Neutre (17) ----
  c({ id: 'n-recluta', element: 'neutra', type: 'creatura', cost: 1, atk: 2, hp: 1, emoji: '🧑‍🌾' }),
  c({ id: 'n-guardiano', element: 'neutra', type: 'creatura', cost: 2, atk: 1, hp: 4, keywords: ['provocazione'], emoji: '🛡️' }),
  c({ id: 'n-falco', element: 'neutra', type: 'creatura', cost: 2, atk: 2, hp: 2, keywords: ['volo'], emoji: '🦅' }),
  c({ id: 'n-arciere', element: 'neutra', type: 'creatura', cost: 3, atk: 2, hp: 3, keywords: ['distanza'], emoji: '🏹' }),
  c({ id: 'n-bruto', element: 'neutra', type: 'creatura', cost: 3, atk: 3, hp: 4, emoji: '🧌' }),
  c({ id: 'n-saggia', element: 'neutra', type: 'creatura', cost: 3, atk: 2, hp: 3, emoji: '🧙', onSummon: { kind: 'pesca', amount: 1 } }),
  c({ id: 'n-cavaliere', element: 'neutra', type: 'creatura', cost: 4, atk: 4, hp: 3, keywords: ['scatto'], emoji: '🐎' }),
  c({ id: 'n-colosso', element: 'neutra', type: 'creatura', cost: 6, atk: 6, hp: 7, emoji: '🗿' }),
  c({ id: 'n-torre', element: 'neutra', type: 'struttura', cost: 3, atk: 0, hp: 5, keywords: ['struttura'], emoji: '🗼', onTurnStart: { kind: 'faeria', amount: 1 } }),
  c({ id: 'n-rifornimenti', element: 'neutra', type: 'evento', cost: 2, emoji: '🎒', effect: { kind: 'pesca', amount: 2 } }),
  c({ id: 'n-pozione', element: 'neutra', type: 'evento', cost: 1, emoji: '🧪', effect: { kind: 'cura', amount: 4 } }),
  c({ id: 'n-allenamento', element: 'neutra', type: 'evento', cost: 2, emoji: '💪', effect: { kind: 'potenzia', atk: 2, hp: 2 } }),
  c({ id: 'n-mercato', element: 'neutra', type: 'evento', cost: 1, emoji: '🪙', effect: { kind: 'faeria', amount: 2 } }),
  // Espansione
  c({ id: 'n-alchimista', element: 'neutra', type: 'creatura', cost: 3, atk: 2, hp: 3, keywords: ['ultimo-respiro'], emoji: '⚗️', onDeath: { kind: 'pesca', amount: 1 } }),
  c({ id: 'n-bardo', element: 'neutra', type: 'creatura', cost: 2, atk: 1, hp: 3, emoji: '🎶', auraHp: 1 }),
  c({ id: 'n-cacciatore', element: 'neutra', type: 'creatura', cost: 4, atk: 3, hp: 4, emoji: '🎯', onSummon: { kind: 'danno-creatura-piu-forte', amount: 2 } }),
  c({ id: 'n-regina', element: 'neutra', type: 'creatura', cost: 6, atk: 4, hp: 6, keywords: ['volo', 'leggendaria'], emoji: '👑', legendary: true, onSummon: { kind: 'potenzia-altre', atk: 1, hp: 1 } }),

  // ---- Fuoco (13) ----
  c({ id: 'f-imp', element: 'fuoco', type: 'creatura', cost: 1, req: 1, atk: 1, hp: 2, keywords: ['scatto'], emoji: '👺' }),
  c({ id: 'f-lanciere', element: 'fuoco', type: 'creatura', cost: 2, req: 1, atk: 3, hp: 1, emoji: '🌋' }),
  c({ id: 'f-draghetto', element: 'fuoco', type: 'creatura', cost: 3, req: 1, atk: 2, hp: 3, keywords: ['distanza'], emoji: '🐲' }),
  c({ id: 'f-fenice', element: 'fuoco', type: 'creatura', cost: 4, req: 2, atk: 4, hp: 2, keywords: ['volo'], emoji: '🦩', onSummon: { kind: 'danno-area-nemici', amount: 1 } }),
  c({ id: 'f-golem', element: 'fuoco', type: 'creatura', cost: 5, req: 2, atk: 5, hp: 5, emoji: '🔥' }),
  c({ id: 'f-forgia', element: 'fuoco', type: 'struttura', cost: 4, req: 1, atk: 0, hp: 3, keywords: ['struttura'], emoji: '⚒️', auraAtk: 1 }),
  c({ id: 'f-eruzione', element: 'fuoco', type: 'evento', cost: 4, req: 1, emoji: '💥', effect: { kind: 'danno', amount: 3 } }),
  c({ id: 'f-scintille', element: 'fuoco', type: 'evento', cost: 4, req: 2, emoji: '✨', effect: { kind: 'area-nemici', amount: 2 } }),
  // Espansione
  c({ id: 'f-salamandra', element: 'fuoco', type: 'creatura', cost: 2, req: 1, atk: 3, hp: 2, keywords: ['ultimo-respiro'], emoji: '🦎', onDeath: { kind: 'danno-area-nemici', amount: 1 } }),
  c({ id: 'f-piromante', element: 'fuoco', type: 'creatura', cost: 3, req: 1, atk: 2, hp: 3, keywords: ['distanza'], emoji: '🧨', onSummon: { kind: 'danno-dio', amount: 1 } }),
  c({ id: 'f-fenice-antica', element: 'fuoco', type: 'creatura', cost: 7, req: 3, atk: 6, hp: 5, keywords: ['volo', 'ultimo-respiro', 'leggendaria'], emoji: '🔥', legendary: true, onDeath: { kind: 'evoca-rinascita', cardId: 'f-fenice' } }),
  c({ id: 'f-vulcano-vivo', element: 'fuoco', type: 'struttura', cost: 5, req: 2, atk: 0, hp: 6, keywords: ['struttura'], emoji: '🌋', onTurnStart: { kind: 'danno-area-nemici', amount: 1 } }),
  c({ id: 'f-lama-brace', element: 'fuoco', type: 'evento', cost: 2, req: 1, emoji: '🗡️', effect: { kind: 'danno', amount: 3, onlyCreature: true, draw: 1 } }),

  // ---- Acqua (13) ----
  c({ id: 'a-ondina', element: 'acqua', type: 'creatura', cost: 1, req: 1, atk: 1, hp: 2, keywords: ['volo'], emoji: '🧜', onSummon: { kind: 'faeria', amount: 1 } }),
  c({ id: 'a-tartaruga', element: 'acqua', type: 'creatura', cost: 3, req: 1, atk: 2, hp: 7, keywords: ['provocazione'], emoji: '🐢' }),
  c({ id: 'a-serpente', element: 'acqua', type: 'creatura', cost: 3, req: 1, atk: 3, hp: 4, keywords: ['carica'], emoji: '🐍' }),
  c({ id: 'a-maga', element: 'acqua', type: 'creatura', cost: 4, req: 2, atk: 3, hp: 5, keywords: ['distanza'], emoji: '🔮', onSummon: { kind: 'pesca', amount: 1 } }),
  c({ id: 'a-leviatano', element: 'acqua', type: 'creatura', cost: 6, req: 2, atk: 7, hp: 7, emoji: '🐋' }),
  c({ id: 'a-faro', element: 'acqua', type: 'struttura', cost: 3, req: 1, atk: 0, hp: 5, keywords: ['struttura'], emoji: '🕯️', onTurnStart: { kind: 'cura-dio', amount: 1 } }),
  c({ id: 'a-getto', element: 'acqua', type: 'evento', cost: 2, req: 1, emoji: '❄️', effect: { kind: 'danno', amount: 2 } }),
  c({ id: 'a-marea', element: 'acqua', type: 'evento', cost: 3, req: 1, emoji: '🌊', effect: { kind: 'cura-e-pesca', amount: 5 } }),
  // Espansione
  c({ id: 'a-sirena', element: 'acqua', type: 'creatura', cost: 3, req: 1, atk: 2, hp: 4, keywords: ['ultimo-respiro'], emoji: '🧜‍♀️', onDeath: { kind: 'cura-dio', amount: 3 } }),
  c({ id: 'a-kraken', element: 'acqua', type: 'creatura', cost: 8, req: 3, atk: 8, hp: 8, keywords: ['carica', 'leggendaria'], emoji: '🦑', legendary: true }),
  c({ id: 'a-guardiano-marea', element: 'acqua', type: 'creatura', cost: 4, req: 2, atk: 3, hp: 6, keywords: ['scudo', 'provocazione'], emoji: '🦀' }),
  c({ id: 'a-fontana', element: 'acqua', type: 'struttura', cost: 3, req: 1, atk: 0, hp: 5, keywords: ['struttura'], emoji: '⛲', onTurnStart: [{ kind: 'faeria', amount: 1 }, { kind: 'cura-dio', amount: 1 }] }),
  c({ id: 'a-ondata', element: 'acqua', type: 'evento', cost: 3, req: 1, emoji: '🌀', effect: { kind: 'rimbalzo' } }),

  // ---- Natura (13) ----
  c({ id: 'v-orso', element: 'natura', type: 'creatura', cost: 2, req: 1, atk: 2, hp: 3, emoji: '🐻' }),
  c({ id: 'v-driade', element: 'natura', type: 'creatura', cost: 2, req: 1, atk: 1, hp: 3, emoji: '🌱', onSummon: { kind: 'cura-dio', amount: 2 } }),
  c({ id: 'v-cinghiale', element: 'natura', type: 'creatura', cost: 3, req: 1, atk: 4, hp: 3, keywords: ['carica'], emoji: '🐗' }),
  c({ id: 'v-lupo', element: 'natura', type: 'creatura', cost: 4, req: 2, atk: 4, hp: 4, emoji: '🐺', onSummon: { kind: 'potenzia-altre', atk: 1, hp: 1 } }),
  c({ id: 'v-albero', element: 'natura', type: 'creatura', cost: 5, req: 2, atk: 3, hp: 9, keywords: ['provocazione'], emoji: '🌳' }),
  c({ id: 'v-bosco', element: 'natura', type: 'struttura', cost: 4, req: 2, atk: 0, hp: 6, keywords: ['struttura'], emoji: '🍄', onTurnStart: { kind: 'potenzia-creature', atk: 0, hp: 1 } }),
  c({ id: 'v-crescita', element: 'natura', type: 'evento', cost: 2, req: 1, emoji: '🌿', effect: { kind: 'potenzia', atk: 2, hp: 3 } }),
  c({ id: 'v-radici', element: 'natura', type: 'evento', cost: 3, req: 2, emoji: '🪵', effect: { kind: 'danno', amount: 4, onlyCreature: true } }),
  // Espansione
  c({ id: 'v-cervo', element: 'natura', type: 'creatura', cost: 3, req: 1, atk: 3, hp: 3, keywords: ['carica', 'ultimo-respiro'], emoji: '🦌', onDeath: { kind: 'potenzia-altre', atk: 1, hp: 1 } }),
  c({ id: 'v-madre-foresta', element: 'natura', type: 'creatura', cost: 7, req: 3, atk: 5, hp: 9, keywords: ['provocazione', 'leggendaria'], emoji: '🐻‍❄️', legendary: true, onSummon: { kind: 'evoca-adiacenti', cardId: 'v-orso', amount: 2 } }),
  c({ id: 'v-spirito-foglia', element: 'natura', type: 'creatura', cost: 1, req: 1, atk: 1, hp: 1, keywords: ['volo', 'ultimo-respiro'], emoji: '🍃', onDeath: { kind: 'pesca', amount: 1 } }),
  c({ id: 'v-semi', element: 'natura', type: 'evento', cost: 2, req: 1, emoji: '🌰', effect: { kind: 'potenzia', atk: 1, hp: 3, draw: 1 } }),
  c({ id: 'v-tasso', element: 'natura', type: 'creatura', cost: 2, req: 1, atk: 2, hp: 4, keywords: ['scudo'], emoji: '🦡' }),

  // ---- Deserto (13) ----
  c({ id: 'd-scorpione', element: 'deserto', type: 'creatura', cost: 1, req: 1, atk: 3, hp: 1, keywords: ['scatto'], emoji: '🦂' }),
  c({ id: 'd-nomade', element: 'deserto', type: 'creatura', cost: 3, req: 1, atk: 3, hp: 4, keywords: ['distanza'], emoji: '🏜️' }),
  c({ id: 'd-predone', element: 'deserto', type: 'creatura', cost: 3, req: 1, atk: 4, hp: 3, keywords: ['carica'], emoji: '🥷' }),
  c({ id: 'd-golem', element: 'deserto', type: 'creatura', cost: 4, req: 2, atk: 4, hp: 7, keywords: ['scudo'], emoji: '🏺' }),
  c({ id: 'd-sfinge', element: 'deserto', type: 'creatura', cost: 5, req: 2, atk: 6, hp: 6, keywords: ['volo'], emoji: '🦁', onSummon: { kind: 'pesca', amount: 1 } }),
  c({ id: 'd-oasi', element: 'deserto', type: 'struttura', cost: 3, req: 1, atk: 0, hp: 6, keywords: ['struttura'], emoji: '🌴', onTurnStart: { kind: 'cura-creature', amount: 1 } }),
  c({ id: 'd-tesoro', element: 'deserto', type: 'evento', cost: 2, req: 1, emoji: '💎', effect: { kind: 'pesca', amount: 2 } }),
  c({ id: 'd-tempesta', element: 'deserto', type: 'evento', cost: 3, req: 2, emoji: '🌪️', effect: { kind: 'area-tutti', amount: 3 } }),
  // Espansione
  c({ id: 'd-ginn', element: 'deserto', type: 'creatura', cost: 6, req: 2, atk: 5, hp: 5, keywords: ['volo', 'leggendaria'], emoji: '🧞', legendary: true, onSummon: { kind: 'pesca', amount: 2 } }),
  c({ id: 'd-sciacallo', element: 'deserto', type: 'creatura', cost: 2, req: 1, atk: 3, hp: 2, keywords: ['scatto', 'ultimo-respiro'], emoji: '🐺', onDeath: { kind: 'faeria', amount: 1 } }),
  c({ id: 'd-custode', element: 'deserto', type: 'creatura', cost: 3, req: 1, atk: 2, hp: 5, keywords: ['ultimo-respiro'], emoji: '🗝️', onDeath: { kind: 'pesca', amount: 2 } }),
  c({ id: 'd-miraggio', element: 'deserto', type: 'evento', cost: 2, req: 1, emoji: '✨', effect: { kind: 'potenzia', atk: 1, hp: 1, shield: true } }),
  c({ id: 'd-obelisco', element: 'deserto', type: 'struttura', cost: 4, req: 2, atk: 0, hp: 7, keywords: ['struttura', 'provocazione'], emoji: '🗿', onTurnStart: { kind: 'danno-dio', amount: 1 } }),
];

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((card) => [card.id, card]));

/**
 * Mazzi pre-costruiti da 28 carte (18 elementali + 10 neutre), aggiornati
 * con l'espansione: includono carte nuove e la leggendaria dell'elemento
 * (Regina delle Isole nel mazzo Deserto) in 1 copia, come da validazione.
 */
const PREBUILT_DECKS: Record<Element, string[]> = {
  fuoco: [
    'f-imp', 'f-imp', 'f-lanciere', 'f-lanciere', 'f-draghetto', 'f-draghetto',
    'f-salamandra', 'f-salamandra', 'f-piromante', 'f-piromante', 'f-fenice',
    'f-forgia', 'f-vulcano-vivo', 'f-eruzione', 'f-eruzione', 'f-scintille',
    'f-lama-brace', 'f-fenice-antica',
    'n-recluta', 'n-recluta', 'n-falco', 'n-bruto', 'n-cacciatore',
    'n-alchimista', 'n-saggia', 'n-mercato', 'n-allenamento', 'n-cavaliere',
  ],
  acqua: [
    'a-ondina', 'a-ondina', 'a-tartaruga', 'a-tartaruga', 'a-serpente',
    'a-serpente', 'a-sirena', 'a-sirena', 'a-maga', 'a-guardiano-marea',
    'a-leviatano', 'a-kraken', 'a-faro', 'a-fontana', 'a-getto', 'a-getto',
    'a-ondata', 'a-marea',
    'n-guardiano', 'n-guardiano', 'n-bardo', 'n-arciere', 'n-arciere',
    'n-saggia', 'n-alchimista', 'n-rifornimenti', 'n-pozione', 'n-torre',
  ],
  natura: [
    'v-orso', 'v-orso', 'v-driade', 'v-driade', 'v-spirito-foglia',
    'v-spirito-foglia', 'v-tasso', 'v-tasso', 'v-cinghiale', 'v-cinghiale',
    'v-cervo', 'v-lupo', 'v-albero', 'v-madre-foresta', 'v-bosco',
    'v-crescita', 'v-semi', 'v-radici',
    'n-recluta', 'n-guardiano', 'n-bruto', 'n-bruto', 'n-bardo',
    'n-cacciatore', 'n-allenamento', 'n-saggia', 'n-colosso', 'n-mercato',
  ],
  deserto: [
    'd-scorpione', 'd-scorpione', 'd-sciacallo', 'd-sciacallo', 'd-nomade',
    'd-nomade', 'd-predone', 'd-custode', 'd-custode', 'd-golem', 'd-sfinge',
    'd-ginn', 'd-oasi', 'd-obelisco', 'd-tesoro', 'd-tempesta', 'd-miraggio',
    'd-miraggio',
    'n-recluta', 'n-bruto', 'n-arciere', 'n-guardiano', 'n-regina',
    'n-alchimista', 'n-rifornimenti', 'n-mercato', 'n-cavaliere', 'n-colosso',
  ],
};

export function buildDeck(element: Element): string[] {
  return [...PREBUILT_DECKS[element]];
}
