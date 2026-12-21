# 3D isles view

A lightweight 3D board (`settings.board = 'isles'`): a table-top diorama of
hex islets on an open sea. It implements the same `BoardView` contract as the
arena and the 2D board, and is independent from both. It shares only the
model, the contract, the card art and the `.glb` files; `tests/isles.test.ts`
fails if it ever imports `src/scene3d`.

## Modules (`src/view/isles/`)

| File | Role |
|---|---|
| `index.ts` | `createIslesView`: wires everything to `BoardView` |
| `camera.ts`, `grid.ts`, `pick.ts` | Pure math: framing, pan/zoom, hex grid, picking |
| `input.ts` | Pointer and keyboard gestures |
| `renderer.ts` | WebGL, light, sea, on-demand frame loop |
| `materials.ts`, `theme.ts`, `label.ts` | Painted material, colours, attack/health tags |
| `assets.ts` | Loads models and merges each figure |
| `board.ts` | Islets, wells, gods, highlights |
| `pieces.ts`, `animate.ts` | Creatures, tweens, particles, floating numbers |

## Controls

Drag moves the board, wheel or pinch zooms at the pointer, right-drag or a
two-finger twist rotates. Arrows pan, `Z`/`X` rotate (`E` already ends the
turn). A button recentres the board once the camera has moved.

## Rules that keep it fast

- Repeated things are instanced; a figure is one merged mesh, plus wings and
  tail. One toon material with vertex colours, no textures on models.
- Vertex alpha is the glow: 1 = matte, 0 = luminous.
- Nothing is drawn while nothing changes. Sea and idle motion tick at ~30 fps,
  and stop in Low quality or with animations off.
- Shadows are re-rendered only when a piece or an islet moves.
- Shaded pixels are capped per quality (1.2 / 2.5 / 4 megapixels).
- `invalidate()` inside a frame only marks it dirty. Scheduling from there
  doubles the number of frames every time and freezes the browser.

## Models

`assets/blender/isles_kit.py` generates the kit (`isles_kit.glb`) inside
Blender; its header has the steps. Creatures reuse `units_*.glb`.
