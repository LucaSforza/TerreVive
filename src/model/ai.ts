// Terre Vive AI: position evaluation plus a short lookahead.
//
// Architecture:
// - evaluatePosition(): static score from one player's point of view: god HP
//   (with rising weight at low HP), board attack/HP/keywords/residual effects,
//   elixir, cards in hand, lands, charged wells, lethal threats in both
//   directions. It NEVER reads the contents of the opponent's hand, only its
//   size (public information).
// - Candidate moves (attacks, moves, card plays with targets) are generated
//   generically from card data (effect kind, keywords, onSummon/onDeath/
//   onTurnStart/aura fields read as data, no hardcoded ids), applied to a clone
//   of the state with the pure engine functions, and sorted by immediate score.
// - Hard/Normal: for the main candidates, the rest of the AI's own turn is
//   simulated (greedy completion) followed by the whole opponent reply turn
//   (1 ply), and the move with the best position AFTER the reply is chosen. This
//   avoids trades that give the opponent an advantage or lethal.
//   The reply is simulated WITHOUT cheating: the opponent's real hand is replaced
//   by generic cards (neutral mid-cost creatures, as many as the cards it holds,
//   a public number) and decks by generic cards, so neither its hand nor its next
//   draw is known. Only public board, elixir and lands are used.
// - Easy: the old heuristic with random mistakes.
// - Time budget per turn: beyond the budget it falls back to greedy, so the AI
//   turn stays short on mobile even with a full board.
//
// The engine state is read through its typed fields (wells via wellCharged()
// from engine.ts). No defensive field guessing.
import { CARD_BY_ID, CARDS, type CardDef, type DeathEffect, type Effect, type HarvestEffect, type SummonEffect, type TurnEffect } from './cards';
import {
  COLS,
  GOD_HP,
  GOD_POS,
  ROWS,
  WELLS,
  attack as engineAttack,
  attackTargets,
  cancelPendingLand as engineCancelPendingLand,
  cardPlayable,
  cellAt,
  chooseLandAction as engineChooseLandAction,
  creaturesOf,
  effectiveAtk,
  endTurn as engineEndTurn,
  eventTargets,
  hexDistance,
  landCount,
  legalLandCells,
  moveCreature as engineMoveCreature,
  moveTargets,
  neighbors,
  placeLand as enginePlaceLand,
  playCard as enginePlayCard,
  rand,
  summonCells,
  wellCharged,
  type Cell,
  type Creature,
  type GameState,
  type LandAction,
  type PlayerState,
} from './engine';
import type { Intent } from './intents';

/** Monotonic clock without DOM types (Node, browser, terminal hosts). */
const nowMs = (): number =>
  (globalThis as { performance?: { now(): number } }).performance?.now() ?? Date.now();


export type Difficulty = 'easy' | 'normal' | 'hard';

interface Params {
  mistake: number; // easy: probability of skipping a good move
  tradeBar: number; // easy: heuristic threshold for attacking creatures
  faceBar: number; // easy: enemy HP threshold for face burn
  lookahead: number; // main candidates simulated with the opponent's reply
  lookaheadDecisions: number; // decisions per turn with lookahead (then greedy)
  noise: number; // noise added to scores (normal)
  budgetMs: number; // time budget per turn before falling back to greedy
}

const PARAMS: Record<Difficulty, Params> = {
  easy: { mistake: 0.35, tradeBar: 26, faceBar: 99, lookahead: 0, lookaheadDecisions: 0, noise: 0, budgetMs: 0 },
  normal: { mistake: 0, tradeBar: 14, faceBar: 12, lookahead: 2, lookaheadDecisions: 3, noise: 14, budgetMs: 120 },
  hard: { mistake: 0, tradeBar: 8, faceBar: 16, lookahead: 3, lookaheadDecisions: 5, noise: 0, budgetMs: 260 },
};

// ---------- recorded engine actions ----------

// planAiTurn() needs the actions of the turn as intents. The AI calls the
// engine only through these wrappers; an action is written down only when its
// state is registered here, so the simulations on clones leave no trace.
const recordings = new WeakMap<GameState, Intent[]>();
type Pos = { col: number; row: number };
const pos = (p: Pos): Pos => ({ col: p.col, row: p.row });
const record = (state: GameState, intent: Intent): void => {
  recordings.get(state)?.push(intent);
};

function attack(state: GameState, from: Pos, target: Pos): void {
  engineAttack(state, from, target);
  record(state, { kind: 'attack', from: pos(from), target: pos(target) });
}
function moveCreature(state: GameState, from: Pos, to: Pos): void {
  engineMoveCreature(state, from, to);
  record(state, { kind: 'move', from: pos(from), to: pos(to) });
}
function playCard(state: GameState, handUid: number, target?: Pos): void {
  enginePlayCard(state, handUid, target);
  record(state, { kind: 'play-card', handUid, ...(target && { target: pos(target) }) });
}
function chooseLandAction(state: GameState, action: LandAction): void {
  engineChooseLandAction(state, action);
  record(state, { kind: 'land-action', action });
}
function placeLand(state: GameState, col: number, row: number): void {
  enginePlaceLand(state, col, row);
  record(state, { kind: 'place-land', col, row });
}
function cancelPendingLand(state: GameState): void {
  engineCancelPendingLand(state);
  record(state, { kind: 'cancel-land' });
}
function endTurn(state: GameState): void {
  engineEndTurn(state);
  record(state, { kind: 'end-turn' });
}

/** Any card effect (one-shot, summon, death or turn-start), read as data. */
type AnyEffect = Effect | SummonEffect | DeathEffect | TurnEffect | HarvestEffect;

// ---------- fast typed state clone ----------

function cloneCreature(c: Creature): Creature {
  return {
    uid: c.uid,
    defId: c.defId,
    owner: c.owner,
    atk: c.atk,
    hp: c.hp,
    maxHp: c.maxHp,
    keywords: [...c.keywords],
    movesLeft: c.movesLeft,
    attacksLeft: c.attacksLeft,
    shieldUp: c.shieldUp,
    auraHpApplied: c.auraHpApplied,
  };
}

function cloneCell(c: Cell): Cell {
  return {
    col: c.col,
    row: c.row,
    land: c.land,
    landOwner: c.landOwner,
    occupant: c.occupant ? cloneCreature(c.occupant) : null,
    well: c.well,
    god: c.god,
  };
}

function clonePlayer(p: PlayerState): PlayerState {
  return {
    name: p.name,
    element: p.element,
    hp: p.hp,
    elixir: p.elixir,
    deck: [...p.deck],
    hand: p.hand.map((h) => ({ uid: h.uid, defId: h.defId })),
    fatigue: p.fatigue,
  };
}

/** Explicit clone of every GameState field; the log starts empty. */
function cloneState(state: GameState): GameState {
  return {
    cells: state.cells.map(cloneCell),
    players: [clonePlayer(state.players[0]), clonePlayer(state.players[1])],
    turn: state.turn,
    turnCount: state.turnCount,
    landActionUsed: state.landActionUsed,
    pendingLand: state.pendingLand ? { ...state.pendingLand } : null,
    winner: state.winner,
    wells: state.wells.map((w) => ({ ...w })),
    log: [],
    step: state.step,
    rngState: state.rngState,
    nextUid: state.nextUid,
  };
}

// ---------- precomputed tables on the grid ----------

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

// ---------- position evaluation ----------

/** Value of a god's HP: marginal and increasing as it drops. */
function godScore(hp: number): number {
  const low = Math.max(0, 9 - hp);
  return 11 * hp - low * low * 1.7;
}

const ELIXIR_VALUE = 5;
function elixirScore(elixir: number): number {
  return Math.min(elixir, 10) * ELIXIR_VALUE + Math.max(0, elixir - 10) * 2.5;
}

/** Estimated intrinsic value of an effect, read from card data (exhaustive over effect kinds). */
function effectValue(eff: AnyEffect | undefined, ctx: { ownCreatures: number; enemyCreatures: number }): number {
  if (!eff) return 0;
  switch (eff.kind) {
    case 'draw':
      return eff.amount * 14;
    case 'elixir':
      return eff.amount * ELIXIR_VALUE;
    case 'heal-god':
      return eff.amount * 8;
    case 'heal-and-draw':
      return eff.amount * 8 + 14;
    case 'heal':
      return eff.amount * 6;
    case 'damage':
      return eff.amount * 9 + (eff.draw ?? 0) * 14 + (eff.push ? 9 : 0);
    case 'push':
      return 12 + (eff.draw ?? 0) * 14;
    case 'push-adjacent':
      return 9;
    case 'raise-land':
      return eff.amount * 9 + ('draw' in eff ? (eff.draw ?? 0) * 14 : 0);
    case 'convert-land':
      return 14;
    case 'empower-self':
      return eff.atk * 7.5 + eff.hp * 5.5;
    case 'damage-god':
      return eff.amount * 9;
    case 'damage-strongest-creature':
      return eff.amount * 7;
    case 'damage-area-enemies':
    case 'area-enemies':
      return eff.amount * Math.max(1, ctx.enemyCreatures) * 5;
    case 'area-all':
      return eff.amount * Math.max(1, ctx.enemyCreatures) * 4;
    case 'empower':
      return (eff.atk * 7.5 + eff.hp * 5.5) + (eff.draw ?? 0) * 14 + (eff.shield ? 10 : 0);
    case 'empower-others':
    case 'empower-creatures':
      return (eff.atk * 7.5 + eff.hp * 5.5) * Math.max(1, ctx.ownCreatures);
    case 'heal-creatures':
      return eff.amount * Math.max(1, ctx.ownCreatures) * 3;
    case 'bounce':
      return 38;
    case 'summon-adjacent': {
      const token: CardDef | undefined = CARD_BY_ID[eff.cardId];
      return (token ? token.atk * 7.5 + token.hp * 5.5 : 30) * eff.amount;
    }
    case 'summon-rebirth': {
      const token: CardDef | undefined = CARD_BY_ID[eff.cardId];
      return token ? token.atk * 7.5 + token.hp * 5.5 : 30;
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
    if (def.type === 'creature') creatures[occ.owner]++;
  }
  return { occupants, auraAtk, creatures };
}

const effAtk = (info: BoardInfo, c: Creature, def: CardDef): number =>
  def.type === 'creature' ? c.atk + info.auraAtk[c.owner] : 0;

/** Value of a unit on the board: stats, keywords, residual effects, position. */
function unitValue(state: GameState, info: BoardInfo, cell: Cell, c: Creature, def: CardDef): number {
  const atk = effAtk(info, c, def);
  const ctx = { ownCreatures: info.creatures[c.owner], enemyCreatures: info.creatures[1 - c.owner] };
  let v: number;
  if (def.type === 'structure') {
    v = c.hp * 3.5 + 8;
    const turnEffects = def.onTurnStart ? (Array.isArray(def.onTurnStart) ? def.onTurnStart : [def.onTurnStart]) : [];
    // Recurring effect: worth about 2.6 future activations.
    for (const eff of turnEffects) v += effectValue(eff, ctx) * 2.6;
  } else {
    v = atk * 7.5 + c.hp * 5.5;
    if (c.keywords.includes('taunt')) v += 4 + c.hp * 0.8;
    if (c.keywords.includes('ranged')) v += 9;
    if (c.keywords.includes('flying')) v += 5;
    if (c.keywords.includes('charge')) v += 5;
    if (c.keywords.includes('haste')) v += 3;
    // Pressure on the enemy god: the closer it is, the bigger the threat.
    const dGod = distIdx(idx(cell.col, cell.row), GOD_IDX[1 - c.owner]);
    v += atk * Math.max(0, 6 - dGod) * 1.1;
    if (c.keywords.includes('taunt')) {
      const dOwn = distIdx(idx(cell.col, cell.row), GOD_IDX[c.owner]);
      v += Math.max(0, 4 - dOwn) * 2;
    }
  }
  if (c.shieldUp) v += 10;
  else if (c.keywords.includes('shield')) v += 2;
  if (def.legendary) v += 5;
  // Auras: the current effect is already in the other side's stats; here is the value
  // for future summons as long as the source stays on the board.
  if (def.auraAtk) v += def.auraAtk * 5;
  if (def.auraHp) v += def.auraHp * 4;
  // Last Breath: expected value on death, discounted.
  if (def.onDeath) v += effectValue(def.onDeath, ctx) * 0.55;
  else if (c.keywords.includes('last-breath')) v += 6;
  // Wellspring: it pays every turn it stands next to a well.
  if (def.onHarvest) {
    const nearWell = WELL_IDX.some((w) => distIdx(w, idx(cell.col, cell.row)) === 1);
    v += effectValue(def.onHarvest, ctx) * (nearWell ? 1.6 : 0.4);
  }
  // Exposure: adjacent to enemies that can kill it next turn.
  if (!c.shieldUp && def.type === 'creature') {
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

/** Face damage that `attacker` could deal next turn (estimate). */
function facePotential(info: BoardInfo, attacker: number): number {
  let total = 0;
  let tauntGuard = false;
  for (const { cell, creature: c, def } of info.occupants) {
    const cellIdx = idx(cell.col, cell.row);
    if (c.owner === attacker && def.type === 'creature') {
      const atk = effAtk(info, c, def);
      if (atk <= 0) continue;
      const range = c.keywords.includes('ranged') ? 3 : 1;
      const moves = c.keywords.includes('charge') ? 2 : 1;
      const d = distIdx(cellIdx, GOD_IDX[1 - attacker]);
      if (d <= range) total += atk;
      else if (d <= range + moves) total += atk * (c.keywords.includes('flying') ? 0.95 : 0.8);
      else if (d === range + moves + 1) total += atk * 0.35;
    }
    if (c.owner !== attacker && c.keywords.includes('taunt')) {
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

/** Value of a card in one's own hand (its contents are known only to oneself). */
function handCardValue(state: GameState, owner: number, def: CardDef, elementalLands: number): number {
  let v = 7 + def.cost * 2.6;
  const ctx = { ownCreatures: 2, enemyCreatures: 2 };
  if (def.type === 'event') v += effectValue(def.effect, ctx) * 0.18;
  if (def.onSummon) v += effectValue(def.onSummon, ctx) * 0.25;
  if (def.onDeath) v += effectValue(def.onDeath, ctx) * 0.2;
  if (def.req > 0 && elementalLands < def.req) v *= 0.72;
  if (def.cost > state.players[owner].elixir + 6) v *= 0.8;
  return v;
}

/**
 * Static evaluation from the point of view of `me`. Of the opponent's hand it uses
 * only the number of cards (public), never their contents.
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

  // Lethal / near-lethal threats in both directions (defense weighs more).
  score += threatScore(facePotential(info, me), state.players[enemy].hp);
  score -= threatScore(facePotential(info, enemy), state.players[me].hp) * 1.25;

  // Lands: quantity, unlocking element requirements, progress toward wells/god.
  const elementalSeen: [number, number] = [0, 0];
  const elementalLands: [number, number] = [0, 0];
  let freeElemental = 0;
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
      if (owner === me && !cell.occupant) freeElemental++;
      if (elementalSeen[owner] < 3) {
        v += 2;
        elementalSeen[owner]++;
      }
    }
    score += owner === me ? v : -v;
  }

  // Elixir and hand.
  let stuck = 0;
  score += elixirScore(state.players[me].elixir) - elixirScore(state.players[enemy].elixir);
  for (const h of state.players[me].hand) {
    const def = CARD_BY_ID[h.defId];
    score += def ? handCardValue(state, me, def, elementalLands[me]) : 12;
    // Units of an element are stuck in the hand without a free land of it.
    if (def && def.type !== 'event' && def.element !== 'neutra' && freeElemental === 0) stuck++;
  }
  score -= Math.min(stuck, 3) * 7;
  const enemyHand = state.players[enemy].hand.length;
  score -= Math.min(enemyHand, 5) * 15 + Math.max(0, enemyHand - 5) * 8;
  if (enemyHand >= 8) score += 6; // will draw nothing / discard

  // Deck and fatigue.
  for (const [p, sign] of [[me, 1], [enemy, -1]] as const) {
    const deckSize = state.players[p].deck.length;
    if (deckSize < 6) score += sign * -(6 - deckSize) * 7;
    score += sign * -state.players[p].fatigue * 25;
  }

  // Elixir wells: harvest is immediate, so a charged well next to the ACTIVE
  // player's creature has normally already been collected (the elixir is in
  // the pool, scored above). What remains to value is positioning: wells
  // recharge at every turn start, so a creature still adjacent when its
  // owner's next turn begins collects again, charged or spent right now.
  const wellFlags = WELLS.map(() => ({ mine: false, enemy: false, mineNear: false, enemyNear: false }));
  for (const { cell, creature, def } of info.occupants) {
    if (def.type !== 'creature') continue;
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
    const charged = wellCharged(state, WELLS[wi].col, WELLS[wi].row);
    // Adjacent now: collects at the start of the owner's next turn (wells
    // recharge every turn), sooner if that turn is the very next one.
    if (f.mine) score += (myTurn ? 3.5 : 6.5) + (charged && myTurn ? 2 : 0);
    else if (f.mineNear) score += charged ? 1.6 : 1.0;
    if (f.enemy) score -= (myTurn ? 6.5 : 3.5) + (charged && !myTurn ? 2 : 0);
    else if (f.enemyNear) score -= charged ? 1.6 : 1.0;
  }
  return score;
}

// ---------- placement scores (shared) ----------

/** True if an elemental unit in hand, payable soon, has no free land of its element. */
function lacksSummonLand(state: GameState, owner: number): boolean {
  const player = state.players[owner];
  return player.hand.some((h) => {
    const def = CARD_BY_ID[h.defId];
    return def && def.type !== 'event' && def.element !== 'neutra' && def.cost <= player.elixir + 3 &&
      summonCells(state, owner, def).length === 0;
  });
}

/** Own neutral lands worth converting first: free and well placed. */
function convertTargets(state: GameState, owner: number): Cell[] {
  const score = (c: Cell): number => landCellScore(state, owner, c) - (c.occupant ? 12 : 0);
  return eventTargets(state, owner, { kind: 'convert-land' }).sort((a, b) => score(b) - score(a));
}

function landCellScore(state: GameState, owner: number, cell: Cell): number {
  const enemyGod = GOD_POS[1 - owner];
  let score = -hexDistance(cell, enemyGod) * 1.1;
  WELLS.forEach((well) => {
    const d = hexDistance(cell, well);
    const charged = wellCharged(state, well.col, well.row);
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
    if (hexDistance(cell, well) === 1) score += wellCharged(state, well.col, well.row) ? 9 : 3;
  });
  if (def.onHarvest) score -= Math.min(...WELLS.map((well) => hexDistance(cell, well))) * 4;
  if (def.onSummon?.kind === 'push-adjacent') {
    score += 7 * neighbors(cell.col, cell.row).filter((n) => {
      const occ = cellAt(state, n.col, n.row).occupant;
      return occ !== null && occ.owner !== owner && CARD_BY_ID[occ.defId].type === 'creature';
    }).length;
  }
  if (def.onSummon?.kind === 'raise-land') {
    const room = neighbors(cell.col, cell.row).some((n) => {
      const c = cellAt(state, n.col, n.row);
      return c.land === null && !c.well && c.god === null;
    });
    if (!room) score -= 8;
  }
  if (def.keywords.includes('haste') && hexDistance(cell, enemyGod) === 1) score += 22;
  if (def.keywords.includes('taunt')) score += -hexDistance(cell, ownGod) * 1.6 + 6;
  if (def.keywords.includes('ranged')) score += hexDistance(cell, enemyGod) * 0.5;
  if (def.type === 'structure') score += -hexDistance(cell, ownGod) * 2 + 4;
  return score;
}

function positionScore(state: GameState, owner: number, cell: Cell, creature: Creature): number {
  const cellIdx = idx(cell.col, cell.row);
  let score = -distIdx(cellIdx, GOD_IDX[1 - owner]) * 2;
  // Wells: moving next to a charged well collects +1 elixir immediately; a
  // spent one only pays at the next turn start, if still adjacent. A well
  // already covered by another own creature does not count twice.
  for (let wi = 0; wi < WELLS.length; wi++) {
    if (distIdx(cellIdx, WELL_IDX[wi]) !== 1) continue;
    let coveredByOther = false;
    for (const n of NEIGHBOR_IDX[WELL_IDX[wi]]) {
      const occ = state.cells[n].occupant;
      if (occ && occ.owner === owner && occ.uid !== creature.uid && CARD_BY_ID[occ.defId]?.type === 'creature') {
        coveredByOther = true;
        break;
      }
    }
    const charged = wellCharged(state, WELLS[wi].col, WELLS[wi].row);
    score += coveredByOther ? (charged ? 2 : 0.5) : charged ? 13 : 3;
  }
  if (CARD_BY_ID[creature.defId]?.onHarvest) {
    const d = Math.min(...WELL_IDX.map((w) => distIdx(cellIdx, w)));
    score += d === 1 ? 10 : -d * 2;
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
    if (creature.keywords.includes('ranged')) {
      if (nearest >= 2 && nearest <= 3) score += 6;
      if (nearest === 1) score -= 5;
    }
    // Being able to attack right after moving is worth something.
    if (creature.attacksLeft > 0 && nearest === 1) score += 4;
  }
  let danger = 0;
  for (const n of NEIGHBOR_IDX[cellIdx]) {
    const occ = state.cells[n].occupant;
    if (occ && occ.owner !== owner && CARD_BY_ID[occ.defId]?.type === 'creature') danger += occ.atk + enemyAuraAtk;
  }
  if (danger >= creature.hp && !creature.shieldUp) score -= 7;
  return score;
}

// ---------- candidate actions ----------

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

  // Attacks: all legal targets.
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

  // Moves: best destinations per creature.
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

  // Cards in hand: one copy per defId, generic targets per effect kind.
  const seen = new Set<string>();
  for (const hand of state.players[owner].hand) {
    if (seen.has(hand.defId)) continue;
    seen.add(hand.defId);
    const def = CARD_BY_ID[hand.defId];
    if (!def || !cardPlayable(state, owner, def)) continue;
    if (def.type !== 'event') {
      const cells = summonCells(state, owner, def)
        .sort((a, b) => summonScore(state, owner, b, def.id) - summonScore(state, owner, a, def.id))
        .slice(0, opts.summonCellsPerCard);
      for (const cell of cells) {
        actions.push({ kind: 'play', handUid: hand.uid, target: { col: cell.col, row: cell.row }, prior: 2 });
      }
      continue;
    }
    const eff = def.effect;
      const push = (target?: { col: number; row: number }, prior = 0) =>
      actions.push({ kind: 'play', handUid: hand.uid, target, prior });
    switch (eff?.kind) {
      case 'damage': {
        for (const t of enemyUnits.slice(0, opts.targetsPerEvent)) push({ col: t.cell.col, row: t.cell.row });
        if (!eff?.onlyCreature) push({ ...GOD_POS[1 - owner] });
        break;
      }
      case 'raise-land': {
        const cells = eventTargets(state, owner, eff)
          .sort((a, b) => landCellScore(state, owner, b) - landCellScore(state, owner, a))
          .slice(0, opts.targetsPerEvent);
        // Prior: the evaluation sees the land, not the summons it allows later.
        for (const cell of cells) push({ col: cell.col, row: cell.row }, 9);
        break;
      }
      case 'convert-land':
        for (const cell of convertTargets(state, owner).slice(0, opts.targetsPerEvent)) {
          push({ col: cell.col, row: cell.row }, lacksSummonLand(state, owner) ? 14 : 4);
        }
        break;
      case 'push':
      case 'bounce': {
        // Prefer expensive/buffed targets: sort by value + cost.
        const targets = [...enemyUnits]
          .filter((o) => o.def.type === 'creature')
          .sort((a, b) => unitVal(b.cell) + b.def.cost * 6 - (unitVal(a.cell) + a.def.cost * 6))
          .slice(0, opts.targetsPerEvent);
        for (const t of targets) push({ col: t.cell.col, row: t.cell.row });
        break;
      }
      case 'heal': {
        if (state.players[owner].hp < GOD_HP) push({ ...GOD_POS[owner] });
        for (const t of ownUnits.filter((o) => o.creature.hp < o.creature.maxHp).slice(0, opts.targetsPerEvent)) {
          push({ col: t.cell.col, row: t.cell.row });
        }
        break;
      }
      case 'empower': {
        for (const t of ownUnits.filter((o) => o.def.type === 'creature').slice(0, opts.targetsPerEvent)) {
          push({ col: t.cell.col, row: t.cell.row });
        }
        break;
      }
      case 'elixir':
      case 'draw':
        push(undefined, 7); // prior: enables other plays during completion
        break;
      case 'heal-and-draw':
        push(undefined, 4);
        break;
      case 'area-enemies':
      case 'area-all':
        push(undefined, 2);
        break;
      default:
        // Unknown/future effect: try without a target and on the most plausible targets;
        // illegal variants are discarded during simulation.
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
  immediate: number; // evaluation after the move (+ ordering prior)
  after: GameState | null; // clone after the move (null for pass)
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

/** Completes the current turn greedily (1 step, no lookahead). */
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

// ---------- land action ----------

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
  // Bonus if the land immediately enables a summon next to a charged well or god.
  let bonus = 0;
  if (neighbors(cell.col, cell.row).some((n) => {
    const nc = cellAt(state, n.col, n.row);
    return nc.well && wellCharged(state, nc.col, nc.row);
  })) bonus += 4;
  void owner;
  return bonus;
}

/** Generic cards for simulations without cheating (see header). */
function genericCreatureId(cost: number): string {
  const pool = CARDS.filter((c) => c.element === 'neutra' && c.type === 'creature');
  const sorted = [...pool].sort((a, b) => Math.abs(a.cost - cost) - Math.abs(b.cost - cost) || a.cost - b.cost);
  return (sorted[0] ?? CARDS[0]).id;
}

function genericDeck(size: number): string[] {
  return Array.from({ length: Math.max(size, 6) }, () => genericCreatureId(3));
}

/**
 * Land action choice for Normal/Hard: simulates each option on a clone (generic deck,
 * so the "draw" option does not peek at the real card) and picks the best evaluation,
 * with adjustments for requirements.
 */
function chooseLandSmart(state: GameState, difficulty: Difficulty): void {
  const owner = state.turn;
  if (state.landActionUsed || state.winner !== null) return;
  const player = state.players[owner];
  const options: LandAction[] = ['two-neutral', 'element', 'draw', 'elixir'];
  let best: { action: LandAction; score: number } | null = null;
  for (const action of options) {
    const clone = cloneState(state);
    clone.players[owner].deck = genericDeck(player.deck.length);
    if (!applyLandChoice(clone, owner, action)) continue;
    let score = evaluatePosition(clone, owner);
    // Unlock requirements: an elemental land that makes a card in hand playable.
    if (action === 'element') {
      const lands = landCount(state, owner, player.element);
      const unlocks = player.hand.some((h) => {
        const def = CARD_BY_ID[h.defId];
        return def && def.req === lands + 1 && def.cost <= player.elixir + 4;
      });
      if (unlocks || lacksSummonLand(state, owner)) score += 16;
      else if (lands >= 3) score -= 10;
    }
    if (action === 'two-neutral' && landCount(state, owner) >= 11) score -= 8;
    if (action === 'draw' && player.hand.length >= 7) score -= 14;
    if (action === 'elixir') {
      const enables = player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.elixir + 1);
      score += enables ? 10 : -4;
    }
    if (difficulty === 'normal') score += (rand(state) - 0.5) * 10;
    if (!best || score > best.score) best = { action, score };
  }
  if (best) applyLandChoice(state, owner, best.action);
}

/** Fast heuristic land action, used only inside simulations. */
function chooseLandSimulated(state: GameState): void {
  const owner = state.turn;
  if (state.landActionUsed || state.winner !== null) return;
  const player = state.players[owner];
  const elementLands = landCount(state, owner, player.element);
  const needsElement = player.hand.some((h) => {
    const def = CARD_BY_ID[h.defId];
    return def && def.req > elementLands && def.cost <= player.elixir + 3;
  });
  let action: LandAction;
  if ((needsElement && elementLands < 3) || lacksSummonLand(state, owner)) action = 'element';
  else if (player.hand.length <= 2) action = 'draw';
  else if (landCount(state, owner) < 9) action = 'two-neutral';
  else if (player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.elixir + 1)) action = 'elixir';
  else action = 'draw';
  applyLandChoice(state, owner, action);
}

// ---------- lookahead with opponent reply ----------

/**
 * Score of a candidate move after: greedy completion of our own turn + the whole
 * opponent reply turn + the start of our next turn. Opponent hand and decks are
 * replaced by generic cards (no knowledge of the real hand; only the public card count).
 * no knowledge of the real hand; only the public card count).
 */
function lookaheadScore(afterMove: GameState, me: number, disposable = false): number {
  const sim = disposable ? afterMove : cloneState(afterMove);
  if (sim.winner !== null) return evaluatePosition(sim, me);
  greedyCompleteTurn(sim);
  if (sim.winner !== null) return evaluatePosition(sim, me);

  const enemy = 1 - me;
  // No cheating: opponent hand = generic cards (neutral mid-cost creatures)
  // equal in number to the cards it holds; generic decks for both sides, so no
  // simulated draw reveals real cards.
  const enemyHandCount = sim.players[enemy].hand.length;
  const genericCosts = [3, 2, 4, 3, 5, 2, 3, 4];
  sim.players[enemy].hand = Array.from({ length: enemyHandCount }, (_, i) => ({
    uid: sim.nextUid++,
    defId: genericCreatureId(genericCosts[i % genericCosts.length]),
  }));
  sim.players[enemy].deck = genericDeck(sim.players[enemy].deck.length);
  sim.players[me].deck = genericDeck(sim.players[me].deck.length);

  try {
    endTurn(sim); // opponent's turn: wells recharge, adjacent creatures collect at once
    if (sim.winner === null) {
      chooseLandSimulated(sim);
      greedyCompleteTurn(sim);
    }
    if (sim.winner === null) endTurn(sim); // our turn start: recharge + immediate harvest
  } catch {
    // Simulation interrupted: evaluate as is.
  }
  return evaluatePosition(sim, me);
}

function smartTurn(state: GameState, difficulty: Difficulty): void {
  const me = state.turn;
  const params = PARAMS[difficulty];
  const deadline = nowMs() + params.budgetMs;
  chooseLandSmart(state, difficulty);

  for (let decision = 0; decision < 30 && state.winner === null && state.turn === me; decision++) {
    const willLookahead = decision < params.lookaheadDecisions && nowMs() < deadline;
    const scored = scoreActions(state, me, willLookahead ? FULL_OPTS : GREEDY_OPTS);
    const best = scored[0];
    if (!best || best.action.kind === 'pass') break;

    // Immediate lethal: no simulation needed.
    if (best.after && best.after.winner === me) {
      applyAction(state, best.action);
      break;
    }

    // Beyond the first decisions, a simple move does not deserve the full simulation:
    // greedy evaluation is enough (it already includes threats and wells).
    // Attacks and cards do.
    const useLookahead =
      willLookahead && scored.length > 1 && !(best.action.kind === 'move' && decision >= 2);
    if (!useLookahead) {
      const passScore = scored.find((s) => s.action.kind === 'pass')?.immediate ?? -Infinity;
      if (best.immediate <= passScore + 0.5) break;
      if (!applyAction(state, best.action)) break;
      continue;
    }

    // Main candidates by immediate heuristic, plus always the pass, so that "do nothing"
    // is compared after the opponent's reply.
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
      if (nowMs() > deadline && chosen) break;
    }
    if (!chosen || chosen.action.kind === 'pass') break;
    if (!applyAction(state, chosen.action)) break;
  }
}

// ---------- Easy: original heuristic with mistakes ----------

function creatureValueEasy(state: GameState, c: Creature): number {
  const def = CARD_BY_ID[c.defId];
  if (!def) return 0;
  let v = def.cost * 2 + effectiveAtk(state, c) * 1.4 + c.hp + c.keywords.length * 1.5;
  if (def.onDeath) v += 3;
  if (def.auraHp) v += 2;
  return v;
}

function bestAttackEasy(
  state: GameState,
): { from: Cell; target: Cell; score: number } | null {
  const owner = state.turn;
  const params = PARAMS.easy;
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
          (kills ? 26 + creatureValueEasy(state, defender) : atk * 3.2) -
          (dies ? creatureValueEasy(state, attacker) * 0.95 : 0);
        if (defender.keywords.includes('taunt')) score += 4;
      }
      if (!best || score > best.score) best = { from: cell, target, score };
    }
  }
  if (!best) return null;
  if (best.target.god !== null) return best;
  return best.score >= params.tradeBar ? best : null;
}

function creatureActionsEasy(state: GameState): void {
  const owner = state.turn;
  const params = PARAMS.easy;
  for (let guard = 0; guard < 40 && state.winner === null; guard++) {
    const atk = bestAttackEasy(state);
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

function playCardsEasy(state: GameState): void {
  const owner = state.turn;
  const params = PARAMS.easy;
  const player = state.players[owner];
  for (let guard = 0; guard < 20 && state.winner === null; guard++) {
    let acted = false;
    const summonable = player.hand
      .map((h) => ({ h, def: CARD_BY_ID[h.defId] }))
      .filter(({ def }) => def && def.type !== 'event' && cardPlayable(state, owner, def))
      .sort((a, b) => b.def.cost - a.def.cost);
    if (summonable.length) {
      const { h, def } = summonable[0];
      const cells = summonCells(state, owner, def);
      const cell = cells.reduce((best, c) =>
        summonScore(state, owner, c, def.id) > summonScore(state, owner, best, def.id) ? c : best,
      );
      if (rand(state) >= params.mistake || player.elixir >= def.cost + 3) {
        playCard(state, h.uid, cell);
        acted = true;
      }
    }
    if (acted) continue;

    for (const h of [...player.hand]) {
      const def = CARD_BY_ID[h.defId];
      if (!def || def.type !== 'event' || !cardPlayable(state, owner, def)) continue;
      const eff = def.effect;
      if (!eff) continue;
      const enemy = 1 - owner;
      if (eff.kind === 'elixir' || eff.kind === 'draw') {
        if (eff.kind === 'draw' && player.hand.length > 6) continue;
        playCard(state, h.uid);
        acted = true;
        break;
      }
      if (eff.kind === 'heal-and-draw') {
        if (player.hp <= 15 || player.hand.length <= 3) {
          playCard(state, h.uid);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'area-enemies' || eff.kind === 'area-all') {
        const amount = eff.amount;
        const foes = state.cells.filter((c) => c.occupant && c.occupant.owner === enemy);
        const kills = foes.filter((c) => c.occupant!.hp <= amount && !c.occupant!.shieldUp).length;
        const ownLoss =
          eff.kind === 'area-all'
            ? state.cells.filter((c) => c.occupant && c.occupant.owner === owner && c.occupant!.hp <= amount).length
            : 0;
        if (((foes.length >= 2 && kills >= 1) || kills >= 2) && ownLoss <= kills) {
          playCard(state, h.uid);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'raise-land') {
        const cells = eventTargets(state, owner, eff);
        const best = cells.reduce((a, b) => (landCellScore(state, owner, b) > landCellScore(state, owner, a) ? b : a));
        playCard(state, h.uid, best);
        acted = true;
        break;
      }
      if (eff.kind === 'convert-land') {
        if (!lacksSummonLand(state, owner) && landCount(state, owner, player.element) >= 3) continue;
        playCard(state, h.uid, convertTargets(state, owner)[0]);
        acted = true;
        break;
      }
      if (eff.kind === 'push') {
        // Shove away whatever is closest to the own god.
        const foe = eventTargets(state, owner, eff).sort(
          (a, b) => hexDistance(a, GOD_POS[owner]) - hexDistance(b, GOD_POS[owner]),
        )[0];
        if (hexDistance(foe, GOD_POS[owner]) <= 4 && rand(state) >= params.mistake) {
          playCard(state, h.uid, foe);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'bounce') {
        const foes = state.cells
          .filter((c) => c.occupant && c.occupant.owner === enemy && CARD_BY_ID[c.occupant.defId]?.type === 'creature')
          .sort((a, b) => creatureValueEasy(state, b.occupant!) - creatureValueEasy(state, a.occupant!));
        if (foes.length && creatureValueEasy(state, foes[0].occupant!) >= 12 && rand(state) >= params.mistake) {
          playCard(state, h.uid, foes[0]);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'damage') {
        const amount = eff.amount;
        const foes = state.cells
          .filter((c) => c.occupant && c.occupant.owner === enemy)
          .sort((a, b) => creatureValueEasy(state, b.occupant!) - creatureValueEasy(state, a.occupant!));
        const killable = foes.find((c) => c.occupant!.hp <= amount && !c.occupant!.shieldUp);
        if (killable && creatureValueEasy(state, killable.occupant!) >= 9) {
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
      if (eff.kind === 'heal') {
        if (player.hp <= 11) {
          playCard(state, h.uid, GOD_POS[owner]);
          acted = true;
          break;
        }
        const hurt = state.cells
          .filter((c) => c.occupant && c.occupant.owner === owner && c.occupant.maxHp - c.occupant.hp >= 3)
          .sort((a, b) => creatureValueEasy(state, b.occupant!) - creatureValueEasy(state, a.occupant!))[0];
        if (hurt) {
          playCard(state, h.uid, hurt);
          acted = true;
          break;
        }
        continue;
      }
      if (eff.kind === 'empower') {
        const mine = creaturesOf(state, owner).sort(
          (a, b) => creatureValueEasy(state, b) - creatureValueEasy(state, a),
        )[0];
        if (mine) {
          const cell = state.cells.find((c) => c.occupant?.uid === mine.uid)!;
          playCard(state, h.uid, cell);
          acted = true;
          break;
        }
        continue;
      }
    }
    if (!acted) break;
  }
}

function landActionEasy(state: GameState): void {
  const owner = state.turn;
  const player = state.players[owner];
  if (state.landActionUsed) return;
  const params = PARAMS.easy;
  const elementLands = landCount(state, owner, player.element);
  const needsElement = player.hand.some((h) => {
    const def = CARD_BY_ID[h.defId];
    return def && def.req > elementLands && def.cost <= player.elixir + 3;
  });
  const totalLands = landCount(state, owner);
  let action: LandAction;
  if ((needsElement && elementLands < 3) || lacksSummonLand(state, owner)) action = 'element';
  else if (player.hand.length <= 2) action = 'draw';
  else if (totalLands < 9) action = 'two-neutral';
  else if (player.hand.some((h) => CARD_BY_ID[h.defId]?.cost === player.elixir + 1)) action = 'elixir';
  else action = rand(state) < 0.5 ? 'draw' : 'two-neutral';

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

function easyTurn(state: GameState): void {
  landActionEasy(state);
  creatureActionsEasy(state);
  playCardsEasy(state);
  creatureActionsEasy(state);
  playCardsEasy(state);
}

/** Runs the whole AI turn (state.turn must be the AI player) and passes the turn. */
export function takeAiTurn(state: GameState, difficulty: Difficulty = 'normal'): void {
  const owner = state.turn;
  try {
    if (state.pendingLand) cancelPendingLand(state);
    if (difficulty === 'easy') easyTurn(state);
    else smartTurn(state, difficulty);
  } catch {
    // Safe fallback: whatever happens, the turn closes.
    try {
      cancelPendingLand(state);
    } catch {
      /* state already closed */
    }
  }
  if (state.winner === null && state.turn === owner) {
    try {
      endTurn(state);
    } catch {
      /* match ended during the turn */
    }
  }
}

/**
 * Decides the whole AI turn without touching `state`: the intents that play
 * it, in order, and the RNG state the AI's choices leave behind.
 */
export function planAiTurn(state: GameState, difficulty: Difficulty = 'normal'): { intents: Intent[]; rngState: number } {
  const plan = cloneState(state);
  const intents: Intent[] = [];
  recordings.set(plan, intents);
  takeAiTurn(plan, difficulty);
  return { intents, rngState: plan.rngState };
}
