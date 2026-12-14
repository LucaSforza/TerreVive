import './style.css';
import {
  CARDS,
  CARD_BY_ID,
  ELEMENT_INFO,
  type CardDef,
  type CardElement,
  type Element,
} from './cards';
import {
  ALL_KEYWORDS,
  LANGS,
  LocalizedError,
  cardName,
  cardText,
  dateLocale,
  elementName,
  elementStyle,
  formatMessage,
  getLang,
  initI18n,
  keywordInfo,
  landName,
  onLangChange,
  setLang,
  t,
  typeName,
  type Lang,
  type Message,
  type MsgKey,
} from './i18n';
import {
  COLS,
  ROWS,
  attack,
  attackTargets,
  cancelPendingLand,
  cardPlayable,
  cellAt,
  chooseLandAction,
  createGame,
  effectiveAtk,
  endTurn,
  harvestAmount,
  landCount,
  legalLandCells,
  moveCreature,
  moveTargets,
  placeLand,
  playCard,
  summonCells,
  type Cell,
  type GameState,
  type LandAction,
} from './engine';
import { takeAiTurn, type Difficulty } from './ai';
import {
  DECK_SIZE,
  MAX_COPIES,
  maxCopiesOf,
  deckStats,
  exportDeckCode,
  filterCards,
  importDeckCode,
  newDeckId,
  presetDecks,
  sortCards,
  validateDeck,
  type SavedDeck,
} from './decks';
import {
  deleteDeck,
  loadDecks,
  loadSettings,
  loadStats,
  recordMatch,
  saveSettings,
  upsertDeck,
  type Settings,
} from './storage';
import { musicOn, playSfx, setMusicOn, syncMusic, type SfxName } from './audio';
import { createBoardScene, type BoardScene, type SceneHighlight } from './scene3d';
import {
  cardArtUrl,
  cardBackEmblemSvg,
  cornerSprigSvg,
  elementIconSvg,
  eventBadgeSvg,
  shieldSvg,
} from './cardart';

type Mode = 'ai' | '2p';
type Screen = 'home' | 'setup' | 'game' | 'collection' | 'decks' | 'deck-edit' | 'stats' | 'settings';
type Selection =
  | { kind: 'card'; uid: number }
  | { kind: 'creature'; col: number; row: number }
  | { kind: 'info'; col: number; row: number }
  | null;

const app = document.querySelector<HTMLDivElement>('#app')!;
const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

let settings: Settings = loadSettings();
let screen: Screen = 'home';
let showRules = false;
let cardDetailId: string | null = null;
/** Toast come messaggio localizzabile: si ri-localizza al cambio lingua. */
let toast: Message | null = null;

const setup = {
  mode: 'ai' as Mode,
  // Vuoti = nome di default localizzato al momento dell'avvio.
  names: ['', ''],
  deckIds: ['preset-fuoco', 'preset-acqua'] as [string, string],
  difficulty: 'normale' as Difficulty,
};

let game: GameState | null = null;
let selection: Selection = null;
let passOverlay = false;
let aiThinking = false;
let confirmEnd = false;
let showLog = false;
let matchRecorded = false;
let tutorialStep = -1;

const collection = {
  query: '',
  element: 'tutte' as CardElement | 'tutte',
  type: 'tutti' as CardDef['type'] | 'tutti',
  maxCost: 9,
  sort: 'costo' as 'costo' | 'nome' | 'attacco' | 'vita',
  special: 'tutte' as 'tutte' | 'leggendaria' | 'espansione',
};

/** Filtro speciale del pool nel deckbuilder (stesse opzioni della collezione). */
let deckPoolSpecial: 'tutte' | 'leggendaria' | 'espansione' = 'tutte';

/** Carte dell'espansione (unità + eventi): filtro collezione/deckbuilder. */
const EXPANSION_IDS = new Set([
  'n-alchimista', 'n-bardo', 'n-cacciatore', 'n-regina',
  'f-salamandra', 'f-piromante', 'f-fenice-antica', 'f-vulcano-vivo', 'f-lama-brace',
  'a-sirena', 'a-kraken', 'a-guardiano-marea', 'a-fontana', 'a-ondata',
  'v-cervo', 'v-madre-foresta', 'v-spirito-foglia', 'v-tasso', 'v-semi',
  'd-ginn', 'd-sciacallo', 'd-custode', 'd-obelisco', 'd-miraggio',
]);

/** Leggendaria: flag dedicato o parola chiave, letti in modo difensivo. */
function isLegendary(def: CardDef): boolean {
  const flag = (def as { legendary?: boolean }).legendary;
  return flag === true || (def.keywords as string[]).includes('leggendaria');
}

function matchesSpecial(def: CardDef, special: 'tutte' | 'leggendaria' | 'espansione'): boolean {
  if (special === 'leggendaria') return isLegendary(def);
  if (special === 'espansione') return EXPANSION_IDS.has(def.id);
  return true;
}

/**
 * Etichette nuove con fallback locale finché i18n.ts non ha le chiavi:
 * settings.music, settings.musicHint, collection.expansion, collection.allCards.
 * (Leggendaria usa già collection.legendaryOnly / keyword.leggendaria.name.)
 */
const fb = (it: string, en: string): string => (getLang() === 'it' ? it : en);

let editing: SavedDeck | null = null;
let deckCodeText = '';

function sfx(name: SfxName): void {
  playSfx(name, settings.audio);
}
/** Animazioni UI attive: impostazione utente + preferenza di sistema. */
function motionOk(): boolean {
  return settings.animations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function allDecks(): SavedDeck[] {
  return [...presetDecks(), ...loadDecks()];
}
function deckById(id: string): SavedDeck {
  return allDecks().find((d) => d.id === id) ?? presetDecks()[0];
}
const elementColor = (el: CardElement): string => (el === 'neutra' ? '#8a7a5c' : ELEMENT_INFO[el].color);
const elementEmoji = (el: CardElement): string => (el === 'neutra' ? '🏳️' : ELEMENT_INFO[el].emoji);

/** Selettore lingua EN/IT (home e impostazioni). */
function langSwitchHtml(): string {
  return `<div class="lang-switch" role="group" aria-label="${esc(t('common.language'))}">
    ${LANGS.map(
      (lang) =>
        `<button type="button" data-action="lang" data-lang="${lang}" class="${getLang() === lang ? 'selected' : ''}" aria-pressed="${getLang() === lang}">${lang.toUpperCase()}</button>`,
    ).join('')}
  </div>`;
}

// ---------- partita ----------

function isHumanTurn(): boolean {
  if (!game || game.winner !== null || aiThinking || passOverlay) return false;
  return setup.mode === '2p' || game.turn === 0;
}

function selectedCardDef(): CardDef | null {
  if (!game || selection?.kind !== 'card') return null;
  const uid = selection.uid;
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  return hand ? CARD_BY_ID[hand.defId] : null;
}

type TargetKind = SceneHighlight['kind'];
function currentTargets(): Map<string, TargetKind> {
  const out = new Map<string, TargetKind>();
  if (!game || !isHumanTurn()) return out;
  const key = (c: { col: number; row: number }) => `${c.col},${c.row}`;
  if (game.pendingLand) {
    for (const c of legalLandCells(game, game.turn)) out.set(key(c), 'land');
    return out;
  }
  if (selection?.kind === 'card') {
    const def = selectedCardDef();
    if (!def) return out;
    if (def.type !== 'evento') {
      for (const c of summonCells(game, game.turn)) out.set(key(c), 'summon');
    } else if (def.effect?.kind === 'potenzia') {
      for (const c of game.cells)
        if (c.occupant?.owner === game.turn && CARD_BY_ID[c.occupant.defId].type !== 'struttura')
          out.set(key(c), 'event');
    } else if (def.effect?.kind === 'rimbalzo') {
      for (const c of game.cells)
        if (c.occupant && c.occupant.owner !== game.turn && CARD_BY_ID[c.occupant.defId].type !== 'struttura')
          out.set(key(c), 'event');
    } else if (def.effect?.kind === 'danno' || def.effect?.kind === 'cura') {
      for (const c of game.cells) {
        if (c.occupant) out.set(key(c), 'event');
        else if (c.god !== null && !(def.effect.kind === 'danno' && def.effect.onlyCreature)) out.set(key(c), 'event');
      }
    }
  }
  if (selection?.kind === 'creature') {
    for (const c of moveTargets(game, selection.col, selection.row)) out.set(key(c), 'move');
    for (const c of attackTargets(game, selection.col, selection.row)) out.set(key(c), 'attack');
  }
  return out;
}

interface BoardSnapshot {
  occupants: Map<number, string>;
  godHp: [number, number];
}

function boardSnapshot(): BoardSnapshot | null {
  if (!game) return null;
  const occupants = new Map<number, string>();
  for (const cell of game.cells) {
    if (cell.occupant) occupants.set(cell.occupant.uid, cell.occupant.defId);
  }
  return { occupants, godHp: [game.players[0].hp, game.players[1].hp] };
}

/**
 * Suoni juice dedotti dal diff di plancia (come le animazioni della scena):
 * evocazione leggendaria, ultimo respiro alla morte, esultanza del pubblico
 * a uccisione o colpo al dio. Il motore non emette eventi: si confrontano
 * gli occupanti prima/dopo l'azione.
 */
function playBoardEventSounds(before: BoardSnapshot | null): void {
  if (!before || !game) return;
  const after = boardSnapshot();
  if (!after) return;
  let cheer = false;
  for (const [uid, defId] of after.occupants) {
    if (before.occupants.has(uid)) continue;
    const def = CARD_BY_ID[defId];
    if (def && isLegendary(def)) sfx('leggendaria');
  }
  for (const [uid, defId] of before.occupants) {
    if (after.occupants.has(uid)) continue;
    cheer = true;
    const def = CARD_BY_ID[defId];
    const hasDeath =
      def && ((def as { onDeath?: unknown }).onDeath !== undefined ||
        (def.keywords as string[]).includes('ultimo-respiro'));
    if (hasDeath) sfx('ultimo-respiro');
  }
  if (after.godHp[0] < before.godHp[0] || after.godHp[1] < before.godHp[1]) cheer = true;
  if (cheer && game.winner === null) sfx('esulta');
}

function act(fn: () => void, sound?: SfxName): void {
  const before = boardSnapshot();
  try {
    toast = null;
    fn();
    if (sound) sfx(sound);
    playBoardEventSounds(before);
  } catch (err) {
    toast =
      err instanceof LocalizedError
        ? { key: err.key, params: err.params, details: err.details }
        : { key: 'common.invalidAction' };
    sfx('errore');
  }
  afterAction();
  render();
}

function afterAction(): void {
  if (!game || game.winner === null || matchRecorded) return;
  matchRecorded = true;
  const winner = game.players[game.winner];
  recordMatch({
    at: Date.now(),
    mode: setup.mode,
    winnerName: winner.name,
    elements: [game.players[0].element, game.players[1].element],
    turns: game.turnCount,
    vsAiWon: setup.mode === 'ai' ? game.winner === 0 : undefined,
    winnerElement: winner.element,
  });
  sfx('esulta');
  sfx(setup.mode === 'ai' && game.winner !== 0 ? 'sconfitta' : 'vittoria');
}

function startGame(): void {
  const decks: [SavedDeck, SavedDeck] = [deckById(setup.deckIds[0]), deckById(setup.deckIds[1])];
  const names: [string, string] =
    setup.mode === 'ai'
      ? [setup.names[0].trim() || t('setup.player1'), 'AI']
      : [
          setup.names[0].trim() || t('setup.player1'),
          setup.names[1].trim() || t('setup.player2'),
        ];
  game = createGame([
    { name: names[0], element: decks[0].element, deck: [...decks[0].cards] },
    { name: names[1], element: decks[1].element, deck: [...decks[1].cards] },
  ]);
  screen = 'game';
  selection = null;
  toast = null;
  passOverlay = false;
  confirmEnd = false;
  matchRecorded = false;
  seenHandUids.clear();
  tutorialStep = settings.tutorialDone ? -1 : 0;
  sfx('pesca');
  render();
}

function doEndTurn(): void {
  if (!game) return;
  if (!game.landActionUsed && !game.pendingLand && !confirmEnd) {
    confirmEnd = true;
    toast = { key: 'game.confirmEndTurn' };
    render();
    return;
  }
  confirmEnd = false;
  selection = null;
  const harvested = harvestAmount(game, game.turn);
  act(() => endTurn(game!), harvested > 0 ? 'elisir' : 'click');
  if (!game || game.winner !== null) return;
  if (setup.mode === '2p') {
    passOverlay = true;
    render();
  } else if (game.turn === 1) {
    aiThinking = true;
    render();
    window.setTimeout(() => {
      if (!game) return;
      const beforeAi = boardSnapshot();
      takeAiTurn(game, setup.difficulty);
      playBoardEventSounds(beforeAi);
      aiThinking = false;
      selection = null;
      afterAction();
      render();
    }, settings.animations ? 900 : 250);
  }
}

function onCellClick(col: number, row: number): void {
  if (!game || !isHumanTurn()) return;
  confirmEnd = false;
  const kind = currentTargets().get(`${col},${row}`);
  if (kind === 'land') {
    act(() => placeLand(game!, col, row), 'terra');
    return;
  }
  if ((kind === 'summon' || kind === 'event') && selection?.kind === 'card') {
    const uid = selection.uid;
    const def = selectedCardDef();
    spawnPlayGhost(uid);
    selection = null;
    act(() => playCard(game!, uid, { col, row }), def?.type === 'evento' ? 'danno' : 'evocazione');
    return;
  }
  if ((kind === 'move' || kind === 'attack') && selection?.kind === 'creature') {
    const from = { col: selection.col, row: selection.row };
    act(
      () => {
        if (kind === 'move') moveCreature(game!, from, { col, row });
        else attack(game!, from, { col, row });
      },
      kind === 'attack' ? 'attacco' : 'click',
    );
    if (game && game.winner === null) {
      const pos = kind === 'move' ? { col, row } : from;
      const occ = cellAt(game, pos.col, pos.row).occupant;
      selection =
        occ && occ.owner === game.turn && (occ.movesLeft > 0 || occ.attacksLeft > 0)
          ? { kind: 'creature', ...pos }
          : null;
      render();
    }
    return;
  }
  const cell = cellAt(game, col, row);
  if (cell.occupant && cell.occupant.owner === game.turn) selection = { kind: 'creature', col, row };
  else if (cell.occupant || cell.god !== null || cell.well) selection = { kind: 'info', col, row };
  else selection = null;
  toast = null;
  sfx('click');
  render();
}

// ---------- componenti UI ----------

/**
 * Volto carta come il concept approvato: cornice in legno intagliato con
 * foglie agli angoli, gemma costo in alto a sinistra (colore per elemento),
 * nome su nastro di pergamena, illustrazione dipinta in finestra ad arco
 * con banda dorata (tutte le 45 carte hanno la loro illustrazione, vedi
 * cardart.ts), icone elemento incise sui lati = terre richieste,
 * box testo pergamena, scudi attacco/vita con numero su targhetta sotto.
 * La stessa cornice serve mano, collezione, deckbuilder e dettaglio:
 * le misure in cqw (style.css) scalano con la larghezza della carta.
 */
function cardFaceHtml(def: CardDef, opts: { count?: number; dimmed?: boolean } = {}): string {
  const art = cardArtUrl(def.id);
  const artHtml = art
    ? `<img class="cf-img" src="${art}" alt="" draggable="false" />`
    : `<span class="cf-fallback" aria-hidden="true"><span class="cf-medallion">${def.emoji}</span></span>`;
  // Icone sui lati della cornice: una per terra richiesta (neutre: una
  // gemma decorativa per lato). Specchiate a destra come nel concept.
  const sideIcons = elementIconSvg(def.element).repeat(Math.max(def.req, 1));
  const reqTitle = def.req
    ? t('card.reqTitle', { req: def.req, element: def.element })
    : t('card.noReqTitle', { element: def.element });
  const bottom =
    def.type === 'evento'
      ? `<span class="cf-event-badge" title="${esc(t('card.eventPlaque'))}">${eventBadgeSvg()}<span class="cf-plaque">${esc(t('card.eventPlaque'))}</span></span>`
      : `${
          def.type === 'struttura'
            ? `<span class="cf-shield cf-structure" title="${esc(t('card.structureTitle'))}">${shieldSvg('struttura')}</span>`
            : `<span class="cf-shield cf-atk" title="${esc(t('card.attackTitle', { atk: def.atk }))}">${shieldSvg('atk')}<span class="cf-plaque">${def.atk}</span></span>`
        }
         <span class="cf-shield cf-hp" title="${esc(t('card.healthTitle', { hp: def.hp }))}">${shieldSvg('hp')}<span class="cf-plaque">${def.hp}</span></span>`;
  const legendary = isLegendary(def);
  return `<span class="card-face el-${def.element} type-${def.type} ${art ? 'has-art' : 'no-art'} ${opts.dimmed ? 'dimmed' : ''} ${legendary ? 'legendary' : ''}"
      style="--el:${elementColor(def.element)};--name-chars:${cardName(def).length}">
    ${cornerSprigSvg('tl')}${cornerSprigSvg('tr')}${cornerSprigSvg('bl')}${cornerSprigSvg('br')}
    <span class="cf-head">
      <span class="cf-cost" title="${esc(t('card.costTitle', { cost: def.cost }))}"><span>${def.cost}</span></span>
      <span class="cf-ribbon"><span class="cf-name">${esc(cardName(def))}</span></span>
    </span>
    <span class="cf-arch">
      <span class="cf-art">${artHtml}</span>
      <span class="cf-keystone" aria-hidden="true">${elementIconSvg(def.element, 'cf-keystone-icon')}</span>
      <span class="cf-req left" title="${reqTitle}">${sideIcons}</span>
      <span class="cf-req right" title="${reqTitle}">${sideIcons}</span>
      ${opts.count !== undefined ? `<span class="cf-count" title="${esc(t('card.copiesTitle'))}">×${opts.count}</span>` : ''}
    </span>
    <span class="cf-body">
      <span class="cf-meta">${elementIconSvg(def.element, 'cf-meta-icon')}${esc(elementName(def.element))} · ${esc(typeName(def.type))}${legendary ? ` · 👑 ${esc(t('keyword.leggendaria.name'))}` : ''}</span>
      <span class="cf-text">${esc(cardText(def))}</span>
    </span>
    ${bottom}
  </span>`;
}

/** Dorso carta (mano avversario, mazzo, scarti): legno + emblema, nessun contenuto rivelato. */
function cardBackHtml(extraClass = ''): string {
  return `<span class="card-back ${extraClass}" aria-hidden="true">
    ${cornerSprigSvg('tl')}${cornerSprigSvg('tr')}${cornerSprigSvg('bl')}${cornerSprigSvg('br')}
    ${cardBackEmblemSvg()}
  </span>`;
}

/** Energia come gemme piene/vuote (il numero resta la fonte di verità). */
function gemsHtml(faeria: number): string {
  const slots = Math.min(16, Math.max(10, faeria));
  let pips = '';
  for (let i = 0; i < slots; i++) pips += `<span class="gem ${i < faeria ? 'full' : 'empty'}"></span>`;
  return `<span class="gems" role="img" aria-label="${esc(t('game.energyAria', { energy: faeria }))}">${pips}</span><strong class="gems-num">${faeria}</strong>`;
}

function cardDetailHtml(): string {
  if (!cardDetailId) return '';
  const def = CARD_BY_ID[cardDetailId];
  if (!def) return '';
  return `<div class="overlay" role="dialog" aria-label="${esc(t('card.detailAria'))}">
    <div class="sheet card-sheet">
      ${cardFaceHtml(def)}
      ${def.keywords.length ? `<div class="glossary">${def.keywords.map((k) => `<p>${esc(keywordInfo(k))}</p>`).join('')}</div>` : ''}
      <button type="button" class="primary" data-action="close-card">${esc(t('common.close'))}</button>
    </div>
  </div>`;
}

function rulesHtml(): string {
  return `<div class="overlay" role="dialog" aria-label="${esc(t('rules.aria'))}">
    <div class="sheet rules">
      <h2>${esc(t('rules.title'))}</h2>
      <p>${t('rules.objective')}</p>
      <p>${t('rules.turn')}</p>
      <p>${t('rules.cards')}</p>
      <p>${t('rules.creatures')}</p>
      <p>${t('rules.wells')}</p>
      <p>${t('rules.decks', { size: DECK_SIZE, max: MAX_COPIES })}</p>
      <h3>${esc(t('rules.keywords'))}</h3>
      <ul>${ALL_KEYWORDS.map((k) => `<li>${esc(keywordInfo(k))}</li>`).join('')}</ul>
      <p>${esc(t('rules.handFatigue'))}</p>
      <button type="button" class="primary" data-action="tutorial-start">${esc(t('rules.reviewTutorial'))}</button>
      <button type="button" class="ghost" data-action="close-rules">${esc(t('rules.gotIt'))}</button>
    </div>
  </div>`;
}

const TUTORIAL_STEPS: MsgKey[] = [
  'tutorial.step1',
  'tutorial.step2',
  'tutorial.step3',
  'tutorial.step4',
  'tutorial.step5',
];

function tutorialHtml(): string {
  if (tutorialStep < 0 || screen !== 'game') return '';
  const last = tutorialStep >= TUTORIAL_STEPS.length - 1;
  return `<div class="tutorial" role="dialog" aria-label="${esc(t('tutorial.aria'))}">
    <p class="tutorial-step">${esc(t('tutorial.step', { step: tutorialStep + 1, total: TUTORIAL_STEPS.length }))}</p>
    <p>${esc(t(TUTORIAL_STEPS[tutorialStep]))}</p>
    <div class="tutorial-actions">
      <button type="button" class="ghost small" data-action="tutorial-skip">${esc(t('tutorial.skip'))}</button>
      <button type="button" class="primary small" data-action="tutorial-next">${esc(last ? t('tutorial.start') : t('tutorial.next'))}</button>
    </div>
  </div>`;
}

function homeHtml(): string {
  const stats = loadStats();
  return `<main class="shell home">
    <header class="hero">
      <div class="hero-island" aria-hidden="true"><span class="hero-hex">⬢</span><span class="hero-tree">🌳</span><span class="hero-crystal">💎</span></div>
      <h1 class="logo">Terre <span>Vive</span></h1>
      <p class="tagline">${esc(t('home.tagline'))}</p>
      ${langSwitchHtml()}
    </header>
    <nav class="home-menu">
      <button type="button" class="menu-btn primary-menu" data-action="nav" data-screen="setup" data-mode="ai"><span>🤖</span> ${esc(t('home.playVsAi'))}</button>
      <button type="button" class="menu-btn" data-action="nav" data-screen="setup" data-mode="2p"><span>👥</span> ${esc(t('home.twoPlayers'))}</button>
      <button type="button" class="menu-btn" data-action="nav" data-screen="collection"><span>🃏</span> ${esc(t('home.collection'))} <small>${esc(t('common.cards', { count: CARDS.length }))}</small></button>
      <button type="button" class="menu-btn" data-action="nav" data-screen="decks"><span>🎴</span> ${esc(t('home.myDecks'))} <small>${esc(t('home.customCount', { count: loadDecks().length }))}</small></button>
      <button type="button" class="menu-btn" data-action="nav" data-screen="stats"><span>📊</span> ${esc(t('home.statistics'))} <small>${esc(t('home.matchesCount', { count: stats.total }))}</small></button>
      <button type="button" class="menu-btn" data-action="rules"><span>📖</span> ${esc(t('common.rules'))}</button>
      <button type="button" class="menu-btn" data-action="nav" data-screen="settings"><span>⚙️</span> ${esc(t('common.settings'))}</button>
    </nav>
    <p class="privacy">${esc(t('home.privacy'))}</p>
  </main>`;
}

function deckPickerHtml(playerIdx: number): string {
  const decks = allDecks();
  const current = deckById(setup.deckIds[playerIdx]);
  return `<label class="name-label">${esc(t('setup.deck'))}
    <select id="deck-${playerIdx}" data-deck-select="${playerIdx}">
      ${decks.map((d) => `<option value="${esc(d.id)}" ${d.id === current.id ? 'selected' : ''}>${elementEmoji(d.element)} ${esc(d.name)} (${esc(elementName(d.element))})</option>`).join('')}
    </select></label>
  <p class="deck-style" style="--el:${elementColor(current.element)}">${esc(elementStyle(current.element))}</p>`;
}

function setupHtml(): string {
  const nameInput = (idx: number) =>
    `<label class="name-label">${esc(t('setup.name'))} <input id="name-${idx}" maxlength="16" autocomplete="off" placeholder="${esc(t(idx === 0 ? 'setup.player1' : 'setup.player2'))}" value="${esc(setup.names[idx])}" /></label>`;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(setup.mode === 'ai' ? t('setup.vsAi') : t('setup.twoPlayers'))}</h1>
    </header>
    <section class="panel">
      <fieldset>
        <legend>${esc(t('setup.mode'))}</legend>
        <div class="choices">
          <button type="button" data-action="mode" data-mode="ai" class="${setup.mode === 'ai' ? 'selected' : ''}">🤖 ${esc(t('setup.vsAi'))}</button>
          <button type="button" data-action="mode" data-mode="2p" class="${setup.mode === '2p' ? 'selected' : ''}">👥 ${esc(t('setup.twoPlayers'))}</button>
        </div>
      </fieldset>
      <fieldset>
        <legend>${esc(setup.mode === 'ai' ? t('setup.you') : t('setup.player1'))}</legend>
        ${nameInput(0)}
        ${deckPickerHtml(0)}
      </fieldset>
      <fieldset>
        <legend>${esc(setup.mode === 'ai' ? t('setup.theAi') : t('setup.player2'))}</legend>
        ${setup.mode === '2p' ? nameInput(1) : ''}
        ${deckPickerHtml(1)}
      </fieldset>
      ${
        setup.mode === 'ai'
          ? `<fieldset><legend>${esc(t('setup.aiDifficulty'))}</legend><div class="choices">
              ${(['facile', 'normale', 'difficile'] as Difficulty[])
                .map((d) => `<button type="button" data-action="difficulty" data-difficulty="${d}" class="${setup.difficulty === d ? 'selected' : ''}">${esc(t(`difficulty.${d}` as MsgKey))}</button>`)
                .join('')}
            </div></fieldset>`
          : ''
      }
      <button type="button" class="primary big" data-action="start">⚔️ ${esc(t('setup.startMatch'))}</button>
      <button type="button" class="ghost" data-action="nav" data-screen="decks">🎴 ${esc(t('setup.manageDecks'))}</button>
    </section>
  </main>`;
}

function collectionHtml(): string {
  const cards = sortCards(
    filterCards({
      query: collection.query,
      element: collection.element === 'tutte' ? undefined : collection.element,
      type: collection.type === 'tutti' ? undefined : collection.type,
      maxCost: collection.maxCost >= 9 ? undefined : collection.maxCost,
    }).filter((def) => matchesSpecial(def, collection.special)),
    collection.sort,
  );
  const chip = (value: string, label: string, active: boolean, attr: string) =>
    `<button type="button" class="chip ${active ? 'selected' : ''}" data-action="filter" data-${attr}="${value}">${label}</button>`;
  return `<main class="shell wide">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('collection.title'))}</h1><span class="head-note">${esc(t('collection.shownOfTotal', { shown: cards.length, total: CARDS.length }))}</span>
    </header>
    <div class="filters">
      <input id="collection-query" type="search" placeholder="${esc(t('collection.searchPlaceholder'))}" value="${esc(collection.query)}" autocomplete="off" />
      <div class="chip-row">
        ${chip('tutte', esc(t('collection.allElements')), collection.element === 'tutte', 'element')}
        ${(Object.keys(ELEMENT_INFO) as Element[]).map((el) => chip(el, `${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}`, collection.element === el, 'element')).join('')}
        ${chip('neutra', `🏳️ ${esc(t('collection.neutralPlural'))}`, collection.element === 'neutra', 'element')}
      </div>
      <div class="chip-row">
        ${chip('tutti', esc(t('collection.allTypes')), collection.type === 'tutti', 'type')}
        ${chip('creatura', esc(t('typePlural.creatura')), collection.type === 'creatura', 'type')}
        ${chip('evento', esc(t('typePlural.evento')), collection.type === 'evento', 'type')}
        ${chip('struttura', esc(t('typePlural.struttura')), collection.type === 'struttura', 'type')}
      </div>
      <div class="chip-row">
        ${chip('tutte', esc(t('collection.allCards')), collection.special === 'tutte', 'special')}
        ${chip('leggendaria', `👑 ${esc(t('collection.legendaryOnly'))}`, collection.special === 'leggendaria', 'special')}
        ${chip('espansione', `✨ ${esc(t('collection.expansion'))}`, collection.special === 'espansione', 'special')}
        <label class="sort-label">${esc(t('collection.maxCost'))}
          <select id="collection-cost">${[1, 2, 3, 4, 5, 9].map((n) => `<option value="${n}" ${collection.maxCost === n ? 'selected' : ''}>${n >= 9 ? esc(t('collection.anyCost')) : n}</option>`).join('')}</select>
        </label>
        <label class="sort-label">${esc(t('collection.sort'))}
          <select id="collection-sort">
            ${(['costo', 'nome', 'attacco', 'vita'] as const).map((s) => `<option value="${s}" ${collection.sort === s ? 'selected' : ''}>${esc(t(`sort.${s}` as MsgKey))}</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="card-grid">
      ${cards.map((def) => `<button type="button" class="grid-card" data-action="card-detail" data-card="${def.id}">${cardFaceHtml(def)}</button>`).join('') || `<p class="empty">${esc(t('collection.noCards'))}</p>`}
    </div>
    <section class="panel glossary-panel">
      <h2>${esc(t('collection.glossaryTitle'))}</h2>
      ${ALL_KEYWORDS.map((k) => `<p>${esc(keywordInfo(k))}</p>`).join('')}
    </section>
  </main>`;
}

function decksHtml(): string {
  const mine = loadDecks();
  const row = (d: SavedDeck, preset: boolean) => {
    const stats = deckStats(d.cards);
    const valid = validateDeck(d).ok;
    return `<div class="deck-row" style="--el:${elementColor(d.element)}">
      <div class="deck-row-main">
        <strong>${elementEmoji(d.element)} ${esc(d.name)}</strong>
        <small>${esc(t('decks.rowMeta', { element: d.element, count: d.cards.length, size: DECK_SIZE, avg: stats.avgCost.toFixed(1) }))}${valid ? '' : esc(t('decks.rowInvalid'))}</small>
      </div>
      <div class="deck-row-actions">
        ${preset ? `<button type="button" class="ghost small" data-action="deck-duplicate" data-deck="${esc(d.id)}">${esc(t('decks.duplicate'))}</button>` : `
        <button type="button" class="ghost small" data-action="deck-edit" data-deck="${esc(d.id)}">${esc(t('decks.edit'))}</button>
        <button type="button" class="ghost small" data-action="deck-duplicate" data-deck="${esc(d.id)}">${esc(t('decks.duplicate'))}</button>
        <button type="button" class="ghost small danger" data-action="deck-delete" data-deck="${esc(d.id)}">${esc(t('decks.delete'))}</button>`}
      </div>
    </div>`;
  };
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('decks.title'))}</h1>
    </header>
    <button type="button" class="primary big" data-action="deck-new">${esc(t('decks.new'))}</button>
    <h2 class="section-title">${esc(t('decks.custom'))}</h2>
    ${mine.length ? mine.map((d) => row(d, false)).join('') : `<p class="empty">${esc(t('decks.noCustom'))}</p>`}
    <h2 class="section-title">${esc(t('decks.presets'))}</h2>
    ${presetDecks().map((d) => row(d, true)).join('')}
    <section class="panel import-panel">
      <h2>${esc(t('decks.importTitle'))}</h2>
      <textarea id="deck-code" rows="3" placeholder="${esc(t('decks.importPlaceholder'))}">${esc(deckCodeText)}</textarea>
      <button type="button" class="primary" data-action="deck-import">${esc(t('decks.import'))}</button>
      ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    </section>
  </main>`;
}

function deckEditHtml(): string {
  if (!editing) return decksHtml();
  const d = editing;
  const counts = new Map<string, number>();
  for (const id of d.cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  const validation = validateDeck(d);
  const stats = deckStats(d.cards);
  const pool = sortCards(
    CARDS.filter((c) => (c.element === 'neutra' || c.element === d.element) && matchesSpecial(c, deckPoolSpecial)),
    'costo',
  );
  const poolChip = (value: typeof deckPoolSpecial, label: string) =>
    `<button type="button" class="chip ${deckPoolSpecial === value ? 'selected' : ''}" data-action="filter" data-deck-special="${value}">${label}</button>`;
  const maxCurve = Math.max(1, ...stats.curve);
  return `<main class="shell wide">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="decks" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('deckEdit.title'))}</h1>
      <span class="head-note ${d.cards.length === DECK_SIZE ? 'ok' : ''}">${d.cards.length}/${DECK_SIZE}</span>
    </header>
    <section class="panel">
      <label class="name-label">${esc(t('deckEdit.name'))} <input id="edit-name" maxlength="28" value="${esc(d.name)}" autocomplete="off" /></label>
      <fieldset><legend>${esc(t('deckEdit.element'))}</legend><div class="choices">
        ${(Object.keys(ELEMENT_INFO) as Element[])
          .map((el) => `<button type="button" data-action="edit-element" data-element="${el}" class="${d.element === el ? 'selected' : ''}">${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}</button>`)
          .join('')}
      </div></fieldset>
      <div class="curve" aria-label="${esc(t('deckEdit.costCurve'))}">
        ${stats.curve.map((n, cost) => `<div class="curve-col"><span>${n || ''}</span><div class="curve-bar" style="height:${(n / maxCurve) * 100}%"></div><small>${cost >= 7 ? '7+' : cost}</small></div>`).join('')}
      </div>
      <p class="deck-summary">${esc(t('deckEdit.summary', { avg: stats.avgCost.toFixed(1), creatures: stats.byType.creatura ?? 0, events: stats.byType.evento ?? 0, structures: stats.byType.struttura ?? 0 }))}</p>
      ${validation.ok ? `<p class="status ok">${esc(t('deckEdit.valid'))}</p>` : `<ul class="errors">${validation.errors.map((e) => `<li>${esc(formatMessage(e))}</li>`).join('')}</ul>`}
      <div class="edit-actions">
        <button type="button" class="primary" data-action="deck-save">${esc(t('deckEdit.save'))}</button>
        <button type="button" class="ghost" data-action="deck-export">${esc(t('deckEdit.export'))}</button>
      </div>
      ${deckCodeText ? `<textarea id="deck-code-out" rows="3" readonly>${esc(deckCodeText)}</textarea>` : ''}
      ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    </section>
    <h2 class="section-title">${esc(t('deckEdit.available'))} <small>${esc(t('deckEdit.availableHint', { max: MAX_COPIES }))}</small></h2>
    <div class="chip-row">
      ${poolChip('tutte', esc(t('collection.allCards')))}
      ${poolChip('leggendaria', `👑 ${esc(t('collection.legendaryOnly'))}`)}
      ${poolChip('espansione', `✨ ${esc(t('collection.expansion'))}`)}
    </div>
    <div class="card-grid editable">
      ${pool
        .map((def) => {
          const n = counts.get(def.id) ?? 0;
          return `<div class="grid-card-wrap">
            <button type="button" class="grid-card" data-action="card-detail" data-card="${def.id}">${cardFaceHtml(def, { count: n, dimmed: n === 0 })}</button>
            <div class="copy-controls">
              <button type="button" data-action="deck-remove" data-card="${def.id}" ${n === 0 ? 'disabled' : ''} aria-label="${esc(t('deckEdit.removeCard', { card: def.id }))}">−</button>
              <span>${n}/${maxCopiesOf(def)}</span>
              <button type="button" data-action="deck-add" data-card="${def.id}" ${n >= maxCopiesOf(def) || d.cards.length >= DECK_SIZE ? 'disabled' : ''} aria-label="${esc(t('deckEdit.addCard', { card: def.id }))}">＋</button>
            </div>
          </div>`;
        })
        .join('')}
    </div>
  </main>`;
}

function statsHtml(): string {
  const s = loadStats();
  const aiTotal = s.aiWins + s.aiLosses;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('stats.title'))}</h1>
    </header>
    <section class="panel">
      <div class="stat-grid">
        <div><strong>${s.total}</strong><small>${esc(t('stats.matches'))}</small></div>
        <div><strong>${s.aiWins}</strong><small>${esc(t('stats.winsVsAi'))}</small></div>
        <div><strong>${s.aiLosses}</strong><small>${esc(t('stats.lossesVsAi'))}</small></div>
        <div><strong>${aiTotal ? Math.round((s.aiWins / aiTotal) * 100) : 0}%</strong><small>${esc(t('stats.winRateVsAi'))}</small></div>
      </div>
      <h2>${esc(t('stats.byElement'))}</h2>
      ${(Object.keys(ELEMENT_INFO) as Element[])
        .map((el) => {
          const row = s.byElement[el] ?? { played: 0, won: 0 };
          return `<p class="stat-row"><span>${ELEMENT_INFO[el].emoji} ${esc(elementName(el))}</span><span>${esc(t('stats.winsOf', { won: row.won, played: row.played }))}</span></p>`;
        })
        .join('')}
      <h2>${esc(t('stats.recent'))}</h2>
      ${
        s.recent.length
          ? s.recent
              .map(
                (r) =>
                  `<p class="stat-row"><span>${new Date(r.at).toLocaleDateString(dateLocale())} · ${esc(r.mode === 'ai' ? t('stats.vsAi') : t('stats.twoPlayers'))} · ${elementEmoji(r.elements[0])} vs ${elementEmoji(r.elements[1])}</span><span>🏆 ${esc(r.winnerName)} · ${esc(t('stats.turns', { turns: r.turns }))}</span></p>`,
              )
              .join('')
          : `<p class="empty">${esc(t('stats.none'))}</p>`
      }
    </section>
  </main>`;
}

function settingsHtml(): string {
  const toggle = (key: 'animations' | 'audio', label: string, hint: string) =>
    `<label class="toggle-row"><span><strong>${esc(label)}</strong><small>${esc(hint)}</small></span>
      <input type="checkbox" data-setting="${key}" ${settings[key] ? 'checked' : ''} /></label>`;
  return `<main class="shell">
    <header class="page-head">
      <button type="button" class="back" data-action="nav" data-screen="home" aria-label="${esc(t('common.back'))}">←</button>
      <h1>${esc(t('settings.title'))}</h1>
    </header>
    <section class="panel">
      <fieldset><legend>${esc(t('common.language'))}</legend>
        ${langSwitchHtml()}
        <p class="hint">${esc(t('settings.languageHint'))}</p>
      </fieldset>
      <fieldset><legend>${esc(t('settings.quality'))}</legend><div class="choices">
        ${(['bassa', 'media', 'alta'] as const)
          .map((q) => `<button type="button" data-action="quality" data-quality="${q}" class="${settings.quality === q ? 'selected' : ''}">${esc(t(`quality.${q}` as MsgKey))}</button>`)
          .join('')}
      </div><p class="hint">${esc(t('settings.qualityHint'))}</p></fieldset>
      ${toggle('animations', t('settings.animations'), t('settings.animationsHint'))}
      ${toggle('audio', t('settings.sound'), t('settings.soundHint'))}
      <label class="toggle-row"><span><strong>${esc(t('settings.music'))}</strong><small>${esc(t('settings.musicHint'))}</small></span>
        <input type="checkbox" data-setting="music" ${musicOn() ? 'checked' : ''} /></label>
      <button type="button" class="ghost" data-action="tutorial-reset">${esc(t('settings.tutorialAgain'))}</button>
      ${toast ? `<p class="status ok">${esc(formatMessage(toast))}</p>` : ''}
    </section>
  </main>`;
}

// ---------- schermata partita ----------

const OWNER_COLORS = ['#e8c872', '#b48ce8'];
const LAND_COLORS: Record<string, string> = {
  neutra: '#7d9b5a',
  fuoco: '#a03d22',
  acqua: '#2456a0',
  natura: '#256b3e',
  deserto: '#c9a13b',
};

let boardScene: BoardScene | null = null;
let boardHost: HTMLDivElement | null = null;
let sceneFailed = false;

function ensureScene(): void {
  if (boardScene || sceneFailed) return;
  boardHost = document.createElement('div');
  boardHost.className = 'board3d';
  try {
    boardScene = createBoardScene(boardHost, (col, row) => onCellClick(col, row), settings.quality);
  } catch {
    boardScene = null;
  }
  if (!boardScene) sceneFailed = true;
}

function playerBar(idx: number, label: string): string {
  const p = game!.players[idx];
  const info = ELEMENT_INFO[p.element];
  const active = game!.turn === idx && game!.winner === null;
  return `<div class="player-bar ${active ? 'active' : ''}" style="--owner:${OWNER_COLORS[idx]}">
    <span class="pb-name">${info.emoji} ${esc(p.name)} <small>${label}</small></span>
    <span class="pb-stats"><span title="${esc(t('game.godHealth'))}">❤️ ${p.hp}</span><span class="pb-energy" title="${esc(t('common.energy'))}">💎${gemsHtml(p.faeria)}</span></span>
  </div>`;
}

/** Dorsi delle carte avversarie in alto: solo conteggio, mai i contenuti. */
function opponentHandHtml(opponent: number): string {
  const n = game!.players[opponent].hand.length;
  const backs = Array.from({ length: n }, (_, i) => {
    const mid = (n - 1) / 2;
    return `<span class="opp-back" style="--rot:${(i - mid) * 5}deg;--dy:${Math.abs(i - mid) * 0.14}rem;--z:${i}">${cardBackHtml()}</span>`;
  }).join('');
  return `<div class="opp-hand" role="img" aria-label="${esc(t('game.opponentHandAria', { count: n }))}">${backs || `<span class="opp-empty">${esc(t('game.noCards'))}</span>`}<span class="opp-count">🃏 ${n}</span></div>`;
}

function cellHtml2d(cell: Cell, viewPlayer: number, targets: Map<string, TargetKind>): string {
  const dcol = viewPlayer === 1 ? COLS - 1 - cell.col : cell.col;
  const drow = viewPlayer === 1 ? ROWS - 1 - cell.row : cell.row;
  const left = ((dcol + (drow % 2 === 1 ? 0.5 : 0)) / 7.5) * 100;
  const top = drow * 10.714;
  const target = targets.get(`${cell.col},${cell.row}`);
  const selected =
    selection &&
    (selection.kind === 'creature' || selection.kind === 'info') &&
    selection.col === cell.col &&
    selection.row === cell.row;
  let bg = '#1d3a44';
  if (cell.land) bg = LAND_COLORS[cell.land];
  if (cell.well) bg = '#14555a';
  if (cell.god !== null) bg = cell.god === 0 ? '#5c4a1e' : '#43305c';
  let inner = '';
  if (cell.well) inner = `<span class="cell-emoji">💎</span>`;
  if (cell.god !== null) inner = `<span class="cell-emoji">👑</span><span class="badge hp-badge">❤️${game!.players[cell.god].hp}</span>`;
  if (cell.occupant) {
    const occ = cell.occupant;
    const def = CARD_BY_ID[occ.defId];
    const ready = occ.owner === game!.turn && (occ.movesLeft > 0 || occ.attacksLeft > 0) && game!.winner === null;
    inner = `<span class="token ${ready ? 'ready' : 'spent'}" style="--owner:${OWNER_COLORS[occ.owner]}">
        <span class="cell-emoji">${def.emoji}</span>
        ${def.type === 'struttura' ? '' : `<span class="badge atk-badge">⚔️${effectiveAtk(game!, occ)}</span>`}
        <span class="badge hp-badge">❤️${occ.hp}</span>
        ${occ.shieldUp ? '<span class="badge shield-badge">🛡️</span>' : ''}
      </span>`;
  }
  const ownerDot =
    cell.land && cell.landOwner !== null
      ? `<span class="owner-dot" style="background:${OWNER_COLORS[cell.landOwner]}"></span>`
      : '';
  return `<button type="button" class="hex ${target ? `target target-${target}` : ''} ${selected ? 'selected' : ''}"
    style="left:${left}%;top:${top}%;background:${bg}"
    data-action="cell" data-col="${cell.col}" data-row="${cell.row}"
    aria-label="${esc(t('game.cellAria', { col: cell.col + 1, row: cell.row + 1 }))}">${ownerDot}${inner}</button>`;
}

function detailHtml(): string {
  if (!game || !selection) return '';
  if (selection.kind === 'card') {
    const def = selectedCardDef();
    if (!def) return '';
    const playable = cardPlayable(game, game.turn, def);
    const noTarget = def.type === 'evento' && !['danno', 'cura', 'potenzia', 'rimbalzo'].includes(def.effect?.kind ?? '');
    const hint = !playable
      ? def.cost > game.players[game.turn].faeria
        ? t('detail.needEnergy', { cost: def.cost })
        : def.req > landCount(game, game.turn, def.element as Element)
          ? t('detail.needLands', { req: def.req, element: def.element })
          : t('detail.noFreeLand')
      : def.type !== 'evento'
        ? t('detail.tapLand')
        : noTarget
          ? ''
          : t('detail.tapTarget');
    return `<div class="detail">
      <div class="detail-main"><strong>${def.emoji} ${esc(cardName(def))}</strong> <span class="detail-cost">💎${def.cost}${def.req ? ` · ${elementEmoji(def.element)}×${def.req}` : ''}${def.type !== 'evento' ? ` · ⚔️${def.atk} ❤️${def.hp}` : ''}</span>
      <p>${esc(cardText(def))}</p>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>
      <div class="detail-actions">
        ${noTarget && playable ? `<button type="button" class="primary small" data-action="play-event">${esc(t('detail.play'))}</button>` : ''}
        <button type="button" class="ghost small" data-action="deselect">${esc(t('common.cancel'))}</button>
      </div>
    </div>`;
  }
  const cell = cellAt(game, selection.col, selection.row);
  if (cell.god !== null) {
    const p = game.players[cell.god];
    return `<div class="detail"><div class="detail-main"><strong>${esc(t('detail.godOf', { player: p.name }))}</strong><p>${esc(t('detail.godBody', { hp: p.hp, energy: p.faeria }))}</p></div>
      <div class="detail-actions"><button type="button" class="ghost small" data-action="deselect">${esc(t('common.close'))}</button></div></div>`;
  }
  if (cell.well) {
    return `<div class="detail"><div class="detail-main"><strong>${esc(t('detail.wellTitle'))}</strong><p>${esc(t('detail.wellBody'))}</p></div>
      <div class="detail-actions"><button type="button" class="ghost small" data-action="deselect">${esc(t('common.close'))}</button></div></div>`;
  }
  if (cell.occupant) {
    const occ = cell.occupant;
    const def = CARD_BY_ID[occ.defId];
    const mine = occ.owner === game.turn;
    return `<div class="detail">
      <div class="detail-main"><strong>${def.emoji} ${esc(cardName(def))}</strong> <span class="detail-cost">⚔️${effectiveAtk(game, occ)} ❤️${occ.hp}/${occ.maxHp}</span>
      <p>${esc(cardText(def))}</p>
      ${mine && isHumanTurn() ? `<p class="hint">${esc(occ.movesLeft > 0 ? t('detail.canMove') : '')}${esc(occ.attacksLeft > 0 ? t('detail.canAttack') : '')}${esc(occ.movesLeft === 0 && occ.attacksLeft === 0 ? t('detail.alreadyActed') : '')}</p>` : ''}
      </div>
      <div class="detail-actions"><button type="button" class="ghost small" data-action="deselect">${esc(t('common.cancel'))}</button></div>
    </div>`;
  }
  return '';
}

/** Uid già visti in mano: le carte nuove "volano" dal mazzo una volta sola. */
const seenHandUids = new Set<number>();

function pileHtml(kind: 'deck' | 'discard', count: number, label: string): string {
  return `<div class="pile pile-${kind} ${count === 0 ? 'pile-empty' : ''}" role="img" aria-label="${esc(t('hand.pileAria', { label, count }))}" title="${esc(label)}: ${count}">
    ${kind === 'deck' ? cardBackHtml() : cardBackHtml('discard-back')}
    <span class="pile-count">${count}</span><small>${label}</small>
  </div>`;
}

/**
 * Mano a ventaglio in basso, con mazzo e scarti ai lati. Mostra sempre la
 * mano del giocatore "di vista" (in vs AI mai quella dell'AI, in 2P quella
 * di turno, coperta dall'overlay di passaggio).
 */
function handHtml(viewPlayer: number): string {
  if (!game) return '';
  const player = game.players[viewPlayer];
  const human = isHumanTurn() && game.turn === viewPlayer;
  const n = player.hand.length;
  const mid = (n - 1) / 2;
  const cards = player.hand
    .map((h, i) => {
      const def = CARD_BY_ID[h.defId];
      const playable = human && cardPlayable(game!, game!.turn, def);
      const selected = selection?.kind === 'card' && selection.uid === h.uid;
      const justDrawn = !seenHandUids.has(h.uid) && !passOverlay;
      seenHandUids.add(h.uid);
      const rot = (i - mid) * (n > 5 ? 3.4 : 4.6);
      const dy = Math.abs(i - mid) * 0.34;
      const dragging = drag?.active && drag.uid === h.uid;
      return `<button type="button" class="hand-card ${playable ? 'playable' : 'unplayable'} ${selected ? 'selected' : ''} ${justDrawn && motionOk() ? 'just-drawn' : ''} ${dragging ? 'drag-source' : ''}"
        style="--i:${i};--rot:${rot}deg;--dy:${dy}rem;--z:${i + 1};--draw-delay:${Math.min(i, 7) * 70}ms"
        data-action="card" data-uid="${h.uid}" ${human ? '' : 'disabled'} aria-label="${esc(cardName(def))}">
        ${cardFaceHtml(def)}
      </button>`;
    })
    .join('');
  // Scarti derivati: il motore non tiene una pila degli scarti.
  const onBoard = game.cells.filter((c) => c.occupant?.owner === viewPlayer).length;
  const discard = Math.max(0, DECK_SIZE - player.deck.length - n - onBoard);
  return `<div class="hand-zone">
    ${pileHtml('deck', player.deck.length, t('hand.deck'))}
    <div class="hand" style="--n:${Math.max(n, 1)}" aria-label="${esc(t('hand.yourHand'))}">${cards || `<p class="empty-hand">${esc(t('hand.empty'))}</p>`}</div>
    ${pileHtml('discard', discard, t('hand.discard'))}
  </div>`;
}

function landActionsHtml(): string {
  if (!game) return '';
  const player = game.players[game.turn];
  if (game.pendingLand) {
    return `<div class="land-actions pending">
      <span>${esc(t('land.place', { remaining: game.pendingLand.remaining, land: landName(game.pendingLand.type) }))}</span>
      <button type="button" class="ghost small" data-action="cancel-land">${esc(game.pendingLand.placed ? t('land.giveUpRest') : t('common.cancel'))}</button>
    </div>`;
  }
  if (game.landActionUsed) return `<div class="land-actions done"><span>${esc(t('land.used'))}</span></div>`;
  const el = ELEMENT_INFO[player.element];
  const btn = (action: LandAction, label: string) =>
    `<button type="button" data-action="land" data-land="${action}" ${isHumanTurn() ? '' : 'disabled'}>${esc(label)}</button>`;
  return `<div class="land-actions" aria-label="${esc(t('land.actionAria'))}">
    ${btn('due-neutre', t('land.twoNeutral'))}
    ${btn('elementale', `${el.emoji} ${t('land.oneElement', { element: player.element })}`)}
    ${btn('pesca', t('land.draw'))}
    ${btn('faeria', t('land.plusEnergy'))}
  </div>`;
}

function gameHtml(): string {
  const state = game!;
  const viewPlayer = setup.mode === 'ai' ? 0 : state.turn;
  const opponent = 1 - viewPlayer;
  const targets = currentTargets();
  const harvest = harvestAmount(state, state.turn);
  ensureScene();
  const lastLog = state.log[state.log.length - 1];
  return `<main class="shell game-shell">
    <div class="game-top">
      <button type="button" class="back" data-action="quit-game" aria-label="${esc(t('game.quit'))}">←</button>
      ${playerBar(opponent, setup.mode === 'ai' ? 'AI' : t('game.opponent'))}
    </div>
    ${opponentHandHtml(opponent)}
    ${
      boardScene
        ? '<div id="board-slot"></div>'
        : `<p class="status toast">${esc(t('game.boardFallback'))}</p>
           <div class="board" role="grid" aria-label="${esc(t('game.boardAria'))}">${state.cells.map((cell) => cellHtml2d(cell, viewPlayer, targets)).join('')}</div>`
    }
    ${playerBar(viewPlayer, setup.mode === 'ai' ? t('game.you') : t('game.yourTurnLabel'))}
    ${aiThinking ? `<p class="status">${esc(t('game.aiThinking'))}</p>` : ''}
    ${toast ? `<p class="status toast" role="alert">${esc(formatMessage(toast))}</p>` : ''}
    ${detailHtml()}
    ${landActionsHtml()}
    ${handHtml(viewPlayer)}
    <div class="game-actions">
      <button type="button" class="ghost" data-action="rules">📖 ${esc(t('common.rules'))}</button>
      <button type="button" class="ghost" data-action="toggle-log">${esc(showLog ? t('game.hideLog') : t('game.showLog'))}</button>
      <button type="button" class="primary end-turn" data-action="end-turn" ${isHumanTurn() ? '' : 'disabled'}>
        ${esc(t('game.endTurn'))}${harvest ? ` (+${harvest}💎)` : ''}
      </button>
    </div>
    ${showLog ? `<ol class="log">${state.log.slice(-30).map((entry) => `<li>${esc(formatMessage(entry))}</li>`).join('')}</ol>` : `<p class="last-log">${esc(lastLog ? formatMessage(lastLog) : '')}</p>`}
  </main>
  ${tutorialHtml()}
  ${passOverlay ? `<div class="overlay solid"><div class="sheet center">
      <p class="pass-emoji">📱</p><h2>${esc(t('game.passTitle', { player: state.players[state.turn].name }))}</h2>
      <p>${esc(t('game.passBody'))}</p>
      <button type="button" class="primary" data-action="pass-ready">${esc(t('game.passReady', { player: state.players[state.turn].name }))}</button>
    </div></div>` : ''}
  ${state.winner !== null ? `<div class="overlay"><div class="sheet center">
      <p class="pass-emoji">🏆</p><h2>${esc(t('game.winner', { player: state.players[state.winner].name }))}</h2>
      <p>${esc(t('game.finalScore', { player: state.players[0].name, hp: state.players[0].hp, player2: state.players[1].name, hp2: state.players[1].hp, turns: state.turnCount }))}</p>
      <button type="button" class="primary" data-action="rematch">${esc(t('game.rematch'))}</button>
      <button type="button" class="ghost" data-action="nav" data-screen="setup">${esc(t('game.changeSettings'))}</button>
      <button type="button" class="ghost" data-action="nav" data-screen="home">${esc(t('game.mainMenu'))}</button>
    </div></div>` : ''}`;
}

// ---------- rendering principale ----------

/**
 * Evidenziazioni verso la scena 3D (stessa API di sempre): celle legali per
 * la selezione corrente + eventuale cella sotto il dito durante il drag.
 */
function updateSceneHighlights(hoverCell?: { col: number; row: number } | null): void {
  if (!boardScene || !game) return;
  const highlights: SceneHighlight[] = [...currentTargets()].map(([key, kind]) => {
    const [col, row] = key.split(',').map(Number);
    return { col, row, kind };
  });
  if (selection && (selection.kind === 'creature' || selection.kind === 'info')) {
    highlights.push({ col: selection.col, row: selection.row, kind: 'selected' });
  }
  if (hoverCell) highlights.push({ col: hoverCell.col, row: hoverCell.row, kind: 'selected' });
  boardScene.update(game, {
    highlights,
    flipped: setup.mode === '2p' && game.turn === 1,
    animations: settings.animations,
  });
}

function render(): void {
  document.documentElement.classList.toggle('no-motion', !settings.animations);
  const screens: Record<Screen, () => string> = {
    home: homeHtml,
    setup: setupHtml,
    game: gameHtml,
    collection: collectionHtml,
    decks: decksHtml,
    'deck-edit': deckEditHtml,
    stats: statsHtml,
    settings: settingsHtml,
  };
  app.innerHTML = screens[screen]() + (showRules ? rulesHtml() : '') + cardDetailHtml();
  if (screen === 'game' && boardScene && boardHost && game) {
    const slot = app.querySelector('#board-slot');
    if (slot) {
      slot.replaceWith(boardHost);
      boardScene.resize();
      updateSceneHighlights(drag?.active ? drag.hoverCell : null);
    }
  }
  const logEl = app.querySelector('.log');
  if (logEl) logEl.scrollTop = logEl.scrollHeight;
}

// ---------- mano: sollevamento e trascinamento ----------
//
// Interazione ispirata ai giochi di carte digitali: ventaglio in basso,
// carta che si solleva al tocco/hover, trascinamento sulla plancia con
// inclinazione a pendolo. Il tap classico (seleziona, poi tocca la cella)
// resta invariato: il drag parte solo oltre una soglia di movimento.
//
// Celle legali ed evidenziazione: si riusa la selezione esistente
// (selection = carta -> currentTargets() -> updateSceneHighlights()).
// Cella sotto il dito: con la scena 3D il picking esatto è
// boardScene.pickCell (raycasting); con la plancia 2D di riserva si usa
// l'anteprima geometrica pickCellAtPoint. Se il rilascio non gioca la
// carta, la selezione viene ripristinata e la carta torna in mano.

interface DragState {
  uid: number;
  def: CardDef;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  lastX: number;
  lastT: number;
  velX: number; // px/ms, smorzata: guida l'inclinazione a pendolo
  tilt: number;
  active: boolean;
  ghost: HTMLDivElement | null;
  ghostW: number;
  legal: Map<string, TargetKind>;
  noTargetEvent: boolean;
  hoverCell: { col: number; row: number } | null;
  raf: number;
}

let drag: DragState | null = null;
let lastDragEndAt = 0;

const clampNum = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function clearLift(): void {
  app.querySelectorAll('.hand-card.lifted, .hand-card.near-left, .hand-card.near-right').forEach((el) => {
    el.classList.remove('lifted', 'near-left', 'near-right');
  });
}

function setLift(cardEl: HTMLElement): void {
  clearLift();
  cardEl.classList.add('lifted');
  const prev = cardEl.previousElementSibling;
  const next = cardEl.nextElementSibling;
  if (prev?.classList.contains('hand-card')) prev.classList.add('near-left');
  if (next?.classList.contains('hand-card')) next.classList.add('near-right');
}

function boardRect(): DOMRect | null {
  if (boardScene && boardHost) return boardHost.getBoundingClientRect();
  return app.querySelector('.board')?.getBoundingClientRect() ?? null;
}

/**
 * Cella approssimativa sotto un punto schermo. Con la scena 3D rispecchia
 * camera e layout celle di scene3d.ts (FOV 42, polare 0.95, distanza da
 * aspect, azimut 0/PI, centri cella odd-r): se l'utente ha orbitato la
 * camera l'anteprima può scostarsi, ma il rilascio usa il picking esatto.
 */
function pickCellAtPoint(x: number, y: number): { col: number; row: number } | null {
  if (!game) return null;
  const rect = boardRect();
  if (!rect || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  if (boardScene && boardHost) {
    const aspect = rect.width / rect.height;
    const dist = clampNum(Math.max(15.5, 16.8 / aspect), 15.5, 34);
    const polar = 0.95;
    const az = setup.mode === '2p' && game.turn === 1 ? Math.PI : 0;
    const target = [0, 0.15, 0.1];
    const cam = [
      target[0] + dist * Math.sin(polar) * Math.sin(az),
      target[1] + dist * Math.cos(polar),
      target[2] + dist * Math.sin(polar) * Math.cos(az),
    ];
    const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a: number[], b: number[]) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const norm = (a: number[]) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
    const fwd = norm(sub(target, cam));
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const ndcX = ((x - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((y - rect.top) / rect.height) * 2;
    const tanF = Math.tan((42 * Math.PI) / 360);
    const dir = norm([
      fwd[0] + right[0] * ndcX * tanF * aspect + up[0] * ndcY * tanF,
      fwd[1] + right[1] * ndcX * tanF * aspect + up[1] * ndcY * tanF,
      fwd[2] + right[2] * ndcX * tanF * aspect + up[2] * ndcY * tanF,
    ]);
    if (Math.abs(dir[1]) < 1e-6) return null;
    const t = (0.32 - cam[1]) / dir[1]; // piano delle superfici isola
    if (t < 0) return null;
    const px = cam[0] + dir[0] * t;
    const pz = cam[2] + dir[2] * t;
    let best: { col: number; row: number } | null = null;
    let bestD = 1.1;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const cx = Math.sqrt(3) * (col + 0.5 * (row & 1)) - Math.sqrt(3) * 3.25;
        const cz = 1.5 * row - 1.5 * ((ROWS - 1) / 2);
        const d = Math.hypot(px - cx, pz - cz);
        if (d < bestD) {
          bestD = d;
          best = { col, row };
        }
      }
    }
    return best;
  }
  // Plancia 2D di riserva: inverso del layout percentuale di cellHtml2d.
  const viewPlayer = setup.mode === 'ai' ? 0 : game.turn;
  let best: { col: number; row: number } | null = null;
  let bestD = rect.width * 0.1;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const dcol = viewPlayer === 1 ? COLS - 1 - col : col;
      const drow = viewPlayer === 1 ? ROWS - 1 - row : row;
      const cx = rect.left + (((dcol + (drow % 2 === 1 ? 0.5 : 0)) / 7.5) * 100 + 6.67) * (rect.width / 100);
      const cy = rect.top + (drow * 10.714 + 5.9) * (rect.height / 100);
      const d = Math.hypot(x - cx, y - cy);
      if (d < bestD) {
        bestD = d;
        best = { col, row };
      }
    }
  }
  return best;
}

function ghostTransform(d: DragState): string {
  const h = (d.ghostW * 7.2) / 5;
  return `translate3d(${d.x - d.ghostW / 2}px, ${d.y - h * 0.75}px, 0) rotate(${d.tilt}deg)`;
}

function dissolveGhost(ghost: HTMLDivElement, d: DragState): void {
  if (!motionOk()) {
    ghost.remove();
    return;
  }
  const h = (d.ghostW * 7.2) / 5;
  ghost.classList.add('dissolving');
  ghost.style.transform = `translate3d(${d.x - d.ghostW / 2}px, ${d.y - h * 0.75 - 56}px, 0) rotate(0deg) scale(0.5)`;
  window.setTimeout(() => ghost.remove(), 460);
}

/** Carta giocata col tap: clone che si dissolve dalla posizione in mano. */
function spawnPlayGhost(uid: number): void {
  if (!motionOk() || drag?.active) return;
  const el = app.querySelector<HTMLElement>(`.hand-card[data-uid="${uid}"]`);
  if (!el || !game) return;
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  if (!hand) return;
  const rect = el.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost play-ghost';
  ghost.style.width = `${rect.width}px`;
  ghost.innerHTML = cardFaceHtml(CARD_BY_ID[hand.defId]);
  ghost.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
  document.body.appendChild(ghost);
  requestAnimationFrame(() => {
    ghost.classList.add('dissolving');
    ghost.style.transform = `translate3d(${rect.left + rect.width * 0.25}px, ${rect.top - rect.height * 0.55}px, 0) scale(0.5)`;
  });
  window.setTimeout(() => ghost.remove(), 520);
}

function startDrag(d: DragState, cardEl: HTMLElement): void {
  d.active = true;
  const rect = cardEl.getBoundingClientRect();
  d.ghostW = rect.width * 1.14;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.width = `${d.ghostW}px`;
  ghost.innerHTML = cardFaceHtml(d.def);
  document.body.appendChild(ghost);
  d.ghost = ghost;
  ghost.style.transform = ghostTransform(d);
  // Selezione esistente: evidenzia le celle legali sulla scena 3D / 2D.
  // Niente render completo: il layout non deve saltare sotto il dito.
  selection = { kind: 'card', uid: d.uid };
  toast = null;
  app.querySelector('.status.toast')?.remove();
  clearLift();
  cardEl.classList.add('drag-source');
  d.legal = currentTargets();
  if (boardScene) {
    updateSceneHighlights(null);
  } else {
    for (const [key, kind] of d.legal) {
      const [col, row] = key.split(',');
      app
        .querySelector(`.hex[data-col="${col}"][data-row="${row}"]`)
        ?.classList.add('target', `target-${kind}`);
    }
  }
  d.noTargetEvent =
    d.def.type === 'evento' &&
    !['danno', 'cura', 'potenzia', 'rimbalzo'].includes(d.def.effect?.kind ?? '') &&
    !!game &&
    cardPlayable(game, game.turn, d.def);
  sfx('click');
  const tick = () => {
    if (!drag || drag !== d || !d.active) return;
    const targetTilt = motionOk() ? clampNum(d.velX * 15, -15, 15) : 0;
    d.tilt += (targetTilt - d.tilt) * 0.16; // pendolo smorzato
    d.velX *= 0.86;
    if (d.ghost) d.ghost.style.transform = ghostTransform(d);
    d.raf = requestAnimationFrame(tick);
  };
  d.raf = requestAnimationFrame(tick);
}

function updateDragHover(d: DragState): void {
  const cell = boardScene ? boardScene.pickCell(d.x, d.y) : pickCellAtPoint(d.x, d.y);
  const changed = cell?.col !== d.hoverCell?.col || cell?.row !== d.hoverCell?.row;
  d.hoverCell = cell;
  const legalHere = !!cell && d.legal.has(`${cell.col},${cell.row}`);
  d.ghost?.classList.toggle('over-legal', legalHere || (d.noTargetEvent && !!cell));
  d.ghost?.classList.toggle('over-board', !!cell);
  if (!changed) return;
  if (boardScene) {
    updateSceneHighlights(legalHere ? cell : null);
  } else {
    app.querySelectorAll('.hex.drag-hover').forEach((el) => el.classList.remove('drag-hover'));
    if (legalHere && cell) {
      app
        .querySelector(`.hex[data-col="${cell.col}"][data-row="${cell.row}"]`)
        ?.classList.add('drag-hover');
    }
  }
}

function returnGhost(d: DragState): void {
  const ghost = d.ghost;
  const finish = () => {
    ghost?.remove();
    if (drag === d) drag = null;
    render();
  };
  if (!ghost || !motionOk()) {
    finish();
    return;
  }
  const source = app.querySelector<HTMLElement>(`.hand-card[data-uid="${d.uid}"]`);
  const rect = source?.getBoundingClientRect();
  const rot = source ? getComputedStyle(source).getPropertyValue('--rot') : '0deg';
  ghost.classList.add('returning');
  if (rect) {
    const h = (d.ghostW * 7.2) / 5;
    ghost.style.transform = `translate3d(${rect.left + rect.width / 2 - d.ghostW / 2}px, ${rect.top + rect.height / 2 - h / 2}px, 0) rotate(${rot}) scale(${rect.width / d.ghostW})`;
  }
  window.setTimeout(finish, 400);
}

function endDrag(d: DragState, dropped: boolean): void {
  clearLift();
  if (!d.active) {
    if (drag === d) drag = null;
    return; // tap: gestito dal click esistente
  }
  cancelAnimationFrame(d.raf);
  lastDragEndAt = Date.now();
  const ghost = d.ghost!;
  let played = false;
  if (dropped && game && isHumanTurn()) {
    const rect = boardRect();
    const overBoard =
      !!rect && d.x >= rect.left && d.x <= rect.right && d.y >= rect.top && d.y <= rect.bottom;
    if (d.noTargetEvent && overBoard) {
      dissolveGhost(ghost, d);
      selection = null;
      drag = null;
      act(() => playCard(game!, d.uid), 'danno');
      played = true;
    } else if (d.legal.size > 0 && boardScene && overBoard) {
      // Picking esatto della scena (raycasting): gioca solo su cella legale.
      const cell = boardScene.pickCell(d.x, d.y);
      if (cell && d.legal.has(`${cell.col},${cell.row}`)) {
        dissolveGhost(ghost, d);
        selection = null;
        drag = null;
        act(
          () => playCard(game!, d.uid, cell),
          d.def.type === 'evento' ? 'danno' : 'evocazione',
        );
        played = true;
      } else {
        selection = { kind: 'card', uid: d.uid };
        render();
      }
    } else if (d.legal.size > 0 && !boardScene) {
      const cell = pickCellAtPoint(d.x, d.y);
      if (cell && d.legal.has(`${cell.col},${cell.row}`)) {
        dissolveGhost(ghost, d);
        selection = null;
        drag = null;
        act(
          () => playCard(game!, d.uid, cell),
          d.def.type === 'evento' ? 'danno' : 'evocazione',
        );
        played = true;
      }
    }
  }
  if (!played) returnGhost(d);
}

app.addEventListener('pointerdown', (event) => {
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (!cardEl || drag || !game || !isHumanTurn()) return;
  if ((cardEl as HTMLButtonElement).disabled) return;
  const uid = Number(cardEl.dataset.uid);
  const hand = game.players[game.turn].hand.find((h) => h.uid === uid);
  if (!hand) return;
  drag = {
    uid,
    def: CARD_BY_ID[hand.defId],
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    lastX: event.clientX,
    lastT: performance.now(),
    velX: 0,
    tilt: 0,
    active: false,
    ghost: null,
    ghostW: 0,
    legal: new Map(),
    noTargetEvent: false,
    hoverCell: null,
    raf: 0,
  };
  setLift(cardEl);
});

window.addEventListener('pointermove', (event) => {
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const now = performance.now();
  const dt = Math.max(1, now - d.lastT);
  d.velX = d.velX * 0.6 + ((event.clientX - d.lastX) / dt) * 0.4;
  d.lastX = event.clientX;
  d.lastT = now;
  d.x = event.clientX;
  d.y = event.clientY;
  if (!d.active) {
    if (Math.hypot(d.x - d.startX, d.y - d.startY) < 12) return;
    if (!game || game.pendingLand || !isHumanTurn()) return;
    const cardEl = app.querySelector<HTMLElement>(`.hand-card[data-uid="${d.uid}"]`);
    if (!cardEl) return;
    startDrag(d, cardEl);
  }
  updateDragHover(d);
});

window.addEventListener('pointerup', (event) => {
  if (drag && event.pointerId === drag.pointerId) endDrag(drag, true);
});
window.addEventListener('pointercancel', (event) => {
  if (drag && event.pointerId === drag.pointerId) endDrag(drag, false);
});

// Sollevamento con mouse/tastiera (il tocco lo gestisce pointerdown).
app.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse' || drag?.active) return;
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl && !(cardEl as HTMLButtonElement).disabled) setLift(cardEl);
});
app.addEventListener('pointerout', (event) => {
  if (event.pointerType !== 'mouse' || drag) return;
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl && !cardEl.contains(event.relatedTarget as Node)) clearLift();
});
app.addEventListener('focusin', (event) => {
  const cardEl = (event.target as HTMLElement).closest<HTMLElement>('.hand-card');
  if (cardEl) setLift(cardEl);
});
app.addEventListener('focusout', () => {
  if (!drag) clearLift();
});
app.addEventListener('dragstart', (event) => {
  if ((event.target as HTMLElement).closest('.hand-card')) event.preventDefault();
});

// ---------- eventi ----------

app.addEventListener('input', (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === 'name-0') setup.names[0] = target.value;
  else if (target.id === 'name-1') setup.names[1] = target.value;
  else if (target.id === 'collection-query') {
    collection.query = target.value;
    const pos = target.selectionStart;
    render();
    const input = app.querySelector<HTMLInputElement>('#collection-query');
    if (input) {
      input.focus();
      input.setSelectionRange(pos, pos);
    }
  } else if (target.id === 'edit-name' && editing) editing.name = target.value;
  else if (target.id === 'deck-code') deckCodeText = target.value;
});

app.addEventListener('change', (event) => {
  const target = event.target as HTMLSelectElement | HTMLInputElement;
  if (target instanceof HTMLSelectElement && target.dataset.deckSelect !== undefined) {
    setup.deckIds[Number(target.dataset.deckSelect)] = target.value;
    render();
  } else if (target.id === 'collection-cost') {
    collection.maxCost = Number((target as HTMLSelectElement).value);
    render();
  } else if (target.id === 'collection-sort') {
    collection.sort = (target as HTMLSelectElement).value as typeof collection.sort;
    render();
  } else if (target instanceof HTMLInputElement && target.dataset.setting === 'music') {
    setMusicOn(target.checked, settings.audio);
    render();
  } else if (target instanceof HTMLInputElement && target.dataset.setting) {
    const key = target.dataset.setting as 'animations' | 'audio';
    settings = saveSettings({ [key]: target.checked });
    if (key === 'audio') syncMusic(settings.audio);
    render();
  }
});

app.addEventListener('click', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el) return;
  // Il click che segue un drag concluso non deve (de)selezionare la carta.
  if (el.dataset.action === 'card' && Date.now() - lastDragEndAt < 350) return;
  const action = el.dataset.action;
  if (action !== 'cell') sfx('click');
  switch (action) {
    case 'lang':
      // setLang salva la scelta e notifica: onLangChange ri-renderizza.
      setLang(el.dataset.lang as Lang);
      settings = loadSettings();
      render();
      break;
    case 'nav': {
      screen = el.dataset.screen as Screen;
      if (el.dataset.mode) setup.mode = el.dataset.mode as Mode;
      toast = null;
      if (screen !== 'game') tutorialStep = -1;
      render();
      break;
    }
    case 'quit-game':
      screen = 'home';
      game = null;
      tutorialStep = -1;
      render();
      break;
    case 'mode':
      setup.mode = el.dataset.mode as Mode;
      render();
      break;
    case 'difficulty':
      setup.difficulty = el.dataset.difficulty as Difficulty;
      render();
      break;
    case 'start':
    case 'rematch':
      startGame();
      break;
    case 'rules':
      showRules = true;
      render();
      break;
    case 'close-rules':
      showRules = false;
      render();
      break;
    case 'card-detail':
      cardDetailId = el.dataset.card ?? null;
      render();
      break;
    case 'close-card':
      cardDetailId = null;
      render();
      break;
    case 'filter': {
      if (el.dataset.element) collection.element = el.dataset.element as typeof collection.element;
      if (el.dataset.type) collection.type = el.dataset.type as typeof collection.type;
      if (el.dataset.special) collection.special = el.dataset.special as typeof collection.special;
      if (el.dataset.deckSpecial) deckPoolSpecial = el.dataset.deckSpecial as typeof deckPoolSpecial;
      render();
      break;
    }
    case 'deck-new':
      editing = { id: newDeckId(), name: t('decks.newDeckName'), element: 'fuoco', cards: [], updatedAt: Date.now() };
      deckCodeText = '';
      toast = null;
      screen = 'deck-edit';
      render();
      break;
    case 'deck-edit': {
      const found = loadDecks().find((d) => d.id === el.dataset.deck);
      if (found) {
        editing = { ...found, cards: [...found.cards] };
        deckCodeText = '';
        toast = null;
        screen = 'deck-edit';
        render();
      }
      break;
    }
    case 'deck-duplicate': {
      const source = deckById(el.dataset.deck!);
      editing = {
        id: newDeckId(),
        name: t('decks.copyName', { name: source.name }),
        element: source.element,
        cards: [...source.cards],
        updatedAt: Date.now(),
      };
      deckCodeText = '';
      toast = null;
      screen = 'deck-edit';
      render();
      break;
    }
    case 'deck-delete':
      deleteDeck(el.dataset.deck!);
      render();
      break;
    case 'edit-element':
      if (editing) {
        editing.element = el.dataset.element as Element;
        editing.cards = editing.cards.filter((id) => {
          const def = CARD_BY_ID[id];
          return def && (def.element === 'neutra' || def.element === editing!.element);
        });
        render();
      }
      break;
    case 'deck-add':
      if (editing && editing.cards.length < DECK_SIZE) {
        editing.cards.push(el.dataset.card!);
        render();
      }
      break;
    case 'deck-remove':
      if (editing) {
        const idx = editing.cards.lastIndexOf(el.dataset.card!);
        if (idx >= 0) editing.cards.splice(idx, 1);
        render();
      }
      break;
    case 'deck-save':
      if (editing) {
        const validation = validateDeck(editing);
        if (!validation.ok) {
          toast = { key: 'decks.invalidToast', params: { error: validation.errors[0] } };
          sfx('errore');
        } else {
          editing.name = editing.name.trim() || t('decks.unnamed');
          editing.updatedAt = Date.now();
          upsertDeck(editing);
          toast = null;
          screen = 'decks';
        }
        render();
      }
      break;
    case 'deck-export':
      if (editing) {
        deckCodeText = exportDeckCode(editing);
        if (navigator.clipboard) void navigator.clipboard.writeText(deckCodeText).catch(() => undefined);
        toast = { key: 'decks.exportReady' };
        render();
        app.querySelector<HTMLTextAreaElement>('#deck-code-out')?.select();
      }
      break;
    case 'deck-import': {
      const code = app.querySelector<HTMLTextAreaElement>('#deck-code')?.value ?? deckCodeText;
      try {
        const imported = importDeckCode(code.trim());
        imported.updatedAt = Date.now();
        upsertDeck(imported);
        deckCodeText = '';
        toast = null;
      } catch (err) {
        toast =
          err instanceof LocalizedError
            ? { key: err.key, params: err.params, details: err.details }
            : { key: 'decks.invalidCode' };
        sfx('errore');
      }
      render();
      break;
    }
    case 'quality':
      settings = saveSettings({ quality: el.dataset.quality as Settings['quality'] });
      boardScene?.setQuality(settings.quality);
      render();
      break;
    case 'tutorial-reset':
      settings = saveSettings({ tutorialDone: false });
      toast = { key: 'settings.tutorialReactivated' };
      render();
      break;
    case 'tutorial-start':
      showRules = false;
      settings = saveSettings({ tutorialDone: false });
      if (screen === 'game') tutorialStep = 0;
      else toast = { key: 'settings.tutorialNextMatch' };
      render();
      break;
    case 'tutorial-next':
      tutorialStep += 1;
      if (tutorialStep >= TUTORIAL_STEPS.length) {
        tutorialStep = -1;
        settings = saveSettings({ tutorialDone: true });
      }
      render();
      break;
    case 'tutorial-skip':
      tutorialStep = -1;
      settings = saveSettings({ tutorialDone: true });
      render();
      break;
    case 'toggle-log':
      showLog = !showLog;
      render();
      break;
    case 'pass-ready':
      passOverlay = false;
      render();
      break;
    case 'cell':
      onCellClick(Number(el.dataset.col), Number(el.dataset.row));
      break;
    case 'card': {
      if (!isHumanTurn()) break;
      const uid = Number(el.dataset.uid);
      selection = selection?.kind === 'card' && selection.uid === uid ? null : { kind: 'card', uid };
      toast = null;
      render();
      break;
    }
    case 'deselect':
      selection = null;
      render();
      break;
    case 'play-event':
      if (selection?.kind === 'card') {
        const uid = selection.uid;
        spawnPlayGhost(uid);
        selection = null;
        act(() => playCard(game!, uid), 'danno');
      }
      break;
    case 'land':
      selection = null;
      confirmEnd = false;
      act(() => chooseLandAction(game!, el.dataset.land as LandAction));
      break;
    case 'cancel-land':
      act(() => cancelPendingLand(game!));
      break;
    case 'end-turn':
      doEndTurn();
      break;
  }
});

// Lingua: default inglese, scelta salvata ricordata alla riapertura;
// al cambio lingua la UI si ri-renderizza senza ricaricare.
initI18n();
settings = loadSettings();
onLangChange(() => render());

// Musica: parte solo dopo la prima interazione dell'utente (policy autoplay).
const startMusicOnGesture = (): void => syncMusic(settings.audio);
window.addEventListener('pointerdown', startMusicOnGesture, { once: true });
window.addEventListener('keydown', startMusicOnGesture, { once: true });

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

render();
