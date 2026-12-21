// Board geometry of the isles view: pure math, no rendering.
import { COLS, ROWS } from '../../model/engine';

/** Height of an islet's top surface above the sea (y = 0). */
export const TOP_Y = 0.46;
const SQRT3 = Math.sqrt(3);

export interface Point {
  x: number;
  z: number;
}

/** World centre of a cell (odd-r offset, pointy-top hexagons of radius 1). */
export function cellPos(col: number, row: number): Point {
  return {
    x: SQRT3 * (col + 0.5 * (row & 1)) - SQRT3 * 3.25,
    z: 1.5 * (row - (ROWS - 1) / 2),
  };
}

export const cellKey = (col: number, row: number): string => `${col},${row}`;

/** Cell containing a ground point, or null outside the board. */
export function cellAt(x: number, z: number): { col: number; row: number } | null {
  let best: { col: number; row: number } | null = null;
  let bestDist = 1; // hex circumradius
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const p = cellPos(col, row);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = { col, row };
      }
    }
  }
  return best;
}
