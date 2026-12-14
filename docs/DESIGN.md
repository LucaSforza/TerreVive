# Terre Vive — Design document

> An original card and hex-tile game, local-first.
> This document describes the vision, the art direction, the current rules
> (verified against `src/engine.ts` and `src/cards.ts`) and the roadmap
> towards an eventual free release for everyone.

## 1. Vision

**Terre Vive** is a tactical duel in which the board does not exist at the
start: the players build it, hex by hex, over a sea at sunset. Each turn is
a choice between expanding, strengthening your element, drawing or
accumulating elixir; every creature you summon then has to physically cross
the lands to reach the enemy god. Strategy lies as much in *where* you build
as in *what* you play.

The ambition is to make it a real game, polished and lasting, that can one
day be relaunched **free for everyone** — no packs, no rarities, no
pay-to-win — filling the space left by similar games now in decline, but with
an entirely original identity, cards, texts and artwork.

### Pillars

1. **Minimalist but complete.** Few rules, no hidden exceptions:
   7 keywords, 4 elements, 1 land action per turn. Depth comes from
   combinations (land geometry, positioning, timing), not from piling up
   systems. If a mechanic does not create an interesting decision, it does
   not go in.
2. **Readability first.** At every moment it must be clear who is winning,
   what a creature can do, and why a card cannot be played. Colours, shapes
   and icons carry information, not decoration.
3. **Games of 10–20 minutes.** Compact board (7×9), 28-card decks, rising
   fatigue when the deck runs out: games always end, in predictable time,
   suitable for a break and an immediate rematch.
4. **Local-first.** The game works entirely on the device: against the AI or
   two players on the same screen, with no account, no server, no
   connection and no tracking. Online play is a future addition, never a
   requirement to play.
5. **Free and fair, in the future.** All cards available to everyone from
   the start; any revenue only from cosmetics or donations, never from game
   power. A player who loses must be able to say "I played badly", not "I
   did not spend enough".
6. **Non-negotiable originality.** Names, cards, texts, world and artwork are
   ours. The inspiration is the genre (cards + a living hex board), not the
   content: no asset, name or card from others, no visual copy.

## 2. Art direction

### 2.1 The world

An archipelago of **garden islets floating just above a calm sea at
sunset**. The lands are not abstract squares: they are grassy clods with an
earth edge and roots, suspended over the water, which rise out of the sea
with a small bump and a ripple when they are created. At the two ends sit the
gods: **lantern-statues** of warm stone, with a luminous heart that dims as
they take damage. The four wells are **sources of light** that rise from the
water at the sides of the board.

The tone is that of an illustrated storybook: warm, painterly, a little
melancholy at sunset, never dark or militaristic. The creatures are animals
and spirits of the garden — falcons, turtles, dryads, sandstone golems — stylised
and rounded, recognisable by their silhouette before their details.

### 2.2 Palette

A few colours, fixed roles. Every colour on stage must belong to this table;
if a new colour is needed, it is added here with a role, not improvised in a
component.

| Role | Name | Hex | Use |
|---|---|---|---|
| Background / deep sea | Abyssal teal | `#0D2F33` | Scene background, PWA theme, dark edges |
| Sea | Teal | `#17616B` | Water in light, dark secondary surfaces |
| Foam / cold light | Pale mint | `#BFE3D8` | Ripples, reflections, text on dark |
| Panels | Parchment | `#F3E5C3` | UI panels, cards, windows |
| Panels (shadow) | Dark parchment | `#E3CD9C` | Inner edges, separators, disabled states |
| Text | Ink | `#2B2118` | Text on parchment, outlines |
| Secondary text | Faded ink | `#6B5D49` | Notes, captions |
| Sunset | Amber | `#E8A04C` | Sun, warm light, warm neutral accents |

Elements (the primary colour is the one already used in `src/cards.ts`;
light/dark are for lands, cards and effects without inventing new tints):

| Element | Primary | Light | Dark | Character |
|---|---|---|---|---|
| Fire | `#C94F2E` | `#F2A65A` | `#8F2F1D` | Embers and terracotta |
| Water | `#2E6FC9` | `#7FB3E0` | `#1E4A86` | Deep blue, not turquoise |
| Nature | `#2E8B4F` | `#8FC97A` | `#1E5C38` | Leaf green |
| Desert | `#C9A13B` | `#EAD28A` | `#8A6A24` | Ochre and sand |
| Neutral | `#9A8B74` | `#CBBFA3` | `#6B5D49` | Warm stone |

Players (ownership of lands and creatures, independent of the element):

| Player | Colour | Hex | Sign (for colour blindness) |
|---|---|---|---|
| Player 1 | Gold | `#D9A441` | Round base, solid border |
| Player 2 | Purple | `#7C5CBF` | Diamond base, dashed border |

States and feedback: success `#3E7C4F`, danger/damage `#B03A2E`,
heal `#4E9B6A`, selection `#E8A04C` (amber, never an element or player
colour, so "selected" is not confused with "whose it is").

Usage rules:

- The element colour identifies **type** (land, card, requirement); the
  player colour identifies **ownership** (ring at the base, land edge). The
  two systems never mix.
- Text is always ink on parchment or pale mint on deep teal: minimum WCAG AA
  contrast (4.5:1) for normal text.
- No decorative gradients: at most one vertical sky-to-sea gradient in the
  background, fixed and identical everywhere.

### 2.3 Shapes and silhouettes

- **Hexagons with rounded corners** and a thick border in faded ink: the grid
  reads as a mosaic of islands, not as a spreadsheet.
- **Creatures built from 2–3 large shapes**: a body, a head or a distinctive
  element (horns, shell, wings, crest), an accent in the element colour. If
  the silhouette in black is not distinguishable from the others, the model is
  redone — no tiny details that vanish on a phone.
- **Rounded, compact proportions** (large heads, short limbs): fairy-tale
  tone, legibility at small scale, simple animations.
- Structures are **small garden buildings** (turret, lighthouse, oasis,
  forge): hexagonal base, one volume, a roof or a canopy.
- The gods are larger than everything else and motionless: they must visually
  anchor the two ends of the board.

### 2.4 Materials and light (Three.js)

- **Flat toon shading**: `MeshToonMaterial` (or Lambert with controlled light)
  with a 2–3 step gradient map. No PBR, no specular reflections, no
  photographic textures.
- **One warm directional light** (the low sunset sun) + a teal hemisphere
  ambient light for the shadows, which stay coloured and never black.
- **Soft, fake shadows**: blob shadows under creatures and islets; real shadows
  only if the cost on modest phones stays low.
- **Selective outlines**: an ink border on lands and creatures (thin inverted
  hull or edge lines), never on everything: the outline separates the pieces
  from the sea, it does not decorate.
- **Light fog** in sunset colours towards the edges, to close the scene without
  visible walls.
- Performance: low-poly geometries generated from primitives, shared
  materials, no loading of heavy external models; target 60 fps on mid-range
  phones, with graceful degradation (reducing the pixel ratio) before giving
  up legibility.

### 2.5 Typography

- **Titles and card names**: a warm storybook serif (system stack:
  `Georgia, "Iowan Old Style", serif`), small caps only for short labels.
- **UI and rules text**: system sans (`system-ui`), minimum 14px, generous line
  height; numbers (cost, attack, health) in tabular figures where available.
- No font loaded from a CDN: offline/PWA consistency and privacy. If a dedicated
  font is adopted in the future (candidates: Fraunces for titles, Atkinson
  Hyperlegible for text), it must be **self-hosted** and its free licence
  verified (OFL) before use.
- A single hierarchy: title, subtitle, body, note. If a panel seems to need a
  fourth level, the content must be simplified.

### 2.6 Interface

- **Parchment panels** with a 2px ink border, rounded corners (14–18px) and a
  hard offset shadow (no diffuse blur, no glassmorphism): they look like card
  stock resting on the scene.
- **Simple geometric icons**, ~2px stroke, same optical grid: flame, drop, leaf,
  sun/dune for the elements; heart, sword, elixir drop for the statistics. One
  icon, one meaning, everywhere.
- **The board is the protagonist**: UI contained at the edges, hand at the
  bottom, god information at the ends, a collapsible move log. No windows that
  cover the centre during a turn.
- **States always explicit**: playable card (raised, amber border), not playable
  (dimmed, with the reason on request: missing cost or lands), creature that can
  act (discreet indicator), valid targets (slowly pulsing amber ring, never
  aggressive flashing).
- Touch targets ≥ 44px; destructive or irreversible actions (ending the turn
  with moves still available, resigning) ask for confirmation.

### 2.7 Purposeful animations

Every animation answers "what just happened?" and lasts the minimum necessary:

- land created: the islet rises out of the sea (~350ms) with a ripple;
- summon: small settling bounce, the player's ring;
- movement: short arc between hexes, never a teleport;
- attack: lunge towards the target and back; damage number that rises and
  fades; simultaneous counterattack, visibly so;
- death: the creature dissolves into leaves/dust, the land remains;
- elixir harvest (the moment a creature becomes adjacent to a charged well,
  or at turn start if already adjacent): the orb flies from the pillar to
  the creature and disappears; recharge at turn start refills the orb.

Respect for `prefers-reduced-motion` and an in-app setting to reduce or disable
animations: the game must stay clear even with animations off (final states
always legible).

### 2.8 Anti-"AI slop" principles

The enemy is the generic look: everything glossy, everything purple-blue,
everything with glow. Concrete countermeasures:

1. **Coherence over variety**: closed palette (table above), one family of
   shapes, one icon system. Every addition must look drawn by the same hand.
2. **Few colours per element**: at most 3 tints per creature/land (base, element
   accent, ink). If more colours are needed, the design is too complicated.
3. **No glow, random gradients, lens flare, particles everywhere.** The light is
   a single one (sunset) and special effects are reserved for real game events
   (damage, heal, well harvest).
4. **Visual hierarchy**: one important thing per screen. The board beats the UI,
   the selected card beats the hand, damage beats decorations.
5. **Negative space**: the empty sea around the islands is part of the design;
   it must not be filled with ornaments out of "fear of emptiness".
6. **No emoji as final graphics** and no generated illustrations pasted in
   without direction: creatures are coherent models/forms built for the game.
   (The emoji currently in the code are development placeholders.)
7. **Thumbnail test**: a screen reduced to 1/4 must remain legible — who is
   where, whose is what, who is winning.
8. **Every asset justifies itself**: if a visual element does not help play or
   tell the world's story, it is cut.

### 2.9 Deliberate differences from Faeria

Terre Vive is inspired by the genre, it is not a clone. Intended differences:

- **World and tone**: floating garden islets on a sea at sunset,
  lantern-statue gods, creatures from a fairy-tale garden — its own palette
  and silhouettes, no sought-after visual resemblance.
- **Entirely original names and texts**: cards, playable elements and the world
  are invented here. Even the elixir name in the code (`elixir`) is a
  development placeholder: **before any public release it must be given a
  final name** (candidates: *sap*, *essence*, *dew*) to avoid confusion with
  other brands.
- **One element per deck** (+ neutrals) instead of multicolour combinations:
  a choice of simplicity and deck identity.
- **More compact games**: 7×9 board, 28-card decks, maximum hand 8, explicit
  fatigue — a pace designed for 10–20 minutes on a phone.
- **No economy**: no packs, rarities, premium currency or progression that
  unlocks power; full collection from the start.
- **Local-first**: AI and pass-and-play complete without a server or account;
  online play, if it comes, will be an addition and not the centre of the game.

## 3. Game rules (current version)

A faithful description of the engine (`src/engine.ts`) and the cards
(`src/cards.ts`). In case of divergence, the code and the tests prevail.

### 3.1 Components and goal

- Hexagonal board of **7 columns × 9 rows** (63 cells), initially empty: the
  players create the lands during the match.
- At the two ends, in the centre, the **gods** of the two players with **20 life
  points** each. The god cells cannot host lands or creatures.
- **4 elixir wells** at the sides of the board (two per half-field), each with an
  elixir charge (charged/empty, §3.7). The well cells also always stay free of
  lands and creatures.
- Each player has a **28-card deck**, a hand (maximum **8 cards**) and a reserve
  of **elixir** (in the code, `elixir`; a provisional name to be reviewed before
  public release: see §2.9). Elixir accumulates from one turn to the next, with
  no cap.
- **The player who reduces the enemy god to 0 life or less wins.** If both gods
  fall at the same moment, the player with more remaining life wins; in an exact
  tie the active player wins (an edge case, made deterministic so that no game
  ends without a winner).

### 3.2 Match start

- Each player chooses an **element** (Fire, Water, Nature, Desert) and a valid
  deck for that element (see §4).
- The decks are shuffled. The first player draws 3 cards, the second 4; then the
  first player begins their turn by drawing the start-of-turn card (so they start
  with 4 cards in hand; the second player will have 5 at the start of their first
  turn: compensation for moving second). There is no mulligan.
- Both start with 0 elixir; the first player immediately receives the +3 of the
  start of turn.

### 3.3 Turn structure

At the **start of the turn**, automatically and in this order:

1. **recharge of the wells**: all empty wells become charged with elixir (§3.7),
   before any action;
2. **+3 elixir**;
3. start-of-turn effects of your structures on the field, in board order (e.g.
   +1 elixir, heal, empower, area damage or damage to the enemy god); after each
   structure, deaths and any Last Breath effects (§3.9) are resolved;
4. your creatures regain movement and attack;
5. **draw 1 card** (if the hand is full, the drawn card is discarded; if the deck
   is empty, fatigue triggers, §3.8).

During the turn, **in any order** and interleaving actions:

- use **one** land action (§3.4);
- play cards from the hand, paying their cost and requirements (§3.5);
- move and attack with creatures (§3.6).

Elixir is harvested from the wells **immediately** during the turn (§3.7).
At the **end of the turn** play simply passes to the opponent. An unused land action is lost: it does not
accumulate.

### 3.4 Land action

Once per turn, choosing one of four options:

| Choice | Effect |
|---|---|
| **2 neutral lands** | Place 2 neutral lands |
| **1 elemental land** | Place 1 land of your own element |
| **Draw** | Draw 1 card |
| **Elixir** | +1 elixir |

Placement rules:

- A land goes on an empty cell (no wells, no gods, no existing lands) **adjacent
  to one of your lands or to your god**: the territory grows like a single
  connected archipelago.
- With "2 neutral lands" the second can be adjacent to the first one just placed:
  this is how you extend quickly towards the centre.
- Lands are **permanent** and remain with whoever created them, even if an enemy
  creature walks over them: ownership never changes.
- Before placing the first land you can cancel the choice and recover the action;
  once a land is placed, the action is spent.
- The choice is the strategic heart of the game: two neutrals give space and
  speed, one elemental unlocks the strong cards, draw and elixir give up territory
  for immediate resources.

### 3.5 Cards: costs, requirements, types

Every card has a **cost** in elixir and, if elemental, a **requirement**: the
number of lands of that element you must own to play it. The requirement
**is not consumed**: it is a development threshold for your territory. Neutral
cards have requirement 0. Cost and requirement are independent: a card can be
cheap but require many lands, or the reverse.

Three card types:

- **Creatures**: summoned onto one of your **own free lands** (neutral or
  elemental, it does not matter). They have attack and health; they stay on the
  field until their health drops to 0.
- **Structures**: summoned like creatures and occupy the land, but they are
  immobile and do not attack; they give continuous or start-of-turn effects
  (extra elixir, heals, attack aura…). They can be attacked and destroyed like
  creatures.
- **Events**: played from the hand for an immediate effect (damage, heal, draw,
  empower, area damage…), then discarded. They do not require free lands, but
  they respect cost and requirement.

Other rules:

- A cell hosts **at most one** creature or structure.
- Heals never exceed the maximum (20 for gods, maximum health for creatures);
  empowering also increases the maximum health.
- Some creatures have **on-summon** effects (draw, elixir, heal or damage to the
  god, area damage, damage to the enemy creature with the most attack — ties
  resolved in board order —, empowering the others, summoning allied creatures on
  adjacent free own lands), resolved right after the summon.
- Some creatures have **Last Breath** (§3.9): an effect on death, however it
  happens.
- Events can also **return an enemy creature to its owner's hand** (bounce: it
  loses its buffs, damage and granted shields; if the owner's hand is full, it
  stays on the field and the event is still spent) or **grant Shield** to one of
  your creatures (it does not stack if Shield is already active).
- **Auras** empower your creatures while the source is on the field: +attack
  (Blazing Forge) or +health to the *other* creatures (Bard of the Lands, §3.9).
- Creatures that have just been summoned **cannot move or attack** that turn,
  unless they have the Haste keyword.

### 3.6 Movement and combat

- Each creature can **move once** per turn, by **1 hex**, onto a free cell with
  land (anyone's) — never onto wells or gods. With Flying it can also move onto
  cells without land (but not onto wells/gods); with Swift it moves twice.
- Each creature can **attack once** per turn. Movement and attack are independent
  and in any order: you can attack and then withdraw, or advance and then strike.
- Normal attack: an **adjacent** target (creature, structure or enemy god). With
  Ranged: a target within **3 hexes**, without needing line of sight — including
  the enemy god.
- Damage is **simultaneous and mutual**: the defender deals its attack to the
  attacker, but **only if adjacent**. A Ranged attack from afar takes no
  counterattack; structures (attack 0) do not counterattack; the god never
  counterattacks.
- Creatures with health ≤ 0 are destroyed immediately after the action that hit
  them; the land beneath them remains. Simultaneous deaths are resolved
  deterministically: removed together in board order (row by row), auras
  recalculated, then Last Breath effects in the same order; effects that kill other
  units trigger a further round.
- **Taunt**: if a creature is adjacent to an enemy with Taunt, it can attack
  **only** that one (this also applies to Ranged and to attacks on the god: the
  guard must be beaten or bypassed by moving away).

### 3.7 Wells and elixir

- Each well has an **elixir charge**: it is either **charged** or **empty** (state
  in the game state, shown by the scene; at the start of the match all wells are
  charged).
- Harvest is **immediate**: on your turn, the moment one of your creatures is
  adjacent to a charged well — already there at turn start, moved there, or
  summoned there (structures do not count) — you collect **+1 elixir** right
  away, spendable the same turn, and the well becomes **empty**. Several
  creatures on the same well give no extra bonus (maximum 1 elixir per well
  per turn, up to +4).
- If no creature is adjacent, **the charge stays**: an empty well is only the one
  that has been harvested.
- **Recharge**: at the start of each turn, before any action, all empty wells
  become charged again, and the active player immediately harvests any well
  their creatures already stand next to. The same well can therefore be
  harvested by both players on their respective turns: position and timing
  matter, not ownership.
- Harvests and recharges are events in the match log (which well, who harvests) so
  that the scene can animate them.
- The side wells reward those who expand and defend the wings instead of running
  only to the centre: they are the economic engine of long games.

### 3.8 Hand, draw and fatigue

- **Maximum hand 8**: cards drawn beyond the limit are discarded (and shown in the
  log).
- **Fatigue**: when the deck is empty, every draw owed deals increasing damage to
  your own god — 1 the first time, 2 the second, 3 the third, and so on. This also
  applies to draws from cards and effects. Fatigue guarantees that every game ends
  and punishes those who turtle indefinitely.

### 3.9 Keywords (glossary)

| Keyword | Meaning |
|---|---|
| **Haste** | Can move and attack in the turn it is summoned. |
| **Flying** | Can move onto cells without land (not onto wells/gods). |
| **Taunt** | Adjacent enemies can attack only this creature. |
| **Ranged** | Attacks up to 3 hexes away; takes a counterattack only if adjacent. |
| **Swift** | Can move 2 times per turn. |
| **Shield** | Cancels the first damage taken (from any entity and source), then is spent. |
| **Structure** | Immobile, does not attack; continuous or start-of-turn effects. |
| **Last Breath** | Effect when the creature dies, however it happens (combat, area, start of turn). Simultaneous deaths: board order. |
| **Legendary** | At most **1 copy** in the deck (other cards: at most 3). |

Notes on the expansion mechanics:

- **Health aura** (Bard of the Lands): your other creatures have +0/+1 while the
  Bard is on the field, even if summoned later; several Bards stack and empower
  each other. When the aura is removed, maximum and current health drop, but the
  current health **never drops below 1**: losing the aura does not kill a wounded
  creature.
- **Ancient Phoenix** (Last Breath): summons a Young Phoenix on its own cell if
  that is a free own land, otherwise on the first free adjacent own land,
  otherwise nothing.
- **Mother of the Forest**: on summon, summons up to 2 Bear Cubs on free adjacent
  own lands (as many as there are).

### 3.10 Elements and identity

| Element | Style | Typical strengths |
|---|---|---|
| **Fire** | Aggressive | Direct damage, fast creatures, area damage |
| **Water** | Control | Flying, heals, extra draws, sturdy creatures |
| **Nature** | Growth | Large creatures, Taunt, empowering |
| **Desert** | Value | Shields, Ranged, draw and area removal |
| **Neutral** | Support | Common base for all decks: solid bodies, utility |

The current collection has **69 original cards** (45 base + 24 from the
expansion): 17 neutral and 13 per element (in total 45 creatures, 8 structures,
16 events), including **5 legendaries** (Queen of the Isles, Ancient Phoenix,
Kraken, Mother of the Forest, Lamp Djinn) and 8 creatures with Last Breath. Elemental
requirements range from 1 to 3 lands: the strong cards ask for territorial
development, not for endless waiting.

## 4. Deck building and collection

### 4.1 Building rules

- Deck of **exactly 28 cards**.
- **Maximum 3 copies** per card; **maximum 1 copy** for **legendary** cards.
- **Neutral cards + a single element**; the deck's element is also the element of
  the elemental land of the land action.
- No minimum number of elemental cards: a deck that is almost entirely neutral is
  legal (but gives up the element's identity).
- The deck builder validates in real time (count, copies, element) and flags
  problems before saving; an invalid deck cannot be used in a match.
- Multiple decks can be saved per element, with name, duplication and deletion;
  the 4 prebuilt decks (one per element: 18 elemental cards + 10 neutrals, with
  expansion cards and the legendary in 1 copy) remain always available as a
  starting point and for the AI.

### 4.2 Collection

- **All 69 cards unlocked from the start, for everyone.** No packs, rarities,
  currencies or progression: the collection is a catalogue, not a shop window.
  This is a design and model choice (§6.6).
- Browsable with search and filters by element, type, cost and keyword; each card
  shows cost, requirement, attack/health, text and an explanation of its keywords.
- From the deck builder you can see how many copies of each card are already in
  the deck and the curve of costs/types of the deck being built.

## 5. Features of this version

Marked **"in this version"**: present in this release.

| Feature | Status | Notes |
|---|---|---|
| 3D cartoon board (Three.js) | ✅ in this version | Real 3D models: an arena inside an elliptical stadium (stands, crowd, banners, arches, torches), islets, grass, trees, volcano, wells, statue-gods, a dedicated figurine for each of the 53 units (coherent chibi kit, outline, idle); sun, distant clouds, animated water (§5.1) |
| Illustrated cards + frame in code | ✅ in this version | 69/69 painted illustrations, wood/parchment frame in CSS/SVG (§5.1) |
| Physical hand (fan + drag) | ✅ prototype | Lifting, dragging onto the board, elastic return (§5.1) |
| Languages EN/IT | ✅ in this version | English default, EN/IT selector, choice saved locally (§5.1) |
| Match against AI (3 difficulties) | ✅ in this version | Local heuristic AI, no server |
| 2 players pass-and-play | ✅ in this version | Handover screen that hides the hand |
| Deck builder | ✅ in this version | Rules §4.1, multiple decks saved locally |
| Full collection | ✅ in this version | 69 cards, filters and search (§4.2) |
| Tutorial | ✅ in this version | Interactive guide to lands, summoning, wells and attacking the god |
| Local statistics | ✅ in this version | Matches, wins, elements used; device only |
| Settings | ✅ in this version | Audio, animations/reduced motion, graphics quality |
| Audio | ✅ in this version | Generated/light effects and music, can be disabled, no intrusive autoplay |
| Installable and offline PWA | ✅ in this version | Manifest + service worker + icons in `public/`; versioned same-origin cache |
| Online multiplayer | ⏳ roadmap | See §6.3 |
| Draft, campaign/puzzle, ranked, replay | ⏳ roadmap | See §6.4 |

Cross-cutting principles of this version: no account, no analytics, no data
leaves the device; saves (decks, statistics, settings) are local; the game engine
is pure and separate from the UI, tested with AI-vs-AI simulations.

### 5.1 Approved style prototype (December 2026)

Visual direction approved by the project owner after seeing sample illustrations
and concept art. The concepts are **visual references**, not game assets:

- Full arena: `assets/concept/media-generation-arena-concept-0-162068fc-73f1-4d6f-bc63-d5f7341d3c79.jpg`
  (hexagonal islets on a turquoise sea, grassy meadows with flowers, a forest with
  pines and mushrooms, a volcano with lava, a lake with water lilies, a desert with
  cacti, blue crystal wells, monumental statue-gods, sun, clouds, birds, golden
  light).
- Single cells: `assets/concept/media-generation-tiles-concept-0-0815762f-5b82-47d6-83d6-461c7a15c2af.jpg`
  (meadow with a path and a tree, forest with glowing mushrooms, volcano, lake with
  water lilies, desert with an oasis, crystal well; a pointed rocky underside).
- Single card: `assets/concept/media-generation-card-concept-0-eb42c8ae-9a3b-4a8a-8433-bdfbece2b425.jpg`
  (carved wood and parchment frame, cost gem, name ribbon, arched illustration
  window, text box, attack/health shields, element requirement icons on the sides).

Derived rules, binding for the rest of development:

1. **Arena = real 3D models.** Islands, trees, grass, volcano, wells, gods and
   creatures are modelled and animated Three.js geometries. No flat images that
   "suggest" the arena.
2. **Illustrations only on the cards.** The painted images live in the arched
   window of the card. They contain no text: name, cost, text, attack/health and
   frame are rendered in code (HTML/CSS/SVG) over the image, with texts from the
   translation dictionary. Adding a language does not require regenerating images.
   The card concept with embedded text is a reference only.
3. **Physical hand.** Cards in a fan, lifting on touch, dragging onto the board
   with a pendulum tilt, release on a legal cell to play, elastic return to the
   hand otherwise; the classic tap remains as an accessible alternative.
4. **Languages.** English by default on first launch, visible EN/IT selector,
   persistent choice saved locally. Keyed dictionaries (`src/i18n.ts`): UI, cards,
   glossary, validations and match log (the engine emits keys with parameters, not
   strings).

Status: all 69 cards have their painted illustration (`src/assets/cards/<id>.webp`,
source sheets in `assets/art-sheets/`, prompts and status in `assets/prompts.json`);
no residual emoji fallback in hand, collection, deck builder and detail views. Each
of the 53 units (creatures and structures; events have no figurine) also has its
own recognisable 3D figurine, coherent with its illustration (e.g. Wandering Recruit
with a wooden sword and backpack, Bridge Guardian with a round shield and lantern,
Messenger Falcon with a message tube, Hill Brute with a flower behind its ear, Wandering
Sage with a staff and glasses, Watchtower, Ember Imp, Magma Lancer, Blazing Forge,
Undine, Current Serpent, Mist Lighthouse, Bear Cub, Dryad, Wild Boar, Hidden Oasis,
Sand Scorpion, Nomad Archer, Sandstone Golem): no residual generic
silhouettes for units.

Update after the first phone feedback (December 2026):

- **Arena inside a stadium**: elliptical tiered stands in warm stone around the
  board, stylised instanced crowd with a gentle wave, banners and flags of the 4
  elements, entrance arches behind the two gods, torches/braziers with animated
  flames, a light colonnade on the upper edge. The stadium is oriented to the
  camera (near side low, back high) and rotates 180° when player 2 flips the view,
  so it never occludes the board, wells or gods; sea and sky stay visible above the
  stands. Low/Medium/High quality respected (crowd and details reduced on low).
- **White dots corrected**: water glints and pollen drastically reduced in size,
  density and opacity (discreet golden sparks, almost invisible pollen, absent on
  low quality): they must no longer look like snow.
- **Clouds and framing**: distant clouds, high and small, with slow drift in place
  (never above the gods); a mobile camera further away and slightly higher, so
  wells and gods fit whole in the frame even on narrow screens.

To be evaluated on the phone: rendering of the stadium and crowd, legibility of the
53 figurines, drag fluidity and performance with a full board, rendering of the
frame in hand and in the collection.


## 6. Roadmap to the free release

### 6.1 Phases

**Phase 0 — Local alpha (now).** Complete game locally: AI, pass-and-play, deck
builder, collection, tutorial, PWA. Goal: fun and legible matches, stable rules,
a tested engine.
*Exit criteria*: AI-vs-AI simulated matches without blocks, playtests with real
people without verbal explanations, median duration 10–20 min.

**Phase 1 — Web/PWA beta.** Static publication (static hosting, HTTPS),
installable, offline. Wider closed playtest, feedback collection, first
localisations, accessibility refinement. Still no game server, no account.
*Exit criteria*: stability on mid-range real phones, elemental balance without
obvious imbalances (§6.5), name and terminology cleaned up for the public (§6.7).

**Phase 2 — Online.** Real-time multiplayer (§6.3), casual matchmaking, matches
with friends via a code. Optional account: you play as a guest; the account is
only needed to recover decks and statistics across devices.
*Exit criteria*: reliable reconnection, online matches that finish without manual
intervention, predictable costs (§6.6).

**Phase 3 — Content and competition.** Draft, campaign/puzzle, ranked with seasons,
shareable replays, new cards in thematic blocks (always free and for everyone),
community events.
*Exit criteria*: the game is sustained by the community, not by player spending.

Each phase can be released on its own: if one stops at Phase 1, it is still a
free and complete game.

### 6.2 Technical principles that remain

- The **pure TypeScript engine** (`src/engine.ts`) is the source of truth for the
  rules: deterministic given a seed, with no dependencies on the UI. The same code
  runs locally, in the tests, in the balance simulations and — in the future — on
  the online server.
- **Local-first**: every new feature must work offline or degrade gracefully;
  online play must never break the local game.
- No heavy dependencies without reason; simple static build; performance on modest
  phones as a constraint, not as an afterthought.

### 6.3 Online multiplayer: peer-to-peer friendly matches (implemented, issue #5)

Decision (December 2026): friendly matches only — no ranking, no accounts,
no server of ours, zero running cost. The earlier authoritative-server
proposal is superseded for this scope; it remains the reference only if a
ranked mode is ever wanted.

- **Transport**: WebRTC via Trystero. Signaling (the introduction between
  the two browsers) uses public Nostr relays by default; MQTT/BitTorrent
  strategies are a documented fallback with the same API. Match data then
  travels directly browser-to-browser, encrypted by WebRTC. The site stays
  static on GitHub Pages.
- **Host-authoritative**: the host browser runs the pure engine. The guest
  sends only *intents* (land action, card played, move, attack, end turn);
  the host validates them with the engine and replies with a *redacted*
  state: own hand in full, opponent hand/deck as counts only, RNG state
  never sent. Decks are validated on both sides before the match starts;
  protocol/game version mismatch refuses the match with a clear message.
- **Finding players**: invite rooms (short code + link) and a public lobby
  room with ephemeral presence (nickname, deck element, status), challenges
  with accept/decline, quick match, light anti-spam (challenge cooldown,
  local block list). No free chat.
- **Reconnection**: the guest holds a session token (localStorage) and can
  rejoin the same room code after a drop or reload; the host resends the
  state. If the host leaves, the match ends — a known P2P limit.
- **Trust model**: the host is the referee and could cheat with a modified
  client. Accepted for friendly matches with nothing at stake; documented
  in the README. Possible later mitigations without a server: deck
  commit-reveal, move log with state hashes, exportable replay.
- **NAT traversal**: public STUN plus a free public TURN relay as
  best-effort fallback for strict NATs/firewalls (no uptime guarantee).
  Connection failures surface a clear message instead of hanging.
- **Code**: `src/net/` (protocol, transport, host/guest sessions, lobby);
  the UI reuses the existing board/HUD. A `?net=local` BroadcastChannel
  transport exists for automated QA between tabs of the same origin and is
  never used unless explicitly requested in the URL.

### 6.4 Future modes

- **Draft**: alternating card picks from random pools (or free virtual packs) to
  build a deck on the spot; great for variety without new cards.
- **Campaign / puzzles**: scenarios with preset board and hand ("win in 2 turns"),
  advanced tutorial and single-player content; they reuse the existing engine and AI.
- **Ranked / ladder**: seasons with a visible rating, cosmetic-only rewards; casual
  always remains available and free of stakes.
- **Replays**: recording of the seed + action sequence (lightweight, deterministic);
  step-by-step playback and sharing via link/code. Useful also for balance and
  reports.
- **New cards**: small, frequent thematic expansions, all free; every new card must
  pass automated tests and AI-vs-AI simulations before release.

### 6.5 Balance and telemetry

- **Automatic simulations**: thousands of AI-vs-AI matches on every change to
  cards/rules, with alarm thresholds (win percentages per element and per first
  player, duration in turns, frequency of fatigue).
- **Opt-in and aggregated telemetry only**: with explicit consent, anonymous
  counters (element chosen, outcome, duration, cards played), no personal
  identifier, no advertising tracking. Locally, statistics stay on the device.
- **Intervention criteria**: fix first with small numbers (cost ±1, requirement ±1)
  rather than redesign; every change is recorded with its rationale and expected
  result, and re-checked against data.
- Specific attention to: first-player advantage, the real value of the side wells,
  the curve of elemental requirements, cards never played or played in every deck.

### 6.6 Costs, infrastructure and the free model

- **Phases 0–1**: near-zero costs — free or nearly free static hosting, own domain
  (order of magnitude: tens of euros per year; figures to be re-checked at the time
  of purchase).
- **Phase 2**: a small WebSocket server (container/cheap VPS, a few euros per month
  at first) plus a lightweight database; costs grow with simultaneous players, not
  with cards or content. Monitoring and automatic backups before public opening.
- **Model**: free game for everyone, full collection from the start. Any revenue only
  from **cosmetics** (card backs, alternative lands, emotes) or **donations**; never
  cards, power, elixir or advantages in a match. If revenue does not cover costs,
  the infrastructure is scaled down; pay-to-win is not introduced.
- Transparency: a public page with costs and principles, should donations ever be
  requested.

### 6.7 Licence and originality

- **Code**: **GNU AGPL v3 or later** (owner's decision, 14 December 2026), full text
  in `LICENSE`, `license` field in `package.json`: modified versions, even when
  offered as an online service, must release the source under the same licence.
- **Assets** (graphics, audio, texts): separate and declared licence (e.g. CC BY-SA
  for sharing with attribution, or all rights reserved if control over the brand is
  wanted); fonts only with a verified free licence and self-hosted.
- **Brand and names**: verify that "Terre Vive" can be used (IT/EU trademark search)
  and review the elixir name (`elixir` is only an internal placeholder) before any
  public communication. No name, asset, text or card from other games, in any form.
- **Contributions**: clear rules (inbound licence, attribution, review) before
  opening the repository to external contributions.

### 6.8 Localisation and accessibility

- **Localisation**: texts in i18n keys from now on, Italian as the source language,
  English as the first translation; attention to short card texts and a consistent
  glossary of keywords in every language.
- **Accessibility** (a goal, not optional):
  - ownership and element distinguishable without colour (shapes, borders, icons with
    labels);
  - AA contrast, scalable text, targets ≥ 44px;
  - reduced motion and animations that can be disabled;
  - keyboard playability and screen-reader compatibility for the menus, hand and move
    log (the 3D scene must not be the only channel of information);
  - no information conveyed by sound alone or by colour alone;
  - generous turn timers (online) that are never punitive for people using assistive
    technology.

## 7. Open decisions

To be decided explicitly, not by inertia:

1. Final name of the elixir (candidates: sap, essence, dew).
2. Licence of code and assets; possible opening of the repository.
3. If and when to introduce online play (Phase 2) and with which provider.
4. Dedicated self-hosted font vs system stack.
5. Possible cosmetics/donations: only after a real audience, never before the game.
