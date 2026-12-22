// Internationalization of Terre Vive: English (default) and Italian.
//
// Architecture:
// - All user-visible text lives here, in keyed dictionaries.
//   `en` is the source of truth: the MsgKey type derives from its keys, and the
//   `it` dictionary must cover all of them (compile-time check).
// - t(key, params) interpolates the {name} placeholders. Some parameters are
//   special and are localized at render time: `card`/`card2` hold card ids,
//   `element`/`element2` element ids, `land` a land type.
//   So the engine and validation emit {key, params} messages without knowing
//   the language, and the log is re-localized when the language changes.
// - Card names and texts: a dictionary keyed by card id (ids do not change, so
//   saved decks and import/export codes stay valid).
// - The current language is reactive: setLang() saves the choice in the settings
//   (localStorage), updates <html lang> and notifies the listeners, which
//   re-render without reloading the page.
// - To add a language: a new Record<MsgKey, string> dictionary,
//   a new entry in CARD_TEXT and in LANGS.
import { loadSettings, saveSettings } from './storage';
import type { CardElement, Element, Keyword } from './model/cards';
import { LocalizedError, type Message } from './model/messages';

export { LocalizedError, type Message };

export type Lang = 'en' | 'it';
export const LANGS: Lang[] = ['en', 'it'];
export const DEFAULT_LANG: Lang = 'en';

// ---------- English dictionary (source of truth for the keys) ----------

const en = {
  'meta.description':
    'Terre Vive: a card game on 3D hexagonal islets, fully local. Build the board, create your decks and play against the AI or with a friend on the same phone.',

  'common.back': 'Back',
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.rules': 'Rules',
  'common.settings': 'Settings',
  'common.language': 'Language',
  'common.invalidAction': 'Invalid action.',
  'common.elixir': 'Elixir',
  'common.cards': '{count} cards',

  'home.tagline':
    'Raise islands from the sea, summon your creatures and bring down the enemy god.',
  'home.free': 'Free, in your browser, no account.',
  'home.cardsTitle': '{count} cards, all yours',
  'home.cardsText': 'Fire, Water, Nature and Desert. Every card is unlocked from the first match: pick an element and build your deck.',
  'home.playVsAi': "Play against the AI",
  'home.twoPlayers': '2 players',
  'home.collection': 'Collection',
  'home.myDecks': 'My decks',
  'home.customCount': '{count} custom',
  'home.statistics': 'Statistics',
  'home.matchesCount': '{count} matches',
  'home.privacy':
    'Everything stays local: no account, no tracking. Your decks and statistics remain on this device.',

  'setup.vsAi': 'Against the AI',
  'setup.twoPlayers': '2 players',
  'setup.mode': 'Mode',
  'setup.you': 'You',
  'setup.player1': 'Player 1',
  'setup.player2': 'Player 2',
  'setup.theAi': 'The AI',
  'setup.name': 'Name',
  'setup.deck': 'Deck',
  'setup.aiDifficulty': 'AI difficulty',
  'setup.startMatch': 'Start the match',
  'setup.manageDecks': 'Manage decks',
  'difficulty.easy': 'Easy',
  'difficulty.normal': 'Normal',
  'difficulty.hard': 'Hard',

  'home.online': 'Online',
  'online.title': 'Online friendly match',
  'online.intro':
    'Play a friend over the internet, peer to peer: no account, no server, no ranking. One of you hosts the match in their browser.',
  'online.nickname': 'Nickname',
  'online.yourDeck': 'Your deck',
  'online.createRoom': '🏝️ Create invite room',
  'online.joinRoom': 'Join with a code',
  'online.roomCode': 'Room code',
  'online.join': 'Join',
  'online.lobby': '🌐 Public lobby',
  'online.lobbyIntro':
    'See who is around and challenge them, or tap Quick match. Presence is ephemeral: close the page and you disappear.',
  'online.quickMatch': '⚡ Quick match',
  'online.stopLooking': 'Stop looking',
  'online.looking': 'Looking for an opponent…',
  'online.playersOnline': '{count} player(s) in the lobby',
  'online.nobody': 'Nobody here yet. Create an invite room and share the link, or wait a bit.',
  'online.challenge': 'Challenge',
  'online.block': 'Block',
  'online.challengeFrom': '{player} ({element}) challenges you!',
  'online.accept': 'Accept',
  'online.decline': 'Decline',
  'online.challengeSent': 'Challenge sent to {player}…',
  'online.challengeDeclined': '{player} declined the challenge.',
  'online.challengeCooldown': 'Wait a few seconds between challenges.',
  'online.waitingGuest': 'Waiting for your friend to join…',
  'online.shareLink': 'Share this link or the code:',
  'online.copyLink': 'Copy link',
  'online.linkCopied': 'Link copied!',
  'online.connecting': 'Connecting…',
  'online.connectedTo': 'Connected to {player}.',
  'online.invalidCode': 'That room code does not look right (6 letters/numbers).',
  'online.versionMismatch':
    'Version mismatch: you and your opponent are running different versions of the game. Both reload the page and try again.',
  'online.invalidDeck': 'The opponent deck is not valid, the match cannot start.',
  'online.roomFull': 'That room already has two players.',
  'online.hostLeft': 'The host left: the match is over.',
  'online.guestLeft': 'Your opponent disconnected. They can rejoin with the same code.',
  'online.guestReconnected': '{player} reconnected.',
  'online.connectionError':
    'Connection problem. Check your network; some strict Wi-Fi or mobile networks block direct connections.',
  'online.opponentTurn': '⏳ {player} is playing…',
  'online.yourTurn': 'Your turn',
  'online.leaveMatch': 'Leave match',
  'online.rematchVote': 'Rematch',
  'online.rematchWaiting': 'Rematch requested, waiting for {player}…',
  'online.rematchFrom': '{player} wants a rematch!',
  'online.backToLobby': 'Back to lobby',
  'online.statusIdle': 'in lobby',
  'online.statusLooking': 'looking for a match',
  'online.statusBusy': 'in a match',
  'online.hostNote': 'You host this match: keep this tab open.',

  'element.fuoco': 'Fire',
  'element.acqua': 'Water',
  'element.natura': 'Nature',
  'element.deserto': 'Desert',
  'element.neutra': 'Neutral',
  'elementStyle.fuoco': 'Aggressive: direct damage and fast creatures.',
  'elementStyle.acqua': 'Control: flying, healing and extra cards.',
  'elementStyle.natura': 'Big creatures, taunt and buffs.',
  'elementStyle.deserto': 'Fast: immediate attacks, shields and ranged creatures.',
  // Adjective for the land type: "X land" (Italian: "terra X").
  'land.neutra': 'neutral',
  'land.fuoco': 'Fire',
  'land.acqua': 'Water',
  'land.natura': 'Nature',
  'land.deserto': 'Desert',

  'type.creature': 'Creature',
  'type.event': 'Event',
  'type.structure': 'Structure',
  'typePlural.creature': 'Creatures',
  'typePlural.event': 'Events',
  'typePlural.structure': 'Structures',

  'keyword.haste.name': 'Haste',
  'keyword.haste.desc': 'can move and attack right away.',
  'keyword.flying.name': 'Flying',
  'keyword.flying.desc': 'can also move onto tiles without land.',
  'keyword.taunt.name': 'Taunt',
  'keyword.taunt.desc': 'adjacent enemies can only attack this creature.',
  'keyword.ranged.name': 'Ranged',
  'keyword.ranged.desc':
    'attacks up to 3 hexes away; only takes retaliation damage when adjacent.',
  'keyword.charge.name': 'Swift',
  'keyword.charge.desc': 'can move twice per turn.',
  'keyword.shield.name': 'Shield',
  'keyword.shield.desc': 'prevents the first damage it would take.',
  'keyword.structure.name': 'Structure',
  'keyword.structure.desc': 'cannot move or attack.',
  'keyword.last-breath.name': 'Last Breath',
  'keyword.last-breath.desc': 'triggers an effect when the creature dies.',
  'keyword.wellspring.name': 'Wellspring',
  'keyword.wellspring.desc': 'triggers an effect whenever it collects elixir from a well.',
  'keyword.raise.name': 'Raise',
  'keyword.raise.desc': 'creates lands of yours on free sea tiles.',
  'keyword.push.name': 'Push',
  'keyword.push.desc': 'moves an enemy creature 1 hex away from your god; with no room, it takes 2 damage.',
  'keyword.legendary.name': 'Legendary',
  'keyword.legendary.desc': 'at most 1 copy in a deck.',

  'card.eventPlaque': 'Event',
  'card.structureTitle': 'Structure: cannot move or attack',
  'card.attackTitle': 'Attack {atk}',
  'card.healthTitle': 'Health {hp}',
  'card.costTitle': 'Elixir cost: {cost}',
  'card.reqTitle': 'Requires {req} {element} land(s)',
  'card.noReqTitle': '{element} card: no land required',
  'card.copiesTitle': 'Copies in the deck',
  'card.legendaryTitle': 'Legendary: at most 1 copy in a deck',
  'card.detailAria': 'Card details',

  'collection.title': 'Collection',
  'collection.shownOfTotal': '{shown}/{total} cards',
  'collection.searchPlaceholder': '🔎 Search name or text…',
  'collection.allElements': 'All',
  'collection.neutralPlural': 'Neutral',
  'collection.allTypes': 'All types',
  'collection.maxCost': 'Max cost',
  'collection.anyCost': 'any',
  'collection.sort': 'Sort',
  'sort.cost': 'cost',
  'sort.name': 'name',
  'sort.attack': 'attack',
  'sort.health': 'health',
  'collection.noCards': 'No cards match these filters.',
  'collection.legendaryOnly': 'Legendary',
  'collection.glossaryTitle': 'Keyword glossary',

  'decks.title': 'My decks',
  'decks.new': '＋ New deck',
  'decks.custom': 'Custom',
  'decks.presets': 'Prebuilt',
  'decks.noCustom': 'No custom decks yet: create one or duplicate a prebuilt deck.',
  'decks.importTitle': 'Import from code',
  'decks.importPlaceholder': 'Paste a TV1.… deck code here',
  'decks.import': 'Import deck',
  'decks.duplicate': 'Duplicate',
  'decks.edit': 'Edit',
  'decks.delete': 'Delete',
  'decks.rowMeta': '{element} · {count}/{size} cards · average cost {avg}',
  'decks.rowInvalid': ' · ⚠️ invalid',
  'decks.newDeckName': 'New deck',
  'decks.copyName': '{name} (copy)',
  'decks.unnamed': 'Unnamed deck',
  'decks.strategy': 'Strategy:',
  'preset-fuoco.name': 'Burning Assault',
  'preset-fuoco.about':
    'Cheap attackers and damage straight to the god: it wants to win before the enemy settles.',
  'preset-fuoco.plan':
    'Raise Fire lands early and advance with the Lava Miners. Trade the Salamanders gladly: dying, they hurt every enemy creature. Shoot from afar with Dragonets and Pyromancers, and keep the Eruptions for the last points of the god.',
  'preset-fuoco-2.name': 'Heart of the Volcano',
  'preset-fuoco-2.about':
    'Clears the board with spells, then lands Golems and Phoenixes.',
  'preset-fuoco-2.plan':
    'In the first turns hold the way with the Guardians and remove threats with your events. Save the Shower of Sparks for when the enemy has at least three creatures. With two or more creatures on the board, the Blazing Forge makes every attack heavier.',
  'preset-acqua.name': 'Rising Tide',
  'preset-acqua.about':
    'Mobile creatures that live off the crystal wells and grow turn after turn.',
  'preset-acqua.plan':
    'Send Undines and Frogs next to the wells at once: you gain elixir, and the Frogs grow at every harvest. Use the Serpents, which move twice, to slip past the defenders, while the Turtles hold the centre.',
  'preset-acqua-2.name': 'Deep Waters',
  'preset-acqua-2.about':
    'A wall of sturdy creatures and healing that holds on until the giants arrive.',
  'preset-acqua-2.plan':
    'Play the Moon Fountain as soon as you can: it gives elixir and healing every turn. Block the way to your god with creatures that have Taunt, and send the costliest enemy back to hand with the Surge. Then close with Leviathans and Kraken. Do not draw more than you need: an empty deck hurts your god.',
  'preset-natura.name': 'Wild Pack',
  'preset-natura.about':
    'Many solid creatures that make each other stronger and run at the enemy.',
  'preset-natura.plan':
    'Fill the board with Cubs and Badgers, then play the Alpha Wolf: it strengthens all the others, so the more you have, the better. Boars and Stags move twice and reach the god first. Keep the Roots for whoever blocks the way.',
  'preset-natura-2.name': 'Ancient Forest',
  'preset-natura-2.about':
    'Grows its lands calmly and buries the enemy under huge creatures.',
  'preset-natura-2.plan':
    'Create Nature lands early, with the Sprouting too: the big creatures need two or three. Dryads and Badgers buy you time, the Ancient Trees shield the others. Leave two free Nature lands next to where you summon the Mother of the Forest, so that both cubs arrive.',
  'preset-deserto.name': 'Desert Raid',
  'preset-deserto.about':
    'Pure speed: creatures that attack the turn they arrive or move twice.',
  'preset-deserto.plan':
    'Extend your lands towards the enemy god right away, with a Desert one near the front: Scorpions and Jackals summoned there strike at once. Push the defenders away with Sand Worms and Rams, and attack the god whenever you can instead of chasing every creature.',
  'preset-deserto-2.name': 'Obelisk Siege',
  'preset-deserto-2.about':
    'Presses from a distance: archers and Obelisks wear the god down every turn.',
  'preset-deserto-2.plan':
    'Get two Desert lands and place an Obelisk early, far from the enemy: it deals 1 damage to the god every turn wherever it stands. Put a Guardian in front and shoot from behind it with Nomads and Archers. Keep the Mirage to save the creature that matters most.',
  'decks.importedName': 'Imported deck',
  'decks.invalidToast': 'Invalid deck: {error}',
  'decks.exportReady': 'Code ready: copy it and share it.',
  'decks.invalidCode': 'Invalid deck code.',

  'deckEdit.title': 'Edit deck',
  'deckEdit.name': 'Name',
  'deckEdit.element': 'Element',
  'deckEdit.costCurve': 'Cost curve',
  'deckEdit.summary': 'Average cost {avg} · Creatures {creatures} · Events {events} · Structures {structures}',
  'deckEdit.valid': '✅ Deck is valid and ready to play.',
  'deckEdit.save': '💾 Save deck',
  'deckEdit.export': '📋 Export code',
  'deckEdit.available': 'Available cards',
  'deckEdit.availableHint': '(tap ＋/−, max {max} copies)',
  'deckEdit.removeCard': 'Remove {card}',
  'deckEdit.addCard': 'Add {card}',

  'stats.title': 'Statistics',
  'stats.matches': 'matches',
  'stats.winsVsAi': 'wins vs AI',
  'stats.lossesVsAi': 'losses vs AI',
  'stats.winRateVsAi': 'win rate vs AI',
  'stats.byElement': 'By element',
  'stats.winsOf': '{won}/{played} wins',
  'stats.recent': 'Recent matches',
  'stats.vsAi': 'vs AI',
  'stats.twoPlayers': '2 players',
  'stats.turns': '{turns} turns',
  'stats.none': 'No completed matches yet.',

  'settings.title': 'Settings',
  'settings.languageHint': 'Interface and card language.',
  'game.recenter': 'Recentre the board',
  'settings.quality': '3D graphics quality',
  'quality.bassa': 'Low',
  'quality.media': 'Medium',
  'quality.alta': 'High',
  'settings.qualityHint': 'Low is recommended on older phones: no shadows, fewer details.',
  'settings.animations': 'Animations',
  'settings.animationsHint': 'Movement, summons and effects on the 3D board.',
  'settings.sound': 'Sound effects',
  'settings.music': 'Background music',
  'settings.musicHint': 'Five little tunes in random order; stops with the master mute.',
  'collection.expansion': 'Expansion',
  'collection.allCards': 'All cards',
  'settings.soundHint': 'Sounds generated by your device, no files downloaded.',
  'settings.tutorialAgain': 'Replay the tutorial in the next match',
  'settings.tutorialReactivated': 'Tutorial reactivated for the next match.',
  'settings.tutorialNextMatch': 'The tutorial will start in your next match.',

  'rules.aria': 'Rules',
  'rules.title': 'How to play',
  'rules.objective': '<strong>Goal:</strong> reduce the enemy god’s health (20) to 0.',
  'rules.turn':
    '<strong>Each turn</strong> you gain +3 elixir 💎 and draw 1 card. Then, once per turn, choose a <strong>land action</strong>: create 2 neutral lands, 1 land of your element, draw 1 card, or gain +1 elixir. Lands rise on empty tiles adjacent to one of your lands or your god: you build the board.',
  'rules.cards':
    '<strong>Cards:</strong> creatures and structures are summoned by paying elixir onto one of your free lands. Cards of an element need a <strong>land of that element</strong>, and some require you to own several; neutral cards go on any land of yours. Events take effect immediately.',
  'rules.creatures':
    '<strong>Creatures:</strong> each turn, each creature can move 1 hex onto a free land and attack once (in any order), but not on the turn it is summoned, unless it has Haste. Combat damage is mutual and simultaneous. A creature adjacent to the enemy god can attack it.',
  'rules.wells':
    '<strong>Wells 💎:</strong> each well holds a charge of elixir and refills at the start of every turn. The moment one of your creatures is adjacent to a <strong>charged</strong> well on your turn — already there at turn start, moved or summoned there — you immediately collect +1 elixir (spendable right away) and the well empties. At most 1 elixir per well per turn, however many creatures are adjacent.',
  'rules.decks':
    '<strong>Decks:</strong> {size} cards, at most {max} copies of each card (Legendary cards: at most 1 copy), only neutral cards and cards of one element. You can build your own in the Decks section.',
  'rules.keywords': 'Keywords',
  'rules.handFatigue':
    'Maximum hand size is 8 cards. If your deck runs out, each failed draw deals increasing damage to your god (fatigue).',
  'rules.controls':
    '<strong>Controls:</strong> drag the board to move it; mouse wheel or two-finger pinch to zoom; right-drag or twist two fingers to rotate. Keyboard: <strong>1–8</strong> select a hand card, <strong>E</strong> ends the turn, <strong>arrows</strong> move the view, <strong>Z / X</strong> rotate it, <strong>Esc</strong> cancels the selection. During the AI’s turn: <strong>Space</strong> next move, <strong>Esc</strong> skips the turn.',
  'rules.reviewTutorial': 'Replay the tutorial',
  'rules.gotIt': 'Got it',

  'tutorial.aria': 'Tutorial',
  'tutorial.step': 'Tutorial {step}/{total}',
  'tutorial.skip': 'Skip',
  'tutorial.next': 'Next',
  'tutorial.start': 'Start!',
  'tutorial.step1':
    'Welcome to Terre Vive! Your god is at the bottom (❤️ 20), the enemy god at the top. Reduce the enemy god’s health to 0 to win.',
  'tutorial.step2':
    'Each turn you gain +3 elixir 💎 and draw a card. First, use the land action to raise new islets from the sea, starting from your god.',
  'tutorial.step3':
    'Summon creatures onto your lands by paying elixir. Cards of an element go only on lands of that element, neutral ones on any land. The lands you must own are carved on the sides of the card frame.',
  'tutorial.step4':
    'Tap one of your creatures to move it (blue tiles) or attack (red tiles). Combat damage is mutual!',
  'tutorial.step5':
    'Move creatures next to the crystal wells 💎: you collect their elixir immediately (+1 elixir per charged well, spendable right away; wells refill at the start of every turn). Then cross the board and attack the enemy god. Have a great match!',

  'game.quit': 'Leave the match',
  'game.opponent': 'opponent',
  'game.you': 'you',
  'game.yourTurnLabel': 'to move',
  'game.aiThinking': '🤖 The AI is playing…',
  'game.boardFallback': '3D graphics unavailable on this device: 2D board.',
  'game.boardAria': 'Board',
  'game.hideLog': 'Hide history',
  'game.showLog': '📜 History',
  'history.title': 'Match history',
  'history.turn': 'Turn {turn} · {player}',
  'replay.aria': 'Opponent’s move',
  'replay.counter': 'Move {step} of {total}',
  'replay.opening': 'The AI’s turn begins',
  'replay.back': 'Back',
  'replay.next': 'Next',
  'replay.finish': 'My turn',
  'replay.result': 'See the result',
  'replay.skipTurn': 'Skip turn',
  'replay.skipMatch': 'Skip for the whole match',
  'replay.hint': 'Tap the board or press Space to go on. Bring this view back with 🎬.',
  'replay.on': 'AI moves one by one: on',
  'replay.off': 'AI moves one by one: off',
  'game.endTurn': 'End turn',
  'game.confirmEndTurn': 'You have not used your land action. Tap “End turn” again to pass anyway.',
  'game.passTitle': 'Pass the phone to {player}',
  'game.passBody': 'The other player’s hand stays hidden.',
  'game.passReady': 'I am {player}, play',
  'game.winner': '{player} wins!',
  'game.finalScore': '{player} ❤️{hp} · {player2} ❤️{hp2} · {turns} turns',
  'game.rematch': 'Rematch',
  'game.changeSettings': 'Change settings',
  'game.mainMenu': 'Main menu',
  'game.godHealth': 'God health',
  'game.elixirAria': 'Elixir {elixir}',
  'game.opponentHandAria': 'Cards in the opponent’s hand: {count}',
  'game.noCards': 'no cards',
  'game.cellAria': 'Tile {col},{row}',

  'detail.needElixir': 'You need {cost} elixir.',
  'detail.needLands': 'You need {req} {element} land(s).',
  'detail.noFreeLand': 'No free land of yours to summon onto.',
  'detail.noFreeElementLand': 'You have no free {element} land to summon it onto.',
  'detail.noTarget': 'There is no valid target now.',
  'detail.tapLand': 'Tap one of your highlighted lands to summon.',
  'detail.tapTarget': 'Tap a highlighted target.',
  'detail.play': 'Play',
  'detail.godOf': '👑 {player}’s god',
  'detail.godBody': '❤️ {hp} · 💎 {elixir}. Attack it with an adjacent creature.',
  'detail.wellTitle': '💎 Crystal well',
  'detail.wellBody':
    'Each well holds a charge of elixir and refills at the start of every turn. As soon as one of your creatures is adjacent to a charged well on your turn, you immediately collect +1 elixir and the well empties. At most 1 elixir per well per turn.',
  'detail.wellCharged': 'Charged with elixir.',
  'detail.wellDischarged': 'Empty: it refills at the start of the next turn.',

  'hand.deck': 'Deck',
  'hand.discard': 'Discard',
  'hand.pileAria': '{label}: {count} cards',
  'hand.yourHand': 'Your hand',
  'hand.empty': 'No cards in hand.',

  'land.place': '🏝️ Place {remaining} {land} land(s) on the highlighted tiles.',
  'land.giveUpRest': 'Give up the rest',
  'land.used': '✓ Land action used.',
  'land.twoNeutral': '🏝️ 2 neutral lands',
  'land.oneElement': '1 {element} land',
  'land.draw': '🃏 Draw',
  'land.plusElixir': '💎 +1 elixir',
  'land.actionAria': 'Land action',

  // Match log (engine).
  'log.gameStarted': 'Match started: {player} against {player2}.',
  'log.fatigue': '{player} is out of cards: fatigue, {amount} damage to the god.',
  'log.handFullDiscard': '{player}’s hand is full: {card} is discarded.',
  'log.structureElixir': '{card}: +{amount} elixir.',
  'log.structureHealGod': '{card}: god healed by {amount}.',
  'log.structureHealCreatures': '{card}: creatures healed by {amount}.',
  'log.structureBuffCreatures': '{card}: creatures buffed.',
  'log.turnOf': '{player}’s turn ({elixir} elixir).',
  'log.shieldBlocks': '{card}’s shield prevents the damage.',
  'log.destroyed': '{card} is destroyed.',
  'log.wins': '{player} wins the match!',
  'log.draw': '{player} draws cards: {amount}.',
  'log.damage': '{card} takes {amount} damage.',
  'log.godDamage': '{player}’s god takes {amount} damage.',
  'log.heal': '{card} regains {amount} health.',
  'log.godHeal': '{player}’s god regains {amount} health.',
  'log.gainElixir': '{player} gains {amount} elixir.',
  'log.buff': '{card} gets +{atk}/+{hp}.',
  'log.landConverted': '{player} turns the land at {col},{row} into a {land} land.',
  'log.landActionDraw': '{player} uses the land action to draw.',
  'log.landActionElixir': '{player} uses the land action for +1 elixir.',
  'log.landCreated': '{player} creates a {land} land at {col},{row}.',
  'log.summon': '{player} summons {card} ({atk}/{hp}).',
  'log.playEvent': '{player} plays {card}.',
  'log.move': '{card} moves from {fromCol},{fromRow} to {col},{row}.',
  'log.attackGod': '{card} attacks the god for {amount}.',
  'log.attack': '{card} attacks {card2} ({amount} damage).',
  'log.attackRetaliation': '{card} attacks {card2} ({amount} damage, {retaliation} retaliation).',
  'log.harvest': '{player} collects {amount} elixir from the wells.',
  'log.harvestWell': '{player} collects the elixir from the well at {col},{row} (+1 elixir).',
  'log.wellsRecharged': 'The wells refill with elixir ({amount}).',
  'log.lastBreath': '{card}’s Last Breath triggers.',
  'log.tokenSummon': '{player} summons {card}.',
  'log.bounce': '{card} returns to {player}’s hand.',
  'log.bounceHandFull': '{player}’s hand is full: {card} stays on the board.',
  'log.wellspring': '{card}’s Wellspring triggers.',
  'log.push': '{card} is pushed back.',
  'log.pushSlam': '{card} has nowhere to go: {amount} damage.',
  'log.shieldGranted': '{card} gains Shield.',
  'log.summonStrike': '{card} strikes {card2} for {amount} damage.',
  'log.structureDamageEnemies': '{card}: {amount} damage to all enemy creatures.',
  'log.structureDamageGod': '{card}: {amount} damage to the enemy god.',

  // Engine errors.
  'err.gameOver': 'The match is over.',
  'err.landActionUsed': 'You have already used your land action this turn.',
  'err.chooseLandFirst': 'Choose a land action first.',
  'err.landNotPlaceable':
    'Land cannot be placed there: it needs an empty tile adjacent to one of your lands or your god.',
  'err.cardNotInHand': 'Card not in hand.',
  'err.notEnoughElixir': 'You need {cost} elixir, you have {have}.',
  'err.needLands': 'You need {req} {element} land(s).',
  'err.chooseSummonLand': 'Choose one of your free lands to summon onto.',
  'err.summonOwnLandOnly': 'You can only summon onto one of your free lands.',
  'err.summonElementLand': 'This card can only be summoned onto a {element} land.',
  'err.ownNeutralLand': 'Choose one of your neutral lands.',
  'err.eventNoEffect': 'Event with no effect.',
  'err.chooseTarget': 'Choose a target.',
  'err.buffOwnOnly': 'You can only buff one of your creatures.',
  'err.invalidTarget': 'Invalid target: choose a creature or a god.',
  'err.creatureOnlyTarget': 'This card can only hit a creature.',
  'err.invalidMove':
    'Invalid move: creatures move 1 hex onto a free land (Flying can move without land).',
  'err.invalidAttack': 'Invalid attack.',
  'err.enemyCreatureOnly': 'This card can only target an enemy creature.',

  // Deck validation and codes.
  'deckErr.invalidElement': 'Invalid deck element.',
  'deckErr.tooFew': 'The deck has {count} cards: exactly {size} are needed ({missing} missing).',
  'deckErr.tooMany': 'The deck has {count} cards: exactly {size} are needed ({extra} too many).',
  'deckErr.unknownCard': 'Unknown card: "{id}".',
  'deckErr.tooManyCopies': 'Too many copies of {card}: you have {count}, the maximum is {max}.',
  'deckErr.legendaryCopies': '{card} is Legendary: you have {count} copies, the maximum is {max}.',
  'deckErr.wrongElement':
    '{card} is a {element} card: in a {element2} deck you can only use neutral or {element2} cards.',
  'deckErr.codePrefix': 'Invalid deck code: it must start with "{prefix}".',
  'deckErr.codeUnreadable': 'Invalid deck code: unreadable content.',
  'deckErr.codeIncomplete': 'Invalid deck code: deck data is incomplete or corrupted.',
  'deckErr.codeInvalid': 'Invalid deck code:',
} as const;

export type MsgKey = keyof typeof en;

// ---------- Italian dictionary ----------

const it: Record<MsgKey, string> = {
  'meta.description':
    'Terre Vive: gioco di carte e isolette esagonali in 3D, tutto in locale. Costruisci la plancia, crea i tuoi mazzi e gioca contro l’AI o in due sullo stesso telefono.',

  'common.back': 'Indietro',
  'common.close': 'Chiudi',
  'common.cancel': 'Annulla',
  'common.rules': 'Regole',
  'common.settings': 'Impostazioni',
  'common.language': 'Lingua',
  'common.invalidAction': 'Azione non valida.',
  'common.elixir': 'Elisir',
  'common.cards': '{count} carte',

  'home.tagline':
    'Fai emergere le isole dal mare, evoca le tue creature e abbatti il dio nemico.',
  'home.free': 'Gratis, nel browser, senza account.',
  'home.cardsTitle': '{count} carte, tutte tue',
  'home.cardsText': 'Fuoco, Acqua, Natura e Deserto. Ogni carta è sbloccata dalla prima partita: scegli un elemento e costruisci il tuo mazzo.',
  'home.playVsAi': 'Gioca contro l’AI',
  'home.twoPlayers': '2 giocatori',
  'home.collection': 'Collezione',
  'home.myDecks': 'I miei mazzi',
  'home.customCount': '{count} personalizzati',
  'home.statistics': 'Statistiche',
  'home.matchesCount': '{count} partite',
  'home.privacy':
    'Tutto in locale: niente account, niente tracciamento. I mazzi e le statistiche restano su questo dispositivo.',

  'setup.vsAi': 'Contro l’AI',
  'setup.twoPlayers': '2 giocatori',
  'setup.mode': 'Modalità',
  'setup.you': 'Tu',
  'setup.player1': 'Giocatore 1',
  'setup.player2': 'Giocatore 2',
  'setup.theAi': 'L’AI',
  'setup.name': 'Nome',
  'setup.deck': 'Mazzo',
  'setup.aiDifficulty': 'Difficoltà AI',
  'setup.startMatch': 'Inizia la partita',
  'setup.manageDecks': 'Gestisci i mazzi',
  'difficulty.easy': 'Facile',
  'difficulty.normal': 'Normale',
  'difficulty.hard': 'Difficile',

  'home.online': 'Online',
  'online.title': 'Partita amichevole online',
  'online.intro':
    'Gioca con un amico via internet, peer to peer: nessun account, nessun server, nessuna classifica. Uno dei due ospita la partita nel proprio browser.',
  'online.nickname': 'Nickname',
  'online.yourDeck': 'Il tuo mazzo',
  'online.createRoom': '🏝️ Crea stanza invito',
  'online.joinRoom': 'Entra con un codice',
  'online.roomCode': 'Codice stanza',
  'online.join': 'Entra',
  'online.lobby': '🌐 Lobby pubblica',
  'online.lobbyIntro':
    'Guarda chi c’è e sfidalo, oppure tocca Partita rapida. La presenza è effimera: chiudi la pagina e sparisci.',
  'online.quickMatch': '⚡ Partita rapida',
  'online.stopLooking': 'Smetti di cercare',
  'online.looking': 'Cerco un avversario…',
  'online.playersOnline': '{count} giocatore/i in lobby',
  'online.nobody': 'Ancora nessuno. Crea una stanza invito e condividi il link, o aspetta un po’.',
  'online.challenge': 'Sfida',
  'online.block': 'Blocca',
  'online.challengeFrom': '{player} ({element}) ti sfida!',
  'online.accept': 'Accetta',
  'online.decline': 'Rifiuta',
  'online.challengeSent': 'Sfida inviata a {player}…',
  'online.challengeDeclined': '{player} ha rifiutato la sfida.',
  'online.challengeCooldown': 'Aspetta qualche secondo tra una sfida e l’altra.',
  'online.waitingGuest': 'In attesa che il tuo amico entri…',
  'online.shareLink': 'Condividi questo link o il codice:',
  'online.copyLink': 'Copia link',
  'online.linkCopied': 'Link copiato!',
  'online.connecting': 'Connessione…',
  'online.connectedTo': 'Connesso a {player}.',
  'online.invalidCode': 'Il codice stanza non sembra giusto (6 lettere/numeri).',
  'online.versionMismatch':
    'Versioni diverse: tu e il tuo avversario state usando versioni diverse del gioco. Ricaricate entrambi la pagina e riprovate.',
  'online.invalidDeck': 'Il mazzo dell’avversario non è valido, la partita non può iniziare.',
  'online.roomFull': 'Quella stanza ha già due giocatori.',
  'online.hostLeft': 'L’host ha lasciato: partita finita.',
  'online.guestLeft': 'Il tuo avversario si è disconnesso. Può rientrare con lo stesso codice.',
  'online.guestReconnected': '{player} si è riconnesso.',
  'online.connectionError':
    'Problema di connessione. Controlla la rete; alcuni Wi-Fi rigidi o reti mobili bloccano le connessioni dirette.',
  'online.opponentTurn': '⏳ {player} sta giocando…',
  'online.yourTurn': 'Tocca a te',
  'online.leaveMatch': 'Lascia la partita',
  'online.rematchVote': 'Rivincita',
  'online.rematchWaiting': 'Rivincita richiesta, in attesa di {player}…',
  'online.rematchFrom': '{player} vuole la rivincita!',
  'online.backToLobby': 'Torna alla lobby',
  'online.statusIdle': 'in lobby',
  'online.statusLooking': 'cerca una partita',
  'online.statusBusy': 'in partita',
  'online.hostNote': 'Ospiti tu questa partita: tieni aperta questa scheda.',

  'element.fuoco': 'Fuoco',
  'element.acqua': 'Acqua',
  'element.natura': 'Natura',
  'element.deserto': 'Deserto',
  'element.neutra': 'Neutra',
  'elementStyle.fuoco': 'Aggressivo: danni diretti e creature veloci.',
  'elementStyle.acqua': 'Controllo: volo, cure e carte extra.',
  'elementStyle.natura': 'Creature grosse, provocazione e potenziamenti.',
  'elementStyle.deserto': 'Veloce: attacchi immediati, scudi e creature a distanza.',
  'land.neutra': 'neutrale',
  'land.fuoco': 'Fuoco',
  'land.acqua': 'Acqua',
  'land.natura': 'Natura',
  'land.deserto': 'Deserto',

  'type.creature': 'Creatura',
  'type.event': 'Evento',
  'type.structure': 'Struttura',
  'typePlural.creature': 'Creature',
  'typePlural.event': 'Eventi',
  'typePlural.structure': 'Strutture',

  'keyword.haste.name': 'Scatto',
  'keyword.haste.desc': 'può muovere e attaccare subito.',
  'keyword.flying.name': 'Volo',
  'keyword.flying.desc': 'può muovere anche su celle senza terra.',
  'keyword.taunt.name': 'Provocazione',
  'keyword.taunt.desc': 'i nemici adiacenti possono attaccare solo questa creatura.',
  'keyword.ranged.name': 'Distanza',
  'keyword.ranged.desc': 'attacca fino a 3 esagoni; subisce il contrattacco solo se adiacente.',
  'keyword.charge.name': 'Carica',
  'keyword.charge.desc': 'può muovere 2 volte per turno.',
  'keyword.shield.name': 'Scudo',
  'keyword.shield.desc': 'annulla il primo danno subito.',
  'keyword.structure.name': 'Struttura',
  'keyword.structure.desc': 'immobile, non attacca.',
  'keyword.last-breath.name': 'Ultimo Respiro',
  'keyword.last-breath.desc': 'attiva un effetto quando la creatura muore.',
  'keyword.wellspring.name': 'Sorgente',
  'keyword.wellspring.desc': 'attiva un effetto ogni volta che raccoglie elisir da un pozzo.',
  'keyword.raise.name': 'Emersione',
  'keyword.raise.desc': 'crea terre tue su celle di mare libere.',
  'keyword.push.name': 'Spinta',
  'keyword.push.desc': 'allontana di 1 esagono dal tuo dio una creatura nemica; se non ha spazio, subisce 2 danni.',
  'keyword.legendary.name': 'Leggendaria',
  'keyword.legendary.desc': 'al massimo 1 copia nel mazzo.',

  'card.eventPlaque': 'Evento',
  'card.structureTitle': 'Struttura: immobile, non attacca',
  'card.attackTitle': 'Attacco {atk}',
  'card.healthTitle': 'Vita {hp}',
  'card.costTitle': 'Costo in elisir: {cost}',
  'card.reqTitle': 'Richiede {req} terra/e {element}',
  'card.noReqTitle': 'Carta {element}: nessuna terra richiesta',
  'card.copiesTitle': 'Copie nel mazzo',
  'card.legendaryTitle': 'Leggendaria: al massimo 1 copia nel mazzo',
  'card.detailAria': 'Dettaglio carta',

  'collection.title': 'Collezione',
  'collection.shownOfTotal': '{shown}/{total} carte',
  'collection.searchPlaceholder': '🔎 Cerca nome o testo…',
  'collection.allElements': 'Tutti',
  'collection.neutralPlural': 'Neutre',
  'collection.allTypes': 'Tutti i tipi',
  'collection.maxCost': 'Costo max',
  'collection.anyCost': 'qualsiasi',
  'collection.sort': 'Ordina',
  'sort.cost': 'cost',
  'sort.name': 'name',
  'sort.attack': 'attack',
  'sort.health': 'health',
  'collection.noCards': 'Nessuna carta con questi filtri.',
  'collection.legendaryOnly': 'Leggendarie',
  'collection.glossaryTitle': 'Glossario parole chiave',

  'decks.title': 'I miei mazzi',
  'decks.new': '＋ Nuovo mazzo',
  'decks.custom': 'Personalizzati',
  'decks.presets': 'Predefiniti',
  'decks.noCustom': 'Nessun mazzo personalizzato: creane uno o duplica un predefinito.',
  'decks.importTitle': 'Importa da codice',
  'decks.importPlaceholder': 'Incolla qui un codice mazzo TV1.…',
  'decks.import': 'Importa mazzo',
  'decks.duplicate': 'Duplica',
  'decks.edit': 'Modifica',
  'decks.delete': 'Elimina',
  'decks.rowMeta': '{element} · {count}/{size} carte · costo medio {avg}',
  'decks.rowInvalid': ' · ⚠️ non valido',
  'decks.newDeckName': 'Nuovo mazzo',
  'decks.copyName': '{name} (copia)',
  'decks.unnamed': 'Mazzo senza nome',
  'decks.strategy': 'Strategia:',
  'preset-fuoco.name': 'Assalto Rovente',
  'preset-fuoco.about':
    'Attaccanti economici e danni diretti al dio: vuole vincere prima che il nemico si sistemi.',
  'preset-fuoco.plan':
    'Crea presto terre Fuoco e avanza con i Minatori di Lava. Sacrifica volentieri le Salamandre: morendo feriscono tutte le creature nemiche. Colpisci da lontano con Draghetti e Piromanti e tieni le Eruzioni per gli ultimi punti del dio.',
  'preset-fuoco-2.name': 'Cuore del Vulcano',
  'preset-fuoco-2.about':
    'Ripulisce il campo con le magie, poi schiera Golem e Fenici.',
  'preset-fuoco-2.plan':
    'Nei primi turni chiudi la strada con i Guardiani ed elimina le minacce con gli eventi. Conserva la Pioggia di Scintille per quando il nemico ha almeno tre creature. Con due o più creature in campo, la Forgia Ardente appesantisce ogni attacco.',
  'preset-acqua.name': 'Marea Montante',
  'preset-acqua.about':
    'Creature mobili che vivono dei pozzi di cristallo e crescono turno dopo turno.',
  'preset-acqua.plan':
    'Manda subito Ondine e Rane accanto ai pozzi: guadagni elisir e le Rane crescono a ogni raccolta. Usa i Serpenti, che muovono due volte, per aggirare i difensori, mentre le Tartarughe tengono il centro.',
  'preset-acqua-2.name': 'Acque Profonde',
  'preset-acqua-2.about':
    'Un muro di creature robuste e cure che resiste finché arrivano i giganti.',
  'preset-acqua-2.plan':
    'Gioca la Fontana di Luna appena puoi: dà elisir e cure ogni turno. Sbarra la strada verso il tuo dio con le creature con Provocazione e rimanda in mano il nemico più costoso con l’Ondata. Poi chiudi con Leviatani e Kraken. Non pescare più del necessario: il mazzo vuoto ferisce il tuo dio.',
  'preset-natura.name': 'Branco Selvaggio',
  'preset-natura.about':
    'Tante creature solide che si rafforzano a vicenda e corrono verso il nemico.',
  'preset-natura.plan':
    'Riempi il campo di Cuccioli e Tassi, poi gioca il Lupo Alfa: potenzia tutte le altre, quindi più ne hai meglio è. Cinghiali e Cervi muovono due volte e arrivano per primi al dio. Tieni le Radici per chi sbarra la strada.',
  'preset-natura-2.name': 'Foresta Antica',
  'preset-natura-2.about':
    'Fa crescere le sue terre con calma e travolge il nemico con creature enormi.',
  'preset-natura-2.plan':
    'Crea presto terre Natura, anche con il Germoglio: le creature grandi ne chiedono due o tre. Driadi e Tassi ti fanno guadagnare tempo, gli Antichi Alberi proteggono gli altri. Lascia due terre Natura libere accanto a dove evochi la Madre della Foresta, così arrivano entrambi i cuccioli.',
  'preset-deserto.name': 'Razzia nel Deserto',
  'preset-deserto.about':
    'Velocità pura: creature che attaccano appena arrivano o muovono due volte.',
  'preset-deserto.plan':
    'Allunga subito le tue terre verso il dio nemico, con una terra Deserto vicino al fronte: Scorpioni e Sciacalli evocati lì colpiscono all’istante. Allontana i difensori con Vermi e Arieti e attacca il dio appena puoi, senza inseguire ogni creatura.',
  'preset-deserto-2.name': 'Assedio degli Obelischi',
  'preset-deserto-2.about':
    'Preme da lontano: tiratori e Obelischi logorano il dio ogni turno.',
  'preset-deserto-2.plan':
    'Procurati due terre Deserto e piazza presto un Obelisco, lontano dai nemici: fa 1 danno al dio ogni turno, ovunque si trovi. Metti davanti un Guardiano e tira da dietro con Nomadi e Arcieri. Tieni il Miraggio per salvare la creatura più importante.',
  'decks.importedName': 'Mazzo importato',
  'decks.invalidToast': 'Mazzo non valido: {error}',
  'decks.exportReady': 'Codice pronto: copialo e condividilo.',
  'decks.invalidCode': 'Codice mazzo non valido.',

  'deckEdit.title': 'Modifica mazzo',
  'deckEdit.name': 'Nome',
  'deckEdit.element': 'Elemento',
  'deckEdit.costCurve': 'Curva dei costi',
  'deckEdit.summary': 'Costo medio {avg} · Creature {creatures} · Eventi {events} · Strutture {structures}',
  'deckEdit.valid': '✅ Mazzo valido e pronto da giocare.',
  'deckEdit.save': '💾 Salva mazzo',
  'deckEdit.export': '📋 Codice di esportazione',
  'deckEdit.available': 'Carte disponibili',
  'deckEdit.availableHint': '(tocca ＋/−, max {max} copie)',
  'deckEdit.removeCard': 'Rimuovi {card}',
  'deckEdit.addCard': 'Aggiungi {card}',

  'stats.title': 'Statistiche',
  'stats.matches': 'partite',
  'stats.winsVsAi': 'vittorie vs AI',
  'stats.lossesVsAi': 'sconfitte vs AI',
  'stats.winRateVsAi': 'successo vs AI',
  'stats.byElement': 'Per elemento',
  'stats.winsOf': '{won}/{played} vittorie',
  'stats.recent': 'Ultime partite',
  'stats.vsAi': 'vs AI',
  'stats.twoPlayers': '2 giocatori',
  'stats.turns': '{turns} turni',
  'stats.none': 'Ancora nessuna partita completata.',

  'settings.title': 'Impostazioni',
  'settings.languageHint': 'Lingua di interfaccia e carte.',
  'game.recenter': 'Ricentra la plancia',
  'settings.quality': 'Qualità grafica 3D',
  'quality.bassa': 'Bassa',
  'quality.media': 'Media',
  'quality.alta': 'Alta',
  'settings.qualityHint': 'Bassa consigliata su telefoni datati: niente ombre, meno dettagli.',
  'settings.animations': 'Animazioni',
  'settings.animationsHint': 'Movimenti, evocazioni ed effetti sulla plancia 3D.',
  'settings.sound': 'Effetti sonori',
  'settings.music': 'Musica di sottofondo',
  'settings.musicHint': 'Cinque musichette in ordine casuale; si ferma col mute generale.',
  'collection.expansion': 'Espansione',
  'collection.allCards': 'Tutte le carte',
  'settings.soundHint': 'Suoni generati dal dispositivo, nessun file scaricato.',
  'settings.tutorialAgain': 'Rivedi il tutorial alla prossima partita',
  'settings.tutorialReactivated': 'Tutorial riattivato per la prossima partita.',
  'settings.tutorialNextMatch': 'Il tutorial partirà alla prossima partita.',

  'rules.aria': 'Regole',
  'rules.title': 'Come si gioca',
  'rules.objective': '<strong>Obiettivo:</strong> ridurre a 0 la vita (20) del dio avversario.',
  'rules.turn':
    '<strong>Ogni turno</strong> ricevi +3 elisir 💎 e peschi 1 carta. Poi, una volta per turno, scegli un’<strong>azione terra</strong>: crea 2 terre neutrali, 1 terra del tuo elemento, pesca 1 carta oppure +1 elisir. Le terre emergono su celle vuote adiacenti a una tua terra o al tuo dio: la plancia la costruisci tu.',
  'rules.cards':
    '<strong>Carte:</strong> creature e strutture si evocano pagando elisir su una tua terra libera. Le carte di un elemento vanno su una <strong>terra di quell’elemento</strong>, e alcune richiedono di possederne più di una; le carte neutre vanno su qualsiasi tua terra. Gli eventi hanno effetto immediato.',
  'rules.creatures':
    '<strong>Creature:</strong> ogni turno ciascuna può muovere di 1 esagono su una terra libera e attaccare 1 volta (in qualsiasi ordine), ma non nel turno in cui è evocata, salvo Scatto. In combattimento il danno è reciproco e simultaneo. Una creatura adiacente al dio nemico può attaccarlo.',
  'rules.wells':
    '<strong>Pozzi 💎:</strong> ogni pozzo contiene una carica di elisir e si ricarica a inizio di ogni turno. Appena una tua creatura è adiacente a un pozzo <strong>carico</strong> nel tuo turno — già lì a inizio turno, mossa o evocata lì — raccogli subito +1 elisir (spendibile immediatamente) e il pozzo si svuota. Massimo 1 elisir per pozzo a turno, anche con più creature adiacenti.',
  'rules.decks':
    '<strong>Mazzi:</strong> {size} carte, massimo {max} copie per carta (carte leggendarie: massimo 1 copia), solo carte neutre e di un elemento. Puoi crearne di tuoi nella sezione Mazzi.',
  'rules.keywords': 'Parole chiave',
  'rules.handFatigue':
    'Mano massima 8 carte. Se il mazzo finisce, a ogni pesca mancata il tuo dio subisce danno crescente (fatica).',
  'rules.controls':
    '<strong>Controlli:</strong> trascina la plancia per spostarla; rotella o pizzico con due dita per lo zoom; trascina col tasto destro o ruota due dita per girarla. Tastiera: <strong>1–8</strong> selezionano una carta in mano, <strong>E</strong> termina il turno, le <strong>frecce</strong> spostano la vista, <strong>Z / X</strong> la ruotano, <strong>Esc</strong> annulla la selezione. Nel turno dell’AI: <strong>Spazio</strong> mossa successiva, <strong>Esc</strong> salta il turno.',
  'rules.reviewTutorial': 'Rivedi il tutorial',
  'rules.gotIt': 'Ho capito',

  'tutorial.aria': 'Tutorial',
  'tutorial.step': 'Tutorial {step}/{total}',
  'tutorial.skip': 'Salta',
  'tutorial.next': 'Avanti',
  'tutorial.start': 'Inizia!',
  'tutorial.step1':
    'Benvenuto a Terre Vive! Il tuo dio è in basso (❤️ 20), quello nemico in alto. Vince chi riduce a 0 la vita del dio avversario.',
  'tutorial.step2':
    'Ogni turno ricevi +3 elisir 💎 e peschi una carta. Prima cosa: usa l’azione terra per far emergere nuove isolette dal mare, partendo dal tuo dio.',
  'tutorial.step3':
    'Evoca le creature sulle tue terre pagando elisir. Le carte di un elemento vanno solo su terre di quell’elemento, le neutre su qualsiasi terra. Le terre da possedere sono incise sui lati della cornice della carta.',
  'tutorial.step4':
    'Tocca una tua creatura per muoverla (celle azzurre) o attaccare (celle rosse). Il danno in combattimento è reciproco!',
  'tutorial.step5':
    'Avvicina le creature ai pozzi di cristallo 💎: raccogli il loro elisir subito (+1 elisir per pozzo carico, spendibile immediatamente; i pozzi si ricaricano a inizio di ogni turno). Poi attraversa la plancia e attacca il dio nemico. Buona partita!',

  'game.quit': 'Esci dalla partita',
  'game.opponent': 'avversario',
  'game.you': 'tu',
  'game.yourTurnLabel': 'di turno',
  'game.aiThinking': '🤖 L’AI sta giocando…',
  'game.boardFallback': 'Grafica 3D non disponibile su questo dispositivo: plancia 2D.',
  'game.boardAria': 'Plancia',
  'game.hideLog': 'Nascondi cronologia',
  'game.showLog': '📜 Cronologia',
  'history.title': 'Cronologia della partita',
  'history.turn': 'Turno {turn} · {player}',
  'replay.aria': 'Mossa dell’avversario',
  'replay.counter': 'Mossa {step} di {total}',
  'replay.opening': 'Inizia il turno dell’AI',
  'replay.back': 'Indietro',
  'replay.next': 'Avanti',
  'replay.finish': 'Tocca a me',
  'replay.result': 'Vedi il risultato',
  'replay.skipTurn': 'Salta turno',
  'replay.skipMatch': 'Salta per tutta la partita',
  'replay.hint': 'Tocca la plancia o premi Spazio per proseguire. Riattivi questa vista con 🎬.',
  'replay.on': 'Mosse dell’AI una alla volta: attive',
  'replay.off': 'Mosse dell’AI una alla volta: disattivate',
  'game.endTurn': 'Fine turno',
  'game.confirmEndTurn':
    'Non hai usato l’azione terra. Tocca di nuovo «Fine turno» per passare comunque.',
  'game.passTitle': 'Passa il telefono a {player}',
  'game.passBody': 'La mano dell’altro giocatore resta nascosta.',
  'game.passReady': 'Sono {player}, gioca',
  'game.winner': '{player} vince!',
  'game.finalScore': '{player} ❤️{hp} · {player2} ❤️{hp2} · {turns} turni',
  'game.rematch': 'Rivincita',
  'game.changeSettings': 'Cambia impostazioni',
  'game.mainMenu': 'Menu principale',
  'game.godHealth': 'Vita del dio',
  'game.elixirAria': 'Elisir {elixir}',
  'game.opponentHandAria': 'Carte in mano all’avversario: {count}',
  'game.noCards': 'nessuna carta',
  'game.cellAria': 'Cella {col},{row}',

  'detail.needElixir': 'Servono {cost} elisir.',
  'detail.needLands': 'Servono {req} terre {element}.',
  'detail.noFreeLand': 'Nessuna tua terra libera dove evocare.',
  'detail.noFreeElementLand': 'Non hai terre {element} libere dove evocarla.',
  'detail.noTarget': 'Al momento non c’è un bersaglio valido.',
  'detail.tapLand': 'Tocca una tua terra evidenziata per evocare.',
  'detail.tapTarget': 'Tocca un bersaglio evidenziato.',
  'detail.play': 'Gioca',
  'detail.godOf': '👑 Dio di {player}',
  'detail.godBody': '❤️ {hp} · 💎 {elixir}. Attaccalo con una creatura adiacente.',
  'detail.wellTitle': '💎 Pozzo di cristallo',
  'detail.wellBody':
    'Ogni pozzo contiene una carica di elisir e si ricarica a inizio di ogni turno. Appena una tua creatura è adiacente a un pozzo carico nel tuo turno, raccogli subito +1 elisir e il pozzo si svuota. Massimo 1 elisir per pozzo a turno.',
  'detail.wellCharged': 'Carico di elisir.',
  'detail.wellDischarged': 'Scarico: si ricarica a inizio del turno successivo.',

  'hand.deck': 'Mazzo',
  'hand.discard': 'Scarti',
  'hand.pileAria': '{label}: {count} carte',
  'hand.yourHand': 'La tua mano',
  'hand.empty': 'Nessuna carta in mano.',

  'land.place': '🏝️ Piazza {remaining} terra/e {land} sulle celle evidenziate.',
  'land.giveUpRest': 'Rinuncia al resto',
  'land.used': '✓ Azione terra usata.',
  'land.twoNeutral': '🏝️ 2 terre neutrali',
  'land.oneElement': '1 terra {element}',
  'land.draw': '🃏 Pesca',
  'land.plusElixir': '💎 +1 elisir',
  'land.actionAria': 'Azione terra',

  'log.gameStarted': 'Partita iniziata: {player} contro {player2}.',
  'log.fatigue': '{player} non ha più carte: fatica, {amount} danni al dio.',
  'log.handFullDiscard': '{player} ha la mano piena: {card} viene scartata.',
  'log.structureElixir': '{card}: +{amount} elisir.',
  'log.structureHealGod': '{card}: dio curato di {amount}.',
  'log.structureHealCreatures': '{card}: creature curate di {amount}.',
  'log.structureBuffCreatures': '{card}: creature potenziate.',
  'log.turnOf': 'Turno di {player} ({elixir} elisir).',
  'log.shieldBlocks': 'Lo scudo di {card} annulla il danno.',
  'log.destroyed': '{card} viene distrutta.',
  'log.wins': '{player} vince la partita!',
  'log.draw': '{player} pesca carte: {amount}.',
  'log.damage': '{card} subisce {amount} danni.',
  'log.godDamage': 'Il dio di {player} subisce {amount} danni.',
  'log.heal': '{card} recupera {amount} vita.',
  'log.godHeal': 'Il dio di {player} recupera {amount} vita.',
  'log.gainElixir': '{player} ottiene {amount} elisir.',
  'log.buff': '{card} ottiene +{atk}/+{hp}.',
  'log.landConverted': '{player} trasforma la terra in {col},{row} in una terra {land}.',
  'log.landActionDraw': '{player} usa l’azione terra per pescare.',
  'log.landActionElixir': '{player} usa l’azione terra per +1 elisir.',
  'log.landCreated': '{player} crea una terra {land} in {col},{row}.',
  'log.summon': '{player} evoca {card} ({atk}/{hp}).',
  'log.playEvent': '{player} gioca {card}.',
  'log.move': '{card} si muove da {fromCol},{fromRow} a {col},{row}.',
  'log.attackGod': '{card} attacca il dio per {amount}.',
  'log.attack': '{card} attacca {card2} ({amount} danni).',
  'log.attackRetaliation': '{card} attacca {card2} ({amount} danni, contrattacco {retaliation}).',
  'log.harvest': '{player} raccoglie {amount} elisir dai pozzi.',
  'log.harvestWell': '{player} raccoglie l’elisir dal pozzo in {col},{row} (+1 elisir).',
  'log.wellsRecharged': 'I pozzi si ricaricano di elisir ({amount}).',
  'log.lastBreath': 'Ultimo Respiro di {card}.',
  'log.tokenSummon': '{player} evoca {card}.',
  'log.bounce': '{card} torna in mano a {player}.',
  'log.bounceHandFull': '{player} ha la mano piena: {card} resta in campo.',
  'log.wellspring': 'Sorgente di {card}.',
  'log.push': '{card} viene spinta indietro.',
  'log.pushSlam': '{card} non ha spazio: {amount} danni.',
  'log.shieldGranted': '{card} ottiene Scudo.',
  'log.summonStrike': '{card} colpisce {card2} per {amount} danni.',
  'log.structureDamageEnemies': '{card}: {amount} danni a tutte le creature nemiche.',
  'log.structureDamageGod': '{card}: {amount} danni al dio nemico.',

  'err.gameOver': 'La partita è finita.',
  'err.landActionUsed': 'Hai già usato l’azione terra in questo turno.',
  'err.chooseLandFirst': 'Scegli prima un’azione terra.',
  'err.landNotPlaceable':
    'Terra non piazzabile lì: serve una cella vuota adiacente a una tua terra o al tuo dio.',
  'err.cardNotInHand': 'Carta non in mano.',
  'err.notEnoughElixir': 'Servono {cost} elisir, ne hai {have}.',
  'err.needLands': 'Servono {req} terre {element}.',
  'err.chooseSummonLand': 'Scegli una tua terra libera dove evocare.',
  'err.summonOwnLandOnly': 'Puoi evocare solo su una tua terra libera.',
  'err.summonElementLand': 'Questa carta si evoca solo su una terra {element}.',
  'err.ownNeutralLand': 'Scegli una tua terra neutrale.',
  'err.eventNoEffect': 'Evento senza effetto.',
  'err.chooseTarget': 'Scegli un bersaglio.',
  'err.buffOwnOnly': 'Puoi potenziare solo una tua creatura.',
  'err.invalidTarget': 'Bersaglio non valido: scegli una creatura o un dio.',
  'err.creatureOnlyTarget': 'Questa carta può colpire solo una creatura.',
  'err.invalidMove':
    'Mossa non valida: le creature muovono di 1 esagono su una terra libera (Volo anche senza terra).',
  'err.invalidAttack': 'Attacco non valido.',
  'err.enemyCreatureOnly': 'Questa carta può colpire solo una creatura nemica.',

  'deckErr.invalidElement': 'Elemento del mazzo non valido.',
  'deckErr.tooFew': 'Il mazzo ha {count} carte: ne servono esattamente {size} (ne mancano {missing}).',
  'deckErr.tooMany':
    'Il mazzo ha {count} carte: ne servono esattamente {size} (ne hai {extra} di troppo).',
  'deckErr.unknownCard': 'Carta sconosciuta: "{id}".',
  'deckErr.tooManyCopies': 'Troppe copie di {card}: ne hai {count}, il massimo è {max}.',
  'deckErr.legendaryCopies': '{card} è leggendaria: ne hai {count} copie, il massimo è {max}.',
  'deckErr.wrongElement':
    '{card} è una carta {element}: in un mazzo {element2} puoi usare solo carte neutre o {element2}.',
  'deckErr.codePrefix': 'Codice mazzo non valido: deve iniziare con "{prefix}".',
  'deckErr.codeUnreadable': 'Codice mazzo non valido: contenuto illeggibile.',
  'deckErr.codeIncomplete': 'Codice mazzo non valido: dati del mazzo incompleti o corrotti.',
  'deckErr.codeInvalid': 'Codice mazzo non valido:',
};

const DICTS: Record<Lang, Record<MsgKey, string>> = { en, it };

// ---------- card names and texts (by id, ids unchanged) ----------

export interface CardText {
  name: string;
  text: string;
}

const CARD_TEXT_EN: Record<string, CardText> = {
  'n-recluta': { name: 'Wandering Recruit', text: 'Ready for anything, as long as it means setting out.' },
  'n-guardiano': { name: 'Bridge Guardian', text: 'Taunt.' },
  'n-falco': { name: 'Messenger Falcon', text: 'Flying.' },
  'n-arciere': { name: 'Frontier Archer', text: 'Ranged.' },
  'n-bruto': { name: 'Hill Brute', text: 'Doesn’t ask questions. Just pushes.' },
  'n-saggia': { name: 'Wandering Sage', text: 'When summoned: draw 1 card.' },
  'n-cavaliere': { name: 'Dusk Knight', text: 'Haste.' },
  'n-colosso': { name: 'Stone Colossus', text: 'Slow to wake, hard to stop.' },
  'n-torre': { name: 'Watchtower', text: 'Structure. At the start of your turn: +1 elixir.' },
  'n-rifornimenti': { name: 'Supplies', text: 'Draw 2 cards.' },
  'n-pozione': { name: 'Vigor Potion', text: 'Heal a creature or a god by 4.' },
  'n-allenamento': { name: 'Hard Training', text: 'Give one of your creatures +2/+2.' },
  'n-mercato': { name: 'Wandering Market', text: 'Turn one of your neutral lands into a land of your element.' },
  'n-alchimista': { name: 'Wandering Alchemist', text: 'Last Breath: draw 1 card.' },
  'n-bardo': { name: 'Bard of the Lands', text: 'Your other creatures have +0/+1.' },
  'n-cacciatore': {
    name: 'Beast Hunter',
    text: 'When summoned: deal 2 damage to the enemy creature with the highest attack.',
  },
  'n-cartografa': { name: 'Isle Cartographer', text: 'Raise: when summoned, create 1 neutral land next to it.' },
  'n-ariete': { name: 'Battle Ram', text: 'When summoned: Push all adjacent enemy creatures.' },
  'n-regina': {
    name: 'Queen of the Isles',
    text: 'Legendary. Flying. When summoned: your other creatures get +1/+1.',
  },

  'f-imp': { name: 'Ember Imp', text: 'Haste.' },
  'f-lanciere': { name: 'Magma Lancer', text: 'His lance never cools.' },
  'f-draghetto': { name: 'Cinder Dragonet', text: 'Ranged.' },
  'f-fenice': {
    name: 'Young Phoenix',
    text: 'Flying. When summoned: deal 1 damage to all enemy creatures.',
  },
  'f-golem': { name: 'Lava Golem', text: 'It walks, and the ground remembers.' },
  'f-forgia': { name: 'Blazing Forge', text: 'Structure. Your creatures have +1 attack.' },
  'f-eruzione': { name: 'Minor Eruption', text: 'Deal 3 damage to a creature or a god.' },
  'f-scintille': { name: 'Shower of Sparks', text: 'Deal 2 damage to all enemy creatures.' },
  'f-salamandra': {
    name: 'Ember Salamander',
    text: 'Last Breath: deal 1 damage to all enemy creatures.',
  },
  'f-piromante': { name: 'Pyromancer', text: 'Ranged. When summoned: deal 1 damage to the enemy god.' },
  'f-fenice-antica': {
    name: 'Ancient Phoenix',
    text: 'Legendary. Flying. Last Breath: summon a Young Phoenix on its tile if possible.',
  },
  'f-vulcano-vivo': {
    name: 'Living Volcano',
    text: 'Structure. At the start of your turn: deal 1 damage to all enemy creatures.',
  },
  'f-minatore': { name: 'Lava Miner', text: 'Raise: when summoned, create 1 Fire land next to it.' },
  'f-cometa': { name: 'Comet', text: 'Deal 2 damage to a creature and Push it if it is an enemy.' },
  'f-lama-brace': { name: 'Ember Blade', text: 'Deal 3 damage to a creature and draw 1 card.' },

  'a-ondina': { name: 'Undine', text: 'Flying. When summoned: +1 elixir.' },
  'a-tartaruga': { name: 'Armored Turtle', text: 'Taunt.' },
  'a-serpente': { name: 'Current Serpent', text: 'Swift.' },
  'a-maga': { name: 'Tide Mage', text: 'Ranged. When summoned: draw 1 card.' },
  'a-leviatano': { name: 'Young Leviathan', text: 'Young, they say. Imagine it grown.' },
  'a-faro': { name: 'Mist Lighthouse', text: 'Structure. At the start of your turn: heal your god by 2.' },
  'a-getto': { name: 'Icy Jet', text: 'Deal 3 damage to a creature or a god.' },
  'a-marea': { name: 'Restoring Tide', text: 'Heal your god by 5 and draw 1 card.' },
  'a-sirena': { name: 'Siren', text: 'Last Breath: heal your god by 4.' },
  'a-kraken': { name: 'Kraken', text: 'Legendary. Swift.' },
  'a-guardiano-marea': { name: 'Tide Guardian', text: 'Shield. Taunt.' },
  'a-fontana': {
    name: 'Moon Fountain',
    text: 'Structure. At the start of your turn: +1 elixir and heal your god by 1.',
  },
  'a-rana': { name: 'Well Frog', text: 'Wellspring: gets +1/+1.' },
  'a-corrente': { name: 'Undertow', text: 'Push an enemy creature and draw 1 card.' },
  'a-ondata': {
    name: 'Surge',
    text: 'Return an enemy creature to its owner’s hand (it stays if that hand is full).',
  },

  'v-orso': { name: 'Bear Cub', text: 'Small, for now.' },
  'v-driade': { name: 'Dryad', text: 'When summoned: heal your god by 2.' },
  'v-cinghiale': { name: 'Wild Boar', text: 'Swift.' },
  'v-lupo': { name: 'Alpha Wolf', text: 'When summoned: your other creatures get +1/+1.' },
  'v-albero': { name: 'Ancient Tree', text: 'Taunt.' },
  'v-bosco': { name: 'Sacred Grove', text: 'Structure. At the start of your turn: your creatures get +0/+1.' },
  'v-crescita': { name: 'Lush Growth', text: 'Give one of your creatures +2/+3.' },
  'v-radici': { name: 'Grasping Roots', text: 'Deal 4 damage to a creature.' },
  'v-cervo': { name: 'Blooming Stag', text: 'Swift. Last Breath: your other creatures get +1/+1.' },
  'v-madre-foresta': {
    name: 'Mother of the Forest',
    text: 'Legendary. Taunt. When summoned: summon 2 Bear Cubs on adjacent free Nature lands of yours, if possible.',
  },
  'v-spirito-foglia': { name: 'Leaf Spirit', text: 'Flying. Last Breath: draw 1 card.' },
  'v-semi': { name: 'Magic Seeds', text: 'Give one of your creatures +1/+3 and draw 1 card.' },
  'v-ape': { name: 'Queen Bee', text: 'Flying. Wellspring: gets +1/+1.' },
  'v-germoglio': { name: 'Sprouting', text: 'Raise: create 1 Nature land on a tile you choose and 1 next to it. Draw 1 card.' },
  'v-tasso': { name: 'Armored Badger', text: 'Shield.' },

  'd-scorpione': { name: 'Sand Scorpion', text: 'Haste.' },
  'd-nomade': { name: 'Nomad Archer', text: 'Ranged.' },
  'd-predone': { name: 'Mirage Raider', text: 'Swift.' },
  'd-golem': { name: 'Sandstone Golem', text: 'Shield.' },
  'd-sfinge': { name: 'Lesser Sphinx', text: 'Flying. When summoned: draw 1 card.' },
  'd-oasi': { name: 'Hidden Oasis', text: 'Structure. At the start of your turn: heal your creatures by 2.' },
  'd-tesoro': { name: 'Buried Treasure', text: 'Draw 2 cards.' },
  'd-tempesta': { name: 'Sandstorm', text: 'Deal 3 damage to all creatures.' },
  'd-ginn': { name: 'Lamp Djinn', text: 'Legendary. Flying. When summoned: draw 2 cards.' },
  'd-sciacallo': { name: 'Golden Jackal', text: 'Haste. Last Breath: +1 elixir.' },
  'd-custode': { name: 'Treasure Keeper', text: 'Last Breath: draw 1 card.' },
  'd-miraggio': { name: 'Mirage', text: 'One of your creatures gains Shield and +1/+1.' },
  'd-rabdomante': { name: 'Dowser', text: 'Wellspring: draw 1 card.' },
  'd-verme': { name: 'Sand Worm', text: 'When summoned: Push all adjacent enemy creatures.' },
  'd-obelisco': {
    name: 'Sandstone Obelisk',
    text: 'Structure. Taunt. At the start of your turn: deal 1 damage to the enemy god.',
  },
};

const CARD_TEXT_IT: Record<string, CardText> = {
  'n-recluta': { name: 'Recluta Errante', text: 'Pronta a tutto, pur di partire.' },
  'n-guardiano': { name: 'Guardiano del Ponte', text: 'Provocazione.' },
  'n-falco': { name: 'Falco Messaggero', text: 'Volo.' },
  'n-arciere': { name: 'Arciere di Frontiera', text: 'Distanza.' },
  'n-bruto': { name: 'Bruto delle Colline', text: 'Non fa domande. Spinge.' },
  'n-saggia': { name: 'Saggia Viandante', text: 'All’evocazione: pesca 1 carta.' },
  'n-cavaliere': { name: 'Cavaliere del Vespro', text: 'Scatto.' },
  'n-colosso': { name: 'Colosso di Pietra', text: 'Lento a svegliarsi, difficile da fermare.' },
  'n-torre': { name: 'Torre di Guardia', text: 'Struttura. A inizio turno: +1 elisir.' },
  'n-rifornimenti': { name: 'Rifornimenti', text: 'Pesca 2 carte.' },
  'n-pozione': { name: 'Pozione di Vigore', text: 'Cura 4 a una creatura o a un dio.' },
  'n-allenamento': { name: 'Allenamento Duro', text: 'Una tua creatura ottiene +2/+2.' },
  'n-mercato': { name: 'Mercato Itinerante', text: 'Trasforma una tua terra neutrale in una terra del tuo elemento.' },
  'n-alchimista': { name: 'Alchimista Errante', text: 'Ultimo Respiro: pesca 1 carta.' },
  'n-bardo': { name: 'Bardo delle Terre', text: 'Le altre tue creature hanno +0/+1.' },
  'n-cacciatore': {
    name: 'Cacciatore di Bestie',
    text: 'All’evocazione: 2 danni alla creatura nemica con più attacco.',
  },
  'n-cartografa': { name: 'Cartografa delle Isole', text: 'Emersione: all’evocazione crea 1 terra neutrale accanto a sé.' },
  'n-ariete': { name: 'Ariete da Guerra', text: 'All’evocazione: Spinta a tutte le creature nemiche adiacenti.' },
  'n-regina': {
    name: 'Regina delle Isole',
    text: 'Leggendaria. Volo. All’evocazione: le altre tue creature ottengono +1/+1.',
  },

  'f-imp': { name: 'Imp di Brace', text: 'Scatto.' },
  'f-lanciere': { name: 'Lanciere di Magma', text: 'La sua lancia non si raffredda mai.' },
  'f-draghetto': { name: 'Draghetto di Cenere', text: 'Distanza.' },
  'f-fenice': {
    name: 'Fenice Giovane',
    text: 'Volo. All’evocazione: 1 danno a tutte le creature nemiche.',
  },
  'f-golem': { name: 'Golem di Lava', text: 'Cammina, e il terreno ricorda.' },
  'f-forgia': { name: 'Forgia Ardente', text: 'Struttura. Le tue creature hanno +1 attacco.' },
  'f-eruzione': { name: 'Eruzione Minore', text: 'Infliggi 3 danni a una creatura o a un dio.' },
  'f-scintille': { name: 'Pioggia di Scintille', text: 'Infliggi 2 danni a tutte le creature nemiche.' },
  'f-salamandra': {
    name: 'Salamandra di Brace',
    text: 'Ultimo Respiro: 1 danno a tutte le creature nemiche.',
  },
  'f-piromante': { name: 'Piromante', text: 'Distanza. All’evocazione: 1 danno al dio nemico.' },
  'f-fenice-antica': {
    name: 'Fenice Antica',
    text: 'Leggendaria. Volo. Ultimo Respiro: evoca una Fenice Giovane sulla sua casella, se possibile.',
  },
  'f-vulcano-vivo': {
    name: 'Vulcano Vivo',
    text: 'Struttura. A inizio turno: 1 danno a tutte le creature nemiche.',
  },
  'f-minatore': { name: 'Minatore di Lava', text: 'Emersione: all’evocazione crea 1 terra Fuoco accanto a sé.' },
  'f-cometa': { name: 'Cometa', text: 'Infliggi 2 danni a una creatura e, se è nemica, Spinta.' },
  'f-lama-brace': { name: 'Lama di Brace', text: 'Infliggi 3 danni a una creatura e pesca 1 carta.' },

  'a-ondina': { name: 'Ondina', text: 'Volo. All’evocazione: +1 elisir.' },
  'a-tartaruga': { name: 'Tartaruga Corazzata', text: 'Provocazione.' },
  'a-serpente': { name: 'Serpente di Corrente', text: 'Carica.' },
  'a-maga': { name: 'Maga delle Maree', text: 'Distanza. All’evocazione: pesca 1 carta.' },
  'a-leviatano': { name: 'Leviatano Giovane', text: 'Giovane, dicono. Immagina da adulto.' },
  'a-faro': { name: 'Faro delle Nebbie', text: 'Struttura. A inizio turno: cura il tuo dio di 2.' },
  'a-getto': { name: 'Getto Gelido', text: 'Infliggi 3 danni a una creatura o a un dio.' },
  'a-marea': { name: 'Marea Ristoratrice', text: 'Cura il tuo dio di 5 e pesca 1 carta.' },
  'a-sirena': { name: 'Sirena', text: 'Ultimo Respiro: cura il tuo dio di 4.' },
  'a-kraken': { name: 'Kraken', text: 'Leggendaria. Carica.' },
  'a-guardiano-marea': { name: 'Guardiano di Marea', text: 'Scudo. Provocazione.' },
  'a-fontana': {
    name: 'Fontana di Luna',
    text: 'Struttura. A inizio turno: +1 elisir e cura il tuo dio di 1.',
  },
  'a-rana': { name: 'Rana dei Pozzi', text: 'Sorgente: ottiene +1/+1.' },
  'a-corrente': { name: 'Risacca', text: 'Spinta a una creatura nemica e pesca 1 carta.' },
  'a-ondata': {
    name: 'Ondata',
    text: 'Rimanda una creatura nemica in mano al proprietario (se la mano è piena, resta in campo).',
  },

  'v-orso': { name: 'Cucciolo d’Orso', text: 'Piccolo solo per ora.' },
  'v-driade': { name: 'Driade', text: 'All’evocazione: cura il tuo dio di 2.' },
  'v-cinghiale': { name: 'Cinghiale Selvaggio', text: 'Carica.' },
  'v-lupo': { name: 'Lupo Alfa', text: 'All’evocazione: le altre tue creature ottengono +1/+1.' },
  'v-albero': { name: 'Antico Albero', text: 'Provocazione.' },
  'v-bosco': { name: 'Bosco Sacro', text: 'Struttura. A inizio turno: le tue creature ottengono +0/+1.' },
  'v-crescita': { name: 'Crescita Rigogliosa', text: 'Una tua creatura ottiene +2/+3.' },
  'v-radici': { name: 'Radici Avvinghianti', text: 'Infliggi 4 danni a una creatura.' },
  'v-cervo': { name: 'Cervo Fiorito', text: 'Carica. Ultimo Respiro: le altre tue creature ottengono +1/+1.' },
  'v-madre-foresta': {
    name: 'Madre della Foresta',
    text: 'Leggendaria. Provocazione. All’evocazione: evoca 2 Cuccioli d’Orso su tue terre Natura libere adiacenti, se possibile.',
  },
  'v-spirito-foglia': { name: 'Spirito Foglia', text: 'Volo. Ultimo Respiro: pesca 1 carta.' },
  'v-semi': { name: 'Semi Magici', text: 'Una tua creatura ottiene +1/+3 e pesca 1 carta.' },
  'v-ape': { name: 'Ape Regina', text: 'Volo. Sorgente: ottiene +1/+1.' },
  'v-germoglio': { name: 'Germoglio', text: 'Emersione: crea 1 terra Natura su una cella a scelta e 1 accanto. Pesca 1 carta.' },
  'v-tasso': { name: 'Tasso Corazzato', text: 'Scudo.' },

  'd-scorpione': { name: 'Scorpione delle Sabbie', text: 'Scatto.' },
  'd-nomade': { name: 'Nomade Arciere', text: 'Distanza.' },
  'd-predone': { name: 'Predone del Miraggio', text: 'Carica.' },
  'd-golem': { name: 'Golem di Arenaria', text: 'Scudo.' },
  'd-sfinge': { name: 'Sfinge Minore', text: 'Volo. All’evocazione: pesca 1 carta.' },
  'd-oasi': { name: 'Oasi Nascosta', text: 'Struttura. A inizio turno: cura le tue creature di 2.' },
  'd-tesoro': { name: 'Tesoro Sepolto', text: 'Pesca 2 carte.' },
  'd-tempesta': { name: 'Tempesta di Sabbia', text: 'Infliggi 3 danni a tutte le creature.' },
  'd-ginn': { name: 'Ginn della Lampada', text: 'Leggendaria. Volo. All’evocazione: pesca 2 carte.' },
  'd-sciacallo': { name: 'Sciacallo Dorato', text: 'Scatto. Ultimo Respiro: +1 elisir.' },
  'd-custode': { name: 'Custode del Tesoro', text: 'Ultimo Respiro: pesca 1 carta.' },
  'd-miraggio': { name: 'Miraggio', text: 'Una tua creatura ottiene Scudo e +1/+1.' },
  'd-rabdomante': { name: 'Rabdomante', text: 'Sorgente: pesca 1 carta.' },
  'd-verme': { name: 'Verme delle Sabbie', text: 'All’evocazione: Spinta a tutte le creature nemiche adiacenti.' },
  'd-obelisco': {
    name: 'Obelisco di Arenaria',
    text: 'Struttura. Provocazione. A inizio turno: 1 danno al dio nemico.',
  },
};

export const CARD_TEXT: Record<Lang, Record<string, CardText>> = { en: CARD_TEXT_EN, it: CARD_TEXT_IT };

// ---------- current language state ----------

let current: Lang = DEFAULT_LANG;
const listeners = new Set<(lang: Lang) => void>();

export function getLang(): Lang {
  return current;
}

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'it';
}

/** Locale for dates and sorting in the current language. */
export function dateLocale(): string {
  return current === 'it' ? 'it-IT' : 'en-GB';
}

function applyDocumentLang(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = current;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (meta) meta.content = t('meta.description');
}

/**
 * Reads the language saved in the settings (English by default on first launch)
 * and applies it to the document. Call at startup, before the first
 * render.
 */
export function initI18n(): Lang {
  const stored = loadSettings().language;
  current = isLang(stored) ? stored : DEFAULT_LANG;
  applyDocumentLang();
  return current;
}

/**
 * Changes the language: saves the choice (localStorage via settings), updates
 * the document lang attribute and notifies the listeners for an
 * immediate re-render, without reloading.
 */
export function setLang(lang: Lang): void {
  if (!isLang(lang)) return;
  current = lang;
  saveSettings({ language: lang });
  applyDocumentLang();
  for (const fn of listeners) fn(lang);
}

/** Subscribes to language changes; returns the unsubscribe function. */
export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- rendering messages ----------

function resolveParam(name: string, value: string | number | Message): string {
  if (typeof value === 'object') return formatMessage(value);
  if (name === 'card' || name === 'card2') return cardName(String(value));
  if (name === 'element' || name === 'element2') return elementName(String(value) as CardElement);
  if (name === 'land') return landName(String(value) as CardElement);
  return String(value);
}

/** Translates a key in the current language, interpolating {parameters}. */
export function t(key: string, params?: Record<string, string | number | Message>): string {
  const template = DICTS[current][key as MsgKey] ?? DICTS.en[key as MsgKey] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? resolveParam(name, params[name]) : whole,
  );
}

/** Renders a {key, params} message (log, validation) in the current language. */
export function formatMessage(message: Message): string {
  const head = t(message.key, message.params);
  if (message.details?.length) return `${head} ${message.details.map(formatMessage).join(' ')}`;
  return head;
}

/** Renders an error thrown by the engine or the deckbuilder in the current language. */
export function formatError(err: unknown, fallbackKey: MsgKey = 'common.invalidAction'): string {
  if (err instanceof LocalizedError) {
    return formatMessage({ key: err.key, params: err.params, details: err.details });
  }
  if (err instanceof Error && err.message) return err.message;
  return t(fallbackKey);
}

// ---------- helpers on cards, elements, keywords ----------

const cardIdOf = (card: string | { id: string }): string =>
  typeof card === 'string' ? card : card.id;

/** Localized name of a card (by id or definition). */
export function cardName(card: string | { id: string }): string {
  const id = cardIdOf(card);
  return CARD_TEXT[current][id]?.name ?? CARD_TEXT.en[id]?.name ?? id;
}

/** Localized text of a card (by id or definition). */
export function cardText(card: string | { id: string }): string {
  const id = cardIdOf(card);
  return CARD_TEXT[current][id]?.text ?? CARD_TEXT.en[id]?.text ?? '';
}

/** Name and text of a card in a specific language (collection search). */
export function cardTextIn(lang: Lang, card: string | { id: string }): CardText | undefined {
  return CARD_TEXT[lang][cardIdOf(card)];
}

export function elementName(element: CardElement): string {
  return t(`element.${element}` as MsgKey);
}

export function elementStyle(element: Element): string {
  return t(`elementStyle.${element}` as MsgKey);
}

/** Description and strategy tip of a prebuilt deck, null for any other deck. */
export function presetGuide(deckId: string): { about: string; plan: string } | null {
  if (!(`${deckId}.about` in DICTS.en)) return null;
  return { about: t(`${deckId}.about` as MsgKey), plan: t(`${deckId}.plan` as MsgKey) };
}

/** Land type adjective, e.g. "neutral/Fire land" in English, "terra neutrale/Fuoco" in Italian. */
export function landName(land: CardElement): string {
  return t(`land.${land}` as MsgKey);
}

export function typeName(type: 'creature' | 'event' | 'structure'): string {
  return t(`type.${type}` as MsgKey);
}

export function keywordName(keyword: Keyword): string {
  return t(`keyword.${keyword}.name` as MsgKey);
}

export function keywordDesc(keyword: Keyword): string {
  return t(`keyword.${keyword}.desc` as MsgKey);
}

/** Glossary line: "Haste: can move and attack right away." */
export function keywordInfo(keyword: Keyword): string {
  return `${keywordName(keyword)}: ${keywordDesc(keyword)}`;
}

export const ALL_KEYWORDS: Keyword[] = [
  'haste',
  'flying',
  'taunt',
  'ranged',
  'charge',
  'shield',
  'structure',
  'last-breath',
  'wellspring',
  'raise',
  'push',
  'legendary',
];
