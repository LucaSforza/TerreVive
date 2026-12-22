# Terre Vive — Game rules

A faithful description of the engine (`src/model/engine.ts`) and the cards
(`src/model/cards.ts`). In case of divergence, the code and the tests prevail.
Deck building is in [DESIGN.md](DESIGN.md#4-deck-building-and-collection).

## 1. Components and goal

- Hexagonal board of **7 columns × 9 rows** (63 cells), initially empty: the
  players create the lands during the match.
- At the two ends, in the centre, the **gods** of the two players with **20 life
  points** each. The god cells cannot host lands or creatures.
- **4 elixir wells** at the sides of the board (two per half-field), each with an
  elixir charge (charged/empty, §7). The well cells also always stay free of
  lands and creatures.
- Each player has a **28-card deck**, a hand (maximum **8 cards**) and a reserve
  of **elixir** (in the code, `elixir`; a provisional name to be reviewed before
  public release: see [DESIGN.md §2.9](DESIGN.md#29-deliberate-differences-from-faeria)). Elixir accumulates from one turn to the next, with
  no cap.
- **The player who reduces the enemy god to 0 life or less wins.** Damage is
  dealt one hit at a time and the match ends at the first god that falls, so
  there are no draws.

## 2. Match start

- Each player chooses an **element** (Fire, Water, Nature, Desert) and a valid
  deck for that element (see [DESIGN.md §4](DESIGN.md#4-deck-building-and-collection)).
- The decks are shuffled. The first player draws 3 cards, the second 4; then the
  first player begins their turn by drawing the start-of-turn card (so they start
  with 4 cards in hand; the second player will have 5 at the start of their first
  turn: compensation for moving second). There is no mulligan.
- Both start with 0 elixir; the first player immediately receives the +3 of the
  start of turn.

## 3. Turn structure

At the **start of the turn**, automatically and in this order:

1. **recharge of the wells**: all empty wells become charged with elixir (§7),
   before any action;
2. **+3 elixir**;
3. **harvest** of the charged wells next to your creatures (§7);
4. start-of-turn effects of your structures on the field, in board order (e.g.
   +1 elixir, heal, empower, area damage or damage to the enemy god); after each
   structure, deaths and any Last Breath effects (§9) are resolved;
5. your creatures regain movement and attack;
6. **draw 1 card** (if the hand is full, the drawn card is discarded; if the deck
   is empty, fatigue triggers, §8).

During the turn, **in any order** and interleaving actions:

- use **one** land action (§4);
- play cards from the hand, paying their cost and requirements (§5);
- move and attack with creatures (§6).

Elixir is harvested from the wells **immediately** during the turn (§7).
At the **end of the turn** play simply passes to the opponent. An unused land action is lost: it does not
accumulate.

## 4. Land action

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
  speed, one elemental gives your element's cards a place to be summoned and
  unlocks the strong ones, draw and elixir give up territory
  for immediate resources.

## 5. Cards: costs, requirements, types

Every card has a **cost** in elixir and, if elemental, a **requirement**: the
number of lands of that element you must own to play it. The requirement
**is not consumed**: it is a development threshold for your territory. Neutral
cards have requirement 0. Cost and requirement are independent: a card can be
cheap but require many lands, or the reverse.

Three card types:

- **Creatures**: summoned onto one of your **own free lands**. A card of an
  element goes only on a **land of that element**; a neutral card goes on any
  land of yours, neutral or elemental. The rule is about summoning only: once on
  the board, a creature walks on every land. They have attack and health; they stay on the
  field until their health drops to 0.
- **Structures**: summoned like creatures and occupy the land, but they are
  immobile and do not attack; they give continuous or start-of-turn effects
  (extra elixir, heals, attack aura…). They can be attacked and destroyed like
  creatures.
- **Events**: played from the hand for an immediate effect (damage, heal, draw,
  empower, area damage…), then discarded. They do not require free lands, but
  they respect cost and requirement. Damage and heals can target **either
  side**, your own god and units included.

Creature or structure? Effects that damage "a creature" or "all (enemy)
creatures" hit **structures too**. Empowering, Push, returning to the hand and
"the creature with the highest attack" involve creatures only.

**Wandering Market** (neutral event) turns one of your neutral lands, free or
occupied, into a land of your element: it opens a summoning point where you
need it, and counts for the requirements.

Other rules:

- A cell hosts **at most one** creature or structure.
- Heals never exceed the maximum (20 for gods, maximum health for creatures);
  empowering also increases the maximum health.
- Some creatures have **on-summon** effects (draw, elixir, heal or damage to the
  god, area damage, damage to the enemy creature with the most attack — ties
  resolved in board order —, empowering the others, summoning allied creatures on
  adjacent free own lands), resolved right after the summon.
- Creatures summoned by an effect follow the same land rule as cards from the
  hand: Fire units need a Fire land, and so on.
- Some creatures have **Last Breath** (§9): an effect on death, however it
  happens.
- Events can also **return an enemy creature to its owner's hand** (bounce: it
  loses its buffs, damage and granted shields; if the owner's hand is full, it
  stays on the field and the event is still spent) or **grant Shield** to one of
  your creatures (it does not stack if Shield is already active).
- **Auras** empower your creatures while the source is on the field: +attack
  (Blazing Forge) or +health to the *other* creatures (Bard of the Lands, §9).
- Creatures that have just been summoned **cannot move or attack** that turn,
  unless they have the Haste keyword.

## 6. Movement and combat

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

## 7. Wells and elixir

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

## 8. Hand, draw and fatigue

- **Maximum hand 8**: cards drawn beyond the limit are discarded (and shown in the
  log).
- **Fatigue**: when the deck is empty, every draw owed deals increasing damage to
  your own god — 1 the first time, 2 the second, 3 the third, and so on. This also
  applies to draws from cards and effects. Fatigue guarantees that every game ends
  and punishes those who turtle indefinitely.

## 9. Keywords (glossary)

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
| **Wellspring** | Effect each time this creature collects from a well (it collects before other creatures next to the same well). |
| **Raise** | Creates own lands on free sea cells (never on wells or gods). |
| **Push** | Moves an enemy creature 1 hex away from your god, onto a free land (or sea, if it flies); with no room it takes 2 damage instead. Structures are immune. |
| **Legendary** | At most **1 copy** in the deck (other cards: at most 3). |

Notes on the expansion mechanics:

- **Health aura** (Bard of the Lands): your other creatures have +0/+1 while the
  Bard is on the field, even if summoned later; several Bards stack and empower
  each other. When the aura is removed, maximum and current health drop, but the
  current health **never drops below 1**: losing the aura does not kill a wounded
  creature.
- **Ancient Phoenix** (Last Breath): summons a Young Phoenix on its own cell if
  that is a free own Fire land, otherwise on the first free adjacent one,
  otherwise nothing.
- **Mother of the Forest**: on summon, summons up to 2 Bear Cubs on free adjacent
  own Nature lands (as many as there are).

## 10. Elements and identity

| Element | Style | Typical strengths |
|---|---|---|
| **Fire** | Aggressive | Direct damage, fast creatures, area damage |
| **Water** | Control | Flying, heals, extra draws, sturdy creatures |
| **Nature** | Growth | Large creatures, Taunt, empowering |
| **Desert** | Value | Shields, Ranged, draw and area removal |
| **Neutral** | Support | Common base for all decks: solid bodies, utility |

The current collection has **79 original cards** (45 base + 34 from the
expansions): 19 neutral and 15 per element (in total 52 creatures, 8 structures,
19 events), including **5 legendaries** (Queen of the Isles, Ancient Phoenix,
Kraken, Mother of the Forest, Lamp Djinn) and 8 creatures with Last Breath. Elemental
requirements range from 1 to 3 lands: the strong cards ask for territorial
development, not for endless waiting.
