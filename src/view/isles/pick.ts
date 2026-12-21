// Cell picking without mesh raycasts: upright cylinders for the pieces,
// then the board plane. A tap on a creature's head picks its own cell,
// not the one behind it.
import { hitPlane, type Ray } from './camera';
import { cellAt, TOP_Y } from './grid';

export interface Upright {
  col: number;
  row: number;
  x: number;
  z: number;
  /** Height of the top; the cylinder stands on the sea. */
  top: number;
}

const RADIUS = 0.42;

/** Distance along the ray to an upright cylinder's side or lid, or null. */
function hitUpright(ray: Ray, u: Upright): number | null {
  const ox = ray.origin.x - u.x;
  const oz = ray.origin.z - u.z;
  const { x: dx, y: dy, z: dz } = ray.dir;
  const lid = (u.top - ray.origin.y) / dy;
  if (dy < 0 && Math.hypot(ox + dx * lid, oz + dz * lid) <= RADIUS) return lid;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const b = ox * dx + oz * dz;
  const disc = b * b - a * (ox * ox + oz * oz - RADIUS * RADIUS);
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  const y = ray.origin.y + dy * t;
  return t > 0 && y >= 0 && y <= u.top ? t : null;
}

export function pickCell(
  ray: Ray, uprights: Upright[], isRaised: (col: number, row: number) => boolean,
): { col: number; row: number } | null {
  let best: { t: number; col: number; row: number } | null = null;
  for (const u of uprights) {
    const t = hitUpright(ray, u);
    if (t !== null && (!best || t < best.t)) best = { t, col: u.col, row: u.row };
  }
  if (best) return { col: best.col, row: best.row };
  const high = hitPlane(ray, TOP_Y);
  const onTop = high && cellAt(high.x, high.z);
  if (onTop && isRaised(onTop.col, onTop.row)) return onTop;
  const low = hitPlane(ray, 0);
  return low && cellAt(low.x, low.z);
}
