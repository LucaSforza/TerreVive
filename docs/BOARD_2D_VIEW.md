# 2D board view

## Why a second view

The model/view split (`docs/MODEL_VIEW_DESIGN.md`) is only real if a
second renderer can be added without touching the rules. This branch is
that proof: a painted 2D board that implements the same `BoardView`
contract (`src/view/boardView.ts`) as the Three.js arena
(`src/view/board3d.ts`). `main.ts` picks the renderer from the persisted
`board` setting (`3d` | `2d`, Settings screen); everything else —
intents, highlights, HUD, AI, online — is shared. The 2D view is also
the automatic fallback when WebGL is unavailable.

## Art direction

Wide, low hexes with a light fake-3D perspective, as in the reference
Luca sent: meadow with grass and a flower, a small pine forest, a lava
volcano, a reed pond, a dune with a cactus, open water. The board grid
uses the same wide/flat geometry (aspect 0.98) so tiles
read as a shallow tabletop, not tall columns. Detailed painterly and
over-minimal flat tiles were both tried and rejected. Source sheet:
`assets/art-sheets/media-generation-tiles-2d-final-proposal-*.webp`
(variant 17 style, complete hex with side thickness), cropped with
transparent corners to `src/assets/tiles2d/<land>.webp` (448x380).

The backdrop is a painted scene kept sober behind the board: vertical
with a dragon on portrait/mobile (`src/assets/board2d-bg.webp`),
landscape variant on wide screens via aspect-ratio media query
(`src/assets/board2d-bg-desktop.webp`).

## Tokens from card art

Creature/structure tokens are circular crops of the card's own
illustration (`src/assets/cards/<id>.webp`, the same art as the card
face, `object-position` toward the subject), ringed in the owner's
colour, with attack/health badges, shield badge, and a ready glow /
spent desaturation. Wells are stone pillars topped by an elixir orb:
full and glowing when charged, hollow grey when spent; gods a crowned
token with HP. Legal cells pulse by kind (land/summon/move/attack/
event/selected), the board rotates 180° for player 2, and `pickCell`
inverts the layout so drag-and-drop works as in 3D.

## Immediate elixir harvest

Harvest is a model rule (see the stacked `refactor/model-view` PR):
a charged well is collected immediately when a creature of the active
player is adjacent — at turn start, or as soon as a creature moves or
is summoned next to it — and wells recharge every turn. The view only
animates it: `BoardViewOptions.elixirHarvests` carries the harvests
since the previous render, the orb flies from the pillar to the
collecting token (then on to the HUD gauge via `onElixir`), the
pillar stays spent, and the recharge pops the orb back in.

## Limits

- No summon/attack/death animation yet (state changes are instant,
  apart from the elixir orb flight above); the 3D view remains the
  animated one.
- Token crop is centre-weighted; a few illustrations crop awkwardly.
- Tile motifs are static; no per-land variation.
