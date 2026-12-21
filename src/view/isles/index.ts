// "Isles" board view: a lightweight 3D diorama behind the BoardView
// contract. Independent from the arena scene (src/scene3d): it shares only
// the model, the contract and the .glb files. See docs/ISLES_VIEW.md.
import { t } from '../../i18n';
import { COLS, GOD_POS, WELLS, type GameState } from '../../model/engine';
import type { BoardView, BoardViewEvents, BoardViewOptions } from '../boardView';
import { createMotion } from './animate';
import { loadKit } from './assets';
import { createBoard, GOD_SCALE, type Board } from './board';
import { cellPos, TOP_Y } from './grid';
import { attachInput } from './input';
import { pickCell, type Upright } from './pick';
import { createPieces } from './pieces';
import { createStage, type Quality } from './renderer';

export function createIslesView(events: BoardViewEvents, quality: Quality): BoardView | null {
  const element = document.createElement('div');
  element.className = 'board-isles';
  const stage = createStage(element, quality);
  if (!stage) return null;

  const recenter = document.createElement('button');
  recenter.type = 'button';
  recenter.className = 'isles-recenter';
  recenter.hidden = true;
  recenter.textContent = '⌖';
  recenter.title = t('game.recenter');
  recenter.setAttribute('aria-label', t('game.recenter'));
  recenter.addEventListener('click', () => stage.goHome());
  stage.onMoved((moved) => {
    recenter.hidden = !moved;
  });
  element.appendChild(recenter);

  const motion = createMotion(stage);
  const pieces = createPieces(stage, motion);
  let board: Board | null = null;
  let state: GameState | null = null;
  let options: BoardViewOptions | null = null;
  let first = true;
  let disposed = false;

  function sync(): void {
    if (!board || !state || !options) return;
    motion.setEnabled(options.animations);
    stage!.setAnimations(options.animations);
    stage!.setFlipped(options.flipped);
    const { godsHit } = pieces.sync(state, first);
    board.sync(state, options.highlights, options.elixirHarvests ?? [], first);
    for (const hit of godsHit) board.hurtGod(hit.owner, hit.delay);
    first = false;
  }

  // The kit is small; until it is in, the sea is shown and the latest
  // state waits.
  void loadKit().then((kit) => {
    if (disposed) return;
    board = createBoard(stage, motion, kit, (h) => {
      const p = cellPos(h.targetCol, h.targetRow);
      events.onElixir?.({ ...stage.toClient(p.x, TOP_Y + 0.6, p.z), owner: h.owner });
    });
    sync();
  });

  const fixed: Upright[] = [
    ...GOD_POS.map((c) => ({ ...c, ...cellPos(c.col, c.row), top: TOP_Y + 0.26 + 2 * GOD_SCALE })),
    ...WELLS.map((c) => ({ ...c, ...cellPos(c.col, c.row), top: TOP_Y + 0.8 })),
  ];
  const pick = (clientX: number, clientY: number): { col: number; row: number } | null => {
    const ray = stage.ray(clientX, clientY);
    if (!ray) return null;
    return pickCell(ray, [...pieces.pickTargets(), ...fixed], (col, row) => {
      const cell = state?.cells[row * COLS + col];
      return !!cell && (cell.land !== null || cell.well || cell.god !== null);
    });
  };

  const detach = attachInput(stage.canvas, stage, (x, y) => {
    const cell = pick(x, y);
    if (cell) events.onCell(cell.col, cell.row);
  });

  if (import.meta.env.DEV) (window as unknown as { __tvIsles?: unknown }).__tvIsles = stage;

  return {
    element,
    render(next, opts) {
      state = next;
      options = opts;
      sync();
    },
    pickCell: pick,
    resize: () => stage.resize(),
    setInsets: (top, bottom) => stage.setInsets(top, bottom),
    setQuality: (q) => stage.setQuality(q),
    dispose() {
      disposed = true;
      detach();
      pieces.dispose();
      stage.dispose();
      element.remove();
    },
  };
}
