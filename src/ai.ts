// AI di Terre Vive: valutazione di posizione + sguardo avanti (lookahead).
//
// Architettura:
// - evaluatePosition(): punteggio statico dal punto di vista di un giocatore
//   (vita dèi con peso crescente a bassa vita, board attacco/vita/keyword/
//   effetti residui, energia, carte in mano, terre, pozzi di elisir carichi
//   controllati, minaccia di lethal in entrambe le direzioni). Non guarda
//   MAI il contenuto della mano avversaria: solo il numero di carte, che è
//   informazione pubblica.
// - Le mosse candidate (attacchi, movimenti, carte giocate con bersagli) sono
//   generate in modo generico dai dati carta (kind dell'effetto, keyword,
//   onSummon/onDeath/onTurnStart/aure letti come dati, nessun id hardcoded),
//   applicate su un clone dello stato con le funzioni pure del motore e
//   ordinate per valutazione immediata.
// - Difficile/Normale: per le candidate principali si simula il resto del
//   proprio turno (completamento greedy) e poi l'intero turno di risposta
//   avversario (1 ply), e si sceglie la mossa con la posizione migliore DOPO
//   la risposta: così si evitano scambi che regalano vantaggio o lethal.
//   La risposta è simulata SENZA barare: la mano reale avversaria viene
//   sostituita da carte generiche (creature neutre di costo medio, in numero
//   pari alle carte che l'avversario tiene in mano, dato pubblico) e i mazzi
//   da carte generiche, così non si conosce né la mano né la prossima pesca
//   di nessuno. Si usano solo board, energia e terre pubbliche.
// - Facile: vecchia euristica con errori casuali.
// - Budget di tempo per turno: oltre il budget si ripiega sul greedy, così
//   su mobile il turno AI resta breve anche con board piena.
//
// Compatibilità con meccaniche nuove/future: i campi carta/stato aggiuntivi
// (onDeath, auraHp, legendary, carica dei pozzi...) sono letti in modo
// difensivo tramite cast strutturali: se un campo manca (motore più vecchio)
// l'AI funziona comunque; per i pozzi, campo assente = pozzo carico.
import { CARD_BY_ID, CARDS, type CardDef } from './cards';
import {
  COLS,
  GOD_HP,
  GOD_POS,
  ROWS,
  WELLS,
  attack,
  attackTargets,
  cancelPendingLand,
  cardPlayable,
  cellAt,
  chooseLandAction,
  creaturesOf,
  effectiveAtk,
  endTurn,
  hexDistance,
  landCount,
  legalLandCells,
  moveCreature,
  moveTargets,
  neighbors,
  placeLand,
  playCard,
  rand,
  summonCells,
  type Cell,
  type Creature,
  type GameState,
  type LandAction,
} from './engine';

export type Difficulty = 'facile' | 'normale' | 'difficile';

interface Params {
  mistake: number; // facile: probabilità di saltare una buona mossa
  tradeBar: number; // facile: soglia euristica per attaccare creature
  faceBar: number; // facile: soglia vita nemica per burn in faccia
  lookahead: number; // candidate principali simulate con risposta avversaria
  lookaheadDecisions: number; // decisioni per turno con lookahead (poi greedy)
  noise: number; // rumore aggiunto ai punteggi (normale)
  budgetMs: number; // budget di tempo per turno prima di ripiegare sul greedy
}

const PARAMS: Record<Difficulty, Params> = {
  facile: { mistake: 0.35, tradeBar: 26, faceBar: 99, lookahead: 0, lookaheadDecisions: 0, noise: 0, budgetMs: 0 },
  normale: { mistake: 0, tradeBar: 14, faceBar: 12, lookahead: 2, lookaheadDecisions: 3, noise: 14, budgetMs: 120 },
  difficile: { mistake: 0, tradeBar: 8, faceBar: 16, lookahead: 3, lookaheadDecisions: 5, noise: 0, budgetMs: 260 },
};

// ---------- accesso difensivo a campi carta/stato nuovi ----------

/** Effetto generico letto dai dati carta, senza assumere kind specifici. */
interface AnyEffect {
  kind?: string;
  amount?: number;
  atk?: number;
  hp?: number;
  draw?: number;
  shield?: boolean;
  onlyCreature?: boolean;
  cardId?: string;
}

interface DefExtras {
  onDeath?: AnyEffect;
  auraHp?: number;
  legendary?: boolean;
  effect?: AnyEffect;
  onSummon?: AnyEffect;
  onTurnStart?: AnyEffect | AnyEffect[];
}

const extras = (def: CardDef): DefExtras => def as unknown as DefExtras;

/**
 * True se il pozzo è carico di elisir. Legge in modo difensivo i possibili
 * campi di stato (state.wells[].charged nel motore attuale; alternative
 * tollerate); se nessun campo esiste (motore senza cariche) il pozzo è
 * considerato carico, come nel vecchio comportamento.
 */
function wellIsCharged(state: GameState, well: { col: number; row: number }): boolean {
  const s = state as unknown as Record<string, unknown>;
  const wells = s.wells;
  if (Array.isArray(wells)) {
    const wi = WELLS.findIndex((w) => w.col === well.col && w.row === well.row);
    const byIndex = wi >= 0 ? wells[wi] : undefined;
    const w = (byIndex && typeof byIndex === 'object' && (byIndex as { col?: number }).col === well.col
      ? byIndex
      : wells.find(
          (x) => x && typeof x === 'object' && (x as { col?: number }).col === well.col && (x as { row?: number }).row === well.row,
        )) as Record<string, unknown> | undefined;
    if (w) {
      for (const k of ['charged', 'charge', 'full', 'ready', 'elixir', 'hasElixir']) {
        if (k in w) return typeof w[k] === 'number' ? (w[k] as number) > 0 : !!w[k];
      }
      return true;
    }
  }
  for (const k of ['wellCharges', 'chargedWells', 'wellsCharged']) {
    const arr = s[k];
    if (Array.isArray(arr)) {
      const i = WELLS.findIndex((w) => w.col === well.col && w.row === well.row);
      if (i >= 0 && i < arr.length) return typeof arr[i] === 'number' ? (arr[i] as number) > 0 : !!arr[i];
    }
  }
  const cell = cellAt(state, well.col, well.row) as unknown as Record<string, unknown>;
  for (const k of ['wellCharged', 'charged', 'charge', 'wellCharge', 'elixir', 'hasElixir', 'ready']) {
    if (k in cell) return typeof cell[k] === 'number' ? (cell[k] as number) > 0 : !!cell[k];
  }
  return true; // campo assente: compatibilità, pozzo carico
}

// ---------- clone veloce dello stato ----------

const KNOWN_STATE_KEYS = new Set([
  'cells', 'players', 'turn', 'turnCount', 'landActionUsed', 'pendingLand',
  'winner', 'log', 'rngState', 'nextUid', 'wells',
]);

function cloneNestedUnknown<T extends object>(obj: T, known: Set<string>): T {
  const out = { ...obj } as Record<string, unknown>;
  if (Object.keys(out).length <= known.size) return out as T;
  for (const k of Object.keys(out)) {
    if (known.has(k)) continue;
    const v = out[k];
    if (v !== null && typeof v === 'object') out[k] = structuredClone(v);
  }
  return out as T;
}

const CELL_KEYS = new Set(['col', 'row', 'land', 'landOwner', 'occupant', 'well', 'god']);
const CREATURE_KEYS = new Set([
  'uid', 'defId', 'owner', 'atk', 'hp', 'maxHp', 'keywords', 'movesLeft',
  'attacksLeft', 'shieldUp', 'auraHpApplied',
]);
const PLAYER_KEYS = new Set(['name', 'element', 'hp', 'faeria', 'deck', 'hand', 'fatigue']);

/** Clone profondo ma veloce: copia esplicita dei campi noti, deep-copy difensiva del resto. */
function cloneState(state: GameState): GameState {
  const cells = state.cells.map((c) => {
    const copy = cloneNestedUnknown(c, CELL_KEYS);
    copy.occupant = c.occupant
      ? { ...cloneNestedUnknown(c.occupant, CREATURE_KEYS), keywords: [...c.occupant.keywords] }
      : null;
    return copy;
  });
  const players = state.players.map((p) => ({
    ...cloneNestedUnknown(p, PLAYER_KEYS),
    deck: [...p.deck],
    hand: p.hand.map((h) => ({ ...h })),
  })) as GameState['players'];
  const out = cloneNestedUnknown(state, KNOWN_STATE_KEYS) as GameState;
  out.cells = cells;
  out.players = players;
  out.log = [];
  out.pendingLand = state.pendingLand ? { ...state.pendingLand } : null;
  const wells = (state as unknown as Record<string, unknown>).wells;
  if (Array.isArray(wells)) {
    (out as unknown as Record<string, unknown>).wells = wells.map((w) =>
      w && typeof w === 'object' ? { ...(w as object) } : w,
    );
  }
  return out;
}

// ---------- tabelle precalcolate sulla griglia ----------

const idx = (col: number, row: number): number => row * COLS + col;
const DIST: number[][] = [];
for (let r1 = 0; r1 < ROWS; r1++)
  for (let c1 = 0; c1 < COLS; c1++) {
    const row: number[] = [];
    for (let r2 = 0; r2 < ROWS; r2++)
      for (let c2 = 0; c2 < COLS; c2++) row.push(hexDistance({ col: c1, row: r1 }, { col: c2, row: r2 }));
    DIST.push(row);
  }
const distIdx = (a: number, b: number): number => DIST[a][b];
const GOD_IDX = GOD_POS.map((g) => idx(g.col, g.row));
const WELL_IDX = WELLS.map((w) => idx(w.col, w.row));
const NEIGHBOR_IDX: number[][] = [];
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < COLS; c++) NEIGHBOR_IDX.push(neighbors(c, r).map((n) => idx(n.col, n.row)));

// ---------- valutazione di posizione ----------

/** Valore della vita di un dio: marginale crescente man mano che scende. */
function godScore(hp: number): number {
  const low = Math.max(0, 9 - hp);
  return 11 * hp - low * low * 1.7;
}

const FAERIA_VALUE = 5;
function faeriaScore(faeria: number): number {
  return Math.min(faeria, 10) * FAERIA_VALUE + Math.max(0, faeria - 10) * 2.5;
}

/** Valore intrinseco stimato di un effetto letto dai dati carta (generico per kind). */
function effectValue(eff: AnyEffect | undefined, ctx: { ownCreatures: number; enemyCreatures: number }): number {
  if (!eff || !eff.kind) return 0;
  const amount = eff.amount ?? 0;
  switch (eff.kind) {
    case 'pesca':
      return amount * 14;
    case 'faeria':
      return amount * FAERIA_VALUE;
    case 'cura-dio':
    case 'cura-e-pesca':
      return amount * 8 + (eff.kind === 'cura-e-pesca' ? 14 : 0);
    case 'cura':
      return amount * 6;
    case 'danno':
    case 'danno-dio':
      return amount * 9 + (eff.draw ?? 0) * 14;
    case 'danno-creatura-piu-forte':
      return amount * 7;
    case 'danno-area-nemici':
    case 'area-nemici':
      return amount * Math.max(1, ctx.enemyCreatures) * 5;
    case 'area-tutti':
      return amount * Math.max(1, ctx.enemyCreatures) * 4;
    case 'potenzia':
    case 'potenzia-altre':
    case 'potenzia-creature': {
      const per = (eff.atk ?? 0) * 7.5 + (eff.hp ?? 0) * 5.5;
      const targets = eff.kind === 'potenzia' ? 1 : Math.max(1, ctx.ownCreatures);
      return per * targets + (eff.draw ?? 0) * 14 + (eff.shield ? 10 : 0);
    }
    case 'cura-creature':
      return amount * Math.max(1, ctx.ownCreatures) * 3;
    case 'rimbalzo':
      return 38;
    case 'evoca-adiacenti': {
      const token = eff.cardId ? CARD_BY_ID[eff.cardId] : undefined;
      return (token ? token.atk * 7.5 + token.hp * 5.5 : 30) * amount;
    }
    case 'evoca-rinascita': {
      const token = eff.cardId ? CARD_BY_ID[eff.cardId] : undefined;
      return token ? token.atk * 7.5 + token.hp * 5.5 : 30;
    }
    default: {
      // Kind sconosciuto/futuro: stima dai campi numerici presenti.
      return amount * 6 + (eff.atk ?? 0) * 7 + (eff.hp ?? 0) * 5 + (eff.draw ?? 0) * 14;
    }
  }
}

interface BoardInfo {
  occupants: Array<{ cell: Cell; creature: Creature; def: CardDef }>;
  auraAtk: [number, number];
  creatures: [number, number];
}

function boardInfo(state: GameState): BoardInfo {
  const occupants: BoardInfo['occupants'] = [];
  const auraAtk: [number, number] = [0, 0];
  const creatures: [number, number] = [0, 0];
  for (const cell of state.cells) {
    const occ = cell.occupant;
    if (!occ || occ.hp <= 0) continue;
    const def = CARD_BY_ID[occ.defId];
    if (!def) continue;
    occupants.push({ cell, creature: occ, def });
    auraAtk[occ.owner] += def.auraAtk ?? 0;
    if (def.type === 'creatura') creatures[occ.owner]++;
  }
  return { occupants, auraAtk, creatures };
}

const effAtk = (info: BoardInfo, c: Creature, def: CardDef): number =>
  def.type === 'creatura' ? c.atk + info.auraAtk[c.owner] : 0;

/** Valore di un'unità in campo: statistiche, keyword, effetti residui, posizione. */
function unitValue(state: GameState, info: BoardInfo, cell: Cell, c: Creature, def: CardDef): number {
  const ex = extras(def);
  const atk = effAtk(info, c, def);
  const ctx = { ownCreatures: info.creatures[c.owner], enemyCreatures: info.creatures[1 - c.owner] };
  let v: number;
  if (def.type === 'struttura') {
    v = c.hp * 3.5 + 8;
    const turnEffects = ex.onTurnStart ? (Array.isArray(ex.onTurnStart) ? ex.onTurnStart : [ex.onTurnStart]) : [];
    // Effetto ricorrente: vale circa 2.6 attivazioni future.
    for (const eff of turnEffects) v += effectValue(eff, ctx) * 2.6;
  } else {
    v = atk * 7.5 + c.hp * 5.5;
    if (c.keywords.includes('provocazione')) v += 4 + c.hp * 0.8;
    if (c.keywords.includes('distanza')) v += 9;
    if (c.keywords.includes('volo')) v += 5;
    if (c.keywords.includes('carica')) v += 5;
    if (c.keywords.includes('scatto')) v += 3;
    // Pressione sul dio nemico: più è vicina, più minaccia.
    const dGod = distIdx(idx(cell.col, cell.row), GOD_IDX[1 - c.owner]);
    v += atk * Math.max(0, 6 - dGod) * 1.1;
    if (c.keywords.includes('provocazione')) {
      const dOwn = distIdx(idx(cell.col, cell.row), GOD_IDX[c.owner]);
      v += Math.max(0, 4 - dOwn) * 2;
    }
  }
  if (c.shieldUp) v += 10;
  else if (c.keywords.includes('scudo')) v += 2;
  if (ex.legendary || c.keywords.includes('leggendaria')) v += 5;
  // Aure: l'effetto corrente è già nelle statistiche altrui; qui il valore
  // per le evocazioni future finché la sorgente resta in campo.
  if (def.auraAtk) v += def.auraAtk * 5;
  if (ex.auraHp) v += ex.auraHp * 4;
  // Ultimo Respiro: valore atteso alla morte, scontato.
  if (ex.onDeath) v += effectValue(ex.onDeath, ctx) * 0.55;
  else if (c.keywords.includes('ultimo-respiro')) v += 6;
  // Esposizione: adiacente a nemici che possono ucciderla il prossimo turno.
  if (!c.shieldUp && def.type === 'creatura') {
    let danger = 0;
    for (const n of NEIGHBOR_IDX[idx(cell.col, cell.row)]) {
      const occ = state.cells[n].occupant;
      if (occ && occ.owner !== c.owner && occ.hp > 0) {
        const oDef = CARD_BY_ID[occ.defId];
        if (oDef) danger += effAtk(info, occ, oDef);
      }
    }
    if (danger >= c.hp && danger > 0) v -= v * 0.08;
  }
  return v;
}

/** Danni in faccia che `attacker` potrebbe infliggere il prossimo turno (stima). */
function facePotential(info: BoardInfo, attacker: number): number {
  let total = 0;
  let tauntGuard = false;
  for (const { cell, creature: c, def } of info.occupants) {
    const cellIdx = idx(cell.col, cell.row);
    if (c.owner === attacker && def.type === 'creatura') {
      const atk = effAtk(info, c, def);
      if (atk <= 0) continue;
      const range = c.keywords.includes('distanza') ? 3 : 1;
      const moves = c.keywords.includes('carica') ? 2 : 1;
      const d = distIdx(cellIdx, GOD_IDX[1 - attacker]);
      if (d <= range) total += atk;
      else if (d <= range + moves) total += atk * (c.keywords.includes('volo') ? 0.95 : 0.8);
      else if (d === range + moves + 1) total += atk * 0.35;
    }
    if (c.owner !== attacker && c.keywords.includes('provocazione')) {
      if (distIdx(cellIdx, GOD_IDX[1 - attacker]) <= 2) tauntGuard = true;
    }
  }
  return tauntGuard ? total * 0.55 : total;
}

function threatScore(potential: number, defenderHp: number): number {
  if (potential >= defenderHp) return 400 + (potential - defenderHp) * 10;
  if (potential >= defenderHp - 4) return (potential - (defenderHp - 5)) * 14;
  return 0;
}

/** Valore di una carta in mano propria (contenuto noto solo per sé). */
function handCardValue(state: GameState, owner: number, def: CardDef, elementalLands: number): number {
  const ex = extras(def);
  let v = 7 + def.cost * 2.6;
  const ctx = { ownCreatures: 2, enemyCreatures: 2 };
  if (def.type === 'evento') v += effectValue(ex.effect, ctx) * 0.18;
  if (ex.onSummon) v += effectValue(ex.onSummon, ctx) * 0.25;
  if (ex.onDeath) v += effectValue(ex.onDeath, ctx) * 0.2;
  if (def.req > 0 && elementalLands < def.req) v *= 0.72;
  if (def.cost > state.players[owner].faeria + 6) v *= 0.8;
  return v;
}

/**
 * Valutazione statica dal punto di vista di `me`. Della mano avversaria usa
 * solo il numero di carte (pubblico), mai il contenuto.
 */
export function evaluatePosition(state: GameState, me: number): number {
  const enemy = 1 - me;
  if (state.winner !== null) {
    const hpDiff = state.players[me].hp - state.players[enemy].hp;
    return (state.winner === me ? 100000 : -100000) + hpDiff * 10;
  }
  const info = boardInfo(state);
  let score = godScore(state.players[me].hp) - godScore(state.players[enemy].hp);

  for (const { cell, creature, def } of info.occupants) {
    const v = unitValue(state, info, cell, creature, def);
    score += creature.owner === me ? v : -v;
  }

  // Minaccia di lethal / quasi-lethal in entrambe le direzioni (difesa pesa di più).
  score += threatScore(facePotential(info, me), state.players[enemy].hp);
  score -= threatScore(facePotential(info, enemy), state.players[me].hp) * 1.25;

  // Terre: quantità, sblocco requisiti elementali, avanzamento verso pozzi/dio.
  const elementalSeen: [number, number] = [0, 0];
  const elementalLands: [number, number] = [0, 0];
  for (const cell of state.cells) {
    if (cell.land === null || cell.landOwner === null) continue;
    const owner = cell.landOwner;
    const cellIdx = idx(cell.col, cell.row);
    let v = 2.6;
    let wellDist = 99;
    for (const w of WELL_IDX) wellDist = Math.min(wellDist, distIdx(cellIdx, w));
    v += Math.max(0, 3 - wellDist) * 0.7;
    v += Math.max(0, 4 - distIdx(cellIdx, GOD_IDX[1 - owner])) * 0.35;
    if (cell.land === state.players[owner].element) {
      elementalLands[owner]++;
      if (elementalSeen[owner] < 3) {
        v += 2;
        elementalSeen[owner]++;
      }
    }
    score += owner === me ? v : -v;
  }

  // Energia e mano.
  score += faeriaScore(state.players[me].faeria) - faeriaScore(state.players[enemy].faeria);
  for (const h of state.players[me].hand) {
    const def = CARD_BY_ID[h.defId];
    score += def ? handCardValue(state, me, def, elementalLands[me]) : 12;
  }
  const enemyHand = state.players[enemy].hand.length;
  score -= Math.min(enemyHand, 5) * 15 + Math.max(0, enemyHand - 5) * 8;
  if (enemyHand >= 8) score += 6; // pescherà a vuoto / scarterà

  // Mazzo e fatica.
  for (const [p, sign] of [[me, 1], [enemy, -1]] as const) {
    const deckSize = state.players[p].deck.length;
    if (deckSize < 6) score += sign * -(6 - deckSize) * 7;
    score += sign * -state.players[p].fatigue * 25;
  }

  // Pozzi di elisir: energia attesa dai pozzi CARICHI con una creatura
  // adiacente (max 1 per pozzo; entrambi possono raccogliere a turno, il
  // pozzo si ricarica). Su pozzo scarico il valore è molto minore: non vale
  // sprecare movimenti per restarci se c'è di meglio.
  const wellFlags = WELLS.map(() => ({ mine: false, enemy: false, mineNear: false, enemyNear: false }));
  for (const { cell, creature, def } of info.occupants) {
    if (def.type !== 'creatura') continue;
    const cellIdx = idx(cell.col, cell.row);
    for (let wi = 0; wi < WELLS.length; wi++) {
      const d = distIdx(cellIdx, WELL_IDX[wi]);
      if (d > 2) continue;
      const f = wellFlags[wi];
      if (creature.owner === me) {
        if (d === 1) f.mine = true;
        else f.mineNear = true;
      } else {
        if (d === 1) f.enemy = true;
        else f.enemyNear = true;
      }
    }
  }
  const myTurn = state.turn === me;
  for (let wi = 0; wi < WELLS.length; wi++) {
    const f = wellFlags[wi];
    if (wellIsCharged(state, WELLS[wi])) {
      if (f.mine) score += myTurn ? 7 : 5.5;
      else if (f.mineNear) score += 1.6;
      if (f.enemy) score -= myTurn ? 5.5 : 7;
      else if (f.enemyNear) score -= 1.6;
    } else {
      // Scarico: chi muove ora non raccoglie a fine turno; il valore residuo
      // è solo posizionamento per i turni successivi / negazione.
      if (f.mine) score += 2.2;
      if (f.enemy) score -= myTurn ? 6 : 2.2;
    }
  }
  return score;
}

// ---------- punteggi di posizionamento (condivisi) ----------

function landCellScore(state: GameState, owner: number, cell: Cell): number {
  const enemyGod = GOD_POS[1 - owner];
  let score = -hexDistance(cell, enemyGod) * 1.1;
  WELLS.forEach((well) => {
    const d = hexDistance(cell, well);
    const charged = wellIsCharged(state, well);
    score -= d * (charged ? 2.2 : 1.1);
    if (d === 1) score += charged ? 13 : 5;
  });
  score += neighbors(cell.col, cell.row).filter((n) => cellAt(state, n.col, n.row).landOwner === owner).length * 1.2;
  score -= Math.abs(cell.col - 3) * 0.4;
  return score;
}

function summonScore(state: GameState, owner: number, cell: Cell, defId: string): number {
  const def = CARD_BY_ID[defId];
  const enemyGod = GOD_POS[1 - owner];
  const ownGod = GOD_POS[owner];
  let score = -hexDistance(cell, enemyGod) * 1.4;
  WELLS.forEach((well) => {
    if (hexDistance(cell, well) === 1) score += wellIsCharged(state, well) ? 9 : 3;
  });
  if (def.keywords.includes('scatto') && hexDistance(cell, enemyGod) === 1) score += 22;
  if (def.keywords.includes('provocazione')) score += -hexDistance(cell, ownGod) * 1.6 + 6;
  if (def.keywords.includes('distanza')) score += hexDistance(cell, enemyGod) * 0.5;
  if (def.type === 'struttura') score += -hexDistance(cell, ownGod) * 2 + 4;
  return score;
}

function positionScore(state: GameState, owner: number, cell: Cell, creature: Creature): number {
  const cellIdx = idx(cell.col, cell.row);
  let score = -distIdx(cellIdx, GOD_IDX[1 - owner]) * 2;
  // Pozzi: carico adiacente è prezioso; scarico molto meno (non sprecare
  // movimenti per restare su un pozzo scarico se c'è di meglio). Un pozzo
  // già coperto da un'altra creatura propria non conta doppio.
  for (let wi = 0; wi < WELLS.length; wi++) {
    if (distIdx(cellIdx, WELL_IDX[wi]) !== 1) continue;
    let coveredByOther = false;
    for (const n of NEIGHBOR_IDX[WELL_IDX[wi]]) {
      const occ = state.cells[n].occupant;
      if (occ && occ.owner === owner && occ.uid !== creature.uid && CARD_BY_ID[occ.defId]?.type === 'creatura') {
        coveredByOther = true;
        break;
      }
    }
    const charged = wellIsCharged(state, WELLS[wi]);
    score += coveredByOther ? (charged ? 2 : 0.5) : charged ? 13 : 3;
  }
  if (distIdx(cellIdx, GOD_IDX[1 - owner]) === 1) score += 10;
  let nearest = 99;
  let enemyAuraAtk = 0;
  for (const c of state.cells) {
    const occ = c.occupant;
    if (!occ || occ.owner === owner) continue;
    const def = CARD_BY_ID[occ.defId];
    if (def) enemyAuraAtk += def.auraAtk ?? 0;
    nearest = Math.min(nearest, distIdx(cellIdx, idx(c.col, c.row)));
  }
  if (nearest !== 99) {
    score -= nearest * 0.6;
    if (creature.keywords.includes('distanza')) {
      if (nearest >= 2 && nearest <= 3) score += 6;
      if (nearest === 1) score -= 5;
    }
    // Poter attaccare subito dopo il movimento vale.
    if (creature.attacksLeft > 0 && nearest === 1) score += 4;
  }
  let danger = 0;
  for (const n of NEIGHBOR_IDX[cellIdx]) {
    const occ = state.cells[n].occupant;
    if (occ && occ.owner !== owner && CARD_BY_ID[occ.defId]?.type === 'creatura') danger += occ.atk + enemyAuraAtk;
  }
  if (danger >= creature.hp && !creature.shieldUp) score -= 7;
  return score;
}

// ---------- azioni candidate ----------

type Action =
  | { kind: 'pass' }
  | { kind: 'attack'; from: { col: number; row: number }; to: { col: number; row: number } }
  | { kind: 'move'; from: { col: number; row: number }; to: { col: number; row: number } }
  | { kind: 'play'; handUid: number; target?: { col: number; row: number }; prior: number };

function applyAction(state: GameState, action: Action): boolean {
  try {
    switch (action.kind) {
      case 'pass':
        return true;
      case 'attack':
        attack(state, action.from, action.to);
        return true;
      case 'move':
        moveCreature(state, action.from, action.to);
        return true;
      case 'play':
        playCard(state, action.handUid, action.target);
        return true;
    }
  } catch {
    return false;
  }
}

interface GenOptions {
  movesPerCreature: number;
  summonCellsPerCard: number;
  targetsPerEvent: number;
}

function generateActions(state: GameState, owner: number, opts: GenOptions): Action[] {
  const actions: Action[] = [{ kind: 'pass' }];
  const info = boardInfo(state);
  const valueCache = new Map<Cell, number>();
  const unitVal = (cell: Cell): number => {
    let v = valueCache.get(cell);
    if (v === undefined) {
      const occ = cell.occupant!;
      const def = CARD_BY_ID[occ.defId];
      v = def ? unitValue(state, info, cell, occ, def) : 0;
      valueCache.set(cell, v);
    }
    return v;
  };
  const enemyUnits = info.occupants
    .filter((o) => o.creature.owner !== owner)
    .sort((a, b) => unitVal(b.cell) - unitVal(a.cell));
  const ownUnits = info.occupants
    .filter((o) => o.creature.owner === owner)
    .sort((a, b) => unitVal(b.cell) - unitVal(a.cell));

  // Attacchi: tutti i bersagli legali.
  for (const { cell, creature } of info.occupants) {
    if (creature.owner !== owner || creature.attacksLeft <= 0) continue;
    for (const target of attackTargets(state, cell.col, cell.row)) {
      actions.push({
        kind: 'attack',
        from: { col: cell.col, row: cell.row },
        to: { col: target.col, row: target.row },
      });
    }
  }

  // Movimenti: migliori destinazioni per creatura.
  for (const { cell, creature } of info.occupants) {
    if (creature.owner !== owner || creature.movesLeft <= 0) continue;
    const dests = moveTargets(state, cell.col, cell.row)
      .map((dest) => ({ dest, score: positionScore(state, owner, dest, creature) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, opts.movesPerCreature);
    for (const { dest } of dests) {
      actions.push({ kind: 'move', from: { col: cell.col, row: cell.row }, to: { col: dest.col, row: dest.row } });
    }
  }

  // Carte in mano: una copia per defId, bersagli generici per kind di effetto.
  const seen = new Set<string>();
  const summonable = summonCells(state, owner);
  for (const hand of state.players[owner].hand) {
    if (seen.has(hand.defId)) continue;
    seen.add(hand.defId);
    const def = CARD_BY_ID[hand.defId];
    if (!def || !cardPlayable(state, owner, def)) continue;
    if (def.type !== 'evento') {
      const cells = [...summonable]
        .sort((a, b) => summonScore(state, owner, b, def.id) - summonScore(state, owner, a, def.id))
        .slice(0, opts.summonCellsPerCard);
      for (const cell of cells) {
        actions.push({ kind: 'play', handUid: hand.uid, target: { col: cell.col, row: cell.row }, prior: 2 });
      }
      continue;
    }
    const eff = extras(def).effect;
    const kind = eff?.kind;
    const push = (target?: { col: number; row: number }, prior = 0) =>
      actions.push({ kind: 'play', handUid: hand.uid, target, prior });
    switch (kind) {
      case 'danno': {
        for (const t of enemyUnits.slice(0, opts.targetsPerEvent)) push({ col: t.cell.col, row: t.cell.row });
        if (!eff?.onlyCreature) push({ ...GOD_POS[1 - owner] });
        break;
      }
      case 'rimbalzo': {
        // Preferire bersagli costosi/potenziati: ordina per valore + costo.
        const targets = [...enemyUnits]
          .filter((o) => o.def.type === 'creatura')
          .sort((a, b) => unitVal(b.cell) + b.def.cost * 6 - (unitVal(a.cell) + a.def.cost * 6))
          .slice(0, opts.targetsPerEvent);
        for (const t of targets) push({ col: t.cell.col, row: t.cell.row });
        break;
      }
      case 'cura': {
        if (state.players[owner].hp < GOD_HP) push({ ...GOD_POS[owner] });
        for (const t of ownUnits.filter((o) => o.creature.hp < o.creature.maxHp).slice(0, opts.targetsPerEvent)) {
          push({ col: t.cell.col, row: t.cell.row });
        }
        break;
      }
      case 'potenzia': {
        for (const t of ownUnits.filter((o) => o.def.type === 'creatura').slice(0, opts.targetsPerEvent)) {
          push({ col: t.cell.col, row: t.cell.row });
        }
        break;
      }
      case 'faeria':
      case 'pesca':
        push(undefined, 7); // prior: abilita altre giocate nel completamento
        break;
      case 'cura-e-pesca':
        push(undefined, 4);
        break;
      case 'area-nemici':
      case 'area-tutti':
        push(undefined, 2);
        break;
      default:
        // Effetto sconosciuto/futuro: prova senza bersaglio e sui bersagli
        // più plausibili; le varianti illegali vengono scartate in simulazione.
        push(undefined, 1);
        for (const t of enemyUnits.slice(0, 2)) push({ col: t.cell.col, row: t.cell.row }, 1);
        for (const t of ownUnits.slice(0, 2)) push({ col: t.cell.col, row: t.cell.row }, 1);
        break;
    }
  }
  return actions;
}

interface ScoredAction {
  action: Action;
  immediate: number; // valutazione dopo la mossa (+ prior di ordinamento)
  after: GameState | null; // clone dopo la mossa (null per pass)
}

function scoreActions(state: GameState, owner: number, opts: GenOptions): ScoredAction[] {
  const base = evaluatePosition(state, owner);
  const scored: ScoredAction[] = [];
  for (const action of generateActions(state, owner, opts)) {
    if (action.kind === 'pass') {
      scored.push({ action, immediate: base, after: null });
      continue;
    }
    const clone = cloneState(state);
    if (!applyAction(clone, action)) continue;
    const prior = action.kind === 'play' ? action.prior : action.kind === 'attack' ? 1 : 0;
    scored.push({ action, immediate: evaluatePosition(clone, owner) + prior, after: clone });
  }
  return scored.sort((a, b) => b.immediate - a.immediate);
}

const GREEDY_OPTS: GenOptions = { movesPerCreature: 1, summonCellsPerCard: 1, targetsPerEvent: 2 };
const FULL_OPTS: GenOptions = { movesPerCreature: 2, summonCellsPerCard: 2, targetsPerEvent: 2 };

/** Completa il turno corrente in modo greedy (1 passo, senza lookahead). */
function greedyCompleteTurn(state: GameState, maxSteps = 12): void {
  const owner = state.turn;
  for (let step = 0; step < maxSteps && state.winner === null; step++) {
    const scored = scoreActions(state, owner, GREEDY_OPTS);
    const best = scored[0];
    if (!best || best.action.kind === 'pass') break;
    const passScore = scored.find((s) => s.action.kind === 'pass')?.immediate ?? -Infinity;
    if (best.immediate <= passScore + 0.5) break;
    if (!applyAction(state, best.action)) break;
  }
}

// ---------- azione terra ----------

function applyLandChoice(state: GameState, owner: number, action: LandAction): boolean {
  try {
    chooseLandAction(state, action);
    while (state.pendingLand && state.winner === null) {
      const legal = legalLandCells(state, owner);
      if (!legal.length) {
        cancelPendingLand(state);
        break;
      }
      let cell = legal[0];
      let cellScore = -Infinity;
      for (const c of legal) {
        const sc = landCellScore(state, owner, c) + evaluateLandPlacement(state, owner, c);
        if (sc > cellScore) {
          cellScore = sc;
          cell = c;
        }
      }
      placeLand(state, cell.col, cell.row);
    }
    return true;
  } catch {
    cancelPendingLand(state);
    return false;
  }
}

function evaluateLandPlacement(state: GameState, owner: number, cell: Cell): number {
  // Bonus se la terra abilita subito un'evocazione vicino a pozzo carico/dio.
  let bonus = 0;
  if (neighbors(cell.col, cell.row).some((n) => {
    const nc = cellAt(state, n.col, n.row);
    return nc.well && wellIsCharged(state, nc);
  })) bonus += 4;
  void owner;
  return bonus;
}

/** Carte generiche per simulazioni senza barare (vedi intestazione). */
function genericCreatureId(cost: number): string {
  const pool = CARDS.filter((c) => c.element === 'neutra' && c.type === 'creatura');
  const sorted = [...pool].sort((a, b) => Math.abs(a.cost - cost) - Math.abs(b.cost - cost) || a.cost - b.cost);
  return (sorted[0] ?? CARDS[0]).id;
}

function genericDeck(size: number): string[] {
  return Array.from({ length: Math.max(size, 6) }, () => genericCreatureId(3));
}

/**
 * Scelta dell'azione terra per Normale/Difficile: simula ogni opzione su
 * clone (mazzo generico, così l'opzione "pesca" non sbircia la carta vera)
 * e sceglie la valutazione migliore, con aggiustamenti per requisiti.
 */
function chooseLandSmart(state: GameState, difficulty: Difficulty): void {
  const owner = state.turn;
  if (state.landActionUsed || state.winner !== null) return;
  const player = state.players[owner];
  const options: LandAction[] = ['due-neutre', 'elementale', 'pesca', 'faeria'];
  let best: { action: LandAction; score: number } | null = null;
  for (const action of options) {
    const clone = cloneState(state);
    clone.players[owner].deck = genericDeck(player.deck.length);
    if (!applyLandChoice(clone, owner, action)) continue;
    let score = evaluatePosition(clone, owner);
    // Sblocco requisiti: terra elementale che rende giocabile una carta in mano.
    if (action === 'elementale') {
      const lands = landCount(state, owner, player.element);
      const unlocks = player.hand.some((h) => {
        const def = CARD_BY_ID[h.defId];
        return def && def.req === lands + 1 && def.cost <= player.faeria + 4;
      });
      if (unlocks) score += 16;
      else if (lands >= 3) score -= 10;
    }
    if (action === 'due-neutre' && landCount(state, owner) >= 11) score -= 8;
    if (action === 'pesca' && player.hand.length >= 7) score -= 14;
    if (action === 'faeria') {
      const enables = player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.faeria + 1);
      score += enables ? 10 : -4;
    }
    if (difficulty === 'normale') score += (rand(state) - 0.5) * 10;
    if (!best || score > best.score) best = { action, score };
  }
  if (best) applyLandChoice(state, owner, best.action);
}

/** Azione terra euristica veloce, usata solo dentro le simulazioni. */
function chooseLandSimulated(state: GameState): void {
  const owner = state.turn;
  if (state.landActionUsed || state.winner !== null) return;
  const player = state.players[owner];
  const elementLands = landCount(state, owner, player.element);
  const needsElement = player.hand.some((h) => {
    const def = CARD_BY_ID[h.defId];
    return def && def.req > elementLands && def.cost <= player.faeria + 3;
  });
  let action: LandAction;
  if (needsElement && elementLands < 3) action = 'elementale';
  else if (player.hand.length <= 2) action = 'pesca';
  else if (landCount(state, owner) < 9) action = 'due-neutre';
  else if (player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.faeria + 1)) action = 'faeria';
  else action = 'pesca';
  applyLandChoice(state, owner, action);
}

// ---------- lookahead con risposta avversaria ----------

/**
 * Punteggio di una mossa candidata dopo: completamento greedy del proprio
 * turno + intero turno di risposta avversario + inizio del proprio turno
 * successivo. Mano/mazzi avversari sostituiti da carte generiche (niente
 * conoscenza della mano reale; solo il numero di carte, pubblico).
 */
function lookaheadScore(afterMove: GameState, me: number, disposable = false): number {
  const sim = disposable ? afterMove : cloneState(afterMove);
  if (sim.winner !== null) return evaluatePosition(sim, me);
  greedyCompleteTurn(sim);
  if (sim.winner !== null) return evaluatePosition(sim, me);

  const enemy = 1 - me;
  // Senza barare: mano avversaria = carte generiche (creature neutre di
  // costo medio) in numero pari a quelle tenute in mano; mazzi generici per
  // entrambi, così nessuna pesca simulata rivela carte vere.
  const enemyHandCount = sim.players[enemy].hand.length;
  const genericCosts = [3, 2, 4, 3, 5, 2, 3, 4];
  sim.players[enemy].hand = Array.from({ length: enemyHandCount }, (_, i) => ({
    uid: sim.nextUid++,
    defId: genericCreatureId(genericCosts[i % genericCosts.length]),
  }));
  sim.players[enemy].deck = genericDeck(sim.players[enemy].deck.length);
  sim.players[me].deck = genericDeck(sim.players[me].deck.length);

  try {
    endTurn(sim); // raccoglie elisir dai pozzi carichi, poi turno avversario
    if (sim.winner === null) {
      chooseLandSimulated(sim);
      greedyCompleteTurn(sim);
    }
    if (sim.winner === null) endTurn(sim); // raccolta avversaria + nostro inizio turno
  } catch {
    // Simulazione interrotta: valuta com'è.
  }
  return evaluatePosition(sim, me);
}

function smartTurn(state: GameState, difficulty: Difficulty): void {
  const me = state.turn;
  const params = PARAMS[difficulty];
  const deadline = performance.now() + params.budgetMs;
  chooseLandSmart(state, difficulty);

  for (let decision = 0; decision < 30 && state.winner === null && state.turn === me; decision++) {
    const willLookahead = decision < params.lookaheadDecisions && performance.now() < deadline;
    const scored = scoreActions(state, me, willLookahead ? FULL_OPTS : GREEDY_OPTS);
    const best = scored[0];
    if (!best || best.action.kind === 'pass') break;

    // Lethal immediato: nessuna simulazione necessaria.
    if (best.after && best.after.winner === me) {
      applyAction(state, best.action);
      break;
    }

    // Oltre le prime decisioni, un semplice movimento non merita la
    // simulazione completa: basta la valutazione greedy (che include già
    // minacce e pozzi). Attacchi e carte invece sì.
    const useLookahead =
      willLookahead && scored.length > 1 && !(best.action.kind === 'move' && decision >= 2);
    if (!useLookahead) {
      const passScore = scored.find((s) => s.action.kind === 'pass')?.immediate ?? -Infinity;
      if (best.immediate <= passScore + 0.5) break;
      if (!applyAction(state, best.action)) break;
      continue;
    }

    // Candidate principali per euristica immediata + sempre il pass, così
    // "non fare niente" viene confrontato dopo la risposta avversaria.
    const occupants = boardInfo(state).occupants.length;
    const n = Math.max(1, params.lookahead - (occupants > 10 ? 1 : 0));
    const candidates = scored.filter((s) => s.action.kind !== 'pass').slice(0, n);
    const pass = scored.find((s) => s.action.kind === 'pass');
    if (pass) candidates.push(pass);

    let chosen: ScoredAction | null = null;
    let chosenScore = -Infinity;
    for (const cand of candidates) {
      const base = cand.after ?? state;
      let score = lookaheadScore(base, me, cand.after !== null) + cand.immediate * 0.05;
      if (params.noise > 0) score += (rand(state) - 0.5) * params.noise;
      if (score > chosenScore) {
        chosenScore = score;
        chosen = cand;
      }
      if (performance.now() > deadline && chosen) break;
    }
    if (!chosen || chosen.action.kind === 'pass') break;
    if (!applyAction(state, chosen.action)) break;
  }
}

// ---------- Facile: euristica originale con errori ----------

function creatureValueFacile(state: GameState, c: Creature): number {
  const def = CARD_BY_ID[c.defId];
  if (!def) return 0;
  const ex = extras(def);
  let v = def.cost * 2 + effectiveAtk(state, c) * 1.4 + c.hp + c.keywords.length * 1.5;
  if (ex.onDeath) v += 3;
  if (ex.auraHp) v += 2;
  return v;
}

function bestAttackFacile(
  state: GameState,
): { from: Cell; target: Cell; score: number } | null {
  const owner = state.turn;
  const params = PARAMS.facile;
  let best: { from: Cell; target: Cell; score: number } | null = null;
  for (const cell of state.cells) {
    const attacker = cell.occupant;
    if (!attacker || attacker.owner !== owner) continue;
    const atk = effectiveAtk(state, attacker);
    for (const target of attackTargets(state, cell.col, cell.row)) {
      let score: number;
      if (target.god !== null) {
        const enemyHp = state.players[target.god].hp;
        score = atk >= enemyHp ? 1000 : 34 + atk * 5;
      } else {
        const defender = target.occupant!;
        const kills = atk >= defender.hp && !defender.shieldUp;
        const retaliation = hexDistance(cell, target) === 1 ? effectiveAtk(state, defender) : 0;
        const dies = retaliation >= attacker.hp && !attacker.shieldUp;
        score =
          (kills ? 26 + creatureValueFacile(state, defender) : atk * 3.2) -
          (dies ? creatureValueFacile(state, attacker) * 0.95 : 0);
        if (defender.keywords.includes('provocazione')) score += 4;
      }
      if (!best || score > best.score) best = { from: cell, target, score };
    }
  }
  if (!best) return null;
  if (best.target.god !== null) return best;
  return best.score >= params.tradeBar ? best : null;
}

function creatureActionsFacile(state: GameState): void {
  const owner = state.turn;
  const params = PARAMS.facile;
  for (let guard = 0; guard < 40 && state.winner === null; guard++) {
    const atk = bestAttackFacile(state);
    if (atk && rand(state) >= params.mistake) {
      attack(state, atk.from, atk.target);
      continue;
    }
    let bestMove: { from: Cell; to: Cell; gain: number } | null = null;
    for (const cell of state.cells) {
      const creature = cell.occupant;
      if (!creature || creature.owner !== owner || creature.movesLeft <= 0) continue;
      const current = positionScore(state, owner, cell, creature);
      for (const dest of moveTargets(state, cell.col, cell.row)) {
        const gain = positionScore(state, owner, dest, creature) - current;
        if (!bestMove || gain > bestMove.gain) bestMove = { from: cell, to: dest, gain };
      }
    }
    if (bestMove && bestMove.gain > 0.6 && rand(state) >= params.mistake) {
      moveCreature(state, bestMove.from, bestMove.to);
      continue;
    }
    break;
  }
}

function playCardsFacile(state: GameState): void {
  const owner = state.turn;
  const params = PARAMS.facile;
  const player = state.players[owner];
  for (let guard = 0; guard < 20 && state.winner === null; guard++) {
    let acted = false;
    const summonable = player.hand
      .map((h) => ({ h, def: CARD_BY_ID[h.defId] }))
      .filter(({ def }) => def && def.type !== 'evento' && cardPlayable(state, owner, def))
      .sort((a, b) => b.def.cost - a.def.cost);
    if (summonable.length && summonCells(state, owner).length) {
      const { h, def } = summonable[0];
      const cells = summonCells(state, owner);
      const cell = cells.reduce((best, c) =>
        summonScore(state, owner, c, def.id) > summonScore(state, owner, best, def.id) ? c : best,
      );
      if (rand(state) >= params.mistake || player.faeria >= def.cost + 3) {
        playCard(state, h.uid, cell);
        acted = true;
      }
    }
    if (acted) continue;

    for (const h of [...player.hand]) {
      const def = CARD_BY_ID[h.defId];
      if (!def || def.type !== 'evento' || !cardPlayable(state, owner, def)) continue;
      const eff = extras(def).effect;
      if (!eff?.kind) continue;
      const enemy = 1 - owner;
      const amount = eff.amount ?? 0;
      if (eff.kind === 'faeria' || eff.kind === 'pesca') {
        if (eff.kind === 'pesca' && player.hand.length > 6) continue;
        playCard(state, h.uid);
        acted = true;
        break;
      }
      if (eff.kind === 'cura-e-pesca') {
        if (player.hp <= 15 || player.hand.length <= 3) {
          playCard(state, h.uid);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'area-nemici' || eff.kind === 'area-tutti') {
        const foes = state.cells.filter((c) => c.occupant && c.occupant.owner === enemy);
        const kills = foes.filter((c) => c.occupant!.hp <= amount && !c.occupant!.shieldUp).length;
        const ownLoss =
          eff.kind === 'area-tutti'
            ? state.cells.filter((c) => c.occupant && c.occupant.owner === owner && c.occupant!.hp <= amount).length
            : 0;
        if (((foes.length >= 2 && kills >= 1) || kills >= 2) && ownLoss <= kills) {
          playCard(state, h.uid);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'rimbalzo') {
        const foes = state.cells
          .filter((c) => c.occupant && c.occupant.owner === enemy && CARD_BY_ID[c.occupant.defId]?.type === 'creatura')
          .sort((a, b) => creatureValueFacile(state, b.occupant!) - creatureValueFacile(state, a.occupant!));
        if (foes.length && creatureValueFacile(state, foes[0].occupant!) >= 12 && rand(state) >= params.mistake) {
          playCard(state, h.uid, foes[0]);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'danno') {
        const foes = state.cells
          .filter((c) => c.occupant && c.occupant.owner === enemy)
          .sort((a, b) => creatureValueFacile(state, b.occupant!) - creatureValueFacile(state, a.occupant!));
        const killable = foes.find((c) => c.occupant!.hp <= amount && !c.occupant!.shieldUp);
        if (killable && creatureValueFacile(state, killable.occupant!) >= 9) {
          playCard(state, h.uid, killable);
          acted = true;
          break;
        }
        if (!eff.onlyCreature && state.players[enemy].hp <= amount) {
          playCard(state, h.uid, GOD_POS[enemy]);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'cura') {
        if (player.hp <= 11) {
          playCard(state, h.uid, GOD_POS[owner]);
          acted = true;
          break;
        }
        const hurt = state.cells
          .filter((c) => c.occupant && c.occupant.owner === owner && c.occupant.maxHp - c.occupant.hp >= 3)
          .sort((a, b) => creatureValueFacile(state, b.occupant!) - creatureValueFacile(state, a.occupant!))[0];
        if (hurt) {
          playCard(state, h.uid, hurt);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'potenzia') {
        const mine = creaturesOf(state, owner).sort(
          (a, b) => creatureValueFacile(state, b) - creatureValueFacile(state, a),
        )[0];
        if (mine) {
          const cell = state.cells.find((c) => c.occupant?.uid === mine.uid)!;
          playCard(state, h.uid, cell);
          acted = true;
          break;
        }
        continue;
      }
      // Kind sconosciuto: Facile lo ignora (resta in mano), non si blocca.
    }
    if (!acted) break;
  }
}

function landActionFacile(state: GameState): void {
  const owner = state.turn;
  const player = state.players[owner];
  if (state.landActionUsed) return;
  const params = PARAMS.facile;
  const elementLands = landCount(state, owner, player.element);
  const needsElement = player.hand.some((h) => {
    const def = CARD_BY_ID[h.defId];
    return def && def.req > elementLands && def.cost <= player.faeria + 3;
  });
  const totalLands = landCount(state, owner);
  let action: LandAction;
  if (needsElement && elementLands < 3) action = 'elementale';
  else if (player.hand.length <= 2) action = 'pesca';
  else if (totalLands < 9) action = 'due-neutre';
  else if (player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.faeria + 1)) action = 'faeria';
  else action = rand(state) < 0.5 ? 'pesca' : 'due-neutre';

  chooseLandAction(state, action);
  while (state.pendingLand && state.winner === null) {
    const legal = legalLandCells(state, owner);
    if (!legal.length) {
      cancelPendingLand(state);
      break;
    }
    const cell =
      rand(state) < params.mistake
        ? legal[Math.floor(rand(state) * legal.length)]
        : legal.reduce((best, c) => (landCellScore(state, owner, c) > landCellScore(state, owner, best) ? c : best));
    placeLand(state, cell.col, cell.row);
  }
}

function facileTurn(state: GameState): void {
  landActionFacile(state);
  creatureActionsFacile(state);
  playCardsFacile(state);
  creatureActionsFacile(state);
  playCardsFacile(state);
}

/** Esegue l'intero turno dell'AI (state.turn deve essere il giocatore AI) e passa il turno. */
export function takeAiTurn(state: GameState, difficulty: Difficulty = 'normale'): void {
  const owner = state.turn;
  try {
    if (state.pendingLand) cancelPendingLand(state);
    if (difficulty === 'facile') facileTurn(state);
    else smartTurn(state, difficulty);
  } catch {
    // Fallback sicuro: qualunque cosa succeda, il turno si chiude.
    try {
      cancelPendingLand(state);
    } catch {
      /* stato già chiuso */
    }
  }
  if (state.winner === null && state.turn === owner) {
    try {
      endTurn(state);
    } catch {
      /* partita finita durante il turno */
    }
  }
}
