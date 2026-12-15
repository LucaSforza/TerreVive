// 2D board view: painted hex tiles over a painted backdrop, creature
// tokens cropped from the card illustrations. Implements the same
// BoardView contract as the 3D scene — proof that the model does not
// care which frontend renders it. No game logic lives here: render()
// draws a view-state, picks are reported through events.onCell.
import { CARD_BY_ID } from '../model/cards';
import { COLS, ROWS, effectiveAtk, wellCharged, type GameState } from '../model/engine';
import { cardArtUrl } from '../cardart';
import type { BoardView, BoardViewEvents, BoardViewOptions } from './boardView';
import neutra from '../assets/tiles2d/neutra.webp';
import natura from '../assets/tiles2d/natura.webp';
import fuoco from '../assets/tiles2d/fuoco.webp';
import acqua from '../assets/tiles2d/acqua.webp';
import deserto from '../assets/tiles2d/deserto.webp';
import water from '../assets/tiles2d/water.webp';

const TILE: Record<string, string> = { neutra, natura, fuoco, acqua, deserto, water };
const OWNER_COLORS = ['#e8c872', '#b48ce8'];

export function createBoard2dView(events: BoardViewEvents): BoardView {
  const element = document.createElement('div');
  element.className = 'board2d';
  element.innerHTML = '<div class="board2d-grid"></div>';
  const grid = element.firstElementChild as HTMLDivElement;
  let flipped = false;
  let disposed = false;
  const prevCharged = new Map<string, boolean>();

  element.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-col]');
    if (btn) events.onCell(Number(btn.dataset.col), Number(btn.dataset.row));
  });

  // One geometry helper for render/cellCenter/pickCell. Odd-r offset:
  // x = col + (row odd ? 0.5 : 0). Flipping for player 2 rotates the
  // CONTINUOUS coordinates (x' = COLS-0.5-x, y' = ROWS-1-row); flipping
  // indices and re-applying the shift on flipped parity shears the board
  // and breaks hex adjacency (Opus review, PR #10).
  const CELL_W = 100 / (COLS + 0.5); // % of grid width per cell step
  const CELL_H = 100 / (ROWS - 1 + 4 / 3); // % of grid height per row step
  function cellPos(col: number, row: number): { left: number; top: number } {
    const x = col + (row % 2 === 1 ? 0.5 : 0);
    const dx = flipped ? COLS - 0.5 - x : x;
    const dy = flipped ? ROWS - 1 - row : row;
    return { left: dx * CELL_W, top: dy * CELL_H };
  }

  function cellCenter(col: number, row: number): { x: number; y: number } {
    const rect = grid.getBoundingClientRect();
    const pos = cellPos(col, row);
    return {
      x: rect.left + ((pos.left + CELL_W / 2) * rect.width) / 100,
      y: rect.top + ((pos.top + CELL_H * (2 / 3)) * rect.height) / 100,
    };
  }

  function render(state: GameState, opts: BoardViewOptions): void {
    if (disposed) return;
    flipped = opts.flipped;
    const harvestWells = new Set((opts.elixirHarvests ?? []).map((h) => `${h.col},${h.row}`));
    const highlights = new Map(opts.highlights.map((h) => [`${h.col},${h.row}`, h.kind]));
    grid.innerHTML = state.cells
      .map((cell) => {
        const { left, top } = cellPos(cell.col, cell.row);
        const kind = highlights.get(`${cell.col},${cell.row}`);
        const tile = cell.land ? TILE[cell.land] : TILE.water;
        let inner = '';
        if (cell.well) {
          const charged = wellCharged(state, cell.col, cell.row);
          // Stone pillar with the elixir orb on top: full glowing orb =
          // charged, hollow grey orb = spent. Reads at token size.
          const recharged =
            charged && prevCharged.get(`${cell.col},${cell.row}`) === false &&
            !harvestWells.has(`${cell.col},${cell.row}`);
          inner = `<span class="b2-well ${charged ? 'charged' : 'spent'}${recharged ? ' recharged' : ''}" aria-hidden="true">
            <svg viewBox="0 0 60 84" focusable="false">
              <ellipse cx="30" cy="79" rx="17" ry="4" class="b2-well-shadow" />
              <path d="M19 78 L23 40 L37 40 L41 78 Z" class="b2-pillar" />
              <path d="M23 40 L27 40 L25 78 L21 78 Z" class="b2-pillar-light" />
              <rect x="17" y="34" width="26" height="7" rx="2" class="b2-pillar-cap" />
              <rect x="15" y="74" width="30" height="6" rx="2" class="b2-pillar-cap" />
              <circle cx="30" cy="20" r="14" class="b2-orb" />
              <circle cx="25" cy="14" r="4.5" class="b2-orb-shine" />
            </svg>
          </span>`;
        }
        if (cell.god !== null) {
          inner = `<span class="b2-god" style="--owner:${OWNER_COLORS[cell.god]}">👑<span class="b2-badge b2-hp">❤️${state.players[cell.god].hp}</span></span>`;
        }
        if (cell.occupant) {
          const occ = cell.occupant;
          const def = CARD_BY_ID[occ.defId];
          const art = cardArtUrl(occ.defId);
          const ready =
            occ.owner === state.turn && (occ.movesLeft > 0 || occ.attacksLeft > 0) && state.winner === null;
          inner = `<span class="b2-token ${ready ? 'ready' : 'spent'}" style="--owner:${OWNER_COLORS[occ.owner]}">
            ${art ? `<img src="${art}" alt="" draggable="false" />` : `<span class="b2-emoji">${def.emoji}</span>`}
            ${def.type === 'structure' ? '' : `<span class="b2-badge b2-atk">⚔️${effectiveAtk(state, occ)}</span>`}
            <span class="b2-badge b2-hp">❤️${occ.hp}</span>
            ${occ.shieldUp ? '<span class="b2-badge b2-shield">🛡️</span>' : ''}
          </span>`;
        }
        const ownerDot =
          cell.land && cell.landOwner !== null
            ? `<span class="b2-owner-dot" style="background:${OWNER_COLORS[cell.landOwner]}"></span>`
            : '';
        return `<button type="button" class="b2-hex ${cell.land ? 'land' : 'water'} ${kind ? `hl hl-${kind}` : ''}"
          style="left:${left}%;top:${top}%" data-col="${cell.col}" data-row="${cell.row}"
          aria-label="${cell.col + 1},${cell.row + 1}">
          <img class="b2-tile" src="${tile}" alt="" draggable="false" />${ownerDot}${inner}
        </button>`;
      })
      .join('');
    for (const well of state.wells) prevCharged.set(`${well.col},${well.row}`, well.charged);
    // Immediate harvest: the orb leaves the pillar, flies to the collecting
    // token and disappears (the pillar already renders spent). Recharge at
    // turn start pops the orb back in via the .recharged class above; when
    // recharge and harvest happen in the same update the flying orb still
    // starts full on the pillar.
    if (opts.animations && opts.elixirHarvests) {
      for (const h of opts.elixirHarvests) {
        const from = cellCenter(h.col, h.row);
        from.y -= grid.getBoundingClientRect().height * 0.045; // orb atop the pillar
        const to = cellCenter(h.targetCol, h.targetRow);
        const orb = document.createElement('div');
        orb.className = 'b2-orb-fly';
        orb.style.left = `${from.x}px`;
        orb.style.top = `${from.y}px`;
        document.body.appendChild(orb);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const anim = orb.animate(
          [
            { transform: 'translate(-50%,-50%) scale(0.6)', opacity: 0 },
            { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: 0.25 },
            {
              transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.55 - 26}px)) scale(1)`,
              opacity: 1,
              offset: 0.65,
            },
            { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.55)`, opacity: 0.9 },
          ],
          { duration: 750, easing: 'ease-in-out' },
        );
        anim.onfinish = () => {
          orb.remove();
          if (!disposed) events.onElixir?.({ x: to.x, y: to.y, owner: h.owner });
        };
      }
    }
  }

  return {
    element,
    render,
    pickCell(clientX, clientY) {
      const rect = grid.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom)
        return null;
      let best: { col: number; row: number } | null = null;
      let bestD = rect.width * 0.1;
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const pos = cellPos(col, row);
          const cx = rect.left + ((pos.left + CELL_W / 2) * rect.width) / 100;
          const cy = rect.top + ((pos.top + CELL_H * (2 / 3)) * rect.height) / 100;
          const d = Math.hypot(clientX - cx, clientY - cy);
          if (d < bestD) {
            bestD = d;
            best = { col, row };
          }
        }
      }
      return best;
    },
    resize() {},
    setInsets(top, bottom) {
      element.style.paddingTop = `${top}px`;
      element.style.paddingBottom = `${bottom}px`;
    },
    dispose() {
      disposed = true;
      element.remove();
    },
  };
}
