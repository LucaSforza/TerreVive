// Adapter: the existing Three.js scene behind the BoardView contract.
import { createBoardScene, type SceneHighlight } from '../scene3d';
import type { BoardView, BoardViewEvents } from './boardView';

export function createBoard3dView(
  events: BoardViewEvents,
  quality: 'bassa' | 'media' | 'alta',
): BoardView | null {
  const element = document.createElement('div');
  element.className = 'board3d';
  const scene = createBoardScene(element, events.onCell, quality, {
    onElixir: events.onElixir,
  });
  if (!scene) return null;
  return {
    element,
    render: (state, opts) =>
      scene.update(state, { ...opts, highlights: opts.highlights as SceneHighlight[] }),
    pickCell: (x, y) => scene.pickCell(x, y),
    resize: () => scene.resize(),
    setInsets: (top, bottom) => scene.setInsets(top, bottom),
    setQuality: (q) => scene.setQuality(q),
    dispose: () => scene.dispose(),
  };
}
