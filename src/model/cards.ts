// Original cards of Terre Vive. No name or text is taken from other games.
// Names and texts are NOT here: they are localized in i18n.ts (CARD_TEXT, keyed
// by card id), so the same definition serves English and Italian, and the ids
// stay unchanged for saved decks and import/export codes.

// Element and CardElement values are persisted (saved decks, deck codes,
// stats): the Italian values are kept for save compatibility.
export type Element = 'fuoco' | 'acqua' | 'natura' | 'deserto';
export type CardElement = Element | 'neutra';
export type Keyword =
  | 'haste' // can move and attack on the turn it is summoned
  | 'flying' // can move onto cells without land
  | 'taunt' // adjacent enemies can only attack this creature
  | 'ranged' // attacks up to 3 hexes; takes the counterattack only if adjacent
  | 'charge' // can move twice per turn
  | 'shield' // cancels the first damage taken
  | 'structure' // immobile, does not attack
  | 'last-breath' // effect when the creature dies (see onDeath)
  | 'wellspring' // effect when it harvests a well (see onHarvest)
  | 'raise' // creates lands on free sea cells
  | 'push' // moves an enemy creature one hex away from your god
  | 'legendary'; // at most 1 copy in a deck (see legendary)

export type Effect =
  | { kind: 'damage'; amount: number; onlyCreature?: boolean; draw?: number; push?: boolean } // creature or god
  | { kind: 'heal'; amount: number } // creature or god
  | { kind: 'draw'; amount: number }
  // Own creature; draw/shield optional (Magic Seeds, Mirage).
  | { kind: 'empower'; atk: number; hp: number; draw?: number; shield?: boolean }
  | { kind: 'area-enemies'; amount: number }
  | { kind: 'area-all'; amount: number }
  | { kind: 'elixir'; amount: number }
  | { kind: 'heal-and-draw'; amount: number }
  // Bounce: an enemy creature returns to its owner's hand (Wave).
  | { kind: 'bounce' }
  // Moves an enemy creature one hex away from your god (see pushCreature).
  | { kind: 'push'; draw?: number }
  // Creates lands of the card's element: the target cell, then cells next to it.
  | { kind: 'raise-land'; amount: number; draw?: number }
  // Turns one of your neutral lands into a land of your element (Wandering Market).
  | { kind: 'convert-land' };

export type SummonEffect =
  | { kind: 'draw'; amount: number }
  | { kind: 'elixir'; amount: number }
  | { kind: 'heal-god'; amount: number }
  | { kind: 'damage-god'; amount: number } // to the enemy god
  | { kind: 'damage-area-enemies'; amount: number }
  // Damage to the enemy creature with the highest attack (tie: board order).
  | { kind: 'damage-strongest-creature'; amount: number }
  | { kind: 'empower-others'; atk: number; hp: number }
  // Summon copies of a card on free own adjacent lands (Forest Mother).
  | { kind: 'summon-adjacent'; cardId: string; amount: number }
  // Lands of the card's element on free sea cells next to the creature.
  | { kind: 'raise-land'; amount: number }
  | { kind: 'push-adjacent' };

/** Wellspring: effect when this creature is the one harvesting a well. */
export type HarvestEffect =
  | { kind: 'draw'; amount: number }
  | { kind: 'empower-self'; atk: number; hp: number };

/**
 * Last Breath: effect when the creature dies, however it happens
 * (combat, area damage, start-of-turn effects...). Simultaneous deaths
 * resolve in board order (row by row): see
 * cleanup() in engine.ts.
 */
export type DeathEffect =
  | { kind: 'draw'; amount: number }
  | { kind: 'elixir'; amount: number }
  | { kind: 'heal-god'; amount: number }
  | { kind: 'damage-area-enemies'; amount: number }
  | { kind: 'empower-others'; atk: number; hp: number }
  // Summon a card on the dead creature's cell if legal, otherwise on a
  // free own adjacent land, otherwise nothing (Ancient Phoenix).
  | { kind: 'summon-rebirth'; cardId: string };

export type TurnEffect =
  | { kind: 'elixir'; amount: number }
  | { kind: 'heal-god'; amount: number }
  | { kind: 'heal-creatures'; amount: number }
  | { kind: 'empower-creatures'; atk: number; hp: number }
  | { kind: 'damage-area-enemies'; amount: number }
  | { kind: 'damage-god'; amount: number }; // to the enemy god

export interface CardDef {
  id: string;
  element: CardElement;
  type: 'creature' | 'event' | 'structure';
  cost: number;
  /** Lands of its own element required. */
  req: number;
  atk: number;
  hp: number;
  keywords: Keyword[];
  emoji: string;
  effect?: Effect;
  onSummon?: SummonEffect;
  /** Last Breath: effect on death (keyword 'last-breath'). */
  onDeath?: DeathEffect;
  /** Wellspring: effect when it harvests a well (keyword 'wellspring'). */
  onHarvest?: HarvestEffect;
  /** One or more start-of-turn effects (structures). */
  onTurnStart?: TurnEffect | TurnEffect[];
  /** Aura: +attack to own creatures while it is on the board. */
  auraAtk?: number;
  /**
   * Aura: +life to the OTHER own creatures while it is on the board (Bard).
   * Applied and removed by refreshAuras() in engine.ts: removal never kills
   * a wounded creature (life drops to a minimum of 1).
   */
  auraHp?: number;
  /** Legendary: at most 1 copy in a deck (validated in decks.ts). */
  legendary?: boolean;
  /** Expansion: card added after the base set (collection and deckbuilder filter). */
  expansion?: boolean;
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
  // ---- Neutral (19) ----
  c({ id: 'n-recluta', element: 'neutra', type: 'creature', cost: 1, atk: 2, hp: 1, emoji: '🧑‍🌾' }),
  c({ id: 'n-guardiano', element: 'neutra', type: 'creature', cost: 2, atk: 1, hp: 4, keywords: ['taunt'], emoji: '🛡️' }),
  c({ id: 'n-falco', element: 'neutra', type: 'creature', cost: 2, atk: 2, hp: 2, keywords: ['flying'], emoji: '🦅' }),
  c({ id: 'n-arciere', element: 'neutra', type: 'creature', cost: 3, atk: 2, hp: 3, keywords: ['ranged'], emoji: '🏹' }),
  c({ id: 'n-bruto', element: 'neutra', type: 'creature', cost: 3, atk: 3, hp: 4, emoji: '🧌' }),
  c({ id: 'n-saggia', element: 'neutra', type: 'creature', cost: 3, atk: 2, hp: 3, emoji: '🧙', onSummon: { kind: 'draw', amount: 1 } }),
  c({ id: 'n-cavaliere', element: 'neutra', type: 'creature', cost: 4, atk: 4, hp: 3, keywords: ['haste'], emoji: '🐎' }),
  c({ id: 'n-colosso', element: 'neutra', type: 'creature', cost: 6, atk: 6, hp: 7, emoji: '🗿' }),
  c({ id: 'n-torre', element: 'neutra', type: 'structure', cost: 3, atk: 0, hp: 5, keywords: ['structure'], emoji: '🗼', onTurnStart: { kind: 'elixir', amount: 1 } }),
  c({ id: 'n-rifornimenti', element: 'neutra', type: 'event', cost: 2, emoji: '🎒', effect: { kind: 'draw', amount: 2 } }),
  c({ id: 'n-pozione', element: 'neutra', type: 'event', cost: 1, emoji: '🧪', effect: { kind: 'heal', amount: 4 } }),
  c({ id: 'n-allenamento', element: 'neutra', type: 'event', cost: 2, emoji: '💪', effect: { kind: 'empower', atk: 2, hp: 2 } }),
  c({ id: 'n-mercato', element: 'neutra', type: 'event', cost: 1, emoji: '🪙', effect: { kind: 'convert-land' } }),
  // Expansion
  c({ id: 'n-alchimista', expansion: true, element: 'neutra', type: 'creature', cost: 3, atk: 2, hp: 3, keywords: ['last-breath'], emoji: '⚗️', onDeath: { kind: 'draw', amount: 1 } }),
  c({ id: 'n-bardo', expansion: true, element: 'neutra', type: 'creature', cost: 2, atk: 1, hp: 3, emoji: '🎶', auraHp: 1 }),
  c({ id: 'n-cacciatore', expansion: true, element: 'neutra', type: 'creature', cost: 4, atk: 3, hp: 4, emoji: '🎯', onSummon: { kind: 'damage-strongest-creature', amount: 2 } }),
  c({ id: 'n-regina', expansion: true, element: 'neutra', type: 'creature', cost: 6, atk: 4, hp: 6, keywords: ['flying', 'legendary'], emoji: '👑', legendary: true, onSummon: { kind: 'empower-others', atk: 1, hp: 1 } }),
  // Wells and tides
  c({ id: 'n-cartografa', expansion: true, element: 'neutra', type: 'creature', cost: 2, atk: 1, hp: 3, keywords: ['raise'], emoji: '🗺️', onSummon: { kind: 'raise-land', amount: 1 } }),
  c({ id: 'n-ariete', expansion: true, element: 'neutra', type: 'creature', cost: 4, atk: 4, hp: 4, keywords: ['push'], emoji: '🐏', onSummon: { kind: 'push-adjacent' } }),

  // ---- Fire (15) ----
  c({ id: 'f-imp', element: 'fuoco', type: 'creature', cost: 1, req: 1, atk: 1, hp: 2, keywords: ['haste'], emoji: '👺' }),
  c({ id: 'f-lanciere', element: 'fuoco', type: 'creature', cost: 2, req: 1, atk: 3, hp: 1, emoji: '🌋' }),
  c({ id: 'f-draghetto', element: 'fuoco', type: 'creature', cost: 3, req: 1, atk: 2, hp: 3, keywords: ['ranged'], emoji: '🐲' }),
  c({ id: 'f-fenice', element: 'fuoco', type: 'creature', cost: 5, req: 2, atk: 4, hp: 2, keywords: ['flying'], emoji: '🦩', onSummon: { kind: 'damage-area-enemies', amount: 1 } }),
  c({ id: 'f-golem', element: 'fuoco', type: 'creature', cost: 5, req: 2, atk: 5, hp: 6, emoji: '🔥' }),
  c({ id: 'f-forgia', element: 'fuoco', type: 'structure', cost: 5, req: 1, atk: 0, hp: 3, keywords: ['structure'], emoji: '⚒️', auraAtk: 1 }),
  c({ id: 'f-eruzione', element: 'fuoco', type: 'event', cost: 4, req: 1, emoji: '💥', effect: { kind: 'damage', amount: 3 } }),
  c({ id: 'f-scintille', element: 'fuoco', type: 'event', cost: 5, req: 2, emoji: '✨', effect: { kind: 'area-enemies', amount: 2 } }),
  // Expansion
  c({ id: 'f-salamandra', expansion: true, element: 'fuoco', type: 'creature', cost: 2, req: 1, atk: 3, hp: 2, keywords: ['last-breath'], emoji: '🦎', onDeath: { kind: 'damage-area-enemies', amount: 1 } }),
  c({ id: 'f-piromante', expansion: true, element: 'fuoco', type: 'creature', cost: 3, req: 1, atk: 2, hp: 3, keywords: ['ranged'], emoji: '🧨', onSummon: { kind: 'damage-god', amount: 1 } }),
  c({ id: 'f-fenice-antica', expansion: true, element: 'fuoco', type: 'creature', cost: 8, req: 3, atk: 5, hp: 5, keywords: ['flying', 'last-breath', 'legendary'], emoji: '🔥', legendary: true, onDeath: { kind: 'summon-rebirth', cardId: 'f-fenice' } }),
  c({ id: 'f-vulcano-vivo', expansion: true, element: 'fuoco', type: 'structure', cost: 6, req: 2, atk: 0, hp: 3, keywords: ['structure'], emoji: '🌋', onTurnStart: { kind: 'damage-area-enemies', amount: 1 } }),
  c({ id: 'f-minatore', expansion: true, element: 'fuoco', type: 'creature', cost: 3, req: 1, atk: 3, hp: 3, keywords: ['raise'], emoji: '⛏️', onSummon: { kind: 'raise-land', amount: 1 } }),
  c({ id: 'f-cometa', expansion: true, element: 'fuoco', type: 'event', cost: 3, req: 1, keywords: ['push'], emoji: '☄️', effect: { kind: 'damage', amount: 2, onlyCreature: true, push: true } }),
  c({ id: 'f-lama-brace', expansion: true, element: 'fuoco', type: 'event', cost: 3, req: 1, emoji: '🗡️', effect: { kind: 'damage', amount: 3, onlyCreature: true, draw: 1 } }),

  // ---- Water (15) ----
  c({ id: 'a-ondina', element: 'acqua', type: 'creature', cost: 1, req: 1, atk: 1, hp: 2, keywords: ['flying'], emoji: '🧜', onSummon: { kind: 'elixir', amount: 1 } }),
  c({ id: 'a-tartaruga', element: 'acqua', type: 'creature', cost: 3, req: 1, atk: 3, hp: 7, keywords: ['taunt'], emoji: '🐢' }),
  c({ id: 'a-serpente', element: 'acqua', type: 'creature', cost: 3, req: 1, atk: 3, hp: 5, keywords: ['charge'], emoji: '🐍' }),
  c({ id: 'a-maga', element: 'acqua', type: 'creature', cost: 4, req: 2, atk: 3, hp: 6, keywords: ['ranged'], emoji: '🔮', onSummon: { kind: 'draw', amount: 1 } }),
  c({ id: 'a-leviatano', element: 'acqua', type: 'creature', cost: 6, req: 2, atk: 7, hp: 7, emoji: '🐋' }),
  c({ id: 'a-faro', element: 'acqua', type: 'structure', cost: 3, req: 1, atk: 0, hp: 5, keywords: ['structure'], emoji: '🕯️', onTurnStart: { kind: 'heal-god', amount: 2 } }),
  c({ id: 'a-getto', element: 'acqua', type: 'event', cost: 2, req: 1, emoji: '❄️', effect: { kind: 'damage', amount: 3 } }),
  c({ id: 'a-marea', element: 'acqua', type: 'event', cost: 2, req: 1, emoji: '🌊', effect: { kind: 'heal-and-draw', amount: 5 } }),
  // Expansion
  c({ id: 'a-sirena', expansion: true, element: 'acqua', type: 'creature', cost: 3, req: 1, atk: 3, hp: 4, keywords: ['last-breath'], emoji: '🧜‍♀️', onDeath: { kind: 'heal-god', amount: 4 } }),
  c({ id: 'a-kraken', expansion: true, element: 'acqua', type: 'creature', cost: 7, req: 3, atk: 8, hp: 8, keywords: ['charge', 'legendary'], emoji: '🦑', legendary: true }),
  c({ id: 'a-guardiano-marea', expansion: true, element: 'acqua', type: 'creature', cost: 4, req: 2, atk: 3, hp: 6, keywords: ['shield', 'taunt'], emoji: '🦀' }),
  c({ id: 'a-fontana', expansion: true, element: 'acqua', type: 'structure', cost: 3, req: 1, atk: 0, hp: 6, keywords: ['structure'], emoji: '⛲', onTurnStart: [{ kind: 'elixir', amount: 1 }, { kind: 'heal-god', amount: 1 }] }),
  c({ id: 'a-rana', expansion: true, element: 'acqua', type: 'creature', cost: 2, req: 1, atk: 2, hp: 3, keywords: ['wellspring'], emoji: '🐸', onHarvest: { kind: 'empower-self', atk: 1, hp: 1 } }),
  c({ id: 'a-corrente', expansion: true, element: 'acqua', type: 'event', cost: 1, req: 1, keywords: ['push'], emoji: '🌬️', effect: { kind: 'push', draw: 1 } }),
  c({ id: 'a-ondata', expansion: true, element: 'acqua', type: 'event', cost: 2, req: 1, emoji: '🌀', effect: { kind: 'bounce' } }),

  // ---- Nature (15) ----
  c({ id: 'v-orso', element: 'natura', type: 'creature', cost: 2, req: 1, atk: 3, hp: 4, emoji: '🐻' }),
  c({ id: 'v-driade', element: 'natura', type: 'creature', cost: 2, req: 1, atk: 2, hp: 4, emoji: '🌱', onSummon: { kind: 'heal-god', amount: 2 } }),
  c({ id: 'v-cinghiale', element: 'natura', type: 'creature', cost: 3, req: 1, atk: 4, hp: 4, keywords: ['charge'], emoji: '🐗' }),
  c({ id: 'v-lupo', element: 'natura', type: 'creature', cost: 4, req: 2, atk: 4, hp: 4, emoji: '🐺', onSummon: { kind: 'empower-others', atk: 1, hp: 1 } }),
  c({ id: 'v-albero', element: 'natura', type: 'creature', cost: 5, req: 2, atk: 4, hp: 9, keywords: ['taunt'], emoji: '🌳' }),
  c({ id: 'v-bosco', element: 'natura', type: 'structure', cost: 4, req: 2, atk: 0, hp: 6, keywords: ['structure'], emoji: '🍄', onTurnStart: { kind: 'empower-creatures', atk: 0, hp: 1 } }),
  c({ id: 'v-crescita', element: 'natura', type: 'event', cost: 2, req: 1, emoji: '🌿', effect: { kind: 'empower', atk: 2, hp: 3 } }),
  c({ id: 'v-radici', element: 'natura', type: 'event', cost: 2, req: 2, emoji: '🪵', effect: { kind: 'damage', amount: 4, onlyCreature: true } }),
  // Expansion
  c({ id: 'v-cervo', expansion: true, element: 'natura', type: 'creature', cost: 3, req: 1, atk: 3, hp: 4, keywords: ['charge', 'last-breath'], emoji: '🦌', onDeath: { kind: 'empower-others', atk: 1, hp: 1 } }),
  c({ id: 'v-madre-foresta', expansion: true, element: 'natura', type: 'creature', cost: 7, req: 3, atk: 5, hp: 9, keywords: ['taunt', 'legendary'], emoji: '🐻‍❄️', legendary: true, onSummon: { kind: 'summon-adjacent', cardId: 'v-orso', amount: 2 } }),
  c({ id: 'v-spirito-foglia', expansion: true, element: 'natura', type: 'creature', cost: 1, req: 1, atk: 1, hp: 2, keywords: ['flying', 'last-breath'], emoji: '🍃', onDeath: { kind: 'draw', amount: 1 } }),
  c({ id: 'v-semi', expansion: true, element: 'natura', type: 'event', cost: 2, req: 1, emoji: '🌰', effect: { kind: 'empower', atk: 1, hp: 3, draw: 1 } }),
  c({ id: 'v-ape', expansion: true, element: 'natura', type: 'creature', cost: 3, req: 1, atk: 2, hp: 4, keywords: ['flying', 'wellspring'], emoji: '🐝', onHarvest: { kind: 'empower-self', atk: 1, hp: 1 } }),
  c({ id: 'v-germoglio', expansion: true, element: 'natura', type: 'event', cost: 2, req: 1, keywords: ['raise'], emoji: '🌾', effect: { kind: 'raise-land', amount: 2, draw: 1 } }),
  c({ id: 'v-tasso', expansion: true, element: 'natura', type: 'creature', cost: 2, req: 1, atk: 2, hp: 4, keywords: ['shield'], emoji: '🦡' }),

  // ---- Desert (15) ----
  c({ id: 'd-scorpione', element: 'deserto', type: 'creature', cost: 1, req: 1, atk: 2, hp: 2, keywords: ['haste'], emoji: '🦂' }),
  c({ id: 'd-nomade', element: 'deserto', type: 'creature', cost: 3, req: 1, atk: 3, hp: 3, keywords: ['ranged'], emoji: '🏜️' }),
  c({ id: 'd-predone', element: 'deserto', type: 'creature', cost: 3, req: 1, atk: 4, hp: 3, keywords: ['charge'], emoji: '🥷' }),
  c({ id: 'd-golem', element: 'deserto', type: 'creature', cost: 4, req: 2, atk: 4, hp: 5, keywords: ['shield'], emoji: '🏺' }),
  c({ id: 'd-sfinge', element: 'deserto', type: 'creature', cost: 6, req: 2, atk: 5, hp: 6, keywords: ['flying'], emoji: '🦁', onSummon: { kind: 'draw', amount: 1 } }),
  c({ id: 'd-oasi', element: 'deserto', type: 'structure', cost: 3, req: 1, atk: 0, hp: 6, keywords: ['structure'], emoji: '🌴', onTurnStart: { kind: 'heal-creatures', amount: 2 } }),
  c({ id: 'd-tesoro', element: 'deserto', type: 'event', cost: 1, req: 2, emoji: '💎', effect: { kind: 'draw', amount: 2 } }),
  c({ id: 'd-tempesta', element: 'deserto', type: 'event', cost: 3, req: 2, emoji: '🌪️', effect: { kind: 'area-all', amount: 3 } }),
  // Expansion
  c({ id: 'd-ginn', expansion: true, element: 'deserto', type: 'creature', cost: 6, req: 2, atk: 5, hp: 6, keywords: ['flying', 'legendary'], emoji: '🧞', legendary: true, onSummon: { kind: 'draw', amount: 2 } }),
  c({ id: 'd-sciacallo', expansion: true, element: 'deserto', type: 'creature', cost: 2, req: 1, atk: 3, hp: 2, keywords: ['haste', 'last-breath'], emoji: '🐺', onDeath: { kind: 'elixir', amount: 1 } }),
  c({ id: 'd-custode', expansion: true, element: 'deserto', type: 'creature', cost: 3, req: 1, atk: 2, hp: 5, keywords: ['last-breath'], emoji: '🗝️', onDeath: { kind: 'draw', amount: 1 } }),
  c({ id: 'd-miraggio', expansion: true, element: 'deserto', type: 'event', cost: 2, req: 1, emoji: '✨', effect: { kind: 'empower', atk: 1, hp: 1, shield: true } }),
  c({ id: 'd-rabdomante', expansion: true, element: 'deserto', type: 'creature', cost: 3, req: 1, atk: 3, hp: 4, keywords: ['wellspring'], emoji: '🪄', onHarvest: { kind: 'draw', amount: 1 } }),
  c({ id: 'd-verme', expansion: true, element: 'deserto', type: 'creature', cost: 5, req: 2, atk: 5, hp: 6, keywords: ['push'], emoji: '🪱', onSummon: { kind: 'push-adjacent' } }),
  c({ id: 'd-obelisco', expansion: true, element: 'deserto', type: 'structure', cost: 3, req: 2, atk: 0, hp: 5, keywords: ['structure', 'taunt'], emoji: '🗿', onTurnStart: { kind: 'damage-god', amount: 1 } }),
];

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((card) => [card.id, card]));

/**
 * Prebuilt 28-card decks (18 elemental + 10 neutral), updated with the expansion:
 * they include new cards and the element's legendary (Queen of the Isles in the
 * Desert deck) as 1 copy, as validation requires.
 */
const PREBUILT_DECKS: Record<Element, string[]> = {
  fuoco: [
    'f-imp', 'f-imp', 'f-lanciere', 'f-lanciere', 'f-draghetto', 'f-draghetto',
    'f-minatore', 'f-salamandra', 'f-cometa', 'f-piromante', 'f-fenice',
    'f-forgia', 'f-golem', 'f-salamandra', 'f-eruzione', 'f-cometa',
    'f-lama-brace', 'f-fenice-antica',
    'n-recluta', 'n-recluta', 'n-falco', 'n-ariete', 'n-cacciatore',
    'n-alchimista', 'n-saggia', 'n-mercato', 'n-allenamento', 'n-cavaliere',
  ],
  acqua: [
    'a-ondina', 'a-ondina', 'a-rana', 'a-tartaruga', 'a-serpente',
    'a-serpente', 'a-rana', 'a-sirena', 'a-maga', 'a-guardiano-marea',
    'a-leviatano', 'a-kraken', 'a-guardiano-marea', 'a-fontana', 'a-getto', 'a-getto',
    'a-ondata', 'a-corrente',
    'n-guardiano', 'n-guardiano', 'n-bardo', 'n-arciere', 'n-arciere',
    'n-saggia', 'n-alchimista', 'n-rifornimenti', 'n-cartografa', 'n-torre',
  ],
  natura: [
    'v-orso', 'v-orso', 'v-ape', 'v-driade', 'v-spirito-foglia',
    'v-spirito-foglia', 'v-tasso', 'v-tasso', 'v-cinghiale', 'v-cinghiale',
    'v-cervo', 'v-lupo', 'v-albero', 'v-madre-foresta', 'v-lupo',
    'v-germoglio', 'v-semi', 'v-radici',
    'n-recluta', 'n-guardiano', 'n-bruto', 'n-bruto', 'n-bardo',
    'n-cacciatore', 'n-allenamento', 'n-saggia', 'n-ariete', 'n-mercato',
  ],
  deserto: [
    'd-scorpione', 'd-scorpione', 'd-sciacallo', 'd-sciacallo', 'd-nomade',
    'd-nomade', 'n-mercato', 'd-rabdomante', 'd-custode', 'd-golem', 'd-sfinge',
    'd-ginn', 'd-sfinge', 'd-obelisco', 'd-golem', 'd-oasi', 'd-verme',
    'd-miraggio',
    'n-recluta', 'n-bruto', 'n-arciere', 'n-guardiano', 'n-regina',
    'n-alchimista', 'n-cartografa', 'd-predone', 'n-cavaliere', 'n-colosso',
  ],
};

export function buildDeck(element: Element): string[] {
  return [...PREBUILT_DECKS[element]];
}
