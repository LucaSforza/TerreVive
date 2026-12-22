# Terre Vive

A card-and-hex-board strategy game that runs entirely in your browser:
build the board turn by turn over a sunset sea, summon creatures on
your little garden islets, harvest elixir from the wells, and reach
the opposing god.

The name, world, cards, texts, and artwork are original. The
inspiration is generic to the genre (card games with a living board);
no assets, names, or cards from other games are copied. The long-term
goal is a real game to relaunch **free for everyone**: no packs, no
rarities, no pay-to-win — the full collection is available from the
start.

📖 Vision, art direction, complete rules, and roadmap:
**[docs/DESIGN.md](docs/DESIGN.md)**

## How to play, in short

- Gods at opposite ends of a 7×9 hex board (20 life each), 4 elixir
  wells on the sides, and initially empty cells: **players create the
  lands**, adjacent to their own lands or their own god.
- Each turn: **+3 elixir**, draw 1 card, and one **land action** of
  your choice: 2 neutral lands, 1 land of your element, draw 1 card,
  or +1 elixir.
- 4 elements (**Fire, Water, Nature, Desert**) plus neutral cards:
  79 original cards across creatures, events, and structures (45 base
  + 34 from the expansions, including 5 legendaries), with an elixir cost and
  an elemental-land requirement that is never consumed.
- Creatures are summoned on your free lands (cards of an element only
  on lands of that element), move 1 hex, and attack
  once per turn (not on the turn they are summoned, unless they have
  Haste); combat damage is simultaneous and reciprocal, with
  counterattack only when adjacent. Keywords: Haste, Flying, Taunt,
  Ranged, Swift, Shield, Structure, **Last Breath** (effect on death),
  and **Legendary** (at most 1 copy per deck); plus bounce-to-hand,
  granted Shield, and life auras.
- Each well holds an **elixir charge** and recharges at the start of
  every turn: the moment one of your creatures is adjacent to a charged
  well on your turn (already there, moved or summoned there) you
  immediately collect **+1 elixir**, spendable right away (at most 1
  per well per turn; the harvested well empties until the next turn). Maximum hand size is 8; when your deck runs out, **fatigue**
  deals increasing damage to your own god, so games always end:
  typically **10–20 minutes**.

Complete rules and glossary in [docs/RULES.md](docs/RULES.md).

## Features

- **Cartoon 3D graphics** (Three.js): a table-top
  archipelago of hex islets on an open sea, god-statues, crystal
  wells, a map-style camera (pan, zoom, rotate), and a dedicated, recognizable 3D figurine
  for each of the 60 units (creatures and structures); focused,
  reducible animations and Low/Medium/High graphics quality.
- **Illustrated cards**: all 79 cards with a painted illustration in
  a wood-and-parchment frame rendered in code (texts drawn by code,
  ready for new languages); a fanned hand you drag onto the board.
- **English / Italian**: English by default, EN/IT selector with the
  choice saved on the device.
- **Against the AI** (Easy / Normal / Hard), **2 players**
  pass-and-play on the same device, or **online friendly matches**
  peer-to-peer with a friend or through the public lobby (see below).
- **AI turn move by move**: read each move at your own pace, step
  back, or skip the turn or all of them; a full **match history**
  is one tap away in every mode.
  ([screenshot](docs/images/ai-turn-desktop.webp))
- **Deckbuilder**: 28-card decks, at most 3 copies (1 for
  legendaries), neutral cards + one element; multiple decks saved
  locally, plus 8 prebuilt decks (two per element, each with a
  description and a strategy tip).
- **Complete collection**: all 79 cards unlocked from the start, with
  search and filters by element, type, cost, and keyword.
- **Interactive tutorial**, local **statistics**, **settings**
  (audio, animations, quality), and mutable **audio** with five
  original background tunes, composed for the game and released
  under the same license (`scripts/music.py`).
- **PWA**: installable and playable offline (manifest, service
  worker, and icons in `public/`).
- No account, no backend, no analytics: saves and statistics stay on
  your device.

## Online friendly matches (peer-to-peer, no server)

From the **Online** menu you can play a friend over the internet:
create an invite room and share the link/code, join with a code, or
enter the **public lobby** to challenge whoever is around (quick match
included). There are no accounts and no ranking — friendly matches only.

How it works: the two browsers connect directly with WebRTC
([Trystero](https://github.com/dmotz/trystero)); the initial introduction
(signaling) goes through public Nostr relays, so the game stays a static
site with no server to run and zero hosting cost. One player **hosts**
the match in their browser: the host runs the game engine, validates
every move, and sends the guest a redacted state — your hand and deck
are never sent to the opponent, only their counts. The guest can
disconnect and rejoin with the same room code; if the host leaves, the
match ends.

Known limits, by design: the host's browser is the referee, so a host
with a modified client could cheat — acceptable for friendly matches
with nothing at stake, and the reason there is no ladder. On strict
networks (some mobile carriers, corporate/school Wi-Fi) direct
connections can fail; a free public TURN relay is configured as a
best-effort fallback, with no uptime guarantee.

## Development

TypeScript + Vite, mobile-first. The rules, cards and AI (`src/model/`) are
pure, deterministic from a seed, and separate from the UI; the Three.js
board lives in `src/view/isles/` ([docs](docs/ISLES_VIEW.md)).

```bash
npm install
npm run dev      # development (Vite)
npm test         # Vitest tests: engine + AI vs AI simulations
npm run build    # production build in dist/
npm run preview  # local preview of the build
```

The GitHub Actions workflows in `.github/workflows/` test, build, and
publish to GitHub Pages on every push to `main` (set Pages → Source:
GitHub Actions).

## Repository structure

```
terre-vive/
├── .github/
│   └── workflows/           # CI (test, build) and GitHub Pages deployment
├── assets/
│   ├── concept/             # approved visual references (not game assets)
│   └── prompts.json         # image prompts and generation status
├── docs/
│   ├── DESIGN.md            # vision, art direction, roadmap
│   └── RULES.md             # complete game rules
├── public/
│   ├── manifest.webmanifest # PWA: name, colors, icons
│   ├── sw.js                # service worker (cache version stamped at build time)
│   ├── icons/               # SVG icons (regular and maskable)
│   └── favicon.svg
├── src/
│   ├── model/               # pure rules engine, card definitions, AI
│   ├── view/isles/          # Three.js 3D board
│   ├── main.ts              # UI: screens, hand, board interaction
│   ├── cardart.ts           # card frame SVG (leaves, shields, icons, card back)
│   ├── decks.ts             # deck rules, deck codes, collection filters and sorting
│   ├── storage.ts           # localStorage: decks, settings, statistics
│   ├── i18n.ts              # English and Italian dictionaries
│   ├── audio.ts             # sound effects and generated ambient music
│   ├── style.css
│   └── assets/cards/        # painted card illustrations (<id>.webp)
│   └── net/                 # P2P multiplayer: protocol, transport, sessions, lobby
├── tests/                   # engine, AI, decks, i18n, card-art, net tests
├── vite.config.ts           # build config and service-worker version stamp
└── index.html
```

## Originality and license

Terre Vive is an original project: world, names, cards, texts, and
artwork are created for this game and do not derive from assets or
content of other titles. The elixir name used internally in the code
is provisional and will be replaced before any public release.

Terre Vive is free software: you can redistribute it and/or modify it
under the terms of the **GNU Affero General Public License**, version
3 or (at your option) any later version, as published by the Free
Software Foundation. See the [LICENSE](LICENSE) file for the full
text. In short: anyone distributing a modified version, even only as
an online service, must make its source code available under the same
license.
