// Pure game engine of Terre Vive: no UI dependency, everything is testable.
// Log entries and errors are {key, params} messages (see messages.ts): the engine
// does not know the language; the UI renders them in English or Italian.
import { CARD_BY_ID, buildDeck, type CardDef, type Effect, type Element, type Keyword } from './cards';
import { LocalizedError, type Message } from './messages';

export type LogEntry = Message;

export const COLS = 7;
export const ROWS = 9;
export const GOD_HP = 20;
export const HAND_LIMIT = 8;
/** Damage to a pushed creature that has nowhere to go. */
export const SLAM_DAMAGE = 2;
export const GOD_POS: ReadonlyArray<{ col: number; row: number }> = [
  { col: 3, row: 8 }, // player 0 at the bottom
  { col: 3, row: 0 }, // player 1 at the top
];
export const WELLS: ReadonlyArray<{ col: number; row: number }> = [
  { col: 0, row: 2 },
  { col: 6, row: 2 },
  { col: 0, row: 6 },
  { col: 6, row: 6 },
];

export type LandType = Element | 'neutra';
export type LandAction = 'two-neutral' | 'element' | 'draw' | 'elixir';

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
   * Aura life bonus (auraHp) already applied to hp/maxHp by refreshAuras().
   * Optional, for backward compatibility with creatures built by hand in tests.
   */
  auraHpApplied?: number;
}

/** Elixir well: position and charge (serializable in the state). */
export interface WellState {
  col: number;
  row: number;
  /** true = charged: the active player's adjacent creature harvests +1 elixir immediately. */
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
  elixir: number;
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
  /** Elixir charge of the 4 wells, in the same order as WELLS. */
  wells: WellState[];
  log: LogEntry[];
  rngState: number;
  nextUid: number;
}

// ---------- hex grid utilities (odd-r offset) ----------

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
  // mulberry32 with state kept in GameState: games are reproducible from a seed.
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

function log(state: GameState, key: string, params?: Record<string, string | number>): void {
  state.log.push(params ? { key, params } : { key });
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
}

// ---------- game creation ----------

export interface PlayerSetup {
  name: string;
  element: Element;
  deck?: string[];
}

function newPlayer(setup: PlayerSetup): PlayerState {
  return { name: setup.name, element: setup.element, hp: GOD_HP, elixir: 0, deck: [], hand: [], fatigue: 0 };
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
    players: [newPlayer(setups[0]), newPlayer(setups[1])],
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
  // Elixir: at the start of every turn all empty wells recharge, then the
  // active player immediately harvests each charged well with an own
  // creature already adjacent (the orb disappears before any action).
  const recharged = state.wells.filter((w) => !w.charged);
  for (const well of recharged) well.charged = true;
  if (recharged.length > 0) log(state, 'log.wellsRecharged', { amount: recharged.length });
  player.elixir += 3;
  harvestWells(state);
  // Start-of-turn effects of structures, in board order. After each
  // structure, deaths are resolved (Last Breath included): a structure
  // destroyed by an earlier effect does not activate.
  for (const cell of state.cells) {
    if (state.winner !== null) break;
    const occ = cell.occupant;
    if (!occ || occ.owner !== state.turn || occ.hp <= 0) continue;
    const def = CARD_BY_ID[occ.defId];
    if (def.type !== 'structure' || !def.onTurnStart) continue;
    const effects = Array.isArray(def.onTurnStart) ? def.onTurnStart : [def.onTurnStart];
    for (const eff of effects) {
      if (eff.kind === 'elixir') {
        player.elixir += eff.amount;
        log(state, 'log.structureElixir', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'heal-god') {
        player.hp = Math.min(GOD_HP, player.hp + eff.amount);
        log(state, 'log.structureHealGod', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'heal-creatures') {
        for (const c of creaturesOf(state, state.turn)) c.hp = Math.min(c.maxHp, c.hp + eff.amount);
        log(state, 'log.structureHealCreatures', { card: def.id, amount: eff.amount });
      } else if (eff.kind === 'empower-creatures') {
        for (const c of creaturesOf(state, state.turn)) {
          c.atk += eff.atk;
          c.maxHp += eff.hp;
          c.hp += eff.hp;
        }
        log(state, 'log.structureBuffCreatures', { card: def.id });
      } else if (eff.kind === 'damage-area-enemies') {
        log(state, 'log.structureDamageEnemies', { card: def.id, amount: eff.amount });
        for (const enemy of occupantsOf(state, 1 - state.turn)) damageCreature(state, enemy, eff.amount);
      } else if (eff.kind === 'damage-god') {
        log(state, 'log.structureDamageGod', { card: def.id, amount: eff.amount });
        damageGod(state, 1 - state.turn, eff.amount);
      }
    }
    cleanup(state);
  }
  if (state.winner !== null) return;
  for (const creature of creaturesOf(state, state.turn)) {
    const def = CARD_BY_ID[creature.defId];
    creature.movesLeft = def.type === 'structure' ? 0 : creature.keywords.includes('charge') ? 2 : 1;
    creature.attacksLeft = def.type === 'structure' ? 0 : 1;
  }
  drawCard(state, state.turn);
  log(state, 'log.turnOf', { player: player.name, elixir: player.elixir });
  checkWinner(state);
}

// ---------- queries ----------

export function creaturesOf(state: GameState, owner: number): Creature[] {
  return state.cells
    .map((c) => c.occupant)
    .filter((o): o is Creature => o !== null && o.owner === owner && CARD_BY_ID[o.defId].type === 'creature');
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
  if (CARD_BY_ID[creature.defId].type !== 'creature') return 0;
  let aura = 0;
  for (const cell of state.cells) {
    const occ = cell.occupant;
    if (occ && occ.hp > 0 && occ.owner === creature.owner) aura += CARD_BY_ID[occ.defId].auraAtk ?? 0;
  }
  return creature.atk + aura;
}

/**
 * Aura life bonus owed to a creature: sum of the auraHp of the other living
 * own units on the board (a source does not buff itself; structures do not
 * receive the bonus).
 */
export function auraHpBonus(state: GameState, creature: Creature): number {
  if (CARD_BY_ID[creature.defId].type !== 'creature') return 0;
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
 * Realigns hp/maxHp of every living creature with the current aura bonus.
 * Call it when an aura source enters or leaves the board, or a creature is
 * summoned. Applying it: +life also to the current life.
 * Removing it: max and current life drop, but the current life never drops
 * below 1: losing the aura does not kill a wounded creature. Creatures already
 * at hp <= 0 (awaiting cleanup) are untouched: the aura revives nobody.
 * resuscita nessuno.
 */
export function refreshAuras(state: GameState): void {
  for (const cell of state.cells) {
    const creature = cell.occupant;
    if (!creature || creature.hp <= 0) continue;
    if (CARD_BY_ID[creature.defId].type !== 'creature') continue;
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
  if (def.cost > player.elixir) return false;
  if (def.req > 0 && landCount(state, playerIdx, def.element as LandType) < def.req) return false;
  if (def.type !== 'event' && summonCells(state, playerIdx).length === 0) return false;
  if (def.effect && eventNeedsTarget(def.effect)) return eventTargets(state, playerIdx, def.effect).length > 0;
  return true;
}

export function eventNeedsTarget(effect: Effect): boolean {
  return ['damage', 'heal', 'empower', 'bounce', 'push', 'raise-land'].includes(effect.kind);
}

/** Legal target cells of an event (empty for events without a target). */
export function eventTargets(state: GameState, playerIdx: number, effect: Effect): Cell[] {
  const creature = (c: Cell, owner: number): boolean =>
    c.occupant !== null && c.occupant.owner === owner && CARD_BY_ID[c.occupant.defId].type === 'creature';
  switch (effect.kind) {
    case 'empower':
      return state.cells.filter((c) => creature(c, playerIdx));
    case 'bounce':
    case 'push':
      return state.cells.filter((c) => creature(c, 1 - playerIdx));
    case 'damage':
      return state.cells.filter((c) => c.occupant !== null || (c.god !== null && !effect.onlyCreature));
    case 'heal':
      return state.cells.filter((c) => c.occupant !== null || c.god !== null);
    case 'raise-land':
      return legalLandCells(state, playerIdx);
    default:
      return [];
  }
}

export function moveTargets(state: GameState, col: number, row: number): Cell[] {
  const cell = cellAt(state, col, row);
  const creature = cell.occupant;
  if (!creature || creature.owner !== state.turn || creature.movesLeft <= 0) return [];
  if (CARD_BY_ID[creature.defId].type === 'structure') return [];
  const flying = creature.keywords.includes('flying');
  return neighbors(col, row)
    .map((n) => cellAt(state, n.col, n.row))
    .filter((c) => c.occupant === null && !c.well && c.god === null && (c.land !== null || flying));
}

export function attackTargets(state: GameState, col: number, row: number): Cell[] {
  const cell = cellAt(state, col, row);
  const creature = cell.occupant;
  if (!creature || creature.owner !== state.turn || creature.attacksLeft <= 0) return [];
  if (effectiveAtk(state, creature) <= 0) return [];
  const range = creature.keywords.includes('ranged') ? 3 : 1;
  // Taunt: if adjacent to an enemy creature with taunt, it can only attack that one.
  const adjacentTaunts = neighbors(col, row)
    .map((n) => cellAt(state, n.col, n.row))
    .filter(
      (c) =>
        c.occupant !== null && c.occupant.owner !== creature.owner && c.occupant.keywords.includes('taunt'),
    );
  if (adjacentTaunts.length > 0) return adjacentTaunts;
  return state.cells.filter((c) => {
    if (hexDistance(cell, c) > range || hexDistance(cell, c) === 0) return false;
    if (c.god !== null) return c.god !== creature.owner;
    return c.occupant !== null && c.occupant.owner !== creature.owner;
  });
}

/** True if the well at (col,row) is charged with elixir. */
export function wellCharged(state: GameState, col: number, row: number): boolean {
  return state.wells.find((w) => w.col === col && w.row === row)?.charged ?? false;
}

function wellCollector(
  state: GameState,
  well: WellState,
  owner: number,
): { col: number; row: number; creature: Creature } | null {
  let first: { col: number; row: number; creature: Creature } | null = null;
  for (const n of neighbors(well.col, well.row)) {
    const occ = cellAt(state, n.col, n.row).occupant;
    if (occ !== null && occ.hp > 0 && occ.owner === owner && CARD_BY_ID[occ.defId].type === 'creature') {
      const found = { col: n.col, row: n.row, creature: occ };
      // A Wellspring creature collects before the others.
      if (CARD_BY_ID[occ.defId].onHarvest) return found;
      first ??= found;
    }
  }
  return first;
}

/**
 * Elixir collectible right now: +1 for each CHARGED well with at least one
 * of the player's creatures adjacent (max 1 per well). In a normal game the
 * active player collects the moment adjacency happens, so this is 0 during
 * their turn; it matters for the waiting player and hand-built states.
 */
export function harvestAmount(state: GameState, owner: number): number {
  return state.wells.filter((w) => w.charged && wellCollector(state, w, owner)).length;
}

/**
 * Immediate harvest: every charged well with a creature of the ACTIVE
 * player adjacent gives +1 elixir right away (spendable this turn) and
 * discharges until the next turn start. Called at turn start (after the
 * recharge) and after every action that can create adjacency: summon,
 * move, attack (rebirth tokens), events. Max 1 per well per turn because a
 * spent well only recharges at the next turn start.
 */
function harvestWells(state: GameState): void {
  if (state.winner !== null) return;
  let harvested = 0;
  const springs: Creature[] = [];
  for (const well of state.wells) {
    if (!well.charged) continue;
    const collector = wellCollector(state, well, state.turn);
    if (!collector) continue;
    well.charged = false;
    harvested += 1;
    log(state, 'log.harvestWell', {
      player: state.players[state.turn].name,
      owner: state.turn,
      col: well.col,
      row: well.row,
      targetCol: collector.col,
      targetRow: collector.row,
    });
    springs.push(collector.creature);
  }
  if (harvested > 0) {
    state.players[state.turn].elixir += harvested;
    log(state, 'log.harvest', { player: state.players[state.turn].name, amount: harvested });
  }
  // Wellspring effects, after the elixir is in.
  for (const creature of springs) {
    const eff = CARD_BY_ID[creature.defId].onHarvest;
    if (!eff) continue;
    log(state, 'log.wellspring', { card: creature.defId });
    if (eff.kind === 'draw') {
      for (let i = 0; i < eff.amount; i++) drawCard(state, creature.owner);
    } else {
      creature.atk += eff.atk;
      creature.maxHp += eff.hp;
      creature.hp += eff.hp;
    }
  }
}

// ---------- damage and death ----------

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

/**
 * Moves an enemy creature one hex away from `by`'s god, onto a free cell it
 * could stand on (land, or anything for flyers): the farthest one, first in
 * neighbors() order on ties. With nowhere to go it takes SLAM_DAMAGE.
 * Structures do not move and are not hurt.
 */
function pushCreature(state: GameState, from: Cell, by: number): void {
  const creature = from.occupant;
  if (!creature || creature.hp <= 0 || CARD_BY_ID[creature.defId].type !== 'creature') return;
  const god = GOD_POS[by];
  const flying = creature.keywords.includes('flying');
  let best: Cell | null = null;
  let bestDistance = hexDistance(from, god);
  for (const n of neighbors(from.col, from.row)) {
    const cell = cellAt(state, n.col, n.row);
    if (cell.occupant !== null || cell.well || cell.god !== null || (cell.land === null && !flying)) continue;
    const distance = hexDistance(cell, god);
    if (distance > bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  if (best) {
    from.occupant = null;
    best.occupant = creature;
    log(state, 'log.push', { card: creature.defId });
  } else {
    log(state, 'log.pushSlam', { card: creature.defId, amount: SLAM_DAMAGE });
    damageCreature(state, creature, SLAM_DAMAGE);
  }
}

/** Creates up to `amount` lands on free sea cells next to `around`, closest to the enemy god first. */
function raiseLandsAround(state: GameState, owner: number, type: LandType, around: Cell, amount: number): void {
  const enemyGod = GOD_POS[1 - owner];
  const free = neighbors(around.col, around.row)
    .map((n) => cellAt(state, n.col, n.row))
    .filter((c) => c.land === null && !c.well && c.god === null)
    .sort((a, b) => hexDistance(a, enemyGod) - hexDistance(b, enemyGod));
  for (const cell of free.slice(0, amount)) createLand(state, owner, type, cell);
}

function createLand(state: GameState, owner: number, type: LandType, cell: Cell): void {
  cell.land = type;
  cell.landOwner = owner;
  log(state, 'log.landCreated', { player: state.players[owner].name, land: type });
}

const resolvingDeaths = new WeakSet<GameState>();

/**
 * Resolves queued deaths, deterministically and iteratively:
 * 1. collects all units with hp <= 0 in board order (row by row,
 *    left to right) and removes them together;
 * 2. realigns the aura life bonuses (dead sources no longer buff);
 * 3. triggers the Last Breaths in the collected board order;
 * 4. repeats: effects can kill other units (area damage, the Phoenix
 *    summon...), which die in the next round.
 * Re-entrant calls (effects that summon or damage during resolution) do
 * nothing: the outer round takes care of them.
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

/** Last Breath of a creature just removed from the board. */
function applyDeathEffect(state: GameState, creature: Creature, col: number, row: number): void {
  const def = CARD_BY_ID[creature.defId];
  const eff = def.onDeath;
  if (!eff) return;
  const owner = creature.owner;
  log(state, 'log.lastBreath', { card: def.id });
  switch (eff.kind) {
    case 'draw':
      for (let i = 0; i < eff.amount; i++) drawCard(state, owner);
      break;
    case 'elixir':
      state.players[owner].elixir += eff.amount;
      break;
    case 'heal-god':
      state.players[owner].hp = Math.min(GOD_HP, state.players[owner].hp + eff.amount);
      break;
    case 'damage-area-enemies':
      for (const occ of occupantsOf(state, 1 - owner)) damageCreature(state, occ, eff.amount);
      break;
    case 'empower-others':
      for (const occ of creaturesOf(state, owner)) {
        if (occ.hp <= 0) continue;
        occ.atk += eff.atk;
        occ.maxHp += eff.hp;
        occ.hp += eff.hp;
      }
      break;
    case 'summon-rebirth': {
      // The death cell if it is a free own land; otherwise the first free own
      // adjacent land (neighbors order); otherwise nothing.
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
 * Places a creature or structure on a cell (summon from hand or from an
 * effect), realigns auras and triggers the summon effect.
 * announce: 'summon' logs as a player summon, 'token' as an effect summon.
 * Does not call cleanup: the caller does.
 */
function summonCreature(
  state: GameState,
  defId: string,
  owner: number,
  cell: Cell,
  announce: 'summon' | 'token',
): Creature {
  const def = CARD_BY_ID[defId];
  const haste = def.keywords.includes('haste');
  const creature: Creature = {
    uid: state.nextUid++,
    defId: def.id,
    owner,
    atk: def.atk,
    hp: def.hp,
    maxHp: def.hp,
    keywords: [...def.keywords],
    movesLeft: def.type === 'structure' ? 0 : haste ? (def.keywords.includes('charge') ? 2 : 1) : 0,
    attacksLeft: def.type === 'structure' ? 0 : haste ? 1 : 0,
    shieldUp: def.keywords.includes('shield'),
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

// ---------- actions ----------

export function chooseLandAction(state: GameState, action: LandAction): void {
  ensurePlaying(state);
  if (state.landActionUsed) throw new LocalizedError('err.landActionUsed');
  const player = state.players[state.turn];
  state.landActionUsed = true;
  if (action === 'draw') {
    drawCard(state, state.turn);
    log(state, 'log.landActionDraw', { player: player.name });
  } else if (action === 'elixir') {
    player.elixir += 1;
    log(state, 'log.landActionElixir', { player: player.name });
  } else if (action === 'two-neutral') {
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
  createLand(state, state.turn, state.pendingLand.type, cell);
  state.pendingLand.remaining -= 1;
  state.pendingLand.placed += 1;
  if (state.pendingLand.remaining <= 0) state.pendingLand = null;
}

/** Cancels the pending placement; if no land was placed, the action becomes available again. */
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
  if (def.cost > player.elixir) throw new LocalizedError('err.notEnoughElixir', { cost: def.cost, have: player.elixir });
  if (def.req > 0 && landCount(state, state.turn, def.element as LandType) < def.req) {
    throw new LocalizedError('err.needLands', { req: def.req, element: def.element });
  }

  if (def.type !== 'event') {
    if (!target) throw new LocalizedError('err.chooseSummonLand');
    const cell = cellAt(state, target.col, target.row);
    if (cell.land === null || cell.landOwner !== state.turn || cell.occupant !== null) {
      throw new LocalizedError('err.summonOwnLandOnly');
    }
    player.elixir -= def.cost;
    player.hand.splice(idx, 1);
    summonCreature(state, def.id, state.turn, cell, 'summon');
    cleanup(state);
    harvestWells(state);
    return;
  }

  // Events
  const effect = def.effect;
  if (!effect) throw new LocalizedError('err.eventNoEffect');
  let targetCell: Cell | null = null;
  if (eventNeedsTarget(effect)) {
    if (!target) throw new LocalizedError('err.chooseTarget');
    targetCell = cellAt(state, target.col, target.row);
    if (effect.kind === 'empower') {
      if (
        !targetCell.occupant ||
        targetCell.occupant.owner !== state.turn ||
        CARD_BY_ID[targetCell.occupant.defId].type !== 'creature'
      ) {
        throw new LocalizedError('err.buffOwnOnly');
      }
    } else if (effect.kind === 'bounce' || effect.kind === 'push') {
      if (
        !targetCell.occupant ||
        targetCell.occupant.owner === state.turn ||
        CARD_BY_ID[targetCell.occupant.defId].type !== 'creature'
      ) {
        throw new LocalizedError('err.enemyCreatureOnly');
      }
    } else if (effect.kind === 'raise-land') {
      if (!legalLandCells(state, state.turn).includes(targetCell)) throw new LocalizedError('err.landNotPlaceable');
    } else if (targetCell.occupant === null && targetCell.god === null) {
      throw new LocalizedError('err.invalidTarget');
    }
    if (effect.kind === 'damage' && effect.onlyCreature && targetCell.god !== null) {
      throw new LocalizedError('err.creatureOnlyTarget');
    }
  }
  player.elixir -= def.cost;
  player.hand.splice(idx, 1);
  log(state, 'log.playEvent', { player: player.name, card: def.id });
  switch (effect.kind) {
    case 'damage':
      if (targetCell!.god !== null) damageGod(state, targetCell!.god, effect.amount);
      else {
        damageCreature(state, targetCell!.occupant!, effect.amount);
        if (effect.push && targetCell!.occupant!.owner !== state.turn) pushCreature(state, targetCell!, state.turn);
      }
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    case 'heal':
      if (targetCell!.god !== null) {
        const p = state.players[targetCell!.god];
        p.hp = Math.min(GOD_HP, p.hp + effect.amount);
      } else {
        const occ = targetCell!.occupant!;
        occ.hp = Math.min(occ.maxHp, occ.hp + effect.amount);
      }
      break;
    case 'empower': {
      const occ = targetCell!.occupant!;
      occ.atk += effect.atk;
      occ.maxHp += effect.hp;
      occ.hp += effect.hp;
      if (effect.shield && !occ.shieldUp) {
        occ.shieldUp = true;
        if (!occ.keywords.includes('shield')) occ.keywords.push('shield');
        log(state, 'log.shieldGranted', { card: occ.defId });
      }
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    }
    case 'bounce': {
      // The creature returns to its owner's hand as a new card: it loses its
      // buffs, damage, granted shield and applied auras. If the owner's hand is
      // full it stays on the board (the event is spent anyway).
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
    case 'push':
      pushCreature(state, targetCell!, state.turn);
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    case 'raise-land':
      createLand(state, state.turn, def.element, targetCell!);
      raiseLandsAround(state, state.turn, def.element, targetCell!, effect.amount - 1);
      if (effect.draw) for (let i = 0; i < effect.draw; i++) drawCard(state, state.turn);
      break;
    case 'draw':
      for (let i = 0; i < effect.amount; i++) drawCard(state, state.turn);
      break;
    case 'elixir':
      player.elixir += effect.amount;
      break;
    case 'area-enemies':
      for (const occ of occupantsOf(state, 1 - state.turn)) damageCreature(state, occ, effect.amount);
      break;
    case 'area-all':
      for (const occ of [...occupantsOf(state, 0), ...occupantsOf(state, 1)]) damageCreature(state, occ, effect.amount);
      break;
    case 'heal-and-draw':
      player.hp = Math.min(GOD_HP, player.hp + effect.amount);
      drawCard(state, state.turn);
      break;
  }
  cleanup(state);
  harvestWells(state);
}

function applySummonEffect(state: GameState, def: CardDef, summoned: Creature, cell: Cell): void {
  const eff = def.onSummon;
  if (!eff) return;
  const owner = summoned.owner;
  const player = state.players[owner];
  switch (eff.kind) {
    case 'draw':
      for (let i = 0; i < eff.amount; i++) drawCard(state, owner);
      break;
    case 'elixir':
      player.elixir += eff.amount;
      break;
    case 'heal-god':
      player.hp = Math.min(GOD_HP, player.hp + eff.amount);
      break;
    case 'damage-god':
      damageGod(state, 1 - owner, eff.amount);
      break;
    case 'damage-area-enemies':
      for (const occ of occupantsOf(state, 1 - owner)) damageCreature(state, occ, eff.amount);
      break;
    case 'damage-strongest-creature': {
      // Highest effective attack; tie: first in board order.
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
    case 'empower-others':
      for (const occ of creaturesOf(state, owner)) {
        if (occ.uid === summoned.uid || occ.hp <= 0) continue;
        occ.atk += eff.atk;
        occ.maxHp += eff.hp;
        occ.hp += eff.hp;
      }
      break;
    case 'raise-land':
      raiseLandsAround(state, owner, def.element, cell, eff.amount);
      break;
    case 'push-adjacent':
      for (const n of neighbors(cell.col, cell.row)) {
        const target = cellAt(state, n.col, n.row);
        if (target.occupant?.owner === 1 - owner) pushCreature(state, target, owner);
      }
      break;
    case 'summon-adjacent': {
      // Free own adjacent lands, in neighbors() order, while there are any.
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
  harvestWells(state);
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
  harvestWells(state);
}

export function endTurn(state: GameState): void {
  ensurePlaying(state);
  state.pendingLand = null;
  // No end-of-turn harvest: elixir is collected immediately when a creature
  // becomes adjacent to a charged well, and wells recharge at turn start.
  state.turn = 1 - state.turn;
  state.turnCount += 1;
  beginTurn(state);
}
