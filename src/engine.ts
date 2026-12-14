// Motore di gioco puro di Terre Vive: nessuna dipendenza dalla UI, tutto testabile.
// Log ed errori sono messaggi {key, params} (vedi i18n.ts): il motore non
// conosce la lingua, la UI li rende in inglese o italiano.
import { CARD_BY_ID, buildDeck, type CardDef, type Element, type Keyword } from './cards';
import { LocalizedError, type Message, type MsgKey } from './i18n';

export type LogEntry = Message;

export const COLS = 7;
export const ROWS = 9;
export const GOD_HP = 20;
export const HAND_LIMIT = 8;
export const GOD_POS: ReadonlyArray<{ col: number; row: number }> = [
  { col: 3, row: 8 }, // giocatore 0 in basso
  { col: 3, row: 0 }, // giocatore 1 in alto
];
export const WELLS: ReadonlyArray<{ col: number; row: number }> = [
  { col: 0, row: 2 },
  { col: 6, row: 2 },
  { col: 0, row: 6 },
  { col: 6, row: 6 },
];

export type LandType = Element | 'neutra';
export type LandAction = 'due-neutre' | 'elementale' | 'pesca' | 'faeria';

export interface HandCard {
  uid: number;
  defId: string;
}

export interface Creature {
  uid: number;
  defId: string;
  owner: number;
  atk: number;
  hp: number;
  maxHp: number;
  keywords: Keyword[];
  movesLeft: number;
  attacksLeft: number;
  shieldUp: boolean;
  /**
   * Bonus vita da aura (auraHp) già applicato a hp/maxHp da refreshAuras().
   * Opzionale per compatibilità con creature costruite a mano nei test.
   */
  auraHpApplied?: number;
}

/** Pozzo di elisir: posizione e carica (serializzabile nello stato). */
export interface WellState {
  col: number;
  row: number;
  /** true = carico: a fine turno una creatura adiacente raccoglie +1 energia. */
  charged: boolean;
}

export interface Cell {
  col: number;
  row: number;
  land: LandType | null;
  landOwner: number | null;
  occupant: Creature | null;
  well: boolean;
  god: number | null;
}

export interface PlayerState {
  name: string;
  element: Element;
  hp: number;
  faeria: number;
  deck: string[];
  hand: HandCard[];
  fatigue: number;
}

export interface GameState {
  cells: Cell[];
  players: [PlayerState, PlayerState];
  turn: number;
  turnCount: number;
  landActionUsed: boolean;
  pendingLand: { type: LandType; remaining: number; placed: number } | null;
  winner: number | null;
  /** Carica di elisir dei 4 pozzi, nello stesso ordine di WELLS. */
  wells: WellState[];
  log: LogEntry[];
  rngState: number;
  nextUid: number;
}

// ---------- utilità griglia esagonale (offset odd-r) ----------

export const inBoard = (col: number, row: number): boolean => col >= 0 && col < COLS && row >= 0 && row < ROWS;

export function neighbors(col: number, row: number): Array<{ col: number; row: number }> {
  const dirs =
    row % 2 === 0
      ? [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]]
      : [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
  return dirs
    .map(([dc, dr]) => ({ col: col + dc, row: row + dr }))
    .filter((p) => inBoard(p.col, p.row));
}

function toCube(col: number, row: number): [number, number, number] {
  const x = col - (row - (row & 1)) / 2;
  const z = row;
  return [x, -x - z, z];
}

export function hexDistance(a: { col: number; row: number }, b: { col: number; row: number }): number {
  const [ax, ay, az] = toCube(a.col, a.row);
  const [bx, by, bz] = toCube(b.col, b.row);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export const cellAt = (state: GameState, col: number, row: number): Cell => state.cells[row * COLS + col];

export function rand(state: GameState): number {
  // mulberry32 con stato nel GameState: partite riproducibili da seed.
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(state: GameState, deck: string[]): string[] {
  const out = [...deck];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(state) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function log(state: GameState, key: MsgKey, params?: Record<string, string | number>): void {
  state.log.push(params ? { key, params } : { key });
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
}

// ---------- creazione partita ----------

export interface PlayerSetup {
  name: string;
  element: Element;
  deck?: string[];
}

export function createGame(setups: [PlayerSetup, PlayerSetup], seed = Date.now() % 2147483647): GameState {
  const cells: Cell[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      cells.push({
        col,
        row,
        land: null,
        landOwner: null,
        occupant: null,
        well: WELLS.some((w) => w.col === col && w.row === row),
        god: GOD_POS.findIndex((g) => g.col === col && g.row === row) >= 0
          ? GOD_POS.findIndex((g) => g.col === col && g.row === row)
          : null,
      });
    }
  }
  const state: GameState = {
    cells,
    players: setups.map((s) => ({
      name: s.name,
      element: s.element,
      hp: GOD_HP,
      faeria: 0,
      deck: [],
      hand: [],
      fatigue: 0,
    })) as unknown as [PlayerState, PlayerState],
    turn: 0,
    turnCount: 1,
    landActionUsed: false,
    pendingLand: null,
    winner: null,
    wells: WELLS.map((w) => ({ col: w.col, row: w.row, charged: true })),
    log: [],
    rngState: seed | 0,
    nextUid: 1,
  };
  setups.forEach((setup, i) => {
    state.players[i].deck = shuffle(state, setup.deck ?? buildDeck(setup.element));
    const opening = i === 0 ? 3 : 4;
    for (let n = 0; n < opening; n++) drawCard(state, i, true);
  });
  log(state, 'log.gameStarted', { player: setups[0].name, player2: setups[1].name });
  beginTurn(state);
  return state;
}

function drawCard(state: GameState, playerIdx: number, opening = false): void {
  const player = state.players[playerIdx];
  const defId = player.deck.pop();
  if (defId === undefined) {
    if (!opening) {
      player.fatigue += 1;
      log(state, 'log.fatigue', { player: player.name, amount: player.fatigue });
      damageGod(state, playerIdx, player.fatigue);
    }
    return;
  }
  if (player.hand.length >= HAND_LIMIT) {
    log(state, 'log.handFullDiscard', { player: player.name, card: defId });
    return;
  }
  player.hand.push({ uid: state.nextUid++, defId });
}

function beginTurn(state: GameState): void {
  const player = state.players[state.turn];
  state.landActionUsed = false;
  state.pendingLand = null;
  // Elisir: a inizio turno tutti i pozzi scarichi si ricaricano, prima di
  // qualsiasi azione. La raccolta avviene a fine turno (vedi endTurn).
  const recharged = state.wells.filter((w) => !w.charged);
  for (const well of recharged) well.charged = true;
  if (recharged.length > 0) log(state, 'log.wellsRecharged', { amount: recharged.length });
  player.faeria += 3;
  // Effetti di inizio turno delle strutture, in ordine di plancia. Dopo
  // ogni struttura si risolvono le morti (Ultimo Respiro incluso): una
  // struttura distrutta da un effetto precedente non si attiva.
  for (const cell of state.cells) {
    if (state.winner !== null) break;
    const occ = cell.occupant;
    if (!occ || occ.owner !== state.turn || occ.hp <= 0) continue;
    const def = CARD_BY_ID[occ.defId];
    if (def.type !== 'struttura' || !def.onTurnStart) continue;
    const effects = Array.isArray(def.onTurnStart) ? def.onTurnStart : [def.onTurnStart];
    for (const eff of effects) {
      if (eff.kind === 'faeria') {
        player.faeria += eff.amount;
        log(state, 'log.structureEnergy', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'cura-dio') {
        player.hp = Math.min(GOD_HP, player.hp + eff.amount);
        log(state, 'log.structureHealGod', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'cura-creature') {
        for (const c of creaturesOf(state, state.turn)) c.hp = Math.min(c.maxHp, c.hp + eff.amount);
        log(state, 'log.structureHealCreatures', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'potenzia-creature') {
        for (const c of creaturesOf(state, state.turn)) {
          c.atk += eff.atk;
          c.maxHp += eff.hp;
          c.hp += eff.hp;
        }
        log(state, 'log.structureBuffCreatures', { card: def.id });
      } else if (eff.kind === 'danno-area-nemici') {
        log(state, 'log.structureDamageEnemies', { card: def.id, amount: eff.amount });
        for (const enemy of occupantsOf(state, 1 - state.turn)) damageCreature(state, enemy, eff.amount);
      } else if (eff.kind === 'danno-dio') {
        log(state, 'log.structureDamageGod', { card: def.id, amount: eff.amount });
        damageGod(state, 1 - state.turn, eff.amount);
      }
    }
    cleanup(state);
  }
  if (state.winner !== null) return;
  for (const creature of creaturesOf(state, state.turn)) {
    const def = CARD_BY_ID[creature.defId];
    creature.movesLeft = def.type === 'struttura' ? 0 : creature.keywords.includes('carica') ? 2 : 1;
    creature.attacksLeft = def.type === 'struttura' ? 0 : 1;
  }
  drawCard(state, state.turn);
  log(state, 'log.turnOf', { player: player.name, energy: player.faeria });
  checkWinner(state);
}

// ---------- interrogazioni ----------

export function creaturesOf(state: GameState, owner: number): Creature[] {
  return state.cells
    .map((c) => c.occupant)
    .filter((o): o is Creature => o !== null && o.owner === owner && CARD_BY_ID[o.defId].type === 'creatura');
}

export function occupantsOf(state: GameState, owner: number): Creature[] {
  return state.cells.map((c) => c.occupant).filter((o): o is Creature => o !== null && o.owner === owner);
}

export function landCount(state: GameState, owner: number, type?: LandType): number {
  return state.cells.filter(
    (c) => c.landOwner === owner && c.land !== null && (type === undefined || c.land === type),
  ).length;
}

export function effectiveAtk(state: GameState, creature: Creature): number {
  if (CARD_BY_ID[creature.defId].type !== 'creatura') return 0;
  let aura = 0;
  for (const cell of state.cells) {
    const occ = cell.occupant;
    if (occ && occ.hp > 0 && occ.owner === creature.owner) aura += CARD_BY_ID[occ.defId].auraAtk ?? 0;
  }
  return creature.atk + aura;
}

/**
 * Bonus vita da aura che spetta a una creatura: somma di auraHp delle altre
 * unità proprie vive in campo (la sorgente non potenzia se stessa; le
 * strutture non ricevono il bonus).
 */
export function auraHpBonus(state: GameState, creature: Creature): number {
  if (CARD_BY_ID[creature.defId].type !== 'creatura') return 0;
  let bonus = 0;
  for (const cell of state.cells) {
    const occ = cell.occupant;
    if (occ && occ.hp > 0 && occ.owner === creature.owner && occ.uid !== creature.uid) {
      bonus += CARD_BY_ID[occ.defId].auraHp ?? 0;
    }
  }
  return bonus;
}

/**
 * Riallinea hp/maxHp di ogni creatura viva al bonus aura corrente.
 * Da chiamare quando una sorgente di aura entra/esce dal campo o una
 * creatura viene evocata. Applicazione: +vita anche alla vita corrente.
 * Rimozione: vita massima e corrente scendono, ma la corrente non scende
 * mai sotto 1: perdere l'aura non uccide una creatura ferita. Le creature
 * già a hp <= 0 (in attesa di cleanup) non vengono toccate: l'aura non
 * resuscita nessuno.
 */
export function refreshAuras(state: GameState): void {
  for (const cell of state.cells) {
    const creature = cell.occupant;
    if (!creature || creature.hp <= 0) continue;
    if (CARD_BY_ID[creature.defId].type !== 'creatura') continue;
    const desired = auraHpBonus(state, creature);
    const applied = creature.auraHpApplied ?? 0;
    const delta = desired - applied;
    if (delta > 0) {
      creature.maxHp += delta;
      creature.hp += delta;
    } else if (delta < 0) {
      creature.maxHp += delta;
      creature.hp = Math.max(1, Math.min(creature.hp + delta, creature.maxHp));
    }
    creature.auraHpApplied = desired;
  }
}

export function legalLandCells(state: GameState, owner: number): Cell[] {
  return state.cells.filter((cell) => {
    if (cell.land !== null || cell.well || cell.god !== null) return false;
    return neighbors(cell.col, cell.row).some((n) => {
      const nc = cellAt(state, n.col, n.row);
      return (nc.land !== null && nc.landOwner === owner) || nc.god === owner;
    });
  });
}

export function summonCells(state: GameState, owner: number): Cell[] {
  return state.cells.filter((c) => c.land !== null && c.landOwner === owner && c.occupant === null);
}

export function cardPlayable(state: GameState, playerIdx: number, def: CardDef): boolean {
  const player = state.players[playerIdx];
  if (def.cost > player.faeria) return false;
  if (def.req > 0 && landCount(state, playerIdx, def.element as LandType) < def.req) return false;
  if (def.type !== 'evento' && summonCells(state, playerIdx).length === 0) return false;
  if (def.effect?.kind === 'rimbalzo' && creaturesOf(state, 1 - playerIdx).length === 0) return false;
  if (def.effect?.kind === 'potenzia' && creaturesOf(state, playerIdx).length === 0) return false;
  return true;
}

export function moveTargets(state: GameState, col: number, row: number): Cell[] {
  const cell = cellAt(state, col, row);
  const creature = cell.occupant;
  if (!creature || creature.owner !== state.turn || creature.movesLeft <= 0) return [];
  if (CARD_BY_ID[creature.defId].type === 'struttura') return [];
  const flying = creature.keywords.includes('volo');
  return neighbors(col, row)
    .map((n) => cellAt(state, n.col, n.row))
    .filter((c) => c.occupant === null && !c.well && c.god === null && (c.land !== null || flying));
}

export function attackTargets(state: GameState, col: number, row: number): Cell[] {
  const cell = cellAt(state, col, row);
  const creature = cell.occupant;
  if (!creature || creature.owner !== state.turn || creature.attacksLeft <= 0) return [];
  if (effectiveAtk(state, creature) <= 0) return [];
  const range = creature.keywords.includes('distanza') ? 3 : 1;
  // Provocazione: se adiacente a una creatura nemica con provocazione, può attaccare solo lei.
  const adjacentTaunts = neighbors(col, row)
    .map((n) => cellAt(state, n.col, n.row))
    .filter(
      (c) =>
        c.occupant !== null && c.occupant.owner !== creature.owner && c.occupant.keywords.includes('provocazione'),
    );
  if (adjacentTaunts.length > 0) return adjacentTaunts;
  return state.cells.filter((c) => {
    if (hexDistance(cell, c) > range || hexDistance(cell, c) === 0) return false;
    if (c.god !== null) return c.god !== creature.owner;
    return c.occupant !== null && c.occupant.owner !== creature.owner;
  });
}

/** True se il pozzo in (col,row) è carico di elisir. */
export function wellCharged(state: GameState, col: number, row: number): boolean {
  return state.wells.find((w) => w.col === col && w.row === row)?.charged ?? false;
}

function wellAdjacentCreature(state: GameState, well: WellState, owner: number): boolean {
  return neighbors(well.col, well.row).some((n) => {
    const occ = cellAt(state, n.col, n.row).occupant;
    return occ !== null && occ.hp > 0 && occ.owner === owner && CARD_BY_ID[occ.defId].type === 'creatura';
  });
}

/**
 * Energia che il giocatore raccoglierebbe dai pozzi terminando il turno
 * ora: +1 per ogni pozzo CARICO con almeno una sua creatura adiacente
 * (massimo 1 per pozzo, anche con più creature adiacenti).
 */
export function harvestAmount(state: GameState, owner: number): number {
  return state.wells.filter((w) => w.charged && wellAdjacentCreature(state, w, owner)).length;
}

// ---------- danni e morte ----------

function damageGod(state: GameState, playerIdx: number, amount: number): void {
  if (amount <= 0) return;
  state.players[playerIdx].hp -= amount;
  checkWinner(state);
}

function damageCreature(state: GameState, creature: Creature, amount: number): void {
  if (amount <= 0) return;
  if (creature.shieldUp) {
    creature.shieldUp = false;
    log(state, 'log.shieldBlocks', { card: creature.defId });
    return;
  }
  creature.hp -= amount;
}

const resolvingDeaths = new WeakSet<GameState>();

/**
 * Risolve le morti in coda, in modo deterministico e iterativo:
 * 1. raccoglie tutte le unità a hp <= 0 in ordine di plancia (riga per
 *    riga, da sinistra a destra) e le rimuove insieme;
 * 2. riallinea le aure vita (le sorgenti morte non potenziano più);
 * 3. attiva gli Ultimi Respiri nell'ordine di plancia raccolto;
 * 4. ripete: gli effetti possono uccidere altre unità (danni ad area,
 *    evocazione della Fenice Giovane...), che muoiono nel giro successivo.
 * Le chiamate rientranti (effetti che evocano/danneggiano durante la
 * risoluzione) non fanno nulla: ci pensa il giro esterno.
 */
function cleanup(state: GameState): void {
  if (resolvingDeaths.has(state)) return;
  resolvingDeaths.add(state);
  try {
    for (;;) {
      const dead: Array<{ creature: Creature; col: number; row: number }> = [];
      for (const cell of state.cells) {
        if (cell.occupant && cell.occupant.hp <= 0) {
          dead.push({ creature: cell.occupant, col: cell.col, row: cell.row });
        }
      }
      if (dead.length === 0) break;
      for (const entry of dead) {
        log(state, 'log.destroyed', { card: entry.creature.defId });
        cellAt(state, entry.col, entry.row).occupant = null;
      }
      refreshAuras(state);
      for (const entry of dead) applyDeathEffect(state, entry.creature, entry.col, entry.row);
    }
  } finally {
    resolvingDeaths.delete(state);
  }
  checkWinner(state);
}

/** Ultimo Respiro di una creatura appena rimossa dal campo. */
function applyDeathEffect(state: GameState, creature: Creature, col: number, row: number): void {
  const def = CARD_BY_ID[creature.defId];
  const eff = def.onDeath;
  if (!eff) return;
  const owner = creature.owner;
  log(state, 'log.lastBreath', { card: def.id });
  switch (eff.kind) {
    case 'pesca':
      for (let i = 0; i < eff.amount; i++) drawCard(state, owner);
      break;
    case 'faeria':
      state.players[owner].faeria += eff.amount;
      break;
    case 'cura-dio':
      state.players[owner].hp = Math.min(GOD_HP, state.players[owner].hp + eff.amount);
      break;
    case 'danno-area-nemici':
      for (const occ of occupantsOf(state, 1 - owner)) damageCreature(state, occ, eff.amount);
      break;
    case 'potenzia-altre':
      for (const occ of creaturesOf(state, owner)) {
        if (occ.hp <= 0) continue;
        occ.atk += eff.atk;
        occ.maxHp += eff.hp;
        occ.hp += eff.hp;
      }
      break;
    case 'evoca-rinascita': {
      // Casella della morte se è una terra propria libera, altrimenti la
      // prima terra propria libera adiacente (ordine neighbors), altrimenti nulla.
      const deathCell = cellAt(state, col, row);
      const legal = (cell: Cell): boolean =>
        cell.occupant === null && cell.god === null && !cell.well &&
        cell.land !== null && cell.landOwner === owner;
      const target = legal(deathCell)
        ? deathCell
        : neighbors(col, row).map((n) => cellAt(state, n.col, n.row)).find(legal);
      if (target) summonCreature(state, eff.cardId, owner, target, 'token');
      break;
    }
  }
}

/**
 * Piazza una creatura/struttura su una cella (evocazione da mano o da
 * effetto), riallinea le aure e attiva l'effetto all'evocazione.
 * announce: 'summon' logga come evocazione del giocatore, 'token' come
 * evocazione da effetto. Non chiama cleanup: lo fa il chiamante.
 */
function summonCreature(
  state: GameState,
  defId: string,
  owner: number,
  cell: Cell,
  announce: 'summon' | 'token',
): Creature {
  const def = CARD_BY_ID[defId];
  const haste = def.keywords.includes('scatto');
  const creature: Creature = {
    uid: state.nextUid++,
    defId: def.id,
    owner,
    atk: def.atk,
    hp: def.hp,
    maxHp: def.hp,
    keywords: [...def.keywords],
    movesLeft: def.type === 'struttura' ? 0 : haste ? (def.keywords.includes('carica') ? 2 : 1) : 0,
    attacksLeft: def.type === 'struttura' ? 0 : haste ? 1 : 0,
    shieldUp: def.keywords.includes('scudo'),
    auraHpApplied: 0,
  };
  cell.occupant = creature;
  if (announce === 'summon') {
    log(state, 'log.summon', { player: state.players[owner].name, card: def.id, atk: def.atk, hp: def.hp });
  } else {
    log(state, 'log.tokenSummon', { player: state.players[owner].name, card: def.id });
  }
  refreshAuras(state);
  applySummonEffect(state, def, creature, cell);
  return creature;
}

function checkWinner(state: GameState): void {
  if (state.winner !== null) return;
  const [a, b] = state.players;
  if (a.hp <= 0 && b.hp <= 0) state.winner = a.hp === b.hp ? state.turn : a.hp > b.hp ? 0 : 1;
  else if (a.hp <= 0) state.winner = 1;
  else if (b.hp <= 0) state.winner = 0;
  if (state.winner !== null) log(state, 'log.wins', { player: state.players[state.winner].name });
}

function ensurePlaying(state: GameState): void {
  if (state.winner !== null) throw new LocalizedError('err.gameOver');
}

// ---------- azioni ----------

export function chooseLandAction(state: GameState, action: LandAction): void {
  ensurePlaying(state);
  if (state.landActionUsed) throw new LocalizedError('err.landActionUsed');
  const player = state.players[state.turn];
  state.landActionUsed = true;
  if (action === 'pesca') {
    drawCard(state, state.turn);
    log(state, 'log.landActionDraw', { player: player.name });
  } else if (action === 'faeria') {
    player.faeria += 1;
    log(state, 'log.landActionEnergy', { player: player.name });
  } else if (action === 'due-neutre') {
    state.pendingLand = { type: 'neutra', remaining: 2, placed: 0 };
  } else {
    state.pendingLand = { type: player.element, remaining: 1, placed: 0 };
  }
}

export function placeLand(state: GameState, col: number, row: number): void {
  ensurePlaying(state);
  if (!state.pendingLand) throw new LocalizedError('err.chooseLandFirst');
  const legal = legalLandCells(state, state.turn);
  if (!legal.some((c) => c.col === col && c.row === row)) {
    throw new LocalizedError('err.landNotPlaceable');
  }
  const cell = cellAt(state, col, row);
  cell.land = state.pendingLand.type;
  cell.landOwner = state.turn;
  state.pendingLand.remaining -= 1;
  state.pendingLand.placed += 1;
  log(state, 'log.landCreated', { player: state.players[state.turn].name, land: state.pendingLand.type });
  if (state.pendingLand.remaining <= 0) state.pendingLand = null;
}

/** Annulla il piazzamento in corso; se nessuna terra è stata piazzata, l'azione torna disponibile. */
export function cancelPendingLand(state: GameState): void {
  if (!state.pendingLand) return;
  if (state.pendingLand.placed === 0) state.landActionUsed = false;
  state.pendingLand = null;
}

export function playCard(state: GameState, handUid: number, target?: { col: number; row: number }): void {
  ensurePlaying(state);
  const player = state.players[state.turn];
  const idx = player.hand.findIndex((h) => h.uid === handUid);
  if (idx < 0) throw new LocalizedError('err.cardNotInHand');
  const def = CARD_BY_ID[player.hand[idx].defId];
  if (def.cost > player.faeria) throw new LocalizedError('err.notEnoughEnergy', { cost: def.cost, have: player.faeria });
  if (def.req > 0 && landCount(state, state.turn, def.element as LandType) < def.req) {
    throw new LocalizedError('err.needLands', { req: def.req, element: def.element });
  }

  if (def.type !== 'evento') {
    if (!target) throw new LocalizedError('err.chooseSummonLand');
    const cell = cellAt(state, target.col, target.row);
    if (cell.land === null || cell.landOwner !== state.turn || cell.occupant !== null) {
      throw new LocalizedError('err.summonOwnLandOnly');
    }
    player.faeria -= def.cost;
    player.hand.splice(idx, 1);
    summonCreature(state, def.id, state.turn, cell, 'summon');
    cleanup(state);
    return;
  }

  // Eventi
  const effect = def.effect;
  if (!effect) throw new LocalizedError('err.eventNoEffect');
  const needsTarget =
    effect.kind === 'danno' || effect.kind === 'cura' || effect.kind === 'potenzia' || effect.kind === 'rimbalzo';
  let targetCell: Cell | null = null;
  if (needsTarget) {
    if (!target) throw new LocalizedError('err.chooseTarget');
    targetCell = cellAt(state, target.col, target.row);
    if (effect.kind === 'potenzia') {
      if (
        !targetCell.occupant ||
        targetCell.occupant.owner !== state.turn ||
        CARD_BY_ID[targetCell.occupant.defId].type !== 'creatura'
      ) {
        throw new LocalizedError('err.buffOwnOnly');
      }
    } else if (effect.kind === 'rimbalzo') {
      if (
        !targetCell.occupant ||
        targetCell.occupant.owner === state.turn ||
        CARD_BY_ID[targetCell.occupant.defId].type !== 'creatura'
      ) {
        throw new LocalizedError('err.enemyCreatureOnly');
      }
    } else if (targetCell.occupant === null && targetCell.god === null) {
      throw new LocalizedError('err.invalidTarget');
    }
    if (effect.kind === 'danno' && effect.onlyCreature && targetCell.god !== null) {
      throw new LocalizedError('err.creatureOnlyTarget');
    }
  }
  player.faeria -= def.cost;
  player.hand.splice(idx, 1);
  log(state, 'log.playEvent', { player: player.name, card: def.id });
  switch (effect.kind) {
    case 'danno':
      if (targetCell!.god !== null) damageGod(state, targetCell!.god, effect.amount);
      else damageCreature(state, targetCell!.occupant!, effect.amount);
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    case 'cura':
      if (targetCell!.god !== null) {
        const p = state.players[targetCell!.god];
        p.hp = Math.min(GOD_HP, p.hp + effect.amount);
      } else {
        const occ = targetCell!.occupant!;
        occ.hp = Math.min(occ.maxHp, occ.hp + effect.amount);
      }
      break;
    case 'potenzia': {
      const occ = targetCell!.occupant!;
      occ.atk += effect.atk;
      occ.maxHp += effect.hp;
      occ.hp += effect.hp;
      if (effect.shield && !occ.shieldUp) {
        occ.shieldUp = true;
        if (!occ.keywords.includes('scudo')) occ.keywords.push('scudo');
        log(state, 'log.shieldGranted', { card: occ.defId });
      }
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    }
    case 'rimbalzo': {
      // La creatura torna in mano al proprietario come carta nuova: perde
      // potenziamenti, danni, scudo concesso e aure applicate. Se la mano
      // del proprietario è piena resta in campo (l'evento è comunque speso).
      const occ = targetCell!.occupant!;
      const owner = state.players[occ.owner];
      if (owner.hand.length >= HAND_LIMIT) {
        log(state, 'log.bounceHandFull', { player: owner.name, card: occ.defId });
      } else {
        targetCell!.occupant = null;
        owner.hand.push({ uid: state.nextUid++, defId: occ.defId });
        log(state, 'log.bounce', { player: owner.name, card: occ.defId });
        refreshAuras(state);
      }
      break;
    }
    case 'pesca':
      for (let i = 0; i < effect.amount; i++) drawCard(state, state.turn);
      break;
    case 'faeria':
      player.faeria += effect.amount;
      break;
    case 'area-nemici':
      for (const occ of occupantsOf(state, 1 - state.turn)) damageCreature(state, occ, effect.amount);
      break;
    case 'area-tutti':
      for (const occ of [...occupantsOf(state, 0), ...occupantsOf(state, 1)]) damageCreature(state, occ, effect.amount);
      break;
    case 'cura-e-pesca':
      player.hp = Math.min(GOD_HP, player.hp + effect.amount);
      drawCard(state, state.turn);
      break;
  }
  cleanup(state);
}

function applySummonEffect(state: GameState, def: CardDef, summoned: Creature, cell: Cell): void {
  const eff = def.onSummon;
  if (!eff) return;
  const owner = summoned.owner;
  const player = state.players[owner];
  switch (eff.kind) {
    case 'pesca':
      for (let i = 0; i < eff.amount; i++) drawCard(state, owner);
      break;
    case 'faeria':
      player.faeria += eff.amount;
      break;
    case 'cura-dio':
      player.hp = Math.min(GOD_HP, player.hp + eff.amount);
      break;
    case 'danno-dio':
      damageGod(state, 1 - owner, eff.amount);
      break;
    case 'danno-area-nemici':
      for (const occ of occupantsOf(state, 1 - owner)) damageCreature(state, occ, eff.amount);
      break;
    case 'danno-creatura-piu-forte': {
      // Più attacco effettivo; pareggio: prima in ordine di plancia.
      let best: Creature | null = null;
      for (const occ of creaturesOf(state, 1 - owner)) {
        if (occ.hp <= 0) continue;
        if (!best || effectiveAtk(state, occ) > effectiveAtk(state, best)) best = occ;
      }
      if (best) {
        log(state, 'log.summonStrike', { card: def.id, card2: best.defId, amount: eff.amount });
        damageCreature(state, best, eff.amount);
      }
      break;
    }
    case 'potenzia-altre':
      for (const occ of creaturesOf(state, owner)) {
        if (occ.uid === summoned.uid || occ.hp <= 0) continue;
        occ.atk += eff.atk;
        occ.maxHp += eff.hp;
        occ.hp += eff.hp;
      }
      break;
    case 'evoca-adiacenti': {
      // Terre proprie libere adiacenti, in ordine neighbors(), finché ce ne sono.
      let placed = 0;
      for (const n of neighbors(cell.col, cell.row)) {
        if (placed >= eff.amount) break;
        const target = cellAt(state, n.col, n.row);
        if (target.occupant !== null || target.land === null || target.landOwner !== owner) continue;
        summonCreature(state, eff.cardId, owner, target, 'token');
        placed += 1;
      }
      break;
    }
  }
}

export function moveCreature(state: GameState, from: { col: number; row: number }, to: { col: number; row: number }): void {
  ensurePlaying(state);
  const targets = moveTargets(state, from.col, from.row);
  if (!targets.some((c) => c.col === to.col && c.row === to.row)) {
    throw new LocalizedError('err.invalidMove');
  }
  const fromCell = cellAt(state, from.col, from.row);
  const creature = fromCell.occupant!;
  fromCell.occupant = null;
  cellAt(state, to.col, to.row).occupant = creature;
  creature.movesLeft -= 1;
  log(state, 'log.move', { card: creature.defId });
}

export function attack(state: GameState, from: { col: number; row: number }, target: { col: number; row: number }): void {
  ensurePlaying(state);
  const targets = attackTargets(state, from.col, from.row);
  if (!targets.some((c) => c.col === target.col && c.row === target.row)) {
    throw new LocalizedError('err.invalidAttack');
  }
  const attackerCell = cellAt(state, from.col, from.row);
  const attacker = attackerCell.occupant!;
  const targetCell = cellAt(state, target.col, target.row);
  attacker.attacksLeft -= 1;
  const atk = effectiveAtk(state, attacker);
  if (targetCell.god !== null) {
    log(state, 'log.attackGod', { card: attacker.defId, amount: atk });
    damageGod(state, targetCell.god, atk);
  } else {
    const defender = targetCell.occupant!;
    const retaliation = hexDistance(from, target) === 1 ? effectiveAtk(state, defender) : 0;
    log(state, retaliation ? 'log.attackRetaliation' : 'log.attack', {
      card: attacker.defId,
      card2: defender.defId,
      amount: atk,
      retaliation,
    });
    damageCreature(state, defender, atk);
    damageCreature(state, attacker, retaliation);
  }
  cleanup(state);
}

export function endTurn(state: GameState): void {
  ensurePlaying(state);
  state.pendingLand = null;
  // Raccolta elisir: +1 energia per pozzo carico con una creatura propria
  // adiacente (massimo 1 per pozzo); il pozzo raccolto si scarica e si
  // ricaricherà a inizio del turno successivo. Senza creature adiacenti la
  // carica resta. Un log per pozzo (col/row) per animazioni della scena.
  let harvested = 0;
  for (const well of state.wells) {
    if (!well.charged || !wellAdjacentCreature(state, well, state.turn)) continue;
    well.charged = false;
    harvested += 1;
    log(state, 'log.harvestWell', {
      player: state.players[state.turn].name,
      col: well.col,
      row: well.row,
    });
  }
  if (harvested > 0) {
    state.players[state.turn].faeria += harvested;
    log(state, 'log.harvest', { player: state.players[state.turn].name, amount: harvested });
  }
  state.turn = 1 - state.turn;
  state.turnCount += 1;
  beginTurn(state);
}
